/* gamen-home.mjs — ホーム（絵 mahjong_home_v154 ①・設計図 §2 ホーム）
 * 続きの部屋＝この端末でこの人が一番新しく入った部屋を紺のカードで1枚（名前・日・半荘n回目まで・n人・［対局に戻る ›］）。
 * 日・回・人は端末の写し（mj-room:<uid>:<room_id>）の一番新しい卓から出す＝無ければその行は出さない。
 * A11（司さん 11-23「前のが残るのが原因やろ」）：終えた対局は出さない＝控えの並びで終えていない一番新しい部屋を出す（無ければカードを出さない）。
 *   終えた＝部屋を終えた（closed）か、写しの開催が在って pickSession が null（部屋を開いた時に新しい開催を作る判じと同じ）。
 * A15g（a15g_sadame v1.1・司さん 11-23「なんのためのアドレスとパスワードで管理しとんど」）：続きの部屋は倉庫の mj_my_rooms(p_open:true) を全部（上限なし）・新しく動いた順に縦に並べる。
 *   頭にはこの端末で送っていない部屋（倉庫の行に無い物）を足す。読めない・8秒で返らない時だけ端末の控え（A11 の判じ）＋帯。
 *   消した部屋（A6＝控えの行に deleted_at か gone:true）は頭足しと控えでは出さない。倉庫が返した行は出して印を外す（印が古い）。
 * A27（a27_sadame v1.1・司さん 11-26「ホームにこんなんいらん」）：消した部屋の帯はホームに出さない。
 * A6（a6_sadame v1.4.3 §2）の消した一覧 mj_my_rooms(p_deleted) は印を合わせるだけ（js/heya-modosu.mjs applyDel）。印が変わればカードも描き直す。
 * A28（a28_sadame v1.1・司さん 11-29「消せんやないかぼけ」）：持ち主のカードの右上に［消す］→そのカードの中で確かめ→ mj_write room_delete（部屋の頁と同じ印 mj-pending-delete・送り直しは同じ op_id）。
 *   通ったらカードを出さない（帯も字も出さない）。消した部屋は戻せない（A28 (b)＝戻す所はどこにも無い）。
 *   §2.1：読みごとに始めの時刻 t0 を持ち、t0 より新しい消した印の部屋は、その読みが返しても出さず印も外さない（遅れて返った古い一覧で戻さない）。この頁で消した部屋（doneNow）も同じ。
 * A32（a32_sadame v1.1・司さん 11-29「消す押したらすぐ消せやぼけ」）：確かめの［消す］でその場でカードを出さない・送りは裏・電波やログイン切れは黙って印を残し開いた時と online で送り直す（途中の字・［もう一度］・ログインは出さない）。
 */
import { currentUser, showLogin, logout, myRooms, patchRoom, forgetRoom, rpc, errText, uuid, esc, $, sb, roomLabel, afterLogin, otherHere } from './gamen-core.mjs';
import { pageKey } from '../lib/list-safe.mjs'; // ONEBAD N6
import { lgNameOfRoom } from '../lib/lg-room-name.mjs'; // LGSHARE
import { applyDel } from './heya-modosu.mjs';
import * as LgOut from '../lib/league-out.mjs'; // LEAGUE-SHUURYOU §5：この端末に残ったリーグの送れていない点の帯（league.html と同じ部品） // 消した一覧の印合わせ（帯は出さない）
import { cardCounts, migrateState, gateText, roomEnded } from '../lib/room-state.mjs';
import { permState, getPos, nearErr, HOME_GAP_MS } from '../lib/near.mjs'; // NEARBY v3.6
{ const a = document.getElementById('hRireki'); if (a) a.href = '/senseki.html?rireki=1'; } // HOMEHIST-B §1：html には ? を書かない（sw の試験）

const md = (d) => (d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : '');

function copyOf(uid, rid) {
  let st = null;
  try { st = JSON.parse(localStorage.getItem('mj-room:' + uid + ':' + rid) || 'null'); } catch { st = null; }
  if (!st || typeof st !== 'object' || !Array.isArray(st.tables)) return null;
  return migrateState(st); // ★ここでは保存しない★
}
/* この端末にまだ倉庫へ上がっていない物が在るか（並び・部屋を終える送りの印・写しが唯一の元）＝在る部屋は終えたと見ない（開けば送りが続く） */
function unsent(uid, rid, m) {
  let out = null, pc = null;
  try { out = JSON.parse(localStorage.getItem('mj-outbox:' + uid + ':' + rid) || '[]'); pc = localStorage.getItem('mj-pending-close:' + uid + ':' + rid); } catch { return true; }
  return (Array.isArray(out) && out.length > 0) || !Array.isArray(out) || !!pc || !!(m && m.st && m.st.needs_upload);
}
/* A11 §2：終えた対局か（読めない・門で止まった写し・送っていない物が在る部屋は終えたと見ない＝今まで通り出す） */
function finished(uid, r) {
  const m = copyOf(uid, r.room_id);
  if (unsent(uid, r.room_id, m)) return false;
  if (r.closed === true) return true;
  if (!m || m.gate.mode !== 'ok') return false;
  return roomEnded(m.st);
}
function lastTable(uid, rid) {
  let st = null;
  try { st = JSON.parse(localStorage.getItem('mj-room:' + uid + ':' + rid) || 'null'); } catch { st = null; }
  if (!st || !Array.isArray(st.tables) || !st.tables.length) return null;
  const m = migrateState(st); // 古い形の写しも読む（★ここでは保存しない＝直して保存するのは部屋を開いた時だけ・並びと一緒に★）
  if (m.gate.mode !== 'ok') return { gate: m.gate }; // ③-0 の門：ok でない部屋は表を出さず帯だけ
  return cardCounts(m.st); // A15g §2＝a15_sadame §1.3 そのまま（倉庫の行と同じ数）
}

