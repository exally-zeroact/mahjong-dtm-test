/* gamen-league.mjs — リーグを作る（D1・定め mahjong_tataki_2026-11-20/d1_sadame.md v2.1 §1・§2／絵 mahjong_league_v157 ①）
 * =============================================================================
 * 一覧＝入っている共有の部屋（★mj_my_rooms を before で全部たどる＝端末の控えでなく倉庫★・kind shared だけ）ごとに、
 *   mj_read('room') の leagues（st の外の段・取り消した物も・★since を付けずに読む＝same では leagues が来ない★）を並べる。
 *   league.html?room=<id>＝その部屋だけ読む。★消したリーグ（voided）は出さない（5x・戻す口は無い）★。
 * 出し分け＝［＋ リーグ］の部屋は mj_my_rooms の role（kan・owner）と closed で先に絞り、mj_read の room.role・owner・closed を正にする。
 *   ［設定を変える］＝終えていない部屋の取り消していないリーグ（押せるのは leagues[].l の人だけ）。
 *   ［自分を L にする］＝部屋の持ち主で l false・終えていない部屋だけ。
 *   ［削除］＝L だけ（5x）＝一覧の行の右端（12-04 夜 司さん「設定を変えるを名前の右へ・右端に削除ボタン」＝開いている部屋も終えた部屋も行から・設定の頁には置かない）。期間は出さない・送らない（5x）。
 * 送り＝league_create・league_save・league_owner_set・league_delete を mj_write へ直に（direct・並びに積まない・写しはリーグを持たない）。
 *   ★印★（op_id・league_id・送る中身・base_version）は押した時に1回だけ作り localStorage に部屋ごとに持つ＝答えが決まるまで同じ物で送り直す。
 *   返しごとに印を「残す／消す」は定め §1 の表の通り（KEEP＝残す）。字は gamen-core.mjs errText(res, 'league')。
 * 合図＝読んだ部屋の channel_key に入り、受けたらその部屋を since なしで読み直す（倉庫が league の op でも read_ver を上げて合図を出す）。
 * D2（d2_sadame v1.1 §3）：取り消していないリーグ（終えていない部屋）に［このリーグで対局を始める］→ taikyoku.html?room=<id>&league=<league_id>。
 * L（l_sadame v1.3 §1）：A22 規定の半荘数は無し（min_games は 0 で送る）・A16 もう一方の打ち方の箱は js/kenban（− はウマだけ・端末の鍵盤は出さない）・
 *   A24 同じ名前のリーグも作れる（11-27 23時 司さん・同名が並ぶ時は作った日時を添える）・作れたらそのリーグの対局の頁へ・見出しは「部屋 ○○」と小さく・
 *   名簿＝人ごとに［名前を直す］［外す］・下に「外した人」［戻す］（A25・member_rename／member_active・何も消さない）。
 * 作らない物：リーグを取り消すボタン・順位表（D3）。
 */
import { needLogin, showLogin, rpc, ownerPage, otherHere, OWNER_TXT, errText, sb, $, esc, uuid, namesRename, rememberRoom } from './gamen-core.mjs';
import { newToken, tokenHash, TOKEN_RE } from '../lib/url-token.mjs'; // LGNOROOM：リーグの隠れた部屋の URL の token
import { rememberLgRoom, isHiddenName } from '../lib/lg-room-name.mjs'; // LGSHARE：ホームの続きの部屋をリーグの名で出す控え
import { sharePass } from '../lib/share-pass.mjs'; // LGNOROOM：部屋なしの［共有］と同じ人に見せないパス
import { rulesOk, defaultRules, taneErr } from '../lib/rules.mjs';
import { setBack, fitBar, backTap } from './appbar.mjs'; // 4j
import { playersLabel, comboOf, COMBO_LABEL } from '../lib/players-label.mjs'; // yon3 §4 止め6
import { mountRules, ruleKeyErr, umaText } from './gamen-rules.mjs';
import { keypadHtml, wireKeypad } from './kenban.mjs'; // LGMIX §3：ほかの打ち方の箱もアプリの数字鍵盤
import { othersFrom, otherKinds, buildAlts, CLASH_TEXT } from '../lib/league-alt.mjs'; // LGMIX §3：欄（rules_alt／rules_alt2）と送る鍵は lib で決める
import { makeAizuRead } from '../lib/aizu-read.mjs';
import { autoNm5 } from './fit-num.mjs';
const C5 = (c, n) => '<span class="' + c + ' nm5" title="' + esc(n) + '">' + esc(n) + '</span>'; // NAMEALL（12-11 司さん「揃えろ」）：人の名前は .nm5
if (typeof document !== 'undefined') { if (document.body) autoNm5(document.body); else document.addEventListener('DOMContentLoaded', () => autoNm5(document.body)); } // NAMEWRAP 12-11：名簿の名前は字の途中で折らない
import { leaguePlayed } from '../lib/league-rank.mjs'; // LGFIX v4 F2
import { leaguesShown, leaguesAllOk, pageKey } from '../lib/list-safe.mjs'; // ONEBAD §5
import { poolMap } from '../lib/read-pool.mjs'; // 4l：倉庫の読みの席（人ごとに同時4本）を踏まない並べ読み
import * as LgOut from '../lib/league-out.mjs'; // LEAGUE-SHUURYOU §5：この端末に残ったリーグの送れていない点の帯（ホームと同じ部品）
import { meiboErr, nameCheck, memberOp, memberUse, offText, pressOp, keepId } from '../lib/meibo.mjs';

const LOGIN = new Set(['mj_reauth', 'mj_session']);
const RANKS = [['pt', 'ポイント'], ['avg_pt', '平均pt']];
const RANK_OLD = ['avg_rank', '平均順位']; // 倉庫に在る（任意 a5）＝作る時は出さず、読んだ物だけ字で見せる
const VIEWS = ['vLogin', 'vList', 'vForm'];

let me = null;
let only = null;          // league.html?room=<id>
let rooms = new Map();    // rid → { rid, my（mj_my_rooms の行・?room の時は null）, read（{room, st, leagues}）, err, roster }
let order = [];
let loaded = false;
let listMsg = null;       // { text, again?（［もう一度］の続き）, reread? }
let form = null;          // { mode 'create'|'edit', rid, lid, ctl, mainN, mainK, others（組ごとの行＝lib/league-alt）, aOpen, rank, msg, again, stale, busy }（LGMIX：ほかの打ち方を組ごとに2行）
let loadSeq = 0;

/* ── 小物 ── */
const okInt = (v) => Number.isInteger(v);
const toInt = (s) => { const t = String(s == null ? '' : s).replace(/[,，\s]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/^[−ー－]/, '-'); return /^-?\d+$/.test(t) ? Number(t) : NaN; };
const n0 = (v) => (okInt(v) ? v.toLocaleString('ja-JP') : '—');
const bv = (v) => (okInt(v) ? (v < 0 ? '−' + -v : String(v)) : '');
const mdhm = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
// yon3 v1.1 §4 止め6：人数の字は playersLabel（4人3打ちを「4人」と出さない）
const playersText = (lg) => (lg.rules && typeof lg.rules === 'object' ? playersLabel(lg.rules) : lg.players_main + '人') + (lg.rules_alt ? '・' + (typeof lg.rules_alt === 'object' ? playersLabel(lg.rules_alt) : (7 - lg.players_main) + '人') : '') + (lg.rules_alt2 && typeof lg.rules_alt2 === 'object' ? '・' + playersLabel(lg.rules_alt2) : ''); // LGMIX：alt2 も
function show(id) { for (const v of VIEWS) $(v).hidden = v !== id; window.scrollTo(0, 0); }
function bar(back, title, onBack) {
  const b = $('barBack');
  setBack(b, back);
  backTap(b, onBack); // DBLBACK
  $('title').textContent = title;
  fitBar(); // 4j
}

