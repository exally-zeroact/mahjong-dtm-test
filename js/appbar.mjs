// 4j（総当たり2 N3-08）：見出しの‹戻る と真ん中の題を重ねない。題は真ん中のまま、戻るの字は題の左までに収めて … で切る。
// 題も長い時は、左右の釦の幅を残して … で切る（どちらも全部の字は title 属性で読める）。字を替えた後に呼ぶ。
const GAP = 8, BACK_MIN = 72;
export function setBack(b, text) {
  if (!b) return;
  let s = b.querySelector('.back-t');
  if (!s) { b.textContent = ''; s = document.createElement('span'); s.className = 'back-t'; b.appendChild(s); }
  s.textContent = '‹ ' + text; b.title = text;
}
export function fitBar() {
  const bar = document.querySelector('.appbar');
  if (!bar) return;
  const b = bar.querySelector('.back'), h = bar.querySelector('h1');
  if (!b || !h) return;
  const cs = getComputedStyle(bar);
  const inner = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  if (!(inner > 0)) return;
  let rightW = 0;
  for (const r of bar.querySelectorAll('.bar-r, .appbar-r')) if (!r.hidden && r.offsetWidth) rightW += r.offsetWidth + 12;
  b.style.maxWidth = ''; h.style.maxWidth = '';
  const side = Math.max(rightW, Math.min(b.offsetWidth, BACK_MIN));
  h.style.maxWidth = Math.max(48, Math.floor(inner - 2 * (side + GAP))) + 'px';
  h.title = h.textContent;
  b.style.maxWidth = Math.max(BACK_MIN, Math.floor(inner / 2 - h.offsetWidth / 2 - GAP)) + 'px';
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => fitBar());
