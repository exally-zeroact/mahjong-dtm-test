/* CUSTOM-A1（定め v4）：自由に作れる項目の枚と額のまとめ（custList・sessionBreakdown.cust・leagueBreakdown.cust）。期待値は全部手計算 */
import { emptyState, applyOps, chainView, custList, sessionBreakdown, leagueBreakdown, sessionSeisan } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';
let p = 0, f = 0;
const J = JSON.stringify;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const M4 = ['m1', 'm2', 'm3', 'm4'];
const IT = (pt10, name = 'リーチ代', id = 'ko') => ({ id, name, pt10, sum0: true });
const RU = (tane, rate = 100) => ({ ...defaultRules(4), rate, chip_pt10: 20, shugi_pt10: 10, hakoshita: false, round: 'gosha', tane_custom: tane });
const run = (st, ops) => { const q = applyOps(st, ops, { direct: true, role: 'kan' }); if (!q.ok) throw new Error(J(q.res)); return q.state; };
const T = (n) => '00000000-0000-4000-8000-0000000000' + n;
/* 開催1つ：部を順に作り、乙（m2）+n・丙（m3）−n を入れる。parts＝[[ルール, {kind: n}], …] */
function day(st, sid, date, parts, t0) {
  st.rules = parts[0][0];
  st = run(st, [{ op: 'session_add', session_id: sid, date, rate: parts[0][0].rate }, { op: 'table_add', table_id: T(t0 + '0'), session_id: sid, label: '卓1' }]);
  parts.forEach(([R, xs], i) => {
    const t = T(t0 + i);
    if (i === 0) st = run(st, [{ op: 'hanchan_start', hanchan_id: 'h' + t0, table_id: t, seats: M4, cells: [25000, 25000, 25000, 25000] }]);
    else st = run(st, [{ op: 'table_rules', table_id: T(t0 + (i - 1)), new_table_id: t, rules: R }]);
    for (const [kind, n] of Object.entries(xs)) for (const [m, v] of [['m2', n], ['m3', -n]]) st.extras.push({ table_id: t, member_id: m, kind, value: v, version: 1 });
  });
  return st;
}
const base = () => run({ ...emptyState(), rules: RU([]) }, M4.map((m, i) => ({ op: 'member_add', member_id: m, name: '甲乙丙丁'[i] })));
const one = (parts) => { const st = day(base(), 's1', '2026-11-20', parts, 'a'); const v = chainView(st, T('a' + (parts.length - 1))); const fuda = custList(v.parts.filter((x) => v.rate === null || x.rate !== null)); return { st, v, fuda, zen: custList(v.parts), d: sessionBreakdown(st, 's1'), ten: sessionSeisan(st, 's1').ten }; };
const W = (v, m) => v.windows.find((w) => w.member_id === m);
const wa = (d) => d.order.every((m) => d.by[m].cust10 === d.cust.reduce((a, c) => a + (c.by[m] ? c.by[m].pt10 : 0), 0)); // 内訳の行の和＝計に入る額

