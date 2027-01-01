/* CUSTOM-B1a（定め v3）：場代など外へ払う項目（sum0:false）の「払う額」と枚のまとめ（seisan の out／outPt10NoRate・outList・outParts・控えの形）。期待値は全部手計算
 * 倉庫の前の止め（wait）はまだ外さない件なので、lib の写しで wait だけを false にした台で確かめる（★止めはいつも先に外し、壊しは別に当てる★）
 * 使い方: node tests/custom-b1a.test.mjs ／ --self-test（写しを壊して赤になるか） */
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { defaultRules } from '../lib/rules.mjs';
const here = dirname(fileURLToPath(import.meta.url)), LIB = join(here, '../lib');
const WAIT = ['wait: x.sum0 === false && xs.some((e) => e.value !== 0)', 'wait: false'];
const one1 = (s, [a, b]) => { if (s.split(a).length !== 2) throw new Error('目当てが lib に1つでない：' + a); return s.replace(a, () => b); };
const copyLib = (dir, edit) => { for (const x of readdirSync(LIB)) if (x.endsWith('.mjs')) copyFileSync(join(LIB, x), join(dir, x)); writeFileSync(join(dir, 'room-state.mjs'), edit(one1(readFileSync(join(LIB, 'room-state.mjs'), 'utf8').replace(/\r\n/g, '\n'), WAIT))); };
if (process.argv.includes('--self-test')) selfTest();
const dir0 = mkdtempSync(join(tmpdir(), 'custb1a-'));
const BR = process.env.CUSTB1A_BREAK ? JSON.parse(process.env.CUSTB1A_BREAK) : null;
copyLib(dir0, (s) => (BR ? one1(s, BR) : s));
process.on('exit', () => rmSync(dir0, { recursive: true, force: true }));
const { emptyState, applyOps, custList, outList, sessionBreakdown, leagueBreakdown, leagueSeisan, sessionSeisan, snapContentOk } = await import(pathToFileURL(join(dir0, 'room-state.mjs')).href);
let p = 0, f = 0;
const J = JSON.stringify, eq = (a, b) => { const k = (o) => J(Object.entries(o).sort()); return k(a) === k(b); };
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const M4 = ['m1', 'm2', 'm3', 'm4'];
const BA = (pt10, name = '場代', id = 'ba') => ({ id, name, pt10, sum0: false });
const KO = { id: 'ko', name: 'リーチ代', pt10: 50, sum0: true };
const RU = (tane, rate = 100) => ({ ...defaultRules(4), rate, chip_pt10: 20, shugi_pt10: 10, hakoshita: false, round: 'gosha', tane_custom: tane });
const run = (st, ops) => { const q = applyOps(st, ops, { direct: true, role: 'kan' }); if (!q.ok) throw new Error(J(q.res)); return q.state; };
const T = (n) => '00000000-0000-4000-8000-0000000000' + n;
/* 開催1つ：部を順に作り、枚を入れる。parts＝[[ルール, {種: {人: 枚}}], …]・han＝false なら半荘なし */
function day(st, sid, date, parts, t0, han = true) {
  st.rules = parts[0][0];
  st = run(st, [{ op: 'session_add', session_id: sid, date, rate: parts[0][0].rate }, { op: 'table_add', table_id: T(t0 + '0'), session_id: sid, label: '卓1' }]);
  if (!han) st = run(st, [{ op: 'table_seats', table_id: T(t0 + '0'), seats: M4 }]);
  parts.forEach(([R, xs], i) => {
    const t = T(t0 + i);
    if (i === 0) { if (han) st = run(st, [{ op: 'hanchan_start', hanchan_id: 'h' + t0, table_id: t, seats: M4, cells: [40000, 30000, 20000, 10000] }]); }
    else st = run(st, [{ op: 'table_rules', table_id: T(t0 + (i - 1)), new_table_id: t, rules: R }]);
    for (const [kind, by] of Object.entries(xs)) for (const [m, v] of Object.entries(by)) st.extras.push({ table_id: t, member_id: m, kind, value: v, version: 1 });
  });
  return st;
}
const base = () => run({ ...emptyState(), rules: RU([]) }, ['甲', '乙', '丙', '丁', '戊'].map((name, i) => ({ op: 'member_add', member_id: 'm' + (i + 1), name })));
const one = (parts, han) => { const st = day(base(), 's1', '2026-11-20', parts, 'a', han); return { st, d: sessionBreakdown(st, 's1'), s: sessionSeisan(st, 's1') }; };
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);

