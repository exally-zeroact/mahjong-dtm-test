/* list-safe.mjs — ONEBAD（memory/mahjong_tataki_2026-11-20/onebad_sadame_v1.md v2 §5）＝倉庫の一覧の1つが形の合わない物でも頁が白くならない
 * leagueOk(l)        → リーグの行の形（物・league_id が字）
 * leaguesShown(arr)  → 一覧の表示と「点が入ったか」の印で使う分＝形の合う物だけ（配列でない＝[]）
 * leaguesAllOk(arr)  → 外す／消すの確かめ用＝全部の形が合うか（1つでも悪い＝false＝今の「点が読めませんでした」で押せない＝止まる側）
 * pageKey(last, deleted) → 頁送りの鍵 { at, id } ／ 作れない（最後の行が物でない・room_id が字でない・時刻が字でない）＝null＝呼ぶ側は「読めなかった」にする
 */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
export const leagueOk = (l) => isObj(l) && isStr(l.league_id);
export const leaguesShown = (arr) => (Array.isArray(arr) ? arr.filter(leagueOk) : []);
export const leaguesAllOk = (arr) => Array.isArray(arr) && arr.every(leagueOk);
export function pageKey(last, deleted) {
  if (!isObj(last) || !isStr(last.room_id)) return null;
  const at = deleted ? last.deleted_at : last.last_write_at || last.created_at;
  return isStr(at) ? { at, id: last.room_id } : null;
}
