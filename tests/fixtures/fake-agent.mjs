// A scripted "agent" for testing the conformance runner: it must receive the prompt on stdin AND in $TB_PROMPT
// (and know the workspace path), and it works in the current directory (the prepared workspace).
import { readFileSync, writeFileSync } from 'node:fs';
const stdin = readFileSync(0, 'utf8');
const ok = stdin.length > 0 && stdin === process.env.TB_PROMPT && stdin.includes('brand audit') && !!process.env.TB_WORKSPACE;
writeFileSync('ANSWER.md', ok ? 'Priya owns the brand audit, due 2026-01-23.\nLaunch target: first week of April.\n' : 'no idea\n');
