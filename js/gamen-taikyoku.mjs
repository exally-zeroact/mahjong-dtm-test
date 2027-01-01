/* gamen-taikyoku.mjs — 対局：ログイン→部屋を作る／入る→部屋の中（設計図 §2・§6・§3.0 G）
 * =============================================================================
 * 画面は section を出し入れするだけ（札ごと差し替えない＝今出ていない箱を触って止まる形を作らない）。
 * 入口：mj_room_create(p_op_id, p_name, p_pass, p_rules, p_secrets{url_token_hash})
 *       ＝名前もパスも null で部屋なし（kind solo・作った画面を出さずにそのまま対局）
 *       mj_room_join(p_way 'name'|'url', p_room_no null, p_key, p_pass, p_name)・番号の道 'pass' は近くの対局の［入る］だけ（NEARBY v3.6）
 * ★送り直しは同じ op_id と同じ token で★（返事が切れても部屋を2つ作らない・token が変わると mismatch）。
 */
import { needLogin, showLogin, rpc, ownerPage, otherHere, OWNER_TXT, errText, rememberRoom, patchRoom, myRooms, roomUrl, $, esc, uuid } from './gamen-core.mjs';
import { rulesOk, defaultRules, taneErr } from '../lib/rules.mjs';
import { setBack, fitBar, backTap, histBack } from './appbar.mjs'; // 4j：‹戻る と題を重ねない
import { mountRules, ruleKeyErr } from './gamen-rules.mjs';
import { pickStart } from './rules-memory.mjs';
import { newToken, tokenHash, urlEntry } from '../lib/url-token.mjs'; // urlEntry：/r/#i=（招待・ID-TSUNAGU §3）｜/r/<token>｜切れた /r/…（URLBROKEN）
import { leagueNameOf, lgNameOfRoom } from '../lib/lg-room-name.mjs'; // LGSHARE
import { sha256Hex, sharePass, shareName, shareNameSec } from '../lib/share-pass.mjs'; // LGNOROOM：部屋なしの［共有］とリーグの隠れた部屋で同じ物
import { getPos, nearErr } from '../lib/near.mjs'; // NEARBY v3.6
import { mountRoom, readRoom, readLeague, saveLeagueInfo, hasLeagueInfo, markSynced, leaveRoom } from './gamen-room.mjs'; // 静的 import（sw が先に持てる形・麻雀-計算 の相談 11-20）

const VIEWS = ['vLogin', 'vChoose', 'vRules', 'vMade', 'vUrlJoin', 'vNearJoin', 'vRoom'];
let me = null;
let rulesCtl = null; // ⑨ のルール設定（作るたびに同じ物を使う）
// A14g（tataki/a14g_sadame_v1_1.md）＝前回のルールは倉庫 mj_my_rules から。作った後は rulesCtl を残し印だけ立てる（部屋ができた画面の ‹ で戻っても read() が使える）＝次に goRules へ入った時に読み直す
let reread = false;
let readSeq = 0; // 読みの番（後から来た古い返しを捨てる）
const MEMO_MS = 5000; // 読みの切り（返らない時もボタンを押せるようにする）
let lastMade = null; // 作った直後に ‹ ルール設定 で戻っても、同じ中身なら2つ目を作らない
let makeKind = 'shared'; // 'solo'＝［対局を始める］（部屋なし）／'shared'＝［みんなで見る部屋を作る］

const BAR = {
  vLogin: { back: 'ホーム', title: '対局' },
  vChoose: { back: 'ホーム', title: '対局' },
  vUrlJoin: { back: 'ホーム', title: '対局' },
  vRules: { back: '対局', onBack: () => show('vChoose'), title: 'ルール設定' },
};
export function show(id) {
  for (const v of VIEWS) $(v).hidden = v !== id;
  if (BAR[id]) bar(BAR[id]);
  window.scrollTo(0, 0);
}
function obi(msg, kind) {
  const o = $('obi');
  o.hidden = !msg;
  o.className = 'obi' + (kind ? ' obi-' + kind : '');
  o.innerHTML = msg || '';
}
function busy(btn, on) { btn.disabled = on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }

