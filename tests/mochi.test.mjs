/*
 * mochi（memory/mahjong_tataki_2026-11-20/mochi_sadame_v4.7.md §2）対局前の得点（紙の pt）と紙のレート＝lib の期待値（手で出した数）。
 * 窓（tableView）・鎖（chainView）・精算（sessionSeisan / seisan）・内訳（sessionBreakdown）・戦績（myStats）・門（extra_set / mochi_rate / table_rules / roomGate）。
 * 使い方: node tests/mochi.test.mjs
 */
import { emptyState, applyOps, tableView, chainView, sessionSeisan, sessionBreakdown, roomGate } from '../lib/room-state.mjs';
import { seisan } from '../lib/seisan.mjs';
import { myStats } from '../lib/my-stats.mjs';
import { defaultRules } from '../lib/rules.mjs';

let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const J = JSON.stringify;
const clone = (x) => JSON.parse(J(x));

// 返し＝持ち点・ウマ0＝pt10＝(素点−持ち点)/100（手で足せる形）
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false };
const R3 = { ...defaultRules(3), start_pts: 35000, return_pts: 35000, uma: [0, 0, 0], rate: 100, tobi: false };
const DIRECT = { direct: true, role: 'kan' };
const T2 = '11111111-1111-4111-8111-111111111111';
const T3 = '22222222-2222-4222-8222-222222222222';
// A=m1 B=m2 C=m3 D=m4。4人の半荘 A+20 B+5 C−10 D−15＝素点 45000/30000/15000/10000
const CELLS4 = [45000, 30000, 15000, 10000];
const MO = { m1: 305, m2: -102, m3: -203 }; // A+30.5 B−10.2 C−20.3

function run(st, ops, opts = DIRECT) { return applyOps(st, ops, opts); }
function must(st, ops, opts = DIRECT) { const r = run(st, ops, opts); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; }
function room(sessionRate, R = R3) {
  const st = emptyState(); st.rules = R;
  return must(st, [
    ...['m1', 'm2', 'm3', 'm4'].map((m, i) => ({ op: 'member_add', member_id: m, name: ['山田', '鈴木', '佐藤', '高橋'][i] })),
    { op: 'session_add', session_id: 's1', date: '2026-12-01', rate: sessionRate },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  ]);
}
const setMo = (t, mo, base = {}) => Object.entries(mo).map(([m, v]) => ({ op: 'extra_set', table_id: t, member_id: m, kind: 'mochi', value: v, base_version: base[m] ?? 0 }));
const rateOp = (t, rate, bv = 1) => ({ op: 'mochi_rate', table_id: t, rate, base_version: bv });
const split = (t, nt, R) => ({ op: 'table_rules', table_id: t, new_table_id: nt, rules: R });
const W = (v, m) => v.windows.find((w) => w.member_id === m);
const byOf = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== 0).sort());
const pagesOf = (st) => [{ after: null, data: { ok: true, rows: [{ room_id: 'r1', kind: 'room', name: '紙', side: 'in', me: ['m1'], st }], more: false, next_after: null, at: 'T0', unlinked: { room: 1 } } }];
const MS = (st, mode) => myStats(pagesOf(st), { mode });

