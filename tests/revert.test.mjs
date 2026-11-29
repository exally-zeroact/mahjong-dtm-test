/* revert.test.mjs — K-2：履歴の組→取り消しの組（lib/revert.mjs）の正解表（k2scr_sadame v1 §2・k2s_sadame v3 §3）
 * 使い方: node tests/revert.test.mjs [--self-test]
 *   --self-test＝lib の「後の行が在るか（touched）」の検めと「今の値＝after」の検めを外した写しで同じ表を回し、赤になるかを見る
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  ok('member_rename → 前の名', r.ok && J(r.ops) === J([{ op: 'member_rename', member_id: M, name: '山田' }]), J(r));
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
  r = revertPlan(g([cellR(10, 1, -5000, 25000, 2), row(11, 'tobi_auto', 'hanchans', { id: H }, 'tobi_to', {}, {}, 2)]), st());
  ok('W の外の行（tobi_auto）が返ってきても → no_revert（捨てない）', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, -5000, 25000, 2)], { hidden: 1 }), st());
  ok('倉庫が tobi_auto を書いた組（hidden に数える）→ no_revert', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2), cellR(11, 3, 21000, 20000, 2)]), st());
  ok('組の1つでも changed → 組ごと changed（半分だけ戻さない）', !r.ok && r.why === 'changed', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)], { hidden: 1 }), st());
  ok('隠した行（tobi_set 等）が組に在る → no_revert（点だけ戻さない）', !r.ok && r.why === 'no_revert', J(r));
  r = revertPlan(g([cellR(10, 1, 30000, 25000, 2)], { hidden: undefined }), st());
  ok('hidden が読めない → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan(g([row(20, 'extra_add', 'extras', { table_id: T, member_id: M, kind: 'chip' }, 'value', 1, 3, 2)]), st({ tables: [{ table_id: T, session_id: 's1', next_table_id: null }], loaded: ['s0'] }));
  ok('extra 開催の中身を読んでいない → unknown', !r.ok && r.why === 'unknown', J(r));
  r = revertPlan({ rows: [] }, st());
  ok('形の悪い組 → unknown', !r.ok && r.why === 'unknown', J(r));
  return { p, f };
}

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
  ];
  const dir = mkdtempSync(join(tmpdir(), 'revert-self-'));
  let i = 0;
  for (const [name, from, to] of muts) {
    if (!src.includes(from)) { console.log('  ✗ 壊しの字が lib に無い: ' + name); bad++; continue; }
    const f = join(dir, 'm' + (i++) + '.mjs');
    writeFileSync(f, src.replace(from, to));
    const m = await import(pathToFileURL(f).href);
    const r = table(m.revertPlan, true);
    if (r.f > 0) { mOk++; console.log('  ✓ 壊し「' + name + '」→ 赤 ' + r.f); } else { console.log('  ✗ 壊し「' + name + '」でも緑'); bad++; }
  }
}
console.log(bad ? 'NG ' + bad : 'OK');
console.log('KEKKA ' + JSON.stringify({ passed: a.p + mOk, failed: bad, mimiso: 0 }));
process.exit(bad ? 1 : 0);