/* ── 印（部屋ごと・localStorage）＝{ create: {op_id, op}|null, save: {lid: {op_id, op}}, owner: {lid: {op_id, op}} } ── */
const PKEY = (rid) => 'mj-league-pending:' + me.id + ':' + rid;
function loadP(rid) {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PKEY(rid)) || 'null'); } catch { p = null; }
  if (!p || typeof p !== 'object') p = {};
  return { create: p.create || null, save: p.save || {}, owner: p.owner || {} };
}
function saveP(rid, p) {
  if (!p.create && !Object.keys(p.save).length && !Object.keys(p.owner).length) { localStorage.removeItem(PKEY(rid)); return; }
  localStorage.setItem(PKEY(rid), JSON.stringify(p));
}
function dropP(rid, kind, lid) {
  const p = loadP(rid);
  if (kind === 'create') p.create = null; else delete p[kind][lid];
  saveP(rid, p);
}

/* LGNOROOM（12-12 司さん「大至急 リーグ押してもリーグ戦が作れん」・定め lgnoroom v2）：ホームの［＋ リーグ］は部屋を選ばせず、リーグごとに隠れた共有の部屋を作ってから league_create。
 * 印 NR＝{op_id, token, name, rid?}＝部屋を作る送りの印（押した時に1回だけ作る・答えが決まるまで同じ op_id と token）。
 * 部屋ができたら NR.rid を置き、リーグの印は今まで通り loadP(rid).create へ（送り直しは同じ league_id）。NR はリーグが決まった時に消す。 */
const NRKEY = () => 'mj-league-newroom:' + me.id;
function loadNR() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(NRKEY()) || 'null'); } catch { p = null; }
  if (!p || typeof p !== 'object' || typeof p.op_id !== 'string' || typeof p.token !== 'string' || !TOKEN_RE.test(p.token) || typeof p.name !== 'string' || !p.name) return null;
  if (p.rid != null && typeof p.rid !== 'string') return null;
  if (!p.rid && (!p.league || typeof p.league !== 'object' || !p.league.op)) return null;
  return p;
}
const saveNR = (p) => localStorage.setItem(NRKEY(), JSON.stringify(p));
const dropNR = () => localStorage.removeItem(NRKEY());

/* ── 読む ── */
function addRoom(rid, my) {
  if (rooms.has(rid)) return;
  rooms.set(rid, { rid, my, read: null, err: null, roster: false });
  order.push(rid);
}
function dropRoom(rid) { rooms.delete(rid); order = order.filter((x) => x !== rid); leaveChan(rid); }
/* 1部屋を since なしで読む。返し＝'ok'｜'gone'｜err の字 */
async function readOne(rid) {
  const x = rooms.get(rid);
  if (!x) return 'gone';
  const d = await rpc('mj_read', { p_room_id: rid, p_what: 'room', p_args: { v: 3 } }, me.id); // P5：使うのは room・members・leagues だけ＝分けた読み（最後の数開催だけ）で足りる
  if (!rooms.has(rid)) return 'gone';
  if (d && d.ok === true && d.room && typeof d.room === 'object') {
    x.read = { room: d.room, st: d.st && typeof d.st === 'object' ? d.st : {}, leagues: Array.isArray(d.leagues) ? d.leagues : [] };
    x.err = null;
    joinChan(rid);
    return 'ok';
  }
  const e = (d && d.err) || 'net';
  if (e === 'gone') { dropRoom(rid); return 'gone'; }
  x.err = e;
  x.errWhat = (d && d.what) || null; // 4l：busy の中で席の空き待ち（read_one）だけ読み直す
  return e;
}
async function loadAll() {
  const seq = ++loadSeq;
  for (const rid of [...chans.keys()]) leaveChan(rid);
  rooms = new Map(); order = []; loaded = false; listMsg = null;
  renderList();
  if (only) addRoom(only, null);
  else {
    let before = null;
    for (;;) {
      const res = await rpc('mj_my_rooms', { p_before_at: before ? before.at : null, p_before_id: before ? before.id : null, p_limit: 50 }, me.id);
      if (seq !== loadSeq) return;
      if (!res || res.ok !== true || !Array.isArray(res.rooms)) {
        const e = (res && res.err) || 'net';
        if (e === 'mj_session') { relogin(() => loadAll()); }
        listMsg = { text: errText({ err: e }), reread: true }; loaded = true; renderList(); return;
      }
      for (const r of res.rooms) if (r && r.kind === 'shared') addRoom(r.room_id, r);
      if (res.rooms.length < 50) break;
      before = pageKey(res.rooms[res.rooms.length - 1], false); // ONEBAD N6：鍵が作れない＝読めなかった（白くしない・先を黙って捨てない）
      if (!before) { listMsg = { text: errText({ err: 'net' }), reread: true }; loaded = true; renderList(); return; }
    }
  }
  const got = await poolMap(order, (rid) => readOne(rid), { isSeatBusy: (k, rid) => k === 'busy' && (rooms.get(rid) || {}).errWhat === 'read_one' }); // 4l：同時3本・席待ちだけ読み直す
  if (seq !== loadSeq) return;
  playAll(seq); // LGFIX v4 F2（待たない＝読めるまでは今の釦）
  if (got.includes('mj_session')) relogin(() => loadAll());
  if (only && got[0] === 'gone') listMsg = { text: errText({ err: 'gone' }, 'league') };
  loaded = true;
  renderList();
}

/* LGFIX v4 F2：リーグごとに mj_read 'league'（一覧を開いた時と［読み直す］の時だけ）で点が入ったかを x.played（Map lid→bool）に置く。倉庫は変えない */
async function playLoad(rid) {
  const x = rooms.get(rid); if (!x || !x.read) return;
  const seq = (x.pseq = (x.pseq || 0) + 1);
  const live = leaguesShown(x.read.leagues).filter((l) => !l.voided && !l.ended_at); // ONEBAD N4：形の悪いリーグは印を付けない（今の釦）
  if (!live.length) return;
  const got = await poolMap(live, (l) => rpc('mj_read', { p_room_id: rid, p_what: 'league', p_args: { league_id: l.league_id } }, me.id));
  if (rooms.get(rid) !== x || x.pseq !== seq) return;
  const m = new Map();
  live.forEach((l, i) => { const r = got[i]; if (r && r.ok === true && r.st) m.set(l.league_id, leaguePlayed(r.st)); }); // 読めないリーグは入れない＝今の釦
  x.played = m;
  lateList();
}
async function playAll(seq) {
  for (const rid of order) { if (seq !== loadSeq) return; await playLoad(rid); }
}

/* ── 合図（2c-2f と同じ管の名・event 'w'）＝受けたらその部屋を読み直す（0.3秒まとめ）
 *    P1g（pbundle_sadame v2.1 §3.3）：1部屋の読みは lib/aizu-read.mjs で「読み中1本＋待ち1本」（連打されても重ねて読まない・1秒を越さない） ── */
const chans = new Map(); // rid → { key, c, ar }
function joinChan(rid) {
  const x = rooms.get(rid);
  const R = x && x.read && x.read.room;
  const key = R && !R.closed && typeof R.channel_key === 'string' ? R.channel_key : null;
  const cur = chans.get(rid);
  if (cur && cur.key === key) return;
  leaveChan(rid);
  if (!key) return;
  const h = { key, c: null, ar: null };
  h.ar = makeAizuRead(async () => { if (chans.get(rid) !== h) return; await readOne(rid); if (!$('vList').hidden) renderList(); });
  chans.set(rid, h);
  try {
    // P-e（pe_sadame v1.1 §1.3）：鍵つき（private）＝部屋の人だけが受ける。入る前に今の鍵を Realtime に渡す
    h.c = sb().channel(key, { config: { private: true } });
    h.c.on('broadcast', { event: 'w' }, () => { if (chans.get(rid) === h) h.ar.poke(); });
    const go = () => { if (chans.get(rid) === h) { try { h.c.subscribe(() => {}); } catch { /* 開いた時の読みはある */ } } };
    let p = null;
    try { p = sb().realtime.setAuth(); } catch { /* 鍵が渡せなくても入ってみる */ }
    if (p && p.then) p.then(go, go); else go();
  } catch { /* 合図が使えなくても開いた時の読みはある */ }
}
function leaveChan(rid) {
  const h = chans.get(rid);
  if (!h) return;
  chans.delete(rid);
  h.ar.stop();
  if (h.c) { try { const p = sb().removeChannel(h.c); if (p && p.catch) p.catch(() => {}); } catch { /* 外せなくても chans に無い＝受けても読まない */ } }
}