const PAGE = 50;
const WAIT_MS = 8000; // 1頁の返しをこれだけ待って来なければ控えで出す（後から全部読めたら替える）
const delRow = (x) => !!x.deleted_at || x.gone === true; // A6 の門
const nameOf = roomLabel; // 名の無い部屋・部屋なしの置き名＝do the math（gamen-core）
/* LGSHARE（12-13 司さん）：隠れたリーグの部屋はリーグの名で出す（「リーグ名 ebdb1」を出さない）。lx＝控えの行（token を持つ時がある） */
const cardName = (uid, r, lx) => lgNameOfRoom(uid, { room_id: r.room_id, name: r.name, token: (lx && lx.token) || r.token }) || nameOf(r);
/* LGSHARE-DB（lgshare_db_sadame v1.1 §3 S1）：倉庫の行に lg_name の鍵が在れば★倉庫を正★（null でも控えへ落ちない＝どの端末でも同じ）。鍵の無い古い倉庫だけ控え */
const dbName = (uid, r, lx) => (Object.prototype.hasOwnProperty.call(r, 'lg_name') ? (typeof r.lg_name === 'string' && r.lg_name.trim() ? r.lg_name.trim() : nameOf(r)) : cardName(uid, r, lx));
// ── A28 ［消す］（a28_sadame v1.1 §2）＋ A32（a32_sadame v1.1・司さん 11-29「消す押したらすぐ消せやぼけ」）──
// 確かめの［消す］で印（mj-pending-delete＝部屋の頁と同じ印・送り直しは同じ op_id）を書いたら★その場でカードを出さない★。送りは裏で。
// 電波・倉庫の不調・ログイン切れ（net・offline・busy・server・internal・mj_session・mj_reauth・返し無し）は★字も釦もログインも出さず★印を残す＝
// 次にホームを開いた時と online で同じ op_id で送り直す（§3・時計で回さない）。ok／gone で印・並び・終える印を消して deleted_at。
// 本当に断られた（mj_role・full・bad ほか＝同じ op_id でも同じ返し）時だけ印を消してカードを戻し、短い字を1行。
const PDEL = (uid, rid) => 'mj-pending-delete:' + uid + ':' + rid;
const PDEL_P = (uid) => 'mj-pending-delete:' + uid + ':';
const OUTB = (uid, rid) => 'mj-outbox:' + uid + ':' + rid;
const ui = new Map(); // room_id → {open（確かめを開いた）, msg}＝描き直しても残す・カードが無くなったら捨てる
const doneNow = new Set(); // この頁で消した部屋＝どの読みが返しても出さない（§2.1）
const inflight = new Set(); // uid:rid＝この頁で返し待ちの消す送り（同じ部屋を2本同時に送らない）
const KEEP_DEL = new Set(['net', 'offline', 'busy', 'server', 'internal', 'mj_session', 'mj_reauth']); // A32 §2：印を残して黙る返し
let curUid = null; // 今描いている人
const H_FIRST = 3;
let showAll = false; // ［ほか n 部屋］を押した後はこの頁の間は全部
let repaint = () => {}; // 読み直さずに今の行で描き直す
function pdelOf(uid, rid) { try { return localStorage.getItem(PDEL(uid, rid)); } catch { return null; } }
const hideDel = (uid, rid) => !!(uid && pdelOf(uid, rid)); // A32 §1.2：印が在る部屋はカードを出さない（cardsOf の3つの道すべて）
function unsentN(uid, rid) {
  try { const a = JSON.parse(localStorage.getItem(OUTB(uid, rid)) || '[]'); return Array.isArray(a) ? a.length : 0; } catch { return 0; }
}
/* カードの下の確かめ・字。own＝持ち主（［消す］を出す）。lv＝持ち主でないと分かる shared の部屋（［出る］を出す・RULEKESU §2）＝{ kan } か null */
function xHtml(rid, name, own, lv) {
  const uid = curUid;
  const s = ui.get(rid) || {};
  const ar = ' data-rid="' + esc(rid) + '"';
  const lOpen = !!lv && !own && (s.lopen || !!pleaveOf(uid, rid)); // 出たかもの印が在る＝確かめを開いたまま（押し直せる）
  const top = own && !s.open ? '<button class="h-x" type="button" data-x="ask"' + ar + '>消す</button>' :
    lv && !own && !lOpen ? '<button class="h-x" type="button" data-x="lask"' + ar + '>出る</button>' : '';
  let h = '';
  if (lOpen) {
    h += '<p class="setsumei h-xq-t">出ると、この部屋はホームから消えます。あなたの戦績は残ります。</p>' +
      (lv.kan ? '<p class="setsumei h-xq-k">あなたは部屋の持ち主ではなくなります。入り直しても戻りません。</p>' : '') +
      '<div class="h-xq-b"><button class="btn btn-aka-line" type="button" data-x="lgo"' + ar + (s.busy ? ' disabled aria-busy="true"' : '') + '>出る</button>' +
      '<button class="btn btn-line" type="button" data-x="lno"' + ar + (s.busy ? ' disabled' : '') + '>やめる</button></div>';
  }
  if (s.open && own) {
    const n = unsentN(uid, rid), cp = copyOf(uid, rid);
    h += '<p class="setsumei h-xq-t"><b>「' + esc(name) + '」を消しますか？</b> 全員が開けなくなり、戻せません。この部屋の半荘は全員の戦績から消えます。</p>' +
      (n || (cp && cp.st && cp.st.needs_upload) ? '<p class="setsumei h-xq-n">この端末で入れて、まだ保存されていない点も消えます。</p>' : '') + // SETSUMEI v3 N3
      '<div class="h-xq-b"><button class="btn btn-aka" type="button" data-x="go"' + ar + '>消す</button>' +
      '<button class="btn btn-line" type="button" data-x="no"' + ar + '>やめる</button></div>';
  }
  if (s.msg) h += '<p class="err h-xq-e">' + esc(s.msg) + '</p>';
  return top + (h ? '<div class="h-xq">' + h + '</div>' : '');
}
/* §1：確かめの［消す］＝印を書く→カードを消す→裏で送る。印を書けない＝送らずカードに字（§1.1） */
function goDel(uid, rid) {
  if (!uid) return;
  if (!pdelOf(uid, rid)) {
    try { localStorage.setItem(PDEL(uid, rid), uuid()); } catch { /* 下で読めなければ書けていない */ }
    if (!pdelOf(uid, rid)) { ui.set(rid, { open: false, msg: 'この端末に書けないため消せません' }); repaint(); return; }
  }
  ui.delete(rid); repaint();
  sendDel(uid, rid);
}
/* §2：送りと返し（§1・§3 の両方から）。印が無い＝送らない */
async function sendDel(uid, rid) {
  const key = uid + ':' + rid;
  if (!uid || inflight.has(key)) return;
  const op = pdelOf(uid, rid);
  if (!op) return;
  inflight.add(key);
  let r0 = null;
  try { r0 = await rpc('mj_write', { p_room_id: rid, p_op_id: op, p_ops: [{ op: 'room_delete' }] }, uid); } catch { r0 = null; } finally { inflight.delete(key); }
  const res = r0 && typeof r0 === 'object' ? r0 : {};
  const e = res.err;
  const mine = curUid === uid; // 人が替わった＝印と控えはその人の物を直す・字は出さない
  const drop = () => { try { localStorage.removeItem(PDEL(uid, rid)); } catch { /* 次の ok か gone で消す */ } };
  if (res.ok === true || e === 'gone') { // gone＝もう消えている（前の返りが切れた）＝印が在るので通ったと見る（部屋の頁と同じ）
    drop();
    try { localStorage.removeItem(OUTB(uid, rid)); localStorage.removeItem('mj-pending-close:' + uid + ':' + rid); } catch { /* 消せなくてもカードは deleted_at で出さない */ }
    patchRoom(uid, rid, { deleted_at: new Date().toISOString(), gone: false });
    if (mine) { doneNow.add(rid); ui.delete(rid); repaint(); }
    return;
  }
  if (res.ok !== false || e === undefined || e === null || KEEP_DEL.has(e)) return; // §2：印を残して黙る（カードは出さないまま）
  drop();
  if (e === 'mj_role') patchRoom(uid, rid, { not_owner: true }); // 持ち主でない＝［消す］を外して戻す
  if (mine) { ui.set(rid, { open: false, msg: errText(res, 'delete') }); repaint(); } // 本当に断られた＝カードを戻して短い字
}
/* §3：この人の印を全部送り直す（ホームを開いた時・online） */
function resendAll(uid) {
  if (!uid) return;
  const p = PDEL_P(uid), rids = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(p) && k.length > p.length) rids.push(k.slice(p.length)); } } catch { return; }
  for (const rid of rids) sendDel(uid, rid);
}
window.addEventListener('online', () => resendAll(curUid));

