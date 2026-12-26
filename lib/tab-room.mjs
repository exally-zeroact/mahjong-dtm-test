/* tab-room.mjs — 同じ人が同じ部屋を2つのタブで開いた時、どちらの頁が部屋を持つか（UNSENT-2TAB）
 * 頁は開いた順の番号 n と uuid を持つ（字＝`n.uuid`）。端末の字（TABK）に在る頁が持ち主。後から開いた頁が取る。
 * 前の頁は端末にも倉庫にも書かない（書くと、後の頁の未送信の点を上書きして消す）。
 */
const RE = /^(\d{1,15})\.([0-9a-z-]{8,64})$/i;
export function parsePage(v) {
  const m = typeof v === 'string' ? RE.exec(v) : null;
  return m ? { n: Number(m[1]), u: m[2] } : null;
}
/* 次の番号：読めない字は 0 と見る */
export function nextSeq(v) {
  const s = typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : 0;
  return s + 1;
}
/* 開いた時に取るか：字が無い・壊れている・自分より前の頁（番号・同じなら uuid）・［ここで続ける］で開いた（force） */
export function takes(cur, page, force) {
  const me = parsePage(page), p = parsePage(cur);
  if (!me) return false;
  if (!p || force) return true;
  return p.n < me.n || (p.n === me.n && p.u < me.u);
}
/* 他の頁に渡っているか：字が無い・壊れている＝渡っていない（今まで通り） */
export function gaveTo(cur, page) {
  return !!(page && parsePage(cur) && cur !== page);
}
/* 渡した後も通す呼び＝読みだけ。ここに無い名は書きと見て止める */
export const READS = new Set(['mj_read', 'mj_my_rules', 'mj_my_people', 'mj_my_names', 'mj_my_rooms', 'mj_near', 'mj_my_name']);
