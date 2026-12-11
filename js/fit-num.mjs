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
// NAMEWRAP 12-11：順位の表（.r-tc・幅は中身で決まる表）の名前は字の途中で折らない。表が箱より広い時だけ名前の字を
// 同じだけ縮める（下限 opts.min・既定 10px）。下限でも入らない時：横に流せる箱（overflow-x:auto）ならそのまま流す、
// 流せない箱なら最後の手として名前を折る（…で隠さない＝MIKIRE 12-07 の決め）。
export function fitWide(root, tableSel, nameSel, opts) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const min = opts && opts.min > 0 ? opts.min : 10;
  for (const t of root.querySelectorAll(tableSel)) {
    const box = t.parentElement; if (!box) continue;
    const nms = [...t.querySelectorAll(nameSel)];
    if (!nms.length) continue;
    for (const e of nms) { e.style.fontSize = ""; e.style.whiteSpace = ""; e.style.overflowWrap = ""; }
    const bs = getComputedStyle(box);
    const room = () => box.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    for (let i = 0; i < 4; i++) {
      const over = t.getBoundingClientRect().width - room();
      if (over <= 0.5) break;
      const wMax = Math.max(...nms.map((e) => e.getBoundingClientRect().width));
      if (!(wMax > 0)) break;
      const fs = parseFloat(getComputedStyle(nms[0]).fontSize);
      const nf = Math.max(min, Math.floor(fs * Math.max(0, wMax - over - 1) / wMax * 10) / 10);
      if (nf >= fs) break;
      for (const e of nms) e.style.fontSize = nf + "px";
    }
    if (t.getBoundingClientRect().width - room() > 0.5 && !/auto|scroll/.test(bs.overflowX)) {
      for (const e of nms) { e.style.whiteSpace = "normal"; e.style.overflowWrap = "anywhere"; }
    }
  }
}
// NAMEWRAP v3（12-11 13時 司さん「名前小さくしてデフォで5文字はいるようにしろや」）：点の表の頭の名前は、表ごとに同じ字の大きさで
// 全角5字が1行に入る大きさにする（元の大きさより大きくはしない）。6字からは…で切る（CSS の text-overflow）。2行にはしない。
let cv5 = null;
export function fitFive(root, tableSel, nameSel) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  for (const t of root.querySelectorAll(tableSel)) {
    const nms = [...t.querySelectorAll(nameSel)];
    if (!nms.length) continue;
    for (const e of nms) e.style.fontSize = "";
    const cs = getComputedStyle(nms[0]);
    const base = parseFloat(cs.fontSize);
    const avail = Math.min(...nms.map((e) => e.clientWidth).filter((w) => w > 0));
    if (!(avail > 0) || !isFinite(avail)) continue;
    cv5 = cv5 || document.createElement("canvas").getContext("2d");
    cv5.font = [cs.fontStyle, cs.fontWeight, base + "px", cs.fontFamily].join(" ");
    const w5 = Math.max(cv5.measureText("あああああ").width, cv5.measureText("ＭＭＭＭＭ").width);
    if (!(w5 > 0)) continue;
    const fs = Math.min(base, Math.floor(base * (avail - 1) / w5 * 10) / 10);
    if (fs < base) for (const e of nms) e.style.fontSize = fs + "px";
    capNm6(nms); // NOW35：表の頭も 6字からは…
  }
}
// NAMEALL（12-11 司さん「揃えろ」）：人の名前を出す所は全部 .nm5＝1行・全角5字までは全部見える・6字からは…（title に全部の名前）・2行にしない。
// 組（data-nmg を持つ一番近い箱・無ければその名前1つ）ごとに同じ字の大きさにする。全角5字（あああああ）を入れてみて、切れる間は組の全部を
// 0.5px ずつ縮める（下限 8px・元より大きくしない）。字の幅は小数で測る（scrollWidth は丸める＝僅かのはみ出しで…が出る）。描いた後に呼ぶ。
export const NM5_MIN = 8;
// 12-11 21:05 司さん「この画面は名前長くてもはいるやろが」：5字で切る狭い所（css の同じ並びと合わせる）＝順位の表だけ（NAMEALL3：札・窓・カード・点の行も行に入る限り全部）。他の .nm5 は行に入る限り全部出す
export const NM5_TIGHT = ".r-tc .nm5";
export function fitNm5(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const els = [...root.querySelectorAll(".nm5")].filter((e) => e.getClientRects().length);
  for (const e of els) { e.style.fontSize = ""; e.style.maxWidth = ""; }
  const groups = new Map();
  for (const e of els) { const g = e.closest("[data-nmg]") || e; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
  const rw = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
  for (const es of groups.values()) {
    const keep = es.map((e) => e.textContent);
    for (const e of es) e.textContent = "あああああ";
    const pr = (e) => { const p = e.parentElement, b = p.getBoundingClientRect(), cs = getComputedStyle(p); return b.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight); };
    const cut = () => es.some((e) => { const b = e.getBoundingClientRect(); return rw(e) > b.width + 0.05 || b.right > pr(e) + 0.05; }); // 名前の箱の中で切れる／名前の箱が親の箱からはみ出す
    let f = parseFloat(getComputedStyle(es[0]).fontSize) || 14;
    while (f > NM5_MIN && cut()) { f = Math.round((f - 0.5) * 10) / 10; for (const e of es) e.style.fontSize = f + "px"; }
    es.forEach((e, i) => { e.textContent = keep[i]; });
  }
  // 12-11 NOW35（りゅうのすけ が 280 の札で全部出た）：かなの小さい字（ゅ・ょ）は全角より細い＝6字でも 5em に入る。決めは字の数（6字から…）なので、
  // 6字からの名前は箱の幅を「頭の5字の幅」にして…を必ず出す（字の大きさを決めた後に測る）
  for (const e of els) e.style.maxWidth = "";
  capNm6(els.filter((e) => e.matches(NM5_TIGHT)));
}
// 6字からの名前の箱の最大幅を「頭の5字の幅」にする（…が必ず出る）。名前の箱（overflow:hidden・ellipsis）に、字の大きさを決めた後に呼ぶ
export function capNm6(els) {
  for (const e of els) {
    e.style.maxWidth = "";
    const n = e.firstChild, t = e.textContent || "", cs = [...t];
    if (cs.length <= 5 || !n || n.nodeType !== 3 || e.childNodes.length !== 1) continue;
    const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, cs.slice(0, 5).join("").length);
    const w5 = r.getBoundingClientRect().width, cap = 5 * parseFloat(getComputedStyle(e).fontSize) + 2;
    e.style.maxWidth = Math.min(w5, cap) + "px";
  }
}
// 12-11 NOW35（戦績 280 で［4人打/ち］が字の途中で2行）：並んだ釦（.seg）の字は 1行（css の nowrap）・入らない時は組の釦を全部同じだけ
// 0.5px ずつ縮める（下限 10px）。字の幅は小数で測る
export const SEG_MIN = 10;
export function fitSeg(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  for (const g of root.querySelectorAll(".seg")) {
    const bs = [...g.children].filter((b) => b.tagName === "BUTTON" && b.getClientRects().length);
    if (!bs.length) continue;
    for (const b of bs) b.style.fontSize = "";
    const over = () => bs.some((b) => { const r = document.createRange(); r.selectNodeContents(b); const cs = getComputedStyle(b); return r.getBoundingClientRect().width > b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.05; });
    let f = parseFloat(getComputedStyle(bs[0]).fontSize) || 16;
    while (f > SEG_MIN && over()) { f = Math.round((f - 0.5) * 10) / 10; for (const b of bs) b.style.fontSize = f + "px"; }
  }
}
// 並んだ釦の字が変わらない頁（待ち・早見）：開いた時・幅が変わった時・字の形が届いた時に fitSeg
export function autoSeg(root) {
  if (!root || typeof window === "undefined") return;
  const run = () => fitSeg(root);
  run(); window.addEventListener("resize", run);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
}
// NAMEALL4（12-12 司さん 21:05 の戦績の絵「やまだたろ…」）：戦績の一覧（順位の表・相手の表）は名前を切らない。
// 名前の欄に入らない名前が1つでもある表は、表ごと行を2段（上＝名前に行の幅を全部・下＝数）にする（css の .s-stk＝〜374 幅と同じ形）。
// 字の大きさを戻した元の大きさで測る（fitNm5 の前に呼ぶ）。字の幅は小数で測る
export function fitStk(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const rw = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
  for (const t of root.querySelectorAll("table.s-rk, table.s-vs")) {
    t.classList.remove("s-stk");
    if (!t.getClientRects().length) continue;
    const ns = [...t.querySelectorAll("td .nm5")];
    for (const e of ns) { e.style.fontSize = ""; e.style.maxWidth = ""; }
    if (ns.some((e) => rw(e) > e.getBoundingClientRect().width + 0.5)) t.classList.add("s-stk");
  }
}
// 名前の html（.nm5・title に全部の名前）。esc は呼ぶ側の物を渡す
export const nm5 = (name, esc, tag) => '<' + (tag || 'span') + ' class="nm5" title="' + esc(name) + '">' + esc(name) + '</' + (tag || 'span') + '>';
// 画面の箱（root）を見張り、描き直すたびに fitNm5 を呼ぶ（描く所ごとに呼び忘れない）。幅が変わった時・字の形が届いた時ももう一度
export function autoNm5(root) {
  if (!root || typeof MutationObserver === "undefined" || root.__nm5) return;
  const opt = { childList: true, subtree: true, characterData: true };
  const run = () => { mo.disconnect(); try { fitStk(root); fitNm5(root); fitSeg(root); } finally { mo.takeRecords(); mo.observe(root, opt); } };
  const mo = new MutationObserver(run);
  root.__nm5 = run; mo.observe(root, opt); run();
  if (typeof window !== "undefined") window.addEventListener("resize", run);
  if (typeof document !== "undefined" && document.fonts && document.fonts.ready) document.fonts.ready.then(run);
}