console.log('■ (A) 3人卓 rate 100・半荘0回・紙 A+30.5 B−10.2 C−20.3・紙のレート 100');
const A = must(room(100), [...setMo('t1', MO), rateOp('t1', 100)]);
{
  const v = tableView(A, 't1');
  ok('(A) 窓 mochiYen A+3,050 B−1,020 C−2,030（和0）', W(v, 'm1').mochiYen === 3050 && W(v, 'm2').mochiYen === -1020 && W(v, 'm3').mochiYen === -2030, J(v.windows.map((w) => [w.member_id, w.mochiYen])));
  ok('(A) 窓の人3・extrasOk・bigNg false・missing 無し', v.people.length === 3 && v.extrasOk && !v.bigNg && v.missing.length === 0, J({ n: v.people.length, ok: v.extrasOk, big: v.bigNg, mi: v.missing }));
  ok('(A) 卓のレートと紙のレートが在る＝big に足す（A 3,050）・別の行なし', W(v, 'm1').big === 3050 && W(v, 'm1').mochiSep === false && W(v, 'm1').pt10 === 0, J(W(v, 'm1')));
  const c = chainView(A, 't1');
  ok('(A) 鎖も A 3,050（2回足さない）', c && W(c, 'm1').big === 3050, J(c && c.windows.map((w) => [w.member_id, w.big])));
  const s = sessionSeisan(A, 's1');
  ok('(A) 精算 ten A+3,050 B−1,020 C−2,030', s.ok && J(byOf(s.ten)) === J({ m1: 3050, m2: -1020, m3: -2030 }), J(s));
  const b = sessionBreakdown(A, 's1');
  ok('(A) 内訳 kei[100]＝紙の pt（A 305）・rates に 100', b.by.m1.kei[100] === 305 && b.by.m1.mochi10 === 305 && b.rates.includes(100), J(b.by.m1));
  const ten = MS(A, 'ten'), ex = MS(A, 'extras'), pt = MS(A, 'pt');
  ok('(A) 戦績 ten A+3,050・n 0', ten.ok && ten.groups['3'].v === 3050 && ten.groups['3'].n === 0, J(ten.groups));
  ok('(A) 戦績 extras A+30.5pt（305）・pt は入れない', ex.ok && ex.groups['3'].v === 305 && pt.ok && (pt.groups['3'] === undefined || pt.groups['3'].v === 0), J({ ex: ex.groups, pt: pt.groups }));
}

console.log('■ (B)(G) 4人へ区切る（rate 50）→紙は新しい卓へ・紙のレート 100 のまま・半荘 A+20 B+5 C−10 D−15');
const B0 = must(A, [split('t1', T2, { ...R4, rate: 50 })]);
{
  const t1 = B0.tables.find((t) => t.table_id === 't1'), t2 = B0.tables.find((t) => t.table_id === T2);
  ok('(B) 区切りで mochi は新しい卓へ（前の卓 0 行）・mochi_rate 100 を写す・version 1・前の卓の mochi_rate はそのまま', B0.extras.filter((e) => e.kind === 'mochi' && e.table_id === T2).length === 3 && B0.extras.filter((e) => e.kind === 'mochi' && e.table_id === 't1').length === 0 && t2.mochi_rate === 100 && t2.mochi_version === 1 && t1.mochi_rate === 100, J({ t1, t2 }));
  ok('(B) 区切った直後も円は (A) と同じ（精算）', J(byOf(sessionSeisan(B0, 's1').ten)) === J({ m1: 3050, m2: -1020, m3: -2030 }), J(sessionSeisan(B0, 's1').ten));
}
const B = must(B0, [{ op: 'hanchan_start', hanchan_id: 'h1', table_id: T2, seats: ['m1', 'm2', 'm3', 'm4'], cells: CELLS4 }]);
{
  const v = tableView(B, T2);
  ok('(G) 窓 big A+4,050 B−770 C−2,530 D−750（1000+3050 …）', J(v.windows.map((w) => [w.member_id, w.big]).sort()) === J([['m1', 4050], ['m2', -770], ['m3', -2530], ['m4', -750]]), J(v.windows.map((w) => [w.member_id, w.big])));
  const s = sessionSeisan(B, 's1');
  ok('(G) 精算 ten A+4,050 B−770 C−2,530 D−750', s.ok && J(byOf(s.ten)) === J({ m1: 4050, m2: -770, m3: -2530, m4: -750 }), J(s.ten));
  const b = sessionBreakdown(B, 's1');
  ok('(G) 内訳は kei[50]（半荘 200）と kei[100]（紙 305）に分かれる', b.by.m1.kei[50] === 200 && b.by.m1.kei[100] === 305, J(b.by.m1.kei));
  const ten = MS(B, 'ten');
  ok('(B) 戦績 ten A+4,050・n 1', ten.ok && ten.groups['4'].v === 4050 && ten.groups['4'].n === 1, J(ten.groups));
  ok('(B) 前の卓（3人）には紙が残らない＝3人の組に入らない', ten.groups['3'] === undefined || ten.groups['3'].v === 0, J(ten.groups['3']));
  ok('(G) 鎖 A 4,050（紙を2回足さない）', W(chainView(B, T2), 'm1').big === 4050, J(chainView(B, T2).windows.map((w) => [w.member_id, w.big])));
}