// ── RULEKESU §2（12-06 司さん「ルールにいちいち消すも出るもいらんやろが」）：持ち主でない人の［出る］＝ルールの頁の F7 の出るをホームのカードへ ──
// 印 mj-pending-leave＝「出たかも（答えが分からない）」だけ（op_id には使わない＝押すたびに新しい op_id・F7 v4 M1）。部屋の頁と同じ鍵
const PLEAVE = (uid, rid) => 'mj-pending-leave:' + uid + ':' + rid;
function pleaveOf(uid, rid) { try { return localStorage.getItem(PLEAVE(uid, rid)); } catch { return null; } }
const dropPleave = (uid, rid) => { try { localStorage.removeItem(PLEAVE(uid, rid)); } catch { /* 残っても確かめが開いたままなだけ */ } };
const KEEP_LEAVE = new Set(['net', 'offline', 'busy', 'server', 'internal']); // 答えが分からない＝印を残す
const inflightL = new Set();
/* 門（押した時に引く）：この端末にしか無い点が在る部屋は出さない（出ると端末の写しと並びを消す＝点が消える） */
function leaveGate(uid, rid) {
  let raw = null, synced = null;
  try { raw = localStorage.getItem('mj-room:' + uid + ':' + rid); synced = localStorage.getItem('mj-synced:' + uid + ':' + rid); } catch { return 'この端末に書けないため出られません。'; }
  let pc = null; try { pc = localStorage.getItem('mj-pending-close:' + uid + ':' + rid); } catch { pc = 'x'; }
  if (pc) return '部屋を終える途中です。部屋を開いて終えてください。';
  const m = raw ? copyOf(uid, rid) : null;
  const UNSENT = 'この端末の点がまだ保存されていません。部屋を開いて、保存されてから出てください。';
  if (raw && (!m || m.gate.mode !== 'ok')) return UNSENT; // 写しが在るのに読めない＝在ると見る
  if (unsent(uid, rid, m)) return UNSENT;
  if (raw && !synced && m && ((m.st.members || []).length || (m.st.sessions || []).length)) return UNSENT; // gamen-room.mjs の 2d の判じと同じ（倉庫から読んだ印が無い写し＝端末だけの物）
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '電波がつながってから出られます。';
  return null;
}
async function goLeave(uid, rid) {
  const key = uid + ':' + rid;
  if (!uid || inflightL.has(key)) return;
  const say = (msg) => { if (curUid === uid) { ui.set(rid, { lopen: true, msg }); repaint(); } };
  const g = leaveGate(uid, rid);
  if (g) return say(g);
  try { localStorage.setItem(PLEAVE(uid, rid), '1'); } catch { /* 下で読めなければ書けていない */ }
  if (!pleaveOf(uid, rid)) return say('この端末に書けないため出られません。');
  inflightL.add(key);
  ui.set(rid, { lopen: true, busy: true }); repaint();
  let r0 = null;
  try { r0 = await rpc('mj_write', { p_room_id: rid, p_op_id: uuid(), p_ops: [{ op: 'room_leave' }] }, uid); } catch { r0 = null; } finally { inflightL.delete(key); }
  const res = r0 && typeof r0 === 'object' ? r0 : {};
  const e = res.err, mine = curUid === uid;
  if (mine) ui.set(rid, { lopen: true });
  if (res.ok === true || e === 'gone') { // 出た（gone＝もう出ている・前の返りが切れた）＝この部屋の端末の鍵を消す（部屋の頁の leaveDone と同じ）
    for (const k of ['mj-room:', 'mj-outbox:', 'mj-pending-close:', 'mj-pending-delete:', 'mj-synced:', 'mj-seats:', 'mj-pending-leave:']) { try { localStorage.removeItem(k + uid + ':' + rid); } catch { /* 控えが無ければホームに出ない */ } }
    try { forgetRoom(uid, rid); } catch { /* 倉庫の mj_my_rooms にはもう居ない */ }
    if (mine) { ui.delete(rid); doneNow.add(rid); repaint(); }
    return;
  }
  if (res.ok !== false || !e || KEEP_LEAVE.has(e)) return say(e === 'busy' ? '混んでいます。少し待ってもう一度押してください。' : 'つながりませんでした。電波を確かめてもう一度押してください。'); // 印は残す（出たかも）
  dropPleave(uid, rid); // 答えが決まった（出ていない）
  if (e === 'mj_session' || e === 'mj_reauth') { if (mine) { ui.delete(rid); repaint(); showLogin(() => draw()); } return; }
  say(errText(res, 'room') || '出られませんでした。');
}
/* 3y（12-02 触り P3）：［消す］の確かめを開いた・カードを消した直後は並びが動く＝続けて押した2度目が隣の［対局に戻る］や［消す］に当たる。
   その間（QUIET ms）だけ、カードのリンクと上の［消す］の押しを捨てる。確かめの［消す］［やめる］は捨てない（開いてすぐ押してよい） */
