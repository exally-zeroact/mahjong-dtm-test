/*
 * 4k（memory/mahjong_tataki_2026-11-20/sw2_4k_mochichip_sadame.md §2・v2）対局前のチップ・祝儀（枚）と1枚の pt10＝lib の期待値（手で出した数）。
 * 枚×1枚の pt10 は対局前の得点（mochi）にだけ畳む＝窓・精算・内訳・戦績（ten・extras）は mochi の道・pt の戦績には入れない。
 * 使い方: node tests/mochichip.test.mjs
 */
import { emptyState, applyOps, tableView, sessionSeisan, sessionBreakdown, roomGate } from '../lib/room-state.mjs';
import { myStats } from '../lib/my-stats.mjs';
import { defaultRules } from '../lib/rules.mjs';

let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const J = JSON.stringify;
const clone = (x) => JSON.parse(J(x));

const R3 = { ...defaultRules(3), start_pts: 35000, return_pts: 35000, uma: [0, 0, 0], rate: 50, tobi: false };
const DIRECT = { direct: true, role: 'kan' };
const T2 = '11111111-1111-4111-8111-111111111111';
const MO = { m1: 305, m2: -102, m3: -203 }; // A+30.5 B−10.2 C−20.3

const run = (st, ops, opts = DIRECT) => applyOps(st, ops, opts);
function must(st, ops, opts = DIRECT) { const r = run(st, ops, opts); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; }
function room(sessionRate = 50, R = R3) {
  const st = emptyState(); st.rules = R;
  return must(st, [
    ...['m1', 'm2', 'm3', 'm4'].map((m, i) => ({ op: 'member_add', member_id: m, name: ['山田', '鈴木', '佐藤', '高橋'][i] })),
    { op: 'session_add', session_id: 's1', date: '2026-12-01', rate: sessionRate },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  ]);
}
const setMo = (t, mo) => Object.entries(mo).map(([m, v]) => ({ op: 'extra_set', table_id: t, member_id: m, kind: 'mochi', value: v, base_version: 0 }));
const setCh = (t, ch) => Object.entries(ch).map(([m, v]) => ({ op: 'extra_set', table_id: t, member_id: m, kind: 'mochi_chip', value: v, base_version: 0 }));
const rateOp = (t, rate, bv = 1) => ({ op: 'mochi_rate', table_id: t, rate, base_version: bv });
const chOp = (t, pt10, bv = 1) => ({ op: 'mochi_chip', table_id: t, pt10, base_version: bv });
const W = (v, m) => v.windows.find((w) => w.member_id === m);
const byOf = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== 0).sort());
const pagesOf = (st) => [{ after: null, data: { ok: true, rows: [{ room_id: 'r1', kind: 'room', name: '紙', side: 'in', me: ['m1'], st }], more: false, next_after: null, at: 'T0', unlinked: { room: 1 } } }];
const MS = (st, mode) => myStats(pagesOf(st), { mode });
const errOf = (st, ops) => { const r = run(st, ops); return r.ok ? 'ok' : r.res.err + (r.res.at ? '@' + (typeof r.res.at === 'string' ? r.res.at : r.res.at.what) : ''); };

console.log('■ 鍵：table_add の卓は mochi_chip_pt10 null・mochi_chip_version 1（v2 S2）');
{
  const t = room().tables.find((x) => x.table_id === 't1');
  ok('table_add の卓に鍵2つ（null・1）', 'mochi_chip_pt10' in t && t.mochi_chip_pt10 === null && t.mochi_chip_version === 1, J(t));
}

