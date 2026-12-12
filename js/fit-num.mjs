// 4g（総当たり2 P7）：大きい数が枠を越える時だけ字を縮める。数は上限なし（project_mahjong_jougen_iranai）＝切らない・丸めない・隣と重ねない。
// 縮めても入らない時（MIN の字でも越える）だけ折る。描いた後に呼ぶ（el.innerHTML の後）。
// opts.min＝縮める下限（既定 FIT_MIN）。opts.space＝MIN でも越える時、まず空白の所だけで折って（数の途中で折らない）もう一度縮める。
// それでも入らない時だけ字の間で折る（MIKIRE 止め S2：「1位 −99,900」が 280 幅で数の途中で折れていた）。
// opts.grow＝表の升の数：MIN でも入らない時は折らずに、足りない幅だけ表（table）を広げる（表の外の箱が横に流れる）。
export const FIT_MIN = 11;
// NAMEALL6（12-12 司さん：280 の点の表「1位 45,000」が隣の列とくっつく・重なる）：真ん中寄せの字が箱を越えると左右へ半分ずつ出る＝
// scrollWidth は右へ出た分しか数えない（左へ出た分が見えない）。字の実の幅（Range）＋箱の padding で比べる
function need(e) {
  const cs = getComputedStyle(e), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const rg = document.createRange(); rg.selectNodeContents(e);
  let L = Infinity, R = -Infinity;
  for (const q of rg.getClientRects()) if (q.width > 0.5) { L = Math.min(L, q.left); R = Math.max(R, q.right); }
  return Math.max(e.scrollWidth, R > L ? Math.ceil(R - L + pad) : 0);
}
// NAMEALL7（12-12 コンサル：280 の点の表「+1244.5」と「−1049.9」がくっつく・司さん「ひっついとる」）：gap＝隣の升の字との間を空ける px。
// 字の実の幅＋gap が箱の幅に入るまで縮める（真ん中寄せ＝左右に gap/2 ずつ空く＝隣の字との間は gap 以上）
function gapOf(e, gap) {
  // 升（td・th）の左右の padding も隣の字との間になる＝その分は箱の中で空けなくてよい（12-12 fba0994 の絵 280：padding を数えず表が広がり右の列が切れた）
  const p = e.parentElement; if (p && /^T[DH]$/.test(p.tagName)) { const pc = getComputedStyle(p); gap = Math.max(0, gap - 2 * Math.min(parseFloat(pc.paddingLeft) || 0, parseFloat(pc.paddingRight) || 0)); }
  return gap + 0.5; // 12-12 n7b：WebKit 440 で間が 5.9px（6 を切る）＝描く時の端数の分の余り
}
function textW(e) {
  const rg = document.createRange(); rg.selectNodeContents(e);
  let L = Infinity, R = -Infinity;
  for (const q of rg.getClientRects()) if (q.width > 0.5) { L = Math.min(L, q.left); R = Math.max(R, q.right); }
  return R > L ? R - L : 0;
}
function needG(e, gap) {
  if (!gap) return need(e);
  const w = textW(e); return w ? w + gapOf(e, gap) : need(e); // 小数のまま（切り上げると 1px 足りないと数え、3人の表が箱より 6px 広がった＝12-12 n7b room/3p-big 280）
}
function cwF(e) { if (!e.clientWidth) return 0; const s = getComputedStyle(e); return e.getBoundingClientRect().width - (parseFloat(s.borderLeftWidth) || 0) - (parseFloat(s.borderRightWidth) || 0); }
function colsOf(t) { const r0 = (t.tHead && t.tHead.rows[0]) || t.rows[0]; return r0 ? r0.cells.length : 0; }
function shrinkTo(e, min, avF) { // 字の実の幅が avF() に入るまで縮める（折れた字は一番長い行で測る）
  for (let i = 0; i < 6; i++) {
    const w = avF(), sw = textW(e);
    if (!w || sw <= w + 0.01) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    const nf = Math.max(min, Math.floor(fs * w / sw * 10) / 10);
    if (nf >= fs) return;
    e.style.fontSize = nf + "px";
  }
}
function shrink(e, min, gap) {
  for (let i = 0; i < 3; i++) { // 中の小さい字（pt・!）は縮まない＝割り算は1回で合わないことがある
    const w = gap ? cwF(e) : e.clientWidth, sw = needG(e, gap); // gap の時は升の幅も小数で比べる
    if (!w || sw <= w) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    const nf = Math.max(min, Math.floor(fs * w / sw * 10) / 10);
    if (nf >= fs) return;
    e.style.fontSize = nf + "px";
  }
}
// NAMEALL6（12-12 司さん「桁が増えても大丈夫か」）：点を打つ欄（input）は、入った字（無ければ勧めの字）が欄の内側に入らない時だけ字を縮める（下限 min）。
// input の字の幅は scrollWidth に出ない作りがある＝欄と同じ字の形の span で測る。打つたび・区切りを付けた後に呼ぶ
let fitCv = null, fitRo = null; const fitSeen = new WeakMap(); // NAMEALL6：欄の幅が後から変わる（鍵盤が出る・幅が変わる）時も測り直す
export function fitInp(els, min = 8) { // BIG8（12-12）：−12,345,678,900 が 280 の欄（102px）に入るよう下限 11→8
  if (typeof document === "undefined") return;
  if (!fitRo && typeof ResizeObserver !== "undefined") fitRo = new ResizeObserver((es) => { for (const x of es) { const e = x.target, m = fitSeen.get(e); if (!e.isConnected) { fitRo.unobserve(e); continue; } if (m && m.w !== e.clientWidth) fitInp([e], m.min); } });
  if (!fitCv || !fitCv.isConnected) { fitCv = document.createElement("span"); document.documentElement.appendChild(fitCv); } // body の外＝autoNm5 の見張りを起こさない
  for (const e of els) {
    if (!e) continue;
    if (fitRo && !fitSeen.has(e)) fitRo.observe(e);
    fitSeen.set(e, { w: e.clientWidth, min });
    e.style.fontSize = "";
    const cs = getComputedStyle(e), avail = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
    if (!(avail > 0)) continue;
    // canvas は font-variant-numeric（tabular-nums）と letter-spacing を見ない＝欄と同じ字の形の span で測る（canvas は 1,234,500 を 8px 短く測っていた）
    fitCv.style.cssText = "position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0";
    for (const k of ["fontStyle", "fontWeight", "fontSize", "fontFamily", "fontVariantNumeric", "fontFeatureSettings", "letterSpacing"]) fitCv.style[k] = cs[k];
    fitCv.textContent = e.value || e.placeholder || "";
    const w = fitCv.getBoundingClientRect().width;
    if (w > avail) e.style.fontSize = Math.max(min, Math.floor(parseFloat(cs.fontSize) * avail / w * 10) / 10) + "px";
  }
}
// NAMEALL6（12-12 テスト版の絵：440 で開いて 280 へ幅を変えると表の点・窓の点・戦績の合計が縮め直されず、はみ出し・切れていた＝スマホを回した時も同じ）：
// 呼んだ箱と並びを覚え、幅が変わった時・字の形が届いた時に同じ順で縮め直す（広げた表の幅は先に戻す）
const fitReg = new Map(); let fitRaf = 0;
function refitAll() {
  fitRaf = 0;
  for (const [root, m] of [...fitReg]) {
    if (!root.isConnected) { fitReg.delete(root); continue; }
    for (const [sel, o] of m) if (o && o.grow) for (const e of root.querySelectorAll(sel)) { const t = e.closest("table"); if (t) t.style.minWidth = ""; }
    for (const [sel, o] of m) fitNums(root, sel, o, true);
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => { if (!fitRaf) fitRaf = requestAnimationFrame(refitAll); });
  if (typeof document !== "undefined" && document.fonts && document.fonts.ready) document.fonts.ready.then(() => refitAll());
}
// BIG8 直し：同じ表の隣り合う升の字（行ごとの字の箱）の間を実際に測り、gap に足りない間は表の字を 0.2px ずつ縮める（下限 floor・小さくするだけ）
function lineRects(e) { const rg = document.createRange(); rg.selectNodeContents(e); return [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5); }
function minGap(es) {
  let g = Infinity; const R = es.map((e) => ({ e, td: e.closest("td, th"), rs: lineRects(e) }));
  for (let i = 0; i < R.length; i++) for (let j = 0; j < R.length; j++) {
    const a = R[i], c = R[j]; if (i === j || !a.td || !c.td || a.td.parentElement !== c.td.parentElement || a.td === c.td) continue;
    for (const p of a.rs) for (const q of c.rs) { const vo = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (vo < 0.3 * Math.min(p.height, q.height)) continue; if (a.td.cellIndex < c.td.cellIndex) g = Math.min(g, q.left - p.right); }
  }
  return g;
}
function fixGaps(els, gap, floor) {
  const byT = new Map(); for (const e of els) { const t = e.closest("table"); if (!t) continue; if (!byT.has(t)) byT.set(t, []); byT.get(t).push(e); }
  for (const [, es] of byT) for (let k = 0; k < 12 && minGap(es) < gap + 0.2; k++) {
    let moved = false;
    for (const e of es) { const fs = parseFloat(getComputedStyle(e).fontSize); const nf = Math.max(floor, Math.round((fs - 0.2) * 10) / 10); if (nf < fs) { e.style.fontSize = nf + "px"; moved = true; } }
    if (!moved) break;
  }
}
export function fitNums(root, sel, opts, again) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  if (!again && typeof sel === "string" && root.isConnected !== false) { if (!fitReg.has(root)) fitReg.set(root, new Map()); fitReg.get(root).set(sel, opts); }
  const min = opts && opts.min > 0 ? opts.min : FIT_MIN;
  const space = !!(opts && opts.space), grow = !!(opts && opts.grow);
  // NAMEALL7：gap＝隣の字との間（px）・same＝同じ表の中の字は全部同じ大きさ（一番縮めた升に揃える＝長い数だけ小さい・短い数だけ大きいを作らない）
  const gap = opts && opts.gap > 0 ? opts.gap : 0, same = !!(opts && opts.same);
  const fitCols = opts && opts.fitCols > 0 ? opts.fitCols : 0, hardMin = opts && opts.hardMin > 0 ? opts.hardMin : min; // BIG7
  const els = [...root.querySelectorAll(sel)];
  for (const e of els) { e.style.fontSize = ""; e.style.whiteSpace = ""; e.style.overflowWrap = ""; e.style.wordBreak = ""; e.style.maxWidth = ""; e.style.marginLeft = ""; e.style.marginRight = ""; } // 先に全部戻してから測る（1つずつ戻して測ると升ごとに描き直しが走る）
  if (same) { // 先に升ごとに縮め、表ごとに一番小さい大きさへ揃える（揃えた後に入らない升だけ下の道へ）
    const byT = new Map();
    for (const e of els) { shrink(e, min, gap); const t = e.closest("table") || root; if (!byT.has(t)) byT.set(t, []); byT.get(t).push(e); }
    for (const [, es] of byT) { const m = Math.min(...es.map((e) => parseFloat(getComputedStyle(e).fontSize))); for (const e of es) e.style.fontSize = m + "px"; }
  }
  const lack = new Map(); // table → 1列に足りない px の一番大きい物
  for (const e of els) {
    shrink(e, min, gap);
    if (needG(e, gap) <= (gap ? cwF(e) : e.clientWidth)) continue;
    if (space) {
      e.style.whiteSpace = "normal"; e.style.overflowWrap = "normal"; e.style.wordBreak = "normal";
      shrink(e, min, gap);
      if (needG(e, gap) <= (gap ? cwF(e) : e.clientWidth)) continue;
      if (gap) { // NAMEALL7 直し2（12-12 n7dbg 280「3位 −7,800」：字だけなら1行に入る＝空白で折れず、間の分だけ表を広げた）：字の箱を 升−間 に絞って空白の所で折らせる
        const av = cwF(e) - gapOf(e, gap); e.style.maxWidth = av + "px"; e.style.marginLeft = e.style.marginRight = "auto";
        if (textW(e) <= av + 0.01) continue;
        e.style.maxWidth = ""; e.style.marginLeft = e.style.marginRight = "";
      }
    }
    // BIG7（12-12 司さん「1,000,000PT代は大丈夫か」「1,000万もみとかないかんやろが」）：fitCols 列までの表（4人まで＝頭の列＋4）は横に流さない＝
    // 下限（min）でも入らない時は hardMin まで縮める（空白で折れる物は先に 升−間 の幅で空白の所で折ってから縮める・数の途中では折らない）
    const ft = fitCols && e.closest("table");
    if (ft && colsOf(ft) <= fitCols) {
      if (space && gap) {
        e.style.whiteSpace = "normal"; e.style.overflowWrap = "normal"; e.style.wordBreak = "normal";
        const av = cwF(e) - gapOf(e, gap); e.style.maxWidth = av + "px"; e.style.marginLeft = e.style.marginRight = "auto";
        shrinkTo(e, hardMin, () => av);
        if (textW(e) <= av + 0.01) continue;
        e.style.maxWidth = ""; e.style.marginLeft = e.style.marginRight = "";
      }
      shrink(e, hardMin, gap);
      if (needG(e, gap) <= (gap ? cwF(e) : e.clientWidth)) continue;
    }
    const t = grow && e.closest("table");
    if (t) { // 空白で折れる物は折ったまま・空白の無い数は1行のまま（nowrap）で、表を広げる
      if (!space) e.style.whiteSpace = "nowrap";
      lack.set(t, Math.max(lack.get(t) || 0, needG(e, gap) - (gap ? cwF(e) : e.clientWidth)));
      continue;
    }
    e.style.whiteSpace = "normal"; e.style.overflowWrap = "anywhere";
  }
  if (same && fitCols) { // 縮めた後も同じ表の数は同じ大きさ（一番小さい升に揃える・小さくするだけ＝入っていた物は入ったまま）
    const byT = new Map(); for (const e of els) { const t = e.closest("table") || root; if (!byT.has(t)) byT.set(t, []); byT.get(t).push(e); }
    for (const [, es] of byT) { const m = Math.min(...es.map((e) => parseFloat(getComputedStyle(e).fontSize))); for (const e of es) if (parseFloat(getComputedStyle(e).fontSize) > m) e.style.fontSize = m + "px"; }
  }
  if (gap && same) fixGaps(els, gap, Math.min(hardMin, min) - 1); // BIG8 直し（12-12 53c8b55 の CI 赤：Linux の字で 320 の表の下の字が隣と 5.4px＝2段に折れた字と1段の字が縦の真ん中寄せで同じ高さに来る所）：最後に実際の間を測って足りない表だけ縮める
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
    for (const e of nms) { e.style.fontSize = ""; e.style.maxWidth = ""; e.classList.remove("nm-cut"); } // BIG8-YOMU：前に付けた…の幅（capNm6）も外してから測る＝外さないと測り直すたびに名前が縮み続けた（4.4px・12-12）
    const cs = getComputedStyle(nms[0]);
    const base = parseFloat(cs.fontSize);
    const avail = Math.min(...nms.map((e) => e.clientWidth).filter((w) => w > 0));
    if (!(avail > 0) || !isFinite(avail)) continue;
    cv5 = cv5 || document.createElement("canvas").getContext("2d");
    cv5.font = [cs.fontStyle, cs.fontWeight, base + "px", cs.fontFamily].join(" ");
    // BIG8-YOMU 直し（12-12 コンサル「やま…」「りゅう…」）：6字からは「先頭5字＋…」が入る大きさ（…の幅も足す）・升の端と 3px あける（下の -5）
    const w5 = Math.max(cv5.measureText("あああああ").width, cv5.measureText("ＭＭＭＭＭ").width) + cv5.measureText("…").width;
    if (!(w5 > 0)) continue;
    const fs = Math.min(base, Math.floor(base * (avail - 5) / w5 * 10) / 10); // 両端 2.5px（WebKit は字の幅が canvas より僅かに広い＝-3 では 3px を割った）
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
    const tight = es.some((e) => e.matches(NM5_TIGHT)); // BIG8-YOMU 直し：5字で切る所は「先頭5字＋…」が入る大きさ（測る間は css の 5em の上限を外す）
    try { // 12-12 本番前 taiketsu 任意：測る間だけ仮の字（あああああ）に替える＝途中で投げても名前は必ず元に戻す（finally）
      for (const e of es) { e.textContent = tight ? "あああああ…" : "あああああ"; if (tight) e.style.maxWidth = "none"; }
      const pr = (e) => { const p = e.parentElement, b = p.getBoundingClientRect(), cs = getComputedStyle(p); return b.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight); };
      const cut = () => es.some((e) => { const b = e.getBoundingClientRect(); return rw(e) > b.width + 0.05 || b.right > pr(e) + 0.05; }); // 名前の箱の中で切れる／名前の箱が親の箱からはみ出す
      let f = parseFloat(getComputedStyle(es[0]).fontSize) || 14;
      while (f > NM5_MIN && cut()) { f = Math.round((f - 0.5) * 10) / 10; for (const e of es) e.style.fontSize = f + "px"; }
    } finally { es.forEach((e, i) => { e.textContent = keep[i]; }); }
  }
  // 12-11 NOW35（りゅうのすけ が 280 の札で全部出た）：かなの小さい字（ゅ・ょ）は全角より細い＝6字でも 5em に入る。決めは字の数（6字から…）なので、
  // 6字からの名前は箱の幅を「頭の5字の幅」にして…を必ず出す（字の大きさを決めた後に測る）
  for (const e of els) { e.style.maxWidth = ""; e.classList.remove("nm-cut"); }
  capNm6(els.filter((e) => e.matches(NM5_TIGHT)));
}
// 6字からの名前の箱の最大幅を「頭の5字の幅」にする（…が必ず出る）。名前の箱（overflow:hidden・ellipsis）に、字の大きさを決めた後に呼ぶ
export function capNm6(els) {
  for (const e of els) {
    e.style.maxWidth = ""; e.classList.remove("nm-cut");
    const n = e.firstChild, t = e.textContent || "", cs = [...t];
    if (cs.length <= 5 || !n || n.nodeType !== 3 || e.childNodes.length !== 1) continue;
    const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, cs.slice(0, 5).join("").length);
    // BIG8-YOMU 直し（12-12 コンサル「りゅう…」）：箱＝先頭5字＋「…」の幅（前は5字の幅だけ＝…の置き場が無く字が落ちて2〜3字になった）。
    // 6字目が…より細い・同じ幅でも…が出るように、後ろに見えない全角の空き（.nm-cut::after）を足して必ずはみ出させる
    const s = getComputedStyle(e); cv5 = cv5 || document.createElement("canvas").getContext("2d"); cv5.font = [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(" ");
    e.style.maxWidth = (r.getBoundingClientRect().width + cv5.measureText("…").width + 0.5) + "px"; e.classList.add("nm-cut");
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
// NAMEALL6（12-12 司さん「桁が増えても大丈夫か」）：戦績の表（table.s-tb）の数の升（−1,234,500・1240 等）が升を越える時だけ字を縮める（9px まで・名前の升は fitNm5）
export function fitTbNum(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const els = [...root.querySelectorAll("table.s-tb td")].filter((e) => !e.querySelector(".nm5") && !e.querySelector(".s-hl") && /^[+\-−±]?[0-9]/.test(e.textContent.trim())); // LGHIST2：履歴の日付＋名の升（12/12 で始まる）は数でない＝縮めない・折る（css .s-hist）
  for (const e of els) { e.style.fontSize = ""; e.style.whiteSpace = "nowrap"; } // 数は折らない（折る道＝overflow-wrap:anywhere は表の幅を1字まで縮め「1085」が2段に割れた・WebKit 280）
  for (const e of els) shrink(e, 10); // BIG8-YOMU：数は 10px より小さくしない
  // 数を折らないので、表が箱（親の内側）より広い時は、その表の数の字をそろって縮めて収める（9px まで・WebKit 280 のレート別の表が 18px はみ出した）
  for (const t of new Set(els.map((e) => e.closest("table")))) {
    const p = t.parentElement; if (!p || !t.getClientRects().length) continue;
    const ps = getComputedStyle(p), room = () => p.getBoundingClientRect().right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth);
    const mine = els.filter((e) => e.closest("table") === t);
    let f = Math.max(...mine.map((e) => parseFloat(getComputedStyle(e).fontSize)));
    while (t.getBoundingClientRect().right > room() + 0.5 && f > 10) { f = Math.max(10, f - 0.5); for (const e of mine) if (parseFloat(e.style.fontSize || "99") > f) e.style.fontSize = f + "px"; }
  }
}
// 名前の html（.nm5・title に全部の名前）。esc は呼ぶ側の物を渡す
export const nm5 = (name, esc, tag) => '<' + (tag || 'span') + ' class="nm5" title="' + esc(name) + '">' + esc(name) + '</' + (tag || 'span') + '>';
// 画面の箱（root）を見張り、描き直すたびに fitNm5 を呼ぶ（描く所ごとに呼び忘れない）。幅が変わった時・字の形が届いた時ももう一度
export function autoNm5(root) {
  if (!root || typeof MutationObserver === "undefined" || root.__nm5) return;
  const opt = { childList: true, subtree: true, characterData: true };
  const run = () => { mo.disconnect(); try { fitStk(root); fitNm5(root); fitSeg(root); fitTbNum(root); } finally { mo.takeRecords(); mo.observe(root, opt); } };
  const mo = new MutationObserver(run);
  root.__nm5 = run; mo.observe(root, opt); run();
  if (typeof window !== "undefined") window.addEventListener("resize", run);
  if (typeof document !== "undefined" && document.fonts && document.fonts.ready) document.fonts.ready.then(run);
}