const QUIET = 400;
let quietTo = 0, quietSel = '';
/* HOMEDBL（SIM-ZEN G1）：［消す］［出る］を決めた直後（カードが消える）・［ほか n 部屋］の直後（カードが指の下へ出る）＝2度目が一覧の外のタイル（戦績・対局）や出てきたカードのリンクに当たって頁が移り、消す送りも切れた。
   その間（QUIET ms）だけ、頁の中のリンク・釦の押しを捨てる（一覧の中の 3y の捨てと別に・頁全体で先に見る）。
   確かめの［消す］［出る］［やめる］（data-x go/lgo/no/lno）は捨てない＝3y と同じ。返りが切れて確かめが開いたままの時、すぐの押し直しを捨てない（同じ釦の2度押しは inflightL・印で止まる）。
   ただし捨てないのは今決めた部屋（quietRid）の確かめだけ＝確かめが2つ開いている時、A の［消す］の2度目が指の下へ来た B の［消す］に当たって B まで消さない（HOMEDBL 本番前 止め1） */
let quietOut = 0, quietRid = '';
const KEEP_X = 'button[data-x="go"], button[data-x="lgo"], button[data-x="no"], button[data-x="lno"]';
document.addEventListener('click', (ev) => { if (performance.now() < quietOut && ev.target instanceof Element && ev.target.closest('a, button') && (ev.target.closest(KEEP_X) || {}).dataset?.rid !== quietRid) { ev.preventDefault(); ev.stopPropagation(); } }, true);
function onBox(ev) {
  if (quietSel && performance.now() < quietTo && ev.target.closest(quietSel)) { ev.preventDefault(); return; } // 3y
  if (ev.target.closest('button[data-more]')) { ev.preventDefault(); showAll = true; repaint(); quietOut = performance.now() + QUIET; quietRid = ''; return; }
  const b = ev.target.closest('button[data-x]');
  if (!b || b.disabled || !curUid) return;
  ev.preventDefault();
  const rid = b.dataset.rid, k = b.dataset.x;
  if (performance.now() < quietOut && rid !== quietRid) return; // HOMEDBL 止め1：決めた直後は他の部屋の釦を動かさない
  if (k === 'ask') { ui.set(rid, { open: true }); repaint(); quietTo = performance.now() + QUIET; quietSel = 'a.h-cont'; }
  else if (k === 'lask') { ui.set(rid, { lopen: true }); repaint(); quietSel = 'a.h-cont'; quietTo = performance.now() + QUIET; }
  else if (k === 'lno') { if ((ui.get(rid) || {}).busy) return; dropPleave(curUid, rid); ui.delete(rid); repaint(); }
  else if (k === 'lgo') { goLeave(curUid, rid); quietSel = 'a.h-cont, .h-x'; quietTo = performance.now() + QUIET; }
  else if (k === 'no') { ui.delete(rid); repaint(); }
  else if (k === 'go') { goDel(curUid, rid); quietTo = performance.now() + QUIET; quietSel = 'a.h-cont, .h-x'; }
  if (k === 'go' || k === 'lgo') { quietOut = performance.now() + QUIET; quietRid = rid; } // HOMEDBL
}