console.log('■ (A) 3人卓 rate 50・半荘0・紙 A+30.5 B−10.2 C−20.3・枚 A+3 B−1 C−2・1枚 2.0pt・紙のレート 50');
const A = must(room(), [...setMo('t1', MO), ...setCh('t1', { m1: 3, m2: -1, m3: -2 }), chOp('t1', 20), rateOp('t1', 50)]);
{
  const v = tableView(A, 't1');
  ok('(A) 窓の紙の pt A+36.5 B−12.2 C−24.3（和0）', W(v, 'm1').mochiPt10 === 365 && W(v, 'm2').mochiPt10 === -122 && W(v, 'm3').mochiPt10 === -243, J(v.windows.map((w) => [w.member_id, w.mochiPt10])));
  ok('(A) 窓の点 A+1,825 B−610 C−1,215', W(v, 'm1').mochiYen === 1825 && W(v, 'm2').mochiYen === -610 && W(v, 'm3').mochiYen === -1215, J(v.windows.map((w) => [w.member_id, w.mochiYen])));
  ok('(A) 窓の枚 A3 B−1 C−2・extrasOk・missing 無し・pt10 は 0（半荘の pt に入れない）', W(v, 'm1').mochiChip === 3 && W(v, 'm2').mochiChip === -1 && v.extrasOk && v.missing.length === 0 && W(v, 'm1').pt10 === 0 && W(v, 'm1').hanPt10 === 0, J({ w: W(v, 'm1'), mi: v.missing }));
  ok('(A) 卓の返し mochiChipPt10 20・mochiChipSum 0', v.mochiChipPt10 === 20 && v.mochiChipSum === 0, J({ a: v.mochiChipPt10, b: v.mochiChipSum }));
  const s = sessionSeisan(A, 's1');
  ok('(A) 精算 ten A+1,825 B−610 C−1,215（窓と同じ）', s.ok && J(byOf(s.ten)) === J({ m1: 1825, m2: -610, m3: -1215 }), J(s));
  const b = sessionBreakdown(A, 's1');
  ok('(A) 内訳 kei[50]＝A 365・mochi10 365', b.by.m1.kei[50] === 365 && b.by.m1.mochi10 === 365, J(b.by.m1));
  const ten = MS(A, 'ten'), ex = MS(A, 'extras'), pt = MS(A, 'pt');
  ok('(E) 戦績 ten A+1,825（精算と同じ）', ten.ok && ten.groups['3'].v === 1825, J(ten.groups));
  ok('(E) 戦績 extras A+36.5（365）・pt には入らない', ex.ok && ex.groups['3'].v === 365 && pt.ok && (pt.groups['3'] === undefined || pt.groups['3'].v === 0), J({ ex: ex.groups, pt: pt.groups }));
  ok('roomGate 通る', (roomGate(A) || {}).mode === 'ok', J(roomGate(A)));
}

console.log('■ (B) 枚の合計が +1＝止め・お金を動かさない');
{
  const st = must(room(), [...setMo('t1', MO), ...setCh('t1', { m1: 3, m2: -2 }), chOp('t1', 20), rateOp('t1', 50)]);
  const v = tableView(st, 't1');
  ok('(B) extrasOk false・missing mochi_chip diff 1', !v.extrasOk && v.missing.some((m) => m.what === 'mochi_chip' && m.diff === 1), J(v.missing));
  ok('(B) 畳まない（A 30.5 のまま）・mochiSeisan null・mochiNoRate 空', W(v, 'm1').mochiPt10 === 305 && v.mochiSeisan === null && J(v.mochiNoRate) === '{}', J({ w: W(v, 'm1'), s: v.mochiSeisan }));
  const s = sessionSeisan(st, 's1');
  ok('(B) 精算に紙の点が入らない（A 1,525 も 1,825 も無い）', !(s.ten && (s.ten.m1 === 1525 || s.ten.m1 === 1825)), J(s));
}

console.log('■ (C) 枚 A+3 B−3・1枚の pt が無い（null）＝止め');
{
  const st = must(room(), [...setMo('t1', MO), ...setCh('t1', { m1: 3, m2: -3 }), rateOp('t1', 50)]);
  const v = tableView(st, 't1');
  ok('(C) extrasOk false・missing mochi_chip_val・mochiSeisan null', !v.extrasOk && v.missing.some((m) => m.what === 'mochi_chip_val') && v.mochiSeisan === null, J(v.missing));
  const z = must(room(), [...setMo('t1', MO), ...setCh('t1', { m1: 3, m2: -3 }), chOp('t1', 20), chOp('t1', null, 2), rateOp('t1', 50)]);
  ok('(C) 20 を入れてから null に戻す道も同じ止め', tableView(z, 't1').missing.some((m) => m.what === 'mochi_chip_val'), J(tableView(z, 't1').missing));
  const n0 = must(room(), [...setMo('t1', MO), ...setCh('t1', { m1: 0 }), rateOp('t1', 50)]);
  ok('(C) 枚が全部0なら1枚の pt が無くても止めない', tableView(n0, 't1').extrasOk === true, J(tableView(n0, 't1').missing));
}

