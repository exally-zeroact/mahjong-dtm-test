/* LGSHARE（12-13 司さん「リーグの共有が別の部屋みたいに見える」）：リーグから来た所では隠れた部屋の名（「リーグ名 ebdb1」）を出さず、リーグの名を出す。
 * 元は端末の控えだけ（倉庫は変えない）：
 *   ・mj-league-info:<uid>:<lid>＝gamen-room.mjs saveLeagueInfo が置く { league, days, rid }（部屋の頁をリーグで開くたびに新しくなる）
 *   ・mj-lgroom:<uid>:<rid>＝リーグの一覧（gamen-league.mjs）が隠れた部屋ごとに置くリーグの名（別の端末でも一覧を開けば置かれる）
 * 隠れた部屋か＝名が「… 16進5字」で終わる（gamen-league.mjs hiddenName）・token を知っていればその頭5字と同じ。ふつうの部屋（近藤 等）は部屋の名のまま。 */
const LINFO_P = (uid) => 'mj-league-info:' + uid + ':';
const LGROOM = (uid, rid) => 'mj-lgroom:' + uid + ':' + rid;
const okName = (n) => (typeof n === 'string' && n.trim() ? n.trim() : null);
function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }

/* リーグ（lid）の名＝控えの league.name。無い・読めない＝null */
export function leagueNameOf(uid, lid) {
  if (!uid || !lid) return null;
  const o = readJson(LINFO_P(uid) + lid);
  return o && o.league ? okName(o.league.name) : null;
}
/* 隠れた部屋の名の形か（token が在ればその頭5字まで見る） */
export function isHiddenName(name, token) {
  const m = typeof name === 'string' ? /^.+ ([0-9a-f]{5})$/.exec(name) : null;
  if (!m) return false;
  return typeof token === 'string' && token.length >= 5 ? token.slice(0, 5) === m[1] : true;
}
/* 部屋（{room_id, name, token}）が隠れたリーグの部屋なら、そのリーグの名。ちがう・分からない＝null */
export function lgNameOfRoom(uid, room) {
  if (!uid || !room || typeof room.room_id !== 'string' || !isHiddenName(room.name, room.token)) return null;
  let n = null;
  try {
    const p = LINFO_P(uid);
    for (let i = 0; i < localStorage.length && !n; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(p)) continue;
      const o = readJson(k);
      if (o && o.rid === room.room_id && o.league && o.league.voided !== true) n = okName(o.league.name);
    }
  } catch { /* 控えが読めない＝下の印へ */ }
  if (!n) { try { n = okName(localStorage.getItem(LGROOM(uid, room.room_id))); } catch { n = null; } }
  return n;
}
/* 一覧から：隠れた部屋とそのリーグの名を控える（名を直したら次の一覧で置き直す） */
export function rememberLgRoom(uid, rid, name) {
  const n = okName(name);
  if (!uid || !rid || !n) return;
  try { localStorage.setItem(LGROOM(uid, rid), n); } catch { /* 書けない＝部屋の名のまま */ }
}
