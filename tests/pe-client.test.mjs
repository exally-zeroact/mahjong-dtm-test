/* pe-client.test.mjs — P-e (b) 画面の合図（pe_sadame v1.1 §1.3）の形の見張り
 * js/ と lib/ の全ての .channel( を数えて：
 *   C1 どの管も config.private: true（鍵つき＝部屋の人だけが受ける・倉庫の決まり mj_rt_recv）
 *   C2 画面からの broadcast の送り（.send( / httpSend）が0（合図は倉庫の commit＝mj_w_signal だけ）
 *   C3 subscribe は go の中だけ・go は realtime.setAuth() の後（p.then(go, go)）＝鍵を渡してから入る
 *   C4 管を開く所の数（部屋・リーグの2か所）が減っていない（数え漏れの見張り）
 * 使い方: node tests/pe-client.test.mjs  /  node tests/pe-client.test.mjs --self-test（js をわざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['js', 'lib'];
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const files = () => {
  const out = [];
  for (const d of DIRS) {
    const dir = path.join(ROOT, d);
    if (!fs.existsSync(dir)) continue;
    for (const n of fs.readdirSync(dir)) if (/\.(m?js)$/.test(n)) out.push(path.join(d, n).replace(/\\/g, '/'));
  }
  return out.sort();
};

// 1つの「中身の束」（名前 → 字）を調べる。壊した字を差し込めるように束で渡す
function check(srcs, quiet) {
  let p = 0, f = 0;
  const ok = (n, c, got) => { if (c) p++; else { f++; if (!quiet) console.log('  ✗ ' + n + (got === undefined ? '' : ' — ' + JSON.stringify(got))); } if (c && !quiet) console.log('  ✓ ' + n); };
  let chans = 0, sends = 0;
  const where = [];
  for (const [name, s] of Object.entries(srcs)) {
    const lines = s.split('\n');
    lines.forEach((ln, i) => {
      const at = name + ':' + (i + 1);
      if (/^\s*(\/\/|\*)/.test(ln)) return; // 注の行は数えない
      if (/\.channel\(/.test(ln)) {
        chans++; where.push(at);
        ok('C1 ' + at + ' private: true', /\.channel\([^)]*\{\s*config:\s*\{\s*private:\s*true\s*\}/.test(ln), ln.trim());
      }
      if (/\.send\(|httpSend\(/.test(ln)) { sends++; ok('C2 ' + at + ' 画面から送らない', false, ln.trim()); }
      if (/\.subscribe\(/.test(ln)) {
        ok('C3 ' + at + ' subscribe は go の中だけ', /const go = \(\) => \{/.test(ln), ln.trim());
      }
    });
    if (/\.channel\(/.test(s)) {
      const iAuth = s.indexOf('realtime.setAuth()');
      const iThen = s.indexOf('p.then(go, go)');
      const iGo = s.indexOf('const go = () =>');
      ok('C3 ' + name + ' setAuth() がある', iAuth >= 0);
      ok('C3 ' + name + ' go は setAuth の後に then で呼ぶ', iAuth >= 0 && iThen > iAuth && iGo >= 0 && iGo < iThen, { iAuth, iGo, iThen });
      ok('C3 ' + name + ' setAuth が無い時も go（else go()）', /if \(p && p\.then\) p\.then\(go, go\); else go\(\);/.test(s));
      const nCh = (s.match(/\.channel\(/g) || []).length, nAuth = (s.match(/realtime\.setAuth\(\)/g) || []).length;
      ok('C3 ' + name + ' 管ごとに setAuth（' + nCh + '/' + nAuth + '）', nAuth >= nCh, { nCh, nAuth });
    }
  }
  ok('C2 画面からの送り（.send( / httpSend）は0', sends === 0, sends);
  ok('C4 管を開く所は2か所（部屋・リーグ）', chans === 2, where);
  ok('C4 部屋とリーグの両方で開く', where.some((w) => w.startsWith('js/gamen-room.mjs')) && where.some((w) => w.startsWith('js/gamen-league.mjs')), where);
  return { p, f };
}

const all = () => Object.fromEntries(files().map((n) => [n, read(path.join(ROOT, n))]));
const self = process.argv.includes('--self-test');
if (!self) {
  console.log('■ P-e (b) 画面の合図の形（js/・lib/ の .channel(／pe_sadame v1.1 §1.3）');
  const { p, f } = check(all(), false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
} else {
  const base = all();
  const R = 'js/gamen-room.mjs', L = 'js/gamen-league.mjs';
  const MUT = [
    ['部屋を private: false に戻す', R, "c = sb().channel(key, { config: { private: true } });", "c = sb().channel(key, { config: { private: false } });"],
    ['リーグを private: false に戻す', L, "h.c = sb().channel(key, { config: { private: true } });", "h.c = sb().channel(key, { config: { private: false } });"],
    ['部屋の config を外す', R, "c = sb().channel(key, { config: { private: true } });", 'c = sb().channel(key);'],
    ['部屋から送りを戻す', R, '  function aizuOut() {}', "  function aizuOut(d) { try { chan.send({ type: 'broadcast', event: 'w', payload: { v: d } }); } catch {} }"],
    ['リーグから httpSend', L, '  chans.set(rid, h);', "  chans.set(rid, h); try { sb().channel(key).httpSend('w', {}); } catch {}"],
    ['部屋で on に subscribe を繋ぐ（鍵の前に入る）', R, "c.on('broadcast', { event: 'w' }, (m) => { if (chan === c) aizuIn(m && m.payload); });", "c.on('broadcast', { event: 'w' }, (m) => { if (chan === c) aizuIn(m && m.payload); }).subscribe(() => {});"],
    ['リーグで on に subscribe を繋ぐ', L, "h.c.on('broadcast', { event: 'w' }, () => { if (chans.get(rid) === h) h.ar.poke(); });", "h.c.on('broadcast', { event: 'w' }, () => { if (chans.get(rid) === h) h.ar.poke(); }).subscribe(() => {});"],
    ['部屋の setAuth を消す', R, "try { p = sb().realtime.setAuth(); } catch { /* 鍵が渡せなくても入ってみる（lib も入る時に鍵を引く） */ }", ''],
    ['リーグの setAuth を消す', L, 'try { p = sb().realtime.setAuth(); } catch { /* 鍵が渡せなくても入ってみる */ }', ''],
    ['部屋で then を待たずに go', R, '      if (p && p.then) p.then(go, go); else go();', '      go();'],
    ['リーグで setAuth が無い時に入らない', L, '    if (p && p.then) p.then(go, go); else go();', '    if (p && p.then) p.then(go, go);'],
    ['3つ目の管を private: false で足す', 'js/gamen-home.mjs', null, "\nexport function x9() { return sb().channel('k', { config: { private: false } }); }\n"],
  ];
  let p = 0, f = 0;
  console.log('[pe-client --self-test] js をわざと壊して赤になるか');
  if (check(base, true).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, file, from, to] of MUT) {
    const s = base[file];
    if (s === undefined || (from !== null && !s.includes(from))) { f++; console.log('  ✗ ' + n + ' — 壊す所が ' + file + ' に無い'); continue; }
    const mut = { ...base, [file]: from === null ? s + to : s.replace(from, to) };
    if (check(mut, true).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f));
  process.exit(f ? 1 : 0);
}