const plain = one([[RU([BA(50)]), {}]]);
{ const x = one([[RU([BA(50)]), { 'c:ba': { m1: 2, m2: 1 } }]]), L = outList(x.d.outParts.rated);
  ok('甲2枚・乙1枚＝甲 1,000・乙 500・合計 1,500', x.s.ok && eq(x.s.out, { m1: 1000, m2: 500 }) && total(x.s.out) === 1500 && eq(x.s.outPt10NoRate, {}), J(x.s));
  ok('同：誰が誰に・点・計は場代の無い時と1点も変わらない', plain.s.pay.length > 0 && J(x.s.pay) === J(plain.s.pay) && eq(x.s.ten, plain.s.ten) && M4.every((m) => J(x.d.by[m].kei) === J(plain.d.by[m].kei)), J([x.s, plain.s]));
  ok('同：枚の行＝場代1行・甲2 乙1・精算の内訳の行（合計0の項目）には出ない', L.length === 1 && L[0].name === '場代' && L[0].by.m1.n === 2 && L[0].by.m2.n === 1 && x.d.cust.length === 0 && custList(x.d.outParts.rated).length === 0, J([L, x.d.cust])); }
{ const x = one([[RU([BA(50)]), { 'c:ba': { m1: 2 } }], [RU([BA(100)]), { 'c:ba': { m1: 1 } }]]), L = outList(x.d.outParts.rated);
  ok('5.0pt で甲2枚 → 10.0pt で甲1枚＝場代 3枚・2,000', x.s.out.m1 === 2000 && L.length === 1 && L[0].by.m1.n === 3 && L[0].by.m1.pt10 === 200, J([x.s.out, L])); }
{ const x = one([[RU([BA(50)], null), { 'c:ba': { m1: 2 } }], [RU([BA(50)], 100), { 'c:ba': { m1: 1 } }]]), A = outList(x.d.outParts.rated), B = outList(x.d.outParts.noRate);
  ok('レートなし2枚とレートあり1枚＝点の節 1枚・500／pt の節 2枚・10.0pt', x.s.out.m1 === 500 && x.s.outPt10NoRate.m1 === 100 && A[0].by.m1.n === 1 && B[0].by.m1.n === 2, J([x.s, A, B])); }
{ const x = one([[RU([BA(50)]), { 'c:ba': { m1: 1 } }]], false);
  ok('半荘なしで甲1枚だけ＝誰が誰には無く・甲 500', x.s.ok && x.s.pay.length === 0 && eq(x.s.out, { m1: 500 }) && Object.values(x.s.ten).every((v) => v === 0), J(x.s)); }
{ const x = one([[RU([BA(50)]), { 'c:ba': { m5: 1 } }]]);
  ok('席に居ない人（戊）の1枚＝その人の行が出る', eq(x.s.out, { m5: 500 }) && outList(x.d.outParts.rated)[0].by.m5.n === 1, J(x.s)); }
{ const x = one([[RU([KO, BA(50)]), { 'c:ko': { m2: 3, m3: -3 }, 'c:ba': { m1: 1 } }]]);
  ok('合計0の項目と場代が両方＝互いに混ざらない', x.d.cust.length === 1 && x.d.cust[0].name === 'リーチ代' && outList(x.d.outParts.rated).map((c) => c.name).join() === '場代' && eq(x.s.out, { m1: 500 }) && x.d.by.m2.cust10 === 150 && x.d.by.m1.cust10 === 0, J([x.d.cust, x.s.out])); }
{ const x = one([[RU([KO, BA(50)]), { 'c:ko': { m2: 3, m3: -2 }, 'c:ba': { m1: 1 } }]]);
  ok('合計の合わない卓＝枚の行に入れない（精算も出ない）', x.s.missing.length > 0 && x.d.outParts.rated.length === 0, J([x.s.missing, x.d.outParts])); }
