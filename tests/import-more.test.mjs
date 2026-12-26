/* import-more.test.mjs — 他の file が export している名前を、読み込まずに使っていないか（RULE_ERR・2026-12-27）
 * 起きた事：gamen-taikyoku.mjs と gamen-league.mjs が RULE_ERR を import せずに使い、部屋・リーグを作る時に
 *   ルールの数で断られると ReferenceError で落ちて、訳の字が画面に出なかった。
 * 見る物：js/*.mjs・lib/*.mjs の export の名前を全部集め、各 file のコード（コメントと字を除く）に在るのに
 *   その file で import も宣言もしていない物＝赤。
 * ★見えない物★：export されていない名前の打ち間違い・${ } の中の使い・同じ名前を別の関数の中だけで宣言した時。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['js', 'lib'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.mjs')).map((f) => d + '/' + f));
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n')]));
// コメント・字・正規表現を空にする（1回で左から読む＝字の中の // をコメントと間違えない）
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|(?<=[=(,:!&|?{};\[]\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\n])+\/[a-z]*/g, (m) => (m[0] === '/' && (m[1] === '*' || m[1] === '/') ? ' ' : "''"));
const names = new Set();
for (const f of files) {
  const b = bare(src[f]);
  for (const m of b.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of b.matchAll(/\bexport\s*\{([^}]*)\}/g)) for (const x of m[1].split(',')) { const n = x.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
}
export function missing(code) {
  const b = bare(code), out = [];
  for (const n of names) {
    const e = n.replace(/\$/g, '\\$');
    // $ は呼び $( だけを数える（正規表現の終わりの $ と間違えない）。使い＝前が . でない・後ろが : でない（物の鍵・a.b は別の物）。三項の「 : 」の前は空白が在る
    if (!new RegExp('(?<![\\w$.]|\\.\\s)' + e + (n === '$' ? '\\(' : '(?![\\w$]|:)')).test(b.replace(/\.\.\./g, ' '))) continue;
    const known = new RegExp('\\bimport\\s*(?:[\\w$]+\\s*,\\s*)?\\{[^}]*(?<![\\w$])' + e + '(?![\\w$])[^}]*\\}').test(b)
      || new RegExp('\\b(?:const|let|var|function\\*?|class)\\s+' + e + '(?![\\w$])').test(b)
      || new RegExp('\\b(?:const|let|var)\\s[^;\\n]*[,{\\[]\\s*(?:[\\w$]+\\s*:\\s*)?' + e + '\\s*[,=}\\]]').test(b)
      || new RegExp('[(,{]\\s*' + e + '\\s*(?:=[^=>][^,)]*)?[,)}][^;\\n]*(?:=>|\\)\\s*\\{)').test(b)
      || new RegExp('[(,{]\\s*' + e + '\\s*(?:=[^=>][^,)]*)?[^;\\n()]*\\)\\s*(?:=>|\\{)').test(b) // 引数の並びの終わり
      || new RegExp('(?<![\\w$.])' + e + '\\s*=>').test(b);
    if (!known) out.push(n);
  }
  return out;
}
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (d ? ' … ' + JSON.stringify(d) : '')); } };
ok('export の名前を拾えている（' + names.size + '）', names.size > 100 && names.has('RULE_ERR') && names.has('ruleKeyErr'));
const bad = files.map((f) => [f, missing(src[f])]).filter((x) => x[1].length);
ok('読み込まずに使っている名前 0（' + files.length + ' 本）', bad.length === 0, bad);
// 自己確認（毎回）：直す前の形に戻すと赤になる
for (const f of ['js/gamen-taikyoku.mjs', 'js/gamen-league.mjs']) {
  ok('壊し：' + f + ' に RULE_ERR[res.key] を戻すと赤', missing(src[f] + '\nfunction zz(res) { return RULE_ERR[res.key]; }\n').includes('RULE_ERR'));
  ok('壊し：' + f + ' の import から ruleKeyErr を外すと赤', missing(src[f].replace(/(import \{[^}]*?), ruleKeyErr/, '$1')).includes('ruleKeyErr'));
}
console.log('\n' + pass + ' ok / ' + fail + ' ng');
console.log('KEKKA ' + JSON.stringify({ passed: pass, failed: fail, mimiso: 0 }));
process.exit(fail ? 1 : 0);