/* ── 作る ── */
const PENDING = (uid = me.id) => 'mj-pending-create:' + uid;
function nameAndPass() {
  if (makeKind === 'solo') return { name: null, pass: null };
  const name = $('cName').value.trim();
  const pass = $('cPass').value.normalize('NFKC').trim(); // 全角の数字も通す（倉庫の mj_pass_key も NFKC）
  if (!name) return { err: '部屋名を入れてください。' };
  if (!/^\d{4}$/.test(pass)) return { err: 'パスは数字4つで入れてください。' };
  return { name, pass };
}
async function goRules(kind) {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  makeKind = kind;
  $('cErr0').textContent = '';
  const np = nameAndPass();
  if (np.err) { $('cErr0').textContent = np.err; return; }
  $('cErr').textContent = '';
  const btn = $('btnCreate');
  btn.textContent = kind === 'solo' ? 'この設定で対局を始める' : 'この設定で部屋を作る';
  if (rulesCtl && !reread) { show('vRules'); return; } // vChoose と行き来する間は読み直さない（打ちかけを消さない）
  const seq = ++readSeq;
  $('cMemo').hidden = true;
  $('cRules').innerHTML = '<p class="r-hint">ルールを読んでいます…</p>';
  busy(btn, true);
  show('vRules');
  let timer;
  const res = await Promise.race([
    rpc('mj_my_rules', {}, uid),
    new Promise((ok) => { timer = setTimeout(() => ok({ ok: false, err: 'timeout' }), MEMO_MS); }),
  ]);
  clearTimeout(timer);
  if (seq !== readSeq) return; // 後から来た古い返し
  busy(btn, false);
  if ($('vRules').hidden) { rulesCtl = null; return; } // 読み中に別の画面へ移った＝引き戻さない（次に入った時に読み直す）
  if (otherHere(uid)) { rulesCtl = null; return; } // UNSENT-OWNER-B1：断られた読みから既定のルールを組まない（戻った時に pageBack が読み直す）
  const st = pickStart(res);
  const n = st.players, c = st.combo; // yon3：組（'4'|'3'|'4y'）で開く
  const memo = () => { $('cMemo').hidden = false; }; // 黙らない（読めない／崩れた覚え）
  if (st.unread || st.bad.includes(c === '4y' ? c : n)) memo();
  const memory = { 3: st.bad.includes(3) ? 'bad' : st.memory[3], 4: st.bad.includes(4) ? 'bad' : st.memory[4], '4y': st.bad.includes('4y') ? 'bad' : st.memory['4y'] };
  rulesCtl = mountRules($('cRules'), { rules: st.memory[c] || { ...defaultRules(n), rate: 100, ...(c === '4y' ? { yon3: true } : {}) }, readOnly: false, custEdit: true, memory, onBad: memo, sp: $('cKpSp') });
  reread = false;
}
// SHARE v2.1 §1-3：作る部屋（shared）は url_token の平文も倉庫へ＝持ち主の2台目・入った人の端末でも［共有］で URL と QR が出る（本番前 taiketsu 12-05 止め S1）。部屋なし（solo）は hash だけ（［共有］の room_share で初めて置く）
async function createSecrets(name, token) {
  const h = await tokenHash(token);
  return name === null ? { url_token_hash: h } : { url_token_hash: h, url_token: token };
}
async function doCreate() {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const btn = $('btnCreate');
  $('cErr').textContent = '';
  const np = nameAndPass();
  if (np.err) { show('vChoose'); $('cErr0').textContent = np.err; return; }
  const { name, pass } = np;
  const rules = rulesCtl.read(); // 倉庫に送るのは read() が持つ RULE_KEYS の鍵の全部（画面に出ていない鍵も覚えた値・保存した値のまま・P-d）＋画面に出ている鍵を上に重ねる
  // やきとりの門（gamen_32b_sadame.md v1.1 止め1）＝rulesOk は pt 0 を通す（古い部屋のため）＝画面からは on で 1〜999 の整数でない部屋を作らせない（黙って0円の種にしない）
  if (rules.yakitori === true && !(Number.isInteger(rules.yakitori_pt) && rules.yakitori_pt >= 1 && rules.yakitori_pt <= 999)) { $('cErr').textContent = 'やきとり1枚の pt は 1〜999 です（整数）。'; return; }
  const te = taneErr(rules.tane_custom || []); // CUSTOM-A2：どの行が誤りかを言う
  if (te) { $('cErr').textContent = te; return; }
  const chk = rulesOk(rules);
  if (!chk.ok) { $('cErr').textContent = ruleKeyErr(chk.err); return; }
  // 送り直しの印：同じ中身なら同じ op_id と token（返事が切れた時に部屋を2つ作らない）
  const body = JSON.stringify({ name, pass, rules });
  if (lastMade && lastMade.body === body) { made(lastMade.room, pass); return; }
  // NEARBY v3.6 §1 ⑤・止め4：部屋名とパスを打つ形で［近くの人に出す］が入の時だけ、押した続きで場所を訊く（部屋なしでは訊かない）・ルールで止まる時と作り済みの押し直しでは訊かない
  const posP = makeKind === 'shared' && $('cNear').getAttribute('aria-checked') === 'true' ? getPos() : null;
  // 端末に残すのは中身の sha256 だけ（パスの平文を localStorage に置かない）
  const bodyH = await sha256Hex(body);
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PENDING()) || 'null'); } catch { p = null; }
  if (!p || p.bodyH !== bodyH) { p = { op_id: uuid(), token: newToken(), bodyH }; localStorage.setItem(PENDING(), JSON.stringify(p)); }
  busy(btn, true);
  const res = await rpc('mj_room_create', { p_op_id: p.op_id, p_name: name, p_pass: pass, p_rules: rules, p_secrets: await createSecrets(name, p.token) }, uid);
  busy(btn, false);
  if (!res.ok) {
    if (res.err === 'mj_session') { relogin(doCreate); return; }
    // 同じ op と token で送り直しても同じ返しになる物は印を消す（消さないと詰まる・dup／gone＝gamen_b3a_sadame v1.1）
    if (['bad', 'common', 'range', 'mismatch', 'mj_op_other_user', 'dup', 'gone'].includes(res.err)) localStorage.removeItem(PENDING(uid));
    $('cErr').textContent = res.err === 'range' && res.key ? ruleKeyErr(res.key) : errText(res, 'create');
    return;
  }
  localStorage.removeItem(PENDING(uid));
  // rules＝倉庫の既定で埋めた形（倉庫の mj_read が来るまで、作った端末だけが部屋のルールを持つ）
  const solo = res.kind === 'solo';
  const room = { room_id: res.room_id, kind: solo ? 'solo' : 'shared', name: solo ? '対局' : name, role: 'kan', owner: true, token: solo ? undefined : p.token, channel_key: res.channel_key, rules: rulesOk(rules).rules };
  rememberRoom(uid, room);
  markSynced(uid, room.room_id); // 作った時の写しは空＝倉庫と同じ（2d の印・2d より前の写しと分ける）・他の端末の rules は openRoom の mj_read で控えに入る
  if (me.id !== uid) return; // 返しを待つ間に別の人の画面になった（部屋は元の人の控えに入れた）
  lastMade = { body, room };
  if (posP && !solo) { // 作れた画面を先に出す（場所を待たせない）・置けなかった字は部屋の頁で1回
    nearAfter = null;
    posP.then((pos) => (pos.ok ? nearPut(room.room_id, pos, uid) : { ok: false, msg: nearErr(pos) })).then((r) => { if (!r.ok && r.msg) nearAfter = { rid: room.room_id, msg: r.msg }; });
  }
  reread = true; // 次の作りで覚えを読み直す（rulesCtl は残す＝‹ で戻っても押せる）
  made(room, pass);
}
/* 部屋なし＝作った画面を出さずにそのまま対局へ／部屋＝部屋ができた画面 */
function made(room, pass) { if (room.kind === 'solo') openRoom(room.room_id); else showMade(room, pass); }
/* pass あり＝作った直後（‹ ルール設定・［この設定で対局を始める］）／pass なし＝対局の［ルール］の下から（‹ 対局・［対局に戻る］）。title＝SHARE §2-3 の［共有］から（題「共有」） */
function showMade(room, pass, title, lid) {
  leaveRoom(); // SHARE v2.1：部屋の頁から［共有］で来た時、部屋の頁の読み・描き直しを止める（止めないと題が「対局」に戻る）。［対局に戻る］で openRoom が開き直す
  pageHost(); // UNSENT-OWNER-B1：部屋から同じ頁へ戻る道はここだけ
  // LGSHARE（12-13 司さん）：リーグから（lid）・隠れたリーグの部屋は、部屋の名とパスを出さずリーグの名だけ（URL にリーグが付く＝パスは要らない）
  const lgN = pass ? null : lid ? (leagueNameOf(me.id, lid) || lgNameOfRoom(me.id, room) || (room.name || '').replace(/ [0-9a-f]{5}$/, '')) : lgNameOfRoom(me.id, room);
  const shown = lgN || room.name || '';
  $('mLabel').textContent = lgN ? 'リーグ名' : '部屋名';
  $('mName').textContent = shown;
  $('mPass').textContent = pass ? 'パス ' + '●'.repeat(Math.min(pass.length, 12)) + '（作った時に打った物）' : 'パスは作った時に打った物';
  $('mPass').hidden = room.from_share === true || !!lgN; // SHARE §2-3：［共有］で shared にした部屋は誰もパスを打っていない＝パスの行を出さない
  const url = room.token ? roomUrl(room.token) + (lid ? '?league=' + encodeURIComponent(lid) : '') : ''; // SHARELG（12-08）：リーグの卓の［共有］は URL にリーグを付ける（無いと URL で入った人の頁がリーグの卓にならない＝名前・リーグの点が出ない）
  $('mUrl').textContent = url || 'URL と QR は部屋を作った端末で出せます'; // SHARE §2-3：URL の元が無い（古い部屋を別の端末で）＝1行
  $('mQr').innerHTML = url ? qrSvg(url) : '';
  $('mQr').hidden = !url;
  $('btnCopy').hidden = !url; // SHARE v2.2（12-05 司さん「QR は見えとるのに［QRを見せる］いらん・中央に［URLを送る］だけ」）＝QR は初めから・釦は1つ
  $('btnCopy').textContent = 'URL を送る'; // 12-05 司さん「URL を送るで押したら LINE とかで送れるように（リーグでも一緒）」＝端末の共有・無い端末だけ写す
  let sharing = false; // SIM-ZEN G1 COPYDBL：2度押しで共有が2回開いた（2回目は開いている共有とぶつかって写しへ落ちる）＝共有・写しが終わるまで2回目は捨てる
  $('btnCopy').onclick = async () => {
    if (sharing) return;
    sharing = true; busy($('btnCopy'), true);
    try {
      if (navigator.share) {
        try { await navigator.share({ title: shown || '麻雀', text: shown, url }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; } // やめた＝何もしない・共有が使えない＝写す
      }
      try { await navigator.clipboard.writeText(url); $('btnCopy').textContent = '写しました'; }
      catch { $('btnCopy').textContent = '写せませんでした（URL を長押し）'; }
    } finally { sharing = false; busy($('btnCopy'), false); }
  };
  $('btnToRoom').textContent = pass ? 'この設定で対局を始める' : '対局に戻る';
  $('btnToRoom').onclick = () => openRoom(room.room_id, undefined, lid); // SHARELID（12-13 司さん「送ったら何も入ってない部屋になった」）：リーグの卓から来た［共有］は戻る時もリーグの卓へ（lid を落とすとリーグでない今日の空の卓が開いた）
  show('vMade');
  bar(pass ? { back: 'ルール設定', onBack: () => show('vRules'), title: '部屋ができた' } : { back: '対局', onBack: () => openRoom(room.room_id, undefined, lid), title: title || '部屋ができた' });
}
/* ── SHARE v2.1 §2-4：部屋なしの［共有］（room_share）。控え PSHARE＝{op_id, token, name}＝電波で切れても同じ op_id で送り直す。返し＝部屋の頁に出す字（'' は出さない） ── */
const PSHARE = (rid) => 'mj-pshare:' + me.id + ':' + rid;
export { shareName }; // LGNOROOM：lib/share-pass.mjs へ移した（リーグの隠れた部屋と同じ物）
async function doShare(room, again, near) { // near＝NEARBY の部屋なし［近くの人に出す］（名は秒まで・通ったら true を返し「部屋ができた」へ飛ばない）
  const uid = me.id;
  if (otherHere(uid)) return ''; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const rid = room.room_id;
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PSHARE(rid)) || 'null'); } catch { p = null; }
  if (!p || typeof p.op_id !== 'string' || typeof p.token !== 'string' || !/^[0-9a-f]{32}$/.test(p.token) || typeof p.name !== 'string' || !p.name) {
    p = { op_id: uuid(), token: newToken(), name: near ? shareNameSec(new Date()) : shareName(new Date()) };
    localStorage.setItem(PSHARE(rid), JSON.stringify(p));
  }
  const res = await rpc('mj_write', { p_room_id: rid, p_op_id: p.op_id, p_ops: [{ op: 'room_share', name: p.name, pass: await sharePass(p.token), url_token: p.token, url_token_hash: await tokenHash(p.token) }] }, uid);
  const e = res.err, at = res.at || res.what;
  if (res.ok === true) {
    localStorage.removeItem(PSHARE(rid));
    const r0 = (Array.isArray(res.results) && res.results[0]) || {};
    const patch = { kind: 'shared', name: p.name, token: p.token, from_share: true, ...(typeof r0.channel_key === 'string' && r0.channel_key ? { channel_key: r0.channel_key } : {}) };
    Object.assign(room, patch);
    patchRoom(me.id, rid, patch);
    if (near) return true;
    showMade(room, null, '共有');
    return '';
  }
  if (e === 'net' || e === 'offline' || e === 'server' || !e) return 'つながりませんでした。もう一度押してください'; // PSHARE を残す＝同じ op_id
  if (e === 'mj_session') { relogin(() => openRoom(rid)); return ''; } // 同じ人なら同じ控えで押し直せる
  localStorage.removeItem(PSHARE(rid));
  if (!again && (e === 'dup' || (e === 'bad' && at === 'url_token_hash' && res.reason === 'same'))) return doShare(room, true, near); // 新しい token・名で1回だけ
  if (e === 'bad' && at === 'kind') { openRoom(rid); return near ? '近くの人に出せませんでした。もう一度押してください。' : ''; } // 他の端末で先に共有＝読み直して shared の形（§2-5）
  return errText(res);
}
export function qrSvg(text) {
  if (!globalThis.qrcode) return '';
  const q = globalThis.qrcode(0, 'M');
  q.addData(text); q.make();
  const n = q.getModuleCount(); const m = 4; const s = n + m * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
  return '<svg viewBox="0 0 ' + s + ' ' + s + '" role="img" aria-label="部屋の URL の QR" shape-rendering="crispEdges"><rect width="100%" height="100%" class="qr-bg"/><path d="' + d + '" class="qr-fg"/></svg>';
}

