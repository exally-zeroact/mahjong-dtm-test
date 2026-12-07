/* revert.test.mjs — K-2：履歴の組→取り消しの組（lib/revert.mjs）の正解表（k2scr_sadame v1 §2・k2s_sadame v3 §3）
 * 使い方: node tests/revert.test.mjs [--self-test]
 *   --self-test＝lib の「後の行が在るか（touched）」の検めと「今の値＝after」の検めを外した写しで同じ表を回し、赤になるかを見る
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps, hanchanView, sessionSeisan, bustedSeats } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const LIB = join(HERE, '..', 'lib', 'revert.mjs');
const J = JSON.stringify;

function table(revertPlan, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) p++; else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const H = 'h1', T = 't1', M = 'm1', M2 = 'm2';
  const st = (o = {}) => ({
    members: [{ member_id: M, name: '山田2' }, { member_id: M2, name: '田中' }],
    tables: [{ table_id: T, next_table_id: null }],
    hanchans: [{ hanchan_id: H, table_id: T, cells: [30000, 25000, null, 20000], cell_ver: [1, 2, null, 1], voided: false, version: 1 }],
    extras: [{ table_id: T, member_id: M, kind: 'chip', value: 3, version: 2 }],
    ...o,
  });
  const g = (rows, o = {}) => ({ group_id: 'g', max_id: Math.max(...rows.map((r) => r.id)), rows, touched: {}, hidden: 0, ...o });
  const row = (id, op, tbl, row_key, col, b, a, v) => ({ id, op, tbl, row_key, col, before_value: b, after_value: a, after_version: v });
  const cellR = (id, seat, b, a, v, op = 'cell_set') => row(id, op, 'cells', { hanchan_id: H, seat }, 'value', b, a, v);

  // cell_set
  let r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)]), st());
  ok('cell_set → 前の値へ・版は after_version', r.ok && J(r.ops) === J([{ op: 'cell_set', hanchan_id: H, seat: 1, value: 30000, base_version: 2 }]), J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 26000, 2)]), st());
  ok('cell_set 今の値が after でない → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 1)]), st());
  ok('cell_set 版が違う → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([cellR(10, 0, null, 30000, 1)]), st());
  ok('cell_set 空いた席に入れた（before null）→ no_revert', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)]), st({ hanchans: [] }));
  ok('cell_set 半荘が写しに無い → unknown', !r.ok && r.why === 'unknown', J(r));
  // 同じ的が2度
  r = revertPlan(g([cellR(10, 1, 30000, 28000, 1), cellR(11, 1, 28000, 25000, 2)]), st());
  ok('同じ席を2度 → 新しい after と比べ・古い before へ', r.ok && r.ops.length === 1 && r.ops[0].value === 30000 && r.ops[0].base_version === 2, J(r));
  // extra
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 3, 2)]), st());
  ok('extra_add → extra_set 前の値', r.ok && J(r.ops) === J([{ op: 'extra_set', table_id: T, member_id: M, kind: 'chip', value: 1, base_version: 2 }]), J(r));
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', null, 3, 2)]), st());
  ok('extra_add 新しい行（before null）→ 0 へ', r.ok && r.ops[0].value === 0, J(r));
  r = revertPlan(g([row(20, 'extra_set', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 4, 2)]), st());
  ok('extra 今の値が違う → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 3, 2)]), st({ tables: [{ table_id: T, next_table_id: 't2' }] }));
  ok('extra 卓が後で区切られた → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: 'tx', member_id: M, kind: 'chip' }, 'value', 1, 3, 2)]), st());
  ok('extra 卓が写しに無い → unknown', !r.ok && r.why === 'unknown', J(r));
  // rename
  r = revertPlan(g([row(30, 'member_rename', 'members', { id: M }, 'name', '山田', '山田2', 2)]), st());
  ok('member_rename → 前の名', r.ok && J(r.ops) === J([{ op: 'member_rename', member_id: M, name: '山田', base_name: '山田2' }]), J(r));
  r = revertPlan(g([row(30, 'member_rename', 'members', { id: M2 }, 'name', '佐藤', '田中3', 2)]), st());
  ok('member_rename 今の名が違う → changed', !r.ok && r.why === 'changed', J(r));
  // void / unvoid
  const vr = (id, b, a, op) => row(id, op, 'hanchans', { id: H }, 'voided', b, a, 2);
  r = revertPlan(g([vr(40, false, true, 'hanchan_void')]), st({ hanchans: [{ hanchan_id: H, table_id: T, cells: [1, 2, 3, 4], cell_ver: [1, 1, 1, 1], voided: true, version: 2 }] }));
  ok('hanchan_void → unvoid', r.ok && J(r.ops) === J([{ op: 'hanchan_unvoid', hanchan_id: H }]), J(r));
  r = revertPlan(g([vr(40, true, false, 'hanchan_unvoid')]), st());
  ok('hanchan_unvoid → void', r.ok && J(r.ops) === J([{ op: 'hanchan_void', hanchan_id: H }]), J(r));
  r = revertPlan(g([vr(40, false, true, 'hanchan_void')]), st());
  ok('hanchan_void 今は戻っている → changed', !r.ok && r.why === 'changed', J(r));
  // hanchan_start
  const startRows = [row(50, 'hanchan_start', 'hanchans', { id: H }, null, null, { table_id: T }, 1), cellR(51, 0, null, 30000, 1, 'hanchan_start'), cellR(52, 1, null, 25000, 1, 'hanchan_start')];
  r = revertPlan(g(startRows, { touched: { [H]: false } }), st());
  ok('hanchan_start 後の行なし → void・untouched_after＝組の max_id', r.ok && J(r.ops) === J([{ op: 'hanchan_void', hanchan_id: H, untouched_after: 52 }]), J(r));
  r = revertPlan(g(startRows, { touched: { [H]: true } }), st());
  ok('hanchan_start 後の行あり → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g(startRows, { touched: {} }), st());
  ok('hanchan_start touched が読めない → unknown（送らない）', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g(startRows, { touched: { [H]: false } }), st({ hanchans: [{ hanchan_id: H, table_id: T, cells: [30000, 25000], cell_ver: [5, 5], voided: true, version: 2 }] }));
  ok('hanchan_start 今は取り消し済み → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([...startRows, row(53, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 3, 2)], { touched: { [H]: false } }), st());
  ok('hanchan_start＋チップの組 → 逆の op 2つ（新しい物から）', r.ok && r.ops.length === 2 && r.ops[0].op === 'extra_set' && r.ops[1].op === 'hanchan_void' && r.ops[1].untouched_after === 53, J(r));
  // no_revert・derived
  r = revertPlan(g([row(60, 'table_seats', 'tables', { id: T }, 'seats', [], [], 2)]), st());
  ok('W の外の op → no_revert', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2), row(11, 'hanchan_order', 'hanchans', { id: H }, 'ton_order', [], [], 2)]), st());
  ok('W の外の行（hanchan_order）が返ってきても → no_revert（捨てない）', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)], { hidden: 1 }), st());
  ok('倉庫が W の外の行を隠した組（hidden に数える）→ no_revert', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2), cellR(11, 3, 21000, 20000, 2)]), st());
  ok('組の1つでも changed → 組ごと changed（半分だけ戻さない）', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)], { hidden: 1 }), st());
  ok('隠した行（tobi_set 等）が組に在る → no_revert（点だけ戻さない）', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)], { hidden: undefined }), st());
  ok('hidden が読めない → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 3, 2)]), st({ tables: [{ table_id: T, session_id: 's1', next_table_id: null }], loaded: ['s0'] }));
  ok('extra 開催の中身を読んでいない → unknown', !r.ok && r.why === 'unknown', J(r));
  // K-2 v7.1（k2_sadame_v7 §2・§4）：tobi_set・tobi_auto・kyotaku_set
  const hT = (o = {}) => st({ hanchans: [{ hanchan_id: H, table_id: T, cells: [30000, 25000, null, 20000], cell_ver: [1, 2, null, 1], voided: false, version: 4, tobi_to: { r: [1] }, tobi_version: 3, lost: 2000, ...o }] });
  const tR = (id, b, a, v, op = 'tobi_set') => row(id, op, 'hanchans', { id: H }, 'tobi_to', b, a, v);
  const kR = (id, b, a, v) => row(id, 'kyotaku_set', 'hanchans', { id: H }, 'lost_kyotaku', b, a, v);
  r = revertPlan(g([tR(70, { r: [] }, { r: [1] }, 3)]), hT());
  ok('tobi_set → 前の tobi_to・版は after_version', r.ok && J(r.ops) === J([{ op: 'tobi_set', hanchan_id: H, tobi_to: { r: [] }, base_version: 3 }]), J(r));
  r = revertPlan(g([tR(70, { 2: 0, 3: 0 }, { 3: 0 }, 3, 'tobi_auto')]), hT({ tobi_to: { 3: 0 } }));
  ok('tobi_auto → tobi_set で前の tobi_to', r.ok && J(r.ops) === J([{ op: 'tobi_set', hanchan_id: H, tobi_to: { 2: 0, 3: 0 }, base_version: 3 }]), J(r));
  r = revertPlan(g([tR(70, { r: [] }, { r: [1] }, 2)]), hT());
  ok('tobi 版が違う → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([tR(70, { r: [] }, { r: [2] }, 3)]), hT());
  ok('tobi 今の値が after でない → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([tR(70, { r: [] }, { r: [1] }, 3)]), hT({ voided: true }));
  ok('tobi 半荘が取り消し済み → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([tR(70, null, { r: [1] }, 3)]), hT());
  ok('tobi 前の値が形でない → unknown', !r.ok && r.why === 'unknown', J(r));
  // A29：yaki_set（読みに欄が無い＝[]・版1）
  const yR = (id, b, a, v) => row(id, 'yaki_set', 'hanchans', { id: H }, 'yaki_r', b, a, v);
  r = revertPlan(g([yR(71, [], [1, 3], 2)]), hT({ yaki_r: [1, 3], yaki_version: 2 }));
  ok('yaki_set → 前の yaki_r・版は after_version', r.ok && J(r.ops) === J([{ op: 'yaki_set', hanchan_id: H, yaki_r: [], base_version: 2 }]), J(r));
  r = revertPlan(g([yR(71, [2], [], 3)]), hT());
  ok('yaki 欄が無い半荘＝[]・版1 と読む（版3 の行とは違う → changed）', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([yR(71, [1], [2], 2)]), hT({ yaki_r: [3], yaki_version: 2 }));
  ok('yaki 今の値が after でない → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([yR(71, [1], [2], 2)]), hT({ yaki_r: [2], yaki_version: 3 }));
  ok('yaki 版が違う → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([yR(71, null, [2], 2)]), hT({ yaki_r: [2], yaki_version: 2 }));
  ok('yaki 前の値が形でない → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g([yR(71, [1], [2], 2)]), hT({ yaki_r: [2], yaki_version: 2, voided: true }));
  ok('yaki 半荘が取り消し済み → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2), tR(70, { r: [1] }, { r: [1] }, 3)]), hT());
  ok('tobi 前と後が同じ → 飛ばす（点だけ戻す）', r.ok && J(r.ops) === J([{ op: 'cell_set', hanchan_id: H, seat: 1, value: 30000, base_version: 2 }]), J(r));
  r = revertPlan(g([kR(80, 0, 2000, 4)]), hT());
  ok('kyotaku_set → 前の供託・版は after_version', r.ok && J(r.ops) === J([{ op: 'kyotaku_set', hanchan_id: H, value: 0, base_version: 4 }]), J(r));
  r = revertPlan(g([kR(80, 0, 2000, 3)]), hT());
  ok('kyotaku 版が違う（void 等で上がった）→ changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([kR(80, 0, 3000, 4)]), hT());
  ok('kyotaku 今の値が after でない → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([kR(80, 0, 2000, 4)]), hT({ voided: true }));
  ok('kyotaku 半荘が取り消し済み → changed', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([kR(80, 500, 2000, 4)]), hT());
  ok('kyotaku 前の値が1000の倍数でない → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g([kR(80, -1000, 2000, 4)]), hT());
  ok('kyotaku 前の値が − → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2), tR(11, { r: [] }, { r: [1] }, 3), kR(12, 0, 2000, 4)]), hT());
  ok('直す画面の組（点＋飛び賞＋供託）→ 点の op が先・3つとも前へ', r.ok && r.ops.length === 3 && J(r.ops[0]) === J({ op: 'cell_set', hanchan_id: H, seat: 1, value: 30000, base_version: 2 }) && r.ops.slice(1).map((o) => o.op).sort().join() === 'kyotaku_set,tobi_set', J(r));
  r = revertPlan(g([tR(11, { r: [] }, { r: [1] }, 3), row(12, 'hanchan_order', 'hanchans', { id: H }, 'ton_order', [], [], 2)]), hT());
  ok('飛び賞＋hanchan_order の組 → no_revert', !r.ok && r.why === 'no_revert', J(r));
  // お金の往復（§4・lib で当てて pt10・精算が前と同じ）
  const RR = { ...defaultRules(4), rate: 100, chip_pt10: 20, shugi_pt10: 10, hakoshita: false, round: 'gosha', kyotaku_end: 'kieru' };
  const S = ['m1', 'm2', 'm3', 'm4'];
  const s0 = emptyState(); s0.rules = RR;
  const b0 = applyOps(s0, [...S.map((m, i) => ({ op: 'member_add', member_id: m, name: '人' + i })), { op: 'session_add', session_id: 's1', date: '2026-11-29', rate: 100 },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: S, cells: [40000, 30000, 20000, 10000] }]);
  const C = (x) => JSON.parse(J(x));
  if (!b0.ok) ok('往復 元が当たる', false, J(b0.res));
  else {
    const before = C(b0.state), h0 = before.hanchans[0];
    const fwd = applyOps(C(before), [{ op: 'cell_set', hanchan_id: 'h1', seat: 3, value: -5000, base_version: h0.cell_ver[3] }, { op: 'cell_set', hanchan_id: 'h1', seat: 0, value: 54000, base_version: h0.cell_ver[0] },
      { op: 'tobi_set', hanchan_id: 'h1', tobi_to: { r: [0] }, base_version: h0.tobi_version }, { op: 'kyotaku_set', hanchan_id: 'h1', value: 1000, base_version: h0.version }]);
    const mid = C(fwd.state), h1 = mid.hanchans[0];
    const V = (s) => { const v = hanchanView(s.tables[0].rules, s.hanchans[0]); return J([v.ok, v.pt10, v.tobiPt10]); };
    ok('往復 直した後は飛ぶ・pt が違う（試験の意味）', fwd.ok && J(bustedSeats(mid.tables[0].rules, h1.cells)) === '[3]' && V(mid) !== V(before) && J(hanchanView(mid.tables[0].rules, h1).tobiPt10) !== '[0,0,0,0]', J(fwd.res) + ' ' + V(mid));
    const hist = [row(1, 'cell_set', 'cells', { hanchan_id: 'h1', seat: 3 }, 'value', 10000, -5000, h1.cell_ver[3]), row(2, 'cell_set', 'cells', { hanchan_id: 'h1', seat: 0 }, 'value', 40000, 54000, h1.cell_ver[0]),
      row(3, 'tobi_set', 'hanchans', { id: 'h1' }, 'tobi_to', h0.tobi_to, h1.tobi_to, h1.tobi_version), row(4, 'kyotaku_set', 'hanchans', { id: 'h1' }, 'lost_kyotaku', h0.lost, h1.lost, h1.version)];
    const pl = revertPlan(g(hist), C(mid));
    const back = pl.ok ? applyOps(C(mid), pl.ops) : { ok: false, res: pl };
    ok('往復 取り消しが当たる', back.ok, J(back.res));
    if (back.ok) {
      const hb = back.state.hanchans[0];
      ok('往復 点・飛び賞・供託が前と同じ', J(hb.cells) === J(h0.cells) && canon0(hb.tobi_to) === canon0(h0.tobi_to) && hb.lost === h0.lost, J(hb));
      ok('往復 半荘の pt10（飛び賞込み）が前と同じ', V(back.state) === V(before), V(back.state) + ' vs ' + V(before));
      ok('往復 開催の精算が前と同じ', J(sessionSeisan(back.state, 's1')) === J(sessionSeisan(before, 's1')));
    }
  }
  r = revertPlan({ rows: [] }, st());
  ok('形の悪い組 → unknown', !r.ok && r.why === 'unknown', J(r));
  return { p, f };
}

function canon0(x) { return J(Object.keys(x || {}).sort().map((k) => [k, x[k]])); }

const self = process.argv.includes('--self-test');
const { revertPlan } = await import(pathToFileURL(LIB).href);
const a = table(revertPlan, false);
console.log('■ 正解表 ' + a.p + '/' + (a.p + a.f));
let bad = a.f;
let mOk = 0;
if (self) {
  const src = readFileSync(LIB, 'utf8');
  const muts = [
    ['hidden を見ない', "if (group.hidden > 0) return no('no_revert');", ''],
    ['touched を見ない', "if (touched[H] !== false) return no(touched[H] === true ? 'changed' : 'unknown');", ''],
    ['cell の今の値を見ない', "if (h.cells[key.seat] !== last.after_value || (h.cell_ver || [])[key.seat] !== last.after_version) return no('changed');", ''],
    ['untouched_after を付けない', 'untouched_after: group.max_id', 'x: 0'],
    ['tobi の今の値を見ない', "canon(h.tobi_to || {}) !== canon(last.after_value) || ", ''],
    ['tobi の版を見ない', ' || h.tobi_version !== last.after_version', ''],
    ['供託の今の値を見ない', '(h.lost ?? 0) !== last.after_value || ', ''],
    ['供託の版を見ない', "(h.lost ?? 0) !== last.after_value || h.version !== last.after_version", "(h.lost ?? 0) !== last.after_value"],
    ['tobi の版が違う', 'tobi_to: first.before_value, base_version: last.after_version', 'tobi_to: first.before_value, base_version: 0'],
    ['供託の版が違う', "op: 'kyotaku_set', hanchan_id: key.id, value: first.before_value, base_version: last.after_version", "op: 'kyotaku_set', hanchan_id: key.id, value: first.before_value, base_version: 0"],
    ['tobi を戻さない', "tail.push({ op: 'tobi_set'", "void ({ op: 'tobi_set'"],
    ['yaki の今の値を見ない', "canon(yakiR(h)) !== canon(last.after_value) || ", ''],
    ['yaki の版を見ない', ' || yakiV(h) !== last.after_version', ''],
    ['yaki を戻さない', "tail.push({ op: 'yaki_set'", "void ({ op: 'yaki_set'"],
  ];
  const dir = mkdtempSync(join(tmpdir(), 'revert-self-'));
  let i = 0;
  for (const [name, from, to] of muts) {
    if (!src.includes(from)) { console.log('  ✗ 壊しの字が lib に無い: ' + name); bad++; continue; }
    const f = join(dir, 'm' + (i++) + '.mjs');
    writeFileSync(f, src.replace(from, to).replace("'./room-state.mjs'", J(pathToFileURL(join(HERE, '..', 'lib', 'room-state.mjs')).href)));
    const m = await import(pathToFileURL(f).href);
    const r = table(m.revertPlan, true);
    if (r.f > 0) { mOk++; console.log('  ✓ 壊し「' + name + '」→ 赤 ' + r.f); } else { console.log('  ✗ 壊し「' + name + '」でも緑'); bad++; }
  }
}
console.log(bad ? 'NG ' + bad : 'OK');
console.log('KEKKA ' + JSON.stringify({ passed: a.p + mOk, failed: bad, mimiso: 0 }));
process.exit(bad ? 1 : 0);