const card = (rid, name, m, gate, own, lv) => '<div class="h-card' + (own ? ' h-own' : '') + '" data-rid="' + esc(rid) + '"><a class="h-cont" href="/taikyoku.html?room=' + encodeURIComponent(rid) + '" data-rid="' + esc(rid) + '"><span class="h-txt"><span class="h-r">' + esc(name) + '</span>' +
  (m ? '<span class="h-m">' + esc(m) + '</span>' : '') + (gate ? '<span class="h-m h-gate">' + esc(gateText(gate)) + '</span>' : '') + '</span><span class="h-go">再開</span></a>' + xHtml(rid, name, own, lv) + '</div>';
/* 端末の写しから（倉庫の行が無いカード）＝今までの字のまま */
function localCard(uid, r) {
  const lt = lastTable(uid, r.room_id);
  const v = lt && !lt.gate ? lt : null;
  const lv = r.kind !== 'solo' && r.not_owner === true ? { kan: r.role === 'kan' } : null; // RULEKESU §2 止め2：控えは not_owner が在る時だけ「持ち主でない」と分かる
  return card(r.room_id, cardName(uid, r, r), v ? countsText(v) : '', lt && lt.gate, r.owner === true && !r.not_owner, lv);
}
/* 倉庫の行から（a15_sadame §1.3 の last_date・hanchan_n・member_n） */
const countsText = (r) => [md(typeof r.last_date === 'string' ? r.last_date : ''), r.hanchan_n > 0 ? '半荘' + r.hanchan_n + '回目まで' : '', r.member_n > 0 ? r.member_n + '人' : ''].filter(Boolean).join(' ・ ');
function dbCard(uid, r, lx) {
  const lv = r.kind !== 'solo' && r.owner === false ? { kan: r.role === 'kan' } : null; // RULEKESU §2：倉庫の行が持ち主でないと言う時だけ［出る］（倉庫の owner を控えの古い not_owner より先に見る＝持ち主に［出る］を出さない）
  return card(r.room_id, dbName(uid, r, lx), countsText(r), null, r.owner === true && !(lx && lx.not_owner), lv); // A28：倉庫の owner（mj_my_rooms）
}
/* 並べるカードの html の列。rows＝倉庫の行（null＝読めない＝控えで出す）。t0＝その読みを始めた時刻（§2.1） */
function cardsOf(uid, rows, t0) {
  const all = myRooms(uid);
  const local = all.filter((x) => x && x.room_id && !delRow(x) && !doneNow.has(x.room_id) && !hideDel(uid, x.room_id)); // A32：消す印が在る＝控え・頭足しにも出さない
  if (!rows) return local.filter((x) => !finished(uid, x)).map((x) => localCard(uid, x)); // A11 の判じのまま
  // §2.1：読みより新しい消した印（この頁で消した部屋も）＝倉庫が返していても出さない・印も外さない
  // 3z（12-02 触り）：doneNow は控えに無い部屋（他の端末で作った＝控えの行が無い）もそのまま入れる。控えの中だけで拾うと、送りが通って印を外した後に消す前の読みでカードが戻った
  const late = new Set([...doneNow, ...all.filter((x) => x && x.room_id && typeof x.deleted_at === 'string' && Date.parse(x.deleted_at) >= t0).map((x) => x.room_id)]);
  rows = rows.filter((r) => !late.has(r.room_id) && !hideDel(uid, r.room_id)); // A32：消す印が在る＝倉庫が返しても出さない（印は送りの返しで決める）
  const lx = new Map(all.filter((x) => x && x.room_id).map((x) => [x.room_id, x]));
  const ids = new Set(rows.map((r) => r.room_id));
  for (const x of myRooms(uid)) if (x && delRow(x) && ids.has(x.room_id)) patchRoom(uid, x.room_id, { gone: false, deleted_at: null }); // 倉庫が返す＝消した印は古い（§1.2）
  const head = local.filter((x) => !ids.has(x.room_id) && unsent(uid, x.room_id, copyOf(uid, x.room_id))); // 送っていない部屋（送れば倉庫の並びになる）
  return [...head.map((x) => localCard(uid, x)), ...rows.map((r) => dbCard(uid, r, lx.get(r.room_id)))];
}
/* 倉庫を before で最後まで。返し＝{ok:true, rows}｜{ok:false, err}｜null（古い読み）。onPage＝頁を頼む前に呼ぶ（時間切れの時計を回し直す） */
async function readAll(uid, seq, onPage, deleted) {
  const rows = []; let before = null;
  for (;;) {
    onPage();
    const res = await rpc('mj_my_rooms', { p_before_at: before ? before.at : null, p_before_id: before ? before.id : null, p_limit: PAGE, ...(deleted ? { p_deleted: true } : { p_open: true }) }, uid);
    if (seq !== drawSeq) return null;
    if (!res || res.ok !== true || !Array.isArray(res.rooms)) return { ok: false, err: (res && res.err) || 'net' }; // 途中の頁で読めない＝倉庫の行は捨てる（半分だけ出さない）
    for (const r of res.rooms) if (r && typeof r.room_id === 'string') rows.push(r);
    if (res.rooms.length < PAGE) return { ok: true, rows };
    before = pageKey(res.rooms[res.rooms.length - 1], deleted); // A6：消した一覧は (deleted_at, room_id) の順・ONEBAD N6：鍵が作れない＝読めなかった（白くしない）
    if (!before) return { ok: false, err: 'net' };
  }
}
function paint(list, band) {
  const box = $('tsuzuki'), b = $('hBand');
  // LGFIX v4 F6（12-06 司さん「どんだけごちゃごちゃにしたいんど」）：続きの部屋は白い1枚の一覧・題は1回・初めは新しい順に3部屋・残りは［ほか n 部屋］で開く
  const more = list.length - H_FIRST;
  box.innerHTML = list.length ? '<p class="h-conts-t">続きの部屋</p>' + list.map((h, i) => (i >= H_FIRST && !showAll ? h.replace('<div class="h-card', '<div hidden class="h-card') : h)).join('') +
    (more > 0 && !showAll ? '<button type="button" class="h-more" data-more="1">ほか ' + more + ' 部屋</button>' : '') : '';
  box.hidden = !list.length;
  b.hidden = !band;
  box.onclick = onBox;
  const shown = new Set([...box.querySelectorAll('.h-card')].map((c) => c.dataset.rid));
  for (const [rid, s] of ui) if (!shown.has(rid) && !s.busy) ui.delete(rid); // カードが無くなった＝確かめ・字を捨てる
}