console.log('■ (C) 区切った後に初めて入れる（新しい卓 rate 50）');
{
  const C0 = must(room(100), [split('t1', T2, { ...R4, rate: 50 })]);
  ok('(C) 紙のレートを入れていない卓から区切る＝新しい卓の mochi_rate null・version 1（L2）', C0.tables.find((t) => t.table_id === T2).mochi_rate === null && C0.tables.find((t) => t.table_id === T2).mochi_version === 1);
  const C50 = must(C0, [...setMo(T2, MO), rateOp(T2, 50)]);
  ok('(C) 50 のまま入れる→紙は 50 で数える（A 1,525）', J(byOf(sessionSeisan(C50, 's1').ten)) === J({ m1: 1525, m2: -510, m3: -1015 }), J(sessionSeisan(C50, 's1').ten));
  const C100 = must(C0, [...setMo(T2, MO), rateOp(T2, 100)]);
  ok('(C) 100 に書き替えて入れる→(A) と同じ円', J(byOf(sessionSeisan(C100, 's1').ten)) === J({ m1: 3050, m2: -1020, m3: -2030 }));
}

console.log('■ (D)(M) 紙のレートなし（null）');
{
  const D = must(room(100), [...setMo('t1', MO)]);
  const v = tableView(D, 't1');
  ok('(D) mochi_rate null＝点 0・別の行（mochiSep）・bigNg false・窓が出る', W(v, 'm1').mochiYen === 0 && W(v, 'm1').mochiSep === true && W(v, 'm1').big === 0 && !v.bigNg && v.extrasOk, J(W(v, 'm1')));
  const s = sessionSeisan(D, 's1');
  ok('(D) 精算の ten に入らない・mochiNoRate に pt', s.ok && J(byOf(s.ten)) === '{}' && s.mochiNoRate.m1 === 305 && s.mochiNoRate.m3 === -203, J(s));
  ok('(D) 内訳に紙を入れない（kei[100] は卓の半荘の 0 だけ・mochi10 0）', sessionBreakdown(D, 's1').by.m1.kei[100] === 0 && sessionBreakdown(D, 's1').by.m1.mochi10 === 0, J(sessionBreakdown(D, 's1').by.m1));
  ok('(D) 戦績 ten 0・extras は pt（305）', (MS(D, 'ten').groups['3'] || { v: 0 }).v === 0 && MS(D, 'extras').groups['3'].v === 305, J([MS(D, 'ten').groups, MS(D, 'extras').groups]));
  const M0 = must(D, [split('t1', T2, { ...R4, rate: 50 })]);
  ok('(M) null の後に 50 へ区切る＝新しい卓の mochi_rate は null のまま', M0.tables.find((t) => t.table_id === T2).mochi_rate === null);
  const M = must(M0, [...setMo(T2, { m1: 310, m2: -107 }, { m1: 1, m2: 1 })]);
  const vm = tableView(M, T2);
  ok('(M) A を +31.0 に直す（合計0）＝mochi_rate null のまま・点 0・pt だけ変わる', M.tables.find((t) => t.table_id === T2).mochi_rate === null && W(vm, 'm1').mochiPt10 === 310 && W(vm, 'm1').mochiYen === 0 && vm.extrasOk, J(W(vm, 'm1')));
}

