/* gamen-senseki.mjs — ★C2-3 戦績の画面★（定め memory/mahjong_tataki_2026-11-20/c2_sadame.md v9.4 §3・絵 mahjong_senseki_tochu_v158 ①②）
 * =============================================================================
 * ★12-04 5s 戦績 v2（memory/mahjong_tataki_2026-11-20/5s_senseki_v2_sadame.md・司さんの絵 senseki_v2_tsukasa_e1）＝上の1行［全期間 ▼］［リーグ］［絞り込み］・組の札・全レートの表＋レートごとの表・名の下に祝儀／チップ／やきとり／飛びの数★
 * ★12-02 見せ方 v1（senseki_misekata_sadame_v1.md・司さん「ごちゃごちゃ」）＝絞りは1行＋下からの欄・本画面は順位表1枚・名前を押すと人の頁（下の「描く」）★
 * ★12-02 v7.1 §3（memory/mahjong_tataki_2026-11-20/jidou_link_sadame_v7.md）＝名前ごと★：読みは v:2・数は myNameStats・絞りの下に名前ごとの段を全部開いて並べる（半荘の多い順）。
 *   ［あなたの名前を選ぶ］・出た部屋／出た後・自分の名は無い（本人を決めない・司さん 12-02）。押す物は足さない。
 * 読み＝倉庫 mj_account('my_stats', {v:2, after, at}) を more が false になるまで頁ごとに（at＝1頁目の at・after＝前の頁の next_after）。
 * 数＝★lib/my-stats.mjs の myComplete／myNameStats だけ★（この画面は式を持たない・足すのは lib が返した v の並べと表示だけ）。
 * ★警告と説明の帯は出さない（司さん 11-27 v158「警告文いらん」）★＝skipped は出さない・
 *   残すのは読めなかった時の「戦績を全部読めていません」＋［もう一度］だけ（1頁目から読み直す）。
 */
import { needLogin, showLogin, rpc, $, esc } from './gamen-core.mjs';
import { fitNums } from './fit-num.mjs'; // 4g：合計の箱の大きい数
import { myComplete, myNameStats, histTables, mergeGroups } from '../lib/my-stats.mjs';
import { NEWER_TEXT, tableRate } from '../lib/room-state.mjs';
import { addS } from '../lib/safe-int.mjs';
import { COMBO_LABEL } from '../lib/players-label.mjs';
import { setBack, fitBar } from './appbar.mjs'; // 4j：人の名前の題が長い時

const MODE_LABEL = [['pt', 'pt だけ'], ['extras', 'チップ祝儀込'], ['ten', '点']];
const DIMS = [['place', '場所']]; // 5s：期間・リーグ・人数は本画面へ（欄に残すのは表示と場所）・レートは表を分ける
const READ_FAIL = '戦績を全部読めていません';

let pages = null;      // 読み切った頁（myComplete が ok の物だけ置く）
let readSeq = 0;
let mode = 'pt';
let players = 'all';  // 組（'all'＝全体｜4｜3｜'4y'）・5t §1：開いた時は全体（組を足した数＝lib mergeGroups）
const filt = { league: undefined, rate: undefined, period: undefined, place: undefined }; // undefined＝絞らない・null＝「無し」
const openHist = new Set(); // 名の key＋卓の鍵

/* ── 字の形 ── */
const minus = '−';
const num = (n) => (n < 0 ? minus : '') + Math.abs(n).toLocaleString('ja-JP'); // 4m：素点のマイナスも全角（部屋の表 boxNum と同じ字）
export function fmtV(v, m) {
  if (v === 0) return '0';
  const a = Math.abs(v);
  const s = m === 'ten' ? a.toLocaleString('ja-JP') : (a / 10).toFixed(1);
  return (v > 0 ? '+' : minus) + s;
}
const cls = (v) => (v > 0 ? 'plus' : v < 0 ? 'minus' : '');
const pct = (a, n) => (n ? Math.round((a / n) * 100) + '%' : '—');
const avg = (sum, n) => (n ? (sum / n).toFixed(2) : '—');
const md = (d) => (typeof d === 'string' && d.length >= 10 ? Number(d.slice(5, 7)) + '/' + d.slice(8, 10) : '');
const roomName = (r) => (r == null || r === '' ? '1人で入力' : r);
const rateText = (r) => (r === null ? 'レート無し' : '1pt＝' + r);