console.log('■ (D) 区切り（ルール替え）＝枚と1枚の pt10 は続きの卓へ・前の卓の値は変えない');
{
  const R3b = { ...R3, rate: 100, chip_pt10: 30 };
  const st = must(A, [{ op: 'table_rules', table_id: 't1', new_table_id: T2, rules: R3b }]);
  const nt = st.tables.find((x) => x.table_id === T2), t1 = st.tables.find((x) => x.table_id === 't1');
  ok('(D) 続きの卓 mochi_chip_pt10 20・版 1・前の卓 20 のまま', nt.mochi_chip_pt10 === 20 && nt.mochi_chip_version === 1 && t1.mochi_chip_pt10 === 20, J({ nt, t1 }));
  ok('(D) 枚の行は続きの卓へ', st.extras.filter((e) => e.kind === 'mochi_chip').every((e) => e.table_id === T2), J(st.extras));
  const v = tableView(st, T2);
  ok('(D) 続きの卓の窓 A+1,825（紙のレート 50 のまま・ルールの chip_pt10 30 に引かれない）', W(v, 'm1').mochiYen === 1825 && W(v, 'm1').mochiPt10 === 365, J(W(v, 'm1')));
  ok('(D) 前の卓への枚＝bad table_id・mochi_chip＝bad table_id', errOf(st, setCh('t1', { m1: 1 })) === 'bad@table_id' && errOf(st, [chOp('t1', 30, 1)]) === 'bad@table_id', J([errOf(st, setCh('t1', { m1: 1 })), errOf(st, [chOp('t1', 30, 1)])]));
}

console.log('■ (F) 枚だけの人 D（紙の得点 0・枚 +2・A の枚 −2）');
{
  const st = must(room(), [...setMo('t1', MO), ...setCh('t1', { m4: 2, m1: -2 }), chOp('t1', 20), rateOp('t1', 50)]);
  const v = tableView(st, 't1');
  ok('(F) 窓に D が出る・D +4.0（40）・A +26.5（265）', !!W(v, 'm4') && W(v, 'm4').mochiPt10 === 40 && W(v, 'm1').mochiPt10 === 265, J(v.windows.map((w) => [w.member_id, w.mochiPt10])));
  const s = sessionSeisan(st, 's1');
  ok('(F) 精算 D+200 A+1,325 B−510 C−1,015（窓と同じ・和0）', s.ok && J(byOf(s.ten)) === J({ m1: 1325, m2: -510, m3: -1015, m4: 200 }), J(s.ten));
  const b = sessionBreakdown(st, 's1');
  ok('(F) 内訳 D kei[50] 40', b.by.m4 && b.by.m4.kei[50] === 40, J(b.by.m4));
}

console.log('■ 赤（門）');
{
  const st = room();
  ok('extra_add mochi_chip＝bad kind', errOf(st, [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'mochi_chip', add: 1 }]) === 'bad@kind', errOf(st, [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'mochi_chip', add: 1 }]));
  ok('mochi_chip pt10 0・10000・1.5・字＝bad pt10', ['0', '10000', '1.5', '"x"'].every((x) => errOf(st, [chOp('t1', JSON.parse(x))]) === 'bad@pt10'), ['0', '10000', '1.5', '"x"'].map((x) => errOf(st, [chOp('t1', JSON.parse(x))])).join(','));
  ok('mochi_chip pt10 1・9999＝ok', errOf(st, [chOp('t1', 1)]) === 'ok' && errOf(st, [chOp('t1', 9999)]) === 'ok');
  const s2 = must(st, [chOp('t1', 20)]);
  ok('版違い＝conflict mochi_chip・同じ値は版が古くても ok', errOf(s2, [chOp('t1', 30, 1)]) === 'conflict@mochi_chip' && errOf(s2, [chOp('t1', 20, 1)]) === 'ok', errOf(s2, [chOp('t1', 30, 1)]));
  ok('枚の値 ±20億まで ok・20億1＝bad', errOf(st, setCh('t1', { m1: 2000000000 })) === 'ok' && errOf(st, setCh('t1', { m1: 2000000001 })) !== 'ok', errOf(st, setCh('t1', { m1: 2000000001 })));
  const old = clone(st); const ot = old.tables.find((x) => x.table_id === 't1'); delete ot.mochi_chip_pt10; delete ot.mochi_chip_version;
  ok('鍵の無い卓（古い写し）へ枚・mochi_chip＝bad table_id', errOf(old, setCh('t1', { m1: 1 })) === 'bad@table_id' && errOf(old, [chOp('t1', 20, 1)]) === 'bad@table_id');
  const old2 = clone(old); old2.extras.push({ table_id: 't1', member_id: 'm1', kind: 'mochi_chip', value: 2, version: 1 });
  ok('鍵の無い卓に 0 でない枚＝roomGate rules_bad（黙って0にしない）', (roomGate(old2) || {}).mode === 'rules_bad', J(roomGate(old2)));
  const bad = clone(s2); bad.tables[0].mochi_chip_pt10 = 0;
  ok('mochi_chip_pt10 0 の写し＝roomGate rules_bad', (roomGate(bad) || {}).mode === 'rules_bad', J(roomGate(bad)));
}

console.log(`\n${p}/${p + f}`);
console.log('KEKKA ' + J({ passed: p, failed: f, mimiso: 0 }));
process.exit(f ? 1 : 0);
