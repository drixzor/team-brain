#!/usr/bin/env node
// team-brain MCP server: read-only search and overview of a workspace over stdio (JSON-RPC 2.0, one message per line).
// Zero dependencies. By default it never writes, never calls a model, and never serves restricted files (see tools/lib/index.mjs).
// Opt in with --allow-suggest to add ONE extra tool, tb_suggest, which saves a pending suggestion (new markdown files) in
// .team-brain/suggestions/ for a person to approve in a terminal. It still cannot change the workspace itself.
//   node tools/mcp.mjs [--root <workspace>]     (or: node tools/tb.mjs mcp)
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { findRoot, loadConfig } from './lib/config.mjs';
import { suggest } from './lib/suggestions.mjs';
import { buildIndex, search, listProjects, projectOverview, openActions, recent, readDoc } from './lib/index.mjs';

const SERVER = { name: 'team-brain', version: '0.5.0' };
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const argv = process.argv.slice(2);
const rootArg = argv.includes('--root') ? argv[argv.indexOf('--root') + 1] : process.env.TB_ROOT;
const root = rootArg ? resolve(rootArg) : findRoot();
const config = loadConfig(root);

let cached = null;
const index = () => { if (!cached || Date.now() - cached.at > 2000) cached = { at: Date.now(), value: buildIndex(root, config) }; return cached.value; };

const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });
const TOOLS = [
  { name: 'tb_search', description: 'Full-text search over the workspace\'s markdown documents (all words must match). Returns path, title, type, project, date and a snippet. Use tb_read to open a result.',
    inputSchema: { type: 'object', properties: { query: str('Words to look for.'), project: str('Limit to one project slug.'), type: str('Limit to a document type: meeting-notes, note, report, doc, project.'), limit: num('Max results (default 10, max 50).') }, required: ['query'] },
    run: (a) => search(index(), a.query, a) },
  { name: 'tb_projects', description: 'List every project with its client, status, document count, open action items and last activity.',
    inputSchema: { type: 'object', properties: {} }, run: () => listProjects(index()) },
  { name: 'tb_project', description: 'Overview of one project: summary, documents by type, recent documents, open action items and asset states.',
    inputSchema: { type: 'object', properties: { project: str('Project slug, e.g. acme-example.') }, required: ['project'] },
    run: (a) => projectOverview(index(), a.project) ?? { error: `No project "${a.project}". Call tb_projects to see the slugs.` } },
  { name: 'tb_actions', description: 'Action items (stable ids like AI-2026-01-12-001). Open ones (pending, in-progress) by default.',
    inputSchema: { type: 'object', properties: { project: str('Project slug.'), assignee: str('Assignee name, case-insensitive.'), status: str('pending, in-progress, done, cancelled or all.'), overdue: { type: 'boolean', description: 'Only open items past their due date.' }, due_before: str('YYYY-MM-DD, inclusive.') } },
    run: (a) => openActions(index(), { project: a.project, assignee: a.assignee, status: a.status, overdue: !!a.overdue, dueBefore: a.due_before }) },
  { name: 'tb_recent', description: 'Documents dated within the last N days, newest first.',
    inputSchema: { type: 'object', properties: { days: num('Look-back window (default 14).'), project: str('Project slug.'), limit: num('Max results (default 15).') } },
    run: (a) => recent(index(), { days: a.days ?? 14, limit: a.limit ?? 15, project: a.project }) },
  { name: 'tb_read', description: 'Read one indexed markdown document by its path (as returned by the other tools).',
    inputSchema: { type: 'object', properties: { path: str('Workspace-relative path, e.g. projects/acme-example/README.md.') }, required: ['path'] },
    run: (a) => readDoc(index(), a.path) ?? { error: `"${a.path}" is not an indexed document.` } },
];
for (const t of TOOLS) t.annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const ALLOW_SUGGEST = argv.includes('--allow-suggest');
if (ALLOW_SUGGEST) {
  TOOLS.push({ name: 'tb_suggest', description: 'Suggest new markdown files, or edits to existing ones, for a person to review and approve. Nothing is written to the workspace: the suggestion is saved as pending and a person approves it in a terminal (tb suggestions approve <id>); for an edit they see a diff. Only .md files inside the checked folders; no deleting or renaming. Follow AGENTS.md for names, front-matter and action-item ids (tb next-id). If it returns problems, fix them and suggest again. Never try to approve your own suggestion.',
    inputSchema: { type: 'object', properties: { title: str('One line saying what this adds.'), files: { type: 'array', description: 'The new files to add.', items: { type: 'object', properties: { path: str('Workspace-relative path, e.g. projects/acme-example/meetings/2026-02-01-review.md'), content: str('The FULL file content, starting with front-matter. For an edit, the complete new version of the file.'), edit: { type: 'boolean', description: 'true to change an EXISTING file (a person sees a diff); false or omitted to add a new file.' } }, required: ['path', 'content'] } } }, required: ['title', 'files'] },
    run: (a) => {
      if (!Array.isArray(a.files)) return { error: 'files must be a list of { path, content }.' };
      const r = suggest(root, config, { title: a.title, by: 'mcp client', ops: a.files.map((f) => ({ op: f?.edit === true ? 'edit' : 'create', path: f?.path, content: f?.content })) });
      if (!r.ok) return { error: 'The suggestion was not saved. Fix these problems and suggest again.', problems: r.problems };
      return { saved: true, id: r.suggestion.id, digest: r.suggestion.digest.slice(0, 12), files: r.suggestion.ops.map((o) => o.path), warnings: r.problems, next: `Nothing has been written. Ask a person to review it with "tb suggestions show ${r.suggestion.id}" and approve it in a terminal.` };
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } });
}

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const reply = (id, result) => send({ id, result });
const fail = (id, code, message) => send({ id, error: { code, message } });

function callTool(name, args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { error: { code: -32602, message: `Unknown tool: ${name}` } };
  const missing = (tool.inputSchema.required ?? []).filter((k) => args?.[k] == null || args[k] === '');
  if (missing.length) return { result: { isError: true, content: [{ type: 'text', text: `Missing required argument(s): ${missing.join(', ')}` }] } };
  try {
    const value = tool.run(args ?? {});
    const isError = !!(value && !Array.isArray(value) && value.error);
    return { result: { isError, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] } };
  } catch (e) {
    return { result: { isError: true, content: [{ type: 'text', text: `team-brain failed: ${e.message}` }] } };
  }
}

function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  switch (method) {
    case 'initialize': {
      const wanted = params?.protocolVersion;
      return reply(id, {
        protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: `Read-only index of the "${config.workspace.name}" team-brain workspace. Search with tb_search, list projects with tb_projects, open items with tb_actions. ${ALLOW_SUGGEST ? 'To add files, use tb_suggest: a person approves it; nothing is written until then. You cannot approve it yourself. To change existing files, edit them directly (see AGENTS.md).' : 'To change anything, edit the files (see AGENTS.md); this server never writes.'}`,
      });
    }
    case 'ping': return isRequest && reply(id, {});
    case 'tools/list': return reply(id, { tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const r = callTool(params?.name, params?.arguments);
      return r.error ? fail(id, r.error.code, r.error.message) : reply(id, r.result);
    }
    default:
      if (isRequest) return fail(id, -32601, `Method not found: ${method}`); // notifications are ignored
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return fail(null, -32700, 'Parse error'); }
  if (Array.isArray(msg)) return fail(null, -32600, 'Batch requests are not supported');
  try { handle(msg); } catch (e) { if (msg.id != null) fail(msg.id, -32603, e.message); }
});
rl.on('close', () => process.exit(0));
