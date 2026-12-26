// 4j（総当たり2 N3-08）：見出しの‹戻る と真ん中の題を重ねない。題は真ん中のまま、戻るの字は題の左までに収めて … で切る。
// 題も長い時は、左右の釦の幅を残し、字を 12px まで縮めてから2段に折る（MIKIRE 12-07＝… で隠さない・全部の字は title 属性でも読める）。字を替えた後に呼ぶ。
const GAP = 8, BACK_MIN = 72, BACK_TIGHT = 56; // HDR280：‹戻る を一番縮めた時の幅（「‹ 木曜…」＝字2つ＋…）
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
  b.style.maxWidth = ''; b.style.flexShrink = ''; b.style.minWidth = ''; h.style.maxWidth = ''; h.classList.remove('h1-left');
  h.style.fontSize = ''; h.style.whiteSpace = ''; h.style.lineHeight = ''; h.style.overflow = ''; h.style.overflowWrap = ''; h.style.minWidth = '';
  h.title = h.textContent;
  // 字の幅は中身の字で測る（人の名前の題は .nm5 が…で切るので h の scrollWidth には出ない・NAMEALL5）
  const over = () => { const r = document.createRange(); r.selectNodeContents(h); return Math.max(r.getBoundingClientRect().width, h.scrollWidth) > h.clientWidth + 0.5; };
  const bNat = Math.ceil(b.getBoundingClientRect().width); // NAMEALL7 直し2（12-12 +1 を外した＝280 の部屋の題「12/12 卓1」が 1px 狭まり2段に折れて帯の外へ 2px）・NAMEALL7：‹戻る の幅は題を左に寄せる前（題が横に並ぶ前＝押されていない）に小数で測る（offsetWidth は切り捨て＝35.4 の字が 35 の箱で2段に割れた）
  const side = Math.max(rightW, Math.min(bNat, BACK_MIN));
  h.style.maxWidth = Math.max(48, Math.floor(inner - 2 * (side + GAP))) + 'px';
  if (over()) {
    // NAMEALL5（12-12 コンサル：人の頁 280 の題「やまだたろうざえ…」の右が 60px 空いていた）：真ん中に入らない題は ‹戻る のすぐ右に寄せて
    // 右端（右の釦の手前）まで使う＝左右に同じ幅を取っておかない。それでも入らなければ字を1px ずつ 12px まで縮める
    h.classList.add('h1-left');
    const fg = parseFloat(cs.columnGap) || 12;
    const avail = inner - fg - rightW, bMin = Math.min(bNat, BACK_TIGHT);
    let bw = Math.min(bNat, Math.max(BACK_MIN, Math.floor(inner / 2 - fg)));
    // HDR280（12-13 コンサル tk4_280：題「12/13 卓4」が2段・‹ 木曜リーグ も折れた）＝‹戻る は1行で …（css .back-t）。題が ‹戻る を bMin まで縮めれば1行に入るなら、題に先に場所を渡す
    const svW = h.style.maxWidth; h.style.maxWidth = 'none'; const tw = textW(h); h.style.maxWidth = svW;
    if (tw > avail - bw && tw <= avail - bMin) bw = Math.max(bMin, Math.floor(avail - tw - 1));
    b.style.maxWidth = bw + 'px'; b.style.minWidth = bMin + 'px';
    // NAMEALL7（12-12 テスト版の絵 440→280：人の頁の ‹戦績 が「戦/績」の2段に割れた）：題を左に寄せた時、‹戻る は横に並んだ題に押されて縮まない（幅は上の bw まで・縮むのは題だけ）
    if (bNat <= bw) b.style.flexShrink = '0'; // NAMEALL7 直し2（12-12 CI fba0994 280 リーグ：長い ‹金曜の夜の長い名前… まで縮めず題「12/12 卓1」が1字幅に潰れた）＝縮めないのは1行に入る短い ‹戻る だけ
    h.style.maxWidth = Math.max(48, Math.floor(inner - bw - fg - rightW)) + 'px';
  }
  // MIKIRE 12-07（コンサルの決め：…で隠さない）＝題が入らない時は字を1px ずつ 12px まで縮め、それでも入らなければ2段に折る（人の名前の .nm5 は1行のまま…）
  for (let fs = 16; fs >= 12 && over(); fs--) h.style.fontSize = fs + 'px';
  // 2段の時は箱で切らない＝Linux の日本語の字（Noto CJK）は字の背丈が行の高さ 1.15 より高く、hidden の箱で上下が切れていた（CI の 280 幅・12-07）
  // NAMEALL6：題が人の名前（.nm5）だけの時は折れない（1行のまま…）＝行の高さを詰めない（WebKit 280 で .nm5 の箱が 1.2 に詰まり字の上下が 2px 切れていた）
  // HDR280：12px でも入らない時、2段に折る前に ‹戻る を bMin まで縮めてもう一度（題は1行を先に）
  if (over() && h.classList.contains('h1-left')) { const fg = parseFloat(cs.columnGap) || 12, bMin = Math.min(bNat, BACK_TIGHT); if (parseFloat(b.style.maxWidth) > bMin) { b.style.maxWidth = bMin + 'px'; b.style.flexShrink = '0'; h.style.maxWidth = Math.max(48, Math.floor(inner - bMin - fg - rightW)) + 'px'; h.style.fontSize = ''; for (let fs = 16; fs >= 12 && over(); fs--) h.style.fontSize = fs + 'px'; } }
  const onlyNm = h.children.length === 1 && h.firstElementChild.classList.contains('nm5') && h.textContent.trim() === h.firstElementChild.textContent.trim();
  if (over() && !onlyNm) { h.style.whiteSpace = 'normal'; h.style.lineHeight = '1.2'; h.style.overflow = 'visible'; h.style.overflowWrap = 'break-word'; numNoWrap(h); let mw = 0; for (const s of h.querySelectorAll('.nb')) mw = Math.max(mw, s.getBoundingClientRect().width); if (mw) { h.style.minWidth = Math.ceil(mw) + 'px'; b.style.flexShrink = ''; } } // 数の箱の幅（その場で測る）より題を狭めない・足りない分は ‹戻る が縮む // BIG8 直し2（d977d7a の CI 赤 280 リーグ：2段の題「12/12 卓1」が anywhere で数の途中「12/」「12」に折れた）＝2段は語の切れ目で折る（入らない1語だけ割る）
  if (!h.classList.contains('h1-left')) b.style.maxWidth = Math.max(BACK_MIN, Math.floor(inner / 2 - h.offsetWidth / 2 - GAP)) + 'px';
}
function textW(h) { const r = document.createRange(); r.selectNodeContents(h); return Math.ceil(r.getBoundingClientRect().width); }
// BIG8 直し2：2段の題の数（12/12・1,000 等）は丸ごと1つの箱にして途中で折らない（Chromium は「/」の後ろで折る＝break-word では止まらない）
function numNoWrap(h) {
  const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); const ns = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (!(n.parentElement && n.parentElement.classList.contains('nb'))) ns.push(n);
  for (const n of ns) {
    const t = n.textContent, re = /[−\-+]?\d[\d,./:]*\d/g; let m, last = 0; const f = document.createDocumentFragment();
    while ((m = re.exec(t))) { f.append(t.slice(last, m.index)); const s = document.createElement('span'); s.className = 'nb'; s.style.whiteSpace = 'nowrap'; s.textContent = m[0]; f.append(s); last = m.index + m[0].length; }
    if (last) { f.append(t.slice(last)); n.replaceWith(f); }
  }
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => fitBar());
/* DBLBACK（G3 12-07）：‹戻る を2度押すと、1度目で同じ頁の中の前の画面へ戻って帯が次の行き先（‹ ホーム 等）に替わり、2度目がそこまで進んでいた
   （history.back は2つ戻っていた）＝頁の中で戻った後 BACK_QUIET ms は ‹戻る の押しを捨てる。1度目は遅らせない。fn 無し＝今まで通り href へ。 */