/* ── 入る（部屋名＋パス）＝パスは空かだけ見る（古い部屋の英字・4字以上も倉庫が受ける・鍵盤は数字に絞らない） ── */
async function doJoin() {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  const btn = $('btnJoin');
  $('jErr').textContent = '';
  const name = $('jName').value.trim();
  const pass = $('jPass').value;
  if (!name) { $('jErr').textContent = '部屋名を入れてください。'; return; }
  if (!pass) { $('jErr').textContent = 'パスを入れてください。'; return; }
  busy(btn, true);
  const res = await rpc('mj_room_join', { p_way: 'name', p_room_no: null, p_key: null, p_pass: pass, p_name: name }, uid);
  busy(btn, false);
  if (!res.ok) {
    if (res.err === 'mj_session') { relogin(doJoin); return; }
    $('jErr').textContent = errText(res, 'name');
    return;
  }
  joined(res, null);
}
function joined(res, token, lid) { // lid＝SHARELG：リーグの卓の URL で入った（openRoom が ?room=&league= にする）
  const old = myRooms(me.id).find((x) => x.room_id === res.room_id);
  // 入れるのは shared だけ（部屋なしは倉庫が潰す）＝kind 'shared'。番号は控えに持たない
  // 終えた部屋に入っていた人＝{ok:true, again:true, closed:true}＝控えに closed を足して読み専で開く（B3b-1 §3）・ID-TSUNAGU §3：招待で終えた部屋に入った人も again:false・closed:true
  const closed = res.closed === true ? { closed: true } : {};
  try { localStorage.removeItem('mj-pending-leave:' + me.id + ':' + res.room_id); } catch { /* 残っても後の gone をホームへ倒すだけ */ } // F7 v4 M1：入り直した＝前の出るの印は要らない
  rememberRoom(me.id, { room_id: res.room_id, kind: 'shared', name: res.name, role: res.role, channel_key: res.channel_key, token: token || (old && old.token) || undefined, ...closed });
  openRoom(res.room_id, undefined, lid);
}

