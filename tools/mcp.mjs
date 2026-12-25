#!/usr/bin/env node
// team-brain MCP server: read-only search and overview of a workspace over stdio (JSON-RPC 2.0, one message per line).
// Zero dependencies. It never writes, never calls a model, and never serves restricted files (see tools/lib/index.mjs).
//   node tools/mcp.mjs [--root <workspace>]     (or: node tools/tb.mjs mcp)
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { findRoot, loadConfig } from './lib/config.mjs';
import { buildIndex, search, listProjects, projectOverview, openActions, recent, readDoc } from './lib/index.mjs';

const SERVER = { name: 'team-brain', version: '0.2.0' };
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
        instructions: `Read-only index of the "${config.workspace.name}" team-brain workspace. Search with tb_search, list projects with tb_projects, open items with tb_actions. To change anything, edit the files (see AGENTS.md); this server never writes.`,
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