/* LEAGUE-SHUURYOU §5（v5 止め2・v5.1 止め4）：この端末に残ったリーグの並び＝リーグごとに赤い帯・［開く］（rid が分かる時）・［この端末の分を捨てる］（終えた・取り消した・先頭が止まった時だけ）。読みを待たずに出す */
let outAsk = null;
function paintOut(uid) {
  const box = $('hLgOut');
  if (!box) return;
  const items = uid ? LgOut.scan(uid, localStorage) : [];
  if (outAsk && !items.some((it) => it.lid === outAsk && it.canDrop)) outAsk = null;
  box.innerHTML = items.map((it) => LgOut.bandHtml(it, esc, outAsk)).join('');
  for (const b of box.querySelectorAll('[data-lgdrop]')) b.onclick = () => { outAsk = b.dataset.lgdrop; paintOut(uid); };
  for (const b of box.querySelectorAll('[data-lgno]')) b.onclick = () => { outAsk = null; paintOut(uid); };
  for (const b of box.querySelectorAll('[data-lgdrop2]')) b.onclick = () => { LgOut.drop(uid, b.dataset.lgdrop2, localStorage); outAsk = null; paintOut(uid); };
}

/* NEARBY v3.6 §1・§2：近くの対局（続きの部屋の上）。場所は端末に置かない。
 * granted＝ホームを開いた時に1回引く（描き直しでは引かない・前の引きから60秒は引かない）／denied＝何も出さない／prompt・不明＝［近くの対局］（押した時に訊く）。
 * 行＝部屋名＋持ち主の名（無ければ出さない）＋［入る］（パスだけ打つ画面へ）。無い時は何も出さない。 */
