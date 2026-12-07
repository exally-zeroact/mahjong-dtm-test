// 4g（総当たり2 P7）：大きい数が枠を越える時だけ字を縮める。数は上限なし（project_mahjong_jougen_iranai）＝切らない・丸めない・隣と重ねない。
// 縮めても入らない時（MIN の字でも越える）だけ折る。描いた後に呼ぶ（el.innerHTML の後）。
export const FIT_MIN = 11;
export function fitNums(root, sel) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  for (const e of root.querySelectorAll(sel)) {
    e.style.fontSize = ""; e.style.whiteSpace = ""; e.style.overflowWrap = "";
    for (let i = 0; i < 3; i++) { // 中の小さい字（pt・!）は縮まない＝割り算は1回で合わないことがある
      const w = e.clientWidth, sw = e.scrollWidth;
      if (!w || sw <= w) break;
      const fs = parseFloat(getComputedStyle(e).fontSize);
      const nf = Math.max(FIT_MIN, Math.floor(fs * w / sw * 10) / 10);
      if (nf >= fs) break;
      e.style.fontSize = nf + "px";
    }
    if (e.scrollWidth > e.clientWidth) { e.style.whiteSpace = "normal"; e.style.overflowWrap = "anywhere"; }
  }
}