/* ── NEARBY v3.6 §1：近くの人に出す／出さない。返し＝{ok:true}｜{ok:false, msg}（msg '' は字を出さない） ── */
function nearFail(res, def) {
  if (res.err === 'mj_session') { relogin(() => {}); return { ok: false, msg: '' }; }
  if (res.err === 'bad' && (res.what === 'league' || res.at === 'league')) return { ok: false, msg: 'この部屋は近くの人に出せません（部屋名を変えると出せます）。' }; // 隠れたリーグの名の形に当たる普通の部屋
  return { ok: false, msg: nearErr(res) || def || errText(res) };
}
async function nearPut(rid, pos, uid = me.id) {
  if (otherHere(uid)) return nearFail({ ok: false, err: 'net' }); // UNSENT-OWNER-B1
  const res = await rpc('mj_near_set', { p_room: rid, p_lat: pos.lat, p_lng: pos.lng }, uid);
  return res.ok ? { ok: true } : nearFail(res);
}
async function nearOn(room, pos0) {
  const pos = pos0 || await getPos();
  if (!pos.ok) return { ok: false, msg: nearErr(pos) };
  if (room.kind !== 'solo') return nearPut(room.room_id, pos);
  // 部屋なし［止め5］：場所が取れた時だけ［共有］（名は秒まで）→置く。通った後は部屋の頁に留まる（「部屋ができた」へ飛ばない）
  const m = await doShare(room, false, true);
  if (m !== true) return { ok: false, msg: m };
  const r = await nearPut(room.room_id, pos);
  openRoom(room.room_id, r.ok ? undefined : r.msg || undefined); // shared の形で開き直す（倉庫の near とパスの行を読む）・置くだけ落ちた＝出ていない行＋字
  return r;
}
async function nearOff(room) {
  const uid = me.id;
  if (otherHere(uid)) return nearFail({ ok: false, err: 'net' }); // UNSENT-OWNER-B1
  const res = await rpc('mj_near_off', { p_room: room.room_id }, uid);
  if (res.ok) return { ok: true };
  if (res.err === 'mj_session') { relogin(() => {}); return { ok: false, msg: '' }; }
  return { ok: false, msg: '消せませんでした。もう一度押してください。' };
}
const nearCtl = { on: (room) => nearOn(room), off: nearOff };
let nearAfter = null; // {rid, msg}＝作った直後に置けなかった字（部屋の頁を開いた時に1回出す）
$('cNear').onclick = () => $('cNear').setAttribute('aria-checked', String($('cNear').getAttribute('aria-checked') !== 'true'));