let nearAt = 0, nearSeq = 0, nearUid = null, nearRows = null, nearMsg = '', nearAsk = false, nearBusy = false;
const nearRowHtml = (r) => '<div class="h-card"><a class="h-cont" href="/taikyoku.html?near=' + encodeURIComponent(r.room_no) + '&nn=' + encodeURIComponent(r.name) + '"><span class="h-txt"><span class="h-r">' + esc(r.name) + '</span>' +
  (r.owner_name ? '<span class="h-m nm5" title="' + esc(r.owner_name) + '">' + esc(r.owner_name) + '</span>' : '') + '</span><span class="h-go">入る</span></a></div>';
function nearPaint() {
  const box = $('hNear');
  if (!box) return;
  const rows = nearUid && Array.isArray(nearRows) ? nearRows : [];
  const ask = nearUid && nearAsk && !rows.length;
  let h = rows.length ? '<p class="h-conts-t">近くの対局</p>' + rows.map(nearRowHtml).join('') : '';
  if (ask) h += '<button type="button" class="h-more" id="hNearAsk"' + (nearBusy ? ' disabled aria-busy="true"' : '') + '>近くの対局</button>';
  if (nearUid && nearMsg) h += '<p class="err h-near-e">' + esc(nearMsg) + '</p>';
  box.innerHTML = h;
  box.hidden = !h;
  if ($('hNearAsk')) $('hNearAsk').onclick = () => nearPull(nearUid, true);
}
/* 引く（ask＝人が押した続き）。返しは読みの番で古い物を捨てる */
async function nearPull(uid, ask) {
  if (!uid || nearBusy) return;
  const seq = ++nearSeq;
  nearBusy = true; nearMsg = ''; nearPaint();
  const pos = await getPos();
  if (seq !== nearSeq || uid !== nearUid) return;
  nearAt = Date.now();
  if (!pos.ok) { nearBusy = false; nearRows = null; nearMsg = ask ? nearErr(pos) : ''; nearAsk = pos.err !== 'denied'; nearPaint(); return; } // 自分で引いた（granted）時は字を出さない
  const res = await rpc('mj_near', { p_lat: pos.lat, p_lng: pos.lng }, uid);
  if (seq !== nearSeq || uid !== nearUid) return;
  nearBusy = false;
  if (res.ok && Array.isArray(res.rooms)) {
    nearRows = res.rooms.filter((r) => r && typeof r.room_no === 'string' && typeof r.name === 'string' && r.name).slice(0, 5);
    nearAsk = false; nearMsg = ''; nearPaint(); return;
  }
  nearRows = null;
  if (res.err === 'mj_session') { nearMsg = ''; nearPaint(); return; } // ホームのログイン切れは今の読み（draw）が出す
  nearMsg = ask ? (nearErr(res) || errText(res)) : '';
  nearPaint();
}
async function nearStart(uid) {
  if (uid !== nearUid) { nearUid = uid; nearRows = null; nearMsg = ''; nearAsk = false; nearAt = 0; nearSeq++; nearBusy = false; }
  if (!uid) { nearPaint(); return; }
  const st = await permState();
  if (uid !== nearUid) return;
  if (st === 'denied') { nearRows = null; nearAsk = false; nearPaint(); return; }
  if (st === 'granted') { nearAsk = false; if (Date.now() - nearAt >= HOME_GAP_MS) nearPull(uid, false); else nearPaint(); return; }
  nearAsk = true; nearPaint(); // prompt・不明＝自動で訊かない
}

/* UNSENT-OWNER-B3：1回の頁の読み込みは1人の物。別のタブで人が替わったら頁ごと読み直す（前の人のカード・確かめ・覚えを1つも残さない）。
 * 読み直すまでの押しは、描いた人（curUid）と端末の人を比べて断る＝釦もリンクもここ1か所で（押した先の書きより先に動く capture） */
