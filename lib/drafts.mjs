/* drafts.mjs — 打ちかけの数字を、消さずに字の行にする（DRAFTS-PEEK・UNSENT-2TAB の案内が使う）
 * 打った字のまま出す（計算も直しもしない）。出す側で esc する。何も打っていなければ空。
 */
const t = (v) => (v === null || v === undefined ? '' : String(v).trim());
/* 点の頁の「消えた供託」：直しは元と違う時だけ・新しい半荘は 0 と空のほか */
export function lostText(entry) {
  const v = t(entry && entry.lost);
  const was = entry && entry.orig ? String(entry.orig.lost || 0) : '0';
  return v === '' || v === was ? '' : '消えた供託 ' + v;
}
/* 対局前の得点の頁：倉庫の値（people の value／chip）と違う欄だけ。ptText＝欄に出す時と同じ字の作り */
export function mochiLines(form, people, ptText) {
  if (!form) return [];
  const L = [], pts = [], chips = [];
  for (const p of people) {
    const v = form.vals[p.member_id], c = form.chips[p.member_id];
    if (v !== undefined && t(v) !== ptText(p.value)) pts.push(p.name + ' ' + (t(v) || '空'));
    if (c !== undefined && t(c) !== String(p.chip)) chips.push(p.name + ' ' + (t(c) || '空'));
  }
  if (pts.length) L.push('対局前の得点：' + pts.join('・'));
  if (chips.length) L.push('対局前のチップ・祝儀の枚：' + chips.join('・'));
  if (t(form.rate) !== t(form.r0txt)) L.push('レート（1pt＝）：' + (t(form.rate) || '空'));
  if (t(form.cv) !== t(form.cv0txt)) L.push('チップ1枚 pt：' + (t(form.cv) || '空'));
  if (t(form.adding)) L.push('足す人の名前：' + t(form.adding));
  return L;
}