/* ── 一覧 ── */
const ROOM_DEFAULT = 'do the math'; // 11-27 23時 司さん「デフォで入ってる名前ださいから do the math にしろ」＝名前が無い時だけ（見出しの「部屋 」等の題は変えない）
function roomName(x) { return (x.read && x.read.room && x.read.room.name) || (x.my && x.my.name) || ROOM_DEFAULT; }
function msgHtml(m, pre) {
  if (!m) return '';
  return '<div class="obi obi-warn" id="' + pre + 'Msg"><span id="' + pre + 'MsgT">' + esc(m.text) + '</span>' +
    (m.again ? '<button class="btn-s lg-mbtn" type="button" id="' + pre + 'Again">もう一度</button>' : '') +
    (m.reread ? '<button class="btn-s lg-mbtn" type="button" id="' + pre + 'Reread">読み直す</button>' : '') + '</div>';
}
/* LGFORM-KEEP：待った後の描き直し。その間に「リーグを作る／設定」を開いていたら一覧を出さない（打っている画面が閉じる）。［‹リーグ］で戻る時に今の中身で描く */
function lateList() { if (!$('vList').hidden) renderList(); }
function renderList() {
  keepNames(); // LGNAME-2OPEN：描き直しの前に、打ちかけの名前を持っておく
  show('vList');
  bar('ホーム', 'リーグ', null);
  let h = msgHtml(listMsg, 'l');
  h += LgOut.scan(me && me.id, localStorage).map((it) => LgOut.bandHtml(it, esc, outAsk)).join(''); // LEAGUE-SHUURYOU §5：読みを待たずに出す（端末だけの物）
  if (!loaded) { $('vList').innerHTML = h; wireMsg('l', listMsg); wireOut(); return; }
  let liveAll = 0;
  // A24 × LGNOROOM v5：リーグはリーグ専用の部屋に1つずつ入る＝同じ名前は部屋をまたいで数える（同じ名が一覧に2つ以上並ぶ時に作った日時を添える）
  const nk = (l) => String(l.name || '').trim();
  const nameN = new Map();
  for (const rid of order) { const x = rooms.get(rid); if (!x || !x.read) continue; for (const l of leaguesShown(x.read.leagues)) if (!l.voided && !l.ended_at) nameN.set(nk(l), (nameN.get(nk(l)) || 0) + 1); }
  for (const rid of order) {
    const x = rooms.get(rid);
    if (!x.read) {
      if (x.err) h += '<div class="list"><div class="li" data-rerr="' + esc(rid) + '"><span class="err">' + esc(errText({ err: x.err })) + '</span><button class="btn-s" type="button" data-reread="' + esc(rid) + '">読み直す</button></div></div>';
      continue;
    }
    const R = x.read.room;
    const owner = R.owner === true, closed = R.closed === true;
    const live = leaguesShown(x.read.leagues).filter((l) => !l.voided && !l.ended_at); // ONEBAD N4：形の悪いリーグは一覧に出さない・LEAGUE-SHUURYOU §5：終えたリーグは一覧から消す（戦績には残る）
    liveAll += live.length;
    if (!live.length) continue;
    // LGSHARE（12-13 司さん「リーグから入ったら部屋は関係ない」）：見出しの「部屋 ○○」は出さない・終わった部屋は行の下の字に
    const allL = leaguesShown(x.read.leagues).filter((l) => !l.voided);
    if (me && allL.length === 1 && isHiddenName(roomName(x))) rememberLgRoom(me.id, rid, allL[0].name);
    h += '<section class="lg-room" data-room="' + esc(rid) + '"><div class="list">';
    for (const l of live) {
      // A24（11-27 23時）：一覧に同じ名前が2つ以上並ぶ時は作った日時を添えて見分ける（倉庫が created_at を返す時だけ）
      const twin = (nameN.get(nk(l)) || 0) > 1;
      const made = twin && l.created_at ? '作った ' + mdhm(l.created_at) : '';
      // 5x：期間は出さない／12-04 夜（CI 赤 gA 63・コンサル絵5）：下の字は部分ごとに1行で縦に積む（1つの字で折り返すと名前の欄の箱が字より広く残り［設定を変える］が字から離れる）・字（textContent）は前と同じ「 ・ 」つなぎ
      const subH = [playersText(l), made].filter(Boolean).map((t) => '<span class="lg-sb">' + esc(t) + '</span>').join('<span class="lg-sep"> ・ </span>') + (closed ? '<span class="lg-sep"> ・ </span><span class="lg-sb lg-owari" data-owari>終わった部屋</span>' : '');
      h += '<div class="li lg-row" data-lg="' + esc(l.league_id) + '"><span class="lg-l"><span class="row-name">' + esc(l.name) + '</span><span class="row-sub">' + subH + '</span></span><span class="lg-btns">';
      if (owner && !closed && l.l !== true) h += '<button class="btn-s" type="button" data-own="' + esc(l.league_id) + '" data-r="' + esc(rid) + '">自分を L にする</button>';
      if (!closed) h += '<button class="btn-s" type="button" data-edit="' + esc(l.league_id) + '" data-r="' + esc(rid) + '"' + (l.l === true ? '' : ' disabled') + '>設定を変える</button>';
      h += '</span>';
      // 12-04 夜 司さん：行の右端に［削除］＝L にだけ（開いている部屋も終えた部屋も）・押すと 5x の消す確かめ（中身は同じ）
      const delHere = l.l === true && ldel && ldel.rid === rid && ldel.lid === l.league_id;
      // 12-04 夜 コンサル：確かめを開いている間も［削除］は同じ場所に残す（押された印 aria-pressed＝行の並びを変えない）
      if (l.l === true) h += '<button class="btn-s lg-del-s" type="button" data-ldel="' + esc(l.league_id) + '" data-r="' + esc(rid) + '" aria-pressed="' + (delHere ? 'true' : 'false') + '">消す</button>';
      h += '</div>';
      if (delHere) h += '<div class="li li-sub lg-del" id="lDelBox">' + delAskHtml() + '</div>';
      if (!closed) {
        // LGFIX v4 F2：点が入ったリーグ＝左［途中経過］（見るだけ・日を作らない）・右［再開］（今の釦と同じ先）。読めない／まだの間は今の釦
        const go = 'taikyoku.html?room=' + encodeURIComponent(rid) + '&amp;league=' + encodeURIComponent(l.league_id);
        if (x.played && x.played.get(l.league_id) === true) h += '<div class="li li-sub lg-play lg-play2"><a class="btn-s" data-tochu="' + esc(l.league_id) + '" href="' + go + '&amp;view=1&amp;from=list">途中経過</a><a class="btn-s" data-play="' + esc(l.league_id) + '" href="' + go + '">再開</a></div>';
        else h += '<div class="li li-sub lg-play"><a class="btn-s" data-play="' + esc(l.league_id) + '" href="' + go + '">このリーグで対局を始める</a></div>';
      }
    }
    const all = Array.isArray(x.read.st.members) ? x.read.st.members.filter((m) => m && m.member_id) : [];
    const mem = all.filter((m) => m.active !== false), gone = all.filter((m) => m.active === false);
    h += '<div class="li"><span>名簿 <b data-nmem>' + mem.length + '</b>人</span><button class="btn-s" type="button" data-roster="' + esc(rid) + '" aria-expanded="' + x.roster + '">名簿を見る</button></div>';
    if (x.roster) h += rosterHtml(rid, x, mem, gone, closed);
    // 5x §6：消したリーグ（voided）は出さない（戻す口は作らない＝取り消したリーグの畳みは外した）
    h += '</div></section>';
  }
  if (!liveAll) h += '<p class="setsumei lg-none" id="lNone">まだリーグがありません</p>';
  h += '<button class="btn btn-main lg-add" type="button" id="lAdd">＋ リーグ</button>';
  $('vList').innerHTML = h;
  wireMsg('l', listMsg);
  wireOut();
  $('lAdd').onclick = openPick;
  for (const b of $('vList').querySelectorAll('[data-edit]')) b.onclick = () => openEdit(b.dataset.r, b.dataset.edit);
  for (const b of $('vList').querySelectorAll('[data-own]')) b.onclick = () => ownerSet(b.dataset.r, b.dataset.own);
  // 押された［削除］をもう一度押す＝［やめる］と同じ（送っている間は何もしない・op_id を作り直さない）
  for (const b of $('vList').querySelectorAll('[data-ldel]')) b.onclick = () => { if (b.getAttribute('aria-pressed') === 'true') { if (ldel && ldel.busy) return; ldel = null; delRender(); return; } openDel(b.dataset.r, b.dataset.ldel); };
  wireDel($('vList'));
  for (const b of $('vList').querySelectorAll('[data-roster]')) b.onclick = () => { const x = rooms.get(b.dataset.roster); if (performance.now() < (x.rosterTo || 0)) return; x.rosterTo = performance.now() + 400; x.roster = !x.roster; /* ROSTDBL（G3 12-07）：2度押しで開いてすぐ閉じない＝400ms は次の押しを捨てる */ x.mm = null; x.redit = null; if (x.roster) rosterLoad(b.dataset.roster); renderList(); };
  wireRoster();
  for (const b of $('vList').querySelectorAll('[data-reread]')) b.onclick = async () => { const k = await readOne(b.dataset.reread); if (k === 'mj_session') relogin(() => loadAll()); lateList(); if (k === 'ok') playLoad(b.dataset.reread); };
}
let outAsk = null; // LEAGUE-SHUURYOU §5：［この端末の分を捨てる］の確かめを開いているリーグ
function wireOut() {
  const v = $('vList');
  for (const b of v.querySelectorAll('[data-lgdrop]')) b.onclick = () => { outAsk = b.dataset.lgdrop; renderList(); };
  for (const b of v.querySelectorAll('[data-lgno]')) b.onclick = () => { outAsk = null; renderList(); };
  for (const b of v.querySelectorAll('[data-lgdrop2]')) b.onclick = () => { LgOut.drop(me.id, b.dataset.lgdrop2, localStorage); outAsk = null; renderList(); };
}
function wireMsg(pre, m) {
  if (!m) return;
  const a = $(pre + 'Again'), r = $(pre + 'Reread');
  if (a) a.onclick = () => m.again();
  if (r) r.onclick = () => (m.rereadFn ? m.rereadFn() : loadAll());
}

