// Tiny ANSI helper. Colour is on for a real terminal, off when piped, and always off with NO_COLOR.
// FORCE_COLOR=1 turns it on (used to render the README screenshots from real output).
const on = !process.env.NO_COLOR && (!!process.env.FORCE_COLOR || !!process.stdout.isTTY);
const wrap = (open, close) => (s) => (on ? `\u001b[${open}m${s}\u001b[${close}m` : String(s));
export const bold = wrap(1, 22);
export const dim = wrap(2, 22);
export const red = wrap(31, 39);
export const green = wrap(32, 39);
export const yellow = wrap(33, 39);
export const cyan = wrap(36, 39);
export const OK = on ? green('✓') : 'ok';
export const FAIL = on ? red('✗') : 'FAIL';
