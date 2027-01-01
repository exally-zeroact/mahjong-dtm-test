/* CUSTOM-A2（定め v4 の8）：作る画面の自由な項目の誤りの字 taneErr。字は定めの紙から手で写した物・★okTane（rulesOk）が通す⇔taneErr が null★を総当たりで突き合わせる
 * 使い方: node tests/custom-a2.test.mjs ／ --self-test（lib の写しを壊して赤になるか） */
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
const here = dirname(fileURLToPath(import.meta.url));
if (process.argv.includes('--self-test')) selfTest();
const { rulesOk, defaultRules, taneErr } = await import(process.env.CUSTA2_LIB ? pathToFileURL(process.env.CUSTA2_LIB).href : '../lib/rules.mjs');
let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + ' — ' + why); } };
const I = (name, pt10 = 10, id = 'a1', sum0 = true) => ({ id, name, pt10, sum0 });
const is = (name, v, want) => { const got = taneErr(v); ok(name, got === want, JSON.stringify(got)); };
is('項目なし＝通る', [], null);
is('名前10字・0.1pt・999.9pt＝通る', [I('あいうえおかきくけこ', 1), I('W', 9999, 'b2')], null);
is('前後の空白は数えない（10字＋空白）＝通る', [I(' 1234567890 ')], null);
is('1行目の名前が空', [I('')], '1つ目の項目の名前を入れてください。');
is('2行目が空白だけ', [I('花'), I('  ', 10, 'b2')], '2つ目の項目の名前を入れてください。');
is('11字', [I('あいうえおかきくけこさ')], '1つ目の項目の名前は10字までです。');
is('同じ名前', [I('花'), I('花', 20, 'b2')], '項目の名前「花」が2つあります。別の名前にしてください。');
is('チップ（半角も同じ）', [I('ﾁｯﾌﾟ')], '「ﾁｯﾌﾟ」は項目の名前に使えません。');
is('祝儀', [I('祝儀')], '「祝儀」は項目の名前に使えません。');
is('祝儀の前後に空白＝字は空白を除いて言う', [I(' 祝儀 ')], '「祝儀」は項目の名前に使えません。');
is('pt が空（null）', [I('花', null)], '1つ目の項目の1枚の pt は 0.1〜999.9 です。');
is('pt 0', [I('花', 0)], '1つ目の項目の1枚の pt は 0.1〜999.9 です。');
is('pt 1000.0', [I('花'), I('鳥', 10000, 'b2')], '2つ目の項目の1枚の pt は 0.1〜999.9 です。');
is('外へ払う種は数えない（画面に出ない）＝1つ目', [I('場代', 10, 'z9', false), I('')], '1つ目の項目の名前を入れてください。');
is('外へ払う種と同じ名前', [I('場代', 10, 'z9', false), I('場代')], '項目の名前「場代」が2つあります。別の名前にしてください。');
is('6つ', ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => I('名' + x, 10, x)), '項目が正しくありません。');
is('id が同じ', [I('花'), I('鳥')], '項目が正しくありません。');
// 両向き：1つ・2つの並びの総当たり
const R = defaultRules(4), NM = ['花', ' 花 ', '', ' ', '　', 'チップ', 'ﾁｯﾌﾟ', 'やきとり', '<!--', 'a"b', '1234567890', ' 1234567890 ', '12345678901', null], PT = [null, NaN, 0, 1, 1.5, 9999, 10000, '5'], ID = ['a1', 'A1', '', 'abcdefghi'];
let n = 0, good = 0; const bad = [];
const pair = (v) => { n++; const a = rulesOk({ ...R, tane_custom: v }).ok, b = taneErr(v) === null; if (a) good++; if (a !== b) bad.push(JSON.stringify(v)); };
for (const a of NM) for (const pt of PT) for (const id of ID) for (const s of [true, false, 1]) { const x = { id, name: a, pt10: pt, sum0: s }; pair([x]); pair([x, I('花', 10, 'b2')]); pair([I('鳥', 10, 'b2', false), x]); }
ok('rulesOk が通す⇔taneErr が null（' + n + '通り・通る ' + good + '）', bad.length === 0 && good > 50 && n - good > 50, bad.slice(0, 3).join(' '));
console.log('custom-a2: ' + p + '/' + (p + f));
process.exit(f ? 1 : 0);

function selfTest() {
  const src = readFileSync(join(here, '../lib/rules.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const BREAKS = [
    ['okTane を見ない', '  if (okTane(v)) return null;\n', ''],
    ['何でも通す', "  const other = '項目が正しくありません。';", "  return null; const other = '項目が正しくありません。';"],
    ['同じ名前を言わない', "if (keys.has(key)) return '項目の名前「'", "if (false) return '項目の名前「'"],
    ['画面に出ない種も数える', 'if (!out) n++;', 'n++;'],
    ['空白を除かない', 'const nm = btrim(e.name), key', 'const nm = e.name, key'],
  ];
  let red = 0;
  const dir = mkdtempSync(join(tmpdir(), 'custa2-'));
  try {
    for (const x of readdirSync(join(here, '../lib'))) if (x.endsWith('.mjs')) copyFileSync(join(here, '../lib', x), join(dir, x));
    for (const [name, a, b] of BREAKS) {
      if (src.split(a).length !== 2) { console.log('  ✗ 壊しの目当てが lib に1つでない：' + name); continue; }
      writeFileSync(join(dir, 'rules.mjs'), src.replace(a, () => b));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, CUSTA2_LIB: join(dir, 'rules.mjs') }, encoding: 'utf8' });
      if (r.status === 1 && /custom-a2: \d+\/\d+/.test(r.stdout)) { red++; console.log('  ✓ 赤になった：' + name); } else console.log('  ✗ 赤にならない（か落ちた）：' + name + ' ' + String(r.stderr).slice(0, 200));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('\nself-test ' + red + '/' + BREAKS.length);
  console.log(red + ' passed, ' + (BREAKS.length - red) + ' failed');
  process.exit(red === BREAKS.length ? 0 : 1);
}