/* ── A25 名簿（l_sadame v1.3 §1 A24④・A25）＝人ごとに［名前を直す］［外す］・下に「外した人」［戻す］。何も消さない ──
 * 送り＝member_rename／member_active を部屋の範囲で mj_write へ直に（押した時に1回だけ op_id・答えが決まるまで同じ id）。役の門は倉庫（mj_role need owner_or_sole_L）。
 * 外す前の確かめ＝点の回数（部屋の半荘＋各リーグの半荘・取り消していない回と卓）と、締めていないリーグの日で次の席（baseSeats）に居る卓。
 *   リーグの半荘は mj_read 'room' に来ない＝名簿を開いた時に各リーグを mj_read 'league' で読む（読めない間は［外す］を押せない）。 */
async function rosterLoad(rid) {
  const x = rooms.get(rid); if (!x || !x.read) return;
  const seq = (x.rseq = (x.rseq || 0) + 1);
  if (!leaguesAllOk(x.read.leagues)) { x.mm = { err: true }; lateList(); return; } // ONEBAD N4：形の悪いリーグが在る＝点が分からない＝外すを押せない（止まる側）
  const live = x.read.leagues.filter((l) => !l.voided);
  const got = await poolMap(live, (l) => rpc('mj_read', { p_room_id: rid, p_what: 'league', p_args: { league_id: l.league_id } }, me.id)); // 4l
  if (rooms.get(rid) !== x || x.rseq !== seq) return;
  if (got.some((r) => !r || r.ok !== true || !r.st)) { x.mm = { err: true }; lateList(); return; }
  x.mm = { sts: got.map((r) => r.st), ends: got.map((r) => !!(r.league && r.league.ended_at)) }; // LEAGUE-SHUURYOU §5：終えたリーグの日は締めた扱い
  lateList();
}
function rosterHtml(rid, x, mem, gone, closed) {
  const ed = x.redit || null; // { mid, kind 'rename'|'off'|'on', msg, busy, p }
  const busy = !!(ed && ed.busy);
  const R = esc(rid);
  let h = '<div class="lg-roster" data-names="' + R + '">';
  if (x.mm && x.mm.err) h += '<div class="li li-sub"><span class="err" data-rerrm>リーグの点が読めませんでした。消す前に読み直してください。</span><button class="btn-s" type="button" data-rload="' + R + '">読み直す</button></div>';
  const msg = (m) => (ed && ed.mid === m.member_id && ed.msg ? '<div class="li li-sub"><span class="err" data-redmsg>' + esc(ed.msg) + '</span></div>' : '');
  for (const m of mem) {
    const mid = esc(m.member_id);
    h += '<div class="li li-sub lg-mem" data-mem="' + mid + '">' + C5('row-name', m.name) + '';
    // 自分につないだ行（me）は外せない（倉庫が tsunagi で断る・部屋の画面にも自分の行の［消す］は無い＝a25r §1-8）。他の人がつないだ行は押せて、断られたら tsunagi の字
    if (!closed) h += '<span class="lg-btns"><button class="btn-s" type="button" data-rn="' + mid + '" data-r="' + R + '"' + (busy ? ' disabled' : '') + '>名前を直す</button>' + (m.me === true ? '' : '<button class="btn-s" type="button" data-off="' + mid + '" data-r="' + R + '"' + (x.mm && x.mm.sts && !busy ? '' : ' disabled') + '>消す</button>') + '</span>';
    h += '</div>';
    if (ed && ed.mid === m.member_id && ed.kind === 'rename') {
      h += '<div class="li li-sub lg-ed" data-ed="rename"><input class="h-in" id="rnIn" data-rnin="' + mid + '" maxlength="20" autocomplete="off" value="' + esc(ed.val != null ? ed.val : m.name) + '" aria-label="新しい名前"><span class="lg-btns"><button class="btn-s" type="button" data-rnok="' + mid + '" data-r="' + R + '"' + (busy ? ' disabled' : '') + '>保存</button><button class="btn-s" type="button" data-edno="' + R + '"' + (busy ? ' disabled' : '') + '>やめる</button></span></div>';
    }
    if (ed && ed.mid === m.member_id && ed.kind === 'off') {
      const u = memberUse(x.read.st, (x.mm && x.mm.sts) || [], m.member_id, (x.mm && x.mm.ends) || []);
      h += '<div class="li li-sub lg-ed" data-ed="off"><span class="lg-names" data-offt>' + esc(offText(m.name, u, { verb: '消す' })) + '</span><span class="lg-btns"><button class="btn-s" type="button" data-offok="' + mid + '" data-r="' + R + '"' + (busy ? ' disabled' : '') + '>消す</button><button class="btn-s" type="button" data-edno="' + R + '"' + (busy ? ' disabled' : '') + '>やめる</button></span></div>';
    }
    h += msg(m);
  }
  if (gone.length) {
    h += '<h4 class="sec lg-gone">消した人</h4>';
    for (const m of gone) {
      const mid = esc(m.member_id);
      h += '<div class="li li-sub lg-mem" data-gone="' + mid + '">' + C5('row-name', m.name) + '' + (!closed ? '<span class="lg-btns"><button class="btn-s" type="button" data-on="' + mid + '" data-r="' + R + '"' + (busy ? ' disabled' : '') + '>戻す</button></span>' : '') + '</div>';
      h += msg(m);
    }
  }
  return h + '</div>';
}
function rosterErr(res) { return meiboErr(res) || errText(res); }
async function rosterSend(rid, mid, kind, op) {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const x = rooms.get(rid); if (!x) return;
  if (x.redit && x.redit.busy) return;
  if (!(x.redit && x.redit.mid === mid && x.redit.kind === kind)) x.redit = { mid, kind };
  const ed = x.redit;
  ed.p = pressOp(ed, op, uuid); // 押した時に1回だけ id（同じ中身の送り直しは同じ id）
  ed.busy = true; ed.msg = null; renderList();
  const res = await rpc('mj_write', { p_room_id: rid, p_op_id: ed.p.op_id, p_ops: [ed.p.op] }, uid);
  ed.busy = false;
  if (rooms.get(rid) !== x) return;
  if (res && res.ok === true) {
    if (x.redit === ed) x.redit = null; // 待つ間に開いた別の人の欄は閉じない
    if (kind === 'rename' && typeof ed.old === 'string' && op && op.op === 'member_rename') namesRename(me.id, ed.old, op.name); // A33 §1-1：倉庫が受けた後だけ・この端末で前に使った名前の古い枠を同じ枠で新しい名前に
    const k = await readOne(rid);
    if (k === 'mj_session') relogin(() => loadAll());
    else if (k !== 'ok' && k !== 'gone') listMsg = { text: errText({ err: k }), reread: true };
    const y = rooms.get(rid);
    if (y && y.roster) rosterLoad(rid);
    lateList(); return;
  }
  const e = (res && res.err) || 'net';
  if (!keepId(e)) ed.p = null; // 決まった答え＝次は新しい id
  ed.msg = LOGIN.has(e) ? errText(res, 'league') : rosterErr(res || { err: 'net' });
  if (e === 'tsunagi') { // 確かめの後に誰かがつないだ＝確かめを閉じて字を残し、部屋と名簿を読み直す（a25r §1-8）
    if (x.redit === ed) x.redit = { mid, kind: 'tsunagi', msg: ed.msg };
    lateList();
    const k = await readOne(rid);
    if (rooms.get(rid) !== x) return;
    if (k === 'mj_session') relogin(() => loadAll());
    if (x.roster) rosterLoad(rid);
    lateList(); return;
  }
  lateList();
  if (LOGIN.has(e)) relogin(() => rosterSend(rid, mid, kind, op));
}
function wireRoster() {
  const V = $('vList');
  const on = (sel, f) => { for (const b of V.querySelectorAll(sel)) b.onclick = () => f(b); };
  on('[data-rload]', (b) => { const x = rooms.get(b.dataset.rload); x.mm = null; rosterLoad(b.dataset.rload); renderList(); });
  on('[data-rn]', (b) => {
    const rid = b.dataset.r, mid = b.dataset.rn, x = rooms.get(rid);
    if (x.redit && x.redit.busy) return;
    if (!(x.redit && x.redit.kind === 'rename' && x.redit.mid === mid)) x.redit = { mid, kind: 'rename' };
    renderList(); // b はここで頁から外れる＝箱を引き直す
    const box = [...$('vList').querySelectorAll('[data-names]')].find((q) => q.dataset.names === rid), i = box && box.querySelector('[data-rnin]');
    if (i) i.focus();
  });
  on('[data-off]', (b) => { const x = rooms.get(b.dataset.r); if (x.redit && x.redit.busy) return; x.redit = { mid: b.dataset.off, kind: 'off' }; renderList(); });
  on('[data-edno]', (b) => { const x = rooms.get(b.dataset.edno); if (x.redit && x.redit.busy) return; x.redit = null; renderList(); });
  on('[data-rnok]', (b) => {
    const ed = b.closest('.lg-ed'), i = ed && ed.querySelector('[data-rnin]'); // 自分の欄だけ（名簿は2つ同時に開ける）
    if (!i) return;
    const x = rooms.get(b.dataset.r), c = nameCheck(i.value);
    if (x.redit) x.redit.val = i.value;
    if (!c.ok) { x.redit.msg = c.msg; renderList(); return; }
    const mm = x.read && x.read.st && Array.isArray(x.read.st.members) ? x.read.st.members.find((m) => m && m.member_id === b.dataset.rnok) : null;
    if (x.redit && (!x.redit.p || typeof x.redit.old !== 'string')) x.redit.old = mm ? mm.name : null; // A33：押した時の名前（送り直しの間に読みで新しい名前になっても古い名前を持つ）
    rosterSend(b.dataset.r, b.dataset.rnok, 'rename', memberOp.rename(b.dataset.rnok, c.name));
  });
  on('[data-offok]', (b) => rosterSend(b.dataset.r, b.dataset.offok, 'off', memberOp.off(b.dataset.offok)));
  on('[data-on]', (b) => rosterSend(b.dataset.r, b.dataset.on, 'on', memberOp.on(b.dataset.on)));
}

