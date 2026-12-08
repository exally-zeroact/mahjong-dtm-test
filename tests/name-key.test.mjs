/* name-key.test.mjs — ★名前のそろえた字★（lib/name-key.mjs）が手で決めた答えを出すか
 * =============================================================================
 * 倉庫の mahjong_private.mj_name_key と同じ字になるかは tests/name-key.live.mjs（鍵が要る＝手元）。
 * ここは「手順そのもの」を手で決めた答えで縛る（手順を変えたら NAME_KEY_VER を上げて、ここも直す）。
 * 使い方: node tests/name-key.test.mjs
 */
import { nameKey, NAME_KEY_VER, SPACES, makeNfkc } from '../lib/name-key.mjs';
import { ALLOW_R, COMPOK_R } from '../lib/name-key-tables.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';
const cp = (...xs) => String.fromCodePoint(...xs);

const CASES = [
  ['カタカナはひらがなに', 'コウオツ', 'こうおつ'],
  ['ひらがなはそのまま', 'こうおつ', 'こうおつ'],
  ['半角カナ（濁点つき）は全角→ひらがな', 'ｶﾞｷﾞ', 'がぎ'],
  ['ヴ・ヵ・ヶ・ヽ・ヾ も寄せる', 'ヴヵヶヽヾ', 'ゔゕゖゝゞ'],
  ['ヷ（U+30F7）は対のひらがなが無い＝そのまま', 'ヷ', 'ヷ'],
  ['のばし棒ーは消さない', 'コーヒー', 'こーひー'],
  ['全角英字は半角の小文字に', 'ＡＢｃ', 'abc'],
  ['半角の大文字は小文字に', 'TSU', 'tsu'],
  ['A〜Z の外の大文字は変えない（Ä・İ）', 'ÄİZ', 'Äİz'],
  ['丸数字は NFKC でほどく', '甲①', '甲1'],
  ['全角の空白と半角の空白を消す', ' 甲　乙 ', '甲乙'],
  ['タブ・改行・幅0の空白・BOM を消す', '\t甲\n\u200b乙\ufeff', '甲乙'],
  ['U+2003（全角幅の空白）も NFKC の後に消える', '甲\u2003乙', '甲乙'],
  ['漢字はそのまま', '甲乙丙', '甲乙丙'],
  ['記号はそのまま', 'つー(仮)', 'つー(仮)'],
  ['空の字は空', '', ''],
  ['null は空（倉庫は strict で null）', null, ''],
  ['カタカナと全角英字と空白が混ざっても同じ人', 'ツー　Ａ', 'つーa'],
  /* onebad_n23_sadame v7 §3(a)(g)：倉庫（Unicode 15.1）が変えない字は変えない・前後は今まで通り */
  ['倉庫が知らない字（U+1CCF0）は変えず、前後は今まで通り', 'Ａ' + cp(0x1ccf0) + 'ア', 'a' + cp(0x1ccf0) + 'あ'],
  ['U+A7F1 も変えない', 'ﾊ' + cp(0xa7f1), 'は' + cp(0xa7f1)],
  ['か＋U+3099＋保留の字＝か゛は合成・保留の字はそのまま', 'が' + cp(0x1ccf0), 'が' + cp(0x1ccf0)],
  ['倉庫が合成しない新しい組（U+16D63 U+16D67）は合成しない', cp(0x16d63, 0x16d67), cp(0x16d63, 0x16d67)],
  ['新しい合成字 U+16D69 はそのまま', cp(0x16d69), cp(0x16d69)],
  ['ハングルは今まで通り', '한글', '한글'],
];

let p = 0, f = 0;
for (const [name, input, want] of CASES) {
  const got = nameKey(input);
  if (got === want) { p++; console.log(`  ✓ ${name}`); }
  else { f++; console.log(`  ✗ ${name} — ${JSON.stringify(input)} → ${JSON.stringify(got)}（欲しい ${JSON.stringify(want)}）`); }
}
/* 表から1字抜くと、その字は変わらない（表が効いている＝壊しの見立て） */
{
  const noA = ALLOW_R.flatMap(([a, b]) => (a <= 0xff21 && 0xff21 <= b ? [[a, 0xff20], [0xff22, b]].filter(([x, y]) => x <= y) : [[a, b]]));
  const g1 = nameKey('Ａ', makeNfkc(noA, COMPOK_R));
  const noC = COMPOK_R.flatMap(([a, b]) => (a <= 0x304c && 0x304c <= b ? [[a, 0x304b], [0x304d, b]].filter(([x, y]) => x <= y) : [[a, b]]));
  const g2 = nameKey('が', makeNfkc(ALLOW_R, noC));
  const g3 = nameKey(cp(0x16d63, 0x16d67), makeNfkc(ALLOW_R, [...COMPOK_R, [0x16d69, 0x16d69]].sort((x, y) => x[0] - y[0])));
  for (const [n, ok] of [['ALLOW から Ａ を抜くと Ａ は変わらない', g1 === 'Ａ'], ['COMPOK から が を抜くと か゛は合成しない', g2 === 'が'], ['COMPOK に U+16D69 を足すと合成する（表が答えを決めている）', g3 === cp(0x16d69)]]) {
    if (ok) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n); }
  }
  /* tane の名：新しい合成の組と合成字の2種は倉庫で別の名＝rulesOk も ok（v6 止め2・部屋の門が rules_bad にならない） */
  const r = defaultRules(4);
  const tr = rulesOk({ ...r, tane_custom: [{ id: 'a', name: cp(0x16d63, 0x16d67), pt10: 10, sum0: true }, { id: 'b', name: cp(0x16d69), pt10: 10, sum0: true }] }, 4);
  if (tr && tr.ok !== false) { p++; console.log('  ✓ tane の名 U+16D63 U+16D67 と U+16D69 の2種は rulesOk で ok'); }
  else { f++; console.log('  ✗ tane の名 U+16D63 U+16D67 と U+16D69 が rulesOk で落ちた ' + JSON.stringify(tr).slice(0, 120)); }
}
/* 版と空白の数は倉庫の関数と組（変えたら倉庫も変える） */
if (NAME_KEY_VER === 1) { p++; console.log('  ✓ NAME_KEY_VER は 1'); } else { f++; console.log(`  ✗ NAME_KEY_VER が ${NAME_KEY_VER}（倉庫の関数と一緒に変えたか）`); }
if (SPACES.size === 13) { p++; console.log('  ✓ 消す空白は13字'); } else { f++; console.log(`  ✗ 消す空白が ${SPACES.size} 字`); }
console.log(`\n${p} passed, ${f} failed`);
process.exitCode = f ? 1 : 0;
