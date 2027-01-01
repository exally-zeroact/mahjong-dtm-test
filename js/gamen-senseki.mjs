/* gamen-senseki.mjs — ★C2-3 戦績の画面★（定め memory/mahjong_tataki_2026-11-20/c2_sadame.md v9.4 §3・絵 mahjong_senseki_tochu_v158 ①②）
 * =============================================================================
 * ★12-04 5s 戦績 v2（memory/mahjong_tataki_2026-11-20/5s_senseki_v2_sadame.md・司さんの絵 senseki_v2_tsukasa_e1）＝上の1行［全期間 ▼］…［リーグ］（右端・12-04 夜 司さん「絞り込みいらん」＝欄・表示の切り替え・場所の絞りは消した・合計は pt だけ・チップ等は名の下の数）・組の札・全レートの表＋レートごとの表・名の下に祝儀／チップ／やきとり／飛びの数★
 * ★12-02 見せ方 v1（senseki_misekata_sadame_v1.md・司さん「ごちゃごちゃ」）＝絞りは上の1行・本画面は順位表1枚・名前を押すと人の頁（下の「描く」）★
 * ★12-02 v7.1 §3（memory/mahjong_tataki_2026-11-20/jidou_link_sadame_v7.md）＝名前ごと★：読みは v:2・数は myNameStats・絞りの下に名前ごとの段を全部開いて並べる（半荘の多い順）。
 *   ［あなたの名前を選ぶ］・出た部屋／出た後・自分の名は無い（本人を決めない・司さん 12-02）。押す物は足さない。
 * 読み＝倉庫 mj_account('my_stats', {v:2, after, at}) を more が false になるまで頁ごとに（at＝1頁目の at・after＝前の頁の next_after）。
 * 数＝★lib/my-stats.mjs の myComplete／myNameStats だけ★（この画面は式を持たない・足すのは lib が返した v の並べと表示だけ）。
 * ★警告と説明の帯は出さない（司さん 11-27 v158「警告文いらん」）★＝skipped は出さない・
 *   残すのは読めなかった時の「戦績を全部読めていません」＋［もう一度］だけ（1頁目から読み直す）。
 * ★12-04 MEIBO-merge（memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2 §4）＝戦績の名前まとめ★：読みは mj_my_names（rev と組）も一緒・数は lib の myNameStats に groups を渡すだけ。
 *   v2.3（12-04 深夜 司さん）＝一覧の「全レート」の題の右に［名前を統一］→表の上の窓で2つ以上選んで［まとめる］（一覧のまま）。人の頁は［名前を変える］・まとめた組だけ［元の名前に分ける］。
 *   「n つの名前」は出さない（司さん「わざわざ2つの名前とか出さなくていい」）。書きは mj_name_group(rev, op)。
 *   失敗：mj_session＝ログインの窓／stale＝読み直して押した結果と同じなら何も出さない・違えば「別の端末で変わりました」／group_gone＝「別の端末で変わりました」＋読み直し／
 *   key_unknown＝全部読み直す／回数の止め・読めない＝「戦績を全部読めていません」＋［もう一度］（組が読めなければ一覧も出さない）。
 */
import { needLogin, showLogin, rpc, $, esc, otherHere, ownerPage, OWNER_TXT } from './gamen-core.mjs';
import { fitNums, nm5, autoNm5 } from './fit-num.mjs';
const N5 = (n) => nm5(n, esc); // NAMEALL（12-11 司さん「揃えろ」）：人の名前は .nm5（1行・5字まで全部・6字から…）
if (typeof document !== 'undefined') { if (document.body) autoNm5(document.body); else document.addEventListener('DOMContentLoaded', () => autoNm5(document.body)); } // 4g：合計の箱の大きい数
import { myComplete, myNameStats, myRireki, histTables, mergeGroups, mergeBlocks, GROUP_KEY, ME_KEY } from '../lib/my-stats.mjs';
import { shownName, namesRes, sameAsPressed, canAct } from '../lib/name-group.mjs';
import { NEWER_TEXT, tableRate } from '../lib/room-state.mjs';
import { addS } from '../lib/safe-int.mjs';
import { COMBO_LABEL } from '../lib/players-label.mjs';
import { setBack, fitBar, backTap, RK_M } from './appbar.mjs'; // 4j：人の名前の題が長い時

const READ_FAIL = '戦績を全部読めていません';
const CHANGED = '別の端末で変わりました';
const BLOCK = '同じ卓に2人とも座っているのでまとめられません';

let me = null;         // UNSENT-OWNER-B2：この頁の人（替えるのは start だけ）
let pages = null;      // 読み切った頁（myComplete が ok の物だけ置く）
let names = null;      // MEIBO-merge：{ rev, groups }（mj_my_names・namesRes が ok の物だけ）
let pnl = null;        // 人の頁の開いた窓：{ k: 'mg', picked: Set, nm, own, blocks, err } ｜ { k: 'rn', nm, err } ｜ { k: 'sp' }・null＝閉じている
let msg = '';          // 「別の端末で変わりました」（次に押すまで）
let sending = false;
const stats = (o) => myNameStats(pages, { ...o, groups: names ? names.groups : [] }); // 数は lib だけ（組を渡すだけ）
let readSeq = 0;
let players = 'all';  // 組（'all'＝全体｜4｜3｜'4y'）・5t §1：開いた時は全体（組を足した数＝lib mergeGroups）
const filt = { league: undefined, rate: undefined, period: undefined }; // undefined＝絞らない・null＝「無し」
/* RATEMONEY（12-11 司さん「ポイント×レートにせないかん」・定め C:/Users/zeroa/mahjong-ratemoney-sadame.md v1.2）：
 * 本画面の表は1つ＝題［全レート ▾］で選ぶ（undefined＝全レート｜数＝そのレート｜null＝レート無し）。filterObj には入れない＝［リーグ］には効かない（12-04 リーグはレートで分けない） */
let ratePick = undefined;
// HOMEHIST-B：?rireki=1＝ホームの［対局履歴］（自分の対局を月ごとに）。rkM＝選んだ月（'YYYY-MM'｜'all'・null＝一番新しい月）
const RK = typeof location !== 'undefined' && new URLSearchParams(location.search).get('rireki') === '1';
let rkM = RK ? new URLSearchParams(location.search).get('m') : null;
let SK0 = RK ? null : typeof location !== 'undefined' ? new URLSearchParams(location.search).get('sk') : null; // HISTVIEW §5：卓の見るだけの ‹ から＝その人の頁を出す（最初の読みで1回だけ）