let pageUid = null;
const OWN_MSG = 'mj-own-msg'; // 断った印（値＝断った時に描いていた人）。読み直した頁が1回だけ読む
document.addEventListener('click', (ev) => {
  const el = ev.target instanceof Element && ev.target.closest('a[href], button');
  if (!el || !curUid || !el.closest('#tsuzuki, #hLgOut, #hNear, #acct') || !otherHere(curUid)) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  try { sessionStorage.setItem(OWN_MSG, curUid); } catch { /* 字が出ないだけ */ }
  location.reload();
}, true);
let ownRead = false;
function ownMsg(uid) {
  if (ownRead) return;
  ownRead = true;
  let was = null;
  try { was = sessionStorage.getItem(OWN_MSG); sessionStorage.removeItem(OWN_MSG); } catch { /* 字が出ないだけ */ }
  if (!was || !uid || was === uid) return;
  const p = $('hOwn'), t0 = performance.now();
  p.hidden = false;
  const off = () => { if (performance.now() - t0 < 400) return; p.hidden = true; document.removeEventListener('click', off, true); }; // 2度押しの2つ目では消さない
  document.addEventListener('click', off, true);
}

let drawSeq = 0;
let drawnId; // 2b：最後に描いた人（null＝ログインしていない・undefined＝まだ描いていない）
let readFell = false; // 2b：最後の読みが届かなかった（電波）＝鍵が戻った時に描き直す
async function draw() {
  const seq = ++drawSeq;
  const u = await currentUser();
  if (seq !== drawSeq) return;
  if (u && pageUid && u.id !== pageUid) { location.reload(); return; } // curUid は前の人のまま＝頁が替わるまでの押しは上の門が断る
  if (u) pageUid = u.id;
  ownMsg(u ? u.id : null);
  drawnId = u ? u.id : null; readFell = false;
  if ((u ? u.id : null) !== curUid) { for (const [rid, s] of ui) if (!s.busy) ui.delete(rid); }
  curUid = u ? u.id : null; repaint = () => {};
  const acct = $('acct');
  if (!u) {
    acct.innerHTML = '<button class="btn-s" type="button" id="btnIn">ログイン</button>';
    $('btnIn').onclick = () => showLogin(() => draw());
    paint([], false); outAsk = null; paintOut(null); nearStart(null);
    return;
  }
  await afterLogin(u); // ID-TSUNAGU §1：名前が無いと確かめた時だけ名前の画面（決めるまで続きを描かない）
  if (seq !== drawSeq) return;
  resendAll(u.id); // A32 §3：開いた時に消す印を送り直す
  paintOut(u.id); // LEAGUE-SHUURYOU §5
  nearStart(u.id); // NEARBY v3.6
  acct.innerHTML = '<button class="btn-s" type="button" id="btnOut" title="' + esc(u.email) + '">ログアウト</button>';
  $('btnOut').onclick = async () => { await logout(); draw(); };
  $('hBandAgain').onclick = () => draw();
  // 読み直しの間は今のカードを残す（初めは空＝控えを出して後で入れ替えない）
  let timer = null, fell = false, painted = false, cardRows = null;
  const t0open = Date.now(); // §2.1：この読みより後に付いた消した印は、この読みの行で外さない
  const paintCards = (rows) => {
    painted = true; cardRows = rows;
    repaint = () => { if (seq === drawSeq) paint(cardsOf(u.id, cardRows, t0open), !cardRows); };
    repaint();
  };
  const fallback = () => { if (seq !== drawSeq || fell) return; fell = true; paintCards(null); };
  // A6：消した一覧の読みは並べて走らせる＝印を合わせるだけ（A27：帯は出さない）。読めない時は何もしない（カードは控えの印のまま）
  (async () => {
    const t0del = Date.now();
    const r = await readAll(u.id, seq, () => {}, true);
    if (!r || seq !== drawSeq || !r.ok) return;
    const changed = applyDel(u.id, r.rows, t0del, doneNow); // ★全頁読めた後だけ印を書く★（A28 §2.1：t0del より新しい印と doneNow は触らない）
    if (changed && painted) repaint(); // §2 S1：先に描いたカードを新しい印で描き直す
  })();
  const res = await readAll(u.id, seq, () => { clearTimeout(timer); timer = setTimeout(fallback, WAIT_MS); });
  clearTimeout(timer);
  if (!res || seq !== drawSeq) return;
  if (res.ok) {
    paintCards(res.rows);
    return;
  }
  if (res.err === 'mj_session') showLogin(() => draw());
  readFell = true;
  fell = false; fallback();
}

// 2b：描き直すのは人が替わった時（null⇔人・A→B）と、電波で読めなかった後に鍵が戻った時だけ（鍵の引き直しのたびに読み直さない）
sb().auth.onAuthStateChange((ev, session) => {
  const su = session && session.user && !session.user.is_anonymous ? session.user : null;
  const id = su ? su.id : null;
  if (drawnId !== undefined && id === drawnId && !(readFell && id)) return;
  if (drawnId !== undefined && id === null && drawnId !== null && ev !== 'SIGNED_OUT') return; // 鍵が一時読めないだけ（INITIAL_SESSION 等）＝端末に残っている人のまま
  draw();
});
draw();
