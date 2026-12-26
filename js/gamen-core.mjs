/* gamen-core.mjs — ★画面の土台★（ログイン・倉庫の呼び・入った部屋の覚え・返しの字）
 * =============================================================================
 * 設計図 v18.3 §3.0 C・G・K-6・K-10／§6。
 * - 倉庫の向き先は js/supa-config.js の window.SUPA だけを使う（ここに URL・鍵を書かない）。
 * - ログインは全アプリ共通の部品 js/exally-login.js（メール＋パスワードは常に同時・司さん 11-20）。
 * - 外から呼ぶのは public.mj_* の RPC だけ。jwt 切れの 401 も {err:'mj_session'} と同じに扱う（K-10）。
 * - 入った部屋は端末に「人（user_id）ごとに」覚える（別の人が同じ端末で入っても前の人の部屋を出さない・K-10）。
 */
import { READS } from '../lib/tab-room.mjs'; // UNSENT-2TAB
import { histAdd, histRename, histDrop } from '../lib/name-hist.mjs';
import { nameKey } from '../lib/name-key.mjs'; // FIX2 §12：隠す一覧は gamen-room と同じ nameKey
import { nameGate } from './gamen-namae.mjs'; // ID-TSUNAGU §1：登録の後に名前（使う前に必ず）
export const APP = '麻雀〜do the math〜';
/* 11-27 23時 司さん「デフォで入ってる名前ださいから do the math にしろ」＝部屋の名が無い時と、部屋なし（solo）の置き名「対局」（倉庫の行もこの字）の時だけ。見出しの題は変えない */
export const ROOM_DEFAULT = 'do the math';
export const roomLabel = (r) => (r && r.name && !(r.kind === 'solo' && r.name === '対局') ? r.name : ROOM_DEFAULT);

let sbClient = null;
export function sb() {
  if (sbClient) return sbClient;
  const S = globalThis.SUPA;
  if (!S || !S.url || !S.key) throw new Error('supa-config が読めていません');
  if (!globalThis.supabase || !globalThis.supabase.createClient) throw new Error('supabase-js が読めていません');
  sbClient = globalThis.supabase.createClient(S.url, S.key, {
    // ★リンクでは誰もログインさせない（detectSessionInUrl:false）★＝true だと、B の端末で A の再設定リンクを開いただけで B が A に入れ替わる（末尾の PWRESET）
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mj-auth' },
    global: { fetch: ownerFetch },
  });
  return sbClient;
}

/* ── 2b（login2b_sadame v2 §1）：ログインの誤りが来た時だけ鍵を引き直す ──
 * authCheck()＝{kind:'ok',user}｜{kind:'net',user}｜{kind:'out'}。1本だけ走らせる（同時の呼びは同じ答えを待つ）。
 * ★ログインの画面を出すのは 'out' の時だけ★（電波の時は端末に残っている同じ人で続ける＝別の人の控えに混ざらない） */
const AUTH_KEY = 'mj-auth';
const GUARD_MS = 30000; // 引き直しが通ってから30秒の間に始めた呼びがまた弾かれた＝本当に切れている（引き直しを回し続けない）
let authP = null, okAt = 0;
function storedAuth() {
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
    return s && typeof s.refresh_token === 'string' && s.refresh_token ? s : null;
  } catch { return null; }
}
const realUser = (u) => (u && typeof u.id === 'string' && !u.is_anonymous ? u : null);
const deviceUser = () => realUser((storedAuth() || {}).user); // 端末に残っている人（倉庫に訊かない＝電波が無くても「だれも居ない」と間違えない）
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
export function authCheck() {
  if (authP) return authP;
  authP = (async () => {
    const s0 = storedAuth();
    if (!s0) return { kind: 'out' };
    const su = realUser(s0.user);
    if (!su) return { kind: 'out' };
    if (isOffline()) return { kind: 'net', user: su };
    let r;
    try { r = await sb().auth.refreshSession({ refresh_token: s0.refresh_token }); } catch (e) { r = { error: e || {} }; }
    if (!storedAuth()) return { kind: 'out' }; // 倉庫の部品が控えを消した＝本当に切れた
    const u = realUser(r && r.data && r.data.session && r.data.session.user);
    if (r && !r.error && u) { okAt = Date.now(); return { kind: 'ok', user: u }; }
    const e = (r && r.error) || {};
    if (e.name === 'AuthApiError' && (e.status === 400 || e.status === 401 || e.status === 403)) return { kind: 'out' }; // 鍵が取り消された・無い
    return { kind: 'net', user: su }; // つながらない・混んでいる・他の窓と重なった＝切れたとは決めない
  })().finally(() => { authP = null; });
  return authP;
}
/* ログインの誤り（401・jwt・倉庫の mj_session）か。403 は入れない（権限の外＝今まで通り）・mj_reauth は入れない（パスワードの入れ直しの門） */
function loginErr(r) {
  if (!r || typeof r !== 'object') return false;
  const e = r.error;
  if (e) {
    const st = r.status ?? e.status ?? e.statusCode;
    if (st === 401) return true;
    if (e.code === 'PGRST301' || e.code === 'PGRST302' || e.code === 'PGRST303') return true;
    return /JWT expired|invalid JWT|JWSError|not authenticated/i.test(String(e.message || ''));
  }
  return !!(r.data && typeof r.data === 'object' && r.data.ok === false && r.data.err === 'mj_session');
}
/* ── UNSENT-OWNER-A（mahjong_unsent_owner_sadame v9.1）：この端末の別のタブで別の人がログインしたら、前の人の部屋の呼びを倉庫へ出さない ──
 * 呼びに持ち主（as＝部屋を開いた人の id）を付け、★出る時の券★の人と違えば送らずに返す。その間は「電波なし」と同じ扱い＝並び・送った印・写しには触らない（記憶が正） */