/* ── ［＋ リーグ］：いつもそのリーグ専用の新しい部屋に作る（LGNOROOM v5・12-12 司さん「持ってる部屋とか関係なかろが」「リーグから入ったらリーグ専用やろが」）
 * ホームからでも部屋の画面から（?room=X）でも、今在る部屋は使わない・選ぶ一覧も「先に部屋」の字も無い。 ── */
function openPick() {
  const nr = loadNR();
  if (nr) { openCreate(nr.rid || null); return; } // 隠れた部屋の送りが決まっていない＝同じ印で送り直す（rid あり＝同じ部屋・同じ league_id）
  if (only && loadP(only).create) { openCreate(only); return; } // 前の版でこの部屋へ送った作るの答えが決まっていない＝同じ league_id で送り直して終わらせる（新しく作るのではない）
  openCreate(null);
}

/* ── 作る頁・設定を変える頁（同じ形・絵 v157 ①） ── */
function openForm(f) {
  form = { msg: null, stale: false, busy: false, ...f };
  show('vForm');
  bar('リーグ', f.mode === 'create' ? 'リーグを作る' : 'リーグの設定', () => { form = null; renderList(); });
  const v = f.val;
  $('fName').value = v.name || '';
  form.rank = v.rank_by || 'pt';
  form.mainN = v.players_main;
  form.mainK = comboOf(v.rules) || (v.players_main === 3 ? '3' : '4');
  form.others = othersFrom(v); form.aOpen = new Set();
  mountFormRules(v.rules, !!pendingCreate());
  $('fGo').textContent = f.mode === 'create' ? 'このルールでリーグを作る' : '保存';
  ldel = null;
  renderOthers(); renderRank(); renderFormMsg();
}
/* CUSTOM-A2 の9：作るの印（答えが決まっていない送り）が在る間、送り直すのは印の中身＝ルールの欄も印の中身を見るだけで出す（直した単価が黙って捨てられて、作った後に直せない、を作らない） */
function pendingCreate() {
  if (!form || form.mode !== 'create') return null;
  const nr = form.rid ? null : loadNR(), p = form.rid ? loadP(form.rid).create : nr && nr.league;
  return p && p.op ? p.op : null;
}
function syncLock() {
  if (!form || !form.ctl || form.mode !== 'create') return;
  const op = pendingCreate();
  if (!!op !== form.locked) mountFormRules(op ? op.rules : form.ctl.full(), !!op);
}
function mountFormRules(rules, locked) {
  const f = form;
  form.locked = locked;
  $('fRules').onclick = null; // 前の部品の押した時を残さない
  form.ctl = mountRules($('fRules'), {
    rules, readOnly: locked, custEdit: f.mode === 'create', sp: $('fKpSp'), lockPlayers: f.mode === 'edit', labels: { sec: '打ち方とレート', players: '主の打ち方' },
    // LGMIX §3：主になった組の「ほかの打ち方」の行は切る（同じ組が2つにならない）
    onPlayers: (n, c) => { readOthers(); form.mainN = n; form.mainK = c || (n === 3 ? '3' : '4'); if (form.others[form.mainK]) form.others[form.mainK].on = false; renderOthers(); },
  });
}
/* LGMIX §3（lgmix_sadame v3）「ほかの打ち方」＝主でない組ごとに1行（入切）・入の時だけ その組の持ち点／返し・ウマ（字の注は置かない 12-04） */
function renderOthers() {
  let h = '';
  for (const k of otherKinds(form.mainK)) {
    const a = form.others[k], nm = COMBO_LABEL[k];
    h += '<div class="li"><span>' + esc(nm) + 'の卓も使う</span><button type="button" class="tg" role="switch" data-aon="' + k + '" aria-checked="' + a.on + '" aria-label="' + esc(nm) + 'の卓 入切"></button></div>';
    if (!a.on) continue;
    h += '<button type="button" class="li" data-aopen="' + k + ':ps"><span>' + esc(nm) + 'の持ち点／返し</span><span class="li-v">' + n0(a.start_pts) + ' ／ ' + n0(a.return_pts) + '<span class="li-ya" aria-hidden="true">›</span></span></button>';
    if (form.aOpen.has(k + ':ps')) h += '<div class="li li-sub"><span>持ち点</span><input class="box" data-ak="' + k + '" data-af="start_pts" readonly inputmode="none" value="' + bv(a.start_pts) + '" autocomplete="off"></div><div class="li li-sub"><span>返し</span><input class="box" data-ak="' + k + '" data-af="return_pts" readonly inputmode="none" value="' + bv(a.return_pts) + '" autocomplete="off"></div>';
    h += '<button type="button" class="li" data-aopen="' + k + ':uma"><span>' + esc(nm) + 'のウマ</span><span class="li-v">' + esc(umaText(a.uma)) + '<span class="li-ya" aria-hidden="true">›</span></span></button>';
    if (form.aOpen.has(k + ':uma')) h += '<div class="li li-sub"><span class="uma-row">' + a.uma.map((u, i) => '<label><small>' + (i + 1) + '位</small><input class="box" data-ak="' + k + '" data-auma="' + i + '" readonly inputmode="none" value="' + bv(u) + '" autocomplete="off"></label>').join('') + '</span></div>';
  }
  $('fAlt').innerHTML = h + keypadHtml({ sp: false });
  // A16：箱はアプリの数字鍵盤（gamen-rules と同じ）＝− はウマだけ・持ち点／返しは10桁・ウマは3桁
  wireKeypad($('fAlt'), { boxes: () => [...$('fAlt').querySelectorAll('input.box')], spec: (x) => (x.dataset.auma !== undefined ? { neg: true, dec: false, max: 3 } : { neg: false, dec: false, max: 10 }), sp: $('fKpSp') });
}
function readOthers() {
  if (!form || !form.others) return;
  for (const x of $('fAlt').querySelectorAll('input[data-ak]')) {
    const a = form.others[x.dataset.ak]; if (!a) continue;
    if (x.dataset.auma !== undefined) a.uma[Number(x.dataset.auma)] = toInt(x.value); else a[x.dataset.af] = toInt(x.value);
  }
}
function openCreate(rid) {
  const nr = rid ? null : loadNR();
  const p = rid ? loadP(rid).create : nr && nr.league; // 印が在る＝答えが決まっていない＝同じ中身を出して同じ id で送り直す（LGNOROOM：隠れた部屋の前は NR が持つ）
  const val = p ? p.op : { name: '', rank_by: 'pt', min_games: 0, players_main: 4, rules: { ...defaultRules(4), rate: 100 }, rules_alt: null };
  openForm({ mode: 'create', rid, val });
}
function openEdit(rid, lid) {
  const x = rooms.get(rid);
  const lg = x && x.read && x.read.leagues.find((l) => l.league_id === lid);
  if (!lg) { listMsg = { text: errText({ err: 'bad', at: 'league' }, 'league') }; renderList(); return; }
  const p = loadP(rid).save[lid];
  const val = p ? { ...lg, ...p.op, players_main: lg.players_main } : lg;
  openForm({ mode: 'edit', rid, lid, val, baseVersion: p ? p.op.base_version : lg.version }); // LOSTUPD §2：開いた時の版を握る（印が在れば印の版）
}
function renderRank() {
  const opts = form.rank === RANK_OLD[0] ? [...RANKS, RANK_OLD] : RANKS;
  $('fRank').innerHTML = opts.map(([v, t]) => '<button type="button" data-rank="' + v + '" aria-pressed="' + (form.rank === v) + '">' + esc(t) + '</button>').join('');
}
function renderFormMsg() {
  syncLock();
  const m = form.msg;
  $('fMsg').innerHTML = m ? esc(m.text) : '';
  $('fAgain').hidden = !(m && m.again);
  $('fReread').hidden = !(m && m.reread);
  $('fGo').disabled = form.busy || form.stale;
  $('fGo').setAttribute('aria-busy', form.busy ? 'true' : 'false');
}
function formErr(text) { form.msg = { text, local: true }; renderFormMsg(); } // local＝欄の誤り（押した時に画面で見つけた物）
/* FMSG（SIM G5）：欄の誤りの字は、欄を変えたら消す（直した後も次に押すまで残っていた）。倉庫の答え（もう一度・読み直す）は消さない */
function clearLocalMsg(e) {
  if (!form || !form.msg || !form.msg.local) return;
  if (e.type === 'click') { const b = e.target.closest('button'); if (!b || b.id === 'fGo') return; }
  form.msg = null; renderFormMsg();
}
$('vForm').addEventListener('input', clearLocalMsg, true);
$('vForm').addEventListener('click', clearLocalMsg, true);
$('vForm').addEventListener('keydown', (e) => { if (e.target.id !== 'fGo' && e.target.tagName === 'INPUT') clearLocalMsg(e); }, true); // パソコンの鍵盤で箱へ打つ道（kenban は input を出さない）
/* 欄を読んで送る中身を作る（倉庫の門の先回り）。返し＝{ err } か { val } */
function readForm(lg) {
  const name = $('fName').value.trim();
  if (!name || [...name].length > 40) return { err: errText({ err: 'bad', at: 'name' }, 'league') };
  // 5x §7：期間の欄は外した（作る＝null で送る・直す＝日付の鍵を送らない）
  const rr = form.ctl.read();
  if (rr.yakitori === true && !(Number.isInteger(rr.yakitori_pt) && rr.yakitori_pt >= 1 && rr.yakitori_pt <= 999)) return { err: 'やきとり1枚の pt は 1〜999 です（整数）。' };
  const te = form.mode === 'create' ? taneErr(rr.tane_custom || []) : null; // CUSTOM-A2：どの行が誤りかを言う（作る時だけ直せる）
  if (te) return { err: te };
  const chk = rulesOk(rr);
  if (!chk.ok) return { err: ruleKeyErr(chk.err) };
  // LGMIX §3：ほかの打ち方は組ごと（主の写し＋その組の人数・yon3・持ち点・返し・ウマ）・欄と鍵は lib/league-alt（作る＝rules_alt2 は入の時だけ・直す＝在るか入の時）
  readOthers();
  const al = buildAlts({ main: chk.rules, others: form.others, lg: lg || null });
  if (al.err) return { err: al.err === 'clash' ? CLASH_TEXT : ruleKeyErr(al.err) };
  const { rules_alt, rules_alt2 } = al;
  // A24①（司さん 11-27 23時で取り消し）：同じ名前のリーグも作れる・直せる（打つ人・日付・時間で分かる）＝名の重なりは止めない
  return { val: { name, rank_by: form.rank, min_games: 0, players_main: chk.rules.players, rules: chk.rules, rules_alt, rules_alt2 } };
}
async function submit() {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  if (!form || form.busy || form.stale) return;
  if (form.mode === 'create' && !form.rid) { await submitNew(); return; }
  const f = form, rid = f.rid;
  const P = loadP(rid);
  let p = f.mode === 'create' ? P.create : P.save[f.lid];
  if (!p) { // ★押した時に1回だけ id を作る★（印が在る間は同じ id・同じ中身）
    const lg = f.mode === 'create' ? null : curLeague(rid, f.lid);
    if (f.mode !== 'create' && !lg) { await afterWrite({ ok: false, err: 'bad', at: 'league' }, rid, 'save', f.lid); return; }
    const r = readForm(lg);
    if (r.err) { formErr(r.err); return; }
    const v = r.val;
    if (f.mode === 'create') {
      p = { op_id: uuid(), op: { op: 'league_create', league_id: uuid(), name: v.name, date_from: null, date_to: null, rank_by: v.rank_by, min_games: v.min_games, players_main: v.players_main, rules: v.rules, rules_alt: v.rules_alt } };
      if (v.rules_alt2 !== undefined) p.op.rules_alt2 = v.rules_alt2; // LGMIX stop3：入の時だけ鍵
      P.create = p;
    } else { // LOSTUPD §2：base_version＝開いた時の版（読み直しの後の今の版を使うと先の変更を黙って上書きする）
      p = { op_id: uuid(), op: { op: 'league_save', league_id: f.lid, base_version: f.baseVersion, name: v.name, rank_by: v.rank_by, min_games: v.min_games, rules: v.rules } };
      p.op.rules_alt = v.rules_alt; // LGMIX §3：直す＝rules_alt はいつも（物か null）
      if (v.rules_alt2 !== undefined) p.op.rules_alt2 = v.rules_alt2; // LGMIX stop4：alt2 の在るリーグは必ず鍵（古い画面は倉庫が止める）
      P.save[f.lid] = p;
    }
    saveP(rid, P); // ★送る前に印を保存★
  }
  f.busy = true; f.msg = null; renderFormMsg();
  const res = await rpc('mj_write', { p_room_id: rid, p_op_id: p.op_id, p_ops: [p.op] }, uid);
  f.busy = false;
  if (form !== f) return;
  await afterWrite(res, rid, f.mode === 'create' ? 'create' : 'save', f.mode === 'create' ? null : f.lid);
}
const curLeague = (rid, lid) => { const x = rooms.get(rid); return x && x.read ? x.read.leagues.find((l) => l.league_id === lid) || null : null; };