export const BACK_QUIET = 400;
let backQuietTo = 0;
// DBLBACK 直し（CI 47932220673 a20・mm・keisan 赤）：‹戻る の後に別の所を押して頁を進めたら、次の ‹戻る は2度押しではない＝捨てる時間を解く
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (ev) => { const t = ev.target; if (!(t && t.closest && t.closest('.appbar .back'))) backQuietTo = 0; }, true);
if (typeof document !== 'undefined') document.addEventListener('click', (ev) => { const t = ev.target; if (!(t && t.closest && t.closest('.appbar .back'))) backQuietTo = 0; }, true);
export function backTap(b, fn) {
  if (!b) return;
  if (!b.dataset.bq) {
    b.dataset.bq = '1';
    b.addEventListener('click', (ev) => { if (performance.now() < backQuietTo) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  }
  b.onclick = fn ? (ev) => { ev.preventDefault(); backQuietTo = performance.now() + BACK_QUIET; fn(); } : null;
}
/* HOMEHIST-B §3：戦績・対局履歴の行から開いた卓の ‹ ＝字と行き先をここ1か所で決める。rk='1'＝ホームの［対局履歴］から（m＝選んでいた月）・無い時は今まで通り戦績のその人の頁 */
export const RK_M = /^(\d{4}-\d{2}|all)$/;
export function histBack({ sk, rk, m } = {}) {
  if (rk === '1') return { back: '対局履歴', url: '/senseki.html?rireki=1' + (RK_M.test(m || '') ? '&m=' + m : '') };
  return { back: '戦績', url: '/senseki.html' + (typeof sk === 'string' && sk ? '?sk=' + encodeURIComponent(sk) : '') };
}
