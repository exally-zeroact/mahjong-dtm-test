/* heya-modosu.mjs — 消した部屋の印合わせ（A6 a6_sadame v1.4.3 §2 の印合わせだけが残った）
 * A28（a28_sadame v1.1 §3・司さん 11-29「いちいち消したやつここにも載せるや」）：消した部屋を出す所・戻す所はどこにも無い（mountModosu と控えの一覧を外した）。
 * ・ホームが mj_my_rooms(p_deleted) を全頁読めた時だけ applyDel で控えの印を合わせる（一覧の部屋に deleted_at・一覧に無い印は端末の時計で 7日−1時間 より新しい＝倉庫で戻された→外す／古い＝期限切れ→gone:true）。
 * ・A28 §2.1：t0（その読みを始めた時刻）より新しい印と skip（この頁で消した部屋）は触らない＝遅れて返った古い一覧で消した印を外さない。
 */
import { myRooms, patchRoom } from './gamen-core.mjs';

export const DEL_MS = 7 * 24 * 3600e3;
const MARGIN_MS = 3600e3;
const ageOf = (x) => Date.now() - Date.parse(x.deleted_at);
/* 倉庫の消した一覧を全部読めた時：印を合わせる。返し＝印が変わったか */
export function applyDel(uid, rows, t0, skip) {
  const ids = new Set(rows.map((r) => r.room_id));
  let changed = false;
  for (const x of myRooms(uid)) {
    if (!x || !x.room_id) continue;
    if (skip && skip.has(x.room_id)) continue; // この頁で消した部屋
    if (ids.has(x.room_id)) { if (!x.deleted_at) { patchRoom(uid, x.room_id, { deleted_at: rows.find((r) => r.room_id === x.room_id).deleted_at }); changed = true; } continue; }
    if (typeof x.deleted_at !== 'string') continue;
    if (typeof t0 === 'number' && Date.parse(x.deleted_at) >= t0) continue; // 読みより新しい印＝この一覧は知らない（§2.1）
    if (ageOf(x) < DEL_MS - MARGIN_MS) { patchRoom(uid, x.room_id, { deleted_at: null }); changed = true; } // 倉庫で戻された（閉じた・締めた部屋は続きの一覧に出ないのでここで外す）
    else if (x.gone !== true) { patchRoom(uid, x.room_id, { gone: true }); changed = true; } // 期限切れ・掃除済み＝カードに戻さない
  }
  return changed;
}
