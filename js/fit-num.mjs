// 4g（総当たり2 P7）：大きい数が枠を越える時だけ字を縮める。数は上限なし（project_mahjong_jougen_iranai）＝切らない・丸めない・隣と重ねない。
// 縮めても入らない時（MIN の字でも越える）だけ折る。描いた後に呼ぶ（el.innerHTML の後）。
// opts.min＝縮める下限（既定 FIT_MIN）。opts.space＝MIN でも越える時、まず空白の所だけで折って（数の途中で折らない）もう一度縮める。
// それでも入らない時だけ字の間で折る（MIKIRE 止め S2：「1位 −99,900」が 280 幅で数の途中で折れていた）。
// opts.grow＝表の升の数：MIN でも入らない時は折らずに、足りない幅だけ表（table）を広げる（表の外の箱が横に流れる）。
export const FIT_MIN = 11;
function shrink(e, min) {
  for (let i = 0; i < 3; i++) { // 中の小さい字（pt・!）は縮まない＝割り算は1回で合わないことがある
    const w = e.clientWidth, sw = e.scrollWidth;
    if (!w || sw <= w) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    const nf = Math.max(min, Math.floor(fs * w / sw * 10) / 10);
    if (nf >= fs) return;
    e.style.fontSize = nf + "px";
  }
}
export function fitNums(root, sel, opts) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const min = opts && opts.min > 0 ? opts.min : FIT_MIN;
  const space = !!(opts && opts.space), grow = !!(opts && opts.grow);
  const els = [...root.querySelectorAll(sel)];
  for (const e of els) { e.style.fontSize = ""; e.style.whiteSpace = ""; e.style.overflowWrap = ""; e.style.wordBreak = ""; } // 先に全部戻してから測る（1つずつ戻して測ると升ごとに描き直しが走る）
  const lack = new Map(); // table → 1列に足りない px の一番大きい物
  for (const e of els) {
    shrink(e, min);
    if (e.scrollWidth <= e.clientWidth) continue;
    if (space) {
      e.style.whiteSpace = "normal"; e.style.overflowWrap = "normal"; e.style.wordBreak = "normal";
      shrink(e, min);
      if (e.scrollWidth <= e.clientWidth) continue;
    }
    const t = grow && e.closest("table");
    if (t) { // 空白で折れる物は折ったまま・空白の無い数は1行のまま（nowrap）で、表を広げる
      if (!space) e.style.whiteSpace = "nowrap";
      lack.set(t, Math.max(lack.get(t) || 0, e.scrollWidth - e.clientWidth));
      continue;
    }
    e.style.whiteSpace = "normal"; e.style.overflowWrap = "anywhere";
  }
  for (const [t, px] of lack) { // 先頭の列（回）は幅が決まっている＝残りの列に同じだけ足す
    const cols = Math.max(1, ((t.tHead && t.tHead.rows[0]) || t.rows[0]).cells.length - 1);
    t.style.minWidth = Math.ceil(t.getBoundingClientRect().width + (px + 1) * cols) + "px";
  }
}
