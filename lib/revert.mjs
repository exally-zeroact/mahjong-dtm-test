/* revert.mjs — K-2：履歴の1つの組を取り消す「普通の書きの組」を作る（k2s_sadame v3 §3・k2scr_sadame v1 §2）
 * 倉庫に新しい書きは無い＝取り消しは逆向きの普通の op（hanchan_void／unvoid・cell_set・extra_set・member_rename）。
 *   倉庫の門（役・リーグ L・版・閉じた部屋）はそのまま全部走る。組は全部か無し（mj_write）。
 * revertPlan(group, st) -> { ok:true, ops } | { ok:false, why:'no_revert'|'changed'|'unknown' }
 *   group＝mj_read(room,'history') の1組（倉庫の形）{ group_id, min_id, max_id, rows:[{id,op,tbl,row_key,col,before_value,after_value,after_version}], touched:{H:bool}, hidden:int }
 *   hidden＝その組の W でも持ち主の継ぎ（owner_inherit・league_inherit）でもない行の数（tobi_auto も数える）（倉庫は行も op の名も返さない）＝1以上なら一部しか戻せない＝no_revert（k2scr v3 §2a・v1 の止め S1・v2 の止め S2）
 *   st＝今の写し（lib/room-state.mjs の形）。押した時の写しで作り直す（一覧を出した時の写しで送らない）。
 *   1つでも取り消せない行が在れば組ごと取り消さない（半分だけ戻さない）。
 */
// K-2 v7.1（k2_sadame_v7 §1）：tobi_set・tobi_auto（hanchans.tobi_to＝飛び賞のお金・hanchanView の tobiPt）・kyotaku_set（hanchans.lost＝合計の確かめ）も戻す。倉庫 mj_read の c_w と同じ並び
import { canon, yakiR, yakiV } from './room-state.mjs'; // 鍵の順に左右されない比べ（tobi_to）

export const W = Object.freeze(['hanchan_start', 'hanchan_void', 'hanchan_unvoid', 'cell_set', 'extra_set', 'extra_add', 'member_rename', 'tobi_set', 'tobi_auto', 'kyotaku_set', 'yaki_set']);   // A29：やきとりの印も戻す（倉庫 c_w と同じ並び）

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isInt = (x) => Number.isSafeInteger(x);
const no = (why) => ({ ok: false, why });
const kOf = (r) => {
  const k = r.row_key || {};
  if (r.tbl === 'cells') return 'c|' + k.hanchan_id + '|' + k.seat;
  if (r.tbl === 'extras') return 'e|' + k.table_id + '|' + k.member_id + '|' + k.kind;
  if (r.tbl === 'members') return 'm|' + k.id + '|' + r.col;
  if (r.tbl === 'hanchans') return 'h|' + k.id + '|' + r.col;
  return null;
};