/* ── 字の形 ── */
const minus = '−';
const num = (n) => (n < 0 ? minus : '') + Math.abs(n).toLocaleString('ja-JP'); // 4m：素点のマイナスも全角（部屋の表 boxNum と同じ字）
export function fmtV(v) { // 12-04 夜：合計は pt だけ（点の字は消した）
  if (v === 0) return '0';
  const a = Math.abs(v);
  const [si, sd] = (a / 10).toFixed(1).split('.'); const s = si.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + sd; // BIG8-YOMU：pt も 3桁ごとに「,」
  return (v > 0 ? '+' : minus) + s;
}
const cls = (v) => (v > 0 ? 'plus' : v < 0 ? 'minus' : '');
const pct = (a, n) => (n ? Math.round((a / n) * 100) + '%' : '—');
const avg = (sum, n) => (n ? (sum / n).toFixed(2) : '—');
const md = (d) => (typeof d === 'string' && d.length >= 10 ? Number(d.slice(5, 7)) + '/' + d.slice(8, 10) : '');
const roomName = (r) => (r == null || r === '' ? '1人で入力' : r);
const rateText = (r) => (r === null ? 'レート無し' : '1pt＝' + r);
/* RATEMONEY：お金（mode 'rate'＝pt×レート）は精算の窓の大きい数と同じ字（符号・全角の −・3桁区切り・字なし）。pt は fmtV。null は渡さない（先に箱へ） */
export const fmtMoney = (v) => (v > 0 ? '+' : v < 0 ? minus : '') + Math.abs(v).toLocaleString('ja-JP');
const fmtU = (v, mode) => (mode === 'rate' ? fmtMoney(v) : fmtV(v));
const unitOf = (mode) => (mode === 'rate' ? '' : 'pt');
const BIG_TEXT = '数が大きすぎて計算できません'; // 精算 A18 と同じ字
const bigBox = () => '<div class="r-red" id="sBig"><b>' + BIG_TEXT + '</b></div>';

/* ── 読み（頁を全部） ── */
async function loadAll() {
  const seq = ++readSeq;
  pages = null; names = null;
  draw({ loading: true });
  const nr = await rpc('mj_my_names', {}, me.id);
  if (seq !== readSeq) return;
  if (nr && nr.err === 'mj_session') { relogin(() => loadAll()); return; }
  const nm = namesRes(nr);
  if (!nm) { draw({ fail: true }); return; } // 組が読めなければ一覧も出さない（まとめを空のまま並べない）
  const got = [];
  let after = null, at = null;
  for (;;) {
    const res = await rpc('mj_account', { p_what: 'my_stats', p_args: { v: 2, ...(after ? { after } : {}), ...(at ? { at } : {}) } }, me.id);
    if (seq !== readSeq) return;
    if (res && res.err === 'mj_session') { relogin(() => loadAll()); return; }
    if (!res || res.ok !== true) { draw({ fail: true }); return; }
    got.push({ after, data: res });
    if (!res.more) break;
    if (!res.next_after || JSON.stringify(res.next_after) === JSON.stringify(after)) { draw({ fail: true }); return; } // 進まない頁＝読めていない
    after = res.next_after; at = res.at;
  }
  const c = myComplete(got);
  if (!c.ok) { draw({ fail: true }); return; }
  pages = got; names = nm;
  if (SK0 !== null) { // HISTVIEW §5：URL を /senseki.html に戻し、その人が一覧に居れば pushState して人の頁（‹＝今の popstate で一覧）・居なければ一覧
    const k = SK0; SK0 = null;
    history.replaceState(null, '', '/senseki.html');
    const r = view(mainF()); // RATEMONEY：draw と同じ絞り（ratePick）・同じ mode
    if (r.ok && r.rows.some((y) => y.x.key === k)) { person = k; history.pushState({ sk: k }, ''); }
  }
  draw({});
}
/* 組だけ読み直す（書いた後・stale・group_gone）＝読めなければ一覧も出さない（null） */
async function reNames() {
  const seq = readSeq;
  const nr = await rpc('mj_my_names', {}, me.id);
  if (seq !== readSeq) return null;
  if (nr && nr.err === 'mj_session') { relogin(() => loadAll()); return null; }
  const nm = namesRes(nr);
  if (!nm) { pages = null; names = null; draw({ fail: true }); return null; }
  names = nm;
  return nm;
}

/* 3s（12-01 司さん「日付と時間で管理できるやろ」）：リーグの札＝名＋作った日時（リーグの一覧 A24 と同じ M/D H:MM・端末の時刻）。絞りの値は league_id のまま。created_at が無い・読めない時は名だけ */
const mdhm = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
function leagueLabel(l) {
  const nm = l.name || '?', at = typeof l.created_at === 'string' ? mdhm(l.created_at) : '';
  return at ? nm + '（作った ' + at + '）' : nm;
}