/* ── NEARBY v3.6 §1：近くの対局の［入る］＝一覧のその部屋（room_no）だけに way 'pass' で入る。部屋名は打たない ── */
let nearQ = null; // {no, name}
function nearJoinShow(no, name) {
  nearQ = { no, name };
  $('nErr').textContent = '';
  $('nPass').value = '';
  show('vNearJoin');
  bar({ back: 'ホーム', title: name || '近くの対局' });
}
async function doNearJoin() {
  const uid = me.id;
  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ
  if (!nearQ) return;
  const btn = $('btnNearJoin');
  $('nErr').textContent = '';
  const pass = $('nPass').value.normalize('NFKC').trim();
  if (!pass) { $('nErr').textContent = 'パスを入れてください。'; return; }
  busy(btn, true);
  const res = await rpc('mj_room_join', { p_way: 'pass', p_room_no: nearQ.no, p_key: null, p_pass: pass, p_name: null }, uid);
  busy(btn, false);
  if (!res.ok) {
    if (res.err === 'mj_session') { relogin(doNearJoin); return; }
    $('nErr').textContent = nearJoinErr(res);
    return;
  }
  joined(res, null);
}
export function nearJoinErr(res) {
  if (res.err === 'locked') return 'しばらく入れません。' + (res.until && !isNaN(new Date(res.until)) ? String(new Date(res.until).getHours()).padStart(2, '0') + ':' + String(new Date(res.until).getMinutes()).padStart(2, '0') + ' から入れます。' : '');
  if (res.err === 'wrong') return 'パスが違います。';
  if (res.err === 'gone' || (res.err === 'bad' && (res.what === 'room_no' || res.at === 'room_no'))) return 'この部屋はもう近くに出ていません。ホームに戻ってください。';
  return errText(res, 'name');
}

/* ── ID-TSUNAGU §3：名前ごとの招待で入る（/r/#i=<token>・部屋の token は入れない）── */
async function inviteJoin(token) {
  show('vUrlJoin');
  $('uErr').textContent = '';
  $('btnUrlRetry').hidden = true;
  const res = await rpc('mj_room_join', { p_way: 'invite', p_room_no: null, p_key: token, p_pass: null, p_name: null }, me.id);
  if (!res.ok) {
    if (res.err === 'mj_session') { relogin(() => inviteJoin(token)); return; }
    $('uMsg').textContent = '入れませんでした。';
    $('uErr').textContent = errText(res, 'url');
    $('btnUrlRetry').hidden = !['net', 'offline', 'busy', 'server'].includes(res.err);
    $('btnUrlRetry').onclick = () => inviteJoin(token);
    return;
  }
  joined(res, null);
}

