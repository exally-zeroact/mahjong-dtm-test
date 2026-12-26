/* DRAFTS-PEEK：部屋の頁の grabDrafts を本文のまま切り出して回す（正解は手書き）。
 * peek＝何も空にしない・供託と対局前の得点の中身も出す／peek でない＝今まで通りの行と空にし方。--self-test＝わざと壊して赤になるか */
import { readFileSync } from 'node:fs';
import { lostText, mochiLines } from '../lib/drafts.mjs';
const ROOM = readFileSync(new URL('../js/gamen-room.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = ROOM.indexOf('  function grabDrafts('), z = ROOM.indexOf('\n    return L;\n  }', a);
if (a < 0 || z < 0) { console.log('NG grabDrafts が見つからない'); process.exit(1); }
const SRC = ROOM.slice(a, z) + '\n    return L;\n  }';
const pt = (x) => (x === 0 ? '0' : (x < 0 ? '−' : '') + (Math.abs(x) / 10).toFixed(1));
const PEOPLE = [{ member_id: 'a', name: 'あ', value: 0, chip: 0 }, { member_id: 'b', name: 'い', value: -125, chip: 3 }];
/* 部屋の頁の持ち物の代わり。s＝打ちかけの6つ・fix＝直しの枚の欄の字 */
function room(src, s, fix) {
  const env = { lostText, mochiLines, PEOPLE, pt, s: { entry: null, picking: null, prefill: null, fixing: null, mochiForm: null, mochiOpen: false, ...s }, fix };
  return new Function('env', `
    const { lostText, mochiLines, PEOPLE } = env, mochiPtText = env.pt;
    let { entry, picking, prefill, fixing, mochiForm, mochiOpen } = env.s;
    const page = 'edit', NM = { a: 'あ', b: 'い' }, nameOf = (m) => NM[m];
    const st = { hanchans: [{ hanchan_id: 'h1', cells: [300, 200] }], tables: [{ table_id: 't1', label: '1卓', mochi_rate: 50 }] };
    const el = { querySelector: (q) => (q === '#sFixV' && env.fix !== undefined ? { value: env.fix } : null) };
    const readCells = () => { throw new Error('欄が無いのに読んだ'); };
    const boxNum = (n) => String(n), hanText = (t, h, no) => '半荘' + no;
    const mochiPeople = () => PEOPLE, tableView = () => ({ rate: 50 }), mochiCv0 = () => 20;
    ${src}
    return { grab: grabDrafts, now: () => JSON.stringify({ entry, picking, prefill, fixing, mochiForm, mochiOpen }) };`)(env);
}
const E = (x) => ({ tid: 't1', no: 2, seats: ['a', 'b'], cells: ['', ''], ...x });
const FM = (x) => ({ tid: 't1', vals: { a: '0', b: '−12.5' }, chips: { a: '0', b: '3' }, rate: '50', r0txt: '50', cv: '2.0', cv0txt: '2.0', adding: null, ...x });
const ALL = () => ({ entry: E({ cells: ['310', ''], lost: '1000' }), picking: { carry: { a: '12', b: '' } }, prefill: { seats: ['a', 'b'], cells: [null, 7] }, fixing: { t: 't1', m: 'b', kind: 'chip' }, mochiForm: FM({ vals: { a: '30', b: '−12.5' } }), mochiOpen: true });
/* [名, 打ちかけ, 直しの枚の欄, 見るだけの行, 今まで通りの行] */
const ROWS = [
  ['何も無い', {}, undefined, [], []],
  ['点', { entry: E({ cells: ['310', ' '] }) }, undefined, ['半荘2：あ 310'], ['半荘2：あ 310']],
  ['直しは変えた箱だけ', { entry: E({ hanchan_id: 'h1', cells: ['300', '210'], lost: '0', orig: { lost: 0 } }) }, undefined, ['直し中の点（半荘2：い 210）'], ['直し中の点（半荘2：い 210）']],
  ['点と供託', { entry: E({ cells: ['310', ''], lost: '1,000' }) }, undefined, ['半荘2：あ 310・消えた供託 1,000'], ['半荘2：あ 310']],
  ['供託だけ', { entry: E({ lost: '1000' }) }, undefined, ['半荘2：消えた供託 1000'], []],
  ['選び直し', { picking: { carry: { a: '12', b: '' } } }, undefined, ['あ 12'], ['あ 12']],
  ['取り込み', { prefill: { seats: ['a', 'b'], cells: [null, 7] } }, undefined, ['い 7'], ['い 7']],
  ['直しの枚', { fixing: { t: 't1', m: 'b', kind: 'chip' } }, ' 4 ', ['直しかけの枚（1卓 い チップ 4枚）'], ['直しかけの枚（1卓 い チップ 4枚）']],
  ['対局前・変えていない', { mochiForm: FM(), mochiOpen: true }, undefined, [], []],
  ['対局前・得点', { mochiForm: FM({ vals: { a: '30', b: '−12.5' } }), mochiOpen: true }, undefined, ['対局前の得点：あ 30'], ['対局前の得点の打ちかけ']],
  ['対局前・卓がもう無い', { mochiForm: FM({ tid: 'tX' }), mochiOpen: true }, undefined, ['対局前の得点の打ちかけ'], ['対局前の得点の打ちかけ']],
  ['全部', ALL(), '4',
    ['半荘2：あ 310・消えた供託 1000', 'あ 12', 'い 7', '直しかけの枚（1卓 い チップ 4枚）', '対局前の得点：あ 30'],
    ['半荘2：あ 310', 'あ 12', 'い 7', '直しかけの枚（1卓 い チップ 4枚）', '対局前の得点の打ちかけ']],
];
const EMPTY = JSON.stringify({ entry: null, picking: null, prefill: null, fixing: null, mochiForm: null, mochiOpen: false });
function run(src) {
  const bad = []; let n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(name + ' got=' + JSON.stringify(got)); };
  for (const [name, s, fix, peek, plain] of ROWS) {
    try {
      const r = room(src, JSON.parse(JSON.stringify(s)), fix), before = r.now();
      eq(name + '・見るだけ', r.grab(true), peek);
      eq(name + '・見るだけの2回目', r.grab(true), peek);
      eq(name + '・見るだけは何も空にしない', r.now(), before);
      eq(name + '・その後の今まで通り', r.grab(), plain);
      eq(name + '・今まで通りは全部空にする', r.now(), EMPTY);
    } catch (e) { n++; bad.push(name + ' ' + e.message); }
  }
  return { n, bad };
}
if (process.argv.includes('--self-test')) {
  const M = [
    ['点を空にする', 'if (!peek) entry = null;', 'entry = null;'],
    ['選び直しを空にする', 'if (!peek) picking = null;', 'picking = null;'],
    ['取り込みを空にする', 'if (!peek) prefill = null;', 'prefill = null;'],
    ['直しの枚を空にする', 'if (!peek) fixing = null;', 'fixing = null;'],
    ['対局前を空にする', 'if (!peek) { mochiForm = null; mochiOpen = false; }', 'mochiForm = null; mochiOpen = false;'],
    ['供託を落とす', 'if (peek && lostText(entry)) parts.push(lostText(entry));', ''],
    ['今までの行にも供託', 'if (peek && lostText(entry))', 'if (lostText(entry))'],
    ['対局前の中身を出さない', 'if (peek && lt)', 'if (false)'],
    ['今までの行にも対局前の中身', 'if (peek && lt)', 'if (lt)'],
    ['今まで通りが空にしない', 'if (!peek) entry = null;', ''],
  ];
  let red = 0;
  for (const [name, x, y] of M) {
    if (SRC.split(x).length !== 2) { console.log('NG 当たらない壊し：' + name); continue; }
    if (run(SRC.replace(x, () => y)).bad.length) red++; else console.log('NG 赤にならない：' + name);
  }
  console.log('self-test 赤 ' + red + '/' + M.length); process.exit(red === M.length ? 0 : 1);
}
const r = run(SRC);
for (const b of r.bad) console.log('NG ' + b);
console.log('drafts-room ' + (r.n - r.bad.length) + '/' + r.n); process.exit(r.bad.length ? 1 : 0);
