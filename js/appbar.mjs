// 4j（総当たり2 N3-08）：見出しの‹戻る と真ん中の題を重ねない。題は真ん中のまま、戻るの字は題の左までに収めて … で切る。
// 題も長い時は、左右の釦の幅を残し、字を 12px まで縮めてから2段に折る（MIKIRE 12-07＝… で隠さない・全部の字は title 属性でも読める）。字を替えた後に呼ぶ。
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
  // MIKIRE 12-07（コンサルの決め：…で隠さない）＝題が入らない時は字を1px ずつ 12px まで縮め、それでも入らなければ2段に折る
  h.style.fontSize = ''; h.style.whiteSpace = ''; h.style.lineHeight = '';
  for (let fs = 16; fs >= 12 && h.scrollWidth > h.clientWidth + 0.5; fs--) h.style.fontSize = fs + 'px';
  if (h.scrollWidth > h.clientWidth + 0.5) { h.style.whiteSpace = 'normal'; h.style.lineHeight = '1.15'; }
  b.style.maxWidth = Math.max(BACK_MIN, Math.floor(inner / 2 - h.offsetWidth / 2 - GAP)) + 'px';
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => fitBar());
