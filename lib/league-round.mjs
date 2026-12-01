/* league-round.mjs — ★A23 リーグの次の半荘の人・NEXT2 回戦★（定め memory/mahjong_tataki_2026-11-20/l_sadame.md v1.3 §1 A23・§2・§3）
 * =============================================================================
 * 画面（gamen-room.mjs）と node 試験が同じ物を使う純関数。st＝その頁の st（リーグの頁は mj_read 'league'）。
 *
 * baseSeats(st, tableId, n) → { seats: [member_id…] | null, from: 'table' | 'hanchan' | null }
 *   土台の規則（他の卓との重なりは見ない）。卓＝tableId の鎖の最後の卓。
 *   ・卓の席（t.seats）が在る（1人以上）＝n 人・重ならない・全員名簿に居て active ならそれ。★正しくない時は前の半荘に戻らず null★（v1.2 止め1）
 *   ・卓の席が空＝鎖の取り消していない最後の半荘の席が、同じ条件ならそれ。でなければ null。
 *
 * nextSeats(st, tableId, n, { league }) → [member_id…] | null（null＝人を選ぶ）
 *   ・league !== true（ふつうの部屋）＝今の画面の lastSeats と同じ＝鎖の取り消していない最後の半荘の席（無ければ null）。
 *   ・league === true＝baseSeats の seats。その日の他の卓（tableChains の頭・自分の鎖を除く）の baseSeats と1人でも重なれば null。
 *     ★他の卓は土台の規則で見る（互いを見る輪にしない）★
 *   league の印は画面の lgSess（'league' の読みの日に league_id は無い＝lib は st から判じない・v1.1 止め3）。
 *
 * rounds(st, tableId) → [{ no, hanchanIds: [hanchan_id…], members: [member_id…] }]（NEXT2 league_hyouji_sadame v1.1 §0・見せ方だけ）
 *   リーグの日の卓は 1半荘＝1回戦。鎖（chainView の rows の順）の取り消していない半荘ごとに1つの回戦（no＝1〜）。
 *   取り消した半荘は回戦に数えず、直前の回戦の hanchanIds に入れる（先頭の取り消しは1回戦へ）。
 *   members＝その回戦の取り消していない半荘の席の順。取り消していない半荘が無い・卓が無い＝[]。
 *   （A23 の roundCheck は［次の対局］と一緒に外した＝NEXT2 §6）
 */
import { tableChain, chainView } from './room-state.mjs';
import { tableChains } from './league-rank.mjs';

const isArr = Array.isArray;

function chainLastOf(st, tableId) {
  const ch = tableChain(st, tableId);
  const id = ch.length ? ch[ch.length - 1] : tableId;
  return (st.tables || []).find((t) => t.table_id === id) || null;
}
function chainHanchans(st, tableId) {
  const ch = new Set(tableChain(st, tableId));
  return (st.hanchans || []).filter((h) => ch.has(h.table_id) && !h.voided);
}
/* n 人・重ならない・全員名簿に居て active */
function okSeats(st, seats, n) {
  if (!isArr(seats) || seats.length !== n || new Set(seats).size !== n) return false;
  return seats.every((m) => { const x = (st.members || []).find((y) => y.member_id === m); return !!x && x.active !== false; });
}
const nOf = (st, tableId) => { const t = chainLastOf(st, tableId); return t && t.rules && Number.isInteger(t.rules.players) ? t.rules.players : null; };

export function baseSeats(st, tableId, n) {
  const t = chainLastOf(st, tableId);
  if (!t) return { seats: null, from: null };
  if (isArr(t.seats) && t.seats.length > 0) return okSeats(st, t.seats, n) ? { seats: t.seats.slice(), from: 'table' } : { seats: null, from: null };
  const hs = chainHanchans(st, tableId);
  const last = hs.length ? hs[hs.length - 1] : null;
  return last && okSeats(st, last.seats, n) ? { seats: last.seats.slice(), from: 'hanchan' } : { seats: null, from: null };
}

export function nextSeats(st, tableId, n, opts = {}) {
  if (!opts || opts.league !== true) {
    const hs = chainHanchans(st, tableId);
    return hs.length ? hs[hs.length - 1].seats.slice() : null;
  }
  const b = baseSeats(st, tableId, n).seats;
  if (!b) return null;
  const t = (st.tables || []).find((x) => x.table_id === tableId);
  if (!t) return null;
  const mine = new Set(tableChain(st, tableId));
  for (const h of tableChains(st, t.session_id)) {
    if (mine.has(h)) continue;
    const hn = nOf(st, h);
    const o = hn === null ? null : baseSeats(st, h, hn).seats;
    if (o && o.some((m) => b.includes(m))) return null;
  }
  return b;
}

export function rounds(st, tableId) {
  const cv = chainView(st, tableId);
  if (!cv) return [];
  const list = [];
  let lead = [];
  for (const r of cv.rows) {
    if (r.voided) { if (list.length) list[list.length - 1].hanchanIds.push(r.hanchan_id); else lead.push(r.hanchan_id); continue; }
    const h = (st.hanchans || []).find((x) => x.hanchan_id === r.hanchan_id);
    list.push({ no: list.length + 1, hanchanIds: [...lead, r.hanchan_id], members: h && isArr(h.seats) ? h.seats.slice() : [] });
    lead = [];
  }
  return list;
}
