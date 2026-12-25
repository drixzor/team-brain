// `tb storage test`: confirm the configured remote works *before* the first push.
// Read-only by default. With `write: true` it uploads one tiny probe file, reads it back and
// removes exactly that file: the only place tb ever deletes anything, and only its own probe.
import { randomBytes } from 'node:crypto';
import { rclone, rcloneAvailable, remoteEnv, loadEnvFile } from './assets.mjs';

const NET = ['--contimeout', '15s', '--timeout', '30s', '--retries', '1', '--low-level-retries', '1'];
const lastLine = (s) => (s || '').trim().split('\n').filter(Boolean).slice(-1)[0] || 'no error text from rclone';

function hintFor(err) {
  if (/didn't find section|not found in config|unknown remote/i.test(err)) return 'The remote does not exist in rclone. Run `rclone config`, or fix "storage.remote" in team-brain.config.json.';
  if (/401|403|unauthori[sz]ed|forbidden|AccessDenied|InvalidAccessKey|SignatureDoesNotMatch|invalid_grant|token|authentication|permission/i.test(err)) return 'Credentials were rejected or lack permission. Re-run `rclone config reconnect <remote>:` or create a key with read/write access to the bucket/folder.';
  if (/no such host|dial tcp|i\/o timeout|timeout|connection refused|network is unreachable|TLS/i.test(err)) return 'Could not reach the server. Check your network, proxy and the endpoint/URL in the remote.';
  if (/bucket|NoSuchBucket|not found|directory not found/i.test(err)) return 'For S3-style remotes (S3, B2, R2, Wasabi, MinIO) "storage.basePath" must start with an existing bucket name, e.g. "my-bucket/Projects".';
  return 'Run the same rclone command by hand to see the full error.';
}

export function testStorage({ root, config, write = false }) {
  const steps = [];
  const step = (name, ok, detail = '', hint = '', skipped = false) => { steps.push({ name, ok, detail, hint, skipped }); return ok; };
  const remote = config.storage.remote;
  const base = config.storage.basePath;
  const dotenv = loadEnvFile(root);
  const fromEnv = !!(dotenv.TB_WEBDAV_URL && dotenv.TB_USER && dotenv.TB_PASSWORD);

  if (!step('rclone is installed', rcloneAvailable(), '', 'Install it: https://rclone.org/install/')) return steps;

  let env;
  try { env = remoteEnv(config, dotenv); } catch (e) { step('remote can be built from .env', false, e.message, 'Use letters, digits and underscores in "storage.remote", or configure the remote with `rclone config`.'); return steps; }

  if (fromEnv) step(`remote "${remote}" defined from .env (WebDAV)`, true, 'credentials read from environment, nothing written to disk');
  else {
    const names = (rclone(['listremotes'], { env }).stdout || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const found = names.includes(`${remote}:`);
    if (!step(`remote "${remote}" is configured in rclone`, found, found ? 'found' : `not found. Known remotes: ${names.map((n) => n.replace(/:$/, '')).join(', ') || 'none'}`,
      'Run `rclone config` to create it, then set "storage.remote" in team-brain.config.json to its name. See docs/STORAGE-PROVIDERS.md.')) return steps;
  }

  const atBase = rclone(['lsf', '--max-depth', '1', `${remote}:${base}`, ...NET], { env });
  let connected = atBase.status === 0;
  if (connected) step('can connect and list the base path', true, `${remote}:${base} exists`);
  else {
    const root_ = rclone(['lsd', `${remote}:`, ...NET], { env });
    if (root_.status === 0) { connected = true; step('can connect and list the remote', true, `"${base}" does not exist yet; it is created by the first push`); }
    else { step('can connect and list the base path', false, lastLine(atBase.stderr), hintFor(`${atBase.stderr}\n${root_.stderr}`)); return steps; }
  }

  if (write) {
    const probe = `${remote}:${base}/.tb-probe-${randomBytes(4).toString('hex')}.txt`;
    const body = 'team-brain connection test\n';
    const up = rclone(['rcat', probe, ...NET], { env, input: body });
    if (!step('can write', up.status === 0, up.status === 0 ? 'uploaded a probe file' : lastLine(up.stderr), up.status === 0 ? '' : hintFor(up.stderr))) return steps;
    const back = rclone(['cat', probe, ...NET], { env });
    step('can read back what was written', back.status === 0 && back.stdout === body, back.status === 0 && back.stdout === body ? 'contents match' : lastLine(back.stderr) || 'contents differ');
    const del = rclone(['deletefile', probe, ...NET], { env });
    step('removed its own probe file', del.status === 0, del.status === 0 ? 'only the probe was deleted' : `could not delete ${probe}`, del.status === 0 ? '' : `Delete that one file by hand: rclone deletefile ${probe}`);
  } else step('write access', true, 'not tested (add --write to upload and remove a tiny probe file)', '', true);
  return steps;
}
