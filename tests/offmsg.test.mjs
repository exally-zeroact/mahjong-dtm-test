/* offmsg.test.mjs — OFFMSG（OFFMSG_sadame v3）：ログインの電波の字
 * js/exally-login.js の friendly() が、電波の失敗（supabase の AuthRetryableFetchError status 0・WebKit の Load failed・
 * chromium の Failed to fetch・navigator.onLine false）を「つながりませんでした。電波を確かめてください」にし、
 * サーバーの本当の答え（パス違い等）は電波の字に化けさせない事を期待値で見る。
 * 使い方: node tests/offmsg.test.mjs  /  node tests/offmsg.test.mjs --self-test（friendly をわざと壊して赤になるか） */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'js', 'exally-login.js');
const NET = 'つながりませんでした。電波を確かめてください';
const GEN = 'うまくいきませんでした。少し待ってもう一度押してください';
const BAD = 'メールかパスワードが違います';

function load(src, online) {
  const win = { navigator: { onLine: online }, console: { warn() {}, log() {} } };
  win.window = win;
  vm.runInNewContext(src, { window: win, navigator: win.navigator, console: win.console });
  return win.ExallyLogin.friendly;
}
const rr = (message, status) => { const e = new Error(message); e.name = 'AuthRetryableFetchError'; e.status = status; return e; };

function run(src, quiet) {
  let p = 0, f = 0;
  const ok = (n, c, why) => { if (c) { p++; if (!quiet) console.log('  ✓ ' + n); } else { f++; if (!quiet) console.log('  ✗ ' + n + ' — ' + why); } };
  const on = load(src, true), off = load(src, false);
  const t = (n, fr, e, want) => { const got = fr(e); ok(n, got === want, JSON.stringify(got)); };
  t('①包まれた字の無い失敗（AuthRetryableFetchError status 0・message x）→電波', on, rr('x', 0), NET);
  t('①ダッシュ 包まれた Load failed（実物の形）→電波', on, rr('Load failed', 0), NET);
  t('②包まれていない TypeError Load failed（WebKit）→電波', on, new TypeError('Load failed'), NET);
  t('③TypeError Failed to fetch（chromium）→電波', on, new TypeError('Failed to fetch'), NET);
  t('④The network connection was lost.（WebKit）→電波', on, new TypeError('The network connection was lost.'), NET);
  t('⑤onLine false＋知らない字→電波', off, new Error('x'), NET);
  t('⑥パス違い→メールかパスワードが違います（オンライン）', on, new Error('Invalid login credentials'), BAD);
  t('⑥b パス違い→そのまま（onLine false でも）', off, new Error('Invalid login credentials'), BAD);
  t('⑦AuthRetryableFetchError status 503→汎用の字', on, rr('x', 503), GEN);
  t('⑧知らない字（オンライン）→汎用の字', on, new Error('something odd'), GEN);
  t('⑨登録済み→そのまま', on, new Error('User already registered'), 'そのメールはもう登録されています。ログインしてください');
  return { p, f };
}

const SRC = fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
if (!process.argv.includes('--self-test')) {
  console.log('■ OFFMSG ログインの電波の字（js/exally-login.js friendly）');
  const { p, f } = run(SRC, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}
const MUT = [
  ['name/status の判定を外す', 'e.name === "AuthRetryableFetchError" && e.status === 0', 'false'],
  ['Load failed の字を外す', '|Load failed', ''],
  ['network connection was lost の字を外す', '|network connection was lost', ''],
  ['onLine を見ない', 'navigator.onLine === false', 'false'],
  ['電波の判定を本当の答えより前に置く', null, null],
  ['5xx も電波にする', 'e.status === 0', '(e.status === 0 || e.status >= 500)'],
];
let p = 0, f = 0;
console.log('[offmsg --self-test] friendly をわざと壊して赤になるか');
if (run(SRC, true).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
for (const [n, from, to] of MUT) {
  let m;
  if (from === null) { // 電波の塊を friendly の頭へ動かす
    const a = SRC.indexOf('    // OFFMSG 電波'), b = SRC.indexOf('    // OFFMSG ここまで'), h = SRC.indexOf('var m = String((e && e.message) || e || "");');
    if (a < 0 || b < 0 || h < 0) { f++; console.log('  ✗ ' + n + ' — 壊す所が無い'); continue; }
    const blk = SRC.slice(a, b);
    const cut = SRC.slice(0, a) + SRC.slice(b);
    const hh = cut.indexOf('var m = String((e && e.message) || e || "");') + 'var m = String((e && e.message) || e || "");\n'.length;
    m = cut.slice(0, hh) + blk + cut.slice(hh);
  } else {
    if (!SRC.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が無い'); continue; }
    m = SRC.replace(from, to);
  }
  if (run(m, true).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
}
console.log('\n' + p + ' passed, ' + f + ' failed');
console.log('自己確認: ' + p + '/' + (p + f));
process.exit(f ? 1 : 0);