/* LGNOROOM：隠れた部屋を作ってから、そのリーグの印で league_create（印の決まりは定め lgnoroom v2 §5） */
/* 止め2：部屋名はリーグ名＋token の先5字（同じ名のリーグを続けて作っても部屋名の窓・名＋パスの重なりに当たらない）。40字まで */
const hiddenName = (n, tk) => [...n].slice(0, 34).join('').trim() + ' ' + tk.slice(0, 5);
function dropNRof(rid) { const nr = loadNR(); if (nr && nr.rid === rid) dropNR(); }
async function submitNew(again) {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const f = form;
  let nr = loadNR();
  if (!nr || nr.rid) { // ★押した時に1回だけ作る★
    const r = readForm(null);
    if (r.err) { formErr(r.err); return; }
    const v = r.val;
    const op = { op: 'league_create', league_id: uuid(), name: v.name, date_from: null, date_to: null, rank_by: v.rank_by, min_games: v.min_games, players_main: v.players_main, rules: v.rules, rules_alt: v.rules_alt };
    if (v.rules_alt2 !== undefined) op.rules_alt2 = v.rules_alt2;
    const tk = newToken();
    nr = { op_id: uuid(), token: tk, name: hiddenName(v.name, tk), league: { op_id: uuid(), op } };
    saveNR(nr); // ★送る前に印を保存★
  }
  f.busy = true; f.msg = null; renderFormMsg();
  const lop = nr.league.op;
  const res = await rpc('mj_room_create', { p_op_id: nr.op_id, p_name: nr.name, p_pass: await sharePass(nr.token), p_rules: lop.rules, p_secrets: { url_token_hash: await tokenHash(nr.token), url_token: nr.token } }, uid); // 止め1：作る部屋（shared）と同じく平文も＝入った人の端末でも［共有］で URL が出る
  f.busy = false;
  if (form !== f) return;
  if (res && res.ok === true && typeof res.room_id === 'string') {
    const rid = res.room_id;
    rememberRoom(me.id, { room_id: rid, kind: 'shared', name: nr.name, role: 'kan', owner: true, token: nr.token, channel_key: res.channel_key, rules: lop.rules });
    const P = loadP(rid); if (!P.create) { P.create = nr.league; saveP(rid, P); } // リーグの印は部屋の印へ（同じ league_id）
    saveNR({ op_id: nr.op_id, token: nr.token, name: nr.name, rid });
    addRoom(rid, null);
    f.rid = rid;
    renderFormMsg(); // 続きが案内で止まっても釦は押せる形に戻す
    await submit();
    return;
  }
  const e = (res && res.err) || 'net';
  if (e === 'net' || e === 'offline' || e === 'server' || e === 'busy' || e === 'internal') { f.msg = { text: errText(res, 'create'), again: () => submitNew() }; renderFormMsg(); return; } // 印を残す＝同じ op_id
  if (e === 'mj_session') { relogin(() => submitNew()); return; }
  dropNR();
  if (!again && e === 'dup' && (res.what || res.at) === 'name_pass') { await submitNew(true); return; } // 名＋パスが重なった時だけ新しい token で1回（止め3：URL の重なり＝前に送った部屋がある＝送り直さない）
  f.msg = { text: e === 'range' && res.key ? ruleKeyErr(res.key) : errText(res, 'create') }; renderFormMsg();
}

