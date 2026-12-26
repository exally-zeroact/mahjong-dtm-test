/* DRAFTS-PEEK：打ちかけの字の行＝正解は手書き。--self-test＝わざと壊して赤になるか */
import { readFileSync } from 'node:fs';
const SRC = readFileSync(new URL('../lib/drafts.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const loadSrc = (s) => import('data:text/javascript;base64,' + Buffer.from(s + '\n//' + Math.random()).toString('base64'));
const pt = (x) => (x === 0 ? '0' : (x < 0 ? '−' : '') + (Math.abs(x) / 10).toFixed(1));
const P = [{ member_id: 'a', name: 'あ', value: 0, chip: 0 }, { member_id: 'b', name: 'い', value: -125, chip: 3 }];
const F = (x) => ({ vals: { a: '0', b: '−12.5' }, chips: { a: '0', b: '3' }, rate: '50', r0txt: '50', cv: '2.0', cv0txt: '2.0', adding: null, ...x });
async function run(src) {
  const { lostText, mochiLines } = await loadSrc(src);
  const bad = []; let n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(name + ' got=' + JSON.stringify(got)); };
  eq('供託なし', lostText(null), '');
  eq('供託 0（新しい）', lostText({ lost: '0' }), '');
  eq('供託 空', lostText({ lost: '' }), '');
  eq('供託 1000（新しい）', lostText({ lost: '1,000' }), '消えた供託 1,000');
  eq('供託 直し・同じ', lostText({ lost: '1000', orig: { lost: 1000 } }), '');
  eq('供託 直し・0 へ', lostText({ lost: '0', orig: { lost: 1000 } }), '消えた供託 0');
  eq('form なし', mochiLines(null, P, pt), []);
  eq('変えていない', mochiLines(F(), P, pt), []);
  eq('得点', mochiLines(F({ vals: { a: '30.5', b: '−12.5' } }), P, pt), ['対局前の得点：あ 30.5']);
  eq('得点 2人・途中の字と空', mochiLines(F({ vals: { a: '−', b: '' } }), P, pt), ['対局前の得点：あ −・い 空']);
  eq('チップ', mochiLines(F({ chips: { a: '5', b: '3' } }), P, pt), ['対局前のチップ・祝儀の枚：あ 5']);
  eq('レート', mochiLines(F({ rate: '100' }), P, pt), ['レート（1pt＝）：100']);
  eq('レートを空へ', mochiLines(F({ rate: '' }), P, pt), ['レート（1pt＝）：空']);
  eq('チップの値', mochiLines(F({ cv: '5' }), P, pt), ['チップ1枚 pt：5']);
  eq('名前', mochiLines(F({ adding: ' う ' }), P, pt), ['足す人の名前：う']);
  eq('名前の欄を開いただけ', mochiLines(F({ adding: '' }), P, pt), []);
  const f = F({ vals: { a: '1', b: '2' }, chips: { a: '3', b: '4' }, rate: '5', cv: '6', adding: 'え' }), before = JSON.stringify(f);
  const all = ['対局前の得点：あ 1・い 2', '対局前のチップ・祝儀の枚：あ 3・い 4', 'レート（1pt＝）：5', 'チップ1枚 pt：6', '足す人の名前：え'];
  eq('全部', mochiLines(f, P, pt), all);
  eq('2回目も同じ', mochiLines(f, P, pt), all);
  eq('元を変えない', JSON.stringify(f), before);
  return { n, bad };
}
if (process.argv.includes('--self-test')) {
  const M = [
    ['直しの元を見ない', "entry && entry.orig ? String(entry.orig.lost || 0) : '0'", "'0'"],
    ['供託を出さない', "'消えた供託 ' + v", "''"],
    ['変えていない得点も出す', 'v !== undefined && t(v) !== ptText(p.value)', 'v !== undefined'],
    ['変えていない枚も出す', 'c !== undefined && t(c) !== String(p.chip)', 'c !== undefined'],
    ['得点を落とす', "if (pts.length) L.push('対局前の得点：' + pts.join('・'));", ''],
    ['枚を落とす', "if (chips.length) L.push('対局前のチップ・祝儀の枚：' + chips.join('・'));", ''],
    ['レートを落とす', 't(form.rate) !== t(form.r0txt)', 'false'],
    ['チップの値を落とす', 't(form.cv) !== t(form.cv0txt)', 'false'],
    ['名前を落とす', 'if (t(form.adding))', 'if (false)'],
    ['元を空にする', '  return L;\n}', '  form.adding = null; return L;\n}'],
  ];
  let red = 0;
  for (const [name, a, b] of M) {
    if (SRC.split(a).length !== 2) { console.log('NG 当たらない壊し：' + name); continue; }
    const r = await run(SRC.replace(a, () => b));
    if (r.bad.length) red++; else console.log('NG 赤にならない：' + name);
  }
  console.log('self-test 赤 ' + red + '/' + M.length); process.exit(red === M.length ? 0 : 1);
}
const r = await run(SRC);
for (const b of r.bad) console.log('NG ' + b);
console.log('drafts ' + (r.n - r.bad.length) + '/' + r.n); process.exit(r.bad.length ? 1 : 0);