{ const x = one([[RU([IT(50)]), { 'c:ko': 3 }], [RU([IT(100)]), { 'c:ko': 2 }]]), c = x.fuda[0];
  ok('5.0→10.0pt：+3 と +2＝1行・+5／−5・35.0pt・「1枚＝」なし', x.fuda.length === 1 && c.by.m2.n === 5 && c.by.m3.n === -5 && c.by.m2.pt10 === 350 && c.mix && c.now && c.key === 'c:ko', J(x.fuda));
  ok('同：札の額 +3,500／−3,500・精算も同じ・内訳の和＝計', W(x.v, 'm2').big === 3500 && W(x.v, 'm3').big === -3500 && x.ten.m2 === 3500 && x.d.cust[0].by.m2.pt10 === 350 && wa(x.d), J([W(x.v, 'm2'), x.ten])); }
{ const x = one([[RU([IT(50)], null), { 'c:ko': 3 }], [RU([IT(50)], 100), { 'c:ko': 2 }]]);
  ok('レートなし +3 → レート100 +2：対局の札 +2・額 1,000・「1枚＝」は残る', x.fuda[0].by.m2.n === 2 && W(x.v, 'm2').big === 1000 && !x.fuda[0].mix, J(x.fuda));
  ok('同：対局履歴の札（全部の部）は +5・精算の行は +2 10.0pt', x.zen[0].by.m2.n === 5 && x.d.cust[0].by.m2.n === 2 && x.d.cust[0].by.m2.pt10 === 100 && wa(x.d), J([x.zen, x.d.cust])); }
{ const x = one([[RU([IT(50)]), { 'c:ko': 3 }], [RU([IT(100)]), { 'c:ko': -3 }]]);
  ok('+3（5.0pt）と −3（10.0pt）＝0枚・−15.0pt の行が残る', x.d.cust[0].by.m2.n === 0 && x.d.cust[0].by.m2.pt10 === -150 && x.ten.m2 === -1500 && wa(x.d), J(x.d.cust)); }
{ const x = one([[RU([IT(50, 'リーチ代', 'ko')]), { 'c:ko': 3 }], [RU([IT(50, 'リーチ代', 'ne')]), { 'c:ne': 2 }]]);
  ok('消して同じ名で作り直し＝1行・+5・± の送り先は新しい id', x.fuda.length === 1 && x.fuda[0].key === 'c:ne' && x.fuda[0].now && x.fuda[0].by.m2.n === 5, J(x.fuda)); }
{ const x = one([[RU([IT(50, '旧')]), { 'c:ko': 3 }], [RU([IT(50, '新')]), {}]]);
  ok('改名＝新しい名の1行に前の枚', x.fuda.length === 1 && x.fuda[0].name === '新' && x.fuda[0].by.m2.n === 3 && !x.fuda[0].mix, J(x.fuda)); }
{ const x = one([[RU([IT(50)]), { 'c:ko': 3 }], [RU([]), {}]]);
  ok('最後の部に無い項目＝数だけ（now なし）', x.fuda.length === 1 && !x.fuda[0].now && x.fuda[0].mix && x.fuda[0].by.m2.n === 3, J(x.fuda));
  const y = one([[RU([IT(50)]), {}], [RU([]), {}]]);
  ok('同：どの部も0枚なら出さない', y.fuda.length === 0, J(y.fuda)); }
{ const x = one([[RU([IT(50)]), {}], [RU([IT(50)], 200), { 'c:ko': 1 }]]);
  ok('0枚のままレートを変えた＝「1枚＝」は残る', x.fuda.length === 1 && !x.fuda[0].mix, J(x.fuda)); }
{ const x = one([[RU([IT(50), IT(30, '役満', 'ya')]), {}]]);
  ok('作ったばかり（0枚）＝行は2つ在り by は空・並びはルールの順', J(x.fuda.map((c) => [c.name, c.now, c.mix, Object.keys(c.by).length])) === J([['リーチ代', true, false, 0], ['役満', true, false, 0]]), J(x.fuda));
  ok('部が0本・項目なし・外へ払う種＝[]', J([custList([]), custList([{ rate: 100, cust: [] }]), custList([{ rate: 100, cust: [{ kind: 'c:ba', name: '場代', pt10: 10, sum0: false, by: { m1: 1 } }] }])]) === '[[],[],[]]'); }
{ let st = day(base(), 's1', '2026-11-20', [[RU([IT(50)]), { 'c:ko': 3 }]], 'a'); st = day(st, 's2', '2026-11-21', [[RU([IT(100)]), { 'c:ko': 2 }]], 'b');
  const d = leagueBreakdown(st, ['s1', 's2']);
  ok('2日の通し＝+5・35.0pt（50.0 でない）・内訳の和＝計', d.cust.length === 1 && d.cust[0].by.m2.n === 5 && d.cust[0].by.m2.pt10 === 350 && wa(d), J(d.cust)); }
console.log('custom-a1: ' + p + '/' + (p + f));
process.exit(f ? 1 : 0);