/* ［自分を L にする］＝league_owner_set（持ち主・入り直し10分＝mj_reauth は印を残してログインし直し） */
let ownBusy = false;
async function ownerSet(rid, lid) {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  if (ownBusy) return;
  const P = loadP(rid);
  let p = P.owner[lid];
  if (!p) { p = { op_id: uuid(), op: { op: 'league_owner_set', league_id: lid } }; P.owner[lid] = p; saveP(rid, P); }
  ownBusy = true; listMsg = null;
  for (const b of $('vList').querySelectorAll('[data-own]')) b.disabled = true;
  const res = await rpc('mj_write', { p_room_id: rid, p_op_id: p.op_id, p_ops: [p.op] }, uid);
  ownBusy = false;
  await afterWrite(res, rid, 'owner', lid);
}

/* 返しを受ける（定め §1 の表）。印＝KEEP は残す・他は消す */
async function afterWrite(res, rid, kind, lid) {
  const inForm = kind !== 'owner';
  const again = () => (kind === 'owner' ? ownerSet(rid, lid) : submit());
  const say = (m) => { if (inForm && form) { form.msg = m; renderFormMsg(); } else { listMsg = m; renderList(); } };
  if (res && res.ok === true) {
    // A24②：作れたら一覧に戻らず、そのリーグの対局の頁へ（印を消す前に league_id を取る）
    const pc = kind === 'create' ? loadP(rid).create : null;
    const made = pc && pc.op ? pc.op.league_id : null;
    dropP(rid, kind, lid);
    if (kind === 'create') dropNRof(rid);
    if (made) { form = null; location.href = 'taikyoku.html?room=' + encodeURIComponent(rid) + '&league=' + encodeURIComponent(made); return; }
    const k = await readOne(rid);
    form = null; listMsg = k === 'ok' || k === 'gone' ? null : { text: errText({ err: k }), reread: true };
    renderList(); return;
  }
  const e = (res && res.err) || 'net', at = res && (res.at || res.what);
  if (keepId(e)) {
    say({ text: errText(res, 'league'), again: e === 'internal' ? null : again });
    if (LOGIN.has(e)) relogin(again);
    return;
  }
  dropP(rid, kind, lid);
  if (kind === 'create') dropNRof(rid);
  const text = errText(res, 'league');
  if (e === 'gone') { dropRoom(rid); form = null; listMsg = { text }; renderList(); return; }
  if (e === 'conflict' && kind === 'save') { await conflictReopen(rid, lid); return; }
  if (e === 'bad' && (at === 'closed' || at === 'league' || at === 'league_id')) {
    await readOne(rid);
    form = null; listMsg = { text }; renderList(); return;
  }
  let t = text;
  if (e === 'bad' && (at === 'rules' || at === 'rules_alt' || at === 'rules_alt2') && res.key) t = ruleKeyErr(res.key);
  say({ text: t });
}
/* ── 5x［リーグを消す］（5x_sadame v2 §4・§5・§10）──
 * 開ける＝L（l===true）だけ。一覧の行の右端［削除］→行の下に確かめ（12-04 夜・設定の頁には置かない）（倉庫は league_delete 1つだけの組なら閉じた部屋でも通す）。
 * 送り＝mj_write へ直に league_delete 1つ。op_id は確かめを開いた時に1つ（送り直しは同じ op_id）。
 * ok か bad at league／league_id（もう消えている）＝一覧へ戻ってその部屋を読み直す・他の誤りは字を出して確かめに残る（もう一度押せる） */