console.log('■ (F)(I) 卓のレートなし（null）＋紙のレート 100');
{
  const F = must(room(null), [...setMo('t1', MO), rateOp('t1', 100)]);
  const v = tableView(F, 't1');
  ok('(F) 窓 big に足さない（0 pt）・別の行 A 3,050 点', W(v, 'm1').big === 0 && W(v, 'm1').unit === 'pt' && W(v, 'm1').mochiSep === true && W(v, 'm1').mochiYen === 3050 && !v.bigNg, J(W(v, 'm1')));
  ok('(F) 内訳 kei[100] に入る（卓のレート null でも飛ばさない）', sessionBreakdown(F, 's1').by.m1.kei[100] === 305, J(sessionBreakdown(F, 's1').by.m1));
  ok('(F) 精算 A が 3,050 受け取る', J(byOf(sessionSeisan(F, 's1').ten)) === J({ m1: 3050, m2: -1020, m3: -2030 }), J(sessionSeisan(F, 's1')));
  const ten = MS(F, 'ten');
  ok('(F) 戦績 ten A+3,050（紙だけの入り・hanchan なし）', ten.ok && ten.groups['3'].v === 3050 && ten.groups['3'].n === 0, J(ten));

  const I0 = room(null, R4);
  const I = must(I0, [{ op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'], cells: CELLS4 }, ...setMo('t1', MO), rateOp('t1', 100)]);
  const vi = tableView(I, 't1');
  ok('(I) 窓 big＝半荘の pt だけ（A 200・紙を足さない）・別の行 A 3,050', J(vi.windows.map((w) => [w.member_id, w.big]).sort()) === J([['m1', 200], ['m2', 50], ['m3', -100], ['m4', -150]]) && W(vi, 'm1').mochiYen === 3050 && W(vi, 'm1').mochiSep, J(vi.windows.map((w) => [w.member_id, w.big, w.mochiYen])));
  ok('(I) 鎖も同じ（A big 200・mochiYen 3,050）', W(chainView(I, 't1'), 'm1').big === 200, J(chainView(I, 't1').windows.map((w) => [w.member_id, w.big])));
  const si = sessionSeisan(I, 's1');
  ok('(I) 精算 A 3,050（半荘はレート無しで入らない）・noRateTables に卓1', J(byOf(si.ten)) === J({ m1: 3050, m2: -1020, m3: -2030 }) && si.noRateTables.length === 1, J(si));
  ok('(I) 内訳 kei[100] A 305', sessionBreakdown(I, 's1').by.m1.kei[100] === 305);
  const t = MS(I, 'ten'), e = MS(I, 'extras'), q = MS(I, 'pt');
  ok('(I) 戦績 ten＝noRate 1・A+3,050／extras A+50.5pt（505）／pt A+20.0（200）', t.noRate === 1 && t.groups['4'].v === 3050 && t.groups['4'].n === 0 && e.groups['4'].v === 505 && q.groups['4'].v === 200, J({ t: [t.noRate, t.groups['4'] && t.groups['4'].v], e: e.groups['4'] && e.groups['4'].v, q: q.groups['4'] && q.groups['4'].v }));
}

console.log('■ (E)(H) 人の欄は名簿（席でない）');
{
  const E = must(A, [{ op: 'member_add', member_id: 'm5', name: '伊藤' }]);
  const E2 = must(E, [...setMo('t1', { m3: 0, m5: -203 }, { m3: 1 })]);
  const v = tableView(E2, 't1');
  ok('(E) 席に居ない C を 0・E を −20.3＝ok・窓の人 A・B・E・円は変わらない', J(v.people.map((x) => x.member_id).sort()) === J(['m1', 'm2', 'm5']) && J(byOf(sessionSeisan(E2, 's1').ten)) === J({ m1: 3050, m2: -1020, m5: -2030 }), J(v.people));
  const H = must(room(100), [...setMo('t1', { m1: 203, m4: -203 })]);
  ok('(H) 席の無い D（名簿に在る）にも入れられる＝窓の人に D', tableView(H, 't1').people.some((x) => x.member_id === 'm4'));
  const bad = run(room(100), setMo('t1', { m9: 5 }));
  ok('(H) 名簿に居ない id＝bad member_id', !bad.ok && bad.res.err === 'bad' && bad.res.at === 'member_id', J(bad.res));
}

console.log('■ (N)(N2) 名簿から消した人（|後|≤|前| かつ符号同じだけ）');
{
  const N0 = must(A, [{ op: 'member_active', member_id: 'm3', active: false }]);
  const N = must(N0, [split('t1', T2, { ...R4, rate: 50 })]);
  ok('(N) 消した C が居ても区切れる・C の −20.3 は新しい卓へそのまま', N.extras.find((e) => e.kind === 'mochi' && e.member_id === 'm3' && e.table_id === T2)?.value === -203, J(N.extras));
  const r30 = run(N, setMo(T2, { m3: -300 }, { m3: 1 }));
  ok('(N2) 消した C を −30.0＝bad member_id', !r30.ok && r30.res.err === 'bad' && r30.res.at === 'member_id', J(r30.res));
  const rUp = run(N, setMo(T2, { m3: 100 }, { m3: 1 }));
  ok('(N2) 消した C の符号を変える（+10.0）＝bad member_id', !rUp.ok && rUp.res.at === 'member_id', J(rUp.res));
  const r0 = run(N, [...setMo(T2, { m3: 0, m1: 102 }, { m3: 1, m1: 1 })]);
  ok('(N2) 消した C を 0 に直す＝ok', r0.ok, J(r0.res));
}

console.log('■ 赤（門）');
{
  const add = run(room(100), [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'mochi', add: 5 }]);
  ok('extra_add mochi＝bad kind', !add.ok && add.res.at === 'kind', J(add.res));
  const prev = run(B, setMo('t1', { m1: 5 }));
  ok('前の卓（next_table_id 在り）へ＝bad table_id', !prev.ok && prev.res.at === 'table_id', J(prev.res));
  const prevR = run(B, [rateOp('t1', 50)]);
  ok('前の卓へ mochi_rate＝bad table_id', !prevR.ok && prevR.res.at === 'table_id', J(prevR.res));
  const V = must(room(100), [{ op: 'table_edit', table_id: 't1', voided: true }]);
  const rv = run(V, setMo('t1', { m1: 5 }));
  ok('取り消した卓へ＝bad table_id', !rv.ok && rv.res.at === 'table_id', J(rv.res));
  const cf = run(A, [rateOp('t1', 50, 1)]);
  ok('mochi_rate の base_version 違い＝conflict（cur 100・version 2）', !cf.ok && cf.res.err === 'conflict', J(cf.res));
  const same = run(A, [rateOp('t1', 100, 1)]);
  ok('同じ値は書かずに ok（version は 2 のまま）', same.ok && same.state.tables[0].mochi_version === 2, J(same.state && same.state.tables[0]));
  for (const bad of [15, 0, -10, 1.5, '100']) {
    const r = run(room(100), [rateOp('t1', bad)]);
    ok('mochi_rate ' + J(bad) + '＝bad rate', !r.ok && r.res.at === 'rate', J(r.res));
  }
  const L = room(100);
  L.sessions[0].league_id = '33333333-3333-4333-8333-333333333333';
  const rl = run(L, setMo('t1', { m1: 5 }));
  ok('リーグの日の卓＝bad kind', !rl.ok && rl.res.at === 'kind', J(rl.res));
  const rlr = run(L, [rateOp('t1', 100)]);
  ok('リーグの日の卓へ mochi_rate＝bad table_id', !rlr.ok && rlr.res.at === 'table_id', J(rlr.res));
  const big = run(room(100), setMo('t1', { m1: 2000000001 }));
  ok('mochi の値 ±20億の外＝bad value', !big.ok && big.res.at === 'value', J(big.res));
}

console.log('■ (K) 掛けが safe の外＝bigNg・数を出さない');
for (const rate of [100, null]) {
  const K = must(room(rate), [...setMo('t1', { m1: 2000000000, m2: -2000000000 }), rateOp('t1', 1000000000)]);
  const v = tableView(K, 't1');
  ok('(K) 卓のレート ' + rate + '：bigNg', v.bigNg === true, J(W(v, 'm1')));
  const s = sessionSeisan(K, 's1');
  ok('(K) 卓のレート ' + rate + '：精算は止める（big）', !s.ok && s.err === 'big', J(s));
  ok('(K) 卓のレート ' + rate + '：内訳 bigNg', sessionBreakdown(K, 's1').bigNg === true);
  const t = MS(K, 'ten');
  ok('(K) 卓のレート ' + rate + '：戦績 skipped big・数に入れない', t.ok && t.skipped.some((x) => x.why === 'big') && (t.groups['3'] === undefined || t.groups['3'].v === 0), J(t));
}

console.log('■ 合計0でない（§1-8）');
{
  const S = must(room(100), [...setMo('t1', { m1: 305, m2: -100 }), rateOp('t1', 100)]);
  const v = tableView(S, 't1');
  ok('合計 +20.5 → extrasOk false・missing {mochi, diff 205}', !v.extrasOk && v.missing.some((m) => m.what === 'mochi' && m.diff === 205), J(v.missing));
  const s = sessionSeisan(S, 's1');
  ok('精算に紙を足さない・missing に卓の番号つき mochi', J(byOf(s.ten || {})) === '{}' && s.missing.some((m) => m.what === 'mochi'), J(s));
  const t = MS(S, 'ten');
  ok('戦績 skipped sum・数に入れない', t.skipped.some((x) => x.why === 'sum') && (t.groups['3'] === undefined || t.groups['3'].v === 0), J(t));
  const SN = must(room(null), [...setMo('t1', { m1: 305, m2: -100 }), rateOp('t1', 100)]);
  ok('卓のレート null でも戦績 skipped sum（黙って捨てない）', MS(SN, 'ten').skipped.some((x) => x.why === 'sum'), J(MS(SN, 'ten')));
}

console.log('■ (J)(L1)(L3)(L4) 鍵の無い卓（古い写し）');
{
  const L0 = room(100);
  const t = L0.tables[0]; delete t.mochi_rate; delete t.mochi_version;
  ok('(L1) 鍵の無い卓（mochi 0）の写しは開ける', roomGate(clone(L0), L0.rules).mode === 'ok', J(roomGate(clone(L0), L0.rules)));
  const r3 = run(L0, [rateOp('t1', 100)]);
  ok('(L3) 鍵の無い卓へ mochi_rate＝bad table_id', !r3.ok && r3.res.at === 'table_id', J(r3.res));
  const r4 = run(L0, setMo('t1', { m1: 5 }));
  ok('(L4) 鍵の無い卓へ extra_set mochi＝bad table_id・開ける', !r4.ok && r4.res.at === 'table_id' && roomGate(clone(L0), L0.rules).mode === 'ok', J(r4.res));
  const Jx = clone(A); delete Jx.tables[0].mochi_rate;
  ok('(J) 鍵が無い かつ 0 でない mochi＝rules_bad（開けない）', roomGate(Jx, Jx.rules).mode !== 'ok', J(roomGate(Jx, Jx.rules)));
  const Jn = clone(must(room(100), setMo('t1', MO)));
  ok('(J) mochi_rate が null（鍵は在る）＝開ける（(D) の卓は bad にしない）', Jn.tables[0].mochi_rate === null && roomGate(Jn, Jn.rules).mode === 'ok', J(roomGate(Jn, Jn.rules)));
}

console.log('■ seisan の at（紙の入りが卓の番号をずらさない）');
{
  const r = seisan([{ rate: 100, hanchans: [], at: 0 }, { rate: 100, hanchans: [{ members: ['a', 'b'], pt10: [5, -4] }], at: 0 }]);
  ok('入りが at を持てば止めの at はそれ（[0,0]）', !r.ok && r.err === 'hanchan_sum' && J(r.at) === J([0, 0]), J(r));
  const r2 = seisan([{ rate: 100, hanchans: [] }, { rate: 100, hanchans: [{ members: ['a', 'b'], pt10: [5, -4] }] }]);
  ok('at が無ければ今まで通り並びの番号（[1,0]）', !r2.ok && J(r2.at) === J([1, 0]), J(r2));
}

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
