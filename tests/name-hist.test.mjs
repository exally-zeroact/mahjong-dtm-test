/* name-hist.test.mjs — lib/name-hist.mjs（A33・a33_sadame v1 §3）の期待値
 * 使い方: node tests/name-hist.test.mjs  /  node tests/name-hist.test.mjs --self-test（lib をわざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'lib', 'name-hist.mjs');
const J = JSON.stringify;

async function run(L, quiet) {
  let p = 0, f = 0;
  const eq = (n, got, want) => { if (J(got) === J(want)) { p++; if (!quiet) console.log('  ✓ ' + n); } else { f++; if (!quiet) console.log('  ✗ ' + n + ' got ' + J(got) + ' want ' + J(want)); } };
  try {
    // 直す＝同じ枠で置き換え（司さんの絵：りゅつき→りゅうき）
    eq('直す＝同じ枠のまま新しい名前', L.histRename(['けんいち', 'りゅつき', 'たろう'], 'りゅつき', 'りゅうき'), ['けんいち', 'りゅうき', 'たろう']);
    eq('直す＝先頭の枠', L.histRename(['りゅつき', 'たろう'], 'りゅつき', 'りゅうき'), ['りゅうき', 'たろう']);
    eq('直す＝新しい名前が他の枠に在れば消す（重ねない）', L.histRename(['りゅうき', 'けんいち', 'りゅつき'], 'りゅつき', 'りゅうき'), ['けんいち', 'りゅうき']);
    eq('直す＝古い名前が無ければ何も足さない', L.histRename(['けんいち', 'たろう'], 'りゅつき', 'りゅうき'), ['けんいち', 'たろう']);
    eq('直す＝古い名前の key（カタカナ・全角空白）で当てる', L.histRename(['けんいち', 'リュツキ　'], 'りゅつき', 'りゅうき'), ['けんいち', 'りゅうき']);
    eq('直す＝古い名前の key の重なりも残さない', L.histRename(['りゅつき', 'たろう', 'リュツキ'], 'りゅつき', 'りゅうき'), ['りゅうき', 'たろう']);
    eq('直す＝同じ key の字だけ直す（たろう→タロウ）', L.histRename(['けんいち', 'たろう'], 'たろう', 'タロウ'), ['けんいち', 'タロウ']);
    eq('直す＝空の新しい名前は並びを変えない', L.histRename(['りゅつき'], 'りゅつき', '　'), ['りゅつき']);
    eq('直す＝字でない物は落とす', L.histRename(['りゅつき', 3, null, ''], 'りゅつき', 'りゅうき'), ['りゅうき']);
    eq('直す＝並びでない物は空', L.histRename({ a: 1 }, 'りゅつき', 'りゅうき'), []);
    // 消す
    eq('消す＝その名前だけ', L.histDrop(['けんいち', 'りゅつき', 'たろう'], 'りゅつき'), ['けんいち', 'たろう']);
    eq('消す＝key で当てる（カタカナ）', L.histDrop(['けんいち', 'リュツキ'], 'りゅつき'), ['けんいち']);
    eq('消す＝無い名前は並びのまま', L.histDrop(['けんいち'], 'りゅつき'), ['けんいち']);
    eq('消す＝読めない並びは空', L.histDrop(null, 'りゅつき'), []);
    // 足す（前の rememberName と同じ）
    eq('足す＝先頭へ・同じ key は1つ', L.histAdd(['けんいち', 'たろう'], 'タロウ'), ['タロウ', 'けんいち']);
    const many = Array.from({ length: 30 }, (_, i) => 'n' + i);
    const a = L.histAdd(many, 'new');
    eq('足す＝30 まで', [a.length, a[0], a[29]], [30, 'new', 'n28']);
    eq('上限は 30', L.HIST_MAX, 30);
  } catch (e) { f++; if (!quiet) console.log('  ✗ 止まった ' + String(e && e.stack || e).split('\n')[0]); }
  return { p, f };
}

const self = process.argv.includes('--self-test');
const L0 = await import(pathToFileURL(LIB).href);
if (!self) {
  console.log('■ lib/name-hist.mjs（a33_sadame v1）');
  const { p, f } = await run(L0, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
} else {
  const src = fs.readFileSync(LIB, 'utf8');
  const W = [
    ['直すで後ろに足す（同じ枠でない）', '    if (j === i) out.push(newNm);\n    else if', '    if (j === i) {}\n    else if'],
    ['直すで新しい名前の重なりを消さない', "else if (nameKey(x) !== kn && nameKey(x) !== ko) out.push(x);", "else if (nameKey(x) !== ko) out.push(x);"],
    ['古い名前が無い時に足す', '  if (i < 0) return a;', '  if (i < 0) return [newNm, ...a];'],
    ['消すを字のまま比べる（key でない）', "  return clean(list).filter((x) => nameKey(x) !== k);\n}", "  return clean(list).filter((x) => x !== nm);\n}"],
    ['直すを字のまま当てる', '  const i = a.findIndex((x) => nameKey(x) === ko);', '  const i = a.findIndex((x) => x === oldNm);'],
    ['空の新しい名前でも置き換える', "  if (typeof newNm !== 'string' || kn === '') return a;\n", ''],
    ['上限 31', 'export const HIST_MAX = 30;', 'export const HIST_MAX = 31;'],
  ];
  let p = 0, f = 0;
  console.log('[name-hist --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    const s = src.replace(/\r\n/g, '\n');
    if (!s.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.name-hist.waza.' + p + f + '.mjs');
    fs.writeFileSync(tmp, s.replace(from, to));
    try {
      const Mx = await import(pathToFileURL(tmp).href);
      if ((await run(Mx, true)).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
    } finally { fs.unlinkSync(tmp); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f));
  process.exit(f ? 1 : 0);
}
