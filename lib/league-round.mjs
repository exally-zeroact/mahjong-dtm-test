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
 * rounds / hanPos / newPos / hasKai / curKai＝5w（5w_sadame_v3.md v3.6 §2）：回戦は倉庫の kai（1半荘＝1回戦 の NEXT2 は取り消し）。下の注。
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

/* 5w（5w_sadame_v3.md v3.6 §2）：回戦は倉庫の kai（人が［次の対局へ］を押した時だけ増える）。kai の鍵が無い半荘＝1（倉庫は kai>1 だけ出す・§1 止め1）。 */
const kaiOf = (o) => (o && Number.isInteger(o.kai) && o.kai >= 1 ? o.kai : 1);
/* 鎖の最後の卓に kai の鍵が在る＝倉庫が 5w を当て済み（端末はこの時だけ kai を送り［次の対局へ］を出す・v3.4 止め1） */
export function hasKai(st, tableId) { const t = chainLastOf(st, tableId); return !!t && Object.prototype.hasOwnProperty.call(t, 'kai') && Number.isInteger(t.kai) && t.kai >= 1; }
/* 今の回戦＝鎖の最後の卓の kai（無い＝1）。半荘の kai がそれより大きい（写しが古い）＝その大きい方 */
export function curKai(st, tableId) {
  const t = chainLastOf(st, tableId);
  let k = kaiOf(t);
  for (const h of chainAll(st, tableId)) k = Math.max(k, kaiOf(h));
  return k;
}
function chainAll(st, tableId) {
  const cv = chainView(st, tableId);
  if (!cv) return [];
  return cv.rows.map((r) => (st.hanchans || []).find((x) => x.hanchan_id === r.hanchan_id)).filter(Boolean);
}
/* rounds(st, tableId) → [{ no, hanchanIds, members }]（no＝1〜今の回戦・半荘0の回戦も空で入る）
 *   hanchanIds＝鎖（chainView の rows の順）の半荘のうち kai＝no の物（取り消しも自分の kai）。
 *   members＝その回戦の最初の取り消していない半荘の席（無ければ・今の回戦なら鎖の最後の卓の t.seats・それも無ければ []）。 */
export function rounds(st, tableId) {
  const cv = chainView(st, tableId);
  if (!cv) return [];
  const n = curKai(st, tableId);
  const list = Array.from({ length: n }, (_, i) => ({ no: i + 1, hanchanIds: [], liveIds: [], members: [] })); // DUPVOID §2：liveIds＝取り消していない回（番号はこれで数える）
  for (const r of cv.rows) {
    const h = (st.hanchans || []).find((x) => x.hanchan_id === r.hanchan_id);
    const k = kaiOf(h);
    const e = list[k - 1];
    e.hanchanIds.push(r.hanchan_id);
    if (!r.voided) e.liveIds.push(r.hanchan_id);
    if (!e.members.length && !r.voided && h && isArr(h.seats)) e.members = h.seats.slice();
  }
  const last = list[n - 1], t = chainLastOf(st, tableId);
  if (last && !last.members.length && t && isArr(t.seats)) last.members = t.seats.slice();
  return list;
}
/* hanPos(st, tableId, hid) → { kai, m, many } | null：その半荘の回戦と回戦の中の順（取り消しも数える）・many＝回戦が2つ以上 */
export function hanPos(st, tableId, hid) {
  const rs = rounds(st, tableId);
  for (const r of rs) { const j = r.hanchanIds.indexOf(hid); if (j >= 0) { const m = r.liveIds.indexOf(hid); return { kai: r.no, m: m >= 0 ? m + 1 : r.hanchanIds.slice(0, j).filter((id) => r.liveIds.includes(id)).length + 1, many: rs.length >= 2 }; } } // DUPVOID §2：取り消した回は数えない（取り消した回自身＝その前の生きた数＋1）
  return null;
}
/* newPos(st, tableId) → { kai, m, many }：次に入れる半荘＝今の回戦の行の数＋1 */
export function newPos(st, tableId) {
  const rs = rounds(st, tableId);
  if (!rs.length) return { kai: 1, m: 1, many: false };
  const r = rs[rs.length - 1];
  return { kai: r.no, m: r.liveIds.length + 1, many: rs.length >= 2 };
}