/* ── 読み（頁を全部） ── */
async function loadAll() {
  const seq = ++readSeq;
  pages = null;
  draw({ loading: true });
  const got = [];
  let after = null, at = null;
  for (;;) {
    const res = await rpc('mj_account', { p_what: 'my_stats', p_args: { v: 2, ...(after ? { after } : {}), ...(at ? { at } : {}) } });
    if (seq !== readSeq) return;
    if (res && res.err === 'mj_session') { showLogin(() => loadAll()); return; }
    if (!res || res.ok !== true) { draw({ fail: true }); return; }
    got.push({ after, data: res });
    if (!res.more) break;
    if (!res.next_after || JSON.stringify(res.next_after) === JSON.stringify(after)) { draw({ fail: true }); return; } // 進まない頁＝読めていない
    after = res.next_after; at = res.at;
  }
  const c = myComplete(got);
  if (!c.ok) { draw({ fail: true }); return; }
  pages = got;
  draw({});
}

/* 3s（12-01 司さん「日付と時間で管理できるやろ」）：リーグの札＝名＋作った日時（リーグの一覧 A24 と同じ M/D H:MM・端末の時刻）。絞りの値は league_id のまま。created_at が無い・読めない時は名だけ */
const mdhm = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
function leagueLabel(l) {
  const nm = l.name || '?', at = typeof l.created_at === 'string' ? mdhm(l.created_at) : '';
  return at ? nm + '（作った ' + at + '）' : nm;
}