const OWNER_H = 'x-mj-as';
const OWNER_MAX_MS = 6 * 24 * 3600e3; // gamen-room の SENT_MAX_MS と同じ（op_results は7日で掃除）
function tokenSub(auth) {
  try {
    const p = /^Bearer\s+[^.\s]+\.([^.\s]+)\./i.exec(String(auth || ''));
    if (!p) return null;
    const sub = JSON.parse(atob(p[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; // 名などの字は化けてもよい＝見るのは sub（英数）だけ
    return typeof sub === 'string' && sub ? sub : null;
  } catch { return null; }
}
export function ownerFetch(input, init) {
  let as = null, h = null;
  try {
    h = new Headers((init && init.headers) || {});
    as = h.get(OWNER_H);
  } catch { h = null; }
  if (!as) return fetch(input, init); // 部屋の外の呼び・ログインの呼びは今まで通り
  h.delete(OWNER_H); // 倉庫へは出さない（CORS で弾かれる）
  const sub = tokenSub(h.get('authorization'));
  if (sub && sub !== as) return Promise.resolve(new Response(JSON.stringify({ ok: false, err: 'mj_session', other: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
  return fetch(input, { ...init, headers: h });
}
const isOther = (r) => !!(r && r.data && typeof r.data === 'object' && r.data.other === true && r.data.err === 'mj_session');
/* 案内を出す頁は1つ：{as, back, relogin, txt?（部屋の外の頁の文・決まった字だけ）}。頁が替わったら ownerPage（null か次の頁）＝案内も外す＝古い頁の遅い返しで別の人の部屋を塞がない */
let ownerHost = null, cover = null;
export const OWNER_TXT = 'この画面は、前にログインしていた人の画面です。元の人で続けると、入れた内容はそのまま残ります。ホームへ行くと消えます。'; // UNSENT-OWNER-B1：対局の頁・リーグの頁
export function ownerPage(host) { coverOff(); ownerHost = host || null; }
/* UNSENT-2TAB：host.gave()＝同じ人の後のタブがこの部屋を持った／host.tab()＝まだ入っていない数字の行（esc はここ） */
const tabGave = (as) => !!(ownerHost && ownerHost.as === as && ownerHost.gave && ownerHost.gave());
export function tabCover(as, pressed) {
  if (cover || !ownerHost || ownerHost.as !== as || !ownerHost.tab || typeof document === 'undefined') return;
  const h = ownerHost, L = h.tab();
  const me = coverBox('別のタブでこの部屋を開きました',
    (pressed ? '<p class="own-txt" id="ownNo">今の操作はしていません。</p>' : '') + '<p class="own-txt">前に入れた点は、この端末に残っています。</p>'
    + (L.length ? '<p class="own-txt" id="ownDrafts">次の数字はまだ入っていません。<br>' + L.map(esc).join('<br>') + '</p>' : ''), 'ここで続ける');
  me.modoruOff = () => {};
  me.box.querySelector('#ownHome').onclick = () => { location.href = '/'; };
  me.box.querySelector('#ownGo').onclick = () => { h.take(); location.reload(); };
}
const covered = (as) => !!(cover && ownerHost && ownerHost.as === as);
/* 印を書く前に見る（offline() と同じ所）：端末にログインしている人が持ち主と違えば案内を出して true */
export function otherHere(as) {
  if (covered(as)) return true;
  if (tabGave(as)) { tabCover(as, true); return true; }
  const u = deviceUser();
  if (!u || u.id === as) return false;
  coverOn(as);
  return true;
}
function coverOff() {
  if (!cover) return;
  const c = cover; cover = null;
  c.box.remove();
  c.modoruOff();
  for (const n of c.inert) n.inert = false;
}
/* 案内の箱（下の頁を押せなくする）＝別の人・別のタブで同じ */
function coverBox(title, body, goText) {
  const box = document.createElement('div');
  box.id = 'ownCover'; box.className = 'own-cover';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'ownTitle');
  box.innerHTML = '<div class="own-card"><p class="own-ttl" id="ownTitle">' + title + '</p>' + body
    + '<button type="button" class="btn btn-main" id="ownGo">' + goText + '</button><button type="button" class="btn btn-line" id="ownHome">ホームへ</button></div>';
  const under = [...document.body.children].filter((n) => !n.inert && !n.matches('script,style,.login-ov,.nm-gate,.mj-swband'));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // 鍵盤をしまう
  for (const n of under) n.inert = true;
  document.body.appendChild(box);
  return cover = { box, inert: under, at: Date.now(), modoru: null };
}
function coverOn(as) {
  if (cover || !ownerHost || ownerHost.as !== as || typeof document === 'undefined') return;
  const me = coverBox('別の人でログインしています', '<p class="own-txt">' + (ownerHost.txt || 'まだ送っていない点は、この端末に残っています。打ちかけの点は、元の人で続けると残り、ホームへ行くと消えます。') + '</p>', '元の人で続ける'), box = me.box;
  const go = box.querySelector('#ownGo'), home = box.querySelector('#ownHome');
  const wait = (on) => { go.disabled = on; home.disabled = on; };
  /* 戻り：案内を外してから、頁の続き（［ログインし直す］の後と同じ）。6日を越えたら開き直す（倉庫の控えが掃除される前に、端末の並びから今まで通りに） */
  const back = () => {
    if (cover !== me) return;
    const h = ownerHost, old = Date.now() - me.at > OWNER_MAX_MS;
    coverOff();
    if (old) { location.reload(); return; }
    h.back();
  };
  home.onclick = () => { location.href = '/'; };
  go.onclick = async () => {
    wait(true);
    const u = await currentUser().catch(() => null);
    if (cover !== me) return;
    if (u && u.id === as) { back(); return; }
    try { ownerHost.relogin(back); } catch { wait(false); return; } // 同じ人が入ったら back・別の人なら頁の始めから（start が案内を外す）
    const m = me.modoru = document.createElement('button');
    m.type = 'button'; m.id = 'ownBack'; m.className = 'btn btn-line own-back'; m.textContent = '戻る';
    m.onclick = () => { loginNext = null; if (loginUi) loginUi.hide(); modoruOff(); };
    document.body.appendChild(m); document.body.classList.add('own-login');
  };
  me.modoruOff = () => { if (me.modoru) { me.modoru.remove(); me.modoru = null; document.body.classList.remove('own-login'); } wait(false); };
}
const modoruOff = () => { if (cover) cover.modoruOff(); };
const NET_RES = () => ({ data: null, error: { message: 'net (auth)' } }); // status 無しの error＝どの呼び手でも「電波」の道（outboxStep は retry）
/* sb().rpc を直に呼ぶ（返し＝{data,error,status} の形のまま）。ログインの誤りなら鍵を引き直して1回だけやり直す
 * ★1回の呼びにつき引き直しは1回★・電波で届かなかった時は数えない（呼び手の今の送り直しが次にまた来る） */
async function rpcAuth(fn, args, as) {
  if (as && covered(as)) return NET_RES();
  if (as && !READS.has(fn) && tabGave(as)) { tabCover(as, true); return NET_RES(); } // 後のタブが持った部屋へ、前の頁からは書かない
  const r = await rpcAuth1(fn, args, as);
  if (!isOther(r)) return r;
  coverOn(as);
  return NET_RES(); // 倉庫へは出ていない＝どの呼び手にも「電波なし」（ログイン切れ・部屋が無い、にしない）
}
async function rpcAuth1(fn, args, as) {
  const t0 = Date.now();
  const call = async () => { try { const b = sb().rpc(fn, args); return await (as && b && typeof b.setHeader === 'function' ? b.setHeader(OWNER_H, as) : b); } catch (e) { return { error: { message: String((e && e.message) || e) } }; } };
  const r = await call();
  if (!loginErr(r) || isOther(r)) return r;
  if (okAt > t0) return await call(); // 走っている間に別の呼びが引き直した＝新しい鍵でやり直すだけ
  if (okAt && t0 - okAt < GUARD_MS) return r; // 引き直した後に始めた呼びがまた弾かれた＝本当に切れている
  const a = await authCheck();
  if (a.kind === 'ok') return await call();
  if (a.kind === 'net') return NET_RES();
  return r;
}
/* P10b（p10b_sadame v2）：Turnstile をやめた＝人の確かめのやり直しは無い（rpcRaw は rpcAuth と同じ） */
export async function rpcRaw(fn, args, as) {
  return await rpcAuth(fn, args, as);
}

/* ── 倉庫の呼び：返しは必ず object（{ok:true,…} か {ok:false, err, …}）にそろえる ── */
export async function rpc(fn, args, as) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, err: 'offline' };
  const r = await rpcRaw(fn, args, as);
  if (r.error) {
    const st = r.status || 0;
    if (st === 401 || st === 403 || /jwt/i.test(r.error.message || '')) return { ok: false, err: 'mj_session' };
    if (!st) return { ok: false, err: 'net', detail: r.error.message };
    return { ok: false, err: 'server', detail: r.error.message, status: st };
  }
  const d = r.data;
  if (!d || typeof d !== 'object') return { ok: false, err: 'server', detail: '返しが object でない' };
  return d;
}

/* ── 返しの字（客に見せる字・ここ1か所） ──
 * way＝'create'（作る）｜'name'（部屋名＋パスで入る）｜'url'（URL・QR で入る）｜'close'（部屋を終える・B3b-1）｜'delete'（部屋を消す・A6）｜'league'（リーグの op・D1）。同じ err でも道で意味が違う（gamen_b3a_sadame v1.1）：
 * busy user（作る＝1人1日5つ／入る＝1分10回の外れ）・full（作る＝倉庫の枠／入る＝部屋の人数）・wrong（名前の道／URL の道）・locked（作る＝名前の止め） */
export function errText(res, way) {
  const e = res && res.err;
  const w = res && res.what;
  const join = way === 'name' || way === 'url';
  // way 'close'＝［部屋を終える］（gamen_b3b_sadame v4.1 §2・鍵は at と what の両方を見る）
  if (way === 'close') {
    const at = res && (res.at || res.what);
    if (e === 'bad' && at === 'closed') return 'この部屋はもう終わっています。';
    if (e === 'bad' && at === 'kind') return '部屋なしの対局は終えられません。';
    // full＝H2（h1b_sadame v2.3）の後は op_results の mj_caps 行の欠けだけ（記録の上限は無い・fullji_sadame v1.1 §2）
    if (e === 'full') return '保存できませんでした。今は終えられません。';
    if (e === 'mj_reauth') return '部屋を終えるには、パスワードでもう一度ログインしてください。';
    if (e === 'mj_role') return '部屋を終えられるのは部屋の持ち主だけです。';
  }
  // way 'delete'＝［部屋を消す］（a6_sadame v1.3 §1）
  if (way === 'delete') {
    if (e === 'full') return '保存できませんでした。今は消せません。';
    if (e === 'mj_reauth') return '部屋を消すには、パスワードでもう一度ログインしてください。';
    if (e === 'mj_role') return '部屋を消せるのは部屋の持ち主だけです。';
  }
  // way 'league_delete'＝［リーグを消す］（5x_sadame v2 §5・§11）：L でない＝作った人だけ・もう消えている（bad at league／league_id）＝呼ぶ側は一覧へ戻って読み直す・他の誤りはリーグの字
  if (way === 'league_delete') {
    const at = res && (res.at || res.what);
    if (e === 'mj_role') return 'リーグを消せるのは作った人だけです。';
    if (e === 'bad' && (at === 'league' || at === 'league_id')) return 'このリーグはもう消えています。';
    if (e === 'full') return '保存できませんでした。今は消せません。';
    way = 'league';
  }
  // way 'league_end'＝［リーグを終了］（LEAGUE-SHUURYOU §2）：L でない＝作った人だけ・bad at league は消された（終えたは呼ぶ側が読み直して結果の画面）・他は league_delete と同じ字
  if (way === 'league_end') {
    const at = res && (res.at || res.what);
    if (e === 'mj_role') return 'リーグを終えられるのは作った人だけです。';
    if (e === 'bad' && (at === 'league' || at === 'league_id')) return 'このリーグは消されました。';
    if (e === 'full') return '保存できませんでした。今は終えられません。';
    way = 'league';
  }
  // way 'league'＝リーグの op（league_create・league_save・league_owner_set／d1_sadame v2.1 §1 の表・bad は at か what を見る）。
  // 表に無い err（mj_session・busy・net・offline・server・mj_op_other_user・dup・知らない err）は下の今の字のまま
  if (way === 'league') {
    const at = res && (res.at || res.what);
    // D2（d2_sadame v1.1 §3）：リーグの日の dup＝読み直して開く（字は出さない）・L でない入が卓と日を足そうとした
    if (e === 'dup' && at === 'session') return '';
    if (e === 'mj_role' && res.need === 'L') return '卓と日を足せるのはリーグの L だけです';
    // full＝H2 の後は op_results の mj_caps 行の欠けだけ（leagues・*・history・rule_sets の上限は無い・fullji_sadame v1.1 §2）
    if (e === 'full') return '保存できませんでした。もう一度押しても同じです。';
    if (e === 'mj_role') return 'この操作は部屋の持ち主だけです（リーグの設定はリーグを作った人だけ）。';
    if (e === 'mj_reauth') return 'パスワードでもう一度ログインしてください。';
    if (e === 'gone') return 'この部屋は消されているか、入れなくなりました。';
    if (e === 'internal') return '保存できませんでした。もう一度押しても同じです。';
    if (e === 'conflict') return '他の人が先に変えました。新しい中身で開き直しました。';
    if (e === 'bad') {
      if (at === 'closed') return 'この部屋は終わっているのでリーグを作れません。';
      if (at === 'league' || at === 'league_id') return 'このリーグは見つかりません。読み直しました。';
      if (at === 'name') return 'リーグの名前は1〜40字で入れてください。';
      if (at === 'date_from' || at === 'date_to') return '期間は始め≦終わりで入れてください。';
      if (at === 'rules' || at === 'rules_alt' || at === 'rules_alt2') return 'ルールの人数が合いません。'; // LGMIX：rules_alt2 も同じ字
      if (at === 'date') return '今日はこのリーグの期間の外です'; // D2：session_add の期間の門
      if (at === 'alt') return 'この日はもう一方の卓を作れません';  // D2：table_add の alt
      if (at === 'alt2') return 'この日はもう一方の卓を作れません'; // LGMIX：table_add の alt2 も同じ字
      if (at === 'rate') return '保存できませんでした。もう一度押しても同じです。'; // D2：リーグの日の rate
    }
  }
  switch (e) {
    case 'mj_session': return 'ログインが切れました。ログインし直してください。';
    case 'offline': return '電波がありません。つながってからもう一度押してください。';
    case 'net': return 'つながりませんでした。電波を確かめてもう一度押してください。';
    case 'common': return 'よく使われるパスは使えません。別のパスにしてください。';
    case 'wrong': return way === 'url' ? 'この URL の部屋は見つかりません。もらった URL を確かめてください。' : '部屋名かパスが違います。';
    case 'ambiguous': return '同じ名前とパスの部屋が2つ在ります。URL・QR で入ってください。';
    case 'closed': return 'この部屋は終わりました。';
    case 'dup': return w === 'name_pass' ? 'その名前とパスの部屋は今使われています。' : '送り直しが合いませんでした。もう一度最初から押してください。';
    case 'locked':
      if (way === 'create') return 'その部屋名は打ち間違いが続いたので、' + hhmm(res.until) + ' まで使えません。';
      return '打ち間違いが続いたので、' + hhmm(res.until) + ' まで入れません。';
    case 'gone': return 'この部屋は消されています。';
    case 'removed': return 'この部屋からは外されています。部屋の持ち主に訊いてください。';
    case 'invite_gone': return 'この招待は使えません。部屋の人に新しい招待を頼んでください'; // ID-TSUNAGU §3：切れた・使い済み・消された招待
    case 'need_name': return '先にあなたの名前を決めてください。頁を開き直してください。'; // ID-TSUNAGU §1：名の無い人は何もしない
    // 上限を外した後（caps_sadame v1.1 §3）：full は書きの op_results の mj_caps 行の欠けだけ＝入る・作る・名簿・管・名乗りの「いっぱい」は倉庫がもう返さない
    case 'full': return '保存できませんでした。もう一度押しても同じです。';
    case 'mismatch': case 'mj_op_other_user': return '送り直しが合いませんでした。もう一度最初から押してください。';
    case 'range': { const lb = res.key ? ruleLabel(res.key) : ''; return 'その数は入れられません' + (lb ? '：' + lb : '') + '。範囲の中の数で入れ直してください。'; } // 4o：知らない鍵は出さない
    case 'busy':
      // user＝入るの打ち間違い（ufail1m）だけ残る・作る／共有の1日の数（u1d）は外した（caps_sadame v1.1 §3）
      if (w === 'user' && join) return '打ち間違いが続いたので、1分待ってもう一度。';
      if (w === 'name') return 'その名前の部屋が多すぎます。別の名前にしてください。';
      // P3g（pbundle_sadame v2.1 §2 S5）：人ごとの窓。'all'（全体の窓）は倉庫がもう返さない＝分かれ道を消した
      if (w === 'user_min') return '少し待ってからもう一度押してください。';
      if (w === 'user_day') return '入る試しが多すぎます。' + (untilOk(res.until) ? hhmm(res.until) + ' からもう一度押してください。' : '時間をおいてもう一度押してください。');
      // P6g §5（p6g_sadame v1.1）：書きの窓（write:*）は what で字を分ける＝1日の窓で「1分待って」を出さない・頼める人がいない道もあるので「他の人に」は言わない
      if (typeof w === 'string' && w.startsWith('write:')) {
        if (['write:un1d', 'write:uk1d', 'write:u1d', 'write:rk1d', 'write:rn1d'].includes(w)) return '24時間に入れられる数を越えたので、今は保存できません。時間をおいてもう一度押してください。';
        if (!['write:rn1m', 'write:u1m', 'write:ur1m'].includes(w)) { warnCode(e, w); return '入れられる数を越えました。時間をおいてもう一度押してください。'; }
      }
      return '混んでいます。1分待ってもう一度押してください。';
    case 'bad':
      if (w === 'name') return '部屋の名前を1〜40字で入れてください。';
      if (w === 'pass') return 'パスは数字4つで入れてください。';
      if (w === 'kind') return '送り直しが合いませんでした。もう一度最初から押してください。';
      if (w === 'key') return 'URL が途中で切れています。もらった URL をそのまま開いてください。';
      warnCode(e, w); return '入れた物が足りません。画面を開き直して、もう一度入れてください。';
    case 'server': warnCode(e, res.detail); return '保存できませんでした。少し待ってもう一度押してください。';
    // 4o（4o_sadame v5.1）：客にコードを見せない＝起きた事＋次の手。コードは console だけ
    case 'conflict': return '他の端末が先に変えました。画面を開き直して、もう一度押してください。';
    case 'unloaded': return 'まだ読み込んでいます。少し待ってもう一度押してください。';
    case 'newer': return 'この部屋は新しい版のアプリで書かれています。アプリを読み直してください。';
    case 'rules_bad': return 'ルールが読めません。画面を開き直してください。';
    case 'settled': return 'この日は終わっています。';
    case 'voided': return 'この対局は取り消されています。ホームに戻って、別の対局を開いてください。';
    case 'held': return '止まっている点を先に片付けてください';
    case 'closing': return '対局終了を送っている最中です。終わるまで待ってください。';
    default: warnCode(e, w); return 'うまくいきませんでした。画面を開き直して、もう一度押してください。';
  }
}
function warnCode(e, x) { try { console.warn('[mj err]', e, x === undefined ? '' : x); } catch (_) { /* console が無い */ } } // 4o：サポート用にコードは console へ
const untilOk = (t) => t !== undefined && t !== null && t !== '' && !isNaN(new Date(t)); // until が読めない時は時刻を出さない
function hhmm(t) {
  const d = new Date(t);
  if (isNaN(d)) return 'しばらく';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
const RULE_LABEL = {
  players: '人数', rate: 'レート', start_pts: '持ち点', return_pts: '返し', uma: 'ウマ',
  chip_pt10: 'チップ1枚の pt', shugi_pt10: '祝儀1枚の pt', tobi_pt: '飛び賞', '(unknown)': '知らない設定', '(object)': 'ルール',
};
export function ruleLabel(k) { return Object.prototype.hasOwnProperty.call(RULE_LABEL, k) ? RULE_LABEL[k] : ''; } // 4o：知らない鍵は '' （英字の鍵を出さない）

/* ── ログイン ── */
let loginUi = null;
const SESSION_WAIT_MS = 5000; // 鍵の引き直しが電波で長引く時（倉庫の部品は最大30秒やり直す）は、端末に残っている同じ人で先に進む（2b §6 O4）
/* 返しは user か null だけ（印の型は作らない・2b §2）。null＝本当にログインしていない時だけ */
export async function currentUser() {
  if (hold) return new Promise(() => { /* 再設定の札の間・ホームへ移る間は、頁を始めない（だれの物も読まない・/r/ の部屋に入らない） */ });
  const s0 = storedAuth();
  const g = sb().auth.getSession().then((r) => (r && r.data && r.data.session) || null, () => null);
  const late = {};
  const s = s0 ? await Promise.race([g, new Promise((ok) => setTimeout(() => ok(late), SESSION_WAIT_MS))]) : await g;
  if (s === late) return realUser(s0.user);
  const u = realUser(s && s.user);
  if (u) return u;
  if (!storedAuth()) return null;
  const a = await authCheck();
  return a.kind === 'out' ? null : a.user;
}
/* ID-TSUNAGU §1：ログインの後の門＝名前が無いと倉庫で確かめた時だけ「あなたの名前」の画面を出し、決めるまで続きを出さない（読めない時は通す）。
 * needLogin・showLogin の続き・ホームの currentUser の道の全部がここを通る（taikyoku／league／senseki／/r/ の入口）。 */
export async function afterLogin(user) {
  try { await nameGate(user); } catch { /* 名前の門が落ちた＝通す（§1・読めない時と同じ） */ }
}
/* ログインしていなければ共通のログイン画面を出し、入ったら onUser(user) を呼ぶ。onOut＝ログインしていないと決まった時だけ（頁のログインの箱を出す） */
export async function needLogin(onUser, onOut) {
  const u = await currentUser();
  if (u) { await afterLogin(u); onUser(u); return; }
  if (onOut) onOut();
  showLogin(onUser);
}
/* ★呼びごとの onUser を持つ★（部品は mount の1回しか作らない＝最初の cb を閉じ込めると、2回目の showLogin の続きが捨てられる）
 * 部品の setNewPass は ok(null) を返すことがある＝その時は今の人を引き直してから渡す */
let loginNext = null;
export function showLogin(onUser) {
  if (!globalThis.ExallyLogin) throw new Error('exally-login.js が読めていません');
  loginNext = onUser || null;
  if (!loginUi) {
    loginUi = globalThis.ExallyLogin.mount({
      app: '麻雀の点数・精算',
      brand: '🀄 ' + APP,
      brandSub: '',
      theme: themeFromCss(),
      note: '一度ログインすれば、次からは自動で入れます。戦績はアカウントごとに残ります。',
      sb: sb(),
      link: CARD ? { token: LINK.t, email: LINK.m, url: globalThis.SUPA.url, key: globalThis.SUPA.key, dead: LINK_DEAD, end: endCard, other: otherOnDevice, quit: leaveCard } : null,
      onLogin: async (user) => {
        if (CARD) { leaveCard(); return; } // 札で始まったタブ＝必ず読み直す
        const u = user || (await currentUser());
        const next = loginNext; loginNext = null;
        modoruOff();
        if (u && next) { await afterLogin(u); next(u); }
      },
    });
  }
  loginUi.show();
}
/* ★色は css/app.css の :root の変数だけが持つ★＝部品は hex しか受けないので、その場で読んで渡す */
function themeFromCss() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return { bg: v("--c-haikei"), card: v("--c-men"), line: v("--c-sen"), accent: v("--c-kon"), accentDark: v("--c-kon"), title: v("--c-ji"), muted: v("--c-ji-usui"), ink: v("--c-ji"), link: v("--c-kon"), danger: v("--c-aka"), shadow: "rgba(0,0,0,.08)" };
}
export async function logout() {
  await sb().auth.signOut({ scope: 'local' });
}

/* ── 入った部屋の覚え（人ごと・端末の中だけ） ── */
const ROOMS_KEY = (uid) => 'mj-rooms:' + uid;
export function myRooms(uid) {
  try {
    const a = JSON.parse(localStorage.getItem(ROOMS_KEY(uid)) || '[]');
    return Array.isArray(a) ? a : [];
  } catch { return []; }
}
/* room＝{room_id, kind, name, role, token?}（kind＝'shared'｜'solo'・古い控えは kind 無し＝shared・番号は持たない＝古い控えに在っても出さない。token は作った人か URL で入った人だけが持つ＝URL を回せる） */
export function rememberRoom(uid, room) {
  const a = myRooms(uid).filter((x) => x.room_id !== room.room_id);
  const old = myRooms(uid).find((x) => x.room_id === room.room_id) || {};
  a.unshift({ ...old, ...room, at: Date.now() });
  localStorage.setItem(ROOMS_KEY(uid), JSON.stringify(a)); // A15g §3.2b：切らない（token・A6 の消した印・送りの残りを落とさない・履歴に上限を作らない）
}
/* 控えの行だけを書き換える（★並びと at を変えない＝rememberRoom の unshift を通さない★・2d §3／B3b-1 約束④⑦）。
 * 部屋の rules・closed を足す時に使う。控えに無い部屋は何もしない（null）。返し＝書き換えた後の行 */
export function patchRoom(uid, roomId, patch) {
  const a = myRooms(uid);
  const i = a.findIndex((x) => x.room_id === roomId);
  if (i < 0) return null;
  a[i] = { ...a[i], ...patch, at: a[i].at };
  localStorage.setItem(ROOMS_KEY(uid), JSON.stringify(a));
  return a[i];
}
export function forgetRoom(uid, roomId) {
  localStorage.setItem(ROOMS_KEY(uid), JSON.stringify(myRooms(uid).filter((x) => x.room_id !== roomId)));
}

/* ── この端末で前に使った名前（人ごと・端末の中だけ・A33 a33_sadame v1）＝並べ方は lib/name-hist.mjs。倉庫は触らない ──
 * 読めない＝空・書けない＝黙って前のまま（画面は描き直す） */
const NAMES_KEY = (uid) => 'mj-names:' + uid;
export function namesRead(uid) {
  try { const a = JSON.parse(localStorage.getItem(NAMES_KEY(uid)) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
const namesPut = (uid, a) => { try { localStorage.setItem(NAMES_KEY(uid), JSON.stringify(a)); } catch { /* 書けなくても前のまま */ } };
export function namesAdd(uid, nm) { namesPut(uid, histAdd(namesRead(uid), nm)); hideDrop(uid, nm); }
export function namesRename(uid, oldNm, newNm) { const a = namesRead(uid), b = histRename(a, oldNm, newNm); if (JSON.stringify(a) !== JSON.stringify(b)) namesPut(uid, b); hideDrop(uid, newNm); }
export function namesDrop(uid, nm) { namesPut(uid, histDrop(namesRead(uid), nm)); }
/* FIX2 §10・§12（fix2_meibo_sadame v4.1）：この端末で［消す］を押した名前の nameKey＝候補から隠す（倉庫の人も端末の人も）。上限 300（古い物から落とす）・読めない＝空・書けない＝黙って前のまま
 * 読み書きはこの3つだけ。また足した（namesAdd）・直した（namesRename）名前は外す */
const HIDE_KEY = (uid) => 'mj-names-hide:' + uid;
export function hideRead(uid) {
  try { const a = JSON.parse(localStorage.getItem(HIDE_KEY(uid)) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x) : []; } catch { return []; }
}
const hidePut = (uid, a) => { try { localStorage.setItem(HIDE_KEY(uid), JSON.stringify(a)); } catch { /* 書けなくても前のまま */ } };
export function hideAdd(uid, nm) { const k = nameKey(nm); if (!k) return; const a = hideRead(uid).filter((x) => x !== k); a.push(k); hidePut(uid, a.slice(-300)); }
function hideDrop(uid, nm) { const k = nameKey(nm), a = hideRead(uid); if (k && a.includes(k)) hidePut(uid, a.filter((x) => x !== k)); }

/* ── 部屋の URL（/r/<token>・設計図 §6） ── */
export function roomUrl(token) {
  return location.origin + '/r/' + token;
}
/* 道から token を取るのは lib/url-token.mjs の urlEntry（URLBROKEN 12-07・大文字も受ける・切れた URL を知らせる） */

/* ── 小物 ── */
export const $ = (id) => document.getElementById(id);
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function uuid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

/* ── PWRESET（パス再設定のメールのリンク・12-07 行き止まり／12-25 PWRESET-HITO／12-25 入れ替わり） ──
 * ★リンクの券（# の access_token・type=recovery）を createClient より前に控え、URL から外す★＝倉庫の部品に読ませない
 *   ＝誰もログインさせない・今入っている人に触らない・別のタブに合図（PASSWORD_RECOVERY）も流れない。
 * 札は券が在る時だけ出し、送るのもその券だけ（js/exally-login.js の link）＝変わるのは必ずリンクの人。
 * 券はこのタブの sessionStorage（読み直しで続く・使えない台では続かないだけ）。決めた・切れた・やめた・寿命を過ぎた、で消す。
 * 期限切れ（#error）・券の無い目印＝URL を掃除して普通に始める（入っている人は塞がない・居なければログイン欄に訳の字）。 */
const LINK_ERR = /(^|[#&?])(error|error_code|error_description)=/;
const RESET_IN = /(^|[#&?])(pwreset=1|type=recovery)(&|$)/;
const LINK_DEAD = 'このリンクは使えません（期限切れか使用済み）。もう一度［パスワードを忘れた］から送ってください';
const LINK_KEY = 'mj-pwlink';
function putLink(v) { try { if (v) sessionStorage.setItem(LINK_KEY, JSON.stringify(v)); else sessionStorage.removeItem(LINK_KEY); } catch { /* 置けない台＝この頁の間だけ */ } }
function claims(t) {
  try {
    let p = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    while (p.length % 4) p += '=';
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0))));
  } catch { return null; }
}
/* v＝{ t:券, s:リンクの人, m:その人のメール, until:札の寿命（受け取った時刻から数える＝時計のずれた端末でも開いた時は出る） }｜null・dead＝使えないリンクで来た */
function takeLink() {
  let hash = '', search = '';
  try { hash = String(location.hash || ''); search = String(location.search || ''); } catch { return { v: null, dead: false }; }
  const all = hash + '&' + search, q = new URLSearchParams(hash.slice(1)), t = q.get('access_token');
  let v = null, dead = false, had = null;
  try { had = sessionStorage.getItem(LINK_KEY); } catch { /* 無い物として進む */ }
  if (LINK_ERR.test(all)) dead = true; // 前の券も捨てる
  else if (t && q.get('type') === 'recovery') {
    const c = claims(t);
    if (c && c.sub) v = { t, s: c.sub, m: String(c.email || ''), until: Date.now() + (Number(q.get('expires_in')) || 3600) * 1000 }; else dead = true;
  } else {
    try { v = JSON.parse(had || 'null'); } catch { v = null; }
    if (!v || !v.t || !v.s || !(v.until > Date.now())) v = null;
    if (!v && (had || RESET_IN.test(all))) dead = true;
  }
  putLink(v);
  if (t || LINK_ERR.test(all) || RESET_IN.test(all)) {
    try {
      const sp = new URLSearchParams(search);
      for (const k of ['pwreset', 'error', 'error_code', 'error_description']) sp.delete(k);
      if (sp.get('type') === 'recovery') sp.delete('type');
      const s = sp.toString();
      history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
    } catch { /* 消せなくても、倉庫の部品は URL を読まない */ }
  }
  return { v, dead };
}
const { v: LINK, dead: linkDead } = takeLink();
const CARD = !!(LINK && globalThis.ExallyLogin); // この読み込みは再設定の札で始まった（読み直すまで変わらない）
let hold = CARD;
export const inRoomUrl = () => /^\/r(\/|$)/.test(location.pathname); // 部屋の URL で送ったメール＝戻り先も部屋の URL。別の人のまま読み直すと、その人が部屋に入ってしまう
/* 決めた（ok）・切れた時に部品が呼ぶ。端末に人が入っていれば true＝［とじる］だけの知らせ（ログイン欄を出さない）。
 * ★決めた本人は false★＝倉庫はパスを変えるとその人の他のログインを切る＝古いログインで中を開かず、入り直してもらう */
function endCard(ok) {
  putLink(null);
  const u = deviceUser();
  return !!u && !(ok && u.id === LINK.s);
}
/* 決めた後のログイン欄を押した時に部品が訊く：待つ間に、別のタブでリンクの人でない人が入ったか */
function otherOnDevice() {
  const u = deviceUser();
  return !!u && u.id !== LINK.s;
}
/* 札を離れる（やめる・とじる・入れた）＝今入っている人で始め直す */
function leaveCard() {
  putLink(null);
  const u = deviceUser();
  if (u && u.id !== LINK.s && inRoomUrl()) location.replace('/'); else location.reload();
}
async function resetLinkGate() {
  if (CARD) { showLogin(null); return; }
  if (!linkDead || !globalThis.ExallyLogin) return;
  if (inRoomUrl() && deviceUser()) { hold = true; location.replace('/'); return; }
  if (await currentUser().catch(() => null)) return;
  showLogin(() => location.reload());
  loginUi.error(LINK_DEAD);
}
resetLinkGate().catch(() => { /* 門が落ちても頁は普通に動く */ });