/* L2（12-04 司さん「同じ名前ならバラで見れたりまとめて見れたり」）：まとめの行＝[MG + 名, '名（まとめ）', 新しい順の league_id の並び]。ばらは [id, '名（作った M/D H:MM）'] のまま */
const MG = 'mg:'; // league_id は uuid＝この頭とぶつからない
const isMg = (v) => typeof v === 'string' && v.startsWith(MG);
function lgList(sorted) {
  const byName = new Map();
  for (const [id, x] of sorted) { if (!byName.has(x.name)) byName.set(x.name, []); byName.get(x.name).push(id); }
  const out = [], done = new Set();
  for (const [id, x] of sorted) {
    const ids = byName.get(x.name);
    if (ids.length >= 2 && !done.has(x.name)) { done.add(x.name); out.push([MG + x.name, x.name + '（まとめ）', ids]); }
    out.push([id, x.label]);
  }
  return out;
}
/* ── 絞りの候補（頁の中の開催と卓から拾うだけ） ── */
function choices() {
  lgRoom.clear(); lgBy.clear();
  const leagues = new Map(), rates = new Set(), months = new Set();
  let noLeague = false;
  for (const pg of pages) for (const row of pg.data.rows) {
    for (const l of row.leagues || []) if (l && l.league_id) { leagues.set(l.league_id, { label: leagueLabel(l), at: typeof l.created_at === 'string' ? l.created_at : '', name: l.name || '?' }); lgRoom.set(l.league_id, row.room_id); lgBy.set(l.league_id, l.rank_by); }
    const ses = new Map((row.st.sessions || []).map((s) => [s.session_id, s]));
    for (const s of row.st.sessions || []) {
      if (s.voided) continue;
      if (!s.league_id) noLeague = true;
      if (typeof s.date === 'string') months.add(s.date.slice(0, 7));
    }
    for (const t of row.st.tables || []) {
      const s = ses.get(t.session_id);
      if (!s || s.voided || t.voided) continue;
      rates.add(tableRate(t, s));
    }
  }
  return {
    league: [...lgList([...leagues].sort((a, b) => (a[1].at < b[1].at ? 1 : a[1].at > b[1].at ? -1 : 0))), ...(noLeague ? [[null, 'リーグ無し']] : [])], // 5s：新しく作った順・L2：同じ名が2つ以上の時だけ、その名の一番新しい行の上に「名（まとめ）」
    rate: [...rates].sort((a, b) => (a === null ? 1 : b === null ? -1 : b - a)).map((r) => [r, rateText(r)]),
    period: [...months].sort().reverse().map((m) => [m, m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月']),
  };
}
function filterObj(extra) {
  const f = {};
  if (filt.league !== undefined) f.league = filt.league;
  if (filt.rate !== undefined) f.rate = filt.rate;
  if (filt.period !== undefined) {
    const [y, m] = filt.period.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    f.from = filt.period + '-01'; f.to = filt.period + '-' + String(last).padStart(2, '0');
  }
  return { ...f, ...(extra || {}) };
}

/* ── 描く（見せ方 v1・memory/mahjong_tataki_2026-11-20/senseki_misekata_sadame_v1.md） ──
 * 本画面＝上の1行（期間・リーグ）／仲間の順位表1枚（順位｜名前｜合計｜平均順位｜半荘・見出しで並べ替え）。
 * 名前を押す＝その人の頁（数3つ・トップ率／ラス率・分布・線1本・レート別／相手ごと／対局の履歴は閉じた見出し）。
 * 数は v7.1 と同じ lib の呼び（players＝今の組）＝見せ方だけを替える。
 */
const PL_CHOICE = [['all', '全体'], [4, COMBO_LABEL[4] + '打ち'], [3, COMBO_LABEL[3] + '打ち'], ['4y', COMBO_LABEL['4y']]];
const COLS = [['name', '名前'], ['v', '合計'], ['avg', '平均順位'], ['n', '半荘']];
const SORT_DIR = { name: 1, v: -1, avg: 1, ap: -1, n: -1 }; // 初めに押した時の向き（1＝小さい順）
let sort = null; // null＝押していない＝表ごとの初めの並び（RKAVG）
/* RKAVG（2027-01-01）：リーグの「順位の決め方」（倉庫の rank_by）で、そのリーグの表の初めの並びを決める。平均pt の時は［平均順位］の列を［平均pt］に替える（途中経過の［ポイント］の平均と同じ数） */
const COLS_AP = COLS.map((x) => (x[0] === 'avg' ? ['ap', '平均pt'] : x));
const colsOf = (by) => (by === 'avg_pt' ? COLS_AP : COLS);
const sortOf = (by) => (sort && colsOf(by).some(([c]) => c === sort.col) ? sort : by === 'avg_pt' ? { col: 'ap', dir: -1 } : by === 'avg_rank' ? { col: 'avg', dir: 1 } : { col: 'v', dir: -1 });
const lgBy = new Map(); // リーグ→rank_by
/* 絞りのリーグの決め方：1つ＝その物／同じ名のまとめ＝全部同じ時だけ／ほか（リーグ全体など）＝無し */
const byOf = (f) => { const a = f.league ? [f.league] : f.leagues || []; const b = lgBy.get(a[0]); return a.length && a.every((id) => lgBy.get(id) === b) ? b : undefined; };
const avgPt = (v, n) => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.round((Math.abs(v) * 10) / n) / 100).toFixed(2); // gamen-room の avgPtText と同じ字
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
let curLg = []; // L2：今の候補（draw の choices）
const pickF = (v) => (isMg(v) ? { leagues: (curLg.find(([id]) => id === v) || [0, 0, []])[2] } : { league: v }); // L2：まとめ＝その名の全リーグ
const baseF = () => (lgView ? (lgPick === undefined ? { inLeague: true } : pickF(lgPick)) : {});
/* 組ごとの半荘の数（組の札と、開いた時の組＝半荘の多い組・同じなら 4人・4人3打ち・3人の順） */
function groupNs() {
  const all = stats({ filter: filterObj(mainF()), mode: 'rate', players: 'all' }); // RATEMONEY：draw と同じ絞り（ratePick）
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
const rowsOf = (f, mode = 'rate') => { const r = stats({ filter: filterObj(f), mode, players }); return r.ok ? r.names.map((x) => ({ x, g: gOf(x.groups) })).filter((y) => y.g && y.g.n > 0) : []; };
/* RATEMONEY v1.2 §2 単位の決め：同じ範囲を 'rate' で引き、出た行の rated の和が 1 以上なら点（'rate'）・0 なら pt（'pt' で引き直す） */
function view(f) {
  const r = stats({ filter: filterObj(f), mode: 'rate', players });
  if (!r.ok) return { ok: false, err: r.err };
  const of = (x) => x.names.map((n) => ({ x: n, g: gOf(n.groups) })).filter((y) => y.g && y.g.n > 0);
  let rows = of(r), mode = 'rate';
  if (rows.reduce((a, y) => a + (y.g.rated || 0), 0) === 0) {
    const p = stats({ filter: filterObj(f), mode: 'pt', players });
    if (!p.ok) return { ok: false, err: p.err };
    rows = of(p); mode = 'pt';
  }
  return { ok: true, mode, rows };
}
/* 本画面の絞り＝baseF＋ratePick（［リーグ］の時は ratePick を使わない） */
const mainF = () => (lgView || ratePick === undefined ? baseF() : { ...baseF(), rate: ratePick });
/* ［全レート ▾］の候補＝今の期間・人数の札で行が出るレートだけ（大きい順・レート無しは最後） */
const rateCands = (ch) => ch.rate.filter(([r]) => rowsOf({ ...baseF(), rate: r }).length > 0);
function setBar(pname) {
  const a = document.querySelector('.appbar .back'), t = document.querySelector('.appbar h1');
  if (t) { if (person === null || !pname) t.textContent = '戦績'; else t.innerHTML = nm5(pname, esc); } // NAMEALL：題の人の名前も 1行・5字まで全部・6字から…
  if (!a) return;
  if (person !== null) { setBack(a, '戦績'); backTap(a, () => history.back()); } // DBLBACK：2度押しで2つ戻らない
  else { setBack(a, 'ホーム'); backTap(a, null); }
  fitBar(); // 4j
}

function draw(o) {
  const main = $('vStats');
  main.hidden = false;
  if (o.loading) { main.innerHTML = '<p class="empty" id="sLoading">読み込んでいます</p>'; return; }
  if (o.fail || !pages || !names) { main.innerHTML = failHtml(false); $('sRetry').onclick = () => loadAll(); return; } // MEIBO-merge：組が読めていなければ一覧も出さない
  if (RK) { drawRireki(main); return; }
  const ch = choices();
  curLg = ch.league;
  if (lgPick !== undefined && !ch.league.some(([id]) => id === lgPick)) lgPick = undefined;
  // RATEMONEY v1.2 の順：① 選んだレートが今の期間・人数の札に無ければ全レートへ ② 人数の札（ratePick の絞りで数える）③ 札が全体へ戻っても ratePick は残る（狭い範囲で在れば全体にも在る）
  if (lgView) ratePick = undefined;
  else if (ratePick !== undefined && !rateCands(ch).some(([r]) => r === ratePick)) ratePick = undefined;
  const ns = groupNs();
  const have = [4, '4y', 3].filter((k) => ns[k] > 0);
  if (lgView || (players !== 'all' && !have.includes(players))) players = 'all'; // 5t §1：選んだ組がこの絞りに無ければ全体へ・5v：リーグは人数で分けない＝全体
  const res = view(mainF());
  if (!res.ok) {
    main.innerHTML = failHtml(res.err === 'newer');
    const b = $('sRetry'); if (b) b.onclick = () => loadAll();
    return;
  }
  const mode = res.mode;
  const K = players;
  const rows = res.rows;
  const P = person === null ? null : rows.find((y) => y.x.key === person) || null;
  const pname = person === null ? '' : P ? P.x.name : (() => { const a = stats({ mode: 'pt', players: 'all' }); return ((a.ok ? a.names : []).find((x) => x.key === person) || { name: '' }).name; })();
  setBar(pname);
  let h = ctlHtml(ch); // 5s：人の頁でも上の1行（期間・リーグ）で見方を変える
  if (msg) h = '<p class="s-msg" id="sMsg" role="status">' + esc(msg) + '</p>' + h; // MEIBO-merge：別の端末で変わりました
  if (person === null) {
    if (have.length >= 2 && !lgView) h += '<div class="seg s-pl" id="sPl">' + PL_CHOICE.filter(([v]) => v === 'all' || have.includes(v)).map(([v, lb]) => '<button type="button" data-v="' + v + '" aria-pressed="' + (String(v) === String(K)) + '">' + esc(lb) + '</button>').join('') + '</div>';
    h += lgView ? leagueBody(ch) : section(ch, res) || emptyP();
  } else if (!P) h += '<p class="empty" id="sEmpty">この絞りでは半荘がありません</p>';
  else h += personHtml(P.x, P.g, mode, ch);
  main.innerHTML = h;
  fitNums(main, '.s-big b'); // 4g
  wire(ch);
  wireAct(P ? P.x : null);
}
/* HOMEHIST-B §2：対局履歴＝月を選ぶ箱＋1行1対局（lib myRireki）。月は URL だけに持つ（戻る・読み直しで残る） */
function drawRireki(main) {
  const r = myRireki(pages, { groups: names.groups });
  if (!r.ok) { main.innerHTML = failHtml(r.err === 'newer'); const b = $('sRetry'); if (b) b.onclick = () => loadAll(); return; }
  if (!r.rows.length) { main.innerHTML = '<p class="empty" id="sEmpty">点の入った対局はまだありません</p>'; return; }
  if (!(RK_M.test(rkM || '') && (rkM === 'all' || r.months.includes(rkM)))) rkM = r.months[0] || 'all';
  history.replaceState(null, '', '/senseki.html?rireki=1&m=' + rkM);
  const opt = (v, l) => '<option value="' + esc(v) + '"' + (rkM === v ? ' selected' : '') + '>' + esc(l) + '</option>';
  let h = '<div class="s-fl"><select class="s-sel" id="sRkM" aria-label="月">' + r.months.map((m) => opt(m, m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月')).join('') + opt('all', '全期間') + '</select></div><table class="s-tb s-hist" id="sRk"><thead><tr><th>対局</th><th></th><th>ポイント</th></tr></thead>';
  for (const w of r.rows) {
    if (rkM !== 'all' && String(w.date).slice(0, 7) !== rkM) continue;
    const go = esc(histUrl(w, ME_KEY) + '&rk=1&m=' + rkM);
    const v = w.v === null ? '数えられません' : w.unit === 'pt' ? fmtV(w.v) + 'pt' : fmtMoney(w.v);
    h += '<tr class="s-tap" data-hist="rk" data-go="' + go + '"><td><a class="s-hl" href="' + go + '">' + histWhere(w, md(w.date)) + '</a></td><td>' + w.n + '回</td><td class="' + (w.v === null ? '' : cls(w.v)) + '">' + v + ' ›</td></tr>';
  }
  main.innerHTML = h + '</table>';
  $('sRkM').onchange = (e) => { rkM = e.target.value; draw({}); };
  for (const tr of main.querySelectorAll('[data-hist]')) tr.onclick = (e) => { if (e.target.closest('a')) return; location.href = tr.dataset.go; };
}
const emptyP = () => '<p class="empty" id="sEmpty">' + (filt.period !== undefined || lgView ? 'この絞りでは半荘がありません' : 'まだ戦績はありません') + '</p>';
/* 5s：上の1行＝［全期間 ▼］（月ごと・左）…［リーグ］（右端・12-04 夜 司さん）。［リーグ］の時は右上に［全部のリーグ ▼］ */
function ctlHtml(ch) {
  let h = '<div class="s-fl" id="sFl"><select class="s-sel" id="sPer" aria-label="期間"><option value="">全期間</option>' + ch.period.map(([v, l]) => '<option value="' + esc(v) + '"' + (filt.period === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
  h += '<span class="s-sp"></span><button type="button" class="s-fl-b s-lg" id="sLg" aria-pressed="' + lgView + '">リーグ</button></div>';
  if (lgView) {
    const ls = ch.league.filter(([id]) => id !== null);
    if (ls.length) h += '<div class="s-lgrow"><select class="s-sel" id="sLgPick" aria-label="リーグを選ぶ"><option value="">全部のリーグ</option>' + ls.map(([id, l]) => '<option value="' + esc(id) + '"' + (lgPick === id ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div>';
  }
  return h;
}
/* 5s：全レートの表＋打ったレートごとの表（大きい順・レート無しは最後・2つ以上の時だけ） */
/* RATEMONEY：表は1つ＝題が［全レート ▾］（打ったレートが2つ以上・またはレート無しが在る時だけ選べる・1つなら字だけ） */
function section(ch, res) {
  if (!res.rows.length) return '';
  const cs = rateCands(ch);
  const sel = cs.length >= 2 ? '<select class="s-sel s-rsel" id="sRate" aria-label="レートを選ぶ"><option value=""' + (ratePick === undefined ? ' selected' : '') + '>全レート</option>' +
    cs.map(([r, lb]) => '<option value="' + (r === null ? 'none' : r) + '"' + (ratePick === r ? ' selected' : '') + '>' + esc(lb) + '</option>').join('') + '</select>' : null;
  return cardHtml('全レート', res.rows, res.mode, 'sRank', ratePick, undefined, true, sel); // v2.3：題の右に［名前を統一］
}
const lgCard = (title, f, id, lg) => { const v = view(f); return v.ok && v.rows.length ? cardHtml(title, v.rows, v.mode, id, undefined, lg, undefined, undefined, byOf(f)) : ''; }; // RATEMONEY：表ごとに単位を決める
function leagueBody(ch) {
  const ls = ch.league.filter(([id]) => id !== null);
  if (!ls.length) return '<p class="empty" id="sEmpty">リーグの対局はまだありません</p>';
  if (lgPick !== undefined && isMg(lgPick)) { // L2：まとめ＝足した順位表（［内容］は無い）＋その名の各リーグを新しい順（各［内容］）
    const g = ls.find(([id]) => id === lgPick) || [0, '', []];
    let h = lgCard(g[1], { leagues: g[2] }, 'sRank');
    if (!h) return emptyP();
    for (const id of g[2]) h += lgCard((ls.find(([x]) => x === id) || [0, ''])[1], { league: id }, null, id);
    return h;
  }
  if (lgPick !== undefined) return lgCard((ls.find(([id]) => id === lgPick) || [0, ''])[1], { league: lgPick }, 'sRank', lgPick) || emptyP(); // 5t §2：リーグはレートで分けない
  let h = lgCard('リーグ全体', { inLeague: true }, 'sRank');
  if (!h) return emptyP();
  for (const [id, lb] of ls) { if (isMg(id)) continue; h += lgCard(lb, { league: id }, null, id); }
  return h;
}
function cardHtml(title, rows, mode, id, rate, lg, mg, sel, by) {
  const rid = lg !== undefined ? lgRoom.get(lg) : undefined; // 5v：リーグの表の題の右に［内容］＝そのリーグの対局の画面を見るだけで開く
  const mgOn = mg && mgCands().length >= 2; // v2.3：まとめる候補が2つ未満なら［名前を統一］を出さない
  const go = rid ? '<a class="btn-s s-naiyou" data-naiyou="' + esc(lg) + '" href="taikyoku.html?room=' + encodeURIComponent(rid) + '&amp;league=' + encodeURIComponent(lg) + '&amp;view=1">内容</a>'
    : mgOn ? '<button type="button" class="btn-s s-naiyou" id="sMgOpen" aria-expanded="' + (pnl?.k === 'mg') + '">名前を変更・統一</button>' : '';
  const big = rows.some((y) => y.g.v === null); // RATEMONEY §2：1行でも null なら表を出さず箱（字の関数・並べ替えに null を渡さない）
  return '<div class="card s-rank" data-unit="' + mode + '"' + (rate !== undefined ? ' data-rate="' + (rate === null ? 'none' : rate) + '"' : '') + (lg !== undefined ? ' data-lg="' + esc(lg) + '"' : '') + '><p class="s-ttl' + (go || sel ? ' s-ttl-go' : '') + '">' + (sel ? '<span>' + sel + '</span>' : '<span>' + esc(title) + '</span>') + go + '</p>' + (mgOn ? mgHtml() : '') + (big ? bigBox() : rankHtml(rows, mode, id, by)) + '</div>';
}

function rankHtml(rows, mode, id, by) {
  const sort = sortOf(by), cols = colsOf(by);
  const unit = unitOf(mode);
  const val = (y, c) => (c === 'v' ? y.g.v : c === 'avg' ? y.g.rankSum / y.g.n : c === 'ap' ? y.g.pt10 / y.g.n : c === 'n' ? y.g.n : 0);
  const list = rows.slice().sort((a, b) => (sort.col === 'name' ? nameCmp(a.x, b.x) * sort.dir : (val(a, sort.col) - val(b, sort.col)) * sort.dir) || nameCmp(a.x, b.x));
  const keys = CNT.filter(([k]) => rows.some((y) => onOf(y.g, k))); // 5t §3：表の範囲の卓にその項目のルールが在れば（または数≠0）出す・出す時は 0 の人も 0
  let h = '<table class="s-tb s-rk' + (keys.length ? ' s-rkc' : '') + '"' + (id ? ' id="' + id + '"' : '') + '><thead><tr><th>順位</th>';
  for (const [c, lb] of cols) h += '<th><button type="button" class="s-sort" data-sort="' + c + '" aria-sort="' + (sort.col === c ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none') + '">' + (c === 'v' ? '合計' + unit : lb) + (sort.col === c ? (sort.dir < 0 ? ' ▼' : ' ▲') : '') + '</button></th>';
  h += '</tr></thead><tbody>';
  let rk = 0, prev = null;
  list.forEach((y, i) => {
    const k = sort.col === 'name' ? i : val(y, sort.col);
    if (i === 0 || k !== prev) rk = i + 1;
    prev = k;
    h += '<tr class="s-tap s-row" data-person="' + esc(y.x.key) + '"><td>' + rk + '</td><td class="s-nmc">' + N5(y.x.name) + (keys.length ? '<small class="s-cnt">' + cntText(y.g, keys) + '</small>' : '') + '</td><td class="' + cls(y.g.v) + '">' + fmtU(y.g.v, mode) + '</td><td>' + (by === 'avg_pt' ? avgPt(y.g.pt10, y.g.n) : avg(y.g.rankSum, y.g.n)) + '</td><td>' + y.g.n + '</td></tr>';
  });
  return h + '</tbody></table>';
}

function personHtml(x, g, mode, ch) {
  const PN = g.players, unit = unitOf(mode);
  const rate = rateHtml(x.key, g.key, ch), hl = histTables([g], x.key);
  // RATEMONEY §2：見せる数（大きい数・推移の sum・相手ごと・履歴・［レート別］）のどれか1つでも null なら頁の数は出さず箱
  if (g.v === null || g.trend.some((t) => t.sum === null) || g.vs.some((v) => v.myV === null) || hl.some((r) => r.v === null) || rate === null) return nameActHtml(x) + '<div class="card s-grp" data-pl="' + g.key + '">' + bigBox() + '</div>';
  let h = nameActHtml(x) + '<div class="card s-grp" data-pl="' + g.key + '"><div class="s-big"><div><b class="' + cls(g.v) + '">' + fmtU(g.v, mode) + '</b><small>合計' + unit + '</small></div>' +
    '<div><b>' + avg(g.rankSum, g.n) + '</b><small>平均順位</small></div><div><b>' + g.n + '</b><small>半荘</small></div></div>';
  h += '<p class="s-rate2">トップ率 <b>' + pct(g.top, g.n) + '</b>　ラス率 <b>' + pct(g.last, g.n) + '</b></p>';
  const pk = CNT.filter(([k]) => onOf(g, k)); // 5t §3
  if (pk.length) h += '<p class="s-rate2 s-cnt2">' + cntText(g, pk) + '</p>'; // 5s
  h += '<p class="sec-h s-sub">順位の分布</p><div class="s-dist">';
  g.rankCounts.forEach((c, i) => { if (c > 0) h += '<span class="s-r' + (i === PN - 1 ? 'L' : i) + '" style="flex:' + c + '">' + (i + 1) + '位 ' + c + '</span>'; });
  h += '</div></div>';
  h += trendHtml(g, mode);
  const vs = vsHtml(g, mode), hist = histHtml([g], x.key, mode);
  if (rate) h += accHtml('rate', 'レート別', rate);
  if (vs) h += accHtml('vs', '相手ごと', vs);
  if (hist) h += accHtml('hist', '対局の履歴', hist);
  return h;
}
const accHtml = (k, lb, body) => '<details class="card s-acc" data-acc="' + k + '"' + (openAcc.has(k) ? ' open' : '') + '><summary>' + lb + '</summary>' + body + '</details>';

function trendHtml(g, mode) {
  if (!g.trend.length) return '';
  const unit = mode === 'rate' ? '合計' : 'pt '; // RATEMONEY：お金は「合計の移り変わり」
  const W = 336, H = 110, pad = 8;
  const sums = [0, ...g.trend.map((t) => t.sum)];
  const lo = Math.min(...sums), hi = Math.max(...sums), span = hi - lo || 1;
  const y = (v) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const pts = sums.map((v, i) => (sums.length === 1 ? 0 : Math.round((W * i) / (sums.length - 1))) + ',' + y(v).toFixed(1)).join(' ');
  return '<div class="card s-trend" data-pl="' + g.key + '"><p class="sec-h">' + unit + 'の移り変わり</p><svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + 'の移り変わり">' +
    '<line x1="0" y1="' + y(0).toFixed(1) + '" x2="' + W + '" y2="' + y(0).toFixed(1) + '" stroke="var(--c-sen)"/>' +
    '<polyline fill="none" stroke="var(--c-kon)" stroke-width="2.5" points="' + pts + '"/></svg></div>';
}
/* レート別（lib をレートごとに呼ぶ＝lib の数のまま・人の頁の1人だけ）。RATEMONEY：本画面の全レートから来た時だけ・レート在りの行はお金（字なし）・レート無しの行は pt（値に「pt」）。null の行が在れば null を返す（頁ごと箱） */
function rateHtml(key, K, ch) {
  if (lgView || ratePick !== undefined || !ch.rate.length) return '';
  let rows = '', bad = false;
  for (const [r, lb] of ch.rate) {
    const md0 = r === null ? 'pt' : 'rate';
    const x = stats({ filter: filterObj({ ...baseF(), rate: r }), mode: md0, players });
    const y = x.ok ? x.names.find((z) => z.key === key) : null;
    const q = y && gOf(y.groups);
    if (!q || !q.n) continue;
    if (q.v === null) { bad = true; continue; }
    rows += '<tr' + (r === null ? ' data-unit="pt"' : '') + '><td>' + esc(lb) + '</td><td>' + q.n + '</td><td class="' + cls(q.v) + '">' + fmtU(q.v, md0) + (r === null ? 'pt' : '') + '</td><td>' + avg(q.rankSum, q.n) + '</td><td>' + pct(q.top, q.n) + '</td></tr>';
  }
  if (bad) return null;
  return rows ? '<table class="s-tb s-rate" data-pl="' + K + '"><tr><th>レート</th><th>半荘</th><th>合計</th><th>平均順位</th><th>トップ</th></tr>' + rows + '</table>' : '';
}
function vsHtml(g, mode) {
  if (!g.vs.length) return '';
  const list = [...g.vs].sort((a, b) => b.n - a.n);
  let h = '<table class="s-tb s-vs" data-pl="' + g.key + '"><tr><th>相手</th><th>一緒の半荘</th><th>平均順位</th><th>' + (mode === 'rate' ? '合計' : 'pt') + '</th></tr>'; // RATEMONEY：自分の数（myV＝頁の単位）
  for (const x of list) h += '<tr><td>' + N5(x.name) + '</td><td>' + x.n + '</td><td>' + avg(x.rankSum, x.n) + '</td><td class="' + cls(x.myV) + '">' + fmtU(x.myV, mode) + '</td></tr>';
  return h + '</table>';
}
// 総当たり2 4h：卓の行の計は今まで通り（半荘の pt＋枚）・開いた中は半荘の pt だけ＋枚は「チップ・祝儀」の1行・枚だけの卓も出す（行の和＝合計）
// HISTVIEW §3：行＝その卓を見るだけで開く（リーグでない部屋・solo も）。値は全部 encodeURIComponent（任意1）
function histUrl(r, key) {
  const e = encodeURIComponent;
  const hs = [...new Set((r.games || []).map((x) => x.hanchan_id).filter((x) => typeof x === 'string' && x))].join(','); // HISTMINE（司さん 12-14「つかさから入った対局の履歴ならおれの対局だけ」）：その行で数えたその人の半荘＝卓の頁はこれだけ出す
  return '/taikyoku.html?room=' + e(r.room_id) + (r.league_id ? '&league=' + e(r.league_id) : '') + '&view=1&sid=' + e(r.session_id) + '&tid=' + e(r.table_id) + '&from=hist&sk=' + e(key) + (hs ? '&hs=' + e(hs) : '');
}
/* LGHIST（12-12 司さん「対局履歴はリーグって分かるように表示させろ」）：リーグの卓は［リーグ］の札＋リーグ名（部屋名の代わり）・名が読めない時は札＋部屋名 */
function lgNameOf(id) { for (const pg of pages) for (const row of pg.data.rows) for (const l of row.leagues || []) if (l && l.league_id === id && l.name) return l.name; return null; }
// LGHIST2：日付（と札）は1かたまりで折らない・名は収まらなければ2行目へ・2行を越える長い名は …（css .s-hist .s-hl）
function histWhere(r, d) {
  const lb = r.label ? '・' + esc(r.label) : '';
  if (!r.league_id) return '<span class="s-hd">' + d + '</span> ' + esc(roomName(r.room)) + lb;
  return '<span class="s-hd">' + d + ' <span class="s-lgtag">リーグ</span></span>' + esc(lgNameOf(r.league_id) ?? roomName(r.room)) + lb;
}
function histHtml(gs, key, mode) {
  const list = histTables(gs, key);
  if (!list.length) return '';
  let h = '<table class="s-tb s-hist">';
  for (const r of list) {
    const k = r.k;
    h += '<tr class="s-tap" data-hist="' + esc(k) + '" data-go="' + esc(histUrl(r, key)) + '"><td><a class="s-hl" href="' + esc(histUrl(r, key)) + '">' + histWhere(r, md(r.date)) + '</a></td><td>' + (r.n ? r.n + '回' : 'チップ・祝儀だけ') + '</td><td class="' + cls(r.v) + '">' + fmtU(r.v, mode) + ' ›</td></tr>';
  }
  return h + '</table>';
}

function wire(ch) {
  if ($('sPer')) $('sPer').onchange = (e) => { filt.period = e.target.value === '' ? undefined : e.target.value; draw({}); };
  if ($('sLg')) $('sLg').onclick = () => { lgView = !lgView; lgPick = undefined; pnl = null; draw({}); };
  if ($('sRate')) $('sRate').onchange = (e) => { const v = e.target.value; ratePick = v === '' ? undefined : v === 'none' ? null : Number(v); pnl = null; draw({}); }; // RATEMONEY
  if ($('sLgPick')) $('sLgPick').onchange = (e) => { lgPick = e.target.value === '' ? undefined : e.target.value; draw({}); };
  for (const b of document.querySelectorAll('#sPl button')) b.onclick = () => { players = b.dataset.v === 'all' || b.dataset.v === '4y' ? b.dataset.v : Number(b.dataset.v); draw({}); };
  for (const b of document.querySelectorAll('[data-sort]')) b.onclick = () => {
    const c = b.dataset.sort;
    const now = b.getAttribute('aria-sort'); // 押した表で今効いている列なら向きを返す（初めの並びは表ごとに違う）
    sort = now !== 'none' ? { col: c, dir: now === 'descending' ? 1 : -1 } : { col: c, dir: SORT_DIR[c] };
    draw({});
  };
  for (const tr of document.querySelectorAll('[data-person]')) tr.onclick = () => {
    mainScroll = window.scrollY; person = tr.dataset.person; openAcc.clear(); pnl = null; msg = '';
    history.pushState({ sk: person }, ''); draw({}); window.scrollTo(0, 0);
  };
  for (const d of document.querySelectorAll('[data-acc]')) d.addEventListener('toggle', () => { if (d.open) openAcc.add(d.dataset.acc); else openAcc.delete(d.dataset.acc); });
  for (const tr of document.querySelectorAll('[data-hist]')) tr.onclick = (e) => { if (e.target.closest('a')) return; location.href = tr.dataset.go; }; // HISTVIEW §3：行のどこを押しても卓を見るだけで開く（字は <a>）
}
/* ── MEIBO-merge §4（v2.3）：一覧の［名前を統一］・人の頁の［名前を変える］［元の名前に分ける］（自分の戦績の見え方だけ） ── */
const NAME_ERR = '名前は1〜20字です';
/* まとめる候補＝絞らない全部の行（まとめた組は1行）から、組に入っている key だけの行（同じ卓に2人が座った分）を除く */
function mgCands() {
  const r = stats({ mode: 'pt', players: 'all' });
  if (!r.ok) return [];
  const inG = new Set(names.groups.flatMap((g) => g.keys));
  return r.names.filter((y) => !(y.group_id === null && inG.has(y.keys[0])) && canAct(y.keys, names.droppedKeys)); // ONEBAD §1：外した組の key の行は候補にしない
}
const blockText = (b) => md(b.date) + ' ' + esc(roomName(b.room)) + (b.label ? '・' + esc(b.label) : '');
/* v2.3：［名前を統一］の窓＝一覧の名前にチェック（2つ以上で［まとめる］）・出す名前は選んだ名前の字か自分で打つ */
function mgHtml() {
  if (!pnl || pnl.k !== 'mg') return '';
  const cs = mgCands();
  const pk = cs.filter((y) => pnl.picked.has(y.key));
  let h = '<div class="s-pnl s-mgp" id="sMg">';
  h += cs.map((y) => '<label class="s-ck"><input type="checkbox" data-mgk="' + esc(y.key) + '"' + (pnl.picked.has(y.key) ? ' checked' : '') + '>' + N5(y.name) + '</label>').join('');
  if (pk.length >= 2) {
    const opts = pk.map((y) => y.name).filter((v, i, a) => a.indexOf(v) === i);
    h += '<p class="sec-h s-sub">出す名前</p><div id="sMgNms">' + opts.map((n) => '<label class="s-ck"><input type="radio" name="sMgNm" value="' + esc(n) + '"' + (pnl.own === null && pnl.nm === n ? ' checked' : '') + '>' + N5(n) + '</label>').join('') + '</div>';
    h += '<input class="s-in" id="sMgIn" type="text" aria-label="出す名前を打つ" placeholder="自分で打つ" autocomplete="off" value="' + esc(pnl.own ?? '') + '">';
  }
  if (pnl.blocks) h += '<div class="s-blk" id="sMgBlock"><b>' + BLOCK + '</b>' + pnl.blocks.map((b) => '<span>' + blockText(b) + '</span>').join('') + '</div>';
  if (pnl.err) h += '<p class="err" id="sPnlErr">' + esc(pnl.err) + '</p>';
  return h + '<div class="s-pbtn"><button type="button" class="btn btn-line" id="sPnlNo">やめる</button><button type="button" class="btn btn-main" id="sMgGo"' + (pk.length >= 2 ? '' : ' disabled') + '>まとめる</button></div></div>';
}
function nameActHtml(x) {
  if (!canAct(x.keys, names.droppedKeys)) return ''; // ONEBAD §1：外した組の key の行は［名前を変える］［元の名前に分ける］を出さない
  const canSplit = !!x.group_id && x.keys.length >= 2; // まとめた組だけ（1名の組＝名前を変えただけ）
  let h = '<div class="s-act" id="sAct"><button type="button" class="btn-s" id="sRnOpen" aria-expanded="' + (pnl?.k === 'rn') + '">名前を変える</button>'
    + (canSplit ? '<button type="button" class="btn-s" id="sSpOpen" aria-expanded="' + (pnl?.k === 'sp') + '">元の名前に分ける</button>' : '') + '</div>';
  if (!pnl) return h;
  if (pnl.k === 'rn') {
    h += '<div class="card s-pnl" id="sRn"><input class="s-in" id="sRnIn" type="text" aria-label="新しい名前" autocomplete="off" value="' + esc(pnl.nm) + '">';
    if (pnl.err) h += '<p class="err" id="sPnlErr">' + esc(pnl.err) + '</p>';
    h += '<div class="s-pbtn"><button type="button" class="btn btn-line" id="sPnlNo">やめる</button><button type="button" class="btn btn-main" id="sRnGo">変える</button></div></div>';
  } else if (pnl.k === 'sp') {
    h += '<div class="card s-pnl" id="sSp"><p class="s-q">元の名前に分けますか</p>'
      + '<div class="s-pbtn"><button type="button" class="btn btn-line" id="sPnlNo">やめる</button><button type="button" class="btn btn-main" id="sSpGo">分ける</button></div></div>';
  }
  return h;
}
/* 書いた後に今の人の行を組の鍵へ（まとめ・名前の変更で行の鍵が変わる） */
const goGroupOf = (k) => () => {
  const g = names.groups.find((y) => y.keys.includes(k));
  const nk = g ? GROUP_KEY + g.group_id : k;
  if (nk !== person) { person = nk; history.replaceState({ sk: person }, ''); }
  draw({});
};
/* 書く＝mj_name_group(rev, op)。ok＝組を読み直して done／stale＝読み直して押した結果と同じなら done（2度押し・送り直し）・違えば「別の端末で変わりました」／
   group_gone＝「別の端末で変わりました」＋読み直し／key_unknown＝全部読み直す／mj_session＝ログインの窓／他（回数の止め・電波・読めない）＝「戦績を全部読めていません」＋［もう一度］ */
async function send(op, done) {
  if (otherHere(me.id)) return; // UNSENT-OWNER-B2：別の人でログイン中＝送らず案内（選んだ物・打った名前は pnl に残る）
  if (sending || !names) return;
  sending = true; msg = '';
  for (const b of document.querySelectorAll('.s-pnl button')) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
  const res = await rpc('mj_name_group', { p_rev: names.rev, p_op: op }, me.id);
  sending = false;
  if (res && res.ok === true) { pnl = null; if (await reNames()) done(); return; }
  if (res && res.err === 'mj_session') { pnl = null; draw({}); relogin(() => loadAll()); return; }
  if (res && (res.err === 'stale' || res.err === 'group_gone')) {
    pnl = null;
    if (!(await reNames())) return;
    if (res.err === 'stale' && sameAsPressed(names.groups, op)) { done(); return; }
    msg = CHANGED; draw({}); return;
  }
  if (res && res.err === 'key_unknown') { pnl = null; loadAll(); return; }
  pnl = null; draw({ fail: true });
}
function wireAct(x) { // x＝人の頁の人（一覧では null）
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  const open = (k, v) => () => { msg = ''; pnl = pnl && pnl.k === k ? null : v(); draw({}); };
  on('sMgOpen', open('mg', () => ({ k: 'mg', picked: new Set(), nm: null, own: null, blocks: null, err: '' })));
  on('sRnOpen', open('rn', () => ({ k: 'rn', nm: x.name, err: '' })));
  on('sSpOpen', open('sp', () => ({ k: 'sp' })));
  on('sPnlNo', () => { pnl = null; draw({}); });
  for (const c of document.querySelectorAll('[data-mgk]')) c.onchange = () => {
    if (c.checked) pnl.picked.add(c.dataset.mgk); else pnl.picked.delete(c.dataset.mgk);
    pnl.blocks = null; pnl.err = '';
    const cs = mgCands(), ns = [...pnl.picked].map((k) => (cs.find((y) => y.key === k) || {}).name).filter(Boolean); // 選んだ順
    if (!ns.includes(pnl.nm)) pnl.nm = ns[0] ?? null; // 出す名前＝選んだ名前の字（初めは初めに選んだ名）
    draw({});
  };
  for (const r of document.querySelectorAll('input[name="sMgNm"]')) r.onchange = () => { pnl.nm = r.value; pnl.own = null; const i = $('sMgIn'); if (i) i.value = ''; };
  if ($('sMgIn')) $('sMgIn').oninput = (e) => { pnl.own = e.target.value === '' ? null : e.target.value; for (const r of document.querySelectorAll('input[name="sMgNm"]')) r.checked = pnl.own === null && r.value === pnl.nm; };
  if ($('sRnIn')) $('sRnIn').oninput = (e) => { pnl.nm = e.target.value; };
  on('sMgGo', async () => {
    const cs = mgCands().filter((y) => pnl.picked.has(y.key));
    if (cs.length < 2) return;
    const nm = shownName(pnl.own !== null ? pnl.own : pnl.nm);
    if (!nm) { pnl.err = NAME_ERR; draw({}); return; }
    const b = mergeBlocks(pages, cs.map((y) => y.keys)); // 絞らない全部の頁で、同じ卓に座った2つを止める
    if (!b.ok) { pnl = null; draw({ fail: true }); return; }
    if (b.blocks.length) { pnl.blocks = b.blocks; pnl.err = ''; draw({}); return; }
    await send({ op: 'merge', keys: [...new Set(cs.flatMap((y) => y.keys))], shown_name: nm }, () => draw({})); // v2.3：まとめた後は一覧のまま
  });
  on('sRnGo', async () => {
    const nm = shownName(pnl.nm);
    if (!nm) { pnl.err = NAME_ERR; draw({}); return; }
    if (!x.group_id && x.key === ME_KEY) { // ID-TSUNAGU §1・§5：自分の行（組に入れていない）＝自分の名前（display_name）を mj_my_name で変える
      if (otherHere(me.id)) return; // UNSENT-OWNER-B2
      if (sending) return;
      sending = true; for (const b of document.querySelectorAll('.s-pnl button')) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
      const res = await rpc('mj_my_name', { p_name: nm }, me.id);
      sending = false;
      if (res && res.ok === true) { pnl = null; loadAll(); return; }
      if (res && res.err === 'mj_session') { pnl = null; draw({}); relogin(() => loadAll()); return; }
      pnl.err = res && res.err === 'bad' ? NAME_ERR : '変えられませんでした。もう一度押してください'; draw({}); return;
    }
    await send(x.group_id ? { op: 'rename', group_id: x.group_id, shown_name: nm } : { op: 'rename', key: x.keys[0], shown_name: nm }, goGroupOf(x.keys[0]));
  });
  on('sSpGo', async () => { await send({ op: 'split', group_id: x.group_id }, () => history.back()); }); // 分けたら一覧へ戻る（popstate）
}

if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  if (person === null) return;
  pnl = null; msg = ''; person = null; draw({}); window.scrollTo(0, mainScroll);
});

/* UNSENT-OWNER-B2：入り直した人が同じなら続き・別の人なら start（me は start の中だけで替える＝ここで替えると人の比べが効かない） */
function relogin(next) { showLogin((u) => { if (me && u.id === me.id) next(); else start(u); }); }
function start(user) {
  // 別の人＝新しい頁で始める（前の人の絞り・開いた人・月を持ち越さない。URL にも前の人の sk・m が在り得るので読み直しではなく替える）
  if (me && me.id !== user.id) { location.replace(RK ? '/senseki.html?rireki=1' : '/senseki.html'); return; }
  me = user;
  ownerPage({ as: me.id, relogin, txt: OWNER_TXT, back: () => loadAll() });
  $('vLogin').hidden = true; loadAll();
}
if (typeof document !== 'undefined' && document.getElementById('vStats')) {
  if (RK) { document.querySelector('.appbar h1').textContent = '対局履歴'; document.title = document.title.replace('戦績', '対局履歴'); fitBar(); }
  $('btnLoginOpen').onclick = () => showLogin(start);
  needLogin(start).catch((e) => { $('vStats').hidden = false; $('vStats').innerHTML = '<p class="err">読み込めませんでした。電波を確かめて、頁を読み直してください。</p>'; console.warn('[mj load]', e); });
}
