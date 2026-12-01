/* players-label.mjs — yon3 v1.1（tataki/yon3_sadame_v1.1.md §4 止め6）人数の組と字を1か所で作る
 * comboOf(rules) → '4' | '3' | '4y'（4人3打ち＝players 4・yon3 true）| null（形が違う）
 * playersLabel(rules) → '4人' | '3人' | '4人3打ち'（画面の人数の字は全部これを呼ぶ）
 */
export const COMBOS = Object.freeze(['4', '3', '4y']);
export const COMBO_LABEL = Object.freeze({ 4: '4人', 3: '3人', '4y': '4人3打ち' });
export function comboOf(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.players === 3) return '3';
  if (r.players === 4) return r.yon3 === true ? '4y' : '4';
  return null;
}
export const comboPlayers = (c) => (c === '3' ? 3 : 4);
export function playersLabel(r) { const c = comboOf(r); return c ? COMBO_LABEL[c] : '?'; }