let ldel = null; // { rid, lid, op_id, msg, busy }
const DEL_Q = 'リーグを消すと、入っていた人も誰も開けなくなります。消したリーグは戻せません。このリーグの半荘は全員の戦績から消えます。';
function delAskHtml() {
  const b = ldel && ldel.busy;
  return '<p class="setsumei" id="lDelQ">' + esc(DEL_Q) + '</p>' +
    '<button class="btn btn-aka" type="button" id="lDelGo"' + (b ? ' disabled aria-busy="true"' : '') + '>リーグを消す</button>' +
    '<button class="btn btn-line" type="button" id="lDelNo"' + (b ? ' disabled' : '') + '>やめる</button>' +
    (ldel && ldel.msg ? '<p class="err" id="lDelMsg">' + esc(ldel.msg) + '</p>' : '');
}
function delRender() { renderList(); }
function openDel(rid, lid) { ldel = { rid, lid, op_id: uuid(), msg: null, busy: false }; delRender(); }
function wireDel(root) {
  const go = root.querySelector('#lDelGo'), no = root.querySelector('#lDelNo');
  if (go) go.onclick = () => sendDel();
  if (no) no.onclick = () => { if (ldel && ldel.busy) return; ldel = null; delRender(); };
}
async function sendDel() {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const d = ldel;
  if (!d || d.busy) return;
  d.busy = true; d.msg = null; delRender();
  const res = await rpc('mj_write', { p_room_id: d.rid, p_op_id: d.op_id, p_ops: [{ op: 'league_delete', league_id: d.lid }] }, uid);
  d.busy = false;
  if (ldel !== d) return;
  const ok = res && res.ok === true;
  const e = (res && res.err) || 'net', at = res && (res.at || res.what);
  if (ok || (e === 'bad' && (at === 'league' || at === 'league_id'))) {
    ldel = null; form = null; listMsg = null;
    const k = await readOne(d.rid);
    if (k !== 'ok' && k !== 'gone') listMsg = { text: errText({ err: k }), reread: true };
    renderList(); return;
  }
  if (e === 'gone') { ldel = null; dropRoom(d.rid); form = null; listMsg = { text: errText(res, 'league') }; renderList(); return; }
  d.msg = errText(res, 'league_delete');
  delRender();
  if (LOGIN.has(e)) relogin(() => sendDel());
}

/* conflict＝読み直して新しい中身で開き直す／読めなければ［読み直す］（読めるまで［保存］は押せない） */
async function conflictReopen(rid, lid) {
  const k = await readOne(rid);
  const lg = k === 'ok' ? curLeague(rid, lid) : null;
  if (k === 'ok' && lg && !lg.voided) {
    openEdit(rid, lid);
    form.msg = { text: errText({ err: 'conflict' }, 'league') }; renderFormMsg(); return;
  }
  if (k === 'ok' || k === 'gone') { form = null; listMsg = { text: errText({ err: 'bad', at: 'league' }, 'league') }; renderList(); return; }
  if (!form) return;
  form.stale = true;
  form.msg = { text: '他の人が先に変えました。読み直せませんでした。', reread: true, rereadFn: () => conflictReopen(rid, lid) };
  renderFormMsg();
}

/* ── ログイン ── */
function relogin(next) {
  showLogin((u) => {
    const same = me && u && u.id === me.id;
    me = u;
    if (same) next(); else start(u);
  });
}
/* UNSENT-OWNER-B1：案内から元の人で戻った時。画面を見て決める＝打った物（作る頁・名前の直し・消す確かめ）が在る間は一覧を作り直さない */
function keepNames() {
  for (const box of $('vList').querySelectorAll('[data-names]')) {
    const x = rooms.get(box.dataset.names), i = box.querySelector('[data-rnin]');
    if (i && x && x.redit && x.redit.kind === 'rename' && x.redit.mid === i.dataset.rnin && i.value !== i.defaultValue) x.redit.val = i.value; // 打った時だけ（触っていない欄は読んだ名に従う）
  }
}
async function pageBack() {
  if (!$('vForm').hidden) return;
  if (![...rooms.values()].some((x) => x.redit) && !(ldel && rooms.has(ldel.rid))) { loadAll(); return; }
  const seq = loadSeq;
  await Promise.all([...rooms].filter(([, x]) => x.err).map(([rid]) => readOne(rid)));
  if (seq !== loadSeq || !$('vForm').hidden) return; // 待つ間に一覧を作り直した・作る頁へ移った
  keepNames();
  renderList();
}
function start(user) {
  me = user;
  form = null;
  ownerPage({ as: me.id, relogin, txt: OWNER_TXT, back: pageBack });
  loadAll();
}

/* 作る頁の配線（頁の箱は1回だけ作る） */
$('fRank').onclick = (e) => { const b = e.target.closest('button[data-rank]'); if (!b) return; form.rank = b.dataset.rank; renderRank(); };
$('fAlt').onclick = (e) => {
  const b = e.target.closest('button'); if (!b || !form || !form.others || b.closest('.kp')) return; // 鍵盤の鍵は描き直さない
  readOthers();
  if (b.dataset.aon) { const a = form.others[b.dataset.aon]; if (a) a.on = !a.on; }
  else if (b.dataset.aopen) { const o = form.aOpen; o.has(b.dataset.aopen) ? o.delete(b.dataset.aopen) : o.add(b.dataset.aopen); }
  renderOthers();
};
$('fGo').onclick = submit;
$('fAgain').onclick = () => { if (form && form.msg && form.msg.again) form.msg.again(); };
$('fReread').onclick = () => { if (form && form.msg && form.msg.rereadFn) form.msg.rereadFn(); };
$('btnLoginOpen').onclick = () => showLogin(start);

only = new URLSearchParams(location.search).get('room') || null;
// 2b：ログインの箱は「ログインしていない」と決まった時だけ出す
needLogin(start, () => show('vLogin')).catch((e) => { $('vList').hidden = false; $('vList').innerHTML = '<p class="err">読み込めませんでした。電波を確かめて、頁を読み直してください。</p>'; console.warn('[mj load]', e); });