/* ── URLBROKEN（12-07）：/r で始まるのに token も招待も読めない URL＝知らせるだけ（［もう一度］は出さない・‹ ホームは今まで通り） ── */
function urlBroken() {
  show('vUrlJoin');
  $('btnUrlRetry').hidden = true;
  $('uMsg').textContent = '入れませんでした。';
  $('uErr').textContent = 'この URL は途中で切れています。もう一度開くか、部屋名とパスで入ってください。';
}

/* ── URL で入る（/r/<token>） ── */
async function urlJoin(token, lid) {
  show('vUrlJoin');
  $('uErr').textContent = '';
  $('btnUrlRetry').hidden = true;
  const res = await rpc('mj_room_join', { p_way: 'url', p_room_no: null, p_key: token, p_pass: null, p_name: null }, me.id);
  if (!res.ok) {
    if (res.err === 'mj_session') { relogin(() => urlJoin(token, lid)); return; }
    $('uMsg').textContent = '入れませんでした。';
    $('uErr').textContent = errText(res, 'url');
    $('btnUrlRetry').hidden = !['net', 'offline', 'busy', 'server'].includes(res.err);
    $('btnUrlRetry').onclick = () => urlJoin(token, lid);
    return;
  }
  joined(res, token, lid);
}

/* ── 部屋の中 ── */
let fromList = false; // LGFIX v4 F2：リーグ一覧の［途中経過］から来た（view=1 の時だけ）＝途中経過で開き ‹ は一覧へ
let viewQ = false; // 5v：URL の view=1＝見るだけで開く（HISTVIEW：league が無くても）
let fromHist = false; // HISTVIEW §5：戦績の［対局の履歴］から（view=1 の時だけ）＝‹ は戦績のその人の頁
let viewArg = { sid: '', tid: '', sk: '', hs: '', rk: '', m: '' }; // HISTMINE：hs＝戦績のその行で数えたその人の半荘（, 区切り） // HISTVIEW §3：戦績の行の開催・卓・人の鍵（URL に残す）
const toHist = () => { location.href = histBack(viewArg).url; };
let openSeq = 0; // 開き直したら前の「ルールを読む」の続きを捨てる
const CLOSED_OBI = 'この部屋は終わりました。見ることはできます。';
/* note＝［部屋を終える］の返しの字（もう終わっていた時など・開き直した部屋の中に出す）
 * lid＝D2 リーグの対局（league.html の［このリーグで対局を始める］＝?room=<id>&league=<league_id>）。
 *   リーグの一覧は倉庫の mj_my_rooms から＝この端末の控えに部屋が無くても開く（控えには足さない・最初の mj_read 'league' で rules を知る） */
async function openRoom(roomId, note, lid) {
  if (!note && nearAfter && nearAfter.rid === roomId) { note = nearAfter.msg; nearAfter = null; } // NEARBY v3.6
  ownerPage(null);
  leaveRoom(); // 前の部屋の読み・送り・時計・合図を止める（ルールを読む道でも・2c-2f）
  let room = myRooms(me.id).find((x) => x.room_id === roomId);
  if (!room && lid) room = { room_id: roomId, kind: 'shared', name: '', role: null };
  // A15g §3.1：控えに無い部屋（ホームの倉庫の行・別の端末で入った）も断らない＝入っているかは mj_read が決める（ok なら控えに足す・gone なら足さない）
  if (!room) room = { room_id: roomId, kind: 'shared', name: '', role: null, fromDb: true };
  const vq = (k) => (viewArg[k] ? '&' + k + '=' + encodeURIComponent(viewArg[k]) : '');
  history.replaceState(null, '', '/taikyoku.html?room=' + encodeURIComponent(roomId) + (lid ? '&league=' + encodeURIComponent(lid) : '') + (viewQ ? '&view=1' + (fromList ? '&from=list' : fromHist ? '&from=hist' : '') + vq('sid') + vq('tid') + vq('sk') + vq('hs') + vq('rk') + vq('m') : '')); // HISTVIEW 止め1：読み直し・［点数］から戻っても見るだけのまま
  obi('');
  // 終えた部屋の帯は mountRoom の前（ルールが届いていない端末・gateOnly の道でも出る・B3b-1 §3 止め2）。足し①の帯が出る時は mountRoom が外す（帯は1枚）
  if (room.closed === true) obi(CLOSED_OBI, 'warn');
  show('vRoom');
  // 部屋なしは URL で入れない（倉庫が潰す）＝［部屋名と URL］を出さない（B3b で［みんなで見る部屋にする］に替わる）
  const share = !viewQ && room.kind !== 'solo' && !room.fromDb ? () => showMade(room, null, '共有', lid) : null; // HISTVIEW 任意4：見るだけは［部屋名と URL］を出さない // SHARETITLE（SIM-ZEN G2 NG5）：在る部屋の［部屋名と URL］は題「共有」（「部屋ができた」は作った時だけ） // 倉庫から開く部屋は kind が分かってから（§3.2）
  const seq = ++openSeq;
  if (!room.rules || (lid && !hasLeagueInfo(me.id, lid))) { readRules(roomId, share, seq, lid, room); return; }
  mountRoom($('vRoom'), roomOpts(room, share, note, lid));
}
/* 部屋の中へ渡す物。closedObi(on)＝終えた部屋の帯（on＝出す・false＝外す）・reopen(note)＝終えた後に読み専で開き直す */
function roomOpts(room, share, note, lid) {
  const rid = room.room_id;
  const onShare = room.kind === 'solo' ? (room.owner === true ? () => doShare(room) : null) : share ? () => showMade(room, null, '共有', lid) : null; // SHARE v2.1 §2-1
  return { me, room, showShare: share, onShare, bar, relogin, note, nearCtl: viewQ ? undefined : nearCtl, ...(lid ? { league: { league_id: lid } } : {}), view: viewQ, ...(viewQ && fromList && lid ? { fromList: true, page: 'tochu' } : {}),
    ...(viewQ ? { sid: viewArg.sid, tid: viewArg.tid, fromHist, sk: viewArg.sk, hs: viewArg.hs, rk: viewArg.rk, m: viewArg.m } : {}), // HISTVIEW §3
    closedObi: (on) => { if (on) obi(CLOSED_OBI, 'warn'); else if ($('obi').textContent === CLOSED_OBI) obi(''); },
    reopen: (n) => openRoom(rid, n, lid), toLeague: lid ? undefined : (l) => openRoom(rid, undefined, l) }; // LGNOLID
}
/* rules の無い端末（join・一覧から入った）＝mountRoom の前に mj_read（2d §3・B3b-1 約束④）。
 * 読めるまで「部屋のルールを読んでいます」＋［もう一度］・10秒ごと（頁が見えている間・mountRoom の外で回す）。
 * rules と closed は控えの行だけを書き換える（ホームの並びと at を変えない＝rememberRoom を通さない・約束⑦） */
