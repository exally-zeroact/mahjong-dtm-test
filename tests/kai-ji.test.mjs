/* kai-ji.test.mjs — 5w §5（5w_sadame_v3.md v3.6・v2.3 §1）：半荘の名（「N回戦 M回目」「M回」）を作るのは gamen-room の hanText・newText・rowText の3つだけ。
 * js/gamen-room.mjs のコメントでない行で、番号に「回目」を付ける式（+ '回目）と、番号（no・.no・m）に「回」を付ける式（+ '回'）が、
 * この3つの関数の外に0か所であることを数える（行番号の除き一覧は持たない）。
 * 自己確認（--self-test も毎回も）：5w の前の字（r.no + '回目：…'・e.no + '回目の点を'・addNo(v) + '回目の点を入れる'・r.no + '回</button>'）を1つずつ足すと赤 4/4。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'js/gamen-room.mjs'), 'utf8').replace(/\r\n/g, '\n');
const FNS = ['hanText', 'newText', 'rowText'];
const SHAPES = [/\+\s*'回目/, /(?:\bno|\.no|\bm)\s*\+\s*'回(?!戦|目)/];
function leaks(src) {
  const lines = src.split('\n'), out = [];
  let inFn = null, depth = 0, inCmt = false;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (inCmt) { if (l.includes('*/')) { inCmt = false; l = l.slice(l.indexOf('*/') + 2); } else continue; }
    if (/^\s*\/\*/.test(l) && !l.includes('*/')) { inCmt = true; continue; }
    if (/^\s*(\/\/|\*)/.test(l)) continue;
    const code = l.replace(/\s\/\/ .*$/, '');
    if (!inFn) { const m = code.match(/^\s*function (\w+)\(/); if (m && FNS.includes(m[1])) { inFn = m[1]; depth = 0; } }
    if (inFn) {
      depth += (code.match(/\{/g) || []).length - (code.match(/\}/g) || []).length;
      if (depth <= 0 && /\}\s*$/.test(code)) inFn = null;
      continue;
    }
    if (SHAPES.some((re) => re.test(code))) out.push((i + 1) + ': ' + code.trim().slice(0, 120));
  }
  return out;
}
let pass = 0, fail = 0;
const ok = (name, c, why = '') => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
console.log('kai-ji（5w §5 半荘の名は3つの関数だけ）');
for (const f of FNS) ok('関数 ' + f + ' が在る', SRC.includes('  function ' + f + '('));
const now = leaks(SRC);
ok('3つの関数の外で番号に「回目」「回」を付ける式 0', now.length === 0, now.join(' | '));
const OLD = [
  "    if (r.why === 'sum') return r.no + '回目：素点の合計が ' + diffText(r.diff) + '（計に入れていません）';",
  "    bar({ back: '対局', onBack: toRoom, title: e.no + '回目の点を' + (e.hanchan_id ? '直す' : '入れる') });",
  "    h += '<button class=\"btn btn-main r-add\" id=\"rAdd\">' + addNo(v) + '回目の点を入れる</button>';",
  "      h += '<th><button class=\"r-no\">' + r.no + '回</button></th>';",
];
let red = 0;
for (const o of OLD) { const at = SRC.indexOf('\n  function renderTable('); if (leaks(SRC.slice(0, at) + '\n' + o + SRC.slice(at)).length) red++; }
ok('自己確認：5w の前の字を1つずつ足すと赤 ' + red + '/' + OLD.length, red === OLD.length);
console.log(pass + ' ok / ' + fail + ' ng');
console.log('KEKKA ' + JSON.stringify({ passed: pass, failed: fail, mimiso: 0 }));
process.exit(fail ? 1 : 0);
