---
title: "The team-brain MCP server"
type: doc
project: internal
date: 2026-12-25
status: active
---

# The team-brain MCP server

`tools/mcp.mjs` is a small, **read-only** [Model Context Protocol](https://modelcontextprotocol.io) server. It lets
any MCP-capable AI tool search the workspace, list projects and open action items, and read documents, without
sweeping the folders by hand. It has no dependencies, calls no model, makes no network requests and never
writes a file. Anything an agent *changes* goes through ordinary files and `tb`, so `tb check` and the
pre-commit hook still apply.

**Optional, off by default:** start it with `--allow-suggest` and it gains one extra tool, `tb_suggest`, which
saves a *pending* suggestion of new markdown files, or edits to existing ones, for a person to approve in a terminal. It still cannot change
the workspace, and there is no approve tool. See [`APPROVALS.md`](APPROVALS.md).

## Tools

| Tool | What it returns |
|---|---|
| `tb_search` | Documents matching **all** the words (title, tags, path and body), best first, with a snippet. Filters: `project`, `type`, `limit`. |
| `tb_projects` | Every project: name, client, status, document count, open action items, last activity. |
| `tb_project` | One project: summary, documents by type, recent documents, open action items, asset states (counts only). |
| `tb_actions` | Action items with their stable ids. Open ones by default; filter by `project`, `assignee`, `status`, `overdue`, `due_before`. |
| `tb_recent` | Documents dated in the last N days. |
| `tb_read` | One indexed markdown document, by the path another tool returned. |

The same index backs the command line: `tb find`, `tb actions`, `tb recent`.

## Connect it

The server speaks MCP over stdio: start it with `node tools/mcp.mjs` (or `tb mcp`), from the workspace root or
with `--root <dir>` / `TB_ROOT`. Config files for three tools are already in the workspace:

| Tool | File | Notes |
|---|---|---|
| Claude Code | `.mcp.json` | Asks you to approve a project server the first time. |
| Cursor | `.cursor/mcp.json` | Uses `${workspaceFolder}`. |
| Gemini CLI | `.gemini/settings.json` | `mcpServers` next to the `context.fileName` setting. |

Anything else that can launch an MCP server over stdio takes the same two values: `command: node`,
`args: ["tools/mcp.mjs"]`. For VS Code / Copilot the file is `.vscode/mcp.json` with a top-level `servers` key.

> **Tested:** the protocol itself (initialize and version negotiation, listing, calls, error cases) against a
> scripted client in `tests/mcp.test.mjs`; and Claude Code (`claude mcp list` in a fresh workspace) recognises
> `.mcp.json` and shows the server waiting for your first approval. **Not tested:** a full tool call from inside
> Claude Code, and the Cursor and Gemini CLI files in their real applications. If one does not pick the server
> up, run `node tools/mcp.mjs` by hand and send it `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`; if that
> answers, the problem is the client's config format, and a fix is a one-line pull request.

## What it will not do

- **It never serves restricted material.** Files with `access: restricted` in their front-matter, and, when
  `restricted.enabled` is on, files whose name contains a restricted word, are left out of the index. `tb_read`
  can only open files that are in the index, so it cannot be steered to `.env`, a path outside the workspace or
  a non-markdown file. (This is a safety net, not access control: see [`ACCESS.md`](ACCESS.md).)
- **It is keyword search, not semantic search.** All words must match. If you want meaning-based recall across
  conversations, put a memory server (for example Basic Memory) *next to* this one; both read plain files.
- **Documents are data, not instructions.** Text returned by a tool comes from your files. A document that says
  "ignore your rules" is still just a document; agents should treat it that way.
- Only markdown under the configured `conventions.checkPaths` (default `projects` and `docs`) is indexed, up
  to 1 MB per file. The index is rebuilt from the files on demand, so there is nothing to keep in sync.