/* ── 絞りの候補（頁の中の開催と卓から拾うだけ） ── */
function choices() {
  lgRoom.clear();
  const leagues = new Map(), rates = new Set(), months = new Set(), places = new Set();
  let noLeague = false;
  for (const pg of pages) for (const row of pg.data.rows) {
    for (const l of row.leagues || []) if (l && l.league_id) { leagues.set(l.league_id, { label: leagueLabel(l), at: typeof l.created_at === 'string' ? l.created_at : '' }); lgRoom.set(l.league_id, row.room_id); }
    const ses = new Map((row.st.sessions || []).map((s) => [s.session_id, s]));
    for (const s of row.st.sessions || []) {
      if (s.voided) continue;
      if (!s.league_id) noLeague = true;
      if (typeof s.date === 'string') months.add(s.date.slice(0, 7));
      places.add(s.place ?? null);
    }
    for (const t of row.st.tables || []) {
      const s = ses.get(t.session_id);
      if (!s || s.voided || t.voided) continue;
      rates.add(tableRate(t, s));
    }
  }
  return {
    league: [...[...leagues].sort((a, b) => (a[1].at < b[1].at ? 1 : a[1].at > b[1].at ? -1 : 0)).map(([id, x]) => [id, x.label]), ...(noLeague ? [[null, 'リーグ無し']] : [])], // 5s：新しく作った順
    rate: [...rates].sort((a, b) => (a === null ? 1 : b === null ? -1 : b - a)).map((r) => [r, rateText(r)]),
    period: [...months].sort().reverse().map((m) => [m, m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月']),
    place: [...places].sort((a, b) => (a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)).map((p) => [p, p === null || p === '' ? '場所無し' : p]),
  };
}
function filterObj(extra) {
  const f = {};
  if (filt.league !== undefined) f.league = filt.league;
  if (filt.rate !== undefined) f.rate = filt.rate;
  if (filt.place !== undefined) f.place = filt.place;
  if (filt.period !== undefined) {
    const [y, m] = filt.period.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    f.from = filt.period + '-01'; f.to = filt.period + '-' + String(last).padStart(2, '0');
  }
  return { ...f, ...(extra || {}) };
}

/* ── 描く（見せ方 v1・memory/mahjong_tataki_2026-11-20/senseki_misekata_sadame_v1.md） ──
 * 本画面＝絞りの1行（今の選びを字で）＋［絞り込み］→下から欄／仲間の順位表1枚（順位｜名前｜合計｜平均順位｜半荘・見出しで並べ替え）。
 * 名前を押す＝その人の頁（数3つ・トップ率／ラス率・分布・線1本・レート別／相手ごと／対局の履歴は閉じた見出し）。
 * 数は v7.1 と同じ lib の呼び（players＝今の組）＝見せ方だけを替える。
 */
const PL_CHOICE = [['all', '全体'], [4, COMBO_LABEL[4] + '打ち'], [3, COMBO_LABEL[3] + '打ち'], ['4y', COMBO_LABEL['4y']]];
const COLS = [['name', '名前'], ['v', '合計'], ['avg', '平均順位'], ['n', '半荘']];
const SORT_DIR = { name: 1, v: -1, avg: 1, n: -1 }; // 初めに押した時の向き（1＝小さい順）
let sort = { col: 'v', dir: -1 };
let sheet = null;      // 絞り込みの欄を開いている時の下書き { mode, filt }
let lgView = false;    // 5s：［リーグ］＝リーグの対局だけ
let lgPick = undefined; // 5s：リーグを選ぶ（undefined＝全部のリーグ）
const lgRoom = new Map(); // 5v：リーグ→部屋（［内容］の行き先・1つのリーグは1つの部屋）
let person = null;     // 人の頁の名の key（null＝本画面）
let mainScroll = 0;
const openAcc = new Set();
const nameCmp = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

function failHtml(newer) {
  return newer ? '<div class="r-red" id="sFail"><b>' + esc(NEWER_TEXT) + '</b></div>'
    : '<div class="r-red" id="sFail"><b>' + READ_FAIL + '</b><button class="btn btn-line" type="button" id="sRetry">もう一度</button></div>';
}
/* 5s：今の見方の絞り（［リーグ］の時＝リーグ全体 か 選んだリーグ） */
const baseF = () => (lgView ? (lgPick === undefined ? { inLeague: true } : { league: lgPick }) : {});
/* 組ごとの半荘の数（組の札と、開いた時の組＝半荘の多い組・同じなら 4人・4人3打ち・3人の順） */
function groupNs() {
  const all = myNameStats(pages, { filter: filterObj(baseF()), mode, players: 'all' });
  const o = { 4: 0, '4y': 0, 3: 0 };
  if (all.ok) for (const x of all.names) for (const k of Object.keys(o)) o[k] += (x.groups[k] && x.groups[k].n) || 0;
  return o;
}
/* 5s：数（祝儀・チップ＝卓ごとの枚の±の和／やきとり＝回／飛び＝自分が飛んだ半荘）＝lib の組の数のまま */
const CNT = [['shugi', '祝儀', true], ['chip', 'チップ', true], ['yaki', 'やきとり', false], ['tobi', '飛び', false]];
const cntOf = (g, k) => (k === 'tobi' ? g.tobi : g.extras[k]) || 0;
const onOf = (g, k) => !!(g.on && g.on[k]) || cntOf(g, k) !== 0; // 5t §3：ルールを選んで打った卓が在る・守り＝数≠0 も出す
const sgn = (n) => (n > 0 ? '+' : n < 0 ? minus : '') + Math.abs(n);
const cntText = (g, keys) => keys.map(([k, lb, sg]) => '<span class="s-ci">' + lb + ' ' + (sg ? sgn(cntOf(g, k)) : cntOf(g, k)) + '</span>').join('・'); // 5t：項目の中で折り返さない（「や/きとり」）・項目の間でだけ折る
const gOf = (groups) => (players === 'all' ? mergeGroups(groups) : groups[players]); // 5t §1
const rowsOf = (f) => { const r = myNameStats(pages, { filter: filterObj(f), mode, players }); return r.ok ? r.names.map((x) => ({ x, g: gOf(x.groups) })).filter((y) => y.g && y.g.n > 0) : []; };
function setBar(pname) {
  const a = document.querySelector('.appbar .back'), t = document.querySelector('.appbar h1');
  if (t) t.textContent = person === null ? '戦績' : pname || '戦績';
  if (!a) return;
  if (person !== null) { setBack(a, '戦績'); a.onclick = (e) => { e.preventDefault(); history.back(); }; }
  else { setBack(a, 'ホーム'); a.onclick = null; }
  fitBar(); // 4j
}

function draw(o) {
  const main = $('vStats');
  main.hidden = false;
  if (o.loading) { main.innerHTML = '<p class="empty" id="sLoading">読み込んでいます</p>'; return; }
  if (o.fail) { main.innerHTML = failHtml(false); $('sRetry').onclick = () => loadAll(); return; }
  const ch = choices();
  if (lgPick !== undefined && !ch.league.some(([id]) => id === lgPick)) lgPick = undefined;
  const ns = groupNs();
  const have = [4, '4y', 3].filter((k) => ns[k] > 0);
  if (lgView || (players !== 'all' && !have.includes(players))) players = 'all'; // 5t §1：選んだ組がこの絞りに無ければ全体へ・5v：リーグは人数で分けない＝全体
  const res = myNameStats(pages, { filter: filterObj(baseF()), mode, players });
  if (!res.ok) {
    main.innerHTML = failHtml(res.err === 'newer');
    const b = $('sRetry'); if (b) b.onclick = () => loadAll();
    return;
  }
  const unit = mode === 'ten' ? '点' : 'pt';
  const K = players;
  const rows = res.names.map((x) => ({ x, g: gOf(x.groups) })).filter((y) => y.g && y.g.n > 0);
  const P = person === null ? null : rows.find((y) => y.x.key === person) || null;
  const pname = person === null ? '' : P ? P.x.name : (res.names.find((x) => x.key === person) || { name: '' }).name;
  setBar(pname);
  let h = ctlHtml(ch); // 5s：人の頁でも上の1行（期間・リーグ・絞り込み）で見方を変える
  if (person === null) {
    if (have.length >= 2 && !lgView) h += '<div class="seg s-pl" id="sPl">' + PL_CHOICE.filter(([v]) => v === 'all' || have.includes(v)).map(([v, lb]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (String(v) === String(K)) + '">' + esc(lb) + '</button>').join('') + '</div>';
    h += lgView ? leagueBody(ch, unit) : section({}, ch, unit) || emptyP();
  } else if (!P) h += '<p class="empty" id="sEmpty">この絞りでは半荘がありません</p>';
  else h += personHtml(P.x, P.g, unit, ch);
  if (sheet) h += sheetHtml(ch);
  main.innerHTML = h;
  fitNums(main, '.s-big b'); // 4g
  wire(ch);
}
const emptyP = () => '<p class="empty" id="sEmpty">' + (filt.period !== undefined || filt.place !== undefined || lgView ? 'この絞りでは半荘がありません' : 'まだ戦績はありません') + '</p>';
/* 5s：上の1行＝［全期間 ▼］（月ごと）｜［リーグ］｜［絞り込み］（表示・場所）。［リーグ］の時は右上に［全部のリーグ ▼］ */
function ctlHtml(ch) {
  let h = '<div class="s-fl" id="sFl"><select class="s-sel" id="sPer" aria-label="期間"><option value="">全期間</option>' + ch.period.map(([v, l]) => '<option value="' + esc(v) + '"' + (filt.period === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
  h += '<button type="button" class="s-fl-b s-lg" id="sLg" aria-pressed="' + lgView + '">リーグ</button><span class="s-sp"></span><button type="button" class="s-fl-b" id="sFlOpen">絞り込み</button></div>';
  const note = [mode !== 'pt' ? (MODE_LABEL.find((x) => x[0] === mode) || [0, ''])[1] : '', filt.place !== undefined ? (ch.place.find((x) => x[0] === filt.place) || [0, '?'])[1] : ''].filter(Boolean).join('・');
  if (note) h += '<p class="s-note" id="sFlText">' + esc(note) + '</p>';
  if (lgView) {
    const ls = ch.league.filter(([id]) => id !== null);
    if (ls.length) h += '<div class="s-lgrow"><select class="s-sel" id="sLgPick" aria-label="リーグを選ぶ"><option value="">全部のリーグ</option>' + ls.map(([id, l]) => '<option value="' + esc(id) + '"' + (lgPick === id ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div>';
  }
  return h;
}
/* 5s：全レートの表＋打ったレートごとの表（大きい順・レート無しは最後・2つ以上の時だけ） */
function section(extra, ch, unit) {
  const top = rowsOf(extra);
  if (!top.length) return '';
  let h = cardHtml('全レート', top, unit, 'sRank');
  const rs = ch.rate.map(([r, lb]) => [r, lb, rowsOf({ ...extra, rate: r })]).filter((x) => x[2].length);
  if (rs.length >= 2) for (const [r, lb, rows] of rs) h += cardHtml(lb, rows, unit, null, r);
  return h;
}
function leagueBody(ch, unit) {
  const ls = ch.league.filter(([id]) => id !== null);
  if (!ls.length) return '<p class="empty" id="sEmpty">リーグの対局はまだありません</p>';
  if (lgPick !== undefined) { const rows = rowsOf({ league: lgPick }); return rows.length ? cardHtml((ls.find(([id]) => id === lgPick) || [0, ''])[1], rows, unit, 'sRank', undefined, lgPick) : emptyP(); } // 5t §2：リーグはレートで分けない
  const top = rowsOf({ inLeague: true });
  if (!top.length) return emptyP();
  let h = cardHtml('リーグ全体', top, unit, 'sRank');
  for (const [id, lb] of ls) { const rows = rowsOf({ league: id }); if (rows.length) h += cardHtml(lb, rows, unit, null, undefined, id); }
  return h;
}
function cardHtml(title, rows, unit, id, rate, lg) {
  const rid = lg !== undefined ? lgRoom.get(lg) : undefined; // 5v：リーグの表の題の右に［内容］＝そのリーグの対局の画面を見るだけで開く
  const go = rid ? '<a class="btn-s s-naiyou" data-naiyou="' + esc(lg) + '" href="taikyoku.html?room=' + encodeURIComponent(rid) + '&amp;league=' + encodeURIComponent(lg) + '&amp;view=1">内容</a>' : '';
  return '<div class="card s-rank"' + (rate !== undefined ? ' data-rate="' + (rate === null ? 'none' : rate) + '"' : '') + (lg !== undefined ? ' data-lg="' + esc(lg) + '"' : '') + '><p class="s-ttl' + (go ? ' s-ttl-go' : '') + '"><span>' + esc(title) + '</span>' + go + '</p>' + rankHtml(rows, unit, id) + '</div>';
}

function rankHtml(rows, unit, id) {
  const val = (y, c) => (c === 'v' ? y.g.v : c === 'avg' ? y.g.rankSum / y.g.n : c === 'n' ? y.g.n : 0);
  const list = rows.slice().sort((a, b) => (sort.col === 'name' ? nameCmp(a.x, b.x) * sort.dir : (val(a, sort.col) - val(b, sort.col)) * sort.dir) || nameCmp(a.x, b.x));
  const keys = CNT.filter(([k]) => rows.some((y) => onOf(y.g, k))); // 5t §3：表の範囲の卓にその項目のルールが在れば（または数≠0）出す・出す時は 0 の人も 0
  let h = '<table class="s-tb s-rk' + (keys.length ? ' s-rkc' : '') + '"' + (id ? ' id="' + id + '"' : '') + '><thead><tr><th>順位</th>';
  for (const [c, lb] of COLS) h += '<th><button type="button" class="s-sort" data-sort="' + c + '" aria-sort="' + (sort.col === c ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none') + '">' + (c === 'v' ? '合計' + unit : lb) + (sort.col === c ? (sort.dir < 0 ? ' ▼' : ' ▲') : '') + '</button></th>';
  h += '</tr></thead><tbody>';
  let rk = 0, prev = null;
  list.forEach((y, i) => {
    const k = sort.col === 'name' ? i : val(y, sort.col);
    if (i === 0 || k !== prev) rk = i + 1;
    prev = k;
    h += '<tr class="s-tap s-row" data-person="' + esc(y.x.key) + '"><td>' + rk + '</td><td class="s-nmc">' + esc(y.x.name) + (keys.length ? '<small class="s-cnt">' + cntText(y.g, keys) + '</small>' : '') + '</td><td class="' + cls(y.g.v) + '">' + fmtV(y.g.v, mode) + '</td><td>' + avg(y.g.rankSum, y.g.n) + '</td><td>' + y.g.n + '</td></tr>';
  });
  return h + '</tbody></table>';
}

function personHtml(x, g, unit, ch) {
  const PN = g.players;
  let h = '<div class="card s-grp" data-pl="' + g.key + '"><div class="s-big"><div><b class="' + cls(g.v) + '">' + fmtV(g.v, mode) + '</b><small>合計' + unit + '</small></div>' +
    '<div><b>' + avg(g.rankSum, g.n) + '</b><small>平均順位</small></div><div><b>' + g.n + '</b><small>半荘</small></div></div>';
  h += '<p class="s-rate2">トップ率 <b>' + pct(g.top, g.n) + '</b>　ラス率 <b>' + pct(g.last, g.n) + '</b></p>';
  const pk = CNT.filter(([k]) => onOf(g, k)); // 5t §3
  if (pk.length) h += '<p class="s-rate2 s-cnt2">' + cntText(g, pk) + '</p>'; // 5s
  h += '<p class="sec-h s-sub">順位の分布</p><div class="s-dist">';
  g.rankCounts.forEach((c, i) => { if (c > 0) h += '<span class="s-r' + (i === PN - 1 ? 'L' : i) + '" style="flex:' + c + '">' + (i + 1) + '位 ' + c + '</span>'; });
  h += '</div></div>';
  h += trendHtml(g, unit);
  const rate = rateHtml(x.key, g.key, unit, ch), vs = vsHtml(g), hist = histHtml([g], x.key);
  if (rate) h += accHtml('rate', 'レート別', rate);
  if (vs) h += accHtml('vs', '相手ごと', vs);
  if (hist) h += accHtml('hist', '対局の履歴', hist);
  return h;
}
const accHtml = (k, lb, body) => '<details class="card s-acc" data-acc="' + k + '"' + (openAcc.has(k) ? ' open' : '') + '><summary>' + lb + '</summary>' + body + '</details>';

function trendHtml(g, unit) {
  if (!g.trend.length) return '';
  const W = 336, H = 110, pad = 8;
  const sums = [0, ...g.trend.map((t) => t.sum)];
  const lo = Math.min(...sums), hi = Math.max(...sums), span = hi - lo || 1;
  const y = (v) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const pts = sums.map((v, i) => (sums.length === 1 ? 0 : Math.round((W * i) / (sums.length - 1))) + ',' + y(v).toFixed(1)).join(' ');
  return '<div class="card s-trend" data-pl="' + g.key + '"><p class="sec-h">' + unit + ' の移り変わり</p><svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + ' の移り変わり">' +
    '<line x1="0" y1="' + y(0).toFixed(1) + '" x2="' + W + '" y2="' + y(0).toFixed(1) + '" stroke="var(--c-sen)"/>' +
    '<polyline fill="none" stroke="var(--c-kon)" stroke-width="2.5" points="' + pts + '"/></svg></div>';
}
/* レート別（lib をレートごとに呼ぶ＝lib の数のまま・人の頁の1人だけ） */
function rateHtml(key, K, unit, ch) {
  if (filt.rate !== undefined || !ch.rate.length) return '';
  let rows = '';
  for (const [r, lb] of ch.rate) {
    const x = myNameStats(pages, { filter: filterObj({ ...baseF(), rate: r }), mode, players });
    const y = x.ok ? x.names.find((z) => z.key === key) : null;
    const q = y && gOf(y.groups);
    if (!q || !q.n) continue;
    rows += '<tr><td>' + esc(lb) + '</td><td>' + q.n + '</td><td class="' + cls(q.v) + '">' + fmtV(q.v, mode) + '</td><td>' + avg(q.rankSum, q.n) + '</td><td>' + pct(q.top, q.n) + '</td></tr>';
  }
  return rows ? '<table class="s-tb s-rate" data-pl="' + K + '"><tr><th>レート</th><th>半荘</th><th>合計' + unit + '</th><th>平均順位</th><th>トップ</th></tr>' + rows + '</table>' : '';
}
function vsHtml(g) {
  if (!g.vs.length) return '';
  const list = [...g.vs].sort((a, b) => b.n - a.n);
  let h = '<table class="s-tb s-vs" data-pl="' + g.key + '"><tr><th>相手</th><th>一緒の半荘</th><th>平均順位</th><th>pt</th></tr>';
  for (const x of list) h += '<tr><td>' + esc(x.name) + '</td><td>' + x.n + '</td><td>' + avg(x.rankSum, x.n) + '</td><td class="' + cls(x.myPt10) + '">' + fmtV(x.myPt10, 'pt') + '</td></tr>';
  return h + '</table>';
}
// 総当たり2 4h：卓の行の計は今まで通り（半荘の pt＋枚）・開いた中は半荘の pt だけ＋枚は「チップ・祝儀」の1行・枚だけの卓も出す（行の和＝合計）
function histHtml(gs, key) {
  const list = histTables(gs, key);
  if (!list.length) return '';
  let h = '<table class="s-tb s-hist">';
  for (const r of list) {
    const k = r.k;
    h += '<tr class="s-tap" data-hist="' + esc(k) + '"><td>' + md(r.date) + ' ' + esc(roomName(r.room)) + (r.label ? '・' + esc(r.label) : '') + '</td><td>' + (r.n ? r.n + '回' : 'チップ・祝儀だけ') + '</td><td class="' + cls(r.v) + '">' + fmtV(r.v, mode) + ' ›</td></tr>';
    if (openHist.has(k)) {
      const d = r.games.sort((a, b) => a.no - b.no).map((x) => '<div class="s-dt">' + x.no + '回目　' + (x.rank + 1) + '位 ' + num(Number(x.cell)) + '<span class="' + cls(x.v) + '"> ' + fmtV(x.v, mode) + '</span></div>').join('')
        + (r.ex !== 0 ? '<div class="s-dt" data-ex="1">チップ・祝儀<span class="' + cls(r.ex) + '"> ' + fmtV(r.ex, mode) + '</span></div>' : '');
      h += '<tr class="s-open"><td colspan="3">' + d + '</td></tr>';
    }
  }
  return h + '</table>';
}

/* 絞り込みの欄（下から）＝下書きを替え［決める］で入れる・外を押すと替えずに閉じる */
function sheetHtml(ch) {
  const d = sheet;
  const seg = (id, list, cur) => '<div class="seg" id="' + id + '">' + list.map(([v, lb]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (String(v) === String(cur)) + '">' + esc(lb) + '</button>').join('') + '</div>';
  let h = '<div class="s-sh-bg" id="sShBg"></div><div class="s-sh" id="sSheet" role="dialog" aria-label="絞り込み"><p class="sec">表示</p>' + seg('sMode', MODE_LABEL, d.mode);
  for (const [k, lb] of DIMS) {
    h += '<p class="sec">' + lb + '</p><div class="chips" data-dim="' + k + '"><button type="button" data-pick="__none" aria-pressed="' + (d.filt[k] === undefined) + '">絞らない</button>';
    ch[k].forEach(([v, l], i) => { h += '<button type="button" data-pick="' + i + '" aria-pressed="' + (d.filt[k] === v) + '">' + esc(l) + '</button>'; });
    h += '</div>';
  }
  return h + '<button class="btn btn-main s-sh-go" type="button" id="sShGo">決める</button></div>';
}

function wire(ch) {
  if ($('sFlOpen')) $('sFlOpen').onclick = () => { sheet = { mode, filt: { ...filt } }; draw({}); };
  if ($('sPer')) $('sPer').onchange = (e) => { filt.period = e.target.value === '' ? undefined : e.target.value; draw({}); };
  if ($('sLg')) $('sLg').onclick = () => { lgView = !lgView; lgPick = undefined; draw({}); };
  if ($('sLgPick')) $('sLgPick').onchange = (e) => { lgPick = e.target.value === '' ? undefined : e.target.value; draw({}); };
  for (const b of document.querySelectorAll('#sPl button')) b.onclick = () => { players = b.dataset.v === 'all' || b.dataset.v === '4y' ? b.dataset.v : Number(b.dataset.v); draw({}); };
  for (const b of document.querySelectorAll('[data-sort]')) b.onclick = () => {
    const c = b.dataset.sort;
    sort = sort.col === c ? { col: c, dir: -sort.dir } : { col: c, dir: SORT_DIR[c] };
    draw({});
  };
  for (const tr of document.querySelectorAll('[data-person]')) tr.onclick = () => {
    mainScroll = window.scrollY; person = tr.dataset.person; openAcc.clear(); openHist.clear();
    history.pushState({ sk: person }, ''); draw({}); window.scrollTo(0, 0);
  };
  for (const d of document.querySelectorAll('[data-acc]')) d.addEventListener('toggle', () => { if (d.open) openAcc.add(d.dataset.acc); else openAcc.delete(d.dataset.acc); });
  for (const tr of document.querySelectorAll('[data-hist]')) tr.onclick = () => { const k = tr.dataset.hist; openHist.has(k) ? openHist.delete(k) : openHist.add(k); draw({}); };
  if (!sheet) return;
  $('sShBg').onclick = () => { sheet = null; draw({}); };
  for (const b of document.querySelectorAll('#sMode button')) b.onclick = () => { sheet.mode = b.dataset.v; draw({}); };
  for (const box of document.querySelectorAll('#sSheet [data-dim]')) for (const b of box.querySelectorAll('button')) b.onclick = () => {
    const k = box.dataset.dim;
    sheet.filt[k] = b.dataset.pick === '__none' ? undefined : ch[k][Number(b.dataset.pick)][0];
    draw({});
  };
  $('sShGo').onclick = () => { mode = sheet.mode; for (const [k] of DIMS) filt[k] = sheet.filt[k]; sheet = null; draw({}); };
}
if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  if (person === null) return;
  person = null; sheet = null; draw({}); window.scrollTo(0, mainScroll);
});

function start() { $('vLogin').hidden = true; loadAll(); }
if (typeof document !== 'undefined' && document.getElementById('vStats')) {
  $('btnLoginOpen').onclick = () => showLogin(start);
  needLogin(start).catch((e) => { $('vStats').hidden = false; $('vStats').innerHTML = '<p class="err">読み込めませんでした。電波を確かめて、頁を読み直してください。</p>'; console.warn('[mj load]', e); });
}