export function revertPlan(group, st) {
  if (!isObj(group) || !Array.isArray(group.rows) || !isInt(group.max_id) || !isObj(st)) return no('unknown');
  if (!isInt(group.hidden) || group.hidden < 0) return no('unknown');
  if (group.hidden > 0) return no('no_revert'); // 点を直した組の hanchan_order・卓の席等（W の外）は戻せない＝点だけ戻してお金をずらさない
  const touched = isObj(group.touched) ? group.touched : {};
  const rows = group.rows.filter(isObj); // 倉庫は W の行だけ返す（v7.1 から tobi_auto も W）＝ここで捨てる行は無い
  if (!rows.length) return no('no_revert');
  for (const r of rows) if (!W.includes(r.op)) return no('no_revert');
  const hs = Array.isArray(st.hanchans) ? st.hanchans : [], ts = Array.isArray(st.tables) ? st.tables : [];
  const xs = Array.isArray(st.extras) ? st.extras : [], ms = Array.isArray(st.members) ? st.members : [];
  const ops = [], tail = []; // tail＝飛び賞・供託（v7.1 §2：その半荘の点の op の後に送る）
  // 1) hanchan_start H＝その組の H の行（hanchans id=H・cells hanchan_id=H）は void が全部覆う（他の検めより先・§7(2)）
  const starts = rows.filter((r) => r.op === 'hanchan_start' && r.tbl === 'hanchans').map((r) => r.row_key && r.row_key.id);
  if (rows.some((r) => r.op === 'hanchan_start') && !starts.length) return no('unknown');
  const covered = (r) => (r.tbl === 'hanchans' && starts.includes(r.row_key && r.row_key.id)) || (r.tbl === 'cells' && starts.includes(r.row_key && r.row_key.hanchan_id));
  const startOps = [];
  for (const H of starts) {
    const h = hs.find((x) => x.hanchan_id === H);
    if (!h) return no('unknown');
    if (h.voided) return no('changed');
    if (touched[H] !== false) return no(touched[H] === true ? 'changed' : 'unknown'); // 倉庫が後の行を数えた（seats・空いた席の点・tobi も）＝読めない時は送らない
    startOps.push({ op: 'hanchan_void', hanchan_id: H, untouched_after: group.max_id });
  }
  // 2) 残りの行を的ごとにまとめる（同じ的が2度＝新しい行の after と比べ・古い行の before へ戻す）
  const rest = rows.filter((r) => !covered(r)).sort((a, b) => a.id - b.id);
  const by = new Map(), order = [];
  for (const r of rest) {
    const k = kOf(r);
    if (!k) return no('no_revert');
    if (!by.has(k)) { by.set(k, { first: r, last: r }); order.push(k); } else by.get(k).last = r;
  }
  for (const k of order.reverse()) { // 新しい物から
    const { first, last } = by.get(k), key = last.row_key || {};
    if (last.tbl === 'hanchans' && last.col === 'tobi_to') { // v7.1 §2：tobi_set・tobi_auto
      const h = hs.find((x) => x.hanchan_id === key.id);
      if (!h) return no('unknown');
      if (h.voided) return no('changed');
      if (!isObj(first.before_value) || !isObj(last.after_value)) return no('unknown');
      if (canon(h.tobi_to || {}) !== canon(last.after_value) || h.tobi_version !== last.after_version) return no('changed');
      if (canon(first.before_value) === canon(last.after_value)) continue;
      tail.push({ op: 'tobi_set', hanchan_id: key.id, tobi_to: first.before_value, base_version: last.after_version });
    } else if (last.tbl === 'hanchans' && last.col === 'yaki_r') { // A29：yaki_set（読みに欄が無い＝[]・版1）
      const h = hs.find((x) => x.hanchan_id === key.id);
      if (!h) return no('unknown');
      if (h.voided) return no('changed');
      if (!Array.isArray(first.before_value) || !Array.isArray(last.after_value)) return no('unknown');
      if (canon(yakiR(h)) !== canon(last.after_value) || yakiV(h) !== last.after_version) return no('changed');
      if (canon(first.before_value) === canon(last.after_value)) continue;
      tail.push({ op: 'yaki_set', hanchan_id: key.id, yaki_r: first.before_value, base_version: last.after_version });
    } else if (last.tbl === 'hanchans' && last.col === 'lost_kyotaku') { // v7.1 §2：kyotaku_set（版は void・unvoid と同じ h.version＝後で触っていれば changed）
      const h = hs.find((x) => x.hanchan_id === key.id);
      if (!h) return no('unknown');
      if (h.voided) return no('changed');
      if (!isInt(first.before_value) || first.before_value < 0 || first.before_value % 1000 !== 0 || !isInt(last.after_value)) return no('unknown');
      if ((h.lost ?? 0) !== last.after_value || h.version !== last.after_version) return no('changed');
      if (first.before_value === last.after_value) continue;
      tail.push({ op: 'kyotaku_set', hanchan_id: key.id, value: first.before_value, base_version: last.after_version });
    } else if (last.tbl === 'hanchans') {
      if (last.col !== 'voided' || typeof last.after_value !== 'boolean' || typeof first.before_value !== 'boolean') return no('no_revert');
      const h = hs.find((x) => x.hanchan_id === key.id);
      if (!h) return no('unknown');
      if (!!h.voided !== last.after_value) return no('changed');
      if (first.before_value === last.after_value) continue;
      ops.push({ op: first.before_value ? 'hanchan_void' : 'hanchan_unvoid', hanchan_id: key.id });
    } else if (last.tbl === 'cells') {
      const h = hs.find((x) => x.hanchan_id === key.hanchan_id);
      if (!h || !Array.isArray(h.cells) || !isInt(key.seat) || key.seat < 0 || key.seat >= h.cells.length) return no('unknown');
      if (h.voided) return no('changed');
      if (h.cells[key.seat] !== last.after_value || (h.cell_ver || [])[key.seat] !== last.after_version) return no('changed');
      if (first.before_value === null || first.before_value === undefined) return no('no_revert'); // 点の行は消せない（cell_set に null は無い）
      if (!isInt(first.before_value)) return no('unknown');
      ops.push({ op: 'cell_set', hanchan_id: key.hanchan_id, seat: key.seat, value: first.before_value, base_version: last.after_version });
    } else if (last.tbl === 'extras') {
      const t = ts.find((x) => x.table_id === key.table_id);
      if (!t) return no('unknown');
      if (Array.isArray(st.loaded) && !st.loaded.includes(t.session_id)) return no('unknown'); // 中身を読んでいない開催（P5）
      if (t.next_table_id != null) return no('changed'); // 後でルールを変えて卓が区切られた
      const e = xs.find((x) => x.table_id === key.table_id && x.member_id === key.member_id && x.kind === key.kind);
      if (!e) return no('unknown');
      if (e.value !== last.after_value || e.version !== last.after_version) return no('changed');
      const v = first.before_value === null || first.before_value === undefined ? 0 : first.before_value;
      if (!isInt(v)) return no('unknown');
      ops.push({ op: 'extra_set', table_id: key.table_id, member_id: key.member_id, kind: key.kind, value: v, base_version: last.after_version });
    } else if (last.tbl === 'members') {
      if (last.col !== 'name' || typeof first.before_value !== 'string') return no('no_revert');
      const m = ms.find((x) => x.member_id === key.id);
      if (!m) return no('unknown');
      if (m.name !== last.after_value) return no('changed');
      if (typeof last.after_value !== 'string') return no('unknown');
      ops.push({ op: 'member_rename', member_id: key.id, name: first.before_value, base_name: last.after_value }); // REVERTNAME：倉庫の名前が変わっていたら conflict
    } else return no('no_revert');
  }
  const all = [...ops, ...tail, ...startOps];
  if (!all.length) return no('changed');
  return { ok: true, ops: all };
}
