/* name-hist.mjs — ★この端末で前に使った名前（localStorage mj-names:<uid>）の並べ方★（A33・a33_sadame v1・純関数）
 * =============================================================================
 * 司さん 11-30「りゅつきを直してりゅうきにしたのに消せれんやないか」＝名前を直しても古い名前が候補に残り、消す道も無かった。
 *   histAdd(list, nm, cap)        … 足した名前を先頭へ（同じ key は1つ・cap まで）＝前の rememberName と同じ
 *   histRename(list, oldNm, newNm) … 古い名前の key の枠を、同じ枠のまま新しい名前に置き換える（新しい名前の key の他の枠は消す）。
 *                                   古い名前が並びに無い時は何も足さない（並びをそのまま返す）
 *   histDrop(list, nm)             … その名前の key を並びから消す（端末だけ・倉庫は触らない）
 * key は nameKey（倉庫と同じそろえた字）＝カナ・全角半角・空白の違いは同じ名前。字でない物・空の名前は落とす。
 */
import { nameKey } from './name-key.mjs';

export const HIST_MAX = 30;
const clean = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string' && nameKey(x) !== '') : []);

export function histAdd(list, nm, cap = HIST_MAX) {
  const k = nameKey(nm);
  const a = clean(list).filter((x) => nameKey(x) !== k);
  if (typeof nm === 'string' && k !== '') a.unshift(nm);
  return a.slice(0, cap);
}

export function histRename(list, oldNm, newNm) {
  const a = clean(list);
  const ko = nameKey(oldNm), kn = nameKey(newNm);
  if (typeof newNm !== 'string' || kn === '') return a;
  const i = a.findIndex((x) => nameKey(x) === ko);
  if (i < 0) return a;
  const out = [];
  a.forEach((x, j) => {
    if (j === i) out.push(newNm);
    else if (nameKey(x) !== kn && nameKey(x) !== ko) out.push(x);
  });
  return out;
}

export function histDrop(list, nm) {
  const k = nameKey(nm);
  return clean(list).filter((x) => nameKey(x) !== k);
}