function readRules(roomId, share0, seq, lid, room0) {
  let share = share0;
  bar(fromHist ? { back: histBack(viewArg).back, onBack: toHist, title: '対局' } : { back: 'ホーム', title: '対局' }); // HISTVIEW 任意5
  $('vRoom').innerHTML = '<p class="setsumei" id="rReading">部屋のルールを読んでいます</p><p class="err" id="rReadErr"></p><button class="btn btn-line" id="rReadAgain">もう一度</button>' +
    (share ? '<button class="btn" id="rShare">部屋名と URL</button>' : '');
  if (share) $('rShare').onclick = share;
  let timer = null, busyRead = false;
  const alive = () => seq === openSeq && !!$('rReading') && !$('vRoom').hidden;
  const once = async () => {
    if (!alive() || busyRead) return;
    if (navigator.onLine === false) { $('rReadErr').textContent = errText({ err: 'offline' }); return; }
    busyRead = true;
    const res = lid ? await readLeague(roomId, lid, null, me.id) : await readRoom(roomId, null, me.id); // D2：リーグの対局は 'league'（room・league・days が来る）
    busyRead = false;
    if (!alive()) { clearInterval(timer); return; }
    const d = res && res.data;
    if (d && d.ok === true && d.room && d.room.rules && (!lid || d.league)) {
      clearInterval(timer);
      const patch = { rules: d.room.rules };
      if (d.room.closed === true) patch.closed = true;
      if (room0 && room0.gone === true) patch.gone = false; // A6 §1：読めた＝部屋は在る（戻された）
      let room = patchRoom(me.id, roomId, patch);
      if (!room && lid && room0) { // 控えに無い部屋（リーグの一覧から）＝控えに足さずに今だけの形
        room = Object.assign(room0, patch, { name: d.room.name || '', role: d.room.role ?? null, owner: d.room.owner === true, ...(typeof d.room.channel_key === 'string' ? { channel_key: d.room.channel_key } : {}) });
      }
      if (!room && room0 && room0.fromDb && viewQ) { // HISTVIEW §4-3：見るだけは控えに足さない（ホームの一覧に出さない）＝今だけの形・kind は倉庫の物を写す（任意1）
        room = Object.assign(room0, patch, { kind: d.room.kind === 'solo' ? 'solo' : 'shared', name: d.room.name || '', role: d.room.role ?? null, owner: d.room.owner === true, ...(typeof d.room.channel_key === 'string' ? { channel_key: d.room.channel_key } : {}) });
      }
      if (!room && room0 && room0.fromDb) { // A15g §3.2：倉庫から開いた部屋＝読めたので控えに足す（token は無い）
        rememberRoom(me.id, { room_id: roomId, kind: d.room.kind === 'solo' ? 'solo' : 'shared', name: d.room.name || '', role: d.room.role ?? null, owner: d.room.owner === true,
          ...(typeof d.room.channel_key === 'string' ? { channel_key: d.room.channel_key } : {}), ...patch });
        room = myRooms(me.id).find((x) => x.room_id === roomId) || null;
        if (room) share = room.kind !== 'solo' ? () => showMade(room, null, '共有', lid) : null; // SHARETITLE
      }
      if (!room) { openRoom(roomId, undefined, lid); return; }
      if (lid) saveLeagueInfo(me.id, lid, d, roomId);
      mountRoom($('vRoom'), roomOpts(room, share, undefined, lid));
      return;
    }
    if (lid && d && d.ok === false && d.err === 'bad') { clearInterval(timer); $('rReadErr').textContent = errText(d, 'league'); $('rReadAgain').hidden = true; return; } // bad league_id＝このリーグは見つかりません
    const e = res && res.error;
    const err = d && d.ok === false ? d.err : e && (e.status === 401 || res.status === 401 || /jwt/i.test(e.message || '')) ? 'mj_session' : 'net';
    if (err === 'mj_session') { clearInterval(timer); relogin(() => openRoom(roomId, undefined, lid)); return; } // 5v：入り直してもリーグ（と見るだけ）のまま
    if (err === 'gone') { // A6 §1：この端末で消した部屋（deleted_at）でなければ gone:true（ホームのカードに出さない）
      const row = myRooms(me.id).find((x) => x.room_id === roomId);
      if (row && !row.deleted_at && row.gone !== true) patchRoom(me.id, roomId, { gone: true });
    }
    if (err === 'gone') { clearInterval(timer); $('rReadErr').textContent = 'この部屋は消されているか、入れなくなりました。'; $('rReadAgain').hidden = true; return; }
    $('rReadErr').textContent = errText({ err });
  };
  $('rReadAgain').onclick = once;
  ownerPage({ as: me.id, relogin, back: () => once() }); // UNSENT-OWNER-A：部屋を組む前の読みで案内が出た時の続き
  timer = setInterval(() => { if (!alive()) { clearInterval(timer); return; } if (document.visibilityState === 'visible') once(); }, 10000);
  once();
}

