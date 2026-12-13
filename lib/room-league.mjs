/* room-league.mjs — LGNOLID（12-13 司さん「送ったら何も入ってない部屋になった」の続き・konsaru 12-13）
 * リーグの部屋を ?league 無しで開いた（/r/<token> の招待・?room= だけ・ホームの札）時、どのリーグの表を開くか。null＝ふつうの部屋のまま。
 * 元は部屋の読み（mj_read 'room'）が返す leagues（その部屋の全部・取り消した物も）と st.sessions（リーグでない日だけ）。倉庫は変えない。
 *   ・隠れたリーグの部屋（名が「… 16進5字」・lib/lg-room-name.mjs isHiddenName）＝いつもリーグ（取り消していない一番新しい物・終えた物も＝mj_my_rooms の lg_name と同じ）
 *   ・ふつうの部屋（近藤 等）＝続いている（取り消していない・終えていない）一番新しいリーグが在り、
 *       そのリーグの一番新しい日（作った日・この端末の控えの日）が、リーグでない日（取り消していない）の一番新しい日と同じか後＝リーグ
 *       リーグでない日の方が新しい＝ふつうの部屋のまま（リーグの後でふつうの対局を始めた部屋）
 * 日は YYYY-MM-DD の字で比べる。created_at（Z）は端末の日にする。 */
import { isHiddenName } from './lg-room-name.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const okDay = (s) => (typeof s === 'string' && DAY.test(s) ? s : null);
function localDay(z) {
  if (typeof z !== 'string') return null;
  const t = Date.parse(z);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const newer = (a, b) => (String(a.created_at || '') > String(b.created_at || '') || (String(a.created_at || '') === String(b.created_at || '') && String(a.league_id) > String(b.league_id)));

/* room＝{name, token}・leagues＝読みの leagues・sessions＝st.sessions・daysOf(lid)＝控えのリーグの日（[{date}] か ['YYYY-MM-DD']・無ければ []） */
export function pickRoomLeague({ room, leagues, sessions, daysOf } = {}) {
  if (!Array.isArray(leagues) || !leagues.length) return null;
  const live = leagues.filter((l) => l && typeof l === 'object' && typeof l.league_id === 'string' && UUID.test(l.league_id) && l.voided !== true);
  if (!live.length) return null;
  const top = (arr) => arr.reduce((a, b) => (a && !newer(b, a) ? a : b), null);
  if (room && isHiddenName(room.name, room.token)) return top(live).league_id;
  const on = live.filter((l) => !l.ended_at);
  if (!on.length) return null;
  const lg = top(on);
  let lgDay = localDay(lg.created_at);
  let ds = [];
  try { ds = typeof daysOf === 'function' ? daysOf(lg.league_id) : []; } catch { ds = []; }
  for (const x of Array.isArray(ds) ? ds : []) { if (x && typeof x === 'object' && x.voided === true) continue; const d = okDay(x && typeof x === 'object' ? x.date : x); if (d && (!lgDay || d > lgDay)) lgDay = d; }
  let normal = null;
  for (const s of Array.isArray(sessions) ? sessions : []) { if (!s || s.voided === true) continue; const d = okDay(s.date); if (d && (!normal || d > normal)) normal = d; }
  if (!normal) return lg.league_id;
  if (!lgDay) return null;
  return lgDay >= normal ? lg.league_id : null;
}