ok('場代が無い＝払う額も枚も空', eq(plain.s.out, {}) && eq(plain.s.outPt10NoRate, {}) && Object.keys(outList(plain.d.outParts.rated)[0]?.by || {}).length === 0, J(plain.s));
{ let st = day(base(), 's1', '2026-11-20', [[RU([BA(50)]), { 'c:ba': { m1: 2 } }]], 'a');
  st = day(st, 's2', '2026-11-21', [[RU([BA(50)], null), { 'c:ba': { m1: 1 } }]], 'b');
  st = day(st, 's3', '2026-11-22', [[RU([BA(50)]), { 'c:ba': { m1: 1, m2: 4 } }]], 'c');
  const ids = ['s1', 's2', 's3'], d = leagueBreakdown(st, ids), s = leagueSeisan(st, ids), A = outList(d.outParts.rated), B = outList(d.outParts.noRate);
  ok('通し3日＝場代1行・甲3枚 1,500・乙4枚 2,000／レートなし 甲1枚 5.0pt', A.length === 1 && A[0].by.m1.n === 3 && A[0].by.m2.n === 4 && eq(s.out, { m1: 1500, m2: 2000 }) && B[0]?.by.m1.n === 1 && eq(s.outPt10NoRate, { m1: 50 }), J([A, B, s.out, s.outPt10NoRate])); }
{ const C = { ten: {}, pay: [] };
  ok('控えの形：鍵なし・数の object は通る／字・配列は通さない', snapContentOk(C) && snapContentOk({ ...C, out: { m1: 1000 }, outPt10NoRate: {} }) && !snapContentOk({ ...C, out: { m1: '1000' } }) && !snapContentOk({ ...C, outPt10NoRate: [] }) && !snapContentOk({ ...C, out: null })); }
{ const src = readFileSync(join(LIB, 'room-state.mjs'), 'utf8');
  ok('この件では止めを外していない（本物の lib に wait が在る）', src.includes(WAIT[0])); }

console.log('\ncustom-b1a: ' + p + '/' + (p + f));
console.log(p + ' passed, ' + f + ' failed');
process.exit(f ? 1 : 0);

function selfTest() {
  const BREAKS = [
    ['合計0の種も払う額の枚に出す', 'kindList(parts, (c) => !c.sum0)', 'kindList(parts, () => true)'],
    ['場代を合計0の行にも出す', 'kindList(parts, (c) => c.sum0)', 'kindList(parts, () => true)'],
    ['レートなしの枚を点の節に混ぜる', "outParts[v.rate === null ? 'noRate' : 'rated']", "outParts['rated']"],
    ['合わない卓の枚も入れる', 'if (v.extrasOk) outParts[', 'outParts['],
    ['通しが最後の日だけ（点）', 'ds.flatMap((d) => d.outParts.rated)', 'ds.slice(-1).flatMap((d) => d.outParts.rated)'],
    ['通しでレートなしを落とす', 'ds.flatMap((d) => d.outParts.noRate)', '[]'],
    ['控えの out の形を見ない', "['pt10', 'pt10NoRate', 'out', 'outPt10NoRate']", "['pt10', 'pt10NoRate', 'outPt10NoRate']"],
    ['外へ払う種を点の精算へ渡さない', 'outs: cust.filter((c) => !c.sum0)', 'outs: cust.filter(() => false)'],
    ['前の部の枚を足さない', 'g.at.push({ p, c });', 'g.at = [{ p, c }];'],
  ];
  let red = 0;
  for (const [name, a, b] of BREAKS) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, CUSTB1A_BREAK: JSON.stringify([a, b]) }, encoding: 'utf8' });
    if (r.status === 1 && /custom-b1a: \d+\/\d+/.test(r.stdout)) { red++; console.log('  ✓ 赤になった：' + name); } else console.log('  ✗ 赤にならない（か落ちた）：' + name + ' ' + String(r.stderr).slice(0, 300)); // 落ちただけの赤は数えない
  }
  console.log('\nself-test ' + red + '/' + BREAKS.length);
  console.log(red + ' passed, ' + (BREAKS.length - red) + ' failed');
  process.exit(red === BREAKS.length ? 0 : 1);
}