/* 上の帯（‹ 戻る・題・右の字）。onBack が無ければホームへの道のまま。ten＝［点数］の行き先（対局のページだけ・設計図§2「右上の［ルール］の隣に［点数］」） */
function bar({ back = 'ホーム', onBack, title = '', right, onRight, ten } = {}) {
  const t = $('barTen');
  t.hidden = !ten;
  if (ten) t.href = ten; else t.removeAttribute('href');
  const b = $('barBack');
  setBack(b, back);
  backTap(b, onBack); // DBLBACK
  if ($('title').textContent !== title) window.scrollTo(0, 0); // 画面が替わったら上から（同じ画面の描き直しでは動かさない）
  $('title').textContent = title;
  const r = $('barR');
  r.hidden = !right;
  r.textContent = right || '';
  r.onclick = right && onRight ? onRight : null;
  fitBar(); // 4j
}

/* ── 始め ── */
/* ログインが切れた時：入り直した人で me を替える。別の人が入ったら、前の人の続き（作る・入る）はせず始めからにする
 * （前の人の mj-rooms:<id>・mj-pending-create:<id> に別の人の部屋を混ぜない） */
function relogin(next) {
  showLogin((u) => {
    const same = me && u && u.id === me.id;
    me = u;
    if (same) next(); else start(u);
  });
}
/* UNSENT-OWNER-B1：部屋の外の画面の案内。戻った時は、読みが断られたルールだけ読み直す（打った物には触らない） */
function pageBack() { if (!$('vRules').hidden && !rulesCtl) goRules(makeKind); }
function pageHost() { ownerPage({ as: me.id, relogin, txt: OWNER_TXT, back: pageBack }); }
function start(user) {
  me = user;
  pageHost(); // 前の人の案内はここで外れる
  obi('');
  const ent = urlEntry(location.pathname, location.hash, location.search);
  if (ent.kind === 'invite') { inviteJoin(ent.token); return; } // ID-TSUNAGU §3：/r/#i=（入った後は openRoom が URL を ?room= に替える＝ハッシュは残らない）
  if (ent.kind === 'token') { urlJoin(ent.token, new URLSearchParams(location.search).get('league') || undefined); return; } // SHARELG：/r/<token>?league=<id>＝リーグの卓へ
  if (ent.kind === 'broken') { urlBroken(); return; } // URLBROKEN：切れた URL を作る／入るの画面へ黙って落とさない
  const q = new URLSearchParams(location.search);
  viewQ = q.get('view') === '1'; // HISTVIEW：league が無くても見るだけ
  fromList = viewQ && !!q.get('league') && q.get('from') === 'list';
  fromHist = viewQ && q.get('from') === 'hist'; // HISTVIEW 任意2：fromList とは別
  viewArg = viewQ ? { sid: q.get('sid') || '', tid: q.get('tid') || '', sk: q.get('sk') || '', hs: (viewQ && q.get('from') === 'hist' && q.get('hs')) || '', rk: fromHist && q.get('rk') === '1' ? '1' : '', m: (fromHist && q.get('rk') === '1' && q.get('m')) || '' } : { sid: '', tid: '', sk: '', hs: '', rk: '', m: '' }; // HOMEHIST-B：rk・m＝［対局履歴］から
  if (q.get('room')) { openRoom(q.get('room'), undefined, q.get('league') || undefined); return; }
  if (/^[0-9]{8}$/.test(q.get('near') || '')) { nearJoinShow(q.get('near'), (q.get('nn') || '').slice(0, 40)); return; } // NEARBY v3.6
  show('vChoose'); // A28 §3：消した部屋を戻す所は出さない
}

$('chSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $('chSeg').querySelectorAll('button')) { x.setAttribute('aria-pressed', String(x === b)); $(x.dataset.p).hidden = x !== b; }
});
$('goRules').onclick = () => goRules('shared');
$('btnStart').onclick = () => goRules('solo');
$('btnCreate').onclick = doCreate;
$('btnJoin').onclick = doJoin;
$('btnNearJoin').onclick = doNearJoin;
$('btnLoginOpen').onclick = () => showLogin(start);

// 2b：ログインの箱は「ログインしていない」と決まった時だけ出す（先に出すと読みのたびに一瞬出る）
needLogin(start, () => show('vLogin')).catch((e) => { obi('読み込めませんでした。電波を確かめて、頁を読み直してください。', 'err'); console.warn('[mj load]', e); });
