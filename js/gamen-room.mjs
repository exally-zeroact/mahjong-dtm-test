/* gamen-room.mjs — ★対局の1ページと、その先の画面（直す・人を選ぶ・精算・ルール）★
 * =============================================================================
 * 正の絵（司さんに出した一番新しい版・memory/mahjong_tataki_2026-11-20/）：
 *   対局＝mahjong_nyuryoku4_v122（①表は1回ずつ伸び10回分で止まる・計は下に固定 ②「n回」を押すと直す ③直す画面）
 *   精算＝mahjong_seisan_v153／人を選ぶ＝mahjong_namae_v155／ルール＝mahjong_home_v154 ③
 * mountRoom(el, { me, room, showShare, bar, page })＝showShare が無い（部屋なしの対局）時は［部屋名と URL］を出さない
 *   bar({ back, onBack, title, right, onRight, ten })＝上の帯（‹ 戻る・題・右の字・ten＝［点数］の行き先）を変える
 * ★窓に説明の字を置かない★（司さん 11-20「赤丸の説明いらん」）＝窓は名前・大きい数（pt×レートの点）・チップ／祝儀の行だけ。
 *   チップ・祝儀の「1枚＝」と横の数はレートで換えた点（レートなしの卓は pt）。
 * 状態は lib/room-state.mjs（端末の写し）。押した事は mj_write の op の組にして未送信の並びに積む。
 * 2d（2d_sadame.md v2.1 §3）：WRITE_READY=true＝並びを mj_write へ送り（sendOutbox）、mj_read で読み直して写しを置き換える（sync）。
 *   送りと読みは1つの部屋で1本ずつ（lane）。置き換えは倉庫の st→migrateState→roomGate→並びを先頭から当て直す。
 *   置き換えない時＝st.needs_upload（端末だけの写し・2e まで）／控えが closed で並びが在る（約束③）／先頭に sent_at（送った印）が在り決まっていない。
 *   開催は倉庫で決める（shared は開いた時に作らない・最初の点で mj_read→無ければ [session_add, table_add] を直に送る）。
 * A6（a6_sadame v1.3・司さん 11-23「部屋を消せない」）＋A27（a27_sadame v1.1）：［ルール］の頁の［部屋を終える］の下に［部屋を消す］（owner だけ・リーグの対局は外す）。印 mj-pending-delete:<uid>:<rid>＝同じ op_id で送り直す。
 *   通った（か印が在る時の gone）＝この端末の並び・終える印を消し、控えの行に deleted_at→ホーム（A28：消した部屋は戻せない・どこにも出さない）。印の無い gone＝控えに gone:true（ホームのカードに出さない・次の ok の読みで外す）。
 * B3b-1（gamen_b3b_sadame.md v4.1）：［ルール］の頁に［部屋を終える］（kan か owner・shared で終えていない部屋だけ）。
 *   送る前に必ず flushMerge(true)→未送信0 の門（頁を出す時・窓を開く時・窓の［部屋を終える］の3回）。印 mj-pending-close:<uid>:<rid>＝同じ op_id で送り直す。
 *   書く口は writeBlocked()＝控えの closed か、印がある間（closing）＝commit・plusMinus・flushMerge の3口で止める。
 *   終えた部屋は読み専（見るだけ）・足し①（closed で未送信が在る）は精算と窓の額を出さない。
 * 2c-2f 合図（2c2f_sadame.md v1.2 §2）：部屋を開いたら控えの channel_key の公開の合図に入る（shared で終えていない部屋だけ）。
 *   送る＝mj_write が ok と read_ver（数）を返したら今の管から {v: read_ver} を1回（SUBSCRIBED の時だけ・待たない・失敗は捨てる）。
 *   受け＝v が since より大きい時だけすぐ sync（読み中・送り中は syncAgain）。読みの始めと始めの間は AIZU_GAP_MS（間が足りない読みは遅らせて必ず読む）。
 *   mj_read の返しの room.channel_key が控えと違えば控えを書き換えて付け直す（roomInfo＝takeRead の門より前）。± のまとめは 0.3秒。
 * D2（d2_sadame.md v1.1 §3・絵 mahjong_league_v157 ②）：mountRoom の league＝{ league_id }＝リーグの対局（taikyoku.html?room=<id>&league=<league_id>）。
 *   読みは mj_read 'league'（{league_id, since?}）・写しの鍵 mj-league:<uid>:<league_id>・並び mj-league-out:…・league と days の控え mj-league-info:…。
 *   applyOps に opts.scope＝{league_id, isL, rules, rules_alt, rules_alt2, days}（lib §2）。合図は部屋の channel_key のまま。
 *   上の［卓1］［卓2］…は何卓でも横に流す（今の卓が見える所へ）・L にだけ［＋卓］（rules_alt／rules_alt2 の在る日は主／もう一方の組を選ぶ）。
 *   L：開いている最後の日を開く・無ければ今日で session_add（5x：期間の門は外した・消したリーグは帯「このリーグは消されました。」で作らない・dup は読み直して開く）。L でない入：開いている日を開く・無ければ待つ帯。
 * 卓の取り違えの守り（§3 止め2・ふつうの部屋でも）：選んだ卓は読み直しの後も残す（消えた・取り消された時だけ1つ目へ・帯）。
 *   入力・人を選ぶは開いた時の table_id に結ぶ（保存はその卓へ）・± のまとめの鍵は 卓|人|種（流す時もその卓へ）。
 * L でない入の1回目（§3 止め1）：リーグの日で L でない人は、半荘0本の卓でも table_seats を送らない（席は hanchan_start の seats だけ）。
 */
import { snapContentOk, emptyState, applyOps, tableView, chainView, tableChain, leagueDayWindows, colOrder, needOf, WHO, sessionSeisan, sessionBreakdown, leagueSeisan, leagueBreakdown, custList, outList, tenChanged, tableRate, rateModeOf, checkEntry, pickSession, sessionSig, migrateState, readArgs, sessionOfRef, roomGate, gateText, orderIdx, canon, tobiUsed, bustedSeats, yakiUsed, yakiR, yakiV, OPS_MAX, CELL_MAX, LOST_MAX, sameKey } from '../lib/room-state.mjs';
import { histBack } from './appbar.mjs'; // HOMEHIST-B §3
import { heldInfo, outboxStep, retryDelay, holdHead, dropHead, canSend, heldClosed, aizuSendV, aizuReadV, AIZU_GAP_MS, unholdBusy, heldAny, stripOldHuman } from '../lib/outbox.mjs';
import { fromMarks, marksFromOrder, sameTie, tapMark, labels } from '../lib/kamicha.mjs';
import { poolMap, seatBusy } from '../lib/read-pool.mjs'; // 4l：倉庫の読みの席（人ごとに同時4本）を踏まない並べ読み
import { orderCovered } from '../lib/needs-order.mjs'; // A13 §6：保存した人が見た同点の組だけ ton_order が効く
import { nameKey } from '../lib/name-key.mjs';
import { nextSeq, takes, gaveTo } from '../lib/tab-room.mjs'; // UNSENT-2TAB：同じ部屋を2つのタブで開いた時の持ち主
import { lostText, mochiLines } from '../lib/drafts.mjs'; // DRAFTS-PEEK：打ちかけを消さずに字の行にする
import { leaguesAllOk } from '../lib/list-safe.mjs'; // ONEBAD N5
import { pickRoomLeague } from '../lib/room-league.mjs'; // LGNOLID
import { leagueRank, tableChains, tableRank, completeOf } from '../lib/league-rank.mjs'; // D3（d3_sadame v1.3）：リーグの途中経過
import { nextSeats, baseSeats, rounds, hanPos, newPos, hasKai, curKai } from '../lib/league-round.mjs'; // L A23（l_sadame v1.3 §1 A23）：リーグの日の次の半荘の人（卓の席 t.seats が正・他の卓と重なれば選ぶ）
import { meiboErr, nameCheck, memberOp, memberUse, offText, pressOp } from '../lib/meibo.mjs'; // 8b A25r（a25r_sadame v2.1）：対局の画面の［名簿を直す］＝リーグの名簿と同じ部品
import { esc, uuid, sb, patchRoom, forgetRoom, rpc, rpcRaw, ownerPage, otherHere, tabCover, errText, myRooms, ROOM_DEFAULT, namesRead, namesAdd, namesRename, namesDrop, hideRead, hideAdd } from './gamen-core.mjs'; // 2b：mj_read・mj_write は rpcRaw（ログインの誤りなら鍵を1回引き直す・電波は送り直しの道）
import { mountRules, ruleKeyErr, swapPlayers } from './gamen-rules.mjs';
import { linkView } from '../lib/tsunagi.mjs'; // ID-TSUNAGU §2b：つないだ1行・ask（12-05 司さん「ごちゃごちゃ」＝名簿の［招待］［つながりを外す］は画面から外した）
import { revertPlan } from '../lib/revert.mjs'; // K-2（k2scr_sadame v3.1 §2）：履歴の1組を逆向きの普通の op にする（押した時の写しで作り直す）
import { pickStart } from './rules-memory.mjs'; // A20 §1-7：途中で人数を押した時の覚え（A14 mj_my_rules・gamen-taikyoku と同じ取り込み）
import { rulesOk } from '../lib/rules.mjs';
import { sharePass } from '../lib/share-pass.mjs'; // NEARBY v3.6 §1：近くに出した②③のパスの行
import { comboOf, playersLabel } from '../lib/players-label.mjs'; // yon3 v1.1 §4 止め2・止め6
import { mulS, addS } from '../lib/safe-int.mjs'; // A18 §2：画面で掛けない（safe の外は null）
import { fitNums, fitFive, nm5, autoNm5, fitInp } from './fit-num.mjs';
const N5 = (n) => nm5(n, esc), C5 = (c, n) => '<span class="' + c + ' nm5" title="' + esc(n) + '">' + esc(n) + '</span>'; // NAMEALL（12-11 司さん「揃えろ」）：人の名前は全部 .nm5（1行・5字まで全部・6字から…）
if (typeof document !== 'undefined') { if (document.body) autoNm5(document.body); else document.addEventListener('DOMContentLoaded', () => autoNm5(document.body)); } // 4g：窓と表の大きい数が枠を越える時だけ縮める
import { wireKeypad } from './kenban.mjs'; // A17：点の鍵盤も A8 の部品（−→1→0 で −10・入っている数は最初の数で置き換え・他の釦を押しても下の空きを残す）

const WRITE_READY = true; // 2d：倉庫の mj_read が入った（送る所は sendOutbox・直に送るのは開催の始めの startShared だけ）
const KEY = (uid, rid) => 'mj-room:' + uid + ':' + rid;
const OUT = (uid, rid) => 'mj-outbox:' + uid + ':' + rid;
// 2d の印：この端末の写しが倉庫から読んだ物（か作った時の空）＝無くて写しか並びが在れば 2d より前の端末だけの物＝needs_upload（2d §3）
const SYNCED = (uid, rid) => 'mj-synced:' + uid + ':' + rid;
export function markSynced(uid, rid) { try { localStorage.setItem(SYNCED(uid, rid), '1'); } catch { /* 書けなくても次の読みで付く */ } }
// LGTAKUWAKE：卓分けの名前は折らない。NAMEWRAP v3（12-11 司さん「デフォで5文字はいるように・それ以上は…」）と同じ＝先頭5字が入るまで字を縮める（8px まで）・6字からは…で切る（札の title に全部の名前）。画面の幅が変わった時（回転・窓）も 14px から測り直す
function lwFit() { const sp = [...document.querySelectorAll('#pLwList .r-lw-slot > span')]; if (!sp.length) return; /* 12-11 コンサル（b2 の絵）：390 で「こっちゃん」が「こっち…」・280 で札ごとに字の大きさが違う＝頁の札は全部1つの大きさ（全角5字が一番狭い札に入る大きさ・14px より大きくしない）。字の幅は小数で測る（scrollWidth は丸めるので僅かのはみ出しで…が出ていた） */ for (const e of sp) { e.style.fontSize = ''; e.style.maxWidth = ''; } const cs = getComputedStyle(sp[0]), base = parseFloat(cs.fontSize) || 14, avail = Math.min(...sp.map((e) => e.getBoundingClientRect().width).filter((w) => w > 0)); if (!(avail > 0) || !isFinite(avail)) return; const cv = document.createElement('canvas').getContext('2d'); cv.font = [cs.fontStyle, cs.fontWeight, base + 'px', cs.fontFamily].join(' '); const w5 = Math.max(cv.measureText('あああああ').width, cv.measureText('ＭＭＭＭＭ').width); let f = w5 > 0 ? Math.min(base, Math.floor(base * (avail - 2) / w5 * 10) / 10) : base; const tw = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; }; const set = () => { for (const e of sp) e.style.fontSize = f < base ? f + 'px' : ''; }; set(); while (f > 8 && sp.some((e) => [...e.textContent].length <= 5 && tw(e) > e.getBoundingClientRect().width - 0.5)) { f = Math.round((f - 0.5) * 10) / 10; set(); } /* NAMEALL3：札も入る限り全部（6字で切らない） */ }
if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) document.fonts.ready.then(lwFit); // 字の形が届いた後にもう一度（届く前に測ると幅が違う）
if (typeof window !== 'undefined') window.addEventListener('resize', lwFit);
/* BIG8-YOMU：表の頭の名前（fitFive）は hyouFit の後で同じ順に測る（下の hyouAll）＝ここで先に測らない */ // NAMEALL（12-11 テスト版）：表の頭の名前の大きさは描いた時だけ決めていた＝向きを変えて狭くなると5字が…になった＝幅が変わったら決め直す
// BIG8-YOMU：点の表の数（pt・順位と素点）を 10px まで縮め、それでも4人までの表が箱に入らない（表を広げる・横に流れる）時は、その表を
// 人を縦に並べる形（.r-stk：回ごとに「名前 pt 順位 素点」を1人1行・入らなければ順位と素点は次の段の右）にする。幅が変わったら測り直す（広くなれば表に戻る）
const HYOU_B = { min: 10, grow: true, gap: 6, same: true, fitCols: 5, hardMin: 10 }, HYOU_S = { min: 10, space: true, grow: true, gap: 6, same: true, fitCols: 5, hardMin: 10 };
// 数を合わせ（表か縦の形かを決め）、その後で頭の名前を5字の大きさにする＝描いた時・幅が変わった時・字が届いた時は必ずこの順
function hyouAll(root) {
  hyouFit(root); fitFive(root, '.r-hyou', 'thead .nm');
  // BIG8-YOMU 直し：頭の名前が「先頭5字＋…」で 8px より小さくなる表（280 のリーグ等）は、数と同じく人を縦に並べる形にする
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const t of root.querySelectorAll('table.r-hyou:not(.r-stk)')) if ([...t.querySelectorAll('thead .nm')].some((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 8)) hyouStk(t);
}
function hyouStk(t) {
  t.classList.add('r-stk'); t.style.minWidth = '';
  for (const e of t.querySelectorAll('td b, td small')) { e.style.fontSize = ''; e.style.whiteSpace = ''; e.style.overflowWrap = ''; e.style.wordBreak = ''; e.style.maxWidth = ''; e.style.marginLeft = ''; e.style.marginRight = ''; }
}
function hyouFit(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const t of root.querySelectorAll('table.r-hyou')) { t.classList.remove('r-stk'); t.style.minWidth = ''; }
  fitNums(root, '.r-hyou td b', HYOU_B, true);
  fitNums(root, '.r-hyou td small', HYOU_S, true);
  for (const t of root.querySelectorAll('table.r-hyou')) {
    const w = t.closest('.r-hyou-wrap');
    if (!t.style.minWidth && !(w && w.scrollWidth > w.clientWidth + 0.5)) continue;
    hyouStk(t);
  }
  // BIG8-YOMU 直し（12-12 コンサル nm8-room-440：2列目の「4位 −1,899,999,900」だけ2段＝行の高さがそろわない）：表の形の表で、
  // 小さい字（n位 素点）が1段の升と2段の升が混ざる時は、その表の空白のある升を全部「順位の下に数」の2段にそろえる
  for (const t of root.querySelectorAll('table.r-hyou:not(.r-stk)')) {
    const sm = [...t.querySelectorAll('td small')].filter((e) => e.getClientRects().length);
    const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter((q) => q.width > 0.5).map((q) => Math.round(q.top))).size; };
    const mixed = [...t.querySelectorAll('tbody tr')].some((tr) => { const ls = [...tr.querySelectorAll('td small')].filter((e) => e.getClientRects().length).map(lines); return ls.length > 1 && Math.min(...ls) !== Math.max(...ls); });
    if (!mixed) continue;
    for (const e of sm) {
      const n = e.firstChild, s = e.textContent || '', i = s.indexOf(' ');
      if (i < 0 || !n || n.nodeType !== 3 || e.childNodes.length !== 1) continue;
      const w = (a0, b0) => { const r = document.createRange(); r.setStart(n, a0); r.setEnd(n, b0); return r.getBoundingClientRect().width; };
      e.style.whiteSpace = 'normal'; e.style.overflowWrap = 'normal'; e.style.wordBreak = 'normal';
      e.style.maxWidth = (Math.max(w(0, i), w(i + 1, s.length)) + 0.5) + 'px'; e.style.marginLeft = e.style.marginRight = 'auto';
    }
  }
}
if (typeof window !== 'undefined') { let hr = 0; window.addEventListener('resize', () => { if (!hr) hr = requestAnimationFrame(() => { hr = 0; hyouAll(document); }); }); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => hyouAll(document)); }
const POLL_MS = 10000;               // 読み直し（頁が見えている間だけ）
const STALE_MS = 30000;              // 最後に倉庫の物を入れてからこれを越えたら「最新を読めていません」
const SENT_MAX_MS = 6 * 24 * 3600e3; // op_results は7日で掃除（schema.sql:1162）＝送った印から6日を越えた未決の先頭は送らずに held stale
const LG_SWITCHED = new Set(); // LGNOLID：?league 無しで開いたリーグの部屋をリーグの表へ移すのは部屋ごとに1回まで（その後でふつうの部屋へ戻った人はそのまま）
const SHARE_REOPENED = new Set(); // SHARE v2.1 §2-5：控え solo→倉庫 shared の開き直しは部屋ごとに1回まで（写しが通らない時も回らない）
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
/* mj_read を直に呼ぶ（gamen-core の rpc() は data だけで error・status を落とす＝約束⑤と同じ形）。返し＝{data,error,status} か {error} */
/* P5（p5_sadame v1.3 §4）：a＝readArgs の {v:3, sessions, since?}（mountRoom の読み）か since（数・null）＝その時は {v:3} と since だけ（★v を付ける＝最後の3開催＋取り消していない最後だけが来る★） */
export async function readRoom(rid, a, as) {
  const args = a && typeof a === 'object' ? a : a === null || a === undefined ? { v: 3 } : { v: 3, since: a };
  try {
    return await rpcRaw('mj_read', { p_room_id: rid, p_what: 'room', p_args: args }, as);
  } catch (e) { return { error: { message: String((e && e.message) || e) } }; }
}
/* D2：mj_read 'league'（返し＝{data,error,status} か {error}・readRoom と同じ形） */
export async function readLeague(rid, lid, since, as) {
  try {
    return await rpcRaw('mj_read', { p_room_id: rid, p_what: 'league', p_args: since === null || since === undefined ? { league_id: lid } : { league_id: lid, since } }, as);
  } catch (e) { return { error: { message: String((e && e.message) || e) } }; }
}
/* D2：リーグの控え（league＝D1 §2 の形・days＝その日の版）。'league' の返しが ok で league が在る時だけ書く */
const LINFO = (uid, lid) => 'mj-league-info:' + uid + ':' + lid;
export function saveLeagueInfo(uid, lid, d, rid) { // LEAGUE-SHUURYOU §5 v5 止め2：rid も控える（league の物に room_id が無い＝ホーム・league.html の帯の［開く］に使う）
  if (!d || typeof d !== 'object' || !d.league || typeof d.league !== 'object') return null;
  let r0 = null; if (!rid) { try { const o = JSON.parse(localStorage.getItem(LINFO(uid, lid)) || 'null'); if (o && typeof o.rid === 'string') r0 = o.rid; } catch { /* 前の rid が読めない＝無し */ } }
  const v = { league: d.league, days: Array.isArray(d.days) ? d.days : [], rid: rid || r0 };
  try { localStorage.setItem(LINFO(uid, lid), JSON.stringify(v)); } catch { /* 書けなくても読みのたびに置く */ }
  return v;
}
export function hasLeagueInfo(uid, lid) { try { return !!localStorage.getItem(LINFO(uid, lid)); } catch { return false; } }
let unmountPrev = null; // 開き直した時に前の部屋の読み・送り・時計を止める
/* 開いている部屋を閉じる（読み・送り・時計・合図を止める）＝別の部屋へ移る時（gamen-taikyoku の openRoom の頭・2c-2f） */
/* UNSENT-2TAB：この頁の番号（開いた順）。端末に書けない＝null＝今まで通り */
let PAGE = null;
try { const n = nextSeq(localStorage.getItem('mj-tab-seq')); localStorage.setItem('mj-tab-seq', String(n)); PAGE = n + '.' + uuid(); } catch { PAGE = null; }
const TAKE = 'mj-tab-take'; // ［ここで続ける］で開き直した印（このタブだけ・1回で消す）
export function leaveRoom() { if (unmountPrev) { const u = unmountPrev; unmountPrev = null; u(); } }
// この端末で前に使った名前（mj-names:<uid>）の読み書きは gamen-core の namesRead／namesAdd／namesRename／namesDrop だけ（A33 a33_sadame v1）
// 前の版の卓の人の控え（この端末だけ）。B1（b1_sadame_v2.md v2.1）から卓の席の正本は倉庫の t.seats（op table_seats）＝★もう書かない・開いたら消す★
const SEATS = (uid, rid) => 'mj-seats:' + uid + ':' + rid;

// 素点の差は + を付けない（司さん 11-21 夜「点を入れるところに＋なんかいるか？」）＝「1,000 多い／少ない」
const diffText = (d) => Math.abs(d).toLocaleString('ja-JP') + (d > 0 ? ' 多い' : ' 少ない');
const fmt = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('ja-JP');
const ptAbs = (pt10) => { const [i, d] = (Math.abs(pt10) / 10).toFixed(1).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d; }; // BIG8-YOMU（12-12 コンサル）：pt も素点・額と同じく 3桁ごとに「,」（小数1桁はそのまま）
const fmtPt = (pt10) => (pt10 > 0 ? '+' : pt10 < 0 ? '−' : '') + ptAbs(pt10);
const fmtCnt = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
// 3n：鎖の区切りの1つの部分の名（半荘が0の部分＝「0回目」「回なし」と言わない）。from＝その部分の最初の回の番・upto＝最後の回の番（半荘0なら from−1）
// 3o：半荘0の部分が2つ以上でも名が重ならない＝i（鎖の何番目の部分か）で「n度目のルール変更の後」（回＝半荘の番と混ぜない）
const partName = (i, from, upto) => (upto >= from ? null : i === 0 ? 'ルールを変える前' : i + '度目のルール変更の後');
const sign = (n) => (n > 0 ? 'plus' : n < 0 ? 'minus' : 'zero');
const BIG_TEXT = '数が大きすぎて計算できません'; // A18 §2：safe の外の額は出さない（窓・精算）
const md = (d) => (d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : '');
const hm = (iso) => { const d = new Date(iso); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// 点の箱に出す字（−は全角に揃える・コンサル 11-21 夜「合計の行は −・欄の薄い字は -」）＝toInt は − も読む
const boxNum = (n) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('ja-JP');
const toInt = (s) => { const t = String(s).replace(/[,，\s]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/^[−ー－]/, '-'); return /^-?\d+$/.test(t) ? Number(t) : NaN; };

function load(k, def) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? def : v; } catch { return def; } }
function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
/* P-b（pb_sadame v5.1）：同じ名前の人（他の端末が先に足した）で弾かれた組＝namedup { member_id: mA, name }。
 *   mA のまま名前だけ変えて送る（並びの人の番号は書き換えない・1人にはまとめない）。印の間は書きの門と送りの頭で止める。 */
const UUIDS = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ndOp(it, i) { // その組の op[i]（i が無い時は member_add がちょうど1つの組のその op）が member_add ならその op
  const ops = it && Array.isArray(it.ops) ? it.ops : [];
  const o = Number.isInteger(i) ? ops[i] : (ops.filter((x) => x && x.op === 'member_add').length === 1 ? ops.find((x) => x && x.op === 'member_add') : null);
  return o && o.op === 'member_add' && typeof o.member_id === 'string' ? o : null;
}
function ndMark(it, o) { const { held, sent_at, ...rest } = it; return { ...rest, namedup: { member_id: o.member_id, name: typeof o.name === 'string' ? o.name : '' } }; } // sent_at も消す（倉庫は組ごと書いていない）
// §1-1(c)：前から保存してある held dup（member_add がちょうど1つの組）を印に変える（mB は要らない）
function ndFix(list) {
  let ch = false;
  const out = list.map((it) => { if (it && it.held && it.held.err === 'dup' && !it.namedup) { const o = ndOp(it, null); if (o) { ch = true; return ndMark(it, o); } } return it; });
  return ch ? out : list;
}
/* 閉じる時に1秒まとめ（extra_add）を流す＝今開いている部屋の1つだけ（開き直しで古い部屋の物を呼ばない） */
let flushNow = null;
const closeOpen = (g) => { const { open, ...c } = g; return c; }; // P-a：open の印を外す（画面だけの印・倉庫へは送らない）
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { if (flushNow) flushNow(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && flushNow) flushNow(); });
}

const CELL_CONFLICT_T = '他の端末が先にこの回を直しました。‹ で戻って開き直し、もう一度入れてください。'; // 4o：手元の conflict（送らない）
// 4o（4o_sadame v5.1）：対局終了を残せなかった時の字（closeErr は字のまま・HELD_GATE の比べはそのまま）
export function closeErrText(r) {
  const e = r && r.err;
  if (e === 'conflict') return '他の端末が先に対局終了を残しました。画面を開き直して、精算を確かめてください。';
  if (e === 'range') return '精算の中身が大きすぎて残せません。大きすぎる点・チップを直してから、もう一度押してください。';
  if (e === 'closing') return '対局終了を送っている最中です。終わるまで待ってください。';
  return errText(r || {});
}
const SETTLED_T = 'この日は終わっています。卓は消せません'; // L §1 A25：締めたリーグの日の卓（err settled・l_sadame v1.3）
export function mountRoom(el, { me, room, showShare, onShare, bar, page: first, relogin, note, closedObi, reopen, league, view, fromList, sid: vSid, tid: vTid, fromHist, sk, hs, rk, m, toLeague, nearCtl }) {
  leaveRoom();
  const uid = me.id, rid = room.room_id;
  // D2：リーグの対局は写し・並びを部屋と別の鍵に置く（部屋の写しとリーグの日を混ぜない）
  const LG = league && typeof league.league_id === 'string' && league.league_id ? league.league_id : null;
  // 5v（5v_sadame_v2 §2）：戦績の［内容］＝リーグの対局を★見るだけ★で開く（リーグの時だけ）。shut()＝終えた部屋と同じく何も作らない・書かない・入れる釦を出さない
  const VIEW = view === true; // HISTVIEW §3：リーグでない部屋・solo も見るだけで開く（LG を要らなくした）
  const FROM_LIST = VIEW && fromList === true; // LGFIX v4 F2：一覧の［途中経過］から＝‹ は2段ともリーグ一覧
  const LASTT = LG ? 'mj_lglast:' + me.id + ':' + LG : null;
  const toList = () => { location.href = '/league.html?room=' + encodeURIComponent(room.room_id); };
  // LEAGUE-SHUURYOU v7.1：lgEnded() の元は1つ＝最後の読みの league.ended_at（saveLeagueInfo が LINFO に置いた物）。LG・lgInfo が無い時は false（ふつうの部屋は変わらない）
  const lgEnded = () => !!(LG && lgInfo && lgInfo.league && lgInfo.league.ended_at);
  const shut = () => !!room.closed || VIEW || lgEnded(); // v10.1：終えたリーグも閉じた部屋と同じく何も作らない・書かない
  let viewSid = VIEW && typeof vSid === 'string' && vSid ? vSid : null; // 5v §3：見るだけの時に選んだ日（null＝一番新しい日）・HISTVIEW：戦績の行の開催
  const viewTid = VIEW && typeof vTid === 'string' && vTid ? vTid : null; // HISTVIEW 任意3：戦績の行の卓（その開催に在り取り消していなければ先に引く）
  const MINE = VIEW && fromHist === true && typeof hs === 'string' && hs ? new Set(hs.split(',').filter(Boolean)) : null; // HISTMINE（司さん 12-14「つかさから入った対局の履歴ならおれの対局だけを見せるようにしろ」）：戦績の行で数えたその人の半荘だけ出す（座っていない回戦・卓は出さない）
  const kaiPick = new Map(); // KAISENTAKU：見るだけのリーグの日＝回戦ごとに選んだ卓（kai→table_id・この頁の中だけ）
  const FROM_HIST = VIEW && fromHist === true; // HISTVIEW §5：戦績の［対局の履歴］から＝‹ は戦績のその人の頁
  const HB = histBack({ sk, rk, m }), toHist = () => { location.href = HB.url; }; // HOMEHIST-B：［対局履歴］から＝同じ月の履歴へ
  const KEYR = LG ? 'mj-league:' + uid + ':' + LG : KEY(uid, rid);
  const OUTR = LG ? 'mj-league-out:' + uid + ':' + LG : OUT(uid, rid);
  // UNSENT-2TAB：後から開いた頁がこの部屋を持つ。前の頁は端末にも倉庫にも書かない（書くと後の頁の未送信の点が消える）
  const TABK = 'mj-room-tab:' + OUTR;
  if (!VIEW && PAGE) {
    try {
      const force = sessionStorage.getItem(TAKE) === OUTR; sessionStorage.removeItem(TAKE);
      if (takes(localStorage.getItem(TABK), PAGE, force)) localStorage.setItem(TABK, PAGE);
    } catch { PAGE = null; }
  }
  const gave = () => { if (VIEW || !PAGE) return false; try { return gaveTo(localStorage.getItem(TABK), PAGE); } catch { return false; } };
  const tabStop = () => { if (!gave()) return false; tabCover(uid, true); return true; }; // 押した操作の入口：しなかった事を必ず案内で言う
  const keep = (k, v) => { if (!VIEW && !gave()) save(k, v); }; // 5v S2：見るだけは並び（OUTR）・写し（KEYR）を端末に保存しない（読んだ物はこの頁の中だけ）
  let lgInfo = LG ? load(LINFO(uid, LG), null) : null; // { league, days }
  const isL = () => !!(lgInfo && lgInfo.league && lgInfo.league.l === true);
  const lgGone = () => !!(LG && lgInfo && lgInfo.league && lgInfo.league.voided === true); // 5x §6：消したリーグ＝日を作らない・帯
  const scope = () => (LG && lgInfo && lgInfo.league ? { league_id: LG, isL: isL(), rules: lgInfo.league.rules, rules_alt: lgInfo.league.rules_alt || null, rules_alt2: lgInfo.league.rules_alt2 || null, days: lgInfo.days || [] } : null);
  // lib §2：scope の組が通ると返しに days（新しい日の版を足した物）＝控えの days を置き換える
  const takeDays = (a) => { if (LG && lgInfo && a && a.ok && Array.isArray(a.days)) { lgInfo = { ...lgInfo, days: a.days }; try { localStorage.setItem(LINFO(uid, LG), JSON.stringify(lgInfo)); } catch { /* 次の読みで置く */ } } };
  const aopts = (x) => { const sc = scope(); return { now: new Date().toISOString(), roomRules: room.rules, ...(sc ? { scope: sc } : {}), ...(x || {}) }; };
  // 古い形の写し（st.v が 2 でない）は形だけ直す（値は変えない・needs_upload＝倉庫へ上げるのは 2d）。
  // 直した時は古い並び（古い形の op）を捨て、★並びを先に保存してから写しを保存★（途中で落ちても次に開けば同じ直しになる）
  // ③-0 の門（yakitori_custom_v1.md v7〜v7.3）：gate が ok でない部屋は帯だけ出して return＝表・入れる所を1つも作らない・並びも積まない・保存しない
  const mig = migrateState(load(KEYR, emptyState()));
  const gateOnly = (g) => {
    bar({ back: 'ホーム', title: '対局' });
    el.innerHTML = '<div class="r-red" id="rGate"><b>' + esc(gateText(g)) + '</b></div>';
  };
  // P-a §1-4：保存した並びに open の組が在る＝前の頁が 0.3秒の間に落ちた→open を消して普通の組（gateOnly の早い return より前で消す）
  { const o0 = load(OUTR, []); if (Array.isArray(o0) && o0.some((g) => g && g.open)) keep(OUTR, o0.map((g) => (g && g.open ? closeOpen(g) : g))); }
  if (mig.gate.mode !== 'ok') { gateOnly(mig.gate); return; }
  let st = mig.st;
  if (!st.settles) st.settles = [];
  let outbox = mig.migrated ? [] : load(OUTR, []);
  { const f = ndFix(outbox); if (f !== outbox) { outbox = f; keep(OUTR, outbox); } } // P-b §1-1(c)：開いた時
  const ndAt = () => outbox.findIndex((it) => !!it.namedup); // P-b：印の組（無ければ -1）
  let ndDraft = null, ndErr = null, ndFocus = false; // P-b §1-4：新しい名前の打ちかけ（描き直しでも残す）
  { const o2 = stripOldHuman(outbox); if (o2 !== outbox) { outbox = o2; keep(OUTR, outbox); } } // P10b §3：古い端末の held human は印だけ外して普通に送る（点は捨てない）
  if (mig.migrated) { keep(OUTR, outbox); keep(KEYR, st); }
  let page = first || 'room'; // room | edit | pick | seisan | rules
  let entry = null;
  let prefill = null; // E2 §6：始めがぶつかった（open／new）＝読み直した後にその回を開いて、この端末が打った数を空いた箱へ入れる
  let picking = null;
  let viewSnap = false;
  let confirming = false; // 入っていない物があるまま終える時の確かめ（開いている画面の間だけ）
  let endAsk = false;     // A27 §1：部屋の頁の［対局終了］を押した印＝精算の頁を描いた1回だけ使う（頭で必ず下ろす・精算の頁を離れたら下ろす）
  let closeErr = null;    // 対局終了を残せなかった時の err
  let goHome = false;     // A11→12-04：［対局終了］の送りの最中（押し手を止める）。送り切っても結果の画面に残る（司さん「結果の画面にいくやろが」＝自動でホームへ行かない）
  let lgDone = false; // D3 §2：リーグの記録を全部読めた印＝st の外・頁の中だけ（保存しない・開いた時は false・completeOf で読みのたびに決める）
  let eOkAt = 0, eOkX = -99, eOkY = -99; // DBLTAP：［入れる］／［直す］を押した時刻と所＝0.7秒内に同じ所（±24px）へ来た2回目のタップは次の［n回目の点を入れる］を開かない（離れた所の押しは通す）
  let tgAsk = false; // TBLGONE v2 §3：［卓を戻して送る］の確かめを出している
  let takuDel = null; // L §1 A25：［卓を消す］の確かめを出している卓（鎖の頭）
  let rkAll = false; // CHIPUCHIWAKE v1.3（12-14 司さん）：途中経過・結果の全体の順位の［ポイント］［合計］＝false がポイント（初め）・並びはどちらもポイント（lib）
  let tKai = null; // 5w §4（v2.3 §3）：途中経過で卓ごとに選んだ回戦＝Map(鎖の頭→no)・null／無い・範囲の外＝その卓の一番新しい
  const nextH = { busy: false, p: null, msg: null, words: { closed: 'この部屋は終わりました（終えています）。次の対局へは進めません。', upload: 'この端末の点をまだ部屋に入れていません。入れてから、もう一度押してください。', offline: '電波がつながってから、もう一度［始める］を押してください。' } }; // 5w §3：［次の対局へ］の直送の押し中・字（人を選ぶ頁）・NEXTOFF：門の字は［次の対局へ］の言い方（words 無し＝名簿の［戻す］の字）
  let nextNote = null; // 5w §3：［次の対局へ］が他の端末に先を越された字（卓の頁の釦の下）
  let lgAsk = false, lgOk = false; // L §1 A23（l_sadame v1.3 止め2）：［リーグを終了］の卓2つ以上の確かめ＝lgAsk は出している頁（'room'|'seisan'）・lgOk は［締めてホームへ］を押した印
  let pmErr = null;       // チップ等の［−］［＋］が弾かれた時の字（黙らない・v1.1）
  // mochi v4.7 §4：［対局前の得点 ▾］＝開いているか・打ちかけ { tid, vals: { member_id: 字 }, rate: 字, adding: 字|null }（描き直しで残す・頁の中だけ）・弾かれた時の字
  let mochiOpen = false, mochiForm = null, mochiMsg = null;
  const backH = { busy: false, p: null, msg: null, key: null }, mochiBackH = { busy: false, p: null, msg: null }; // 3x R3：消した人を戻す直送の押し中・字（選ぶ頁・対局前の得点）
  let dropAllAsk = false; // P6g §3：［全部捨てる］の確かめの段
  let lgDropAsk = false; // LEAGUE-SHUURYOU v8.1 止め2・§5：［この端末の分を捨てる］の確かめを出している
  let lost = null; // LEAGUE-SHUURYOU v11.1 S2(A)：終えた時に拾った打ちかけの行（この頁の間は消さない）
  let result = false; // LEAGUE-SHUURYOU v7・v8.1 止め1：結果の画面の印（真偽だけ・D は描くたびに今の st から決める・終えたリーグだけ立つ・下ろさない）
  let lgEndQ = null; // §2：［リーグを終了］の確かめ { op_id（確かめを開いた時に1つ・返らない押しは同じ op_id）, busy, msg }
  const HELD_GATE = '止まっている点を先に片付けてください'; // P6g §4 書きの門の字
  // K-2（k2scr_sadame v3.1 §1・§3）：［変更履歴］の頁＝{ groups, more, next, loading, err }（頁の中だけ・保存しない）・帯の字・送りを待っている組
  let hist = null, histSeq = 0, histMsg = null, histWait = null;
  const HIST_NG = '変わったので取り消せません';
  let ruleNote = null;    // C4 §3：開いていた卓が区切られて鎖の最後へ移った時の帯（次に書くまで出す）
  let ruleMsg = null;     // C4 §2：［このルールにする］（A20 で「次の回から」を消した）が通らなかった時の帯（ルールの頁）
  let ruleCtl = null;     // ルールの頁の打てる形（読み直しで描き直す時に打ちかけを残す）
  let ruleMem = null, ruleMemSeq = 0, ruleMemo = false; // A20 §1-7：覚えの読み（null＝まだ・'loading'・{memory}）・古い返しを捨てる番号・「読めない」帯を出す印
  let meBusy = false, meOp = null, meMsg = null, meRead = false; // C2-0（c20_sadame v2.1）［これは私］の直送（返りが切れた時は同じ組だけ同じ op_id）
  let ruleBusy = false, ruleOp = null, pendingRule = null; // table_rules の直送（返りが切れた時は同じ op_id）・並びを送り切ってから送る続き
  const cn = (x) => canon(JSON.parse(JSON.stringify(x === undefined ? null : x))); // JSON を通してから鍵の順に左右されない字（倉庫の jsonb を回っても同じ・v4.3）
  let mergeTimer = null; // P-a：± は押した時に並びの最後の open の組へ入る（最後に押してから 0.3秒で閉じて送る・記憶だけの merge はやめた）
  let fixing = null;      // C4 §3b：精算の内訳で［直す］を開いている前の卓の枚 { t, m, kind }
  // TAPDBL（SIM-ZEN G2 NG1・NG2）：頁が替わる釦の2度押しの2つ目が、同じ所に出た次の頁の釦（［人を替える］・人の札）を押していた＝押した直後 0.4秒は★同じ所（30px 以内）★の決めた釦の押しだけを捨てる（場所が違う押し・時間を空けた押しは通す）
  let tapQ = null; // { to, x, y, sel }
  const quietTap = (ev, sel) => { if (ev && ev.detail > 0 && Number.isFinite(ev.clientX)) tapQ = { to: performance.now() + 400, x: ev.clientX, y: ev.clientY, sel }; }; // AU3 S9d：人の押しの時だけ印を置き直す（［対局終了］の後に画面が自分で押す［対局終了］＝detail 0 で印を消さない＝消すと2度押しの2つ目が確かめの［対局終了］を通していた）
  el.__tapQ = () => tapQ; // 同じ el に組み直しても今の組の印を読む（聞き手は el に1つだけ）
  if (!el.dataset.tapq) { el.dataset.tapq = '1'; el.addEventListener('click', (ev) => { const q = el.__tapQ && el.__tapQ(); if (!q || performance.now() > q.to) return; if (ev.target instanceof Element && ev.target.closest(q.sel) && Math.abs(ev.clientX - q.x) <= 30 && Math.abs(ev.clientY - q.y) <= 30) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true); }
  const kumiDraft = new Map(); // 12-02 総当たり2 P1：組替えの選ぶ頁で［始める］の前に ‹ で戻った時の選びかけ（卓の id → 席・端末の中だけ）
  const seatDraft = new Map(); // 12-07 SIM R3：ふつうの部屋で［人を替える］→選ぶ→（［始める］の前でも後でも）点を入れずに戻った時の選んだ席（卓の id → { seats, han＝その時の鎖の半荘の数 }・端末の中だけ・半荘が増えたら使わない）
  const chainHan = (tid) => seenN(tid); // 12-07 本番前 taiketsu 止め：取り消した半荘も数える（増えるだけ）＝他の端末が取り消して入れ直しても数が戻らず、取り消した席を出さない
  let rirekiBack = false; // RIREKI：対局履歴の［n回］から開いた点の頁＝戻る・直した後は対局履歴へ
  const toRoom = () => { if (picking && picking.reK === 'new' && picking.tid) kumiDraft.set(picking.tid, picking.seats.slice()); else if (picking && !picking.only && !picking.nx && picking.tid && tOf(picking.tid) && !lgDay(tOf(picking.tid)) && picking.seats.length) seatDraft.set(picking.tid, { seats: picking.seats.slice(), han: chainHan(picking.tid) }); if (entry && !entry.hanchan_id && entry.picked && tOf(entry.tid) && !lgDay(tOf(entry.tid))) seatDraft.set(entry.tid, { seats: entry.seats.slice(), han: chainHan(entry.tid) }); tKai = null; takuDel = null; endAsk = false; lgAsk = false; lgOk = false; page = rirekiBack && page === 'edit' ? 'rireki' : 'room'; rirekiBack = false; entry = null; picking = null; viewSnap = false; confirming = false; closeErr = null; pmErr = null; fixing = null; ruleCtl = null; ruleMsg = null; ruleMem = null; ruleMemSeq++; ruleMemo = false; hist = null; histSeq++; histMsg = null; histWait = null; render(); };

  if (!room.rules) {
    bar(FROM_HIST ? { back: HB.back, onBack: toHist, title: '対局' } : { back: 'ホーム', title: '対局' });
    el.innerHTML = '<p class="setsumei">この部屋のルールはまだこの端末に届いていません。</p>' +
      (showShare && !VIEW ? '<button class="btn" id="rShare">部屋名と URL</button>' : '');
    if (showShare && !VIEW) el.querySelector('#rShare').onclick = showShare;
    return;
  }
  const g2 = roomGate(st, room.rules); // room.rules が入った後に部屋の rules も見る
  if (g2.mode !== 'ok') { gateOnly(g2); return; }
  try { localStorage.removeItem(SEATS(uid, rid)); } catch { /* 消せなくても使わない */ }
  st.rules = room.rules; // 卓を作る時のルール（op では送らない＝倉庫は開催日のルールを使う・§3 table_add）
  const shared = room.kind !== 'solo'; // 古い控えは kind 無し＝shared
  // ★2d より前の写しと並び（v1.1 naoshi の止め）★：印が無く、写しに人か開催が在るか並びが空でない＝端末だけの物＝needs_upload（送らない・置き換えない・2e で上げる）
  if (WRITE_READY && !LG && !VIEW && !localStorage.getItem(SYNCED(uid, rid)) && !st.needs_upload && (st.members.length || st.sessions.length || outbox.length)) {
    st.needs_upload = true; keep(KEYR, st);
  }

  // ── 送りと読み（2d §3）──
  const LANE_WAIT = '読み込み中です。読めたらそのまま進みます。';
  const laneFree = async (ms = 8000) => { const t0 = Date.now(); while (lane && !dead && Date.now() - t0 < ms) await new Promise((s) => setTimeout(s, 100)); return !lane; }; // 3m F9
  let lane = false;        // 送りと読みは1本ずつ（送り中に次の送り・読みを始めない）
  let dead = false;        // 開き直した・頁を替えた（前の返しを捨てる）
  let shareWait = false, shareMsg = null; // SHARE v2.1 §2-1・§2-4：［共有］を押している間は止める・電波などの字
  let nearNow = null, nearWait = false, nearMsg = null, nearPass = null; // NEARBY v3.6 §1：近くに出ているか（倉庫の mj_read の near・null＝まだ読めていない）・押している間・字・②③のパス
  let mounted = false;     // 開き終えるまで送らない（開いた時の ensureTable の commit は開き終えた後の sync→kick で送る）
  let stopped = null;      // 'login'｜'gone'＝送りと読みを止める
  let loginErr = null;     // 'mj_session'｜'mj_reauth'
  let retryN = 0, retryTimer = null;
  let since = null;        // 写しを置き換えた時の read_ver（置き換えた時だけ進める）
  let lastIn = Date.now(); // 最後に倉庫の物を写しに入れた時（置き換えた時か same の時だけ）
  let gateNote = null;     // 読んだ st が newer・rules_bad の時の帯（置き換えない）
  // P5 §3・§4：並びの当て直しで unloaded が出た開催（次の読みで sessions に足す）・その置き換えで読み直した回数（1回まで）・読めない間の帯
  const want = new Set();
  if (VIEW && viewSid) want.add(viewSid); // HISTVIEW 任意4：'room' v3 は最後の3開催だけ＝見る開催を必ず頼む（:closedTable で最後の開催へ黙って落ちない）
  let unTry = 0;
  let loadNote = false;
  let startMsg = null;     // 開催を始められなかった時の字
  let startOp = null;      // 開催の直送の op_id（返りが切れた時に同じ op_id で送り直す）
  let startPress = false;  // UNSENT-2TAB：pendingStart は押した物か（開いた時に自分で始める物は案内を出さない）
  let pendingStart = null; // 並びを送り切ってから始める続き
  let shownTag = null;
  let syncAgain = false;   // 送り・読みの最中に頼まれた読み直し（1本が終わったら読む）
  // 4i（4i_sadame v6.1）：solo は開いた時に最初の読みを待つ（firstWait）＝読めた直後だけ開催を作る・押した時に端末だけで作るのは known()&&(offline()||fresh()) の時だけ
  let firstWait = false, firstTimer = null, pendingFirst = null, okAt = 0, psTimer = null;
  // ── 2c-2f 合図（2c2f_sadame v1.2 §2）：合図は読む切っ掛けを足すだけ（10秒の読み・見えた時・online・開いた時・30秒の札はそのまま） ──
  let chan = null, chanUp = false;       // 今入っている合図の管と、それが SUBSCRIBED か
  let lastReadAt = 0, gapTimer = null;   // 読みの始め（始めと始めの間を AIZU_GAP_MS 空ける・間が足りない読みは捨てずに遅らせる）
  function joinChan() {
    leaveChan();
    const key = room.channel_key;
    if (dead || !shared || room.closed || typeof key !== 'string' || !key) return; // 部屋なし（solo）・終えた部屋・名を知らない（一覧から入った＝最初の mj_read の後）は入らない
    let c = null;
    try {
      // P-e（pe_sadame v1.1 §1.3）：鍵つき（private）＝部屋の人だけが受ける（倉庫の決まり mj_rt_recv）。入る前に今の鍵を Realtime に渡す
      c = sb().channel(key, { config: { private: true } });
      chan = c;
      c.on('broadcast', { event: 'w' }, (m) => { if (chan === c) aizuIn(m && m.payload); });
      const go = () => { if (chan === c) { try { c.subscribe((s) => { if (chan === c) chanUp = s === 'SUBSCRIBED'; }); } catch { /* 10秒の読みが控え */ } } };
      let p = null;
      try { p = sb().realtime.setAuth(); } catch { /* 鍵が渡せなくても入ってみる（lib も入る時に鍵を引く） */ }
      if (p && p.then) p.then(go, go); else go();
    } catch { if (chan === c) { chan = null; chanUp = false; } } // 合図が使えなくても10秒の読みが控え
  }
  function leaveChan() {
    const c = chan; chan = null; chanUp = false;
    if (!c) return;
    try { const p = sb().removeChannel(c); if (p && p.catch) p.catch(() => {}); } catch { /* 外せなくても chan===c でない＝受けても読まない */ }
  }
  // P-e（pe_sadame v1.1 §1.3）：端末からは送らない＝合図は倉庫の commit（mj_w_signal）だけ（鍵つきに insert の決まりは無い）。呼ぶ所はそのまま（何もしない）
  function aizuOut() {}
  // 受け＝v が since より大きい時だけすぐ読む（★v は since に入れない★）
  function aizuIn(payload) {
    if (dead || stopped || aizuReadV(payload, since) === null) return;
    sync();
  }
  // 約束③・足し①（held は見ない）。P-a：± は押した時から並びに居る（閉じた部屋の open の組も outbox で数える）
  const closedHold = () => (!!room.closed || lgEnded()) && (outbox.length > 0 || !!st.needs_upload); // LEAGUE-SHUURYOU v7.1 止め1：終えたリーグで送れていない点が在る＝額を出さない
  // v11 S1(a)：先頭を送った印が在り、倉庫の「リーグは終わった」の断り（held.at='league'）がまだ＝入ったか確かめられない（「入りませんでした」と言わない）
  const headUnknown = () => lgEnded() && outbox.length > 0 && !!outbox[0].sent_at && !(outbox[0].held && outbox[0].held.at === 'league');
  // ── B3b-1 部屋を終える：印が在る間はずっと closing（網切れ・［もう一度］・ログインし直し・読み込み直しの後も・v4 止め2） ──
  const PCLOSE = 'mj-pending-close:' + uid + ':' + rid;
  const closingOn = () => { try { return !!localStorage.getItem(PCLOSE); } catch { return false; } };
  const writeBlocked = () => shut() || closingOn() || stopped === 'deleted'; // A6：消した後（ホームへ移るまで）は何も積まない
  const blockRes = () => ({ ok: false, err: shut() ? 'closed' : 'closing' });
  let closeUi = { open: closingOn(), msg: null, retry: false }; // 印が在れば確かめの窓を開いたまま（同じ op_id で送り直せる）
  let closeBusy = false;
  // A6：消す印（同じ op_id で送り直す・読み込み直しの後も2段目を開いたまま）
  const PDEL = 'mj-pending-delete:' + uid + ':' + rid;
  const delOn = () => { try { return !!localStorage.getItem(PDEL); } catch { return false; } };
  const dropDel = () => { try { localStorage.removeItem(PDEL); } catch { /* 消せなくても次の ok か gone で消す */ } };
  // F7 v4 M1：出るの印＝「出たかも（答えが分からない）」だけ。op_id には使わない（押すたびに新しい op_id）。答えが決まったら消す・入り直し（joined）でも消す
  const PLEAVE = 'mj-pending-leave:' + uid + ':' + rid;
  const leaveOn = () => { try { return !!localStorage.getItem(PLEAVE); } catch { return false; } };
  const dropLeave = () => { try { localStorage.removeItem(PLEAVE); } catch { /* 残っても後の gone をホームへ倒すだけ */ } };
  // A32 §4：開いた時に消す印が在る＝この頁では何も送らず積まずホームへ（送りはホーム）。stopped を先に立てて送り・積みを止める
  if (delOn()) { stopped = 'deleted'; setTimeout(() => { if (!dead) delLeave(); }, 0); }
  const staleRead = () => WRITE_READY && !stopped && !st.needs_upload && !closedHold() && Date.now() - lastIn > STALE_MS;

  function commit(ops) {
    if (tabStop()) return { ok: false, err: 'tab' };
    if (writeBlocked()) return blockRes(); // ★flushMerge より前で判じる★（終えた部屋・終える送りの最中は写し・merge・並びのどれも変えない）
    if (heldAny(outbox) || ndAt() >= 0) return { ok: false, err: 'held', msg: HELD_GATE }; // P-b §1-2：印の間も止める（写しに出ていない点を打ち直して2重に入る道） // P6g §4：held の間は書きの全部を止める（当て直しで held から後ろが画面から消え、入れ直すと2重）
    flushMerge(true); // 1秒まとめを先に並べる（並びの順＝押した順）
    const r = applyOps(st, ops, aopts());
    if (!r.ok) {
      if (r.res.err === 'unloaded') { const sid = sessionOfRef(st, outbox, r.res.at, r.res.id); if (sid) want.add(sid); loadNote = true; sync(); } // P5：その開催を読んでから
      return r.res;
    }
    st = r.state; takeDays(r);
    // needs_upload の部屋（古い写しを直した部屋）は写しが唯一の元＝並びに積まない（2d が写しから作る）
    if (!st.needs_upload) { outbox.push({ op_id: uuid(), ops }); keep(OUTR, outbox); }
    keep(KEYR, st); // ★並びを先・写しを後★
    ruleNote = null; takuNote = null; dupNote = null;
    sendOutbox();
    return { ok: true };
  }
  /* NEARBY v3.6 §1：部屋の頁の近くの行。持ち主・管だけが押せる。リーグ・見るだけ・終えた部屋は出さない
     12-16 司さん（絵に赤丸「こんないちいち説明みたいなんだすなや」）：説明の字（近くの人に出ています／出ていません）と［出さない］は出さない＝出ている時は行なし（部屋が開いている間ずっと出る・12-15 の決め）。
     出ていない時は［近くの人に出す］の釦だけ。［共有］から出した部屋だけ、卓で口で伝えるパスを「パス NNNN」と出す */
  const nearMine = () => room.owner === true || room.role === 'kan';
  function nearHtml() {
    if (!nearCtl || shut() || LG) return '';
    const b = (id, t) => '<button type="button" class="btn-s" id="' + id + '"' + (nearWait ? ' disabled aria-busy="true"' : '') + '>' + t + '</button>';
    let line = '';
    if (room.kind === 'solo') { if (room.owner === true && !st.needs_upload) line = b('rNearOn', '近くの人に出す'); }
    else if (nearNow === true) { if (room.from_share === true && nearPass) line = '<span>パス ' + esc(nearPass) + '</span>'; }
    else if (nearNow === false && nearMine()) line = b('rNearOn', '近くの人に出す');
    if (!line) return '';
    return '<div class="r-near" id="rNear">' + line + '</div>' + (nearMsg ? '<p class="r-check bad" id="rNearMsg">' + esc(nearMsg) + '</p>' : '');
  }
  let nearPassFor = null;
  function nearPaint() {
    // ②③のパス＝sharePass(url_token)（倉庫の pass と同じ・url_token が読めた時だけ）
    if (room.from_share === true && typeof room.token === 'string' && /^[0-9a-f]{32}$/.test(room.token) && nearPassFor !== room.token) {
      const tk = room.token; nearPassFor = tk;
      sharePass(tk).then((x) => { if (dead || room.token !== tk) return; nearPass = x; if (mounted) rerender(); });
    }
    if (mounted && !dead) rerender();
  }
  async function nearPress(k) {
    if (nearWait || !nearCtl) return;
    nearWait = true; nearMsg = null; render();
    let r = null;
    try { r = k === 'off' ? await nearCtl.off(room) : await nearCtl.on(room); } finally { nearWait = false; }
    if (dead) return;
    if (r && r.ok) nearNow = k !== 'off';
    nearMsg = r && !r.ok ? r.msg || null : null;
    render();
  }
  /* 控えに部屋の rules・closed を足す（★行だけ書き換える＝ホームの並びと at を変えない★・約束④⑦） */
  function roomInfo(r) {
    if (!r || typeof r !== 'object') return;
    const patch = {};
    if (r.rules && typeof r.rules === 'object' && cn(r.rules) !== cn(room.rules)) patch.rules = r.rules;
    if (r.closed === true && !room.closed) patch.closed = true;
    if (typeof r.owner === 'boolean' && r.owner !== (room.owner === true)) patch.owner = r.owner; // A6 §1：mj_read の room だけが boolean の owner を持つ（2台目の持ち主の端末にも［部屋を消す］）
    if (typeof r.role === 'string' && r.role && r.role !== room.role) patch.role = r.role; // F7 v4 M2：後から管になった（role_set・継ぎ）＝控えの役も倉庫に合わせる（出る時の字・［ルール］の出し）
    if (typeof r.channel_key === 'string' && r.channel_key && r.channel_key !== room.channel_key) patch.channel_key = r.channel_key; // 2c-2f：名が変わった（room_secret など）＝控えを書き換えて付け直す
    // SHARE v2.1 §2-2：倉庫の url_token は字（hex 32）の時だけ控えの token へ＝★null（古い部屋・閉じた部屋）は写さない・消さない★（作った端末の URL を残す）
    if (typeof r.url_token === 'string' && /^[0-9a-f]{32}$/.test(r.url_token) && r.url_token !== room.token) patch.token = r.url_token;
    if (typeof r.from_share === 'boolean' && r.from_share !== (room.from_share === true)) patch.from_share = r.from_share;
    if (typeof r.near === 'boolean' && r.near !== nearNow) { nearNow = r.near; nearPaint(); } // NEARBY v3.6 §1 ④：出ているかは倉庫から（開き直し・2台目・他の管理が消した時も）
    // SHARE v2.1 §2-5：別の端末で共有された＝控え solo・倉庫 shared → kind・name を写して1回だけ開き直す（購読・shared の形）
    const flip = r.kind === 'shared' && room.kind === 'solo';
    if (flip) patch.kind = 'shared';
    if (r.kind === 'shared' && typeof r.name === 'string' && r.name && r.name !== room.name) patch.name = r.name;
    if (!Object.keys(patch).length) return;
    Object.assign(room, patch);
    patchRoom(uid, rid, patch);
    if (flip && reopen && !SHARE_REOPENED.has(uid + ':' + rid)) { SHARE_REOPENED.add(uid + ':' + rid); reopen(); return; }
    st.rules = room.rules;
    if (patch.closed) { tgOff(); try { localStorage.removeItem(PCLOSE); } catch { /* 読めなくても closed が勝つ */ } if (!table && !closedHold()) setTable(closedTable()); } // 終わった＝終える送りの印は要らない
    if ((patch.channel_key || patch.closed) && mounted) joinChan(); // 2c-2f：新しい名へ付け直す（古い名は外す）・終えた部屋は外すだけ
  }
  /* A11 §1→12-04：送り切った（並び・1秒まとめ・続きが全部空）時に送りの印を下ろして結果の画面を描き直す（ホームへは飛ばない・［対局を続ける］［ホームへ戻る］は人が押す）。done 以外で終わった道は homeOff で落とす */
  function homeOff() { if (!goHome) return; goHome = false; rerender(); }
  function homeTry() {
    if (!goHome || dead || page !== 'seisan' || outbox.length || st.needs_upload || pendingRule || pendingStart) return false;
    if (fixing) { homeOff(); return false; } // A11-v2-1：［直す］の欄を開いて打っている間はホームへ飛ばない（打った枚を捨てない）
    goHome = false; rerender(); return true; // 12-04 司さん：結果の画面に残る（location.assign('/') をしない）
  }
  function loginStop(err) { homeOff(); stopped = 'login'; loginErr = err || 'mj_session'; clearTimeout(retryTimer); rerender(); }
  function goneStop() {
    if (!VIEW && delOn()) { delDone(); return; } // HISTVIEW 任意3：見るだけは片付けない（今の gone の字を出す）・A6：消す印が在る＝消した（前の返りが切れた）＝片付けてホームへ
    if (!VIEW && leaveOn()) { leaveDone(); return; } // F7 v4 M1：出る印が在る＝出るは通った（返りが切れた後の gone）＝片付けてホームへ
    homeOff(); stopped = 'gone'; clearTimeout(retryTimer); leaveChan();
    // A6 §1：この端末で消した部屋（deleted_at）は gone を足さない（戻す帯が残る）。他の人・持ち主の別の端末＝gone:true（ホームのカードに出さない・持ち主の別の端末の帯は倉庫の消した一覧から出る＝v1.4.3）
    const row = myRooms(uid).find((x) => x.room_id === rid);
    if (!(row && row.deleted_at) && room.gone !== true) { room.gone = true; patchRoom(uid, rid, { gone: true }); }
    rerender();
  }
  // 置き換えた後に描くのは room・seisan・rules の頁だけ（edit・pick は入れ物・focus・打ちかけを壊さない＝出る時に描く・v2 止め2）
  function rerender() { if (!dead && page === 'seisan' && fixing && el.querySelector('#sFixV')) return; /* A11-v2-1：［直す］の欄を打っている間は描き直さない（出る時・［入れる］で描く） */ if (!dead && page === 'hist') { render(); return; } if (!dead && ['room', 'seisan', 'rules', 'tochu', 'rireki'].includes(page)) render(); } // D3：途中経過も合図の読み直しごとに引き直す
  function tagKey() { return [liveTag(), staleRead(), stopped, gateNote, startMsg, outbox.length, heldInfo(outbox) && heldInfo(outbox).why, !!tblGone(), ndAt(), !!room.closed, closingOn(), closeBusy, leaveOn(), lgEnded(), headUnknown()].join('|'); } // LEAGUE-SHUURYOU v11 S1(a)：確かめの字が変われば描き直す
  function refreshTag() { if (!dead && tagKey() !== shownTag) rerender(); }

  /* 送り（約束⑤＝rpcRaw（sb().rpc と同じ {data,error,status}）を outboxStep へ） */
  async function sendOutbox() {
    if (VIEW) return; // 5v S2：見るだけは並びを送らない（何も倉庫へ書かない）
    if (!WRITE_READY || !mounted || dead || stopped || lane || st.needs_upload) { if (!lane) homeOff(); return; } // lane＝送りの最中（その返りが続ける）
    if (closedHold() && !headUnknown()) { homeOff(); return; } // 控えが closed で並びが在る＝送らない（倉庫は bad closed で返す・B3b-1 §0 止め3）／LEAGUE-SHUURYOU v11 S1(b)：終えたリーグで先頭が送った印つき＝同じ op_id でもう1回だけ送って確かめる（ok＝入っていた・bad league＝入らなかった）
    if (!canSend(outbox)) { homeOff(); return; }
    if (outbox[0].namedup) { homeOff(); return; } // P-b §1-2：印の組は送らない（前の組は送る・:449 で外れない印）
    if (gave()) { homeOff(); return; } // UNSENT-2TAB：送るのは後のタブ
    if (outbox[0].open) return; // P-a §1-3：open の組（押している最中）は送らない＝閉じる時（flushMerge）が送る
    if (offline() || otherHere(uid)) return; // 'online' を待つ・別の人がログインしている間も送らない（送った印を付ける前に見る・UNSENT-OWNER-A）（先回りはここ・outboxStep は返しの判じだけ）
    let head = outbox[0];
    if (head.sent_at && Date.now() - Date.parse(head.sent_at) > SENT_MAX_MS) {
      outbox = holdHead(outbox, 'stale'); keep(OUTR, outbox); homeOff(); refreshTag(); return; // 倉庫に入ったか確かめられない＝自動で送り直さない
    }
    if (!head.sent_at) { head = { ...head, sent_at: new Date().toISOString() }; outbox = [head, ...outbox.slice(1)]; keep(OUTR, outbox); } // ★送った印を先に保存★（v1 止め1）
    lane = true;
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: head.op_id, p_ops: head.ops }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false;
    if (dead) return;
    if (gave()) { homeOff(); tabSee(); return; } // UNSENT-2TAB：返りは使わない（同じ op_id で後のタブが送る）
    aizuOut(res && res.data); // 2c-2f：ok と read_ver ならその場で合図（待たない）
    if (!outbox.length || outbox[0].op_id !== head.op_id) { homeOff(); kick(); return; }
    const s = outboxStep(res);
    if (s.kind !== 'retry') { retryN = 0; clearTimeout(retryTimer); histSent(head.op_id); }
    if (s.kind === 'done') {
      outbox = outbox.slice(1); keep(OUTR, outbox);
      refreshTag();
      if (outbox.length) { sendOutbox(); return; }
      if (pendingStart || pendingRule) { homeOff(); kick(); return; }
      if (homeTry()) return; // A11
      sync(); return; // 送りで並びが空になった時に読み直す
    }
    if (s.kind === 'retry') { clearTimeout(retryTimer); retryTimer = setTimeout(() => sendOutbox(), retryDelay(retryN++)); refreshTag(); return; }
    if (s.kind === 'login') { loginStop(s.err); return; }
    if (s.kind === 'reload') { goneStop(); return; }
    if (s.kind === 'closed') { // 足し①：黙って捨てない＝その組と後ろは並びに残し（送り直さない）、写しもそのまま。控えに closed
      outbox = holdHead(outbox, 'closed'); keep(OUTR, outbox);
      homeOff(); roomInfo({ closed: true }); pendingStart = null; rerender(); return;
    }
    if (s.kind === 'conflict' && startConflict(head, s)) return;
    if (s.kind === 'stop' && s.err === 'dup' && s.at === 'name') { // P-b §1-1(a)：同じ名前で組ごと弾かれた（倉庫は書いていない）＝印にして送らない・帯で選ぶ
      const o = ndOp(head, res && res.data && Number.isInteger(res.data.i) ? res.data.i : null);
      if (o) { outbox = [ndMark(outbox[0], o), ...outbox.slice(1)]; keep(OUTR, outbox); pendingStart = null; startMsg = null; goHome = false; rerender(); return; }
    }
    outbox = [{ ...outbox[0], held: { err: s.err, ...(s.at !== undefined ? { at: s.at } : {}), ...(s.what !== undefined ? { what: s.what } : {}) } }, ...outbox.slice(1)]; // conflict・stop＝先頭で止める（後ろは送らない）・P6g：what も残す（busy の字）
    keep(OUTR, outbox);
    pendingStart = null; startMsg = null; goHome = false;
    rerender();
    if (s.at === 'league' && LG && !lgEnded()) sync(); // LEAGUE-SHUURYOU §2：リーグの断り＝読み直して ended_at（終えた）か voided（消した）かを知る
    if (s.err === 'bad' && s.at === 'table_id') sync(); // TBLGONE v2 S3：他の端末が卓を消したかを読み直して帯を決める（古い写しの「入れた物が足りません」で捨てさせない）
  }
  // E2 §6：hanchan_start が conflict {what:'open'|'new'}＝止めない。その op と、並びの後ろの同じ uuid の op を消し、読み直してからその回を開く
  //   （何も自動で送らない・打った数は空いた箱へ入れて見せる＝見ないまま捨てない）
  function startConflict(head, s) {
    const at = s.at;
    const so = head.ops.find((o) => o.op === 'hanchan_start');
    if (at && typeof at === 'object' && at.what === 'kai_old' && Number.isInteger(at.kai)) return kaiOldDrop(head, at, so); // STALEPT §5d：open/new より先に別の枝
    if (!so || !at || typeof at !== 'object' || (at.what !== 'open' && at.what !== 'new') || typeof at.hanchan_id !== 'string') return false;
    const gone = so.hanchan_id;
    // 消す op の中の数（始めの点＋後から同じ回へ打った cell_set・tobi_set）を全部拾う＝見ないまま捨てない
    const cells = so.cells.slice(); let tobiR = so.tobi_to && Array.isArray(so.tobi_to.r) ? so.tobi_to.r.slice() : []; let yakiL = Array.isArray(so.yaki_r) ? so.yaki_r.slice() : []; // A29 §5：やきとりの印も tobi_to と同じに拾う
    for (const it of outbox) for (const o of it.ops) { if (o.hanchan_id !== gone) continue; if (o.op === 'cell_set' && Number.isInteger(o.seat) && o.seat >= 0 && o.seat < cells.length) cells[o.seat] = o.value; if (o.op === 'tobi_set' && o.tobi_to && Array.isArray(o.tobi_to.r)) tobiR = o.tobi_to.r.slice(); if (o.op === 'yaki_set' && Array.isArray(o.yaki_r)) yakiL = o.yaki_r.slice(); }
    outbox = outbox.map((it) => { const ops = it.ops.filter((o) => o.hanchan_id !== gone); return ops.length === it.ops.length ? it : { op_id: uuid(), ops }; }).filter((it) => it.ops.length);
    keep(OUTR, outbox);
    prefill = { target: at.hanchan_id, seats: so.seats.slice(), cells, tobiR, yakiR: yakiL, seen: Number.isInteger(so.seen_n) ? so.seen_n : null };
    pendingStart = null; startMsg = null; since = null;
    refreshTag(); sync();
    return true;
  }
  // STALEPT §2(2)(3)：倉庫が kai_old（前の回戦の頁から送った始め・前の回戦の点が足りない半荘の戻し）＝その op の組を丸ごと消す（table_seats・tobi・yaki も）＋並びの後ろの同じ半荘の op も消す・帯に打った点・読み直す（prefill しない）
  function kaiOldDrop(head, at, so) {
    const uv = head.ops.find((o) => o.op === 'hanchan_unvoid' && o.hanchan_id === at.hanchan_id);
    if (!so && !uv) return false;
    const gone = so ? so.hanchan_id : uv.hanchan_id;
    let note;
    if (so) {
      const cells = so.cells.slice();
      for (const it of outbox.slice(1)) for (const o of it.ops) if (o.hanchan_id === gone && o.op === 'cell_set' && Number.isInteger(o.seat) && o.seat >= 0 && o.seat < cells.length) cells[o.seat] = o.value;
      note = at.kai + '回戦の点は入れていません（他の端末が［次の対局へ］を押しました）。打った点：' + typedText(so.seats, cells);
    } else note = kaiOldUnvoidT(at.kai);
    outbox = outbox.slice(1).map((it) => { const ops = it.ops.filter((o) => o.hanchan_id !== gone); return ops.length === it.ops.length ? it : { op_id: uuid(), ops }; }).filter((it) => it.ops.length);
    keep(OUTR, outbox);
    staleAdd(note);
    pendingStart = null; startMsg = null; since = null;
    rerender(); sync();
    return true;
  }
  // 4n：手元の写しで始めがぶつかった（他の端末の回が先に届いた）＝倉庫の conflict（startConflict）と同じに開く・何も送らない（並びに積んでいない）
  //   L A23 の人の替え（table_seats）が入った組は合わせられない＝打ちかけをそのまま残して字で知らせる（替えた人と点を消さない）
  function localConflict(ops, r) {
    const at = r.at, so = ops[0];
    if (so && so.op === 'hanchan_start' && at && typeof at === 'object' && at.what === 'kai_old' && Number.isInteger(at.kai)) { // STALEPT §2(1)：送らない・頁に残る・打った点は消さない・［対局に戻る］で今の回戦へ（打った点は帯に1回）
      const x = eErrSay(); x.textContent = kaiOldT(at.kai);
      const b = document.createElement('button'); b.className = 'btn btn-line'; b.id = 'eKaiOld'; b.textContent = '対局に戻る';
      const note = at.kai + '回戦の点は入れていません（他の端末が［次の対局へ］を押しました）。打った点：' + typedText(so.seats, so.cells);
      b.onclick = () => { staleAdd(note); toRoom(); };
      x.appendChild(b); return true;
    }
    if (!so || so.op !== 'hanchan_start' || !at || typeof at !== 'object' || (at.what !== 'open' && at.what !== 'new') || typeof at.hanchan_id !== 'string') return false;
    if (ops.some((o) => o.op === 'table_seats')) { const xr = chainView(st, so.table_id).rows.find((y) => y.hanchan_id === at.hanchan_id); eErrSay().textContent = '他の端末が先に ' + ((xr && hanText(so.table_id, at.hanchan_id, xr.no)) || '次の回') + (at.what === 'new' ? 'を入れました' : 'を始めました') + '。人を替えた回は合わせられないので、‹ で戻って開き直し、もう一度入れてください。'; return true; }
    prefill = { target: at.hanchan_id, seats: so.seats.slice(), cells: so.cells.slice(), tobiR: so.tobi_to && Array.isArray(so.tobi_to.r) ? so.tobi_to.r.slice() : [], yakiR: Array.isArray(so.yaki_r) ? so.yaki_r.slice() : [], seen: Number.isInteger(so.seen_n) ? so.seen_n : null };
    render(); return true;
  }
  // DUPVOID §1 v1.1：比べる相手＝打ち始めた時（seen_n）より後に入った回の全部（取り消していない・埋まった回・鎖の順）。seen_n が無ければ門の返した回だけ
  //   同じ＝打った席が全部その回の席に在り、点・飛び賞・やきとりの印が全部その回と同じ（止め2）。どれかと同じ→(a)・無ければ→(b) 一番前の候補を開く
  function dupCheck(p, x, typed) {
    const cv = chainView(st, x.table_id);
    const all = cv ? cv.rows.map((r) => st.hanchans.find((h) => h.hanchan_id === r.hanchan_id)).filter(Boolean) : [x];
    const after = Number.isInteger(p.seen) ? all.slice(p.seen) : [x];
    const cand = after.filter((h) => !h.voided && Array.isArray(h.cells) && h.cells.every((v) => v !== null));
    if (!cand.length) return false;
    const tk = p.seats.filter((m) => typed(m) !== null);
    const mset = (idx, seats) => idx.filter((i) => Number.isInteger(i) && i >= 0 && i < seats.length).map((i) => seats[i]).sort().join('|');
    const pT = mset(p.tobiR || [], p.seats), pY = mset(p.yakiR || [], p.seats);
    const same = (h) => tk.length > 0 && tk.every((m) => { const i = h.seats.indexOf(m); return i >= 0 && h.cells[i] === typed(m); })
      && mset(h.tobi_to && Array.isArray(h.tobi_to.r) ? h.tobi_to.r : [], h.seats) === pT && mset(Array.isArray(h.yaki_r) ? h.yaki_r : [], h.seats) === pY;
    const nm = (h) => { const r = cv ? cv.rows.find((y) => y.hanchan_id === h.hanchan_id) : null; return hanText(h.table_id, h.hanchan_id, r ? (r.no ?? r.vno) : h.no); };
    const hit = cand.find(same);
    if (hit) { toRoom(); dupNote = '他の端末が先に ' + nm(hit) + 'を同じ点で入れました。'; render(); return true; }
    const y = cand[0];
    startEntry(y.hanchan_id);
    if (!entry || entry.hanchan_id !== y.hanchan_id) return true; // 開けなかった（終えた部屋など）＝startEntry が描いた頁のまま
    const mine = tk.map((m) => nameOf(m) + ' ' + boxNum(typed(m)) + '点').join('・');
    const mk = (idx, w) => { const ms = (idx || []).filter((i) => Number.isInteger(i) && i >= 0 && i < p.seats.length).map((i) => nameOf(p.seats[i])); return ms.length ? '・' + w + ' ' + ms.join('・') : ''; };
    entry.note = '他の端末が先に ' + nm(y) + 'を入れました。あなたが打った点：' + (mine || 'なし') + mk(p.tobiR, '飛び賞') + mk(p.yakiR, 'やきとり') + '。同じ半荘なら、この頁で直してください。別の半荘なら［別の回として入れる］を押してください。';
    entry.alt = { ...p, target: y.hanchan_id, alt: true };
    render();
    return true;
  }
  // 読み直した写しに目当ての回が在れば開く（無ければ次の読みを待つ）
  function openPrefill() {
    const p = prefill;
    if (shut()) { prefill = null; return false; }
    const x = st.hanchans.find((h) => h.hanchan_id === p.target);
    if (!x) return false;
    prefill = null;
    const typed = (m) => { const j = p.seats.indexOf(m); return j >= 0 && Number.isInteger(p.cells[j]) ? p.cells[j] : null; };
    const xr = chainView(st, x.table_id).rows.find((y) => y.hanchan_id === x.hanchan_id);
    const noT = hanText(x.table_id, x.hanchan_id, xr ? (xr.no ?? xr.vno) : x.no); // 5w §5
    const missT = (seats) => { const ms = p.seats.filter((m) => typed(m) !== null && !seats.includes(m)); return ms.length ? '（' + ms.map((m) => nameOf(m) + ' ' + boxNum(typed(m)) + '点').join('・') + ' は、この回に居ないので入れていません）' : ''; }; // 4n 止め2
    if (!x.voided && x.cells.some((v) => v === null)) {
      startEntry(x.hanchan_id);
      const other = [];
      entry.seats.forEach((m, i) => { const t = typed(m); if (t === null) return; if (x.cells[i] === null) entry.cells[i] = boxNum(t); else if (x.cells[i] !== t) other.push(nameOf(m) + ' ' + boxNum(x.cells[i]) + '点'); });
      if (!entry.yakiR.length && p.yakiR.length) entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats); // A29 §5：他の端末がやきとりを付けていなければ打った印を入れる（付けていればその印＝空いた箱だけ埋める点と同じ）
      entry.note = other.length ? '他の端末が先に ' + noT + 'を入れました（' + other.join('・') + '）' : '他の端末が先に ' + noT + 'を始めました。空いた所に打った点を入れました。';
      entry.note += missT(entry.seats);
    } else if (!x.voided && !p.alt && dupCheck(p, x, typed)) {
      return true; // DUPVOID §1：(a) 同じ＝部屋へ・(b) 違う＝先に入った回を開いて比べる（新しい回を黙って作らない）
    } else {
      // Build note：目当ての回がもう埋まった（new）＝新しい回として打った数を残して開く（取り消した回・［別の回として入れる］を押した時だけ）
      startEntry(null);
      if (page === 'pick' && picking) { if (!picking.carry) picking.carry = {}; p.seats.forEach((m) => { const t = typed(m); if (t !== null) picking.carry[m] = boxNum(t); }); picking.tobiM = p.tobiR.map((i) => p.seats[i]); picking.yakiM = p.yakiR.map((i) => p.seats[i]); if (picking.reK) picking.reK = 'kae'; render(); } // 4n v3.1：reK の無い選ぶ頁（消した人・席なし・人数違い）でも打った点を人ごとに渡す（黙って消さない） // NINZUU-KAE §3：門で選ぶ頁へ行った時も打った点を人ごとに渡す
      if (entry && page === 'edit' && !entry.hanchan_id) { entry.seats.forEach((m, i) => { const t = typed(m); if (t !== null) entry.cells[i] = boxNum(t); }); entry.tobiR = p.tobiR.filter((i) => i < entry.seats.length); entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats); entry.note = '他の端末が先に ' + noT + 'を入れました。打った点は残しています。' + missT(entry.seats); }
    }
    if (page === 'edit') render(); // startEntry が描いた後に打った数を入れた＝描き直す（pick へ行った時は startEntry が描いた）
    return true;
  }
  /* UNSENT-2TAB：渡した後に見た時。預かっていた押し（読めたら・送れたら進む）はここで終わらせて案内に言う */
  function tabSee() {
    if (dead || !gave()) return false;
    const parked = !!pendingRule || !!pendingFirst || (!!pendingStart && startPress), had = parked || !!pendingStart;
    if (had) {
      if (pendingRule) ruleMsg = null;
      if (pendingStart || pendingFirst) startMsg = null;
      pendingRule = null; pendingFirst = null; pendingStart = null; clearTimeout(psTimer); psTimer = null;
    }
    if (parked || outbox.length) tabCover(uid, parked);
    if (had) rerender();
    return true;
  }
  function kick() {
    if (dead || lane) return;
    if (tabSee()) { if (syncAgain && !stopped) { syncAgain = false; sync(); } return; }
    if (syncAgain && !stopped) { syncAgain = false; if (sync()) return; } // sync の終わりでまた kick される（読みの間が足りず遅らせた時は送りを先に）
    if (pendingStart) {
      if (heldInfo(outbox) || ndAt() >= 0 || stopped) { pendingStart = null; startMsg = null; rerender(); return; }
      if (!outbox.length) { const t = pendingStart; pendingStart = null; clearTimeout(psTimer); psTimer = null; startShared(t, startPress); return; }
    }
    if (pendingRule) { // C4：並びを送り切ってから table_rules
      if (heldInfo(outbox) || ndAt() >= 0 || stopped) { pendingRule = null; ruleMsg = null; rerender(); }
      else if (!outbox.length) { const r = pendingRule; pendingRule = null; ruleMsg = null; sendRules(r); return; }
    }
    sendOutbox();
  }

  /* 読みの返しを写しへ（返し＝'ok' 置き換えた｜'same'｜'skip' 読めたが置き換えない｜'fail'｜'login'｜'gone'） */
  // D3 §2：読みのたびに「全部読めたか」を決め直す（置き換えた 'ok' だけ true・same はそのまま・他は false）
  function takeRead(res) { const k = takeRead0(res); if (LG) lgDone = completeOf(lgDone, { res, took: k }); if (k === 'ok' || k === 'same') okAt = Date.now(); return k; } // 4i：okAt＝この開きの中で倉庫と合った時（lastIn は開いた時に今が入るので使わない）
  function takeRead0(res) {
    if (!res || typeof res !== 'object') return 'fail';
    if (res.error) { if (outboxStep(res).kind === 'login') { loginStop('mj_session'); return 'login'; } return 'fail'; }
    const d = res.data;
    if (!d || typeof d !== 'object' || typeof d.ok !== 'boolean') return 'fail';
    if (!d.ok) {
      if (d.err === 'mj_session') { loginStop('mj_session'); return 'login'; }
      if (d.err === 'gone') { goneStop(); return 'gone'; }
      return 'fail';
    }
    if (room.gone === true) { room.gone = false; patchRoom(uid, rid, { gone: false }); } // A6 §1：読めた＝部屋は在る（戻された）＝gone を外す（same の読みでも）
    if (d.same) { lastIn = Date.now(); return 'same'; }
    if (outbox.length && gave()) return 'skip'; // UNSENT-2TAB：送らない並びを抱えたまま置き換えない
    roomInfo(d.room); // ★closed は写しを置き換える前に控えへ（約束⑦）・rules も控えへ（約束④）
    // LGNOLID（12-13）：?league 無しで開いた部屋がリーグの部屋＝写しを置き換えずにリーグの表で開き直す（shared は開いても何も作らない＝空の今日の卓を残さない）
    if (!LG && !VIEW && toLeague && Array.isArray(d.leagues) && d.leagues.length && !LG_SWITCHED.has(uid + ':' + rid)) {
      const lid = pickRoomLeague({ room, leagues: d.leagues, sessions: d.st && Array.isArray(d.st.sessions) ? d.st.sessions : [], daysOf: (l) => { try { const o = JSON.parse(localStorage.getItem(LINFO(uid, l)) || 'null'); return o && Array.isArray(o.days) ? o.days : []; } catch { return []; } } });
      if (lid) { LG_SWITCHED.add(uid + ':' + rid); toLeague(lid); return 'gone'; }
    }
    if (LG) { const li = saveLeagueInfo(uid, LG, d, rid); if (li) lgInfo = li; } // D2：L か・リーグの版・その日の版（置き換えない時も新しくする）
    if (st.needs_upload) return 'skip';              // 端末だけの写し＝2e まで倉庫の物で上書きしない
    if (closedHold()) return 'skip';                 // 約束③
    // P-a §1-6：± は押した時から並びに居る（open の組も下の当て直しで当たる）＝ここで閉じない
    if (outbox.length && outbox[0].sent_at && !outbox[0].held) return 'skip'; // 送った印が決まるまで置き換えない（先に同じ op_id で送り直す）
    const m = migrateState(d.st, room.rules);
    if (m.gate.mode !== 'ok') { gateNote = gateText(m.gate); return 'skip'; } // newer・rules_bad＝置き換えず帯
    gateNote = null;
    const base = m.st;
    if (!base.settles) base.settles = [];
    base.rules = room.rules;
    delete base.needs_upload;
    // 並びを先頭から当て直す。当たらない組はその組を held（err＝その返し）にして後ろは当てずに残す。止めてある組（held）から後ろも当てない
    let cur = base, stop = false;
    const nb = [], unSid = [];
    let unNo = false;
    for (const it0 of ndFix(outbox)) { // P-b §1-1(c)：読みの時も古い held dup を印に
      const it = { ...it0 };
      delete it.held_after_drop; // 当て直しを通った＝外す（止めた組が在れば先頭まで来た時にそこで止まる）
      if (!stop && (it.held || it.namedup)) stop = true; // P-b §1-2：印の組から後ろも当てない（点は並びに残る）
      if (!stop) {
        const r = applyOps(cur, it.ops, aopts());
        if (r.ok) cur = r.state;
        else if (r.res.err === 'unloaded') { // P5 §3：読んでいない開催への op＝held にしない・開催は置き換える前の写しと並びから引く
          const sid = sessionOfRef(st, outbox, r.res.at, r.res.id);
          if (sid) unSid.push(sid); else unNo = true;
          stop = true;
        } else {
          // P-b §1-1(b)：当て直しの member_add が dup（写しの dup は at を持たない＝room-state の member_add）＝held にせず印（どの組でも）
          const o = r.res.err === 'dup' && typeof r.res.member_id === 'string' && UUIDS.test(r.res.member_id) ? ndOp(it, Number.isInteger(r.res.i) ? r.res.i : null) : null;
          if (o && o.member_id !== r.res.member_id) { nb.push(ndMark(it, o)); stop = true; continue; }
          it.held = { err: r.res.err, ...(r.res.at !== undefined ? { at: r.res.at } : {}) }; stop = true;
        }
      }
      nb.push(it);
    }
    // ★unloaded が1つでも出た読みは skip★＝写し（st・KEY）も並びも置き換えない・保存しない・since も進めない
    if (unSid.length || unNo) {
      for (const x of unSid) want.add(x);
      if (unSid.length && !unNo && unTry < 1) { unTry++; syncAgain = true; return 'skip'; } // since 無しで1回だけ読み直す（kick の頭で sync）
      loadNote = true; return 'skip'; // 2回目も（か開催を引けない）＝並びはそのまま「読み込み中」の帯（何も捨てない）
    }
    unTry = 0; loadNote = false;
    outbox = nb; st = cur;
    keep(OUTR, outbox); keep(KEYR, st); // ★並びを先・写しを後★
    since = typeof d.read_ver === 'number' ? d.read_ver : null;
    lastIn = Date.now();
    if (Array.isArray(st.loaded)) for (const x of [...want]) if (st.loaded.includes(x) || (Array.isArray(st.absent) && st.absent.includes(x))) want.delete(x); // P5：読めた開催は頼み終わり（並びが触る間は readArgs が頼み続ける）
    if (!LG && !VIEW) markSynced(uid, rid); // HISTVIEW §4-2：見るだけは端末に印を書かない
    repick();
    return 'ok';
  }
  // P5 §4：room の読みの p_args＝lib の readArgs（並びが触る開催＋今の卓の開催）に want（unloaded が出た開催）を足す。sn が null＝since を付けない
  function roomArgs(sn) {
    const a = readArgs(st, outbox, table ? table.session_id : null, sn === null || sn === undefined ? null : sn);
    for (const x of want) {
      if (a.sessions.length >= 50) break;
      if (!a.sessions.includes(x)) a.sessions.push(x);
    }
    if (want.size) delete a.since; // P5 §3：unloaded の後の読み直し・まだ読んでいない開催を頼む読みは since を付けない（same で中身が来ない）
    return a;
  }
  const readSt = (sn) => (LG ? readLeague(rid, LG, lgDone ? sn : null, uid) : readRoom(rid, roomArgs(sn), uid)); // D3 §2：全部読めていない間は since を付けない（same で false のまま戻らない事を避ける） // D2：リーグの対局は 'league' を読む
  // 読み直しを頼む。返し＝今読み始めたか（false＝止まっている・1本の最中＝syncAgain・網が無い・間が足りず遅らせた）
  function sync() {
    if (!WRITE_READY || dead || stopped) return false;
    if (lane) { syncAgain = true; return false; }
    if (offline()) { refreshTag(); return false; }
    const wait = lastReadAt + AIZU_GAP_MS - Date.now(); // 2c-2f 連打の守り：読みの始めと始めの間を空ける（★捨てずに遅らせて必ず1回読む★）
    if (wait > 0) { if (!gapTimer) gapTimer = setTimeout(() => { gapTimer = null; sync(); }, wait); return false; }
    readNow();
    return true;
  }
  async function readNow() {
    lane = true; syncAgain = false; lastReadAt = Date.now(); // 今から読む＝これより前の頼みはこの読みで足りる
    if (firstWait && !firstTimer && !stopped) firstTimer = setTimeout(() => { firstTimer = null; if (!stopped) firstDone('timeout'); }, 4000); // 4i：読みが返らない時も4秒で開いた時の待ちを終える（作るかは決めない）
    const res = await readSt(since);
    lane = false;
    if (dead) return;
    const ln = loadNote, ld = lgDone, we = lgEnded(); // LEAGUE-SHUURYOU v10 止めA：この読みで初めて ended_at を見た＝skip でも描き直す
    const k = takeRead(res);
    if (dead) return; // LGNOLID：読みの中でリーグの表へ開き直した（toLeague）＝前の組は描かない
    if (firstWait && !(k === 'skip' && syncAgain)) firstDone(k); // 4i：unloaded の1回目の読み直し（:506）は待つ
    if (k === 'ok') entryFollow(); // A20 §1-2：入力中の読み直し＝鎖の最後の人数・ルールに付いて行く
    if (k === 'ok' && page === 'pick' && picking && picking.shownAct !== actKey()) renderPick(); // 8b §1-7：人を選ぶ頁も読み直しに付いて行く（別の端末で消した・戻した人）
    else if (k === 'ok' && page === 'pick' && picking) paintElse(); // LGSEATMARK：他の卓の席が替わった＝札の「卓n」を塗り直す
    if (!we && lgEnded()) render(); // v10 止めA：edit・pick・me に居ても（rerender の飛ばしを通らない）
    else if (k === 'ok' || ln !== loadNote || ld !== lgDone) rerender(); else refreshTag(); // P5：「読み込み中」の帯が立った・消えた時も描き直す // D3 §2：全部読めた印が変わった時も（読めなかった＝途中経過の数を消して帯と［もう一度］）
    if (meRead) { meRead = false; if (page === 'me') renderMe(); } // C2-0：taken・linked・dup の後の読み直しで名前の頁を描き直す（打ちかけの名前は残す）
    kick();
  }

  /* ── 卓を決める ── */
  // D2：卓がまだ無い時のルール＝リーグの対局はリーグの主のルール（人数の列）・ふつうは部屋のルール
  const baseRules = () => (LG && lgInfo && lgInfo.league && lgInfo.league.rules && typeof lgInfo.league.rules === 'object' ? lgInfo.league.rules : room.rules);
  let table = null, R = baseRules(), n = R.players, kieru = false;
  // STALEPT §2：前の回戦の点を入れなかった帯（部屋ごとの並び・✕ で閉じるまで・開き直し・読み直しでも消さない＝見ないまま捨てない）
  const STALEK = 'mj-stale:' + OUTR;
  let staleNotes = (() => { const v = load(STALEK, []); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; })();
  const staleAdd = (t) => { staleNotes = [...staleNotes, t].slice(-5); keep(STALEK, staleNotes); };
  const kaiOldT = (k) => '他の端末が［次の対局へ］を押したので、' + k + '回戦の点はもう入れられません。この点は入れていません。';
  const kaiOldUnvoidT = (k) => k + '回戦の点が足りない半荘は、次の対局へ進んだ後は戻せません';
  const typedText = (seats, cells) => seats.map((m, i) => (Number.isInteger(cells[i]) ? nameOf(m) + ' ' + boxNum(cells[i]) + '点' : null)).filter(Boolean).join('・') || 'なし';
  let dupNote = null;    // DUPVOID §1 (a)：他の端末が先に同じ点で入れた帯（次に書くか点の頁を開くまで出す）
  let takuNote = null;   // D2 §3 止め2：開いていた卓が消えた・取り消されたので1つ目へ移った帯（卓を選ぶか書くまで出す）
  let takuMsg = null;    // D2：［＋卓］が通らなかった字（errText way 'league'）
  let takuPick = false;  // LGMIX §4：rules_alt／rules_alt2 の在る日の［＋卓］＝主／もう一方の組を選ぶ所を開いている
  // C4 §3：卓を選ぶ所（ensureTable・repick・closedTable・startShared）は★鎖の最後の卓★（区切った前の卓は回を直す時だけ・回の卓のまま）
  const chainLast = (t) => { if (!t) return null; const ch = tableChain(st, t.table_id); return st.tables.find((x) => x.table_id === ch[ch.length - 1]) || t; };
  // LGFIX v4 F4：［再開］で開く卓＝この端末がこのリーグで最後に開いていた卓（今の日・取り消していない時）。見るだけ・終えた部屋は覚えない
  // STOPTAKU（STOPTAKU_sadame v4）：やめた卓の印＝鎖の最後の卓の stopped だけを見る（帯の stopped 変数と別）
  const stopT = (t) => { const lt = chainLast(t); return !!(lt && lt.stopped === true); };
  const liveHead = (sid) => dayHeads(sid).find((t) => !stopT(t)) || null; // やめていない1つ目の卓（全部やめた日は null＝今まで通り）
  const lastLgTable = (sid) => { if (!LASTT) return null; let id = null; try { id = localStorage.getItem(LASTT); } catch { return null; } const t = id ? st.tables.find((x) => x.table_id === id) : null; return t && !t.voided && t.session_id === sid && !(stopT(t) && liveHead(sid)) ? t : null; }; // STOPTAKU：最後に開いた卓をやめていれば、やめていない卓を先に
  function setTable(t) { if (t && LASTT && !VIEW) { try { localStorage.setItem(LASTT, t.table_id); } catch { /* 覚えられなくても1つ目を開く */ } }
    table = chainLast(t); R = table ? table.rules : baseRules(); n = R.players; kieru = R.kyotaku_end === 'kieru'; }
  const tOf = (tid) => chainLast(st.tables.find((x) => x.table_id === tid) || null); // 結んだ卓（入力・人を選ぶ）の今の鎖の最後
  // その日の卓（区切った鎖は頭だけ・取り消した卓は出さない）＝［卓1］［卓2］…の並び（倉庫の st の順）
  const dayHeads = (sid) => st.tables.filter((t) => t.session_id === sid && !t.voided && !st.tables.some((x) => x.next_table_id === t.table_id));
  // その日の1つ目の卓（取り消していない卓を先に）
  const firstTable = (sid) => liveHead(sid) || dayHeads(sid)[0] || st.tables.find((t) => t.session_id === sid) || null; // STOPTAKU：やめていない卓を先に
  // D2：mj_read 'league' はそのリーグの日だけを返し、日に league_id を付けない（schema.sql の st.sessions）＝リーグの対局の頁では在る日は全部リーグの日
  const lgSess = (s) => !!s && (!!LG || (typeof s.league_id === 'string' && !!s.league_id));
  const lgDay = (t) => lgSess(t && st.sessions.find((x) => x.session_id === t.session_id));
  const nonL = (t) => !!LG && lgDay(t) && !isL(); // §3 止め1：リーグの日で L でない
  // L §1 A23：リーグの対局の頁のリーグの日＝［対局終了］の代わりに［リーグを終了］（L だけ・締めるのは日ごと＝全部の卓）
  const lgEndSid = (sid) => !!LG && lgSess(st.sessions.find((x) => x.session_id === sid));
  const endW = (sid, s) => s; // WORDS §2：中断は作らない（LGFIX v3 F1・司さん 12-06）＝リーグの日でも字を変えない
  const LG_HINT = '今日の分を締めます。次に開くと新しい日でこのリーグの続きです（途中経過は前の日も合わせます）'; // LEAGUE-SHUURYOU §1
  // 卓が2つ以上の日は押すと必ず1回確かめ（卓ごとの回の数・点がまだの回）。最後に点が入った時刻は倉庫の読みに無い（半荘に時刻の欄が無い）ので出さない
  const lgNeedAsk = (sid) => lgEndSid(sid) && chainHeads(sid).length > 1;
  function lgAskHtml(sid, pre) {
    const parts = [], open = [];
    for (const hd of chainHeads(sid)) {
      const t = st.tables.find((x) => x.table_id === hd), v = chainView(st, hd), ch = tableChain(st, hd);
      const lb = (t && t.label) || '卓';
      parts.push(lb + ' ' + (v ? v.rows.filter((r) => !r.voided).length : 0) + '回'); // DUPVOID §2：取り消した回は数えない
      const nOpen = st.hanchans.filter((h) => ch.includes(h.table_id) && !h.voided && Array.isArray(h.cells) && h.cells.some((c) => c === null || c === undefined)).length;
      if (nOpen) open.push(lb + ' は点がまだの回が ' + nOpen + ' つあります');
    }
    return '<div class="r-white" id="' + pre + 'LgAsk"><b>全部の卓を締めますか？</b><span>' + esc(parts.join('・')) + '</span>' + open.map((x) => '<span>' + esc(x) + '</span>').join('') + '</div>' +
      '<button class="btn btn-main" id="' + pre + 'LgGo"' + (closingOn() || goHome ? ' disabled' : '') + '>締める</button><button class="btn btn-line" id="' + pre + 'LgNo">やめる</button>';
  }
  /* ── LEAGUE-SHUURYOU §2（定め v11.1）：［リーグを終了］・結果の画面・終えた時の打ちかけ ── */
  // 半荘が1つ以上ある（または 0 でない項目が残る）取り消していない日（古い順）＝結果の画面・途中経過・M はこの日だけを数える（stop3・LGFIX S1）
  const hanOf = (sid) => { const ts = st.tables.filter((t) => t.session_id === sid && !t.voided).map((t) => t.table_id); return st.hanchans.filter((h) => !h.voided && ts.includes(h.table_id)); };
  // LGFIX v4 taiketsu S1：半荘を全部取り消しても 0 でない項目（チップ・祝儀・対局前の得点・外へ払う物）が残る日も「日」＝通しの精算と M から黙って落とさない
  const extOf = (sid) => { const ts = st.tables.filter((t) => t.session_id === sid && !t.voided).map((t) => t.table_id); return (st.extras || []).filter((e) => ts.includes(e.table_id) && e.value !== null && e.value !== undefined && e.value !== 0); };
  const lgDays = () => st.sessions.map((x, i) => ({ x, i })).filter((o) => !o.x.voided && (hanOf(o.x.session_id).length > 0 || extOf(o.x.session_id).length > 0))
    .sort((a, b) => String(a.x.date || '').localeCompare(String(b.x.date || '')) || a.i - b.i).map((o) => o.x);
  const dayNo = (sid) => lgDays().findIndex((x) => x.session_id === sid) + 1;
  // v8.1 止め1：D は置かない＝描くたびに今の st と lgDone から（lgDone が偽の間は無し）
  const dOf = () => { if (!lgDone) return null; const ds = lgDays(); return ds.length ? ds[ds.length - 1].session_id : null; };
  // v11.1 S2(A)：打ちかけを拾って行にする（拾った物は空にする）。黙って捨てない
  // peek＝見るだけ（DRAFTS-PEEK）：何も空にせず、供託と対局前の得点の中身も行にする。peek でなければ今まで通り
  function grabDrafts(peek) {
    const L = [];
    const KN = { chip: 'チップ', shugi: '祝儀', yaki: 'やきとり', tobi: '飛び賞' }; // 4o：知らない kind でも英字を出さない
    if (entry) {
      if (page === 'edit' && el.querySelector('[data-c]')) readCells();
      const x = entry.hanchan_id ? st.hanchans.find((y) => y.hanchan_id === entry.hanchan_id) : null;
      const parts = [];
      (entry.seats || []).forEach((m, i) => {
        const v = String(entry.cells && entry.cells[i] !== undefined && entry.cells[i] !== null ? entry.cells[i] : '').trim();
        if (!v) return;
        if (x && Array.isArray(x.cells) && x.cells[i] !== null && x.cells[i] !== undefined && v === boxNum(Number(x.cells[i]))) return; // 直しは変えた箱だけ
        parts.push(nameOf(m) + ' ' + v);
      });
      if (peek && lostText(entry)) parts.push(lostText(entry));
      if (parts.length) L.push((x ? '直し中の点（' : '') + hanText(entry.tid, entry.hanchan_id || null, entry.no) + '：' + parts.join('・') + (x ? '）' : ''));
      if (!peek) entry = null;
    }
    if (picking) {
      const c = picking.carry || {};
      const parts = Object.keys(c).filter((m) => String(c[m]).trim() !== '').map((m) => nameOf(m) + ' ' + c[m]);
      if (parts.length) L.push(parts.join('・'));
      if (!peek) picking = null;
    }
    if (prefill) {
      const parts = (prefill.seats || []).map((m, i) => (Number.isInteger(prefill.cells[i]) ? nameOf(m) + ' ' + boxNum(prefill.cells[i]) : null)).filter(Boolean);
      if (parts.length) L.push(parts.join('・'));
      if (!peek) prefill = null;
    }
    if (fixing) {
      const inp = el.querySelector('#sFixV'), v = inp ? String(inp.value).trim() : '';
      if (v) { const t = st.tables.find((y) => y.table_id === fixing.t); L.push('直しかけの枚（' + ((t && t.label) || '卓') + ' ' + nameOf(fixing.m) + ' ' + (KN[fixing.kind] || custName(fixing.t, fixing.kind)) + ' ' + v + '枚）'); }
      if (!peek) fixing = null;
    }
    if (mochiForm) {
      const lt = st.tables.find((y) => y.table_id === mochiForm.tid);
      let diff = !lt;
      if (lt) { // 倉庫の値を st から直に読む（mochiInit は呼ばない＝mochiForm を上書きする）
        for (const p of mochiPeople(lt)) { if (mochiForm.vals[p.member_id] !== undefined && mochiForm.vals[p.member_id] !== mochiPtText(p.value)) diff = true; if (mochiForm.chips[p.member_id] !== undefined && mochiForm.chips[p.member_id] !== String(p.chip)) diff = true; }
        const any = mochiPeople(lt).some((p) => p.value !== 0), r0 = any ? lt.mochi_rate : tableView(st, lt.table_id).rate;
        const cv0 = mochiCv0(lt);
        if (mochiForm.rate !== (r0 === null || r0 === undefined ? '' : String(r0)) || mochiForm.cv !== (cv0 === undefined ? '' : mochiPtText(cv0)) || mochiForm.adding) diff = true;
      }
      if (peek && lt) L.push(...mochiLines(mochiForm, mochiPeople(lt), mochiPtText));
      else if (diff) L.push('対局前の得点の打ちかけ');
      if (!peek) { mochiForm = null; mochiOpen = false; }
    }
    return L;
  }
  // §2 M＝リーグの全部の日の入っていない物（日ごとに今計算・精算を出せない日は1行）。今の日の外は直せない印
  function lgMissing() {
    const out = [], cur = table ? table.session_id : null;
    lgDays().forEach((x, i) => {
      const sid = x.session_id, pre = x.date ? md(x.date) + '・' : ''; // WORDS §1：「日N」は使わない（司さん 12-06「日1の清算ってなんど」）＝日付
      const sv = sessionSeisan(st, sid), bd = sessionBreakdown(st, sid);
      const preB = x.date ? md(x.date) + ' ' : '', tail = (sid !== cur ? '（前の日・ここからは直せません）' : '') + '。'; // SETSUMEI v3 N1：窓の文（bun）
      if (!sv.ok || bd.bigNg) { out.push({ sid, text: pre + '精算を計算できません' + (sid !== cur ? '（前の日・ここからは直せません）' : ''), bun: (x.date ? md(x.date) + ' の' : '') + '精算を計算できません' + tail }); return; }
      const many = chainHeads(sid).length > 1;
      for (const m of sv.missing) out.push({ sid, tno: m.table || null, text: pre + missingText(m, many, sid) + (sid !== cur ? '（前の日・ここからは直せません）' : ''), bun: preB + missingText(m, many, sid, true) + tail });
    });
    return out;
  }
  function lgEndHtml(pre) {
    const q = lgEndQ, busy = !!(q && q.busy);
    if (outbox.length || st.needs_upload) return '<button class="btn btn-aka-line" id="' + pre + 'LgEnd" disabled>リーグを終了</button><p class="r-check bad" id="' + pre + 'LgEndQ">この端末の点が保存されてから押してください</p>';
    const msg = q && q.msg ? '<p class="r-check bad" id="' + pre + 'LgEndMsg">' + esc(q.msg) + '</p>' : '';
    if (!q || !q.open) return '<button class="btn btn-aka-line" id="' + pre + 'LgEnd">リーグを終了</button>' + msg;
    let h = '<div class="r-white" id="' + pre + 'LgEndAsk"><b>リーグを終えますか？</b><span>終えると点は入れられず、リーグの一覧からも消えます。順位と戦績は戦績の画面に残ります。終えた後は戻せません。</span>';
    if (!lgDone) return h + '</div><div class="r-red" id="' + pre + 'LgEndUnl"><b>リーグの記録を全部読めていません。もう一度読み込んでください</b><button class="btn btn-main" id="' + pre + 'LgEndAgain">もう一度</button></div><div class="r-q-b"><button class="btn btn-aka" id="' + pre + 'LgEndGo" disabled>終える</button><button class="btn btn-line" id="' + pre + 'LgEndNo">やめる</button></div>' + msg;
    const days = lgDays();
    days.forEach((x, i) => {
      const sid = x.session_id;
      for (const hd of chainHeads(sid)) {
        const t = st.tables.find((y) => y.table_id === hd), ch = tableChain(st, hd);
        const nOpen = st.hanchans.filter((hh) => ch.includes(hh.table_id) && !hh.voided && Array.isArray(hh.cells) && hh.cells.some((c) => c === null || c === undefined)).length;
        void nOpen; // SETSUMEI v2 W1：卓ごとの「点がまだの回」の行は出さない（M の行が同じ回を全部出す＝同じ事を2回書かない）
      }
      const ss = st.settles.filter((y) => y.session_id === sid), last = ss[ss.length - 1];
    });
    const M = lgMissing();
    // SETSUMEI v3 N1（司さん「的確にどれか言え」）：か所の数の文をやめ、どこの何がまだかを文で・その下に1行
    h += M.map((m) => '<span class="r-lg-m">' + esc(m.bun) + '</span>').join('');
    if (M.length) h += '<span class="r-lg-q" id="' + pre + 'LgEndBox">このまま終えると、リーグの精算は出ません。</span>';
    h += '</div>';
    const bz = busy ? ' disabled aria-busy="true"' : '';
    const goNo = '<div class="r-q-b"><button class="btn btn-aka" id="' + pre + 'LgEndGo"' + bz + '>終える</button><button class="btn btn-line" id="' + pre + 'LgEndNo"' + (busy ? ' disabled' : '') + '>やめる</button></div>'; // SETSUMEI v3 N2：横並び
    if (!M.length) return h + goNo + msg;
    const cur = table ? table.session_id : null;
    return h + (M.some((m) => m.sid === cur) ? '<button class="btn btn-line" id="' + pre + 'LgEndBack"' + (busy ? ' disabled' : '') + '>戻って入れる</button>' : '') +
      goNo + msg;
  }
  function wireLgEnd(pre) {
    const q = (x) => el.querySelector('#' + pre + x);
    if (q('LgEnd')) q('LgEnd').onclick = () => { if (outbox.length || st.needs_upload) return; lgEndQ = { op_id: (lgEndQ && lgEndQ.op_id) || uuid(), open: true, busy: false, msg: null }; render(); };
    if (q('LgEndNo')) q('LgEndNo').onclick = () => { if (lgEndQ && lgEndQ.busy) return; lgEndQ = null; render(); };
    if (q('LgEndAgain')) q('LgEndAgain').onclick = () => { since = null; sync(); };
    if (q('LgEndBack')) q('LgEndBack').onclick = () => { if (lgEndQ && lgEndQ.busy) return; lgEndQ = null; result = false; page = 'seisan';
      // LGENDBACK（SIM-ZEN G3 行53）：まだの所がある今の日の1つ目の卓へ移る（卓1 のまま開かない）＝m.table は日の卓の順（goMissing と同じ引き方）・卓が引けない時は今の卓のまま
      const cur = table ? table.session_id : null, m0 = lgMissing().find((m) => m.sid === cur && m.tno), t0 = m0 ? st.tables.filter((x) => x.session_id === cur)[m0.tno - 1] : null;
      if (t0 && !t0.voided) setTable(t0);
      render(); };
    if (q('LgEndGo')) q('LgEndGo').onclick = () => sendLgEnd();
  }
  async function sendLgEnd() {
    const q = lgEndQ;
    if (!q || q.busy || !lgDone) return;
    if (outbox.length || st.needs_upload) { render(); return; } // §2 押した時の確かめ：この端末の並びが空
    q.busy = true; q.msg = null; render();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: q.op_id, p_ops: [{ op: 'league_end', league_id: LG }] }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    if (dead) return;
    q.busy = false;
    if (lgEndQ !== q) return;
    const d = res && res.data;
    if (d && d.ok === true) { lgEndQ = null; result = true; page = 'seisan'; since = null; render(); sync(); return; } // ok（もう終わっていたも）＝読み直して結果の画面
    if (d && d.ok === false && d.err === 'bad' && (d.at ? d.at : d.what) === 'league') { lgEndQ = null; since = null; render(); sync(); return; } // 読み直す：ended_at＝結果の画面（読みの印で移る）・voided＝「このリーグは消されました。」の帯
    const k = outboxStep(res).kind;
    if (k === 'login') { q.msg = errText({ err: (d && d.err) || 'mj_session' }, 'league_end'); render(); if (relogin) relogin(() => { if (!dead && lgEndQ === q) sendLgEnd(); }); return; }
    q.msg = errText(d && d.ok === false ? d : { err: 'net' }, 'league_end'); // 押せるまま・同じ op_id
    render();
  }
  // v7.1 止め2／LGEND P2：全体の順位（leagueRank・全部読めない間は帯と［もう一度］）＝結果の画面と途中経過が同じ物を使う
  function rankOut() {
    const lg = lgInfo && lgInfo.league;
    const lgName = lg && typeof lg.name === 'string' && lg.name ? lg.name : ROOM_DEFAULT;
    let h = '';
    const rb = lg ? lg.rank_by : undefined;
    const r = leagueRank(st, { rank_by: rb, complete: lgDone, all: rkAll }); // 直し2（12-14 司さん「並べなおせや」）：［合計］は合計で並べる
    if (!r.ok) { // 門＝数を1つも出さない
      h += r.err === 'rank_by' ? '<div class="r-red" id="tRankBy"><b>この順位の付け方はこの版では出せません</b></div>'
        : '<div class="r-red" id="tUnloaded"><b>リーグの記録を全部読めていません。もう一度読み込んでください</b><button class="btn btn-main" id="tAgain">もう一度</button></div>';
      return { ok: false, h };
    }
    const avg = rb === 'avg_pt' ? avgPtText : rb === 'avg_rank' ? avgRankText : null;
    h += '<div class="seg r-rkv" id="tRkv" role="group" aria-label="順位の表の数"><button type="button" data-rkv="han" aria-pressed="' + !rkAll + '">ポイント</button><button type="button" data-rkv="all" aria-pressed="' + rkAll + '">合計</button></div>'; // CHIPUCHIWAKE v1.3：同じ役の釦は同じ形（戦績の .seg と同じ）
    const rbH = rkAll && rb !== 'avg_rank' ? (rb === 'avg_pt' ? '平均（合計）' : '合計') : RB_HEAD[rb]; // CHIPUCHIWAKE 直し2（12-14 コンサル）：見出しは今見せている数の名（［合計］の時は「合計」）
    h += '<div class="r-tc" id="tAll"><div class="r-tc-h">全体の順位　' + esc(lgName) + '<span class="r-nw">（' + rbH + '・' + r.count + '半荘）</span></div><div class="r-tc-wrap"><table><tr><th>順位</th><th>' + (rkAll ? '合計' : 'ポイント') + '</th>' + (avg ? '<th>' + rbH + '</th>' : '') + '<th>半荘</th></tr>'; // CHIPUCHIWAKE v1.3（12-14 司さん）：［ポイント］［合計］で見せる数だけ替える（並びは lib のポイントのまま）
    for (const x of r.rows) {
      h += '<tr data-m="' + esc(x.member_id) + '"><td><span class="r-rk">' + (x.rank === null ? '' : x.rank) + '</span>' + N5(x.name) + '</td><td class="' + sign(rkAll ? x.pt10 : x.han10) + '">' + fmtPt(rkAll ? x.pt10 : x.han10) + '</td>' +
        (avg ? '<td>' + (x.n ? avg(x) : '') + '</td>' : '') + '<td>' + x.n + '</td></tr>';
    }
    h += '</table></div></div>'; // NAMEWRAP 12-11：表が箱より広い時は横に流す（名前を折らない）
    return { ok: true, h };
  }
  const rankBlock = () => rankOut().h;
  function wireRkv() { for (const b of el.querySelectorAll('[data-rkv]')) b.onclick = () => { const v = b.dataset.rkv === 'all'; if (v === rkAll) return; rkAll = v; render(); }; } // CHIPUCHIWAKE v1.3
  const resultBtns = () => (closedHold() ? '' : '<button class="btn btn-line" id="sTochu">途中経過</button>') + (VIEW ? '' : '<button class="btn btn-line" id="sHome">ホームへ戻る</button>'); // F5b：見るだけは戦績へ ‹ で戻る
  const resBar = (title) => VIEW ? { back: '対局', onBack: () => { page = 'room'; result = false; render(); }, title } : { back: 'ホーム', title }; // LGFIX v4 F5b
  function wireResult() {
    const q = (x) => el.querySelector(x);
    if (q('#tAgain')) q('#tAgain').onclick = () => { since = null; sync(); };
    wireRkv();
    if (q('#sAgain')) q('#sAgain').onclick = () => { since = null; sync(); };
    if (q('#sTochu')) q('#sTochu').onclick = () => { page = 'tochu'; render(); };
    if (q('#sHome')) q('#sHome').onclick = () => location.assign('/');
  }
  const dayOf = (sid) => (lgInfo && Array.isArray(lgInfo.days) ? lgInfo.days.find((d) => d && d.session_id === sid) : null) || null;
  const mainR = (sid) => { const d = dayOf(sid); const r = (d && d.rules) || (lgInfo && lgInfo.league && lgInfo.league.rules); return r && typeof r === 'object' ? r : null; };
  const isAlt = (t) => { const m = LG && t && t.rules && lgDay(t) ? mainR(t.session_id) : null; return !!(m && Number.isInteger(m.players) && comboOf(t.rules) !== comboOf(m)); }; // LGMIX §4：もう一方の卓＝その日の主と組（4人／3人／4人3打ち）が違う（alt・alt2 とも）
  // 鎖の中で最後の卓より前の回の数（通し番号）＝帯「n回目まで前のルール」の n
  const uptoOf = (v) => (v.splits.length ? v.splits[v.splits.length - 1].upto : 0);
  const ruleChangedText = (v) => { const k = uptoOf(v), r = v.rows.find((y) => y.no === k); return k > 0 ? 'ルールが変わりました（' + hanText(table && table.table_id, r ? r.hanchan_id : null, k) + 'まで前のルール）' : 'ルールが変わりました'; }; // 5w §5
  // 終えた部屋の卓＝最後の開催（取り消していない最後）の最初の卓（取り消していない卓を先に）＝続きの開催が無くても見せる（B3b-1 §3 止め1）
  function closedTable() {
    const ss = st.sessions.filter((s) => !s.voided);
    const last = (VIEW && viewSid && ss.find((s) => s.session_id === viewSid)) || ss[ss.length - 1];
    if (!last) return null;
    const vt = viewTid ? st.tables.find((t) => t.table_id === viewTid && t.session_id === last.session_id && !t.voided) : null; // HISTVIEW 任意3
    if (vt) return vt;
    const ts = st.tables.filter((t) => t.session_id === last.session_id);
    return ts.find((t) => !t.voided) || ts[0] || null;
  }
  function ensureTable(create) {
    if (shut()) return closedTable(); // ★終えた部屋は何も作らない★・5v 見るだけも
    const sid0 = pickSession(st); // 区切りは［対局終了］を押した時だけ（時間・日付で決めない・司さん 11-20）
    const t0 = sid0 && (lastLgTable(sid0) || firstTable(sid0)); // LGFIX v4 F4
    if (t0) return t0;
    if (shared && !st.needs_upload) return null; // ★開催は倉庫で決める（v1 止め2）＝shared は開いた時に何も作らない（最初の点で startShared）
    if (gave()) return null; // UNSENT-2TAB：前の頁は黙って何も作らない
    if (!create && !st.needs_upload && firstWait) return null; // 4i：solo も最初の読みの前は作らない（他の端末の夜を空の開催で隠さない）
    const sid = uuid(), tid = uuid();
    commit([
      { op: 'session_add', session_id: sid, date: today(), rate: room.rules.rate },
      { op: 'table_add', table_id: tid, session_id: sid, label: '卓1' },
    ]);
    return st.tables.find((t) => t.table_id === tid);
  }
  // 置き換えのたびに開催と卓を決め直す（続きの開催が無くなった時は今の卓が写しに在ればそのまま見せる＝終えた対局を開き直すまで見せる今の動き）
  function repick() {
    const was = table && table.table_id;
    pick0();
    // C4 §3：開いていた卓が読み直しで区切られた（鎖の最後が替わった）＝鎖の最後へ移って帯
    if (was && table && table.table_id !== was && tableChain(st, table.table_id).includes(was)) ruleNote = ruleChangedText(chainView(st, table.table_id));
  }
  // D2 §3 止め2：選んだ卓は残す（同じ開催で取り消していなければ）。消えた・取り消された時だけ1つ目へ移って帯
  function pick0() {
    if (shut()) { const cur = table ? st.tables.find((x) => x.table_id === table.table_id) : null, want = closedTable(); setTable(cur && !cur.voided && want && cur.session_id === want.session_id ? cur : want); return; } // 5v：読み直しで選んだ卓（同じ日）を残す
    const sid = pickSession(st);
    const cur = table ? st.tables.find((x) => x.table_id === table.table_id) || null : null;
    if (sid) {
      if (cur && cur.session_id === sid && !cur.voided) { setTable(cur); return; }
      const t = (!cur && lastLgTable(sid)) || firstTable(sid); // LGFIX v4 F4：開いた時だけ最後に開いた卓
      if (table && table.session_id === sid && t) takuNote = '開いていた卓が無くなったので、' + (t.label || '卓1') + 'を開きました';
      setTable(t); return;
    }
    setTable(cur);
  }
  /* 最初の点（窓の ± ・［n回目の点を入れる］・卓の席）の前に卓を決める */
  function needTable(then, pressed = true) {
    if (table) { then(); return; }
    if (gave()) { if (pressed) tabCover(uid, true); return; }
    if (!shared && !st.needs_upload && !room.closed && !LG && WRITE_READY) { // 4i §4
      if (firstWait) { pendingFirst = { t: then, pg: page }; startMsg = LANE_WAIT; rerender(); return; } // 読めたらそのまま進む（押した数は最後の1回）
      if (known() && (offline() || fresh())) { setTable(ensureTable(true)); if (table) then(); return; } // 電波なし・30秒以内に倉庫と合った＝今まで通り端末で始める
      const pg = page;
      startShared(() => { if (page === pg) then(); else rerender(); }, pressed); // 電波がある＝読んでから直に始める（押した後に頁を移ったら入力へ飛ばない）
      return;
    }
    if (!shared || st.needs_upload) { setTable(ensureTable()); if (table) then(); return; }
    startShared(then, pressed);
  }
  const known = () => { try { return !!localStorage.getItem(SYNCED(uid, rid)); } catch { return false; } }; // 4i：この端末で前に読めた部屋か
  const fresh = () => okAt > 0 && Date.now() - okAt <= STALE_MS; // 4i：この開きの中で30秒以内に倉庫と合った
  /* 4i §3：開いた時の最初の読みの終わり（ok＝倉庫の通り・卓が無ければ今まで通り作る｜他＝作らない） */
  function firstDone(k) {
    if (!firstWait || dead) return;
    clearTimeout(firstTimer); firstTimer = null;
    if (k === 'login' || k === 'gone') { pendingFirst = null; if (startMsg === LANE_WAIT) startMsg = null; refreshTag(); return; } // 何も決めない（入り直した後の読みで決める）
    firstWait = false;
    if (k === 'ok' && !table) setTable(ensureTable(true));
    if (startMsg === LANE_WAIT) startMsg = null;
    const pf = pendingFirst; pendingFirst = null;
    rerender();
    if (!pf || page !== pf.pg) return;
    if (tabStop()) return;
    if (table) pf.t();
    else if (k === 'ok') needTable(pf.t);
    else startShared(() => { if (page === pf.pg) pf.t(); else rerender(); }, true); // 読みを約束した押しは読まずに作らない（v6 止め2）
  }
  /* shared：mj_read で続きの開催を探し、無ければ [session_add, table_add] を並びを通さず直に送る（★並びが空の時だけ★） */
  async function startShared(then, pressed) {
    if (gave()) { startMsg = null; if (pressed) tabCover(uid, true); rerender(); return; }
    startPress = !!pressed;
    if (dead || stopped || writeBlocked()) { if (startMsg === LANE_WAIT) { startMsg = null; rerender(); } return; }
    if (heldInfo(outbox)) { startMsg = null; render(); return; } // 止まっている間は始めない（今の held の帯）
    if (outbox.length) { flushMerge(true, true); pendingStart = then; startMsg = '前に入れた点を送っています。送れたら始めます。'; render(); kick(); return; }
    if (offline()) { startMsg = '電波がつながってから始められます。'; render(); return; }
    if (lane) { // 4i §6：読みの最中＝待つ（字を出す）・solo は8秒で諦めて字
      pendingStart = then; startMsg = LANE_WAIT; rerender();
      if (!shared) { clearTimeout(psTimer); psTimer = setTimeout(() => { psTimer = null; if (pendingStart === then && !dead) { pendingStart = null; startMsg = '電波がつながってから始められます。'; rerender(); } }, 8000); }
      return;
    }
    lane = true; startMsg = LANE_WAIT; rerender();
    let fail = null, ended = false;
    try {
      const TO = {};
      const r0 = await (shared ? readSt(null) : Promise.race([readSt(null), new Promise((s) => setTimeout(() => s(TO), 8000))])); // 4i：solo の読みは8秒まで（捨てた読みは写しに入れない）
      if (dead) return;
      const k = r0 === TO ? 'timeout' : takeRead(r0);
      if (k === 'login' || k === 'gone') return;
      if (!table && k !== 'ok') fail = '電波がつながってから始められます。';
      // D2 §3：L でない入は日を作らない（帯「L が対局を始めるのを待っています」）・5x：期間の門は外した（L はいつでも日を作る）・消したリーグは誰も作らない（帯 rLgGone）
      const lgw = LG && !table && !fail ? (lgGone() ? 'gone' : lgEnded() ? 'ended' : isL() ? null : 'wait') : null;
      if (gave()) { startMsg = null; if (pressed) tabCover(uid, true); rerender(); return; } // 読みの間に渡した＝作らない
      if (!table && !fail && !lgw) {
        const ids = startOp || (startOp = { op_id: uuid(), sid: uuid(), tid: uuid(), date: today() });
        const sc = LG ? scope() : null;
        const ops = [
          LG ? { op: 'session_add', session_id: ids.sid, date: ids.date, rate: sc && sc.rules && sc.rules.rate !== undefined ? sc.rules.rate : null, league_id: LG } // rate＝リーグの主のルールの値（§1：違えば bad rate）
            : { op: 'session_add', session_id: ids.sid, date: ids.date, rate: room.rules.rate },
          { op: 'table_add', table_id: ids.tid, session_id: ids.sid, label: '卓1' },
        ];
        let res;
        try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: ids.op_id, p_ops: ops }, uid); }
        catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
        if (dead) return;
        const d = res && res.data;
        if (d && d.ok === false && d.err === 'dup' && d.what === 'session') {
          // 他の端末が先に始めた＝読み直してその開催の最初の卓を使う
          startOp = null;
          const k2 = takeRead(await readSt(null));
          if (dead || k2 === 'login' || k2 === 'gone') return;
          if (!table && d.session_id) setTable(firstTable(d.session_id));
          if (!table) fail = '始められませんでした。もう一度押してください。';
        } else {
          const s = outboxStep(res);
          if (s.kind === 'done') {
            aizuOut(d); // 2c-2f
            startOp = null;
            const a = applyOps(st, ops, aopts());
            if (a.ok) { st = a.state; takeDays(a); keep(KEYR, st); }
            setTable(st.tables.find((t) => t.table_id === ids.tid) || null);
            if (!table && LG) { // 写しに当てられなかった（lib の scope の前など）＝倉庫に入った日を読み直して開く
              const k3 = takeRead(await readSt(null));
              if (dead || k3 === 'login' || k3 === 'gone') return;
              if (!table) setTable(st.tables.find((t) => t.table_id === ids.tid) || null);
            }
            if (!table) fail = '始められませんでした。もう一度押してください。';
          } else if (s.kind === 'login') { loginStop(s.err); return; }
          else if (s.kind === 'reload') { goneStop(); return; }
          else if (s.kind === 'closed') { roomInfo({ closed: true }); startOp = null; fail = 'この部屋は終わりました。'; }
          else if (s.kind === 'retry') fail = s.err === 'busy' ? '混んでいます。1分待ってもう一度押してください。' : 'つながりませんでした。電波を確かめてもう一度押してください。'; // startOp は残す＝次も同じ op_id
          else if (s.err === 'busy') { startOp = null; fail = errText({ err: 'busy', what: s.what }, LG ? 'league' : 'write'); } // P6g §5：1日の窓は「1分待って」にしない
          else { startOp = null; fail = LG ? errText(d && typeof d === 'object' ? d : { err: s.err }, 'league') || '始められませんでした。' : '始められませんでした。' + errText(d && typeof d === 'object' ? d : { err: s.err }); }
        }
      }
      ended = true;
    } finally { lane = false; if (startMsg === LANE_WAIT) { startMsg = null; if (!ended && !dead) refreshTag(); } } // 4i §6：どの戻り道でも「読み込み中」を残さない
    if (dead) return;
    startMsg = fail;
    if (gave()) { if (pressed) tabCover(uid, true); render(); return; }
    if (table && !fail) { then(); kick(); return; }
    render(); kick();
  }
  firstWait = !shared && WRITE_READY && !LG && !st.needs_upload && !room.closed; // 4i §2：solo は最初の読みまで作らない
  setTable(ensureTable());

  const nameOf = (mid) => (st.members.find((m) => m.member_id === mid) || {}).name || '?';
  const actOf = (mid) => st.members.some((m) => m.member_id === mid && m.active); // 8b §1-7：hanchan_start は active の人だけ通す（schema.sql mj_w_people）
  const actKey = () => st.members.map((m) => [m.member_id, m.name, m.active, m.me, m.taken, m.left].join(':')).join('|'); // 8b：名簿の行（名・消した・つながり）が替わったか
  /* ID-TSUNAGU の状態（描く前に在る＝下の tg の関数が使う） */
  const tg = { ask: null, conf: null, msg: null, busy: false, none: false, typed: '', focus: false }; // none＝［いない］を押した（欄を出す）・typed＝欄の打ちかけ・focus＝描き直しの前に欄に居たか // 12-05 司さん「いっかい繋いだならそれでええ」＝つないだ1行［違う］は出さない
  let mb = null; // 8b §1-1：［名簿を直す］の開き { open, ed:{mid,kind,msg,busy,p,val}, mm:null|{err}|{room,sts}, seq }
  const rateText = (rate) => (rate === null || rate === undefined ? 'レートなし' : '1pt＝' + rate.toLocaleString('ja-JP'));
  const liveTag = () => {
    if (closedHold()) return '<span class="r-live ng">● ' + (lgEnded() ? 'リーグ' : '部屋') + 'が終わり、保存されなかった点があります</span>';
    if (st.needs_upload) return '<span class="r-live ng">● この部屋はまだこの端末だけにあります</span>';
    if (heldInfo(outbox)) return '<span class="r-live ng">● まだ保存されていない点 ' + outbox.length + ' 件・止まっています</span>';
    if (staleRead()) return '<span class="r-live ng">● 最新を読めていません' + (outbox.length ? '・まだ保存されていない点 ' + outbox.length + ' 件' : '') + '</span>';
    return outbox.length ? '<span class="r-live ng">● まだ保存されていない点 ' + outbox.length + ' 件</span>' : '';
  };
  // P6g §3：1日の窓の busy の帯の字（what ごと）
  const busyHeldText = (w) => (['write:un1d', 'write:uk1d', 'write:u1d'].includes(w) ? '24時間に入れられる数を越えました。この点はまだ保存されていません。他の人に入れてもらう時は［捨てる］（残すと後で2重）'
    : w === 'write:rk1d' ? '部屋の持ち主の全員で24時間に入れられる数を越えました。この点はまだ保存されていません。部屋に入った人に入れてもらう時は［捨てる］（残すと後で2重）'
    : w === 'write:rn1d' ? '部屋に入った人の全員で24時間に入れられる数を越えました。この点はまだ保存されていません。部屋の持ち主に入れてもらう時は［捨てる］（残すと後で2重）'
    : '入れられる数を越えたので止めました。この点はまだ保存されていません。');
  const outMinus = (o) => { if (o.op !== 'extra_add' || !(o.add < 0)) return false; const v = tableView(st, o.table_id); return !!v && (v.cust || []).some((c) => c.kind === o.kind && !c.sum0); };
  const HELD_WHY = { conflict: '他の端末が先に直しました', dup: '同じ名前の人がもういます', range: '範囲の外です', server: '保存できませんでした', full: '保存できませんでした', mj_role: 'この役ではできません', settled: SETTLED_T };
  /* 帯（頁の上）＝足し①・消えた部屋・ログイン・止まった並び・読んだ st の門・始められなかった字 */
  function bandsHtml() {
    ndFocus = !!(typeof document !== 'undefined' && document.activeElement && document.activeElement.id === 'rNdName'); // P-b：描き直しの前に打ちかけの欄に居たか
    let h = '';
    if (loadNote) h += '<div class="r-red" id="rLoading"><b>この日の記録を読み込んでいます</b></div>'; // P5 §4：読めない間（並びは捨てない）
    if (closedHold()) h += lgEnded() ? lgHoldHtml() : '<div class="r-red" id="rClosed"><b>この部屋は終わりました。この端末で入れた点のうち、保存されなかった分があります。この端末では見られます。</b></div>';
    else if (lost && lost.length && lgEnded()) h += lostHtml();
    if (stopped === 'gone') h += '<div class="r-red" id="rGone"><b>この部屋は消されているか、入れなくなりました。</b>' + (outbox.length && !lgGone() ? lgDropHtml() : '') + '</div>'; // LEAGUE-SHUURYOU §5：消えた部屋に並びが残る＝捨てる道（rLgGone と同時なら向こうだけ＝id を重ねない）
    if (stopped === 'login') h += '<div class="r-red" id="rLogin"><b>' + (loginErr === 'mj_reauth' ? 'ログインし直してから保存します。' : 'ログインが切れました。ログインし直してください。') + '</b>' + (relogin ? '<button class="btn btn-main" id="rRelogin">ログインし直す</button>' : '') + '</div>';
    const hi = !st.needs_upload && !closedHold() ? heldInfo(outbox) : null;
    if (hi && !heldClosed(outbox)) {
      const h0 = outbox[0].held;
      const old = !!(outbox[0].sent_at && Date.now() - Date.parse(outbox[0].sent_at) > SENT_MAX_MS); // §3：6日を越えた busy は stale と同じ（［捨てる］だけ）
      if (hi.why === 'busy' && old) h += '<div class="r-red" id="rHeld"><b>この端末の点が部屋に入ったか確かめられません。</b><button class="btn btn-line" id="rDrop">捨てる</button></div>';
      else if (hi.why === 'busy') h += '<div class="r-red" id="rHeld" data-what="' + esc(h0.what || '') + '"><b>まだ保存されていない点が ' + hi.n + ' 件あります。' + esc(busyHeldText(h0.what)) + '</b>' +
        (hi.n > 1 ? '<span>他の人が入れ直した時は［全部捨てる］</span>' : '') +
        '<button class="btn btn-line" id="rDrop">捨てる</button>' +
        (hi.n > 1 ? (dropAllAsk ? '<button class="btn btn-aka" id="rDropAll2">' + hi.n + ' 件を全部捨てる</button>' : '<button class="btn btn-line" id="rDropAll">全部捨てる</button>') : '') +
        '<button class="btn btn-main" id="rResend">もう一度送る</button></div>';
      else if (hi.why === 'after_drop') h += '<div class="r-red" id="rHeld"><b>まだ保存されていない点 ' + hi.n + ' 件・部屋を読み直してから保存します</b></div>';
      else if (hi.why === 'stale') h += '<div class="r-red" id="rHeld"><b>この端末の点が部屋に入ったか確かめられません。</b><button class="btn btn-line" id="rDrop">捨てる</button></div>';
      else if (hi.why === 'bad' && tblGone()) h += tgHtml(tblGone(), hi.n); // TBLGONE v2 §2：他の端末が卓を消した（ルール違いより先）
      // C4 §3 T3：鍵が違う区切りの後の extra_add（倉庫が bad at table_id）＝前のルールで押した枚を新しい単価で数えない
      else if (hi.why === 'bad' && outbox[0].held.at === 'table_id' && outbox[0].ops.some((o) => o.op === 'extra_add')) h += '<div class="r-red" id="rHeld"><b>ルールが変わりました。チップ等を入れ直してください</b><button class="btn btn-line" id="rDrop">捨てる</button></div>';
      // CUSTOM-B1b：外へ払う項目（場代など）の［−］が2台で重なった＝足した後が負（倉庫 bad at add・束ねた −2 なども）
      else if (hi.why === 'bad' && outbox[0].held && outbox[0].held.at === 'add' && outbox[0].ops.some(outMinus)) h += '<div class="r-red" id="rHeld" data-why="outminus"><b>ほかの端末で先に減らされています。捨ててから、今の枚数を見て入れ直してください。</b><button class="btn btn-line" id="rDrop">捨てる</button></div>';
      // 8b §1-7：古い写しのまま積んだ hanchan_start に消された人（倉庫が bad at seats）＝［選び直す］（その組を外して点を人ごとに残し人を選ぶ頁へ）
      else if (hi.why === 'bad' && outbox[0].held && outbox[0].held.at === 'seats' && outbox[0].ops.some((o) => o.op === 'hanchan_start')) h += '<div class="r-red" id="rHeld" data-why="offseat"><b>消された人がいるので入れられませんでした</b><button class="btn btn-main" id="rRePick">選び直す</button><button class="btn btn-line" id="rDrop">捨てる</button></div>';
      else h += '<div class="r-red" id="rHeld"><b>まだ保存されていない点 ' + hi.n + ' 件・入れられません：' + esc(HELD_WHY[hi.why] || errText({ err: hi.why })) + '</b><button class="btn btn-line" id="rDrop">捨てる</button></div>';
    }
    const ni = !st.needs_upload && !closedHold() ? ndAt() : -1;
    if (ni >= 0) { // P-b §1-3：先頭が held（上の帯）の時・前の組が残る時はボタン無しで1行添えるだけ
      const nm = esc(outbox[ni].namedup.name || '');
      const t1 = nm + 'さんは他の端末で先に入っています。打った点は消えていません。';
      if (ni === 0 && !hi) h += '<div class="r-red" id="rNameDup"><b>' + t1 + '同じ名前では入れられないので、別の名前の人として残ります（1人にはまとめられません）</b>' +
        '<input class="r-nd-name" id="rNdName" maxlength="20" autocomplete="off" placeholder="新しい名前" value="' + esc(ndDraft === null ? '' : ndDraft) + '">' +
        (ndErr ? '<span class="bad" id="rNdErr">' + esc(ndErr) + '</span>' : '') +
        '<button class="btn btn-main" id="rNdSend">名前を変えて送る</button><button class="btn btn-line" id="rNdDrop">捨てる（' + nm + 'さんの点は入りません）</button></div>';
      else h += '<p class="r-check bad" id="rNameDup" data-wait="1">' + t1 + '前の点を送ってから選べます</p>';
    }
    h += tgBandHtml(); // ID-TSUNAGU §2b：つないだ1行・ask（部屋の頁だけ・見るだけは出さない）
    if (gateNote) h += '<div class="r-red" id="rGateNote"><b>' + esc(gateNote) + '</b></div>';
    if (ruleNote && page === 'room') h += '<div class="r-red" id="rRuleNote"><b>' + esc(ruleNote) + '</b></div>';
    if (takuNote && page === 'room') h += '<div class="r-red" id="rTakuNote"><b>' + esc(takuNote) + '</b></div>';
    if (dupNote && page === 'room') h += '<div class="r-red" id="rDupNote"><b>' + esc(dupNote) + '</b></div>'; // DUPVOID §1 (a)
    if (page === 'room') staleNotes.forEach((t, i) => { h += '<div class="r-red" data-stale="' + i + '"><b>' + esc(t) + '</b><button class="btn btn-line" data-stx="' + i + '" aria-label="閉じる">✕</button></div>'; }); // STALEPT §2(2)(c)
    if (takuMsg && page === 'room') h += '<div class="r-red" id="rTakuMsg"><b>' + esc(takuMsg) + '</b></div>';
    if (lgGone()) h += '<div class="r-red" id="rLgGone"><b>このリーグは消されました。</b>' + (outbox.length ? lgDropHtml() : '') + '</div>'; // 5x §6／LEAGUE-SHUURYOU §5：消したリーグに並びが残る＝捨てる道を出す
    else if (lgEnded() && !closedHold()) h += '<div class="r-white" id="rLgEnded">このリーグは終わりました</div>'; // LEAGUE-SHUURYOU §5
    else if (LG && page === 'room' && !table && !shut() && !stopped && !isL()) h += '<p class="r-check bad" id="rLWait">L が対局を始めるのを待っています</p>';
    if (startMsg) h += '<p class="r-check bad" id="rStartMsg">' + esc(startMsg) + '</p>';
    if (histMsg && page === 'hist') h += '<div class="r-red" id="rHistMsg"><b>' + esc(histMsg) + '</b></div>'; // K-2 §3：取り消せない・門の字は帯（#rHist の中に字を置かない＝K6・読み直しで消えない）
    return VIEW ? h.replace(/<button\b[^>]*>[\s\S]*?<\/button>/g, '') : h; // 5v S1：見るだけは帯の字だけ（並びを直に書く釦を出さない）
  }
  /* LEAGUE-SHUURYOU v8.1 止め2＋v11 S1(a)：終えたリーグで送れていない点が在る時の帯は1枚だけ（字は今の状態から毎回作る）
   *   先頭に送った印が在り倉庫の断りがまだ＝「確かめられません」・他は「入りませんでした」。点は手で精算できるよう字で並べる */
  function heldGroupText(g) {
    const ids = [];
    for (const o of (g && Array.isArray(g.ops) ? g.ops : [])) if (typeof o.hanchan_id === 'string' && !ids.includes(o.hanchan_id)) ids.push(o.hanchan_id);
    const parts = ids.map((hid) => {
      const h = st.hanchans.find((x) => x.hanchan_id === hid);
      if (!h) return null;
      const ch = tableChain(st, h.table_id), hd = ch[0];
      const t = st.tables.find((x) => x.table_id === hd);
      const pts = (Array.isArray(h.seats) ? h.seats : []).map((m, i) => nameOf(m) + ' ' + (Array.isArray(h.cells) && h.cells[i] !== null && h.cells[i] !== undefined ? (h.cells[i] < 0 ? '−' : '') + Math.abs(h.cells[i]).toLocaleString('ja-JP') : '—')).join('・');
      const kai = h.voided ? null : hanText(h.table_id, hid); // 半荘の名は3つの関数だけ（5w §5・kai-ji）
      return ((t && t.label) || '卓') + (kai ? ' ' + kai : '') + '：' + pts;
    }).filter(Boolean);
    return parts.length ? parts.join('／') : '卓や人の変更';
  }
  function lgDropHtml() {
    const n = outbox.length, unk = headUnknown();
    return lgDropAsk
      ? '<span id="rLgDropT">この端末の点 ' + n + ' 件を捨てます。' + (unk ? '最初の1件は部屋に入ったか確かめられません' : '部屋には入りません') + '</span><button class="btn btn-aka" id="rLgDrop2">捨てる</button><button class="btn btn-line" id="rLgDropNo">やめる</button>'
      : '<button class="btn btn-aka-line" id="rLgDrop">この端末の分を捨てる</button>';
  }
  const lostHtml = () => (lost && lost.length ? '<div class="r-red" id="rLost">' + lost.map((x) => '<b>打ちかけの点は入りませんでした：' + esc(x) + '</b>').join('') + '</div>' : '');
  function lgHoldHtml() {
    const n = outbox.length, unk = headUnknown();
    let h = '<div class="r-red" id="rClosed"><b>' + (unk ? 'このリーグは終わりました。この端末の点 ' + n + ' 件のうち、最初の1件は部屋に入ったか確かめられません' : 'このリーグは終わったので、この端末の点 ' + n + ' 件は入りませんでした') + '</b>';
    outbox.forEach((g, i) => { h += '<span class="r-held-line">・' + esc(heldGroupText(g)) + (unk ? (i === 0 ? '（入ったか確かめられません）' : '（入りませんでした）') : '') + '</span>'; });
    if (!n && st.needs_upload) h += '<span>この端末だけにあった点は保存されませんでした</span>';
    return h + lgDropHtml() + '</div>' + lostHtml();
  }
  function lgDropAll() { if (tabStop()) return; // 並びと控えだけを空にする（他のリーグ・部屋には触らない）・読み直して倉庫の数で描く
    lgDropAsk = false; clearTimeout(mergeTimer); clearTimeout(retryTimer); outbox = []; keep(OUTR, outbox);
    if (st.needs_upload) { st = { ...st, needs_upload: false }; keep(KEYR, st); }
    since = null; rerender(); sync();
  }
  const staleHtml = () => (staleRead() ? '<p class="r-check bad" id="rStale">最新を読めていないので、他の端末の点が入っていないかもしれません。</p>' : '');
  function wireBands() {
    const q = (s) => el.querySelector(s);
    if (q('#rLgDrop')) q('#rLgDrop').onclick = () => { lgDropAsk = true; rerender(); };
    if (q('#rLgDropNo')) q('#rLgDropNo').onclick = () => { lgDropAsk = false; rerender(); };
    if (q('#rLgDrop2')) q('#rLgDrop2').onclick = () => lgDropAll();
    if (q('#rRePick')) q('#rRePick').onclick = (ev) => { quietTap(ev, '[data-pick]'); // 8b §1-7：その組を並びから外し・その組の点を carry にして人を選ぶ頁へ
      if (tabStop()) return;
      const g = outbox[0], hs = g && g.ops.find((o) => o.op === 'hanchan_start');
      if (!hs) return;
      const t = tOf(hs.table_id);
      dropAllAsk = false; outbox = dropHead(outbox); keep(OUTR, outbox); since = null;
      if (!t) { rerender(); sync(); return; }
      const carry = {};
      hs.seats.forEach((m, i) => { const v = Array.isArray(hs.cells) ? hs.cells[i] : null; if (v !== null && v !== undefined) carry[m] = boxNum(Number(v)); });
      const tr = hs.tobi_to && Array.isArray(hs.tobi_to.r) ? hs.tobi_to.r : [];
      picking = { seats: hs.seats.filter(actOf), tid: t.table_id, n: t.rules.players, carry, tobiM: tr.map((i) => hs.seats[i]).filter(actOf), yakiM: (Array.isArray(hs.yaki_r) ? hs.yaki_r : []).map((i) => hs.seats[i]).filter(actOf), offB: hs.seats.filter((m) => !actOf(m)).map(nameOf), seen0: Number.isInteger(hs.seen_n) ? hs.seen_n : seenN(t.table_id), kai0: Number.isInteger(hs.kai) ? hs.kai : curKai(st, t.table_id) }; // 4n v3 (3) ／ 5w §1 止め1：外した組の kai も運ぶ（無い＝今の写しの kai）：外した組の seen_n を運ぶ
      entry = null; page = 'pick'; render(); sync();
    };
    if (q('#rDrop')) q('#rDrop').onclick = () => { if (tabStop()) return; dropAllAsk = false; tgAsk = false; outbox = dropHead(outbox); keep(OUTR, outbox); since = null; rerender(); sync(); }; // 後ろは held_after_drop＝読み直しで当て直してから送る（捨てた組は写しに当たっている＝since を戻して必ず置き換える）
    // P6g §3：［全部捨てる］は1段確かめる・merge も空にする（押す前の ± が後で黙って送られない）・［もう一度送る］は先頭の held busy を外して1回だけ送る
    if (q('#rDropAll')) q('#rDropAll').onclick = () => { dropAllAsk = true; rerender(); };
    if (q('#rDropAll2')) q('#rDropAll2').onclick = () => { if (tabStop()) return; dropAllAsk = false; clearTimeout(mergeTimer); outbox = []; keep(OUTR, outbox); since = null; rerender(); sync(); };
    if (q('#rNdName')) { const ip = q('#rNdName'); ip.oninput = () => { ndDraft = ip.value; }; if (ndFocus) { ip.focus(); try { ip.setSelectionRange(ip.value.length, ip.value.length); } catch { /* 選べなくても打てる */ } } }
    if (q('#rNdSend')) q('#rNdSend').onclick = () => { if (tabStop()) return; // P-b §1-4：mA のまま member_add の名前を替え・新しい op_id で送る（まだ dup なら(a)で印に戻る）
      if (ndAt() !== 0 || heldInfo(outbox)) return;
      const c = nameCheck(ndDraft || '');
      if (!c.ok) { ndErr = c.msg; rerender(); return; }
      const key = nameKey(c.name);
      if (sameKey(st, key, null)) { ndErr = '同じ名前の人がもういます。別の名前にしてください。'; rerender(); return; } // 3x：消した人の名前も
      const g = outbox[0], mA = g.namedup.member_id;
      const { namedup, sent_at, held, ...rest } = g;
      outbox = [{ ...rest, op_id: uuid(), ops: g.ops.map((o) => (o.op === 'member_add' && o.member_id === mA ? { ...o, name: c.name } : o)) }, ...outbox.slice(1)];
      keep(OUTR, outbox); ndDraft = null; ndErr = null; retryN = 0; rerender(); sendOutbox();
    };
    el.querySelectorAll('[data-stx]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.stx); staleNotes = staleNotes.filter((_, j) => j !== i); keep(STALEK, staleNotes); rerender(); }; }); // STALEPT：✕ で閉じるまで出す
    if (q('#rNdDrop')) q('#rNdDrop').onclick = () => { if (tabStop()) return; if (ndAt() !== 0 || heldInfo(outbox)) return; ndDraft = null; ndErr = null; dropAllAsk = false; outbox = dropHead(outbox); keep(OUTR, outbox); since = null; rerender(); sync(); }; // 外すのは印の組（＝先頭）だけ
    if (q('#rResend')) q('#rResend').onclick = () => { if (tabStop()) return; dropAllAsk = false; outbox = unholdBusy(outbox); keep(OUTR, outbox); retryN = 0; rerender(); sendOutbox(); };
    if (q('#rTgBack')) q('#rTgBack').onclick = () => { if (!tblGone()) return; tgAsk = true; rerender(); };
    if (q('#rTgNo')) q('#rTgNo').onclick = () => { tgAsk = false; rerender(); };
    if (q('#rTgGo')) q('#rTgGo').onclick = () => { if (tabStop()) return; // TBLGONE v2 §3：[戻す組, 止まっていた組（bad は倉庫に答えが残らない＝新しい op_id で送る・送った印は外す）, 残り]
      const g = tblGone(); tgAsk = false;
      if (!g || !tgCan(g)) { rerender(); return; }
      const { held, sent_at, ...it } = outbox[0];
      outbox = [{ op_id: uuid(), ops: tableChain(st, g.hd).map((tid) => ({ op: 'table_edit', table_id: tid, voided: false })) }, { ...it, op_id: uuid() }, ...outbox.slice(1)];
      keep(OUTR, outbox); retryN = 0; dropAllAsk = false; rerender(); sendOutbox();
    };
    if (q('#rRelogin')) q('#rRelogin').onclick = () => relogin(() => { if (dead) return; stopped = null; loginErr = null; rerender(); kick(); sync(); });
    tgWire();
  }

  function render() {
    if (page !== 'seisan') endAsk = false; // A27 §1：押した印は精算の頁の外へ持ち越さない
    if (lgAsk && lgAsk !== page) lgAsk = false; // L：確かめは出した頁だけ
    if (page !== 'room' && page !== 'seisan') lgOk = false;
    if (goHome && page !== 'seisan') goHome = false; // A11 止め2：精算を離れた（打ちかけ・別の頁）＝ホームへ飛ばない
    if (!VIEW && lgEnded()) { // LEAGUE-SHUURYOU v11.1 S2：(A) 打ちかけを拾う（どの頁でも・1回ずつ）→ (B) 頁だけ移す（:888 の前）
      const g = grabDrafts(); if (g.length) lost = (lost || []).concat(g);
      if (!['seisan', 'tochu'].includes(page) || (closedHold() && page === 'tochu')) { page = 'seisan'; result = true; endAsk = false; lgAsk = false; lgOk = false; confirming = false; viewSnap = false; }
    }
    // 終えた部屋の頁は room・seisan・rules だけ（他に居たら room へ・B3b-1 §3）
    if (shut() && !['room', 'seisan', 'rules', 'tochu', 'rireki', ...(VIEW ? [] : ['hist'])].includes(page)) { page = 'room'; entry = null; picking = null; } // 5v：見るだけは変更履歴（取り消しの書き）へ行かない
    if (closedObi) closedObi(!!room.closed && !closedHold()); // 足し①の帯が出る時は「見ることはできます」の帯を外す（帯は1枚）
    if (prefill && openPrefill()) return;
    if (page === 'edit') return renderEdit();
    if (page === 'pick') return renderPick();
    if (page === 'me') return renderMe();
    if (page === 'seisan') { if (result) return renderSeisan(dOf(), 'result'); if (table && !lgEndSid(table.session_id)) return renderSeisan(table.session_id); page = 'room'; } // LGFIX v4 F5：リーグの途中は精算の頁を出さない // v8：sid の元は2つ（結果の印＝D・他＝今の卓の日）・卓が無ければ部屋の頁
    if (page === 'rules') return renderRules();
    if (page === 'hist') return renderHist();
    if (page === 'rireki') return renderRireki();
    if (page === 'tochu') return renderTochu();
    // ［点数］＝点数計算（記録しない道具・tensu.html）へ。卓のルールを ?r= に、戻り先を ?from= に渡す（tensu.js の頭の取り決め）
    const ten = '/tensu.html?r=' + encodeURIComponent(JSON.stringify(R)) // 総当たり2 3v：リーグでない部屋もルールを変えた後は鎖の最後の卓のルール（room.rules は作った時のまま）
       + '&from=' + encodeURIComponent(location.pathname + location.search);
    // D2（絵 v157 ②）：リーグの対局は ‹ リーグの名前・題は「日付 卓n」
    const lgName = LG && lgInfo && lgInfo.league && typeof lgInfo.league.name === 'string' && lgInfo.league.name ? lgInfo.league.name : ROOM_DEFAULT; // 名が無い・まだ読めていない時＝do the math（11-27 司さん）
    const tHead = table ? st.tables.find((x) => x.table_id === tableChain(st, table.table_id)[0]) || table : null;
    const tDate = table ? (st.sessions.find((x) => x.session_id === table.session_id) || {}).date : null;
    bar({ back: FROM_LIST ? lgName : FROM_HIST ? HB.back : VIEW ? '戦績' : LG ? lgName : 'ホーム', onBack: FROM_LIST ? toList : FROM_HIST ? toHist : VIEW ? () => { location.href = '/senseki.html'; } : LG ? () => { location.href = '/league.html?room=' + encodeURIComponent(rid); } : undefined,
      title: LG && tHead ? md(tDate) + ' ' + (tHead.label || '卓') : '対局', right: 'ルール', onRight: () => { page = 'rules'; render(); }, ten });
    // 卓がまだ無い（shared で開催を倉庫で決める前）＝部屋のルールで空の表だけ出す（最初の点で startShared）
    const noteHtml = note ? '<p class="r-check bad" id="rCloseNote">' + esc(note) + '</p>' : '';
    // 終えた部屋に開催が1つも無い＝中身の字だけ（卓を触らない・B3b-1 §3 止め1）
    if (shut() && !table) { shownTag = tagKey(); el.innerHTML = bandsHtml() + noteHtml + '<p class="setsumei" id="rEmpty">' + (room.closed ? 'この部屋は終わりました。中身はありません。' : 'このリーグの対局はまだありません') + '</p>'; wireBands(); return; } // A27：［部屋を消す］はルールの頁
    const v = table ? chainView(st, table.table_id) : { date: today(), rate: baseRules().rate ?? null, rows: [], nextNo: 1, windows: [], seatPeople: [], parts: [] }; // C4 §5a：鎖で1つ
    shownTag = tagKey();
    // SHARE v2.1 §2-1：bar の下の右寄せに［共有］（部屋なしは持ち主で端末だけの写しが無い時・shared は開いた部屋）。VIEW・終えた部屋は出さない
    const shareOk = !!onShare && !shut() && !(room.kind === 'solo' && (room.owner !== true || st.needs_upload));
    const topB = (table && (LG || !MINE) ? '<button type="button" class="btn-s" id="rTochu">途中経過</button>' : '') /* TOCHU-FUTSUU v1：普通の対局にも（戦績の自分の回戦だけの見るだけ＝MINE は出さない） */ + (shareOk ? '<button type="button" class="btn-s" id="rShareTop"' + (shareWait ? ' disabled' : '') + '>共有</button>' : '');
    let h = viewDayHtml() + (topB ? '<div class="r-tochu-top">' + topB + '</div>' : '') + (shareOk && shareMsg ? '<p class="r-check bad" id="rShareMsg">' + esc(shareMsg) + '</p>' : '') + nearHtml() + takuHtml() + '<div class="r-top"><span>' + esc(md(v.date)) + '・' + rateText(v.rate) + '</span>' + liveTag() + (rirekiOk() && !(VIEW && LG) ? '<button type="button" class="btn-s" id="rRireki">対局履歴</button>' : '') + '</div>' + bandsHtml() + noteHtml; // v7.1 §3（12-02）：名前の帯（F7 v4 M3）は外した＝戦績は名前ごと・本人を決めない
    if (isAlt(table)) h += '<div class="r-white" id="rAltObi">' + esc(playersLabel(chainLast(table).rules)) + 'の卓（リーグのもう一方のルール）</div>';
    h += mochiHtml(v); // mochi §4・§6-1：▾ は表の有る無しに関わらず点の表の上（右）
    // 5w §3・§4：リーグの日の卓は今の回戦（鎖の最後の卓の kai）の半荘だけ（▾ なし）・見るだけは全回戦を縦に（見出し「N回戦」）。窓と精算は卓の全部のまま（司さん 12-04「リーグ全体でやれや」）
    //   今の回戦がまだ空（［次の対局へ］の後）＝表の頭だけ（選んだ人）
    const rsV = VIEW && !(LG && table) ? kaiList() : [];
    if (VIEW && LG && table) h += kaiTakuHtml(v); // KAISENTAKU（司さん 12-14）：リーグの内容＝各「N回戦」の横にその回戦の卓の釦・押すとその卓のその回戦（対局履歴の釦は同じ中身なので出さない・上の卓の札は精算の窓の卓を選ぶので残す）
    else if (rsV.length >= 2) h += rsV.map((r) => '<p class="sec r-kai-h" data-kai="' + r.no + '">' + r.no + '回戦</p>' + (renderTable(mineV(kaiView(v, r))) || '<p class="r-hint">半荘なし</p>')).join('');
    else h += (v.rows.some((r) => !r.voided) || mochiAny(v) || chipAny(v) ? renderTable(mineV(kaiView(v))) : '') || renderHead(preSeats());
    // 終えた部屋は［n回目の点を入れる］を出さない・終える送りの最中（closing）は押せない形
    if (!shut() && !(LG && !table && !isL())) h += '<button class="btn btn-main r-add" id="rAdd"' + (closingOn() ? ' disabled' : '') + '>' + addText(v) + '</button>'; // L でない入は日が開くまで出さない
    h += nextBtnHtml(v);
    if (LG && isL() && !shut() && !lgGone()) h += lgEndHtml('r'); // LGENDPOS（コンサル 12-14）：［リーグを終了］は［次の対局へ］のすぐ下・人ごとの札の上（前は頁の一番下）。出す条件は LEAGUE-SHUURYOU §2(a) のまま（L・終えていない時はいつも・半荘の無い日でも）
    if (!LG && table && !lgDay(table) && !shut() && canRule() && v.rows.some((r) => !r.voided)) h += '<button class="btn btn-line" id="rLwSwapN"' + (closingOn() ? ' disabled' : '') + '>人を替える</button>'; // LGSWAP 2本目（ふつうの部屋）：点が入った後も卓の人を1枚で替える（3人⇔4人も・同じ鎖・点はそのまま）
    h += staleHtml(); // 窓の上（2d §3 読めない時）
    // B1：席だけの卓（行がまだ無い）も窓と ± を出す＝並べは seatWin（画面だけ）。✓ と［精算を見る］は今まで通り windows が在る時だけ
    if (!MINE && (v.windows.length || v.seatPeople.length)) h += renderWindows(v);
    if (MINE && v.windows.length) h += mineMadoHtml(v); // HOMEHIST-A（12-26 司さん「使った対局やなくて消すなやそこに合計点がでるような作りやろが」）：戦績・対局履歴から開いた対局にも札をいつも出す（12-14 の「札を出さない」は取り消し・✓合計0 と［精算を見る］は出さないまま）
    // 12-04 司さん「清算ボタンも結果画面に移して」：［対局終了］（リーグは［リーグを終了］）が出る人には［精算を見る］を出さない＝精算は終えた後の結果の画面で見る。
    // 終える釦が出ない人（リーグの L でない人・締めた部屋・見るだけ）は精算を見る道が他に無い＝今まで通り［精算を見る］を出す
    const sid = table && table.session_id;
    // LGFIX v3 F1：リーグの日に［対局を中断］は出さない（中断は作らない・司さん 12-06）
    const endN = !!(table && !shut() && !lgEndSid(sid) && v.windows.length);
    if (v.windows.length && !MINE) h += renderCheck(v) + (pmErr ? '<p class="r-check bad" id="rPmErr">' + esc(pmErr) + '</p>' : '') + (endN || lgEndSid(sid) ? '' : '<button class="btn btn-line" id="rSeisan">精算を見る（誰が誰に）</button>');
    else if (pmErr) h += '<p class="r-check bad" id="rPmErr">' + esc(pmErr) + '</p>';
    // LGFIX v4 F5b（本番前 taiketsu S1・12-06）：戦績の［内容］（見るだけ）で終えたリーグ＝通しの精算（結果の画面と同じ体・書かない）を後から見る道。本番の戦績［精算を見る］を残す
    if (VIEW && lgEnded()) h += '<button class="btn btn-line" id="rLgRes">精算を見る（誰が誰に）</button>';
    // A27 §1（司さん 11-26「ここに出すなら対局終了ボタンやろが」）：頁の一番下は［対局終了］＝精算の頁の［対局終了］と同じ道（出す条件も同じ・押したら精算の頁で押す）
    // L §1 A23：リーグの日は［リーグを終了］＝L だけ（L でない人は ‹ で戻る）・その日のどの卓かに回が在れば出す・下に字
    // 12-04：終えた後も［対局終了］を出す（精算を見る道がここだけになった）。終えた後に押す＝結果の画面へ（変わっていれば「今の中身で対局終了し直す」）
    const settled = st.settles.some((x) => x.session_id === sid);
    if (table && !shut()) {
      if (lgEndSid(sid)) {
        if (isL() && !writeBlocked() && !settled) h += takuGoneHtml(sid); // NEXT2 §3：頁の下は消した卓の［戻す］だけ（［卓Nを消す］は札の右の［…］）・L だけ・日が開いている時
      } else if (endN) h += '<button class="btn btn-main" id="rEnd"' + (closingOn() || goHome ? ' disabled' : '') + '>対局終了</button>';
    }
    el.innerHTML = h;
    fitNums(el, '.r-w-big'); // 4g
    fitNums(el, '.r-w-sv'); // CHIPUCHIWAKE：内訳の数が札に入らない時だけ縮める（入らなければ flex-wrap で数だけ下の行の右へ）
    fitNums(el, '.r-cnt'); // LGCHIPALL：280 で「+99」「−100」が［−］［＋］の間に入らない時だけ字を縮める（数の箱は 28px より細くしない）
    hyouAll(el); // BIG8-YOMU（12-12 コンサル「読めん」）：表の数は 10px より小さくしない＝4人の表に入らない時は人を縦に並べる形（.r-stk）
    const wrap = el.querySelector('.r-hyou-wrap');
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
    keepPressed(el); // TAKUSCROLL：卓の札の行は選んだ釦が見える所まで横に送る
    wireRoom(); wireBands(); wireLgEnd('r');
  }
  /* ── L §1 A25（l_sadame v1.3）：卓を消す・戻す＝L だけ・その日が締まっていない時（締めた日は頁の下を出さない＝釦も出ない）。
   * 鎖の全部の卓へ table_edit voided を1つの組で。点が在れば1回確かめ。消した卓は頁の下に［戻す］。卓が1つの日は消さない（戻す所の頁が無くなる） ── */
  const chainPts = (hd) => { const ch = tableChain(st, hd); return st.hanchans.filter((x) => ch.includes(x.table_id) && !x.voided).length; };
  /* TBLGONE v2（memory/mahjong_tblgone_sadame_2026-12-07.md）：先頭が bad at table_id で、その組の卓が今の写しで消した卓（日は消していない・リーグの日）＝{ hd 鎖の頭, sid, label } */
  function tblGone() {
    const h0 = outbox[0] && outbox[0].held;
    if (!h0 || h0.err !== 'bad' || h0.at !== 'table_id') return null;
    for (const o of outbox[0].ops) {
      const t = o.table_id ? st.tables.find((x) => x.table_id === o.table_id) : null;
      const ss = t ? st.sessions.find((x) => x.session_id === t.session_id) : null;
      if (!t || t.voided !== true || !ss || ss.voided || !lgEndSid(t.session_id)) continue;
      const hd = tableChain(st, t.table_id)[0], ht = st.tables.find((x) => x.table_id === hd);
      return { hd, sid: t.session_id, label: (ht && ht.label) || '卓' };
    }
    return null;
  }
  const tgCan = (g) => isL() && !writeBlocked() && !shut() && lgEndSid(g.sid) && !st.settles.some((x) => x.session_id === g.sid);
  function tgHtml(g, n) {
    const nm = esc(g.label), drop = '<button class="btn btn-line" id="rDrop">捨てる</button>';
    if (!tgCan(g)) return '<div class="r-red" id="rHeld" data-why="tblgone"><b>' + nm + 'は他の端末で消されました。この端末の点 ' + n + ' 件はまだ保存されていません。</b><span id="rTgNote">' + (isL() || st.settles.some((x) => x.session_id === g.sid) || shut() ? 'この日は締めたので送れません。' : '消した人に［戻す］を押してもらうと保存されます。') + '</span>' + drop + '</div>';
    if (tgAsk) return '<div class="r-red" id="rHeld" data-why="tblgone"><b id="rTgAsk">' + nm + ' を戻しますか？</b><span>' + chainPts(g.hd) + ' 回分の点が途中経過と精算に戻ります。別の卓に入れ直した時は［捨てる］（戻すと2重）</span><button class="btn btn-aka" id="rTgGo">戻して送る</button><button class="btn btn-line" id="rTgNo">やめる</button>' + drop + '</div>';
    return '<div class="r-red" id="rHeld" data-why="tblgone"><b>' + nm + 'は他の端末で消されました。この端末の点 ' + n + ' 件はまだ保存されていません。</b><button class="btn btn-main" id="rTgBack">卓を戻して送る</button>' + drop + '</div>';
  }
  const voidHeads = (sid) => st.tables.filter((t) => t.session_id === sid && t.voided === true && !st.tables.some((x) => x.next_table_id === t.table_id));
  // NEXT2 §3：［…］を出す条件＝今の［卓Nを消す］と同じ（L・日が開いている・締めていない・終えていない・その日の卓が2つ以上）
  const takuCan = (sid) => !!LG && isL() && !writeBlocked() && !shut() && lgEndSid(sid) && !st.settles.some((x) => x.session_id === sid) && dayHeads(sid).length > 1;
  // LEAGUE-SHUURYOU §3（12-04 司さん「➕卓の横に固定」）：［…］と開く札は外した＝［この卓を消す］は［＋卓］の右に固定（今の卓に効く）・点が在る時だけ確かめ
  function takuAskHtml(sid, on) {
    if (takuDel !== on || !takuCan(sid)) return '';
    const t = dayHeads(sid).find((x) => x.table_id === on);
    const m = chainPts(on);
    if (!t || !m) return '';
    return '<div class="r-red" id="rTkDelAsk"><b>' + esc(t.label || '卓') + ' を消しますか？</b><span>' + m + ' 回分の点が途中経過と精算から外れます。消した卓の［戻す］で戻せます。</span><button class="btn btn-aka" id="rTkDel2">消す</button><button class="btn btn-line" id="rTkDelNo">やめる</button></div>';
  }
  function takuGoneHtml(sid) {
    const gone = voidHeads(sid);
    return gone.length ? '<p class="r-hint" id="rTkGone">消した卓：' + gone.map((x) => esc(x.label || '卓') + '<button type="button" class="btn-s" data-tkback="' + esc(x.table_id) + '">戻す</button>').join('　') + '</p>' : '';
  }
  function takuVoid(hd, v) {
    if (!table || writeBlocked() || !isL()) return;
    const sid = table.session_id;
    const r = commit(tableChain(st, hd).map((tid) => ({ op: 'table_edit', table_id: tid, voided: v })));
    takuDel = null;
    if (!r.ok) { takuMsg = r.err === 'settled' ? SETTLED_T : r.msg || errText(r, 'league') || '卓を' + (v ? '消せ' : '戻せ') + 'ませんでした。'; render(); return; }
    takuMsg = null;
    const nx = v ? dayHeads(sid)[0] : st.tables.find((t) => t.table_id === hd);
    if (nx) setTable(nx);
    render();
  }
  /* ── 5w（5w_sadame_v3.md v3.6 §2〜§5）：リーグの日の卓の回戦＝倉庫の kai（人が［次の対局へ］を押した時だけ増える・lib rounds）。
   * 卓の表＝今の回戦（一番新しい）の半荘だけ・計＝その回戦の和（▾ は出さない）。窓・精算・［精算を見る］は卓の全部のまま。
   * 対局前の得点・チップ（v2.3 §2b #rMochiAll）は作らない：リーグの日は mochi・mochi_chip を lib が止める（mochiTable の lgSess）＝回戦2つ以上の卓に対局前の行は出ない。 ── */
  const lgOn = (tid) => { const t = tid ? st.tables.find((x) => x.table_id === tid) : null; return !!(LG && t && lgDay(t)); };
  const kaiList = () => (table && lgOn(table.table_id) ? rounds(st, table.table_id) : []);
  // v：鎖の表（chainView）→ その回戦（r＝無ければ今の回戦）の半荘と人だけ・計＝その回戦の和。回戦1つ・リーグでない日＝v のまま
  function kaiView(v, r0, rs0) {
    const rs = rs0 || kaiList(); // RIREKI：対局履歴は卓ごとの rounds を渡す
    if (rs.length < 2) return v;
    const r = r0 || rs[rs.length - 1], ids = new Set(r.hanchanIds);
    const rows = v.rows.filter((x) => ids.has(x.hanchan_id));
    // 人＝その回戦の行に出た人（回戦の中で［人を替える］をしても列が抜けない）・行が無い（今の回戦が空）＝回戦の人（選んだ人）
    const inR = new Set(rows.flatMap((x) => Object.keys(x.by || {})));
    const people = inR.size ? v.people.filter((p) => inR.has(p.member_id)).concat([...inR].filter((m) => !v.people.some((p) => p.member_id === m)).map((m) => ({ member_id: m, name: nameOf(m) }))) : r.members.map((m) => v.people.find((p) => p.member_id === m) || { member_id: m, name: nameOf(m) });
    const total10 = Object.fromEntries(people.map((p) => p.member_id).map((m) => [m, rows.reduce((a, x) => (x.ok && !x.voided && x.by[m] && x.by[m].pt10 !== null ? a + x.by[m].pt10 : a), 0)]));
    // TBLPPL（定め v1 §2・§3）：席の人（seatPeople＝今の卓の席）を列に足すのは今の回戦（番号が最後の回戦と同じ）だけ＝見るだけの過去の回戦はその回戦に出た人だけ
    return { ...v, rows, people, total10, seatPeople: r.no === rs[rs.length - 1].no ? v.seatPeople : [] }; // ★=== で比べない（rounds() は呼ぶたびに作り直す・見るだけの r0 は render の rsV の要素）★
  }
  /* RIREKI（12-13 18:46 司さん「緑丸の所に［対局履歴］釦・1回戦に2卓あるならその履歴（何卓でも）を中で見れるように」）：
   *   卓の頁は今の回戦だけ。［対局履歴］＝今日の全部の回戦 × 全部の卓（鎖で分かれた卓は1つ）の半荘の表。行の［n回］＝今の「点を直す」頁（直したら履歴へ戻る）。画面だけ・送る op は今のまま（cell_set） */
  function rirekiDay() {
    if (!table) return [];
    const sid = table.session_id;
    return dayHeads(sid).map((t) => { const rs = rounds(st, t.table_id); return { t, rs, live: rs.reduce((a, r) => a + r.liveIds.length, 0) }; });
  }
  // 出す時：今日のどれかの卓に前の回戦が在る（回戦2つ以上で半荘が在る）・リーグの日は半荘の在る卓が2つ以上
  // HISTMINE：v の行をその人の半荘だけに（列＝その行に出た人・計＝その行の和・席の人は足さない）。MINE が無い＝v のまま
  function mineV(v) {
    if (!MINE || !v) return v;
    const rows = v.rows.filter((x) => MINE.has(x.hanchan_id));
    const inR = new Set(rows.flatMap((x) => Object.keys(x.by || {})));
    const people = v.people.filter((p) => inR.has(p.member_id)).concat([...inR].filter((m) => !v.people.some((p) => p.member_id === m)).map((m) => ({ member_id: m, name: nameOf(m) })));
    const total10 = Object.fromEntries(people.map((p) => [p.member_id, rows.reduce((a, x) => (x.ok && !x.voided && x.by[p.member_id] && x.by[p.member_id].pt10 !== null ? a + x.by[p.member_id].pt10 : a), 0)]));
    return { ...v, rows, people, total10, seatPeople: [] };
  }
  /* HOMEHIST-A（homehist_a_sadame v7 §4）：開いた対局（MINE）の札。人＝出ている回の人だけ・額（big・hanBig）は chainView のまま＝新しく計算しない。
   *   枚数と used は chainView では最後の部（ルール変更の後）の分だけ＝ここは部の和・どれかの部で使っていれば行を出す。
   *   split＝レートの在る部と無い部が混ざる鎖だけ：レートありの回の和（点）と無しの回の和（pt）と合計に入っている対局前の得点（点）{ ten, pt10, mo }＝「精算」とは呼ばない（対局前の得点・別の卓で本当の精算と違う） */
  function mineWinV(v) {
    const parts = v.parts || [v], on = new Set(mineV(v).people.map((p) => p.member_id));
    const used = { ...v.used };
    for (const { kind } of KINDS) used[kind] = parts.some((p) => p.used[kind]);
    const perHide = parts.length > 1; // 途中でルールを変えた対局＝1枚の額は部ごとに違い得る（pt・レート）＝「1枚＝」を出さない
    const live = parts.filter((p) => p.rows.some((x) => x.ok && !x.voided) || p.windows.some((x) => x.pt10 !== 0)); // 半荘も枚も無い部（ルールを入れ直しただけ）は混ざりに数えない
    const mix = live.some((p) => (p.rate === null) !== (v.rate === null)); // 札の単位は最後の部で決まる＝それと違う部に中身が在れば（最後の部が空・取り消しだけでも）内訳の行を出す
    const windows = v.windows.filter((w) => on.has(w.member_id)).map((w) => {
      const ws = parts.map((p) => [p, p.windows.find((x) => x.member_id === w.member_id)]).filter((x) => x[1]);
      const o = { ...w };
      for (const { kind } of KINDS) o[kind] = ws.reduce((a, [, x]) => addS(a, x[kind] || 0), 0);
      const moIn = (p, x) => (p.extrasOk && p.rate !== null && p.mochiRate !== null ? x.mochiYen : 0); // 対局前の得点が big に入っている分（lib tableView の mochiIn と同じ条件）
      if (mix) o.split = ws.reduce((a, [p, x]) => (p.rate !== null ? { ...a, ten: addS(a.ten, addS(x.big, -moIn(p, x))), mo: addS(a.mo, moIn(p, x)) } : { ...a, pt10: addS(a.pt10, x.pt10) }), { ten: 0, pt10: 0, mo: 0 });
      return o;
    });
    return { ...v, windows, seatPeople: [], used, perHide };
  }
  function mineMadoHtml(v) {
    const p = (id, t) => '<p class="r-hint" id="' + id + '">' + t + '</p>';
    const bu = v.rows.some((x) => x.ok && !x.voided && !MINE.has(x.hanchan_id)); // 一部の回だけ＝そろった回で、出していない物が在る
    const chk = renderCheck(v); // 合わない訳の字だけ（✓ は出さない）
    return renderWindows(mineWinV(v)) + (LG ? p('rMineLg', 'この卓だけの合計です') : '') + (bu ? p('rMineBu', '上の計は出ている回だけ、下の合計は出ていない回も入れた卓全部です') : '') + (chk.includes('r-check bad') ? chk : '');
  }
  // KAISENTAKU（司さん 12-14「1回戦って書いてるところの横に1卓も2卓も（ある卓分）ボタンを作って並べて見せれるように」）：見るだけのリーグの日
  //   回戦ごとに、その回戦に取り消していない半荘が在る卓の釦（HISTMINE の時はその人が座った卓だけ・座った卓が無い回戦は出さない）。選ぶ＝押した卓→開いた卓→1つ目
  function kaiTakuHtml(v) {
    const d = rirekiDay(), K = d.reduce((a, x) => Math.max(a, x.rs.length), 0), on = tableChain(st, table.table_id)[0];
    let h = '';
    for (let no = 1; no <= K; no++) {
      const c = d.filter((x) => { const r = x.rs[no - 1]; return r && r.liveIds.length && (!MINE || r.liveIds.some((id) => MINE.has(id))); });
      if (!c.length) continue;
      const pk = kaiPick.get(no), x = c.find((y) => y.t.table_id === pk) || c.find((y) => y.t.table_id === on) || c[0];
      // TAKUSWIPE（司さん 12-14「N回戦のよこのボタンはその卓の数字が出るようにだけして、卓はスクロールで動かして」）：横は今見えている卓の名だけ・点の表は1卓ずつ指で左右（wireKaiSw が名を替える）
      const pg = c.map((y) => { const r = y.rs[no - 1]; const tb = (y.t.table_id === on ? renderTable(mineV(kaiView(v, r, y.rs))) : renderTable({ ...mineV(kaiView(chainView(st, y.t.table_id), r, y.rs)), tid: y.t.table_id, noMochi: true })) || '<p class="r-hint">半荘なし</p>'; return '<div class="r-kt-pg" data-tk="' + esc(y.t.table_id) + '" data-nm="' + esc(y.t.label || '卓') + '">' + tb + '</div>'; }).join(''); // 開いた卓は今までの表（席の人・枚）のまま
      h += '<section class="r-kt-kai" data-kai="' + no + '"><div class="r-kt-h"><p class="sec r-kai-h">' + no + '回戦</p><span class="r-kt-nm" data-kai="' + no + '">' + esc(x.t.label || '卓') + '</span></div><div class="r-kt-sw" data-kai="' + no + '" data-at="' + esc(x.t.table_id) + '">' + pg + '</div></section>';
    }
    return h || '<p class="r-hint">半荘なし</p>';
  }
  function rirekiOk() {
    if (!table) return false;
    const d = rirekiDay();
    if (d.some((x) => x.rs.length >= 2 && x.live > 0)) return true;
    return lgDay(table) && d.filter((x) => x.live > 0).length >= 2;
  }
  function renderRireki() {
    bar({ back: '対局', onBack: () => { page = 'room'; render(); }, title: '対局履歴' });
    shownTag = tagKey();
    const d = rirekiDay(), K = d.reduce((a, x) => Math.max(a, x.rs.length), 0), many = d.length >= 2 || LG;
    let h = '';
    for (let no = 1; no <= K; no++) {
      let g = '';
      for (const x of d) {
        const r = x.rs[no - 1];
        if (!r || !r.liveIds.length) continue;
        const tb = renderTable({ ...kaiView(chainView(st, x.t.table_id), r, x.rs), tid: x.t.table_id, noMochi: true });
        if (!tb) continue;
        // RIREKI 直し5（コンサル 12-13・絵の気づき①）：見出しの組の名は鎖の最後でなく、その回戦の半荘が打たれた卓（鎖の中の卓）の組＝回戦の途中で替えたら「4人→4人3打ち」
        const kt = []; for (const id of r.liveIds) { const hh = (st.hanchans || []).find((y) => y.hanchan_id === id), tt = hh && st.tables.find((y) => y.table_id === hh.table_id); if (tt && !kt.includes(tt)) kt.push(tt); }
        const alt = kt.some((y) => isAlt(y)), kl = [...new Set(kt.map((y) => playersLabel(y.rules)))].join('→');
        g += (many ? '<p class="r-rk-t" data-tk="' + esc(x.t.table_id) + '">' + esc(x.t.label || '卓') + (alt ? '<small>（' + esc(kl) + '）</small>' : '') + '</p>' : '') + tb;
      }
      if (g) h += '<section class="r-rk-kai" data-kai="' + no + '">' + (K >= 2 ? '<p class="sec r-kai-h">' + no + '回戦</p>' : '') + g + '</section>';
    }
    el.innerHTML = bandsHtml() + '<div class="r-rireki" id="rRirekiPg">' + (h || '<p class="r-hint">半荘なし</p>') + '</div>';
    hyouAll(el); // RIREKI 直し（実機の絵）：卓の頁と同じく描いた時に表の数と頭の名前（5字）を合わせる＝無いと幅が変わるまで「こっち…」
    wireBands();
    for (const b of el.querySelectorAll('#rRirekiPg .r-no')) b.onclick = () => { if (shut()) return; const t = st.tables.find((y) => y.table_id === b.dataset.t); if (!t) return; setTable(t); rirekiBack = true; startEntry(b.dataset.h); };
  }
  /* §5（v2.3 §1）半荘の名は次の3つだけで作る（「回目」「回」を番号に付ける所はここだけ＝試験の字の門）
   *   hanText(tid, hid, no)＝半荘の名。リーグの日＝(回戦が2つ以上なら「N回戦 」)＋回戦の中の M＋「回目」。でない日・hanPos が無い＝no（無ければ鎖の通し番号）＋「回目」・どれも無い＝null
   *   newText(tid, kai0)＝次に入れる半荘の名（kai0＝開いた時の回戦・無い＝今の回戦）。rowText(tid, hid, no)＝表の行の釦の字（リーグの日＝M＋「回」） */
  function hanText(tid, hid, no) {
    if (lgOn(tid)) { const p = hanPos(st, tid, hid); if (p) return (p.many ? p.kai + '回戦 ' : '') + p.m + '回目'; }
    if (Number.isInteger(no)) return no + '回目';
    const cv = tid ? chainView(st, tid) : null, r = cv ? cv.rows.find((y) => y.hanchan_id === hid) : null;
    const k = r ? (r.no ?? r.vno) : null; // DUPVOID §2：取り消した回は vno
    return Number.isInteger(k) ? k + '回目' : null;
  }
  function newText(tid, kai0) {
    if (!lgOn(tid)) { const cv = tid ? chainView(st, tid) : null; return (cv ? cv.nextNo : 1) + '回目'; }
    const p = newPos(st, tid), rs = rounds(st, tid);
    const k = Number.isInteger(kai0) && kai0 >= 1 && kai0 < p.kai ? kai0 : p.kai, m = k === p.kai ? p.m : rs[k - 1].liveIds.length + 1;
    return (p.many ? k + '回戦 ' : '') + m + '回目';
  }
  function rowText(tid, hid, no) {
    if (lgOn(tid)) { const p = hanPos(st, tid, hid); if (p) return p.m + '回'; }
    return no + '回';
  }
  // §3：［n回目の点を入れる］＝押して開く回（addNo＝鎖に開いている回が在ればその回）の名
  function addText(v) {
    if (!table) return newText(null) + 'の点を入れる';
    const ch = tableChain(st, table.table_id), op = st.hanchans.find((h) => ch.includes(h.table_id) && !h.voided && h.cells.some((x) => x === null));
    return (op ? hanText(table.table_id, op.hanchan_id, addNo(v)) : newText(table.table_id)) + 'の点を入れる';
  }
  /* §3［次の対局へ］：L だけ・倉庫が 5w を当て済みの卓（hasKai＝鎖の最後の卓に kai の鍵）・日が開いて締めていない時だけ出す。
   *   押せる＝今の回戦に取り消していない半荘が1つ以上・鎖に開いている半荘（点がまだ）が無い。押す＝人を選ぶ頁（nx）→［始める］で [table_next, table_seats（替えた時だけ）] を直送 */
  function nextCan(v) {
    if (!table || !lgOn(table.table_id) || !isL() || VIEW || shut() || writeBlocked() || !hasKai(st, table.table_id)) return null;
    const sid = table.session_id;
    if (!lgEndSid(sid) || st.settles.some((x) => x.session_id === sid)) return null;
    const rs = rounds(st, table.table_id), cur = rs[rs.length - 1];
    const live = !!cur && cur.hanchanIds.some((id) => { const h = st.hanchans.find((x) => x.hanchan_id === id); return h && !h.voided; });
    return { ok: live && !chainOpen(table) && !closingOn(), kai: curKai(st, table.table_id) };
  }
  function nextBtnHtml(v) {
    const c = nextCan(v);
    if (!c) return nextNote ? '<p class="r-hint" id="rNextNote">' + esc(nextNote) + '</p>' : '';
    return '<button class="btn btn-line" id="rNext"' + (c.ok ? '' : ' disabled') + '>次の対局へ</button>' + (nextNote ? '<p class="r-hint" id="rNextNote">' + esc(nextNote) + '</p>' : '');
  }
  function nextPick() {
    const c = nextCan();
    if (!c || !c.ok) return;
    const t = tOf(table.table_id);
    const s0 = lgDay(t) ? (baseSeats(st, t.table_id, t.rules.players).seats || []).filter(actOf) : Array.isArray(t.seats) && t.seats.length === n ? t.seats.filter(actOf) : []; // LGTAKUWAKE v5：リーグの日は今の回戦の人を最初から入れる
    nextNote = null; nextH.msg = null;
    picking = pickOf({ seats: s0, carry: {}, tobiM: [], yakiM: [], nx: { kai: c.kai + 1, seats0: (t.seats || []).slice() }, lwOk: true });
    entry = null; page = 'pick'; render();
  }
  // ［始める］（nx）＝直送。ok＝卓の頁（新しい回戦の空の表）・conflict＝読み直して卓の頁＋字・他＝選ぶ頁に字
  async function nextGo() {
    const p0 = picking, t = tOf(p0.tid);
    if (!t) { el.querySelector('#pErr').textContent = 'この卓は無くなりました。戻って卓を選んでください。'; return; }
    await nextSend(p0, nextOps(t, p0.nx.kai, p0.seats.slice()));
  }
  // 卓ごとの［始める］と L の1枚の頁（lwNextAll）で同じ形：[table_next, table_seats（人を替えた時だけ）]
  function nextOps(t, kai, seats) {
    const ops = [{ op: 'table_next', table_id: t.table_id, kai }];
    if (cn(t.seats || []) !== cn(seats)) ops.push({ op: 'table_seats', table_id: t.table_id, seats });
    return ops;
  }
  // 直送して ok＝卓の頁・他の端末が先に進めた＝読み直して卓の頁＋字・他＝選ぶ頁に字（卓ごと・1枚の頁で同じ）
  async function nextSend(p0, ops) {
    const redraw = () => { if (page === 'pick' && picking === p0) { renderPick(); const e = el.querySelector('#pErr'); if (e) e.textContent = nextH.busy ? '送っています…' : nextH.msg || ''; } };
    const ok = await sendDirect(nextH, ops, redraw);
    if (picking !== p0) return;
    if (ok) { picking = null; nextH.msg = null; toRoom(); return; }
    if (nextH.lost) { nextH.lost = false; nextH.msg = null; picking = null; toRoom(); nextNote = '他の端末が先に次の対局へ進めました。人は替えていません（替える時はもう一度押してください）。'; render(); }
  }
  /* ── D3（d3_sadame v1.3 §2・絵 v158 ④）：［途中経過］＝全体の順位→今の日の卓ごとの順位。赤帯（入っていない物）は出さない（司さん 11-27「警告文いらん」） ── */
  const RB_HEAD = { pt: 'ポイント', avg_pt: '平均pt', avg_rank: '平均順位' }; // CHIPUCHIWAKE v1.2：順位はポイントだけで並べる（見出しの「（ポイント・N半荘）」＝並べの元）
  // 平均は見せる字だけ小数2桁で四捨五入（順位は lib の掛け比べ・字の丸めで決めない）
  const avgPtText = (x) => { const v = rkAll ? x.pt10 : x.han10; return (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.round((Math.abs(v) * 10) / x.n) / 100).toFixed(2); }; // CHIPUCHIWAKE v1.3：平均は見せている数（ポイント／合計）で・並びは lib のポイントの平均
  const avgRankText = (x) => (Math.round((x.rankSum * 100) / x.n) / 100).toFixed(2);
    function renderTochu() {
    const lg = lgInfo && lgInfo.league;
    const head = table ? st.tables.find((x) => x.table_id === tableChain(st, table.table_id)[0]) || table : null;
    if (lgEnded() || result) bar({ back: '結果', onBack: () => { page = 'seisan'; result = true; render(); }, title: '途中経過' }); // LGFLASH v4：読みの前も戻るは結果（入力の部屋へ戻さない） // LEAGUE-SHUURYOU v9：終えたリーグの途中経過から戻る＝結果の画面
    else if (FROM_LIST) bar({ back: lg && typeof lg.name === 'string' && lg.name ? lg.name : ROOM_DEFAULT, onBack: toList, title: '途中経過' }); // LGFIX v4 F2
    else bar({ back: head ? head.label || '卓' : '対局', onBack: toRoom, title: '途中経過' });
    shownTag = tagKey();
    if (!LG) { tochuFutsuu(head); return; } // TOCHU-FUTSUU v1（12-14 司さん「途中経過も普通の対局にもつけろ」）：この対局の順位だけ
    const lgName = lg && typeof lg.name === 'string' && lg.name ? lg.name : ROOM_DEFAULT;
    let h = '<div class="r-top"><span>' + esc(lgName) + '</span>' + liveTag() + '</div>' + bandsHtml();
    const rk = rankOut(); h += rk.h; // LGEND P2：結果の画面と同じ部品（順位の表は1か所＝壊しも1か所に当たる）
    if (!rk.ok) { el.innerHTML = h; wireTochu(); return; } // 門＝数を1つも出さない
    const sid = lgEnded() || result ? dOf() : table ? table.session_id : null; // v9：終えたリーグの卓ごとは D の日（半荘の無い日は出さない）
    const heads = sid ? tableChains(st, sid) : [];
    if (heads.length) {
      const date = (st.sessions.find((x) => x.session_id === sid) || {}).date;
      // 5w §4（v2.3 §3）：卓ごとの順位は卓ごとに［N回戦 ▾］（その卓の回戦が2つ以上の時）・初めはその卓の今の回戦・どの卓も出る。その回戦の人と半荘だけ・順位はその回戦の半荘の pt の和
      //   チップ・祝儀は回戦に分けられない（卓に1つ）＝ここでは出さない（全体の順位の「うちチップ等」に入っている）
      h += '<div class="r-tc" id="tTables"><div class="r-tc-h">卓ごとの順位　<span class="r-nw">' + esc(md(date)) + '</span></div>';
      for (const hd of heads) {
        const rs = rounds(st, hd), want = tKai && tKai.get(hd);
        const r = rs.length ? rs.find((x) => x.no === want) || rs[rs.length - 1] : null;
        const ids = r ? new Set(r.hanchanIds) : null;
        // CHIPUCHIWAKE 直し2：［合計］の時は卓の鎖まるごと（チップ・祝儀は卓に1つ＝回戦に分けない）・回戦の選びは出さない・並びは lib のポイント（cmpBy pt＝han10）
        const tr = rkAll ? tableRank(st, hd, { all: true }) : tableRank({ ...st, hanchans: ids ? st.hanchans.filter((x) => ids.has(x.hanchan_id)) : st.hanchans, extras: [] }, hd);
        if (!tr.ok) continue;
        const t = st.tables.find((x) => x.table_id === hd);
        const sel = rkAll ? (rs.length >= 2 ? '<small>（全回戦）</small>' : '') : rs.length >= 2 ? '<select data-tkai="' + esc(hd) + '" aria-label="回戦">' + rs.map((x) => '<option value="' + x.no + '"' + (x === r ? ' selected' : '') + '>' + x.no + '回戦</option>').join('') + '</select>' : '';
        h += '<div class="r-tc-t r-tc-hk"><span data-tk="' + esc(hd) + '">' + esc((t && t.label) || '卓') + '</span>' + sel + '</div><div class="r-tc-wrap"><table class="r-tc-mini"><tr><th>順位</th><th>' + (rkAll ? '合計' : 'pt') + '</th></tr>'; // コンサル 12-01：1回戦＝1半荘＝回の列は pt と同じ数＝出さない
        for (const x of tr.rows) {
          if (!rkAll && r && rs.length >= 2 && !r.members.includes(x.member_id)) continue;
          h += '<tr data-m="' + esc(x.member_id) + '"><td><span class="r-rk">' + (x.rank === null ? '' : x.rank) + '</span>' + N5(x.name) + '</td><td class="' + sign(x.pt10) + '">' + fmtPt(x.pt10) + '</td></tr>';
        }
        h += '</table></div>';
      }
      h += '</div>';
    }
    el.innerHTML = h; wireTochu();
  }
  // TOCHU-FUTSUU v1（mahjong_tochufutsuu_sadame）：普通の対局＝この卓の鎖まるごとの順位（lib tableRank・チップ等込み）・［ポイント］［合計］は数だけ替える・並びは lib のポイント（cmpBy pt＝リーグと同じ1行）
  function tochuFutsuu(head) {
    const v = head ? chainView(st, head.table_id) : null;
    let h = '<div class="r-top"><span>' + esc(md(v ? v.date : today())) + '・' + rateText(v ? v.rate : null) + '</span>' + liveTag() + '</div>' + bandsHtml();
    const tr = head ? tableRank(st, head.table_id, { all: rkAll }) : { ok: false }; // 司さん「並べなおせや」：［合計］は合計で並べる
    const n = tr.ok ? tr.view.rows.filter((r) => r.ok).length : 0;
    if (!tr.ok || !n) { el.innerHTML = h + '<p class="setsumei" id="tNone">まだ半荘がありません</p>'; wireTochu(); return; }
    h += '<div class="seg r-rkv" id="tRkv" role="group" aria-label="順位の表の数"><button type="button" data-rkv="han" aria-pressed="' + !rkAll + '">ポイント</button><button type="button" data-rkv="all" aria-pressed="' + rkAll + '">合計</button></div>';
    h += '<div class="r-tc" id="tAll"><div class="r-tc-h">この対局の順位<span class="r-nw">（' + (rkAll ? '合計' : 'ポイント') + '・' + n + '半荘）</span></div><div class="r-tc-wrap"><table><tr><th>順位</th><th>' + (rkAll ? '合計' : 'ポイント') + '</th><th>半荘</th></tr>';
    for (const x of tr.rows) h += '<tr data-m="' + esc(x.member_id) + '"><td><span class="r-rk">' + (x.rank === null ? '' : x.rank) + '</span>' + N5(x.name) + '</td><td class="' + sign(rkAll ? x.pt10 : x.han10) + '">' + fmtPt(rkAll ? x.pt10 : x.han10) + '</td><td>' + x.n + '</td></tr>';
    el.innerHTML = h + '</table></div></div>'; wireTochu();
  }
  function wireTochu() {
    const q = (s) => el.querySelector(s);
    if (q('#tAgain')) q('#tAgain').onclick = () => { since = null; sync(); };
    wireRkv();
    for (const x of el.querySelectorAll('[data-tkai]')) x.onchange = (e) => { if (!tKai) tKai = new Map(); tKai.set(x.dataset.tkai, Number(e.target.value)); render(); }; // 5w §4 // since を付けずに読む（readSt も false の間は付けない）
    wireBands();
  }
  /* ── D2：［卓1］［卓2］…（何卓でも横に流す）・L にだけ［＋卓］ ── */
  /* 5v §3：見るだけの時の日を選ぶ（取り消していない開催が2つ以上・新しい順・選ぶ＝その日の closedTable） */
  function viewDayHtml() {
    if (!VIEW || !LG || MINE) return ''; // HISTMINE：戦績の行（1つの日）から来た時は日を選ばない・HISTVIEW 止め3：日を選ぶのはリーグだけ（リーグでない部屋は戦績の行の開催だけ）
    const ss = st.sessions.filter((s) => !s.voided);
    if (ss.length < 2) return '';
    const cur = table ? table.session_id : null;
    return '<div class="r-vday"><select class="s-sel" id="rDay" aria-label="日を選ぶ">' + ss.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => '<option value="' + esc(s.session_id) + '"' + (s.session_id === cur ? ' selected' : '') + '>' + esc(md(s.date) || (i + 1) + '日目') + (s.place ? `（${esc(s.place)}）` : '') + '</option>').join('') + '</select></div>';
  }
  function keepPressed(root) {
    for (const sc of root.querySelectorAll('#rTkSc')) {
      const b = sc.querySelector('[aria-pressed="true"]'); if (!b || sc.scrollWidth <= sc.clientWidth + 1) continue;
      const a = sc.getBoundingClientRect(), c = b.getBoundingClientRect();
      if (c.left < a.left) sc.scrollLeft += c.left - a.left - 8; else if (c.right > a.right) sc.scrollLeft += c.right - a.right + 8;
    }
  }
  function takuHtml() {
    if (!LG || !table) return '';
    const sid = table.session_id, on = tableChain(st, table.table_id)[0];
    const heads = dayHeads(sid).filter((t) => { if (!MINE) return true; const ids = new Set(tableChain(st, t.table_id)); return st.hanchans.some((x) => ids.has(x.table_id) && !x.voided && MINE.has(x.hanchan_id)); }); // HISTMINE：その人が座っていない卓の札は出さない
    let h = '<div class="r-taku" id="rTaku"><div class="r-tk-sc" id="rTkSc">'; // TAKUSCROLL（司さん 12-14「左右にスクロールで卓を動かせん？」）：卓の札は折り返さず1行・指で左右（選んだ卓は見える所へ寄せる・keepPressed）。［＋卓］［消す］［人を替える］は流れの外で隠れない
    for (const t of heads) {
      const alt = isAlt(chainLast(t));
      h += '<button type="button" class="r-tk" data-tk="' + esc(t.table_id) + '" aria-pressed="' + (t.table_id === on) + '">' + esc(t.label || '卓') + (alt ? '<small>（' + esc(playersLabel(chainLast(t).rules)) + '）</small>' : '') + '</button>';
    }
    h += '</div>';
    const canAdd = isL() && !shut() && lgDay(table);
    const del = takuCan(sid);
    if (canAdd || del) h += '<span class="r-tk-end">'; // TKDEL（12-12 コンサル）：［＋卓］と［消す］は1かたまり＝折れる時も離れない
    if (canAdd) h += '<button type="button" class="r-tk r-tk-add" id="rTakuAdd"' + (altsOf(sid).length ? ' aria-expanded="' + takuPick + '"' : '') + (closingOn() ? ' disabled' : '') + '>＋卓</button>';
    if (del) h += '<button type="button" class="btn-s lg-del-s r-tk-del" id="rTkDel">消す</button>'; // LEAGUE-SHUURYOU §3・TKDEL：字は全画面の［消す］にそろえる（12-06 KESU）・形は .btn-s
    if (canAdd && !st.settles.some((x) => x.session_id === sid)) h += '<button type="button" class="btn-s r-tk-del" id="rLwSwap"' + (closingOn() ? ' disabled' : '') + '>人を替える</button>'; // LGSWAP（CI l2 L10：［消す］は［＋卓］のすぐ右のまま＝［人を替える］はその右）：いつでも全卓の人を1枚で替える（3人⇔4人も・同じ鎖・卓は消さない）
    if (canAdd || del) h += '</span>';
    h += '</div>';
    const alts = canAdd && takuPick && !closingOn() ? altsOf(sid) : [];
    if (alts.length) {
      const mr = mainR(sid);
      h += '<div class="chips r-tk-pick" id="rTakuPick"><button type="button" id="rTakuMain">' + esc(mr ? playersLabel(mr) : n + '人') + 'の卓</button>' + alts.map((a) => '<button type="button" id="' + (a.k === 'alt2' ? 'rTakuAlt2' : 'rTakuAlt') + '">' + esc(playersLabel(a.r)) + 'の卓</button>').join('') + '</div>';
    }
    h += takuAskHtml(sid, on);
    return h;
  }
  // LGMIX §4：その日のもう一方のルール（在る物だけ・alt が先）
  function altsOf(sid) {
    const d = dayOf(sid), out = [];
    if (d && d.rules_alt && typeof d.rules_alt === 'object' && Number.isInteger(d.rules_alt.players)) out.push({ k: 'alt', r: d.rules_alt });
    if (d && d.rules_alt2 && typeof d.rules_alt2 === 'object' && Number.isInteger(d.rules_alt2.players)) out.push({ k: 'alt2', r: d.rules_alt2 });
    return out;
  }
  // MIKIRE 12-07：卓の釦は折り返して全部見える（.r-taku の flex-wrap）＝今の卓を横へ送る takuScroll は要らなくなったので外した
  function pickTaku(tid) {
    const t = st.tables.find((x) => x.table_id === tid);
    if (!t) return;
    setTable(t); takuNote = null; takuMsg = null; pmErr = null; ruleNote = null; takuPick = false;
    render();
  }
  // 3r：［＋卓］の名＝その日の頭の卓（ルール変更の続きの行は数えない・取り消した頭は入れる＝［戻す］で同じ名が2つにならない）の名に無い一番小さい「卓n」
  function nextTakuLabel(sid) {
    const used = new Set(st.tables.filter((t) => t.session_id === sid && !st.tables.some((x) => x.next_table_id === t.table_id)).map((t) => t.label));
    let k = 1;
    while (used.has('卓' + k)) k++;
    return '卓' + k;
  }
  // ［＋卓］＝table_add（名は nextTakuLabel・k＝'alt'／'alt2' はもう一方の卓）。並びに積む（L でない・その欄の無い日は写しで弾く＝lib §2）
  function addTaku(k) {
    if (!table || writeBlocked()) return;
    const sid = table.session_id, tid = uuid();
    const op = { op: 'table_add', table_id: tid, session_id: sid, label: nextTakuLabel(sid) };
    if (k === 'alt') op.alt = true;
    else if (k === 'alt2') op.alt2 = true;
    takuPick = false;
    const r = commit([op]);
    if (!r.ok) { takuMsg = r.msg || errText(r, 'league') || '卓を足せませんでした。'; render(); return; }
    takuMsg = null;
    setTable(st.tables.find((t) => t.table_id === tid) || table);
    render();
  }

  // 0回目（行が0）の表の頭＝卓の人が在れば名前の列・無ければ［＋名前］×n。押すと人を選ぶ（決めるだけ・点の画面へは行かない）
  function renderHead(ps) {
    const off = shut() ? ' disabled' : ''; // 終えた部屋は卓の席を決めない（人を選ぶ頁へ行かない）
    const cells = ps ? ps.map((m) => '<th><button type="button" class="r-nm" data-seats="1"' + off + ' aria-label="' + esc(nameOf(m)) + '・人を選び直す"><span class="nm">' + esc(nameOf(m)) + '</span></button></th>')
      : Array.from({ length: n }, () => '<th><button type="button" class="r-nm r-nm-add" data-seats="1"' + off + '>＋名前</button></th>');
    return '<div class="r-hyou-wrap r-hyou-head"><table class="r-hyou"><thead><tr><th></th>' + cells.join('') + '</tr></thead></table></div>';
  }
  // 卓の席（倉庫の t.seats＝tableView の seatPeople）。長さ n・全員 active の時だけ使う
  function preSeats() {
    if (!table) return null;
    const x = tableView(st, table.table_id).seatPeople.map((p) => p.member_id);
    if (x.length !== n || new Set(x).size !== n) return null;
    if (!x.every((m) => { const y = st.members.find((z) => z.member_id === m); return y && y.active; })) return null;
    return x;
  }
  // 窓の並べ（画面だけ・お金の数は v.windows のまま）＝卓の席の順に「windows に在ればその窓・無ければ0の見せ窓」→席に居ない windows の人を今の順で
  function seatWin(v) {
    const byId = new Map(v.windows.map((w) => [w.member_id, w]));
    const zero = (p) => {
      const w = { member_id: p.member_id, name: p.name, big: 0, hanBig: 0, pt10: 0, dim: false }; // CHIPUCHIWAKE v1.1 止め3：0の見せ窓も hanBig 0
      for (const { kind } of KINDS) { w[kind] = 0; w[kind + 'Big'] = 0; w[kind + 'Pt10'] = 0; }
      return w;
    };
    const out = v.seatPeople.map((p) => byId.get(p.member_id) || zero(p));
    const inSeat = new Set(v.seatPeople.map((p) => p.member_id));
    for (const w of v.windows) if (!inSeat.has(w.member_id)) out.push(w);
    return colOrder(v, out); // COLORDER（colorder_sadame v1）：表の列と同じ並び＝最後の半荘の人が左・抜けた人は右端（人と値はそのまま）
  }
  /* ── mochi v4.7 §4（司さん 12-01「普段はドロップダウン式で目立たんようにしろや」・絵 mochi-e5／e7）：対局前の得点（紙で付けていた pt）
   * 置く卓＝鎖の最後（§1-3）。リーグの日・取り消した卓・開催は出さない（§1-2）。欄＝部屋の名簿の人（消していない人）＋消した人で 0 でない人（§1-7）
   * レートの欄の既定（§9-1＝§6-3）＝0 でない得点が在れば卓の mochi_rate（null は空）・無ければ今の卓のレート（null は空）。空＝レートなし
   * ［入れる］＝押した時の欄の値で、変わった人だけ extra_set（mochi）＋レートが持っている値と違う時だけ mochi_rate を1つの組で（§9-4・§7-3） ── */
  const mochiAny = (v) => (v.windows || []).some((w) => Number.isSafeInteger(w.mochiPt10) && w.mochiPt10 !== 0);
  const chipAny = (v) => (v.windows || []).some((w) => Number.isSafeInteger(w.mochiChip) && w.mochiChip !== 0); // 4k §1-7
  // 4k §1-4：窓の mochiPt10 はチップ×1枚の pt を足し込んだ数（合計0・値が在る時だけ）＝表の「対局前の得点」の行は紙の pt だけに戻す
  const chipIn10 = (v, w) => (v.mochiChipSum === 0 && Number.isSafeInteger(v.mochiChipPt10) && Number.isSafeInteger(w.mochiChip) ? w.mochiChip * v.mochiChipPt10 : 0);
  const mochiBy = (v) => Object.fromEntries((v.windows || []).filter((w) => Number.isSafeInteger(w.mochiPt10)).map((w) => [w.member_id, w.mochiPt10]));
  function mochiTable() {
    if (!table) return null;
    const lt = chainLast(table);
    if (!lt || lt.voided === true) return null;
    const s = st.sessions.find((x) => x.session_id === lt.session_id);
    if (!s || s.voided === true || lgSess(s)) return null;
    return lt;
  }
  const mochiKeys = (lt) => Object.prototype.hasOwnProperty.call(lt, 'mochi_rate') && Object.prototype.hasOwnProperty.call(lt, 'mochi_version'); // §8-1：鍵の無い卓（古い写し）には書かない
  const mochiCan = (lt) => !writeBlocked() && mochiKeys(lt); // §7-3：終えた部屋・終える送りの最中は開くだけ
  function mochiPeople(lt) {
    const rows = st.extras.filter((e) => e.table_id === lt.table_id && e.kind === 'mochi');
    const cRows = st.extras.filter((e) => e.table_id === lt.table_id && e.kind === 'mochi_chip'); // 4k §1-1：対局前のチップ・祝儀の枚
    const rowOf = (m) => rows.find((x) => x.member_id === m) || null;
    const cRowOf = (m) => cRows.find((x) => x.member_id === m) || null;
    return st.members.map((m) => ({ m, row: rowOf(m.member_id), cRow: cRowOf(m.member_id) }))
      .filter(({ m, row, cRow }) => m.active !== false || (row && row.value !== 0) || (cRow && cRow.value !== 0))
      .map(({ m, row, cRow }) => ({ member_id: m.member_id, name: m.name, active: m.active !== false, value: row ? row.value : 0, row, chip: cRow ? cRow.value : 0, cRow }));
  }
  // pt の字（鍵盤の字＝− と 3桁の , を含む）→ pt10・空は 0・読めない（「-」だけ・末尾が「.」＝MOCHIDASH）／±20億の外は NaN
  const mochiPt10In = (t) => {
    const x = String(t ?? '').replace(/[,，\s]/g, '').replace(/[−－ー]/g, '-');
    if (x === '') return 0;
    const mm = /^(-?)(\d+)(?:\.(\d))?$/.exec(x);
    if (!mm) return NaN;
    const n = Number(mm[2]) * 10 + Number(mm[3] || 0);
    if (!Number.isSafeInteger(n) || n > 2000000000) return NaN;
    return mm[1] ? -n : n;
  };
  // 4k §1-2：チップ・祝儀の鍵（mochi_chip_pt10・mochi_chip_version）の無い卓（古い写し）にはチップの欄を出さない
  const chipKeys = (lt) => Object.prototype.hasOwnProperty.call(lt, 'mochi_chip_pt10') && Object.prototype.hasOwnProperty.call(lt, 'mochi_chip_version');
  // 枚の字 → 整数（空は 0・「-」だけ（MOCHIDASH）と小数と ±20億の外は NaN）
  const chipIn = (t) => {
    const x = String(t ?? '').replace(/[,，\s]/g, '').replace(/[−－ー]/g, '-');
    if (x === '') return 0;
    if (!/^-?\d+$/.test(x)) return NaN;
    const n = Number(x);
    return Number.isSafeInteger(n) && Math.abs(n) <= 2000000000 ? n : NaN;
  };
  // 1枚の pt の字 → pt10（1〜9999）／null（空）／NaN
  const chipValIn = (t) => {
    if (String(t ?? '').replace(/[,，\s]/g, '') === '') return null;
    const n = mochiPt10In(t);
    return Number.isSafeInteger(n) && n >= 1 && n <= 9999 ? n : NaN;
  };
  const mochiPtText = (pt10) => (pt10 === 0 ? '0' : (pt10 < 0 ? '−' : '') + (Math.abs(pt10) / 10).toFixed(1));
  // レートの字 → 数／null（空）／NaN（10以上の10の倍数でない）
  const mochiRateIn = (t) => {
    const x = String(t ?? '').replace(/[,，\s]/g, '');
    if (x === '') return null;
    if (!/^\d+$/.test(x)) return NaN;
    const n = Number(x);
    return Number.isSafeInteger(n) && n >= 10 && n <= 2000000000 && n % 10 === 0 ? n : NaN;
  };
  function mochiInit(lt) {
    const ps = mochiPeople(lt);
    const any = ps.some((p) => p.value !== 0);
    const r0 = any ? lt.mochi_rate : tableView(st, lt.table_id).rate; // §9-1
    const cv0 = mochiCv0(lt);
    mochiForm = { tid: lt.table_id, vals: Object.fromEntries(ps.map((p) => [p.member_id, mochiPtText(p.value)])), chips: Object.fromEntries(ps.map((p) => [p.member_id, String(p.chip)])), cv: cv0 === undefined ? '' : mochiPtText(cv0), rate: r0 === null || r0 === undefined ? '' : String(r0), adding: null };
    // LOSTUPD §3a：開いた時の写し（人ごとの値と版・卓の生の値と版・欄に出した字）＝押した時に今の st と比べ、1つでも違えば送らない（混ぜない）
    mochiForm.snap = { ppl: Object.fromEntries(ps.map((p) => [p.member_id, mochiSnapP(p)])), rate0: lt.mochi_rate, mv: lt.mochi_version, cpt0: lt.mochi_chip_pt10, cpv: lt.mochi_chip_version };
    mochiForm.r0txt = mochiForm.rate; mochiForm.cv0txt = mochiForm.cv;
  }
  const mochiSnapP = (p) => ({ v: p.value, c: p.chip, rv: p.row ? p.row.version : 0, cv: p.cRow ? p.cRow.version : 0 });
  // LOSTUPD §3a：打ちかけ＝欄の字が開いた時に握った見せ値と違う（今の st とは比べない＝卓替わりで旧卓の値が0になり空振りする）
  function mochiDirty() {
    const F = mochiForm;
    if (!F || !F.snap) return false;
    if (F.adding) return true;
    if (F.rate !== F.r0txt || F.cv !== F.cv0txt) return true;
    for (const [m, x] of Object.entries(F.snap.ppl)) {
      if (Object.prototype.hasOwnProperty.call(F.vals, m) && F.vals[m] !== mochiPtText(x.v)) return true;
      if (Object.prototype.hasOwnProperty.call(F.chips, m) && F.chips[m] !== String(x.c)) return true;
    }
    return false;
  }
  // LOSTUPD §3a：開いた後に他の端末が変えたか（人の値・版・居る居ない・卓の生の値と版）
  function mochiStale(lt) {
    const S = mochiForm && mochiForm.snap;
    if (!S) return true;
    if (lt.mochi_rate !== S.rate0 || lt.mochi_version !== S.mv || lt.mochi_chip_pt10 !== S.cpt0 || lt.mochi_chip_version !== S.cpv) return true;
    const ps = mochiPeople(lt);
    if (ps.length !== Object.keys(S.ppl).length) return true;
    for (const p of ps) {
      const x = S.ppl[p.member_id], y = mochiSnapP(p);
      if (!x || x.v !== y.v || x.c !== y.c || x.rv !== y.rv || x.cv !== y.cv) return true;
    }
    return false;
  }
  const MOCHI_CONFLICT = '他の人が先に直しました。今の値を出したので、もう一度入れてください。';
  const MOCHI_TBLCHG = 'ルールが変わって卓が替わりました。今の値を出したので、もう一度入れてください。';
  // LOSTUPD §3a：卓 id が替わった＝作り直す。打ちかけが在った時だけ字（無ければ黙って今の値）
  function mochiReinit(lt) { const d = !!mochiForm && mochiForm.tid !== lt.table_id && mochiDirty(); mochiInit(lt); if (d) mochiMsg = MOCHI_TBLCHG; }
  // 4k §1-6：1枚の pt の既定＝卓の mochi_chip_pt10 → ルールのチップ → 祝儀 → 空（窓を開く時と閉じる時の打ちかけ比べの両方がこれを使う＝写しを作らない）
  function mochiCv0(lt) { const R0 = lt.rules || {}; return [lt.mochi_chip_pt10, R0.chip_pt10, R0.shugi_pt10].find((x) => Number.isSafeInteger(x) && x >= 1); }
  function mochiSumText() {
    if (!mochiForm) return '';
    let sum = 0;
    for (const t of Object.values(mochiForm.vals)) { const x = mochiPt10In(t); if (Number.isNaN(x)) return '<p class="r-check bad" id="mSum">読めない数があります（pt は小数1桁まで）</p>'; sum += x; }
    let cs = 0, cAny = false;
    for (const t of Object.values(mochiForm.chips || {})) { const x = chipIn(t); if (Number.isNaN(x)) return '<p class="r-check bad" id="mSum">読めない枚数があります（整数だけ）</p>'; cs += x; if (x !== 0) cAny = true; }
    const bad = [];
    if (sum !== 0) bad.push('得点の合計が ' + fmtPt(sum) + ' pt 合いません');
    if (cs !== 0) bad.push('チップの合計が ' + fmtCnt(cs) + ' 枚 合いません'); // 4k §1-6：2つの合計を出す
    if (bad.length) return '<p class="r-check bad" id="mSum">' + esc(bad.join('・')) + '</p>';
    return '<p class="r-check ok" id="mSum">✓ 合計 0' + (cAny ? '・チップの合計 0' : '') + '</p>';
  }
  function mochiHtml(v) {
    const lt = mochiTable();
    if (!lt) return '';
    const bar = '<div class="r-mochi-bar"><button type="button" class="r-mochi-tg" id="rMochiTg" aria-expanded="' + mochiOpen + '">' + (mochiOpen ? '閉じる ▴' : '対局前の得点 ▾') + '</button></div>';
    if (!mochiOpen) return bar;
    if (!mochiForm || mochiForm.tid !== lt.table_id) mochiReinit(lt);
    const can = mochiCan(lt);
    const ps = mochiPeople(lt);
    for (const p of ps) if (!Object.prototype.hasOwnProperty.call(mochiForm.vals, p.member_id)) mochiForm.vals[p.member_id] = mochiPtText(p.value);
    for (const p of ps) if (!Object.prototype.hasOwnProperty.call(mochiForm.chips, p.member_id)) mochiForm.chips[p.member_id] = String(p.chip);
    if (mochiForm.snap) for (const p of ps) if (!Object.prototype.hasOwnProperty.call(mochiForm.snap.ppl, p.member_id)) mochiForm.snap.ppl[p.member_id] = mochiSnapP(p); // LOSTUPD §3a：足した時の値と版を握る
    const ck = chipKeys(lt); // 後から足した人（［＋名前］・他の端末）
    const ro = can ? '' : ' disabled';
    let h = '<div class="r-white r-mochi-p" id="rMochi"><div class="r-mochi-head"><b>対局前の得点</b><button type="button" class="r-mochi-tg" id="rMochiTg" aria-expanded="true">閉じる ▴</button></div>';
    for (const p of ps) h += '<div class="r-mochi-li"><span class="b">' + N5(p.name) + (p.active ? '' : '<small>（名簿から消した人）</small>') + '</span><input class="box" data-mo="' + esc(p.member_id) + '" value="' + esc(mochiForm.vals[p.member_id]) + '" autocomplete="off" aria-label="' + esc(p.name) + 'の対局前の得点（pt）"' + ro + '>' + (ck ? '<input class="box r-mochi-c" data-mc="' + esc(p.member_id) + '" value="' + esc(mochiForm.chips[p.member_id]) + '" autocomplete="off" aria-label="' + esc(p.name) + 'の対局前のチップ（枚）"' + ro + '>' : '') + '</div>';
    if (ck && ps.length) h = h.replace('<div class="r-mochi-li">', '<div class="r-mochi-li r-mochi-cols"><span class="b"></span><small>得点（pt）</small><small>チップ（枚）</small></div><div class="r-mochi-li">'); // 欄の見出し（一番上の人の前）
    if (can) {
      if (mochiForm.adding === null) h += '<button type="button" class="btn-s r-mochi-add" id="rMochiAdd">＋名前</button>';
      else h += '<div class="r-mochi-li"><input class="h-in" id="rMochiNm" value="' + esc(mochiForm.adding) + '" maxlength="20" autocomplete="off" aria-label="足す人の名前"><button type="button" class="btn-s" id="rMochiNmGo">登録</button></div>';
    }
    h += '<div class="r-mochi-li r-mochi-rate"><span class="b">レート（1pt＝）</span><input class="box" id="mRate" value="' + esc(mochiForm.rate) + '" autocomplete="off" aria-label="対局前の得点のレート（空＝レートなし）"' + ro + '></div>';
    if (ck) h += '<div class="r-mochi-li r-mochi-cv"><span class="b">チップ1枚 pt</span><input class="box" id="mChipV" value="' + esc(mochiForm.cv) + '" autocomplete="off" aria-label="対局前のチップ・祝儀の1枚の pt"' + ro + '></div>';
    h += mochiSumText(); // 総当たり2 4b：OK の絵 e7 に無い説明の行を消した
    const mb0 = can && mochiForm.back ? st.members.find((m) => m.member_id === mochiForm.back && !m.active) : null; // 3x R2b
    if (mb0) h += '<div class="r-red" id="rMochiBack"><b>' + esc(mb0.name) + 'さんは前に名簿から消した人です。同じ人ですか？</b></div><button type="button" class="btn btn-main" id="mBack"' + (mochiBackH.busy ? ' disabled' : '') + '>同じ人（' + esc(mb0.name) + 'を戻す）</button><button type="button" class="btn btn-line" id="mOther">別の人（名前を変えて登録 例：' + esc(mb0.name) + '2）</button>' + (mochiBackH.msg ? '<p class="err" id="mBackErr">' + esc(mochiBackH.msg) + '</p>' : '');
    if (mochiMsg) h += '<p class="err" id="rMochiErr">' + esc(mochiMsg) + '</p>';
    if (can) h += '<button type="button" class="btn btn-main" id="rMochiGo">入れる</button>';
    else if (!writeBlocked()) h += '<p class="r-hint" id="rMochiOld">読み込み直してから入れられます。</p>';
    return h + '<div class="kp" id="mKp" role="group" aria-label="数字の鍵盤" hidden></div></div>';
  }
  function mochiGo() {
    const lt = mochiTable();
    if (!lt || !mochiForm || !mochiCan(lt)) return;
    if (mochiForm.tid !== lt.table_id) { mochiReinit(lt); render(); return; } // LOSTUPD §3a：卓が替わった（黙って return しない）
    if (mochiStale(lt)) { mochiForm = null; mochiMsg = MOCHI_CONFLICT; render(); return; } // LOSTUPD §3a：混ぜない＝1つでも違えば送らない
    // §7-3：押した時の欄の値を握る（途中の読み直しで欄が変わっても使わない）
    const vals = { ...mochiForm.vals }, chips = { ...mochiForm.chips }, cvT = mochiForm.cv, rateT = mochiForm.rate;
    const rate = mochiRateIn(rateT);
    if (Number.isNaN(rate)) { mochiMsg = 'レートは10以上の10の倍数です（空＝レートなし）。'; render(); return; }
    const ops = [];
    for (const p of mochiPeople(lt)) {
      if (!Object.prototype.hasOwnProperty.call(vals, p.member_id)) continue;
      const x = mochiPt10In(vals[p.member_id]);
      if (Number.isNaN(x)) { mochiMsg = p.name + 'の得点が読めません（小数1桁まで・±2億pt まで）。'; render(); return; }
      if (x !== p.value) ops.push({ op: 'extra_set', table_id: lt.table_id, member_id: p.member_id, kind: 'mochi', value: x, base_version: p.row ? p.row.version : 0 });
    }
    if (chipKeys(lt)) { // 4k §1-6：チップ・祝儀の枚（変わった人だけ）＋1枚の pt（持っている値と違う時だけ）
      const cv = chipValIn(cvT);
      if (Number.isNaN(cv)) { mochiMsg = Number.isNaN(mochiPt10In(cvT)) ? 'チップ1枚の pt が読めません（小数1桁まで）。' : 'チップ1枚の pt は 0.1〜999.9 です。'; render(); return; } // MOCHIDASH §2-5：読めない字と範囲の外で字を分ける
      let cAny = false;
      for (const p of mochiPeople(lt)) {
        if (!Object.prototype.hasOwnProperty.call(chips, p.member_id)) continue;
        const x = chipIn(chips[p.member_id]);
        if (Number.isNaN(x)) { mochiMsg = p.name + 'のチップが読めません（整数だけ・±20億枚まで）。'; render(); return; }
        if (x !== 0) cAny = true;
        if (x !== p.chip) ops.push({ op: 'extra_set', table_id: lt.table_id, member_id: p.member_id, kind: 'mochi_chip', value: x, base_version: p.cRow ? p.cRow.version : 0 });
      }
      if (cAny && cv === null) { mochiMsg = 'チップ1枚の pt を入れてください。'; render(); return; } // §2(C)：何も送らない
      if (cv !== lt.mochi_chip_pt10 && (cAny || lt.mochi_chip_pt10 !== null)) ops.push({ op: 'mochi_chip', table_id: lt.table_id, pt10: cv, base_version: lt.mochi_chip_version });
    }
    if (rate !== lt.mochi_rate) ops.push({ op: 'mochi_rate', table_id: lt.table_id, rate, base_version: lt.mochi_version }); // §6-3：持っている値と違う時だけ
    if (!ops.length) { mochiOpen = false; mochiForm = null; mochiMsg = null; render(); return; }
    const r = commit(ops);
    if (!r.ok) {
      // §4：開いたまま値を残す。人の門（名簿にいない・消した人を 0 から遠ざける）は字を分ける（§6-6）。conflict は欄を今の値に読み直す
      if (r.err === 'conflict') { mochiForm = null; mochiMsg = MOCHI_CONFLICT; }
      else mochiMsg = r.at === 'member_id' ? '名簿にいないので、入れられませんでした' : r.msg || '入れられませんでした。' + errText(r);
      render(); return;
    }
    mochiOpen = false; mochiForm = null; mochiMsg = null; render();
  }
  function mochiWire() {
    const q = (x) => el.querySelector(x);
    if (q('#rMochiTg')) q('#rMochiTg').onclick = () => { mochiOpen = !mochiOpen; mochiMsg = null; if (!mochiOpen) mochiForm = null; render(); };
    if (!q('#rMochi')) return;
    const store = (inp) => { if (!mochiForm) return; if (inp.id === 'mRate') mochiForm.rate = inp.value; else if (inp.id === 'mChipV') mochiForm.cv = inp.value; else if (inp.dataset.mc) mochiForm.chips[inp.dataset.mc] = inp.value; else if (inp.dataset.mo) mochiForm.vals[inp.dataset.mo] = inp.value; const s0 = q('#mSum'); if (s0) s0.outerHTML = mochiSumText(); };
    const boxes = () => [...el.querySelectorAll('#rMochi [data-mo]:not([disabled]), #rMochi [data-mc]:not([disabled])'), ...(q('#mChipV') && !q('#mChipV').disabled ? [q('#mChipV')] : []), ...(q('#mRate') && !q('#mRate').disabled ? [q('#mRate')] : [])];
    if (boxes().length) {
      if (!q('#rMochiSp')) el.insertAdjacentHTML('beforeend', '<div class="kp-sp" id="rMochiSp" hidden></div>'); // KPSP：下の空きは頁の一番下
      wireKeypad(q('#rMochi'), { boxes, spec: (inp) => (inp.id === 'mRate' ? { neg: false, dec: false, max: 10 } : inp.id === 'mChipV' ? { neg: false, dec: true, max: 4 } : inp.dataset.mc ? { neg: true, dec: false, max: 10 } : { neg: true, dec: true, max: 9 }), onChange: store, sp: q('#rMochiSp') });
    }
    if (q('#rMochiAdd')) q('#rMochiAdd').onclick = () => { if (!mochiForm) return; mochiForm.adding = ''; render(); const i = q('#rMochiNm'); if (i) i.focus(); };
    if (q('#rMochiNm')) q('#rMochiNm').oninput = (ev) => { if (mochiForm) { mochiForm.adding = ev.target.value; if (mochiForm.back) { mochiForm.back = null; mochiBackH.msg = null; const b = q('#rMochiBack'); if (b) b.outerHTML = ''; for (const x of ['#mBack', '#mOther', '#mBackErr']) { const y = q(x); if (y) y.remove(); } } } };
    if (q('#mOther')) q('#mOther').onclick = () => { const g = st.members.find((m) => m.member_id === mochiForm.back); mochiForm.back = null; mochiBackH.msg = null; if (g) mochiForm.adding = g.name + '2'; render(); const i = q('#rMochiNm'); if (i) i.focus(); };
    if (q('#mBack')) q('#mBack').onclick = async () => { // 3x R3(b)：直に戻す・ok の後だけ名簿に出す
      const f0 = mochiForm; if (!f0 || !f0.back) return;
      const ok = await sendDirect(mochiBackH, restoreOps(f0.back), () => { if (mochiForm === f0) render(); });
      if (ok && mochiForm === f0) { f0.back = null; f0.adding = null; mochiMsg = null; }
      if (mochiForm === f0) render();
    };
    if (q('#rMochiNmGo')) q('#rMochiNmGo').onclick = () => {
      if (!mochiForm || writeBlocked()) return;
      const c = nameCheck(q('#rMochiNm').value);
      if (!c.ok) { mochiMsg = c.msg; render(); return; }
      const gone = st.members.some((m) => m.active && m.name_key === nameKey(c.name)) ? null : sameKey(st, nameKey(c.name), null);
      if (gone) { mochiForm.back = gone.member_id; mochiBackH.msg = null; mochiMsg = null; render(); return; } // 3x R2b：消した人と同じ名前＝同じ人か訊く
      const r = addMember(c.name); // 今の member_add（打った得点の欄は mochiForm に残る）
      if (r.dup) { mochiMsg = '同じ名前の人が名簿にいます。'; render(); return; }
      if (r.err) { mochiMsg = r.err; render(); return; }
      mochiForm.adding = null; mochiMsg = null; render();
    };
    if (q('#rMochiGo')) q('#rMochiGo').onclick = mochiGo;
  }
  // 4c（sweep2）：半荘が0（取り消しだけ）の卓は v.people が対局前の得点などの行の順になる＝表の列を窓（seatWin）と同じ卓の席の順に（席に居ない人は今の順で後ろ）。画面だけ・お金の数は v のまま
  function tablePpl(v) {
    // TBLPPL（12-07 司さん）：3人→4人3打ち等で続きの卓に足した人（席に居て半荘がまだ）も列に出す＝窓・点の画面と同じ人数。足した列は「—」。画面だけ・お金の数は v のまま
    // COLORDER（colorder_sadame v1）：並びは colOrder＝最後の半荘の人が左（今の順・入った人は後ろ）→席の人→抜けた人は右端。半荘0 の時は席の順→残り（4c と同じ）
    if (v.rows.some((r) => !r.voided)) { const inP = new Set(v.people.map((p) => p.member_id)); return colOrder(v, v.people.concat(v.seatPeople.filter((p) => !inP.has(p.member_id)))); }
    return colOrder(v, v.people.slice());
  }
  function renderTable(v) {
    const mo = !v.noMochi && (mochiAny(v) || chipAny(v)) ? mochiBy(v) : null; // RIREKI：対局履歴の表は対局前の行を出さない（卓の頁の表に1回だけ） // mochi §4①：0 でない対局前の得点が在る時だけ一番上の行（4k：チップだけでも）
    const tt = v.tid || table.table_id; // RIREKI：対局履歴の頁は卓ごとに v.tid（今の卓でない卓の表も出す）
    const liveN = v.rows.filter((r) => !r.voided).length; // DUPVOID §2：取り消した回だけの卓は「半荘なし」
    if (!liveN && !mo) return '';
    const moP = mo ? Object.fromEntries((v.windows || []).map((w) => [w.member_id, (mo[w.member_id] || 0) - chipIn10(v, w)])) : null; // 紙の pt だけ
    const moC = chipAny(v) ? Object.fromEntries((v.windows || []).map((w) => [w.member_id, w.mochiChip || 0])) : null;
    const ppl = tablePpl(v);
    let h = '<div class="r-hyou-wrap"><table class="r-hyou"><thead><tr><th></th>' + ppl.map((p) => '<th title="' + esc(p.name) + '"><span class="nm">' + esc(p.name) + '</span></th>').join('') + '</tr></thead><tbody>';
    if (mo && Object.values(moP).some((x) => x !== 0)) h += '<tr class="r-mochi" id="rMochiRow"><th><small>対局前の得点</small></th>' + ppl.map((p) => { const x = moP[p.member_id] || 0; return '<td data-nm="' + esc(p.name) + '"><b class="' + sign(x) + '">' + fmtPt(x) + '</b><small>それまで</small></td>'; }).join('') + '</tr>';
    if (moC) h += '<tr class="r-mochi" id="rMochiChipRow"><th><small>対局前のチップ</small></th>' + ppl.map((p) => { const x = moC[p.member_id] || 0; return '<td data-nm="' + esc(p.name) + '"><b class="' + sign(x) + '">' + fmtCnt(x) + '</b><small>枚</small></td>'; }).join('') + '</tr>'; // 4k §1-7
    for (const r of v.rows) {
      if (r.voided) continue; // DUPVOID §2：取り消した回は表に出さない（戻すのは変更履歴の［取り消す］）
      h += '<tr class="' + (r.voided ? 'r-void' : '') + '"><th><button class="r-no" data-h="' + esc(r.hanchan_id) + '" data-t="' + esc(tt) + '"' + (shut() ? ' disabled aria-label="' + esc(hanText(tt, r.hanchan_id, r.no)) + '"' : ' aria-label="' + esc(hanText(tt, r.hanchan_id, r.no)) + 'を直す"') + '>' + rowText(tt, r.hanchan_id, r.no) + '</button></th>'; // 終えた部屋は直す頁へ入らない
      for (const p of ppl) {
        const c = r.by[p.member_id];
        if (!c) { h += '<td class="r-na" data-nm="' + esc(p.name) + '">—</td>'; continue; }
        const big = r.ok && c.pt10 !== null ? '<b class="' + sign(c.pt10) + '">' + fmtPt(c.pt10) + '</b>' : '<b class="zero">—</b>';
        const small = c.cell === null ? 'まだ' : (c.rank !== null ? (c.rank + 1) + '位 ' : '') + boxNum(c.cell);
        h += '<td data-nm="' + esc(p.name) + '">' + big + '<small>' + small + '</small></td>';
      }
      h += '</tr>';
      if (r.late) h += '<tr class="r-late"><td colspan="' + (ppl.length + 1) + '">ルールを変える前に保存した回</td></tr>'; // A20 §1-1
      if (!r.ok && !r.voided) h += '<tr class="r-why"><td colspan="' + (ppl.length + 1) + '">' + esc(whyText(r)) + '</td></tr>';
    }
    // mochi §6-2 ②：計＝半荘の計＋対局前の得点（どちらも pt・画面だけで足す・lib の total10 には足さない）
    // TBLPPL：total10 に居ない人（半荘がまだ）＝対局前の得点が在ればそれだけ・無ければ「—」（NaN を出さない）
    const kei = (m) => { const t = v.total10[m] === undefined && mo && mo[m] ? 0 : v.total10[m]; return mo && Number.isSafeInteger(t) ? t + (mo[m] || 0) : t; };
    h += '</tbody><tfoot><tr><th>計</th>' + ppl.map((p) => { const k = kei(p.member_id); return '<td data-nm="' + esc(p.name) + '">' + (k === undefined ? '<b class="zero">—</b>' : '<b class="' + sign(k) + '">' + fmtPt(k) + '</b>') + '</td>'; }).join('') + '</tr></tfoot></table></div>';
    if (liveN > 10) h += '<p class="r-hint">↑ 上へなぞると 1回・2回 が出る（計は動かない）</p>';
    return h;
  }
  // E2 §2：点がまだの席の名前（seats＝席の番号）
  const cellsWho = (hid, seats) => { const h = st.hanchans.find((x) => x.hanchan_id === hid); const nm = h && Array.isArray(seats) ? seats.map((i) => nameOf(h.seats[i])).filter(Boolean) : []; return nm.length ? '（' + nm.join('・') + '）' : ''; };
  function whyText(r) {
    const T = hanText(table.table_id, r.hanchan_id, r.no); // 5w §5
    if (r.why === 'sum') return T + '：素点の合計が ' + diffText(r.diff) + '（計に入れていません）';
    if (r.why === 'cells') return T + '＝点がまだ' + cellsWho(r.hanchan_id, r.seats);
    if (r.why === 'order') return T + '：同じ点の人の［上家］を押してください（「' + rowText(table.table_id, r.hanchan_id, r.no) + '」を押す）';
    if (r.why === 'tobi_to') return T + '：飛び賞の印が合いません。行を押して入れ直してください'; // 4o
    if (r.why === 'yaki_r') return T + '：やきとりの印が合いません。行を押して入れ直してください';
    return T + '：入れ直してください（行を押す）';
  }

  // 窓の種＝人ごとに ±・合計0（司さん 11-21「チップと同じやろが」＝飛び賞も同じ形）。lib の tableView が used[kind]・w[kind]・w[kind+'Big'|'Pt10']・v[kind+'Sum'] を返す種だけ出る
  //   ＝飛び賞（'tobi'・B2 tobi_chip_v3.md）は tobi が true かつ tobi_pt≥1 の卓だけ used.tobi が立つ。受け取る人を選ぶ窓は無くした
  /* CUSTOM-A1：c:<id> の名＝その卓のルールから（写しに卓か項目が無ければ「自由な項目」＝英字の id を出さない） */
  function custName(tid, kind) {
    const t = (st.tables || []).find((y) => y.table_id === tid), x = ((t && t.rules && t.rules.tane_custom) || []).find((y) => 'c:' + y.id === kind);
    return x ? x.name : '自由な項目';
  }
  const KINDS = [{ kind: 'chip', label: 'チップ' }, { kind: 'shugi', label: '祝儀' }]; // A29：やきとりも窓の行でなく点の行の［焼鳥］釦（hanchanView の yakiPt） // E1（A19）：飛び賞は窓の行でなく点の行の［飛び賞］釦（hanchanView の tobiPt）
  const perOf = (v, kind) => (kind === 'chip' ? R.chip_pt10 : kind === 'shugi' ? R.shugi_pt10 : (v.tableForSeisan || {})[kind + '_pt10']);
  /* CHIPPART：途中でルールを変えた対局の札＝枚数も額（big）と同じ部を足す（1枚の額が変わると前の部の枚は前の卓に残る＝最後の部だけ出すと「祝儀など」と合わない）。
   *   足す部は lib の chainView の big と同じ＝最後の部にレートが在る時はレートの無い部を入れない。1枚の額が違う部の枚が混ざる種は「1枚＝」を出さない（perMix）・
   *   最後の部で使わない種は枚数だけ出して［−］［＋］を出さない（pmNo）。対局履歴の札は mineWinV が自分で足す */
  function partKinds(v) {
    const parts = (v.parts || []).filter((p) => v.rate === null || p.rate !== null);
    if ((v.parts || []).length < 2) return v;
    const last = v.parts[v.parts.length - 1], per = (p, kind) => p.rules[kind + '_pt10'], used = { ...v.used }, perMix = {}, pmNo = {}, add = [];
    for (const { kind } of KINDS) {
      const old = parts.filter((p) => p !== last && p.used[kind] && p.windows.some((x) => x[kind] !== 0));
      if (!old.length) continue;
      add.push([kind, old]); pmNo[kind] = !last.used[kind]; used[kind] = true;
      perMix[kind] = !last.used[kind] || old.some((p) => per(p, kind) !== per(last, kind) || p.rate !== last.rate);
    }
    if (!add.length) return v;
    const windows = v.windows.map((w) => { const o = { ...w }; for (const [kind, old] of add) for (const p of old) { const x = p.windows.find((y) => y.member_id === w.member_id); if (x) o[kind] = addS(o[kind] || 0, x[kind]); } return o; });
    return { ...v, windows, used, perMix, pmNo };
  }
  function renderWindows(v) {
    // LGMOVEPT（lgmovept_sadame v1.4 §1・§4）：リーグの頁の卓＝窓の額はその日の全卓の和・家の卓でない人も同じ形で額を出す（12-13 司さん「リーグのここの表示も全部見せろ」LGCHIPALL・lib の away は画面で使わない）。renderCheck・精算の釦は元の v のまま
    if (!MINE && table && lgDay(table)) { const d = leagueDayWindows(st, table.table_id); if (d) v = { ...v, ...d }; }
    if (!MINE) v = partKinds(v);
    // 足し①（終えた部屋に送れていない点が在る）＝この端末の額は部屋の額と違う＝窓は名前だけと赤い1行（v4 止め4）
    if (closedHold()) return '<div class="r-mado" data-nmg>' + seatWin(v).map((w) => '<div class="r-w"><div class="r-w-name">' + N5(w.name) + '</div></div>').join('') + '</div><p class="r-check bad" id="rMadoNo">この端末の点の一部が部屋に入っていないので、額は出しません。</p>';
    // A18 §2：窓の数のどれか1つでも safe の外（lib の bigNg）＝窓全体を名前だけと帯にして額を出さない（fmt・sign・unit に null を渡さない）
    if (v.bigNg) return '<div class="r-mado" data-nmg>' + seatWin(v).map((w) => '<div class="r-w"><div class="r-w-name">' + N5(w.name) + '</div></div>').join('') + '</div><p class="r-check bad" id="rMadoBig">' + BIG_TEXT + '</p>';
    const pmOff = closingOn() ? ' disabled' : ''; // 終える送りの最中は ± を押せない形
    const ten = v.rate !== null;
    const unit = (pt10) => (ten ? mulS(pt10, v.rate / 10).toLocaleString('ja-JP') : (pt10 < 0 ? '-' : '') + ptAbs(pt10) + 'pt'); // A18：1枚の額は lib の mulS（bigNg が false の間は null にならない）
    // CUSTOM-A1：自由に作れる項目の行＝祝儀の下に1項目1行。足す部はチップと同じ（対局の札＝最後の部にレートが在ればレートなしの部を入れない・対局履歴の札＝全部の部）
    const kParts = (v.parts || [v]).filter((p) => MINE || v.rate === null || p.rate !== null);
    const items = custList(kParts), outs = outList(kParts); // CUSTOM-B1b：外へ払う項目（場代など）＝自由な項目の下・数は符号なし・大きい数と「合計 0」には入れない
    const lastN = (key, mid) => { const c = (v.cust || []).find((x) => x.kind === key); return (c && c.by[mid]) || 0; }; // 最後の部の枚（送っていない押しも写しに入っている）＝前の部の枚は引けない
    let h = '<div class="r-mado" data-nmg>';
    const kindRow = (w, kind, label, per, pmNo, mix, n, out, minusNo) => { // label は HTML に入れられる字（自由な項目の名は esc 済み）
        const noPm = shut() || pmNo;
        h += '<div class="r-w-k">' + label + (v.perHide || mix ? '' : '<span>1枚＝' + unit(per) + '</span>') + '</div><div class="r-w-row"><span class="r-w-pmg">' + // LGCHIPALL：［−］数［＋］は1つの塊（280 で［＋］だけ次の行へ落ちない）・入らない時は数の字を縮める（fitNums '.r-cnt'）
          (noPm ? '' : '<button class="r-pm" data-m="' + esc(w.member_id) + '" data-k="' + kind + '" data-a="-1"' + (pmOff || (minusNo ? ' disabled' : '')) + ' aria-label="' + esc(w.name) + 'の' + label + 'を減らす">−</button>') + // 終えた部屋は［−］［＋］を出さない
          '<span class="r-cnt">' + (out ? String(n) : fmtCnt(n)) + '</span>' +
          (noPm ? '' : '<button class="r-pm" data-m="' + esc(w.member_id) + '" data-k="' + kind + '" data-a="1"' + pmOff + ' aria-label="' + esc(w.name) + 'の' + label + 'を増やす">＋</button>') + '</span></div>'; // CHIPUCHIWAKE 直し2（12-14 司さん「赤丸のところいらんやろ」）：［−］［＋］の横の額は出さない（祝儀などの行が持つ）
    };
    for (const w of seatWin(v)) {
      const big = ten ? fmt(w.big) : fmtPt(w.big) + '<small>pt</small>';
      h += '<div class="r-w' + (w.other ? ' r-w-other' : '') + '"><div class="r-w-name">' + N5(w.name) + '</div>' + (
        '<div class="r-w-big ' + sign(w.big) + (w.dim ? ' dim' : '') + '">' + big + (w.dim ? '<span class="r-bang" aria-label="' + ((v.cust || []).some((c) => c.ng) ? 'チップ・祝儀・やきとり・飛び賞・自由な項目のどれかの合計が合いません' : 'チップ・祝儀・やきとり・飛び賞のどれかの合計が合いません') + '">!</span>' : '') + '</div>');
      // CHIPUCHIWAKE（uchiwake_sadame v1.1・12-14 司さん）：合計の下に「ポイント」（半荘の点だけ）と「祝儀など」（合計−ポイント）の2行。! が在っても同じ（big に今数えている物の内訳）・他の卓の人の札にも出す
      const exBig = addS(w.big, -w.hanBig), sub = (cls, label, x) => '<div class="r-w-sub ' + cls + '"><span class="r-w-sl">' + label + '</span><span class="r-w-sv ' + (x === 0 ? 'zero' : sign(x)) + '">' + (ten ? fmt(x) : fmtPt(x) + '<small>pt</small>') + '</span></div>';
      h += sub('r-w-han', 'ポイント', w.hanBig) + sub('r-w-ex', '祝儀など', exBig);
      if (w.split) h += '<div class="r-w-split">レートありの回 ' + fmt(w.split.ten) + '・レートなしの回 ' + fmtPt(w.split.pt10) + 'pt' + (w.split.mo ? '・対局前の得点 ' + fmt(w.split.mo) : '') + '</div>'; // HOMEHIST-A：レートの在る回と無い回が混ざる対局
      // LGZENIN（lgzenin_sadame v1.1）：この卓に居ない日の人（lib の other）＝名と日の額と家の卓の名だけ。± の行・［−］［＋］は出さない（祝儀はその人の卓で入れる＝違う卓に枚を書かない）
      if (w.other) { h += (w.other.label ? '<div class="r-w-home">' + esc(w.other.label) + '</div>' : '') + '</div>'; continue; }
      // ③-2：やきとりはチップと同じ行（chip → shugi → yaki）。1枚の pt10 は lib の tableForSeisan.yaki_pt10（lib と同じ数）
      for (const { kind, label } of KINDS) {
        if (!v.used[kind]) continue;
        kindRow(w, kind, label, perOf(v, kind), !!(v.pmNo && v.pmNo[kind]), !!(v.perMix && v.perMix[kind]), w[kind]);
      }
      for (const c of items) kindRow(w, c.key, esc(c.name), c.pt10, !c.now, c.mix, (c.by[w.member_id] || { n: 0 }).n);
      for (const c of outs) kindRow(w, c.key, esc(c.name), c.pt10, !c.now, c.mix, (c.by[w.member_id] || { n: 0 }).n, true, lastN(c.key, w.member_id) <= 0);
      // mochi §1-9【4.2 単位】：卓のレートか紙のレートが無い時は大きい数に足さず別の行（pt と点を1つの数にしない）
      if (w.mochiSep) h += '<div class="r-w-k r-w-mochi">対局前の得点<span class="' + sign(w.mochiRate === null ? w.mochiPt10 : w.mochiYen) + '">' + (w.mochiRate === null ? fmtPt(w.mochiPt10) + 'pt' : fmt(w.mochiYen) + '点') + '</span></div>';
      h += '</div>';
    }
    return h + '</div>';
  }
  function renderCheck(v) {
    const bad = [];
    for (const { kind, label } of KINDS) if (v.used[kind] && v[kind + 'Sum'] !== 0) bad.push(label + 'の合計が ' + fmtCnt(v[kind + 'Sum']) + ' 合いません');
    // 自由な項目（2c-3b）：合わない物が在る間は緑の ✓ を出さない
    for (const c of v.cust || []) {
      if (c.ng) bad.push(c.name + 'の合計が ' + fmtCnt(c.sum) + ' 合いません');
    }
    // A29：前の形のやきとりの枚（0 でない行）が残る卓＝精算は止まる（yaki_old）＝緑の ✓ を出さない
    if ((v.parts || [v]).some((p) => (p.missing || []).some((m) => m.what === 'yaki_old'))) bad.push('前の形のやきとりの枚数が残っているので、やきとりを数えられません');
    // C4 §3b：鎖の前の卓（鍵が違う区切りで残した枚）の合計が合わない＝精算は今の extrasOk の止め（ここは字だけ）
    for (const [i, p] of (v.parts || []).slice(0, -1).entries()) {
      const ur = v.rows.find((y) => y.no === v.splits[i].upto), pf = (partName(i, i === 0 ? 1 : v.splits[i - 1].upto + 1, v.splits[i].upto) || hanText(table.table_id, ur ? ur.hanchan_id : null, v.splits[i].upto) + 'まで') + 'の'; // 5w §5 // 3n：半荘0の部分は「0回目までの」にしない
      for (const { kind, label } of KINDS) if (p.used[kind] && p[kind + 'Sum'] !== 0) bad.push(pf + label + 'の合計が ' + fmtCnt(p[kind + 'Sum']) + ' 合いません');
      for (const c of p.cust || []) if (c.ng) bad.push(pf + c.name + 'の合計が ' + fmtCnt(c.sum) + ' 合いません');
    }
    if (Number.isSafeInteger(v.mochiSum) && v.mochiSum !== 0) bad.push('対局前の得点の合計が ' + fmtPt(v.mochiSum) + ' pt 合いません'); // mochi §1-8
    if (Number.isSafeInteger(v.mochiChipSum) && v.mochiChipSum !== 0) bad.push('対局前のチップ・祝儀の合計が ' + fmtCnt(v.mochiChipSum) + ' 枚 合いません'); // 4k §1-5
    else if (chipAny(v) && v.mochiChipPt10 === null) bad.push('対局前のチップ・祝儀の1枚の pt が入っていません');
    if (bad.length) return '<p class="r-check bad">' + esc(bad.join('・')) + '</p>';
    const okParts = [];
    if (mochiAny(v)) okParts.push('対局前の得点の合計 0');
    if (chipAny(v)) okParts.push('対局前のチップの合計 0');
    for (const { kind, label } of KINDS) if (v.used[kind]) okParts.push(label + 'の合計 0');
    for (const c of custList(v.parts || [v])) okParts.push(esc(c.name) + 'の合計 0');
    okParts.push('合計 0');
    return '<p class="r-check ok">✓ ' + okParts.join('・') + '</p>';
  }

  // C4 §2・A20：ルールを変えられる時（変えた時点から＝A20 §1-1）＝部屋を作れる立場（WHO table_rules＝kan）・終えていない部屋・卓が在り取り消していない・リーグの日でない
  function canRule() {
    if (shut() || !table || table.voided || stopped) return false;
    const s = st.sessions.find((x) => x.session_id === table.session_id);
    if (!s || s.voided) return false;
    if (lgSess(s)) return !!LG && isL() && !st.settles.some((x) => x.session_id === s.session_id); // A35 §3-1（3p）：リーグの日＝リーグの対局の頁で L だけ・締めていない日だけ（部屋の頁からは出さない）
    return needOf(WHO.table_rules, room.role) === null;
  }
  // A35 §3-2（3p）：リーグの日の卓は人の覚え（A14）を使わない＝人数を替えた時の始まりはその日のルール（rules／rules_alt）・無い人数は既定
  const lgRuleDay = () => { const s = table && st.sessions.find((x) => x.session_id === table.session_id); return !!s && lgSess(s); };
  const lgDayMem = () => {
    const d = table ? dayOf(table.session_id) : null;
    const lg = lgInfo && lgInfo.league;
    // yon3 v1.1 §4 止め2：組（players・yon3）で引く
    const pick = (k) => [d && d.rules, d && d.rules_alt, d && d.rules_alt2, lg && lg.rules, lg && lg.rules_alt, lg && lg.rules_alt2].find((r) => comboOf(r) === k) || null;
    return { 3: pick('3'), 4: pick('4'), '4y': pick('4y') };
  };
  function renderRules() {
    bar({ back: '対局', onBack: toRoom, title: 'ルール' });
    const close = closeHtml(); // ★数える前に flushMerge(true)（1回目＝頁を出す時）★＝札の数も流した後の数
    const qOpen = (closeUi.open && canClose()) || (leaveUi.open && canLeave()); // SETSUMEI v3 N2 ／ RULEKESU §1：出るの窓は印 PLEAVE が在る時（か押し直しの字）だけ
    shownTag = tagKey();
    const edit = canRule();
    const cur = { ...R, rate: table ? tableView(st, table.table_id).rate : room.rules.rate ?? null };
    const lgR = edit && lgRuleDay(); // A35 §3-2：リーグの日は覚えを読まない（その日のルールから）
    if (edit && !lgR && ruleMem === null) loadRuleMem(); // A20 §1-7：人数を押す前に覚えを読む（読み中は人数を押せない）
    const memOk = edit && (lgR || (ruleMem && ruleMem !== 'loading'));
    const draft = edit && ruleCtl ? ruleCtl.full() : cur; // 読み直しで描き直しても打ちかけを残す（full＝人数で替えた aka・kita も）／12-02 本番の不具合：cur を下に敷くと釦が消した鍵（yon3）が戻る＝full だけ（full は cur の写しから始まる）
    el.innerHTML = (ruleMsg ? '<div class="r-red" id="rRuleMsg"><b>' + esc(ruleMsg) + '</b></div>' : '') +
      (edit ? '<div class="obi obi-warn" id="rMemo"' + (ruleMemo ? '' : ' hidden') + '>前のルールが読めないので、いつものルールで出しています。</div>' : '') + '<div id="rRules"></div>' +
      (edit ? '<p class="err" id="rRuleErr"></p><button class="btn btn-main" id="rRuleGo"' + (ruleBusy || closingOn() ? ' disabled' : '') + ' aria-busy="' + (ruleBusy ? 'true' : 'false') + '">このルールにする</button>' : '') +
      (qOpen ? (closeUi.open && canClose() ? close : leaveHtml()) : // SETSUMEI v3 N2（v3.1 止め1）：描かれた窓が在る間は、その窓1つだけ（旗でなく canX と組で）
      (showShare && !VIEW ? '<button class="btn btn-line" id="rShare">部屋名と URL</button>' : '') + (canHist() ? '<button class="btn btn-s btn-sub" id="rHistGo">変更履歴</button>' : '') + close); // RULEKESU（12-06 司さん「ルールにいちいち消すも出るもいらんやろが」）：［部屋を消す］［この部屋を出る］はルールの頁に出さない＝消すはホームのカード・出るはホームのカード（持ち主でない人）
    el.insertAdjacentHTML('beforeend', '<div class="kp-sp" id="rKpSp" hidden></div>'); // KPSP：鍵盤の下の空きは釦（［部屋を消す］まで）より下
    const onBad = () => { ruleMemo = true; const b = el.querySelector('#rMemo'); if (b) b.hidden = false; }; // A14g と同じ帯（黙らない）
    ruleCtl = mountRules(el.querySelector('#rRules'), { rules: draft, readOnly: !edit, lockPlayers: !memOk, midGame: true, memory: lgR ? lgDayMem() : memOk ? ruleMem.memory : undefined, onBad, sp: el.querySelector('#rKpSp') });
    if (!edit) ruleCtl = null;
    if (showShare && el.querySelector('#rShare')) el.querySelector('#rShare').onclick = showShare; // SETSUMEI v3 N2 の落とし：窓が開いている間は［部屋名と URL］を描かない＝無い釦に付けて落ちると下の［終える］［やめる］が動かない
    if (edit) el.querySelector('#rRuleGo').onclick = () => {
      if (tabStop()) return;
      const rr = { ...ruleCtl.full(), ...ruleCtl.read() }; // A20 §1-7：人数も送る（full＝画面に出ない鍵も人数で替えた値）／12-02 本番の不具合（4人3打ち→3人で「3人打ちでは4人3打ちを選べません」・→4人は黙って4人3打ちのまま）：R を下に敷くと［3人］［4人］が消した yon3 が R から戻る＝敷かない（full は R の写しから始まる）
      const err = (t) => { el.querySelector('#rRuleErr').textContent = t; };
      if (rr.yakitori === true && !(Number.isInteger(rr.yakitori_pt) && rr.yakitori_pt >= 1 && rr.yakitori_pt <= 999)) return err('やきとり1枚の pt は 1〜999 です（整数）。');
      const chk = rulesOk(rr);
      if (!chk.ok) return err(ruleKeyErr(chk.err));
      ruleMsg = null;
      sendRules(chk.rules);
    };
    if (el.querySelector('#rHistGo')) el.querySelector('#rHistGo').onclick = () => { ruleCtl = null; hist = { groups: [], more: false, next: null, loading: false, err: null }; histMsg = null; histWait = null; page = 'hist'; render(); histLoad(false); };
    wireClose(); wireLeave();
  }
  // A20 §1-7：覚え（mj_my_rules）を読む＝gamen-taikyoku と同じ（5秒で切る・読めない／崩れは 'bad'＝押した時に既定＋帯）
  async function loadRuleMem() {
    ruleMem = 'loading';
    const seq = ++ruleMemSeq;
    let timer, res;
    try { res = await Promise.race([rpc('mj_my_rules', {}, uid), new Promise((ok) => { timer = setTimeout(() => ok({ ok: false, err: 'timeout' }), 5000); })]); }
    catch (e) { res = { ok: false, err: 'net' }; }
    clearTimeout(timer);
    if (dead || seq !== ruleMemSeq) return; // 頁を離れた後の古い返し
    const s = pickStart(res);
    ruleMem = { memory: s.unread ? { 3: 'bad', 4: 'bad', '4y': 'bad' } : { 3: s.bad.includes(3) ? 'bad' : s.memory[3], 4: s.bad.includes(4) ? 'bad' : s.memory[4], '4y': s.bad.includes('4y') ? 'bad' : s.memory['4y'] } };
    if (page === 'rules') render();
  }
  /* C4 §2 table_rules＝並びに積まず直に送る（direct）。送る前に ± のまとめと並びを空にする（startShared と同じ・送り切ってから続き）。
   * ok＝写しに当てて鎖の最後へ移り帯／同じ rules＝何も変わらない／bad at extras＝帯だけ（変えない）／conflict at next＝読み直して鎖の最後で開き直す */
  async function sendRules(rules) {
    if (tabStop()) return;
    if (ruleBusy || dead || stopped || writeBlocked() || !canRule()) return;
    flushMerge(true, true);
    const op0 = { op: 'table_rules', table_id: table.table_id, rules };
    const opts = () => aopts({ direct: true, role: room.role }); // A35 §3-2：リーグの日は scope を付ける（lib の役と締めの門）・roomRules と now は aopts が入れる
    if (st.needs_upload) { // 端末だけの写し（2e まで送らない）＝写しにだけ当てる（lib は倉庫と同じ答え）
      const a = applyOps(st, [{ ...op0, new_table_id: uuid() }], opts());
      if (!a.ok) { ruleMsg = ruleErrText(a.res); render(); return; }
      ruleDone(a.state); return;
    }
    if (heldInfo(outbox)) { ruleMsg = '止まっている書き込みがあります。先にそちらを片付けてください。'; render(); return; }
    if (outbox.length) { pendingRule = rules; ruleMsg = '前に入れた点を送っています。送れたら変えます。'; render(); kick(); return; }
    if (offline()) { ruleMsg = '電波がつながってから変えられます。'; render(); return; }
    if (lane) { pendingRule = rules; return; }
    const ids = ruleOp && cn(ruleOp.rules) === cn(rules) && ruleOp.table_id === table.table_id ? ruleOp : (ruleOp = { op_id: uuid(), new_table_id: uuid(), rules, table_id: table.table_id });
    const op = { ...op0, new_table_id: ids.new_table_id };
    lane = true; ruleBusy = true; rerender();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: ids.op_id, p_ops: [op] }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false; ruleBusy = false;
    if (dead) return;
    const d = res && res.data;
    const s = outboxStep(res);
    if (s.kind !== 'retry') ruleOp = null; // retry は同じ op_id で送り直す
    if (s.kind === 'done') {
      aizuOut(d);
      const a = applyOps(st, [op], opts());
      if (a.ok) ruleDone(a.state); else { since = null; ruleMsg = null; page = 'room'; render(); }
      sync(); return;
    }
    if (s.kind === 'login') { loginStop(s.err); return; }
    if (s.kind === 'reload') { goneStop(); return; }
    if (s.kind === 'closed') { roomInfo({ closed: true }); rerender(); return; }
    if (s.kind === 'conflict') { since = null; ruleMsg = null; page = 'room'; render(); sync(); return; } // 他の端末が先に区切った＝読み直して鎖の最後へ（repick が帯）
    ruleMsg = s.err === 'busy' ? (s.kind === 'retry' ? '混んでいます。1分待ってもう一度押してください。' : errText({ err: 'busy', what: s.what }, 'write')) // P6g §5
      : s.kind === 'retry' ? 'つながりませんでした。電波を確かめてもう一度押してください。' : ruleErrText(d || { err: s.err });
    rerender(); kick();
  }
  const ruleErrText = (r) => (r && r.err === 'settled' ? 'この日は終わっています。ルールは変えられません' : 'ルールを変えられません：' + (HELD_WHY[r && r.err] || errText(r || {}))); // 4o：コードを出さない // A35 2-4：締めた日の字 // A35 §7-4：倉庫・lib はルール変えをチップ等で止めない（bad at extras の字は無い）
  function ruleDone(next) {
    const was = table.table_id;
    st = next; keep(KEYR, st);
    setTable(st.tables.find((t) => t.table_id === was));
    ruleCtl = null; ruleMsg = null; page = 'room'; ruleMem = null; ruleMemSeq++; ruleMemo = false; // 送った人数は倉庫が覚えた＝次に開く時に読み直す
    ruleNote = table.table_id !== was ? ruleChangedText(chainView(st, table.table_id)) : null; // 同じ rules＝区切らない＝何も変わらない
    if (table.table_id !== was && !lgDay(table) && needPick(table) && !chainOpen(table)) { kumiPick(table, { fromRule: true }); return; } // NINZUU-KAE §2：組を替えた端末は保存の直後に人を選ぶ（開いている回が在る時は部屋の頁＝止め2）
    render();
  }

  // ── ［部屋を終える］（B3b-1 §0〜§2）──
  // 出すのは shared で終えていない部屋の kan か owner（持ち主かは倉庫が決める）・mj_role を受けた端末（not_owner）には出さない
  const canClose = () => shared && !LG && !VIEW && !room.closed && !room.not_owner && (room.role === 'kan' || room.owner === true);
  /* 未送信0 の門＝★数える前に必ず flushMerge(true)★（1秒まとめは1秒後まで並びに入らない＝数えずに終えると黙って欠ける・止め2）。null＝送ってよい */
  function closeGate() {
    flushMerge(true);
    if (st.needs_upload) return 'この端末の点がまだ部屋に上がっていません。上がってから終えられます。';
    if (outbox.length) return (heldInfo(outbox) ? 'この端末で入れた点の保存が止まっています。' : 'この端末で入れた点が、まだ保存されていません。') + '保存されてから終えられます。'; // SETSUMEI v3 N3
    return null;
  }
  function closeHtml() {
    const msg = closeUi.msg ? '<p class="err" id="rCloseMsg">' + esc(closeUi.msg) + '</p>' + (closeUi.retry ? '<button class="btn btn-line" id="rCloseRetry"' + (closeBusy ? ' disabled' : '') + '>もう一度</button>' : '') : '';
    if (!canClose() || !closeUi.open) return msg ? '<div class="r-close" id="rCloseBox">' + msg + '</div>' : ''; // 12-06 司さん「ルールの頁で終わる釦いらん」＝［部屋を終える］は出さない。送り途中の印（closingOn＝窓が開いたまま）の端末だけ窓を残して送り切らせる
    const gate = closeGate();
    let h = '<div class="r-close" id="rCloseBox">';
    {
      h += '<p class="setsumei" id="rCloseQ"><b>部屋を終えますか？</b> 終えると誰も点を入れられません。入っていた人は見られます。</p>' +
        '<div class="r-q-b"><button class="btn btn-aka" id="rCloseGo"' + (gate || closeBusy ? ' disabled' : '') + ' aria-busy="' + (closeBusy ? 'true' : 'false') + '">終える</button>';
      if (!closingOn()) h += '<button class="btn btn-line" id="rCloseNo">やめる</button>';
      h += '</div>'; // SETSUMEI v3 N2：横並び（送った後＝印が在る間は［やめる］なし＝倉庫で通ったか分からない）
    }
    if (gate) h += '<p class="err" id="rCloseGate">' + esc(gate) + '</p>';
    return h + msg + '</div>';
  }
  function wireClose() {
    const q = (s) => el.querySelector(s);
    if (q('#rCloseRoom')) q('#rCloseRoom').onclick = () => { if (closeBusy) return; closeUi.msg = null; closeUi.retry = false; if (!closeGate()) closeUi.open = true; render(); }; // 2回目＝窓を開く時
    if (q('#rCloseGo')) q('#rCloseGo').onclick = () => sendClose();
    if (q('#rCloseRetry')) q('#rCloseRetry').onclick = () => sendClose();
    if (q('#rCloseNo')) q('#rCloseNo').onclick = () => { if (closingOn()) return; closeUi = { open: false, msg: null, retry: false }; render(); };
  }
  const dropClose = () => { try { localStorage.removeItem(PCLOSE); } catch { /* 消せなくても次の ok で消す */ } };
  /* 送る＝「flushMerge(true)→数える→0 なら closing（印）→送る」（どの送り直しも同じ道・3回目＝窓の［部屋を終える］）。送り直しは印の op_id */
  async function sendClose() {
    if (closeBusy || dead || !canClose()) return;
    if (closeGate()) { closeUi.msg = null; closeUi.retry = false; rerender(); return; } // 増えていたら送らない
    if (otherHere(uid)) { closeUi.open = true; closeUi.msg = errText({ err: 'net' }, 'close'); closeUi.retry = true; rerender(); return; } // UNSENT-OWNER-A：印を置く前に
    let op = null;
    try { op = localStorage.getItem(PCLOSE); } catch { op = null; }
    if (!op) { op = uuid(); localStorage.setItem(PCLOSE, op); } // ★印を置いた後は ± が merge に入らない（closing）★
    closeBusy = true; closeUi.open = true; closeUi.msg = null; closeUi.retry = false; rerender();
    const res = await rpc('mj_write', { p_room_id: rid, p_op_id: op, p_ops: [{ op: 'room_close' }] }, uid);
    closeBusy = false;
    if (dead) return;
    aizuOut(res); // 2c-2f：終えた事も合図（他の端末がすぐ読んで読み専になる）・rpc() の返しは data そのもの
    closeReply(res && typeof res === 'object' ? res : {});
  }
  function closeReply(res) {
    const e = res.err, at = res.at || res.what;
    if (res.ok === true || (e === 'bad' && at === 'closed')) {
      // ok／もう終わっている＝控えの行に closed（★rememberRoom を通さない＝ホームの並びと at を変えない★）→ 読み専で開き直す
      dropClose();
      closeUi = { open: false, msg: null, retry: false };
      room.closed = true; patchRoom(uid, rid, { closed: true }); leaveChan(); tgOff(); // 終えた部屋は合図から外す・帯も消す
      const nt = res.ok === true ? null : errText(res, 'close');
      if (reopen) { reopen(nt); return; }
      note = nt; page = 'room'; setTable(closedTable()); render(); return;
    }
    if (e === 'mj_reauth' || e === 'mj_session') {
      // 印は残す＝同じ人が入り直したら同じ op_id で送り直す（別の人なら gamen-taikyoku の relogin が start＝前の人の印は使わない）
      closeUi.msg = errText(res, 'close'); closeUi.retry = false; rerender();
      if (relogin) relogin(() => { if (!dead) sendClose(); });
      return;
    }
    if (e === 'mj_role') { dropClose(); room.not_owner = true; patchRoom(uid, rid, { not_owner: true }); closeUi = { open: false, msg: errText(res, 'close'), retry: false }; rerender(); return; }
    if (e === 'net' || e === 'offline' || e === 'busy' || e === 'server' || e === undefined || e === null) { closeUi.msg = errText(res, 'close'); closeUi.retry = true; rerender(); return; } // 印は残す
    if (e === 'internal') { closeUi.msg = errText(res, 'close'); closeUi.retry = false; rerender(); return; } // 印は残す
    // gone・mj_op_other_user・full（op_results の mj_caps 行の欠け）・bad kind・知らない err＝同じ op_id で送り直しても同じ＝印を消す（黙らない）
    dropClose(); closeUi = { open: false, msg: errText(res, 'close'), retry: false }; rerender();
  }

  // ── K-2［変更履歴］（k2scr_sadame v3.1 §1・§3）──
  // 出すのは倉庫に在る部屋（shared・端末だけの写しでない）・送りと読みが止まっていない時。入の門は倉庫（mj_read history）が見る
  const canHist = () => WRITE_READY && shared && !st.needs_upload && !stopped && !VIEW; // 5v：見るだけは変更履歴（取り消し）を出さない
  const HIST_LIMIT = 50; // 1回の読みの組の数（倉庫の上限＝50）・頁は［もっと見る］で全部まで（上限なし・11-23）
  const pad2 = (n) => String(n).padStart(2, '0');
  const histAt = (at) => { const d = new Date(at); return isNaN(d) ? '' : pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const histNum = (v) => (Number.isSafeInteger(v) ? boxNum(v) : '—'); // 4m：マイナスは全角
  function histNo(H) {
    const h = st.hanchans.find((x) => x.hanchan_id === H);
    if (!h) return null;
    const ht = st.tables.find((t) => t.table_id === h.table_id); // 3l F5 再触り：開いている日（session）と違う日の半荘も「ほかの対局の半荘」（リーグの2日目に1日目の半荘が「1回目」と出た）
    if (table && ht && ht.session_id !== table.session_id) return null;
    const cv = chainView(st, h.table_id), r = cv ? cv.rows.find((y) => y.hanchan_id === H) : null;
    return r ? (r.no ?? r.vno) : (Number.isInteger(h.no) ? h.no : null);
  }
  // 3l F5：履歴は部屋の全部（リーグの日・古い日）＝この画面の写しに無い半荘は「?回目」でなく「ほかの対局の半荘」
  // 3m F8：点の行は席の番号でなくその席の人の名前（写しに無い半荘・席が無い＝席n）
  const histSeat = (H, s) => { const h = st.hanchans.find((x) => x.hanchan_id === H); return h && Number.isInteger(s) && h.seats[s] ? nameOf(h.seats[s]) : '席' + (Number.isInteger(s) ? s + 1 : '?'); };
  const histHan = (H) => { const n = histNo(H), h = n === null ? null : st.hanchans.find((x) => x.hanchan_id === H); return n === null ? 'ほかの対局の半荘' : hanText(h && h.table_id, H, n); }; // 5w §5
  /* K-2 v7.1 §5：飛び賞を受ける人（tobi_to の r＝席）の名前。空・無し＝なし・r の無い前の形＝null（行は「飛び賞 変更」） */
  function tobiWho(H, v) {
    if (v === null || v === undefined) return 'なし';
    if (typeof v !== 'object' || Array.isArray(v)) return null;
    if (!Object.prototype.hasOwnProperty.call(v, 'r')) return Object.keys(v).length ? null : 'なし';
    if (!Array.isArray(v.r)) return null;
    if (!v.r.length) return 'なし';
    const h = st.hanchans.find((x) => x.hanchan_id === H);
    if (!h) return null;
    return v.r.map((s) => (h && Number.isInteger(s) && h.seats[s] ? nameOf(h.seats[s]) : '?')).join('・');
  }
  /* A29：やきとりの人（yaki_r＝席の並び）の名前。空・無し＝なし・形が違う＝null（行は「やきとり 変更」） */
  function yakiWho(H, v) {
    if (v === null || v === undefined) return 'なし';
    if (!Array.isArray(v)) return null;
    if (!v.length) return 'なし';
    const h = st.hanchans.find((x) => x.hanchan_id === H);
    if (!h) return null;
    return v.map((s) => (h && Number.isInteger(s) && h.seats[s] ? nameOf(h.seats[s]) : '?')).join('・');
  }
  /* 1組を1行の字にする（最初の1つ＋「ほか k件」）。hanchan_start の組は、その回の点の行を「開始」に含める */
  function histWhat(g) {
    const KN = { chip: 'チップ', shugi: '祝儀', tobi: '飛び賞', yaki: 'やきとり' }; // 並びを missingText の KN と変える（32b_yaki の壊しの字が先にこちらに当たらないように）
    const rows = (Array.isArray(g.rows) ? g.rows : []).filter((r) => r && typeof r === 'object').slice().sort((x, y) => x.id - y.id);
    const starts = rows.filter((r) => r.op === 'hanchan_start' && r.tbl === 'hanchans').map((r) => r.row_key && r.row_key.id);
    const out = [];
    for (const r of rows) {
      const k = r.row_key || {};
      if (r.tbl === 'cells' && starts.includes(k.hanchan_id)) continue;
      if (r.tbl === 'hanchans' && r.op === 'hanchan_start') out.push(histHan(k.id) + ' 開始');
      else if (r.tbl === 'hanchans' && r.col === 'voided') out.push(histHan(k.id) + ' ' + (r.after_value === true ? '取り消し' : '戻す'));
      else if (r.tbl === 'hanchans' && r.col === 'tobi_to') { const b = tobiWho(k.id, r.before_value), a = tobiWho(k.id, r.after_value); out.push(histHan(k.id) + ' 飛び賞' + (b === null || a === null ? ' 変更' : ' ' + b + '→' + a)); } // op は tobi_set か tobi_auto（tbl と col で決める）
      else if (r.tbl === 'hanchans' && r.col === 'yaki_r') { const b = yakiWho(k.id, r.before_value), a = yakiWho(k.id, r.after_value); out.push(histHan(k.id) + ' やきとり' + (b === null || a === null ? ' 変更' : ' ' + b + '→' + a)); } // A29 op yaki_set
      else if (r.col === 'lost_kyotaku') out.push(histHan(k.id) + ' 供託 ' + histNum(r.before_value) + '→' + histNum(r.after_value));
      else if (r.tbl === 'cells') out.push(histHan(k.hanchan_id) + ' ' + histSeat(k.hanchan_id, k.seat) + ' ' + histNum(r.before_value) + '→' + histNum(r.after_value));
      else if (r.tbl === 'extras') {
        const b = Number.isSafeInteger(r.before_value) ? r.before_value : 0, d = Number.isSafeInteger(r.after_value) ? r.after_value - b : null;
        if (k.kind === 'mochi_chip') out.push('対局前のチップ ' + nameOf(k.member_id) + ' ' + (d === null ? '—' : fmt(d) + '枚')); // 4k
        else if (k.kind === 'mochi') out.push('対局前の得点 ' + nameOf(k.member_id) + ' ' + (d === null ? '—' : fmtPt(d) + 'pt')); // mochi §8-2：pt で出す
        else out.push((KN[k.kind] || custName(k.table_id, k.kind)) + ' ' + nameOf(k.member_id) + ' ' + (d === null ? '—' : fmt(d)));
      } else if (r.tbl === 'tables' && r.col === 'mochi_rate') { const rt = (x) => (x === null || x === undefined ? 'レートなし' : Number.isSafeInteger(x) ? x.toLocaleString('ja-JP') : '?'); out.push('対局前のレート ' + rt(r.before_value) + '→' + rt(r.after_value)); // mochi §8-2
      } else if (r.tbl === 'tables' && r.col === 'mochi_chip_pt10') { const cv = (x) => (x === null || x === undefined ? 'なし' : Number.isSafeInteger(x) ? fmtPt(x) + 'pt' : '?'); out.push('対局前のチップ1枚 ' + cv(r.before_value) + '→' + cv(r.after_value)); // 4k
      } else if (r.tbl === 'members' && r.col === 'name') out.push('名前 ' + (r.before_value ?? '—') + '→' + (r.after_value ?? '—'));
      else out.push(r.op || '');
    }
    return out.length ? out[0] + (out.length > 1 ? ' ほか ' + (out.length - 1) + '件' : '') : '';
  }
  /* 読む＝more が false なら1頁目から（読み直し）・true なら next_before から足す（組は割れない・同じ組は足さない） */
  async function histLoad(more) {
    if (!hist || dead) return;
    const seq = ++histSeq;
    hist.loading = true; hist.err = null;
    const args = more && hist.next !== null && hist.next !== undefined ? { before_id: hist.next, limit: HIST_LIMIT } : { limit: HIST_LIMIT };
    let res;
    try { res = await rpcRaw('mj_read', { p_room_id: rid, p_what: 'history', p_args: args }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    if (dead || seq !== histSeq || !hist || page !== 'hist') return; // 頁を離れた・後の読みが在る＝古い返しを捨てる
    hist.loading = false;
    const d = res && res.data;
    if (!d || d.ok !== true || !Array.isArray(d.groups)) {
      hist.err = true;
      histMsg = '履歴を読めませんでした。' + errText(d && typeof d === 'object' ? d : { err: 'net' });
      render(); return;
    }
    const got = d.groups.filter((g) => g && typeof g === 'object');
    if (more) { const have = new Set(hist.groups.map((g) => g.group_id)); hist.groups = hist.groups.concat(got.filter((g) => !have.has(g.group_id))); }
    else hist.groups = got;
    hist.more = d.more === true && d.next_before !== null && d.next_before !== undefined;
    hist.next = hist.more ? d.next_before : null;
    if (histMsg && histMsg.startsWith('履歴を読めませんでした')) histMsg = null;
    render();
  }
  /* 送りの返し（retry 以外）の後＝待っていた組なら押せるように戻し、頁に居れば1頁目を読み直す（K-2 §3） */
  function histSent(opId) {
    if (histWait && histWait.op_id === opId) { if (hist) (hist.done || (hist.done = new Set())).add(histWait.group_id); histWait = null; }
    if (hist && page === 'hist') setTimeout(() => { if (!dead && hist && page === 'hist') histLoad(false); }, 0);
  }
  function histOk(g) { return !(hist && hist.done && hist.done.has(g.group_id)) && revertPlan(g, st).ok === true; }
  function renderHist() {
    bar({ back: 'ルール', onBack: () => { hist = null; histSeq++; histMsg = null; histWait = null; page = 'rules'; render(); }, title: '変更履歴' });
    shownTag = tagKey();
    const h = hist || { groups: [] };
    const rows = h.groups.map((g, i) => '<div class="r-hist-row" data-i="' + i + '">' +
      '<span class="r-hist-at">' + esc(histAt(g.at)) + '</span>' +
      C5('r-hist-who', typeof g.actor_name === 'string' && g.actor_name ? g.actor_name : '名前なし') + // 3m F8：名前を選ぶ前に直した人

      '<span class="r-hist-what">' + esc(histWhat(g)) + '</span>' +
      (histOk(g) ? '<button class="btn btn-s btn-line r-hist-rv" data-rv="' + i + '"' + (histWait ? ' disabled' : '') + '>取り消す</button>' : '') + '</div>').join('');
    const tail = h.err ? '<button class="btn btn-s btn-line" id="rHistAgain">もう一度</button>'
      : h.more && !h.loading ? '<button class="btn btn-s btn-line" id="rHistMore">もっと見る</button>' : '';
    el.innerHTML = bandsHtml() + '<div id="rHist">' + rows + tail + '</div>';
    wireBands();
    const q = (x) => el.querySelector(x);
    if (q('#rHistMore')) q('#rHistMore').onclick = () => { if (hist && !hist.loading) { hist.loading = true; render(); histLoad(true); } };
    if (q('#rHistAgain')) q('#rHistAgain').onclick = () => { if (hist) { const m = hist.groups.length > 0 && hist.more; hist.err = null; render(); histLoad(m); } };
    el.querySelectorAll('[data-rv]').forEach((b) => { b.onclick = () => histRevert(Number(b.dataset.rv)); });
  }
  /* ［取り消す］＝押した時の写しで作り直す（一覧を出した時の物で送らない）・通れば普通の1組として並びへ（門は commit と倉庫の全部） */
  function histRevert(i) {
    if (histWait || !hist) return;
    const g = hist.groups[i];
    if (!g) return;
    const plan = revertPlan(g, st);
    if (!plan.ok) { (hist.done || (hist.done = new Set())).add(g.group_id); histMsg = HIST_NG; render(); return; }
    const r = commit(plan.ops);
    if (!r.ok) { histMsg = r.err === 'conflict' ? HIST_NG : r.msg || errText(r, 'league') || '取り消せませんでした。'; render(); return; }
    const last = outbox[outbox.length - 1];
    histWait = last ? { op_id: last.op_id, group_id: g.group_id } : null;
    histMsg = null;
    render();
  }

  // ── A6 消す：ルールの頁の［部屋を消す］は RULEKESU で外した（消すはホームの［消す］＝js/gamen-home.mjs）。ここに残すのは印 PDEL が在る時の道だけ ──
  /* A32 §4：印が在る＝この頁では何も送らずホームへ。★並び（outbox）は空にしない★（送り中の返りが空の並びを OUTR に書くと、倉庫が断った時に点が消える＝v1.1 止め2）。
   * 並び・終える印・写しは、ホームが ok／gone を受けた時に消す。積むのは writeBlocked（stopped='deleted'）が止める */
  function delLeave() {
    homeOff(); stopped = 'deleted';
    clearTimeout(mergeTimer); clearTimeout(retryTimer);
    leaveChan();
    location.assign('/');
  }
  /* 倉庫が gone を返した＋印が在る（前の返りが切れた＝消すは通った）＝★先に stopped と並びを空に★→ 印・並び・終える印を消す → 控えに deleted_at → ホーム */
  function delDone() {
    homeOff(); stopped = 'deleted';
    outbox = []; clearTimeout(mergeTimer); clearTimeout(retryTimer);
    dropDel();
    try { localStorage.removeItem(OUTR); localStorage.removeItem(PCLOSE); } catch { /* 消せなくてもホームは deleted_at で出さない */ }
    patchRoom(uid, rid, { deleted_at: new Date().toISOString(), gone: false });
    leaveChan();
    location.assign('/');
  }

  // ── F7（f7_sadame v4）［この部屋を出る］＝op room_leave を直に1つだけ。押すたびに新しい op_id（出た後の送りは倉庫が必ず gone＝schema mj_write の門が op_id の引きより前）──
  let leaveUi = { open: leaveOn(), msg: null }, leaveBusy = false; // RULEKESU §1：出たかもの印が在る端末だけ窓を開いたまま（押し直せる）
  const canLeave = () => shared && !LG && !VIEW && stopped !== 'deleted' && (stopped !== 'gone' || leaveOn());
  const LEAVE_ALONE = 'ほかに入っている人がいないので出られません。［部屋を消す］を使ってください。';
  function leaveHtml() {
    const msg = leaveUi.msg ? '<p class="err" id="rLeaveMsg">' + esc(leaveUi.msg) + '</p>' : '';
    if (!canLeave()) return msg ? '<div class="r-close" id="rLeaveBox">' + msg + '</div>' : '';
    let h = '<div class="r-close" id="rLeaveBox">';
    if (!leaveUi.open) h += '<button class="btn btn-line" id="rLeave">この部屋を出る</button>';
    else {
      h += '<p class="setsumei" id="rLeaveQ">出ると、この部屋はホームから消えます。あなたの戦績は残ります。</p>' +
        (room.owner === true || room.role === 'kan' ? '<p class="setsumei" id="rLeaveOwn">あなたは部屋の持ち主ではなくなります。入り直しても戻りません。</p>' : '') +
        '<div class="r-q-b"><button class="btn btn-aka-line" id="rLeaveGo"' + (leaveBusy ? ' disabled aria-busy="true"' : '') + '>出る</button>' +
        '<button class="btn btn-line" id="rLeaveNo">やめる</button></div>';
    }
    return h + msg + '</div>';
  }
  function wireLeave() {
    const q = (s) => el.querySelector(s);
    if (q('#rLeave')) q('#rLeave').onclick = () => { leaveUi = { open: true, msg: null }; rerender(); };
    if (q('#rLeaveGo')) q('#rLeaveGo').onclick = () => goLeave();
    if (q('#rLeaveNo')) q('#rLeaveNo').onclick = () => { if (leaveBusy) return; dropLeave(); leaveUi = { open: false, msg: null }; rerender(); }; // RULEKESU：やめる＝出たかもの印も外す（窓を閉じる）
  }
  async function goLeave() {
    if (leaveBusy || dead || !canLeave()) return;
    const say = (m) => { leaveUi = { open: true, msg: m }; rerender(); };
    if (stopped) return say('今は書き込めません（上の帯を見てください）。');
    if (heldInfo(outbox)) return say('止まっている書き込みがあります。先にそちらを片付けてください。');
    flushMerge(true, true);
    if (outbox.length) { kick(); return say('前に入れた点を送っています。送れたら、もう一度押してください。'); }
    if (st.needs_upload) return say('この端末の点をまだ部屋に入れていません。先に部屋に入れてください。');
    if (offline() || otherHere(uid)) return say('電波がつながってから出られます。'); // UNSENT-OWNER-A：印を置く前に
    if (lane) { leaveBusy = true; say(LANE_WAIT); const ok = await laneFree(); leaveBusy = false; if (dead) return; if (!ok) return say('読み込み中です。少し待ってもう一度押してください。'); leaveUi.msg = null; return goLeave(); } // 3m F9 と同じ待ち
    try { localStorage.setItem(PLEAVE, '1'); } catch { /* 下で読めなければ書けていない */ }
    if (!leaveOn()) return say('この端末に書けないため出られません。');
    lane = true; leaveBusy = true; leaveUi.msg = null; rerender();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: uuid(), p_ops: [{ op: 'room_leave' }] }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false; leaveBusy = false;
    if (dead) return;
    const s = outboxStep(res);
    if (s.kind === 'done') { leaveDone(); return; }
    if (s.kind === 'reload') { goneStop(); return; } // 印が在る＝出られた（leaveDone）
    if (s.kind === 'retry') return say(s.err === 'busy' ? '混んでいます。1分待ってもう一度押してください。' : 'つながりませんでした。電波を確かめてもう一度押してください。'); // 印は残す（出たかも）
    dropLeave(); // 答えが決まった（出ていない）
    if (s.kind === 'login') { leaveUi = { open: false, msg: null }; loginStop(s.err); return; }
    const d = res && res.data;
    if (s.err === 'bad' && d && d.reason === 'alone') return say(LEAVE_ALONE);
    return say(errText(d || {}, 'room') || '出られませんでした。' + errText({ err: s.err }));
  }
  /* 出られた＝★先に stopped と並びを空に★（delDone と同じ順）→ この部屋の端末の鍵を名で消す → 控えの行も消す → ホーム */
  function leaveDone() {
    homeOff(); stopped = 'deleted';
    outbox = []; clearTimeout(mergeTimer); clearTimeout(retryTimer);
    for (const k of [KEY(uid, rid), OUT(uid, rid), PCLOSE, PDEL, SYNCED(uid, rid), SEATS(uid, rid), PLEAVE]) { try { localStorage.removeItem(k); } catch { /* 消せなくても控えが無ければホームに出ない */ } }
    try { forgetRoom(uid, rid); } catch { /* 倉庫の mj_my_rooms にはもう居ない */ }
    leaveChan();
    location.assign('/');
  }

  function memberStats(mid) {
    // P5 §4：分けた読み（st.loaded が在る）では倉庫が全開催で数えた members の n・last を使う（写しには最後の数開催しか無い）
    const mm = Array.isArray(st.loaded) ? st.members.find((m) => m.member_id === mid) : null;
    if (mm && Number.isInteger(mm.n)) return { count: mm.n, last: typeof mm.last === 'string' ? mm.last : null };
    const hs = st.hanchans.filter((h) => !h.voided && h.seats.includes(mid));
    let last = null;
    for (const h of hs) { const t = st.tables.find((x) => x.table_id === h.table_id); const s = t && st.sessions.find((x) => x.session_id === t.session_id); if (s && (!last || s.date > last)) last = s.date; }
    return { count: hs.length, last };
  }
  /* FIX2（fix2_meibo_sadame v4.1 §6）：名簿の候補と［名簿を直す］の「前に使った名前」はこの1つで作る。withDb（リーグの部屋の選ぶ頁）＝倉庫の人（picking.ppl・最後に使った順）が先・後に端末の名前。
   * 同じ nameKey は先の字で1つ・この部屋の名簿（消した人も）に在る key と隠す一覧（この端末で［消す］を押した key）は出さない */
  function histNames(withDb) {
    const no = new Set(hideRead(uid)), out = [];
    for (const m of st.members) no.add(m.name_key);
    const db = withDb && LG && picking && Array.isArray(picking.ppl) ? picking.ppl : [];
    for (const nm of db.concat(namesRead(uid))) { const k = nameKey(nm); if (!k || no.has(k)) continue; no.add(k); out.push(nm); }
    return out;
  }
  // FIX2 §7・§11：倉庫の人（mj_my_people）を読む＝リーグの部屋で picking ごとに1回（読み始めに null・読めない＝[]）。5秒で切る。着いた時に同じ picking で選ぶ頁の時だけ差し替え（§8）
  let pplSeq = 0;
  async function pplLoad(p) {
    p.ppl = null;
    const seq = ++pplSeq;
    let timer, res;
    try { res = await Promise.race([rpc('mj_my_people', {}, uid), new Promise((ok) => { timer = setTimeout(() => ok({ ok: false, err: 'timeout' }), 5000); })]); }
    catch (e) { res = { ok: false, err: 'net' }; }
    clearTimeout(timer);
    if (picking === p && seq === pplSeq) p.ppl = []; else return; // 別の picking の古い返し＝捨てる
    const a = res && res.ok === true && Array.isArray(res.people) ? res.people.map((x) => x && x.name).filter((nm) => typeof nm === 'string' && [...nm].length >= 1 && [...nm].length <= 20) : [];
    p.ppl = a;
    if (dead || page !== 'pick' || !a.length) return;
    histSwap();
  }
  // FIX2 §8：頁全体は作り直さない＝#pBase の候補チップと、開いていれば箱の「前に使った名前」（#mbHistW）だけ替える。打っている字・#pCand・#pErr・押した札は触らない
  function histSwap() {
    const base = el.querySelector('#pBase');
    if (!base) return;
    const hist = histNames(true);
    if (hist.length) {
      const html = '<div class="chips r-hist-chips">' + hist.map((nm) => '<button data-hist="' + esc(nm) + '">' + N5(nm) + '</button>').join('') + '</div>';
      const old = base.querySelector(':scope > .r-hist-chips');
      if (old) old.outerHTML = html; else base.insertAdjacentHTML('beforeend', html);
      if (!base.querySelector(':scope > .sec')) base.insertAdjacentHTML('afterbegin', picking.lw ? '<p class="sec">名簿</p>' : '<p class="sec">名簿<b class="kon r-sec-n">' + picking.seats.length + '／' + picking.n + '</b></p>');
      wireHist();
    }
    const box = el.querySelector('#mbBox');
    if (box) {
      const w = box.querySelector('#mbHistW'), hh = mbHistHtml();
      if (w) { if (hh) w.outerHTML = hh; else w.remove(); } else if (hh) box.insertAdjacentHTML('beforeend', hh);
      hdelWire();
    }
  }
  // FIX2 §9：候補を押した時＝pRegister と同じ（err は #pErr）
  function wireHist() {
    for (const b of el.querySelectorAll('#pBase [data-hist]')) b.onclick = () => { const r = addMember(b.dataset.hist); if (r.err) { el.querySelector('#pErr').textContent = r.err; return; } pickDone(r.mid || r.dup); };
  }
  // FIX2 §10：［消す］＝端末の候補から消す＋隠す一覧に足す（倉庫の人も候補から消える）・倉庫と部屋の名簿は変えない
  function hdelWire() {
    for (const b of el.querySelectorAll('[data-hdel]')) b.onclick = () => { namesDrop(uid, b.dataset.hdel); hideAdd(uid, b.dataset.hdel); meDraw(); };
  }
  /* ── C2-0（c20_sadame v2.1）［これは私］＝部屋の名簿の1人を自分のアカウントにつなぐ（op member_link・直送・並びに積まない）──
   * me・taken は倉庫の読み（mj_read の members）が付ける印。押せるのは終えていない部屋で、端末だけの写しでない時だけ */
  const myMember = () => st.members.find((m) => m.me === true && m.active) || null;
  const meOk = () => !shut() && !st.needs_upload;
  // v7.1 §3（12-02）：［あなたの名前を選ぶ］の帯（pMeBand・pMeLine・meHtml）は外した。下の名前の頁（renderMe）は入口が無い＝出ない（倉庫の op は残す）
  function meBack() { meMsg = null; page = picking ? 'pick' : 'room'; render(); }
  function renderMe() {
    if (!meOk()) { meBack(); return; }
    bar({ back: picking ? '人を選ぶ' : '対局', onBack: meBack, title: 'あなたの名前' });
    const typed = el.querySelector('#meNew') ? el.querySelector('#meNew').value : '';
    const me = myMember();
    const others = st.members.filter((m) => m.active && m !== me);
    let h = '<p class="sec">名簿</p>'; // 12-11 司さん「この端末でとかのけて『名簿』だけ・全部統一」＝見出しは一語・1頁に「名簿」は1つ（名簿と前に使った名前は1つの名簿として続けて並べる）
    if (others.length) {
      h += '<div class="r-cand" id="meList">' + others.map((m) => {
        const lock = m.taken === true && !!me; // S1：me が在る間は他の人の名前を押せない（押すと M が外れて名乗りだけになる）
        const sub = m.taken === true ? (lock ? 'ほかの人がつないでいます。付け替えは部屋の管に頼んでください' : 'ほかの人がつないでいます（押すと名乗りが残ります）') : 'これは私';
        return '<button data-me="' + esc(m.member_id) + '"' + (lock || meBusy ? ' disabled' : '') + '>' + N5(m.name) + '<small>' + sub + '</small></button>';
      }).join('') + '</div>';
      if (me) h += '<p class="r-hint" id="meWarn">' + esc(me.name) + 'の半荘はあなたの戦績から外れ、選んだ名前の半荘が入ります。</p>';
    } else h += '<p class="r-hint">名簿にほかの名前がありません。</p>';
    h = mbHtml() + h; // 12-11 司さん（絵・赤丸）：［名簿を直す］は頭の下の右に小さく（［共有］と同じ形）
    h += '<p class="sec">新しい人</p><label class="r-in"><span>名前</span><input id="meNew" maxlength="20" autocomplete="off" placeholder="（打つ）"></label>';
    h += '<button class="btn btn-main" id="meNewGo"' + (meBusy ? ' disabled' : '') + '>登録</button>';
    h += '<p class="err" id="meErr">' + esc(meMsg || '') + '</p>';
    el.innerHTML = h;
    el.querySelector('#meNew').value = typed;
    for (const b of el.querySelectorAll('#meList [data-me]')) b.onclick = () => mePick(b.dataset.me);
    el.querySelector('#meNewGo').onclick = () => meNew(el.querySelector('#meNew').value.trim());
    mbWire();
  }
  function meDraw() { if (page === 'me') renderMe(); else if (page === 'pick') renderPick(); else if (page === 'room') rerender(); } // §2-4：帯の足しの字は部屋の頁の帯に出す
  /* ── 8b A25r（a25r_sadame v2.1）［名簿を直す］＝人ごとに［名前を直す］［消す］・下に「消した人」［戻す］。点は人に付いたまま（member_active false）──
   * §1-5 送り＝並び（outbox）に積まず mj_write へ直に（sendMe と同じ門）・押した時に1回だけ op_id（pressOp）・答えが決まるまで同じ id
   * §1-8 他の人がつないだ行（taken）と出た人の行（left）・v7.1（12-02）からは自分の行（me）も［つながりを外して消す］＝組 [member_unlink, member_active false] */
  const mbOk = () => !shut() && !closingOn() && !writeBlocked();
  const mbTie = (m) => m.taken === true || m.left === true || m.me === true; // v7.1 §3（12-02）：自分につないだ行も［つながりを外して消す］（［変える］を外したので、外せないと消せない）
  function mbOffText(m) {
    let t = offText(m.name, memberUse(mb.mm.room, mb.mm.sts, m.member_id, mb.mm.ends), { verb: '消す', unlink: mbTie(m), room: !LG });
    if (!LG && table && (lastSeats() || []).includes(m.member_id)) t += '次の半荘は人を選び直します。'; // §1-4 任意3
    return t;
  }
  function mbHtml() {
    if (!mbOk()) return '';
    if (!mb || !mb.open) return '<div class="r-tochu-top r-mbgo"><button type="button" class="btn-s" id="mbGo">名簿を直す</button></div>';
    const ed = mb.ed, busy = !!(ed && ed.busy);
    const msg = (m) => (ed && ed.mid === m.member_id && ed.msg ? '<p class="err" id="mbMsg">' + esc(ed.msg) + '</p>' : '');
    let h = '<div class="r-tochu-top r-mbgo"><button type="button" class="btn-s" id="mbGo" aria-expanded="true">名簿を直す</button></div><div class="r-mb" id="mbBox">';
    if (mb.mm && mb.mm.err) h += '<p class="err" id="mbRerr">点が読めませんでした。消す前に読み直してください</p><button class="btn-s" id="mbLoad">読み直す</button>';
    for (const m of st.members.filter((x) => x.active)) {
      const mid = esc(m.member_id);
      h += '<div class="r-mbrow" data-mb="' + mid + '">' + C5('row-name', m.name) + '<span class="lg-btns">';
      if (m.left !== true) h += '<button class="btn-s" data-mbrn="' + mid + '">名前を直す</button>';
      h += '<button class="btn-s lg-del-s" data-mboff="' + mid + '">消す</button>'; // 12-05 司さん：行は［名前を直す］［消す］だけ（つながった名の［消す］は外して消す＝mbTie）
      h += '</span></div>';
      if (ed && ed.mid === m.member_id && ed.kind === 'rename') h += '<div class="r-mbed" data-ed="rename"><input class="h-in" id="mbIn" maxlength="20" autocomplete="off" value="' + esc(ed.val != null ? ed.val : m.name) + '" aria-label="新しい名前"><span class="lg-btns"><button class="btn-s" id="mbRnOk"' + (busy ? ' disabled' : '') + '>保存</button><button class="btn-s" data-mbno>やめる</button></span></div>';
      if (ed && ed.mid === m.member_id && ed.kind === 'off') {
        const ok = !!(mb.mm && mb.mm.room);
        h += '<div class="r-mbed" data-ed="off"><span id="mbOffT">' + (ok ? esc(mbOffText(m)) : mb.mm && mb.mm.err ? '' : '点を読んでいます…') + '</span><span class="lg-btns"><button class="btn-s" id="mbOffOk"' + (ok && !busy ? '' : ' disabled') + '>消す</button><button class="btn-s" data-mbno>やめる</button></span></div>';
      }
      h += msg(m);
    }
    const gone = st.members.filter((x) => !x.active && x.left !== true);
    if (gone.length) {
      h += '<p class="sec" id="mbGone">消した人</p>';
      for (const m of gone) h += '<div class="r-mbrow" data-mbg="' + esc(m.member_id) + '">' + C5('row-name', m.name) + '<span class="lg-btns"><button class="btn-s" data-mbon="' + esc(m.member_id) + '"' + (busy ? ' disabled' : '') + '>戻す</button></span></div>' + msg(m);
    }
    // A33 §1-2（司さん 11-30「消せれんやないか」）：この端末で前に使った名前は1つずつ［消す］＝端末の候補だけ・倉庫へ送らない
    h += mbHistHtml();
    return h + '</div>';
  }
  // FIX2 §6・§8：箱の「前に使った名前」＝候補と同じ histNames（リーグの選ぶ頁では倉庫の人も）・1つの塊 #mbHistW（遅れて着いた時はこれだけ替える）
  function mbHistHtml() {
    const hn = histNames(page === 'pick');
    if (!hn.length) return '';
    let h = '<div id="mbHistW"><p class="sec" id="mbHist">前に使った名前</p>';
    for (const nm of hn) h += '<div class="r-mbrow" data-mbh="' + esc(nm) + '">' + C5('row-name', nm) + '<span class="lg-btns"><button class="btn-s" data-hdel="' + esc(nm) + '">消す</button></span></div>';
    return h + '<p class="r-hint" id="mbHistHint">この端末の候補から消すだけです（部屋の名簿と点は変わりません）</p></div>';
  }
  // §1-4：［消す］を押した時に読む＝部屋（分けた読みなら members[].n）と取り消していない各リーグ。全部 ok まで確かめの［消す］は押せない
  async function mbLoad() {
    if (!mb) return;
    const seq = (mb.seq = (mb.seq || 0) + 1);
    mb.mm = null;
    const r = await readRoom(rid, null, uid);
    const d = r && r.data;
    if (dead || !mb || mb.seq !== seq) return;
    if (r.error || !d || d.ok !== true || !d.st) { mb.mm = { err: true }; meDraw(); return; }
    if (Array.isArray(d.leagues) && !leaguesAllOk(d.leagues)) { mb.mm = { err: true }; meDraw(); return; } // ONEBAD N5：形の悪いリーグが在る＝点が分からない＝消すを押せない（止まる側）
    const live = (Array.isArray(d.leagues) ? d.leagues : []).filter((l) => !l.voided);
    const got = await poolMap(live, (l) => readLeague(rid, l.league_id, null, uid), { isSeatBusy: (x) => !!x && !!x.data && seatBusy(x.data) }); // 4l
    if (dead || !mb || mb.seq !== seq) return;
    if (got.some((x) => !x || x.error || !x.data || x.data.ok !== true || !x.data.st)) { mb.mm = { err: true }; meDraw(); return; }
    mb.mm = { room: d.st, sts: got.map((x) => x.data.st), ends: got.map((x) => !!(x.data.league && x.data.league.ended_at)) }; // LEAGUE-SHUURYOU §5
    meDraw();
  }
  async function mbSend(mid, kind, ops) {
    if (!mb || dead) return;
    if (!(mb.ed && mb.ed.mid === mid && mb.ed.kind === kind)) mb.ed = { mid, kind };
    const ed = mb.ed;
    if (ed.busy) return;
    const say = (m) => { ed.msg = m; meDraw(); };
    if (stopped) return say('今は書き込めません（上の帯を見てください）。');
    if (writeBlocked()) return say('この部屋は終わりました（終えています）。名簿は直せません。');
    if (heldInfo(outbox)) return say('止まっている書き込みがあります。先にそちらを片付けてください。');
    flushMerge(true, true);
    if (outbox.length) { kick(); return say('前に入れた点を送っています。送れたら、もう一度押してください。'); } // §1-5 v1 止め1
    if (st.needs_upload) return say('この端末の点をまだ部屋に入れていません。入れてから直してください。');
    if (offline()) return say('電波がつながってから直せます。');
    if (lane) { ed.busy = true; say(LANE_WAIT); const ok = await laneFree(); ed.busy = false; if (dead) return; if (!ok) return say('読み込み中です。少し待ってもう一度押してください。'); ed.msg = null; return mbSend(mid, kind, ops); } // 3m F9：読み中は待ってそのまま送る
    ed.p = pressOp(ed, ops, uuid);
    lane = true; ed.busy = true; ed.msg = null; meDraw();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: ed.p.op_id, p_ops: ops }, uid); } // 2b：ログインの誤りなら鍵を1回引き直す
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false; ed.busy = false;
    if (dead) return;
    const d = res && res.data, s = outboxStep(res);
    if (s.kind !== 'retry') ed.p = null;
    if (s.kind === 'done') {
      aizuOut(d);
      const a = applyOps(st, ops, aopts({ direct: true, role: room.role })); // §1-5 v1 止め2：読みが skip でも写しは新しい
      if (a.ok) { st = a.state; keep(KEYR, st); }
      if (mb) mb.ed = null;
      if (kind === 'rename' && typeof ed.old === 'string') { const o = ops.find((x) => x.op === 'member_rename'); if (o) namesRename(uid, ed.old, o.name); } // A33 §1-1：倉庫が受けた後だけ・古い名前の枠を同じ枠で新しい名前に
      sync(); meDraw(); return;
    }
    if (s.kind === 'login') { loginStop(s.err); return; }
    if (s.kind === 'reload') { goneStop(); return; }
    if (s.kind === 'closed') { roomInfo({ closed: true }); render(); return; }
    if (s.kind === 'retry') return say('送れませんでした。電波を確かめてもう一度押してください。');
    if (s.err === 'tsunagi') { sync(); return say('この人は今アカウントにつながりました。もう一度［消す］を押してください。'); } // §1-8 止めA
    if (['dup', 'left', 'mj_role'].includes(s.err)) sync();
    return say(meiboErr({ err: s.err }) || errText({ err: s.err, what: s.what, at: s.at }, 'write'));
  }
  function mbWire() {
    const q = (s) => el.querySelector(s), all = (s) => el.querySelectorAll(s);
    if (q('#mbGo')) q('#mbGo').onclick = () => { mb = mb && mb.open ? null : { open: true, ed: null, mm: null }; meDraw(); };
    if (!mb || !mb.open) return;
    tgWire();
    hdelWire(); // A33 §1-2 ／ FIX2 §10
    if (q('#mbLoad')) q('#mbLoad').onclick = () => { mbLoad(); meDraw(); };
    for (const b of all('[data-mbrn]')) b.onclick = () => { mb.ed = { mid: b.dataset.mbrn, kind: 'rename' }; meDraw(); const i = q('#mbIn'); if (i) i.focus(); };
    for (const b of all('[data-mboff]')) b.onclick = () => { mb.ed = { mid: b.dataset.mboff, kind: 'off' }; mbLoad(); meDraw(); };
    for (const b of all('[data-mbno]')) b.onclick = () => { mb.ed = null; meDraw(); };
    for (const b of all('[data-mbon]')) b.onclick = () => mbSend(b.dataset.mbon, 'on', [memberOp.on(b.dataset.mbon)]);
    if (q('#mbIn')) q('#mbIn').oninput = (e) => { if (mb && mb.ed) mb.ed.val = e.target.value; };
    if (q('#mbRnOk')) q('#mbRnOk').onclick = () => {
      const i = q('#mbIn'), c = nameCheck(i ? i.value : '');
      mb.ed.val = i ? i.value : null;
      if (!c.ok) { mb.ed.msg = c.msg; meDraw(); return; }
      const m = st.members.find((x) => x.member_id === mb.ed.mid);
      if (!mb.ed.p || typeof mb.ed.old !== 'string') mb.ed.old = m ? m.name : null; // A33：押した時の名前（送り直しの間に読みで新しい名前になっても古い名前を持つ）
      mbSend(mb.ed.mid, 'rename', [memberOp.rename(mb.ed.mid, c.name)]);
    };
    if (q('#mbOffOk')) q('#mbOffOk').onclick = () => {
      const mid = mb.ed.mid, m = st.members.find((x) => x.member_id === mid);
      if (!m || !(mb.mm && mb.mm.room)) return;
      mbSend(mid, 'off', (mbTie(m) ? [{ op: 'member_unlink', member_id: mid }] : []).concat([memberOp.off(mid)])); // §1-8：unlink が先（user_id が空になって tsunagi の門を通る）
    };
  }
  /* ── ID-TSUNAGU（id_tsunagu_sadame v4.1 §2b・§3・§4）──
   * 開いた時に1回 mj_link_me（入室とは別＝失敗しても部屋は開く・見るだけは呼ばない）。linked＝黙ってつなぐ（12-05 司さん：1行［違う］は出さない）・ask＝「この中にあなたはいますか？」名＋［いない］。
   * 名簿の［招待］［つながりを外す］は 12-05 司さん「ごちゃごちゃ・対局の名簿から招待を出すな」で画面から外した（12-05 司さんの答え＝招待は部屋の URL を［URL を送る］だけ・倉庫の member_invite・/r/#i= の入る道は残す）。
   * ★他の人のアドレス・user_id は出さない★（名と印 me/taken だけ）。 */
  /* ID-JIDOU-NASHI（id_jidou_nashi_sadame v4.1 §2・12-05 夜 司さん「戻らずに名前入力やないか？／終えた部屋に入れんのやないんか？／こんな画面いるか？」）：
   * 帯は開いている部屋だけ（VIEW・終えた部屋・shut() では mj_link_me を呼ばず描かない・await の後でも見直す）。
   * 名を押す→「「○○」はあなたですか？［はい］［戻る］」・［いない］→名の一覧は残し［いない］の所が「名前」の欄＋［足して、これは私］。
   * 足す＝meNew と同じ確かめ・ops は member_add＋member_link だけ（今のつながりを黙って外さない）・p_none は［×］だけが送る（v5.0 V3＝1対局1回・倉庫に覚える・始めた本人には倉庫が none を返す V0）。 */
  function tgOff() { tg.ask = null; tg.conf = null; tg.none = false; tg.typed = ''; } // 終えた・つながった＝帯を消す
  function tgTake(res, again) {
    const v = linkView(res);
    tg.ask = v && v.kind === 'ask' ? v : null;
    tg.conf = null;
    tg.msg = v && v.kind === 'ask' && v.taken && again ? '先に他の人がつながりました' : null;
  }
  async function tgOpen() {
    if (VIEW || dead || shut() || gave()) return; // §2-1：終えた部屋・見るだけは呼ばない
    let r;
    try { r = await rpc('mj_link_me', { p_room: rid, p_member: null, p_none: false }, uid); } catch { return; }
    if (dead) return;
    if (shut()) { tgOff(); return; } // S1：控えが closed:false のまま開き、mj_read の closed が先に来た
    if (!r || r.ok !== true) return; // 読めない・門＝何も出さない（入室は済んでいる）
    tgTake(r, false);
    if (r.r === 'linked') { since = null; sync(); }
    rerender();
  }
  async function tgPick(mid) {
    if (tg.busy || dead || !mid || shut()) return;
    tg.busy = true; rerender();
    let r;
    try { r = await rpc('mj_link_me', { p_room: rid, p_member: mid, p_none: false }, uid); } catch { r = { ok: false, err: 'net' }; }
    tg.busy = false;
    if (dead) return;
    if (shut()) { tgOff(); rerender(); return; } // S1：送っている間に終えた
    if (r && r.ok === true) { tgTake(r, true); since = null; sync(); }
    else tg.msg = errText(r || { err: 'net' }, 'write');
    rerender();
  }
  async function tgNone() { // v5.0 V3：帯の右の［×］＝この中にいない＝倉庫に覚えて、この部屋ではもう出さない（どの端末でも）
    if (tg.busy || meBusy || dead || shut() || !tg.ask || tg.conf) return; // 帯の釦と同じ押せない形（［登録］を送っている間も押さない）
    tg.busy = true; tg.msg = null; rerender();
    let r;
    try { r = await rpc('mj_link_me', { p_room: rid, p_member: null, p_none: true, p_stamp: tg.ask.stamp || null }, uid); } catch { r = { ok: false, err: 'net' }; }
    tg.busy = false;
    if (dead) return;
    if (shut()) { tgOff(); rerender(); return; }
    if (r && r.ok === true) { tgOff(); tg.msg = null; }
    else tg.msg = !r || ['net', 'offline'].includes(r.err) ? 'つながりませんでした。もう一度押してください' : errText(r, 'write'); // 電波＝押し直し・他（busy・mj_session 等）＝今の字
    rerender();
  }
  function tgAdd() { // §2-3：meNew と同じ確かめ（1〜20字・同じ字・押し直しは同じ id）
    if (tg.busy || meBusy || dead || !meOk() || myMember()) return;
    const nm = (tg.typed || '').trim(), key = nameKey(nm);
    meMsg = null;
    if (!nm || [...nm].length > 20 || !key) { tg.msg = '名前は1〜20字です。'; rerender(); return; }
    if (st.members.some((m) => m.active && m.name_key === key)) { tg.msg = '同じ名前が名簿にいます。上の名前を押してください'; rerender(); return; }
    tg.msg = null;
    const id = meOp && meOp.addKey === key ? meOp.addId : uuid(); // 返りが切れた後の押し直しは同じ id（同じ組＝同じ op_id）
    sendMe([{ op: 'member_add', member_id: id, name: nm }, { op: 'member_link', member_id: id }], { mid: id, name: nm, addKey: key, add: true, tg: true });
  }
  function tgNames() { // RASKNAME：帯の名は開いた時の写し＝他の端末で名前を変えた・消した名を今の名簿で当て直す（変えた＝今の名・消した＝出さない・名簿に無い id は写しのまま＝つなぐかは倉庫が決める）
    if (!tg.ask) return [];
    return tg.ask.names.map((n) => { const m = st.members.find((x) => x.member_id === n.member_id); return !m ? n : m.active ? { member_id: n.member_id, name: m.name } : null; }).filter(Boolean);
  }
  function tgBandHtml() {
    if (VIEW || shut() || page !== 'room') return '';
    if (tg.conf && !tg.busy) { const c = tgNames().find((x) => x.member_id === tg.conf.mid); if (c) tg.conf.name = c.name; else tg.conf = null; } // 確かめの段で消された名＝一覧へ戻す（送っている間は変えない）
    tg.focus = !!(typeof document !== 'undefined' && document.activeElement && document.activeElement.id === 'rAskName'); // 欄に居た時だけ描き直しの後も欄へ（開いただけでは鍵盤を出さない）
    let h = '';
    if (tg.ask && !myMember()) {
      const dis = tg.busy || meBusy ? ' disabled' : '';
      if (tg.conf) {
        h += '<div class="r-white r-tg" id="rAsk"><span id="rAskQ">「' + esc(tg.conf.name) + '」はあなたですか？</span><div class="chips">' /* 12-05 司さん「縦で高さ取りすぎ」＝横並び */
          + '<button id="rAskYes"' + dis + '><span>はい</span></button><button id="rAskBack"' + dis + '><span>戻る</span></button></div></div>';
      } else {
        h += '<div class="r-white r-tg" id="rAsk"><div class="r-tg-head"><span>この中にあなたはいますか？</span><button class="btn-s r-tg-x" id="rAskX" aria-label="この中にいない"' + dis + '>×</button></div><div class="chips" id="rAskList">'
          + tgNames().map((m) => '<button data-ask="' + esc(m.member_id) + '"' + dis + '>' + N5(m.name) + '</button>').join('')
          + '</div>' // 12-05 司さん「いないを除けて名前入力して登録する所を最初からおいて」
          + '<label class="r-in" id="rAskIn"><span>名前</span><input id="rAskName" maxlength="20" autocomplete="off" value="' + esc(tg.typed || '') + '"></label>'
            + '<button class="btn btn-main" id="rAskAdd"' + dis + '>登録</button>' /* 12-05 司さん「足して、これは私→登録」 */
          + '</div>';
      }
    }
    if (tg.msg) h += '<p class="err" id="rAskMsg">' + esc(tg.msg) + '</p>';
    if (tg.ask && meMsg) h += '<p class="err" id="rAskErr">' + esc(meMsg) + '</p>'; // §2-4：sendMe の字を帯の中にも出す
    return h;
  }
  function tgWire() {
    const q = (s) => el.querySelector(s), all = (s) => el.querySelectorAll(s);
    for (const b of all('[data-ask]')) b.onclick = () => { const m = tgNames().find((x) => x.member_id === b.dataset.ask); if (!m || tg.busy) return; tg.conf = { mid: m.member_id, name: m.name }; tg.msg = null; rerender(); };
    if (q('#rAskYes')) q('#rAskYes').onclick = () => { if (tg.conf) tgPick(tg.conf.mid); };
    if (q('#rAskBack')) q('#rAskBack').onclick = () => { if (tg.busy) return; tg.conf = null; rerender(); }; // 戻るは何も送らない
    if (q('#rAskName')) { const ip = q('#rAskName'); ip.oninput = () => { tg.typed = ip.value; }; ip.onkeydown = (e) => { if (e.key === 'Enter') tgAdd(); }; if (tg.focus) { ip.focus(); try { ip.setSelectionRange(ip.value.length, ip.value.length); } catch { /* 選べなくても打てる */ } } }
    if (q('#rAskAdd')) q('#rAskAdd').onclick = () => tgAdd();
    if (q('#rAskX')) q('#rAskX').onclick = () => tgNone(); // v5.0 V3
  }
  function mePick(mid) {
    const x = st.members.find((m) => m.member_id === mid && m.active);
    if (!x) return;
    const me = myMember();
    if (me && x.taken === true) return; // 押せない形（古い画面でも送らない）
    sendMe((me ? [{ op: 'member_unlink', member_id: me.member_id }] : []).concat([{ op: 'member_link', member_id: mid }]), { mid, name: x.name });
  }
  function meNew(nm) {
    const key = nameKey(nm || '');
    if (!nm || [...nm].length > 20 || !key) { meMsg = '名前は1〜20字です。'; meDraw(); return; }
    if (st.members.some((m) => m.active && m.name_key === key)) { meMsg = '同じ名前が名簿にいます。上の一覧から選んでください。'; meDraw(); return; }
    // ID-JIDOU-NASHI §2-5：消した人と同じ字で戻してつなぐ道は消した（同じ字なら倉庫が dup で止める）
    const id = meOp && meOp.addKey === key ? meOp.addId : uuid(); // 返りが切れた後の押し直しは同じ id（同じ組＝同じ op_id）
    const me = myMember();
    sendMe((me ? [{ op: 'member_unlink', member_id: me.member_id }] : []).concat([{ op: 'member_add', member_id: id, name: nm }, { op: 'member_link', member_id: id }]), { mid: id, name: nm, addKey: key, add: true });
  }
  async function sendMe(ops, t) {
    if (meBusy || dead) return;
    const say = (m) => { meMsg = m; meDraw(); };
    if (stopped) return say('今は書き込めません（上の帯を見てください）。');
    if (writeBlocked()) return say('この部屋は終わりました（終えています）。名前は選べません。');
    if (heldInfo(outbox)) return say('止まっている書き込みがあります。先にそちらを片付けてください。');
    flushMerge(true, true);
    if (outbox.length) { kick(); return say('前に入れた点を送っています。送れたら、もう一度押してください。'); }
    if (offline()) return say('電波がつながってから選べます。');
    if (lane) { meBusy = true; say(LANE_WAIT); const ok = await laneFree(); meBusy = false; if (dead) return; if (!ok) return say('読み込み中です。少し待ってもう一度押してください。'); meMsg = null; return sendMe(ops, t); } // 3m F9：開いた直後の読み中は待ってそのまま選ぶ
    const key = JSON.stringify(ops);
    if (!meOp || meOp.key !== key) meOp = { key, op_id: uuid(), addKey: t.addKey, addId: t.add ? t.mid : undefined };
    const opId = meOp.op_id;
    lane = true; meBusy = true; meMsg = null; meDraw();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: opId, p_ops: ops }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false; meBusy = false;
    if (dead) return;
    const d = res && res.data;
    const s = outboxStep(res);
    if (s.kind !== 'retry') meOp = null;
    if (s.kind === 'done') {
      aizuOut(d);
      const a = applyOps(st, ops, aopts({ direct: true, role: room.role }));
      if (a.ok) { st = a.state; keep(KEYR, st); }
      const rs = d && Array.isArray(d.results) ? d.results : [];
      const last = rs[rs.length - 1];
      if (t.tg) tgOff(); // §2-4：帯から足してつながった＝帯を消す
      if (last && last.claimed === true) { meMsg = '『' + t.name + '』はほかの人がつないでいます。部屋の管に付け替えを頼んでください（名乗りを残しました）'; sync(); meDraw(); return; }
      for (const m of st.members) { if (m.member_id === t.mid) { m.me = true; delete m.taken; } else if (m.me === true) delete m.me; }
      keep(KEYR, st);
      if (picking && t.add && !t.tg && picking.seats.length < picking.n && !picking.seats.includes(t.mid)) picking.seats.push(t.mid); // 足した自分はこの半荘に入れる
      meMsg = null; page = t.tg ? page : picking ? 'pick' : 'room'; sync(); render(); return;
    }
    if (s.kind === 'login') { loginStop(s.err); return; }
    if (s.kind === 'reload') { goneStop(); return; }
    if (s.kind === 'closed') { roomInfo({ closed: true }); render(); return; }
    if (s.kind === 'retry') return say(s.err === 'busy' ? '混んでいます。1分待ってもう一度押してください。' : 'つながりませんでした。電波を確かめてもう一度押してください。');
    const me = myMember();
    if (s.err === 'taken') { meRead = true; sync(); return say('『' + t.name + '』は今ほかの人がつなぎました。' + (me ? 'あなたの名前は' + me.name + 'のままです。' : '')); }
    if (s.err === 'linked') { meRead = true; sync(); return say('あなたは別の名前につながっていました。読み直しました。もう一度選んでください。'); }
    if (s.err === 'dup') { meRead = true; sync(); return say('同じ名前が名簿にいます。上の一覧から選んでください。'); }
    if (s.err === 'mj_role') sync();
    return say(errText({ err: s.err, what: s.what, at: s.at }, 'write'));
  }
  function renderPick() {
    bar({ back: '対局', onBack: toRoom, title: picking.lwNx || (picking.nx && lwOn(picking)) ? (picking.lwNx || picking.nx).kai + '回戦の人を選ぶ' : picking.nx ? '次の対局の人を選ぶ' : '人を選ぶ' }); // 5w §3 ／ LGTAKUWAKE v5 2回戦（12-11 13:40 司さん「おけ」）：リーグの日は「N回戦の人を選ぶ」
    const p = picking;
    if (LG && p.ppl === undefined) pplLoad(p); // FIX2 §7：リーグの部屋は picking ごとに1回だけ倉庫の人を読む
    if (p.seats.some((m) => !actOf(m))) { p.offB = [...new Set((p.offB || []).concat(p.seats.filter((m) => !actOf(m)).map(nameOf)))]; p.seats = p.seats.filter(actOf); } // 8b §1-7：開いている間に消した人は抜く（帯に名前）
    p.shownAct = actKey();
    const n = p.n; // D2 止め2：開いた時の卓の人数（読み直しで今の卓が替わっても）
    const lw = lwOn(p);
    if (!lw && p.seats.length > n) p.seats = p.seats.slice(0, n); 
    if (lw) { lwInit(p); return renderLw(p); } // LGTAKUWAKE：リーグの日は1枚で全卓を分ける
   // 4d（総当たり2 N4）：人数を減らした卓（4人→3人・4人3打ち→3人）で前の席を写しても n 人を超えて押した形で開かない＝席の順で先の n 人（外した人の点は carry のまま「外した人」に出る）
    const act = st.members.filter((m) => m.active);
    const hist = histNames(true);
    let h = (p.offB && p.offB.length ? '<div class="r-red" id="pOffB"><b>' + esc(p.offB.join('・')) + 'さんを消したので、打つ人を選び直してください（打った点は残っています）</b></div>' : '') + (p.reN ? '<i id="pReN" hidden data-k="' + (p.reK ? (p.reK === 'kae' ? 'kae' : 'new') : 'n') + '" data-lab="' + esc(p.reK ? p.lab : n + '人打ち') + '"></i>' : '') /* 12-02 司さん「全部いらん」＝帯の字は出さない・選び直しの印だけ */ + '<div id="pBase">';
    const elseAt = elseMap(p); // LGSEATMARK（12-11 司さん「誰が何卓におるか分かりやすく」）：リーグの日は他の卓の今の席の人の札に「卓n」
    if (act.length || hist.length) h += '<p class="sec">名簿<b class="kon r-sec-n">' + p.seats.length + '／' + n + '</b></p>'; // 12-11 司さん「この端末でとかのけて『名簿』だけ・全部統一」＝見出しは一語・1頁に「名簿」は1つ（名簿と前に使った名前は1つの名簿として続けて並べる）
    if (act.length) h += '<div class="chips">' + act.map((m) => { const at = elseAt.get(m.member_id); return '<button data-pick="' + esc(m.member_id) + '" aria-pressed="' + p.seats.includes(m.member_id) + '"' + (at ? ' data-at="' + esc(at) + '"' : '') + '>' + N5(m.name) + '</button>'; }).join('') + '</div>';
    if (hist.length) h += '<div class="chips r-hist-chips">' + hist.map((nm) => '<button data-hist="' + esc(nm) + '">' + N5(nm) + '</button>').join('') + '</div>';
    h += '</div><p class="sec">新しい人</p><label class="r-in"><span>名前</span><input id="pNew" maxlength="20" autocomplete="off" placeholder="（打つ）"></label><button class="btn btn-main" id="pAdd">登録</button>'; // 12-05 司さん「候補も除けて登録で統一」
    h += '<div id="pCand"></div><p class="err" id="pErr"></p>';
    // A20 §3：外した人の打った点は保存するまで見せ続ける（押し直せば戻る）
    const out = Object.keys(p.carry || {}).filter((m) => !p.seats.includes(m));
    h = mbHtml() + h + pElseHtml(p, elseAt); // 12-11 司さん（絵・赤丸）：［名簿を直す］は頭の下の右に小さく
    h += '<div id="pFoot"><button class="btn btn-main" id="pGo"' + (p.seats.length === n && !(p.nx && nextH.busy) ? '' : ' disabled') + '>' + (lw ? esc(lwLab(p.tid)) + 'を' : '') + 'この' + n + '人で' + (p.only ? '決める' : '始める') + '</button>' +
      (!p.only && nonL(tOf(p.tid)) ? '<p class="r-hint" id="pOnly">この半荘だけ</p>' : '') + (out.length ? '<p class="r-hint" id="pOut">外した人：' + out.map((m) => esc(nameOf(m)) + ' ' + esc(p.carry[m])).join('・') + '</p>' : '') + '</div>';
    el.innerHTML = h;
    wirePick();
  }
  // NEXT2 §6：リーグの日は、他の卓の今の席（baseSeats）に居る人を選んだら赤い1行（保存は止めない＝入れ替えは1卓ずつ直すので途中で一時重なる）
  function elseMap(p) { // 人 → その人が今座っている他の卓の名（リーグの日だけ・日の卓の順で最初に見つけた卓）
    const mp = new Map(), pt = p && tOf(p.tid);
    if (!LG || !pt || !lgDay(pt)) return mp;
    const mine = tableChain(st, pt.table_id)[0];
    for (const t of dayHeads(pt.session_id)) {
      if (t.table_id === mine || stopT(t)) continue; // STOPTAKU：やめた卓の席は数えない（「卓2」の札を出さない）
      const lt = chainLast(t), k = lt && lt.rules && Number.isInteger(lt.rules.players) ? lt.rules.players : 0;
      const b = k ? baseSeats(st, t.table_id, k).seats : null;
      if (b) for (const m of b) if (!mp.has(m)) mp.set(m, t.label || '卓');
    }
    return mp;
  }
  /* LGTAKUWAKE（12-11 司さん「同じ画面で卓1と卓2その他も選べるように・卓1おしてから人を選んで卓2おして…変えたときは卓1おして変えたい人を押したら外す」）
   *   リーグの日の人を選ぶ頁＝上に［卓1］［卓2］…（日の卓・何卓でも）。押した卓に人を入れる。その卓の人を押す＝外す。他の卓の人を押す＝この卓へ移す（1行で知らせる）。札には入っている卓の印 */
  const lwOn = (p) => { const t = p && tOf(p.tid); return !!(t && !p.only && p.lwOk && ((LG && lgDay(t) && isL()) || (p.lwSwap && !lgDay(t)))); }; /* LGSWAP 2本目：ふつうの部屋は［人を替える］（lwSwap）の時だけ1枚の頁 */ /* 設計前 taiketsu 止め1・2：1枚の頁は L の人だけ・打った点を持たない道（次の対局へ／人を決める／席が決まらない始め＝lwOk）だけ。［人を替える］・ルール替え・消した人・選び直し・L でない人は今までの卓ごとの頁 */
  /* LGSWAP（mahjong-lgswap-sadame v2・12-13 司さん「全部メンバーを直せるようにしろや」）：1枚の卓分けでは人数が3人⇔4人で替わってよい。
   *   人数が替わる卓＝同じ鎖の table_rules（続きの卓・回戦と半荘はそのまま）＋続きの卓に table_seats。卓を消す（table_edit voided）・卓を足すは使わない */
  const LW_MIN = 3, LW_MAX = 4;
  function lwRule(t, k) { // 新しい人数のルール＝①その日の他の卓で同じ人数のルール ②日／リーグのルールの同じ人数 ③今の卓のルールの人数だけ替える（途中の人数替えと同じ swapPlayers）
    const cp = (r) => JSON.parse(JSON.stringify(r));
    // 止め4：①は替える前の写しの他の卓で同じ人数の卓が全部同じルールの時だけ（4人と4人3打ち・別のレートが混ざる時は②へ）
    const os = dayHeads(t.session_id).map(chainLast).filter((x) => x && x.table_id !== t.table_id && x.rules && x.rules.players === k);
    if (os.length && os.every((x) => cn(x.rules) === cn(os[0].rules))) return cp(os[0].rules);
    if (!lgDay(t)) { const m = ruleMem && ruleMem !== 'loading' ? ruleMem.memory[k === 3 ? '3' : '4'] : null; const r = swapPlayers(t.rules, k, m && typeof m === 'object' ? m : null); delete r.yon3; return r; } // S2-1（c）：ふつうの部屋＝A20 の途中の人数替えと同じ（その人の覚え・無ければ既定）。読めない／読み中は lwGoAll が送らない
    const d = dayOf(t.session_id), lg = lgInfo && lgInfo.league;
    for (const c of k === 3 ? ['3'] : ['4', '4y']) { const r = [d && d.rules, d && d.rules_alt, d && d.rules_alt2, lg && lg.rules, lg && lg.rules_alt, lg && lg.rules_alt2].find((x) => x && comboOf(x) === c); if (r) return cp(r); }
    const r = swapPlayers(t.rules, k, null); if (k === 3) delete r.yon3; return r;
  }
  const cp0 = (r) => JSON.parse(JSON.stringify(r));
  // STOPTAKU 付ける1：人を0にした卓のうち、鎖に取り消していない半荘が在るか鎖の最後の席が空でない・まだやめていない卓＝table_edit stopped（組の頭）
  const lwStopOps = (p) => p.lwT.filter((x) => !(p.lw[x.tid] || []).length).map((x) => tOf(x.tid)).filter((t) => t && !stopT(t) && ((t.seats || []).length || tableChain(st, t.table_id).some((c) => st.hanchans.some((h) => h.table_id === c && !h.voided)))).map((t) => ({ op: 'table_edit', table_id: t.table_id, stopped: true }));
  function lwOps(p, nx) { // 人を入れた卓（3人か4人）ごとに：人数が違えば table_rules→続きの卓／nx は table_next／席が違えば table_seats。続きの卓の id は頁ごとに1回（押し直しは同じ id＝同じ op_id）
    const ops = lwStopOps(p); p.lwNid = p.lwNid || {}; // STOPTAKU 付ける2：他に送る物が0でも印だけの組を送る（呼ぶ側は ops.length で見る）
    for (const x of p.lwT) {
      const ms = p.lw[x.tid] || []; if (ms.length < LW_MIN) continue;
      const t = tOf(x.tid); if (!t || !t.rules) continue;
      const st0 = stopT(t); // STOPTAKU 付ける3：やめた卓に人を入れた＝同じ席でも table_seats を送る（倉庫が印を外す）
      let to = t.table_id, cut = false;
      const nid = p.lwNid[t.table_id] || (p.lwNid[t.table_id] = uuid());
      const same = ms.length === t.rules.players;
      if (same && !nx && cn(t.seats || []) === cn(ms) && !st0) continue;
      // 止め3：人数が同じでも先に同じルールの table_rules（倉庫も lib も「鎖の最後でない＝conflict next」を先に見て、同じルールなら何も作らず ok）＝他の端末が先に区切った卓へ黙って席を書かない
      // CI l2 L9/L12：［次の対局へ］（nx）で人数が同じ卓は今まで通りの nextOps＝[table_next, table_seats（替えた卓だけ）]・table_rules は送らない（table_next が倉庫で「鎖の最後でない＝conflict next」を先に見る）
      if (same && nx) { const no = nextOps(t, p.lwNx.at[x.tid] ?? curKai(st, t.table_id) + 1, ms.slice()); if (st0 && !no.some((o) => o.op === 'table_seats')) no.push({ op: 'table_seats', table_id: t.table_id, seats: ms.slice() }); ops.push(...no); continue; }
      ops.push({ op: 'table_rules', table_id: t.table_id, new_table_id: nid, rules: same ? cp0(t.rules) : lwRule(t, ms.length) });
      if (!same) { to = nid; cut = true; }
      if (nx) ops.push({ op: 'table_next', table_id: to, kai: p.lwNx.at[x.tid] ?? curKai(st, t.table_id) + 1 });
      if (cut || st0 || cn(t.seats || []) !== cn(ms)) ops.push({ op: 'table_seats', table_id: to, seats: ms.slice() });
    }
    return ops;
  }
  const lwH = { busy: false, msg: null, p: null, words: { closed: 'この部屋は終わりました（終えています）。人は替えられません。', upload: 'この端末の点をまだ部屋に入れていません。入れてから、もう一度押してください。', offline: '電波がつながってから、もう一度［対局を始める］を押してください。' } }; // LGSWAP：人数が替わる卓が在る時の直送（table_rules は並びに積まない）
  const lwLab = (tid) => { const t = st.tables.find((x) => x.table_id === tid); const hd = t && st.tables.find((x) => x.table_id === tableChain(st, tid)[0]); return (hd && hd.label) || (t && t.label) || '卓'; };
  function lwInit(p) {
    const pt = tOf(p.tid); if (p.tid !== pt.table_id) p.tid = pt.table_id;
    if (!p.lw) { p.lw = {}; p.lwK = {}; if (p.nx) p.lwNx = { kai: p.nx.kai, at: {} }; } // 2回戦から：卓を替えても「次の回戦」の頁のまま（lwTo は卓ごとの nx を入れ替える）
    p.lwT = [];
    for (const t of dayHeads(pt.session_id)) {
      const lt = chainLast(t), k = lt && lt.rules && Number.isInteger(lt.rules.players) ? lt.rules.players : 0;
      if (!k) continue;
      p.lwT.push({ tid: lt.table_id, k }); if (p.lwNx && !(lt.table_id in p.lwNx.at)) p.lwNx.at[lt.table_id] = lt.table_id === p.tid && p.nx ? p.nx.kai : curKai(st, lt.table_id) + 1; /* 設計前 taiketsu 止め4：次の回戦の番号は開いた時に卓ごとに止める（他の端末が先に進めたら conflict＝二重に進めない） */
      if (lt.table_id === p.tid) { p.lw[lt.table_id] = p.seats; continue; }
      if (!p.lw[lt.table_id]) { const b = stopT(lt) ? [] : baseSeats(st, t.table_id, k).seats; // STOPTAKU：やめた卓は空（古い席を下書きに入れない）
        p.lw[lt.table_id] = (b || []).filter(actOf).slice(0, k); }
    }
  }
  function lwAt(p) { const mp = new Map(); for (const { tid } of p.lwT) for (const m of p.lw[tid] || []) if (!mp.has(m)) mp.set(m, lwLab(tid)); for (const m of p.seats) mp.set(m, lwLab(p.tid)); return mp; }
  function renderLw(p) {
    const act = st.members.filter((m) => m.active), at = lwAt(p), hist = histNames(true), W = Math.max(...p.lwT.map((x) => Math.max(x.k, (p.lw[x.tid] || []).length)));
    let h = '<ul class="r-lw-list" id="pLwList">' + p.lwT.map(({ tid, k: k0 }) => { const ms = p.lw[tid] || [], on = tid === p.tid, k = Math.max(k0, ms.length); let c = ''; for (let i = 0; i < W; i++) c += i >= k ? '<i class="r-lw-none"></i>' : ms[i] ? '<button type="button" class="r-lw-slot" data-lwout="' + esc(ms[i]) + '" data-from="' + esc(tid) + '" title="' + esc(nameOf(ms[i])) + '"><span>' + esc(nameOf(ms[i])) + '</span></button>' : '<button type="button" class="r-lw-slot r-lw-empty" data-ptk="' + esc(tid) + '" aria-label="' + esc(lwLab(tid)) + 'を選ぶ"></button>'; return '<li class="r-lw-row" style="--lw-w:' + W + '"' + (on ? ' aria-current="true"' : '') + '><button type="button" class="r-tk" data-ptk="' + esc(tid) + '" aria-pressed="' + on + '">' + esc(lwLab(tid)) + (ms.length >= LW_MIN && ms.length !== k0 ? '<small class="r-lw-n">' + ms.length + '人</small>' : '') + '</button>' + c + '</li>'; }).join('') + '</ul>';
    h += '<div id="pBase">' + (act.some((m) => !at.has(m.member_id)) || hist.length ? '<p class="sec">名簿</p>' : '') /* 12-11 全員が卓に着いたら空の「名簿」見出しを出さない */ + (act.length ? '<div class="chips r-lw-chips" id="pPool">' + act.filter((m) => !at.has(m.member_id)).map((m) => '<button data-pick="' + esc(m.member_id) + '" aria-pressed="false">' + N5(m.name) + '</button>').join('') + '</div>' : '');
    if (hist.length) h += '<div class="chips r-hist-chips">' + hist.map((nm) => '<button data-hist="' + esc(nm) + '">' + N5(nm) + '</button>').join('') + '</div>';
    h += '</div><div class="r-lw-low"><p class="err" id="pErr"></p><p class="sec">新しい人</p><label class="r-in"><span>名前</span><input id="pNew" maxlength="20" autocomplete="off" placeholder="（打つ）"></label><button class="btn btn-main" id="pAdd">登録</button><div id="pCand"></div>';
    const short = lwShort(p); // LGTAKUWAKE v5（12-11 13:30 司さん「卓ごとの始めるのけて…青丸のとこに対局を始めるボタン」）：人を入れた卓が全部埋まったら1つの［対局を始める］（空の卓は数えない）・13:55 司さん「いちいちそんな警告いらん」＝訳の字は出さず灰色だけ
    h = mbHtml() + h; h += '<div class="r-lw-start"><button type="button" class="btn btn-main" id="pLwGo"' + (short ? ' disabled' : '') + '>対局を始める</button></div></div><div id="pFoot" hidden><button id="pGo"' + (p.seats.length === p.n ? '' : ' disabled') + '></button></div>';
    el.innerHTML = h; wirePick();
    lwFit();
    el.querySelectorAll('[data-lwout]').forEach((b) => { b.onclick = () => { const a = picking.lw[b.dataset.from]; if (a && a.includes(b.dataset.lwout)) a.splice(a.indexOf(b.dataset.lwout), 1); renderPick(); }; });
    el.querySelector('#pLwGo').onclick = lwGoAll;
  }
  // 始められない訳（無ければ null）：人を入れた卓が1つも無い／人を入れたのに足りない卓（「卓3があと1人」）
  // その卓の今の回戦に取り消していない半荘が在り・点がまだの半荘が無い（nextCan と同じ数え）
  function lwKaiDone(tid) { const t = tOf(tid); if (!t) return false; const rs = rounds(st, tid), cur = rs[rs.length - 1]; return !!cur && cur.hanchanIds.some((id) => { const h = st.hanchans.find((x) => x.hanchan_id === id); return h && !h.voided; }) && !chainOpen(t); }
  function lwShort(p) {
    if (p.lwNx) { const yet = p.lwT.filter((x) => (p.lw[x.tid] || []).length && !lwKaiDone(x.tid)); /* 設計前 taiketsu 止め3：人を入れた卓だけ数える（空の卓・取り消しだけの卓で全部止めない） */ if (yet.length) return yet.map((x) => lwLab(x.tid) + 'の' + curKai(st, x.tid) + '回戦').join('・') + 'の点がまだです'; }
    const used = p.lwT.filter((x) => (p.lw[x.tid] || []).length);
    if (!used.length) return '卓を押して人を入れてください';
    const need = (x) => p.lwSwap ? Math.min(x.k, LW_MIN) : x.k; /* 本番前 taiketsu 止め1：人数を替えてよいのは［人を替える］から開いた時だけ・始め／人を決める／次の対局へは今まで通り満員 */ const lack = used.filter((x) => p.lw[x.tid].length < need(x));
    return lack.length ? lack.map((x) => lwLab(x.tid) + 'があと' + (need(x) - p.lw[x.tid].length) + '人').join('・') : null;
  }
  // ［対局を始める］（v5・仮＝OK の後に定めと taiketsu）：人を入れた卓を全部始める。
  //   L の人＝埋まった全卓の席を1回の送りで卓の席へ（替えた卓だけ）→ 卓の頁（各卓は［n回目の点を入れる］でその席が出る＝nextSeats）。どの卓を選んでいたかで飛ぶ先を変えない
  //   L でない人＝卓の席は送れない（D2 §3 止め1）＝選んでいる卓だけ今までの［始める］（点の頁へ）・ほかの卓も埋めていたら字で止める
  // S2-1：ふつうの部屋で人数が替わる卓が在る時の覚えの待ち（読み中／読めない＝字・送らない）。リーグの日・人数が同じだけ＝null
  function lwMemWait(p) {
    const ch = p.lwT.filter((x) => { const t = tOf(x.tid), ms = p.lw[x.tid] || []; return t && t.rules && !lgDay(t) && ms.length >= LW_MIN && ms.length !== t.rules.players; });
    if (!ch.length) return null;
    if (ruleMem === null || ruleMem === 'loading') { if (ruleMem === null) loadRuleMem(); return '前のルールを読んでいます。少し待ってもう一度押してください。'; }
    if (ch.some((x) => ruleMem.memory[(p.lw[x.tid] || []).length === 3 ? '3' : '4'] === 'bad')) { loadRuleMem(); return '前のルールが読めません。電波を確かめてもう一度押してください。'; }
    return null;
  }
  // S2-2：ふつうの部屋で席を替えた卓（送った table_seats）＝[鎖の最後の id, 席]（端末の中だけ・半荘が増えたら使わない）
  //   席を送った卓に加え、送らなくても前の半荘の席と違う卓も（t.seats と同じ＝送りは無いが、前の半荘は［n回目］の［人を替える］で別の人だった時）
  const lwLast = (tid) => { const ch = tableChain(st, tid), hs = ch.flatMap((c) => st.hanchans.filter((h) => h.table_id === c && !h.voided)); return hs.length ? hs[hs.length - 1].seats : null; };
  const lwKeep = (p, ops) => { const out = []; for (const x of p.lwT) { const t = tOf(x.tid), ms = p.lw[x.tid] || []; if (!t || !t.rules || lgDay(t) || ms.length < LW_MIN) continue; const to = ms.length !== t.rules.players ? (p.lwNid || {})[t.table_id] : t.table_id; if (!to) continue; const ls = lwLast(t.table_id); if (ops.some((o) => o.op === 'table_seats' && o.table_id === to) || !ls || cn(ls) !== cn(ms)) out.push([to, ms.slice()]); } return out; };
  function lwGoAll() {
    const p = picking; if (!p || !p.lwT || lwShort(p)) return;
    if (p.lwNx) { lwNextAll(p); return; }
    const err = el.querySelector('#pErr'), full = p.lwT.filter((x) => (p.lw[x.tid] || []).length === x.k);
    if (!isL() && !p.lwSwap) {
      if (full.some((x) => x.tid !== p.tid)) { err.textContent = 'ほかの卓はその卓の端末で始めてください（この端末は' + lwLab(p.tid) + 'だけ始められます）'; return; }
      const g = el.querySelector('#pGo'); g.disabled = false; g.click(); return;
    }
    if (!p.lwSwap) { // 本番前 taiketsu 止め1：1回戦の始め・人を決める＝今まで通り並びに積む（電波なし・点の送り待ちでも始められる）。直送は［人を替える］だけ
      const ops0 = full.map((x) => ({ op: 'table_seats', table_id: x.tid, seats: p.lw[x.tid].slice() })).filter((o) => { const t = tOf(o.table_id); return t && cn(t.seats || []) !== cn(o.seats); });
      if (ops0.length) { const r = commit(ops0); if (!r.ok) { err.textContent = r.msg || '卓の席を残せませんでした。もう一度押してください。'; return; } }
      for (const x of full) { pickedK.add(x.tid); kumiDraft.delete(x.tid); seatDraft.delete(x.tid); }
      picking = null; toRoom(); return;
    }
    const memWait = lwMemWait(p); if (memWait) { err.textContent = memWait; return; } // S2-1：ふつうの部屋で人数が替わる卓が在る時、覚えが読めるまで送らない（既定へ黙って落とさない＝お金）
    const ops = lwOps(p, false);
    const keep = lwKeep(p, ops); // S2-2：押した端末の次の［n回目の点を入れる］は替えた席（ふつうの部屋・seatDraft）
    const done = () => { for (const x of full) { pickedK.add(x.tid); kumiDraft.delete(x.tid); seatDraft.delete(x.tid); } for (const id of Object.values(p.lwNid || {})) pickedK.add(id); picking = null; if (table) setTable(table); for (const [id, seats] of keep) seatDraft.set(id, { han: chainHan(id), seats }); toRoom(); };
    if (ops.length) { lwDirect(p, ops, done); return; } // LGSWAP：席を替える組はいつも直送（table_rules の門が要る）
    done();
  }
  // 2回戦から（v5・仮＝定めと taiketsu で叩く）：人を入れた卓を全部まとめて次の回戦へ＝1回の直送 [table_next ×卓, table_seats（替えた卓だけ）]。ok＝卓の頁・他の端末が先に進めた＝卓の頁＋字
  async function lwNextAll(p0) {
    const ops = lwOps(p0, true); // LGSWAP：人数が替わる卓は [table_rules, table_next（続きの卓）, table_seats（続きの卓）]
    if (!ops.length) return;
    await nextSend(p0, ops);
    if (!picking && table) setTable(table);
  }
  // LGSWAP：人数が替わる組の直送（1つの op_id・返りが切れたら同じ id）。ok＝卓の頁／他の端末が先に変えた（conflict）＝読み直して卓の頁＋字
  async function lwDirect(p0, ops, done) {
    const redraw = () => { if (page === 'pick' && picking === p0) { renderPick(); const e = el.querySelector('#pErr'); if (e) e.textContent = lwH.busy ? '送っています…' : lwH.msg || ''; } };
    const ok = await sendDirect(lwH, ops, redraw);
    if (picking !== p0) return;
    if (ok) { lwH.msg = null; done(); return; }
    if (lwH.lost) { lwH.lost = false; lwH.msg = null; picking = null; since = null; sync(); toRoom(); nextNote = '他の端末が先に卓を変えました。人は替えていません（替える時はもう一度押してください）。'; render(); }
  }
  function lwSeat(mid) { // 選んだ卓へすぐ入れる。満員の卓は押しても入れない（5人目は無い）。入れて満員になったら次の空いた卓を選ぶ
    const p = picking, s = p.seats;
    if (s.includes(mid)) { s.splice(s.indexOf(mid), 1); return true; }
    if (s.length >= (p.lwSwap ? LW_MAX : p.n)) return false; // LGSWAP：［人を替える］の時だけ3人の卓にも4人目を入れられる（同じ鎖で人数を替える）・他の道は今まで通り p.n まで（本番前 taiketsu 止め1）
    for (const tid of p.lwT.map((x) => x.tid)) { const o = p.lw[tid]; if (tid !== p.tid && o && o.includes(mid)) o.splice(o.indexOf(mid), 1); }
    s.push(mid);
    if (s.length >= p.n) { const i = p.lwT.findIndex((x) => x.tid === p.tid), nx = p.lwT.slice(i + 1).concat(p.lwT.slice(0, i)).find((x) => (p.lw[x.tid] || []).length < x.k); if (nx) { lwTo(nx.tid); return false; } }
    return true;
  }
  function lwTo(tid) {
    const p = picking, x = p.lwT.find((y) => y.tid === tid); if (!x || tid === p.tid) return;
    p.lwK[p.tid] = { carry: p.carry, tobiM: p.tobiM, yakiM: p.yakiM, nx: p.nx, reN: p.reN, reK: p.reK, seen0: p.seen0, kai0: p.kai0, fromRule: p.fromRule };
    const k = p.lwK[tid] || { carry: {}, tobiM: [], yakiM: [], nx: null, reN: false, reK: null, seen0: seenN(tid), kai0: curKai(st, tid), fromRule: false };
    Object.assign(p, k, { tid, n: x.k, seats: p.lw[tid] }); renderPick();
  }
  function pElseHtml(p, mp) {
    const say = p.seats.filter((m) => mp.has(m)).map((m) => esc(nameOf(m)) + 'さんは' + esc(mp.get(m)) + 'にいます');
    return say.length ? '<p class="r-check bad" id="pElse">' + say.join('。') + '</p>' : '';
  }
  // LGSEATMARK：他の端末が他の卓の人を決めた時（合図の読み直し）は、札の「卓n」と赤い1行だけを塗り直す（打ちかけの名前は消さない）
  function paintElse() {
    if (page !== 'pick' || !picking || picking.lw) return;
    const mp = elseMap(picking);
    for (const b of el.querySelectorAll('#pBase [data-pick]')) { const at = mp.get(b.dataset.pick); if (at) { if (b.dataset.at !== at) b.dataset.at = at; } else if (b.hasAttribute('data-at')) b.removeAttribute('data-at'); }
    const old = el.querySelector('#pElse'), html = pElseHtml(picking, mp);
    if (!html) { if (old) old.remove(); return; }
    const w = document.createElement('div'); w.innerHTML = html; const nw = w.firstChild;
    if (old) { if (old.textContent !== nw.textContent) old.replaceWith(nw); return; }
    const pe = el.querySelector('#pErr'); if (pe) pe.after(nw);
  }
  // 12-05 司さん「候補も除けて登録で統一」：打っている間は何も出さない。［登録］を押した名前（candKey）が名簿の人・消した人と同じ時だけ確かめを出す
  let candKey = null;
  function pRegister() {
    const inp = el.querySelector('#pNew'), typed = inp.value.trim(), key = nameKey(typed);
    el.querySelector('#pErr').textContent = '';
    if (!typed || !key) { el.querySelector('#pErr').textContent = '名前を入れてください。'; return; }
    const same = st.members.find((m) => m.active && m.name_key === key);
    if (same || sameKey(st, key, null)) { candKey = key; drawCand(); return; }
    candKey = null;
    const r = addMember(typed);
    if (r.err) { el.querySelector('#pErr').textContent = r.err; return; }
    pickDone(r.mid || r.dup);
  }
  function drawCand() {
    const inp = el.querySelector('#pNew');
    const typed = inp.value.trim(), key = nameKey(typed);
    el.querySelector('#pErr').textContent = '';
    const box = el.querySelector('#pCand');
    if (!typed || key !== candKey) { box.innerHTML = ''; return; }
    const act = st.members.filter((m) => m.active);
    const same = act.find((m) => m.name_key === key);
    const gone = same ? null : sameKey(st, key, null); // 3x（12-02 司さん「名前は入っとるやつで判断しろ」）：名簿から消した人と同じ名前＝同じ人か訊く（新しい人で足すと同じ名前が2人になる）
    if (backH.key !== key) { backH.key = key; backH.msg = null; }
    if (gone) {
      const s = memberStats(gone.member_id);
      box.innerHTML = '<div class="r-red"><b>' + esc(gone.name) + 'さんは前に名簿から消した人です。同じ人ですか？</b><span>半荘 ' + s.count + '回' + (s.last ? '・最後は ' + md(s.last) : '') + '</span></div>' +
        '<button class="btn btn-main" id="pBack" data-m="' + esc(gone.member_id) + '"' + (backH.busy ? ' disabled' : '') + '>同じ人（' + esc(gone.name) + 'を戻して入れる）</button>' +
        '<button class="btn btn-line" id="pOther" data-n="' + esc(gone.name) + '">別の人（名前を変えて登録 例：' + esc(gone.name) + '2）</button>' +
        (backH.msg ? '<p class="err" id="pBackErr">' + esc(backH.msg) + '</p>' : '');
    } else if (same) { // 12-11 14:00 司さん「既に同じ名前がありますとか出すんやないんか」＝名簿にいる名前の［登録］は入力の下に赤1行だけ・何も足さない・席も替えない（同じ人として黙って入れない）
      box.innerHTML = '<p class="err" id="pDup">' + esc(same.name) + 'はもう名簿にあります</p>';
    }
    wireCand();
  }
  function rememberName(nm) { namesAdd(uid, nm); }
  /* 3x R3（3x_sadame v2）：消した人を戻す＝並び（outbox）に積まず mj_write へ直に（名簿の［戻す］mbSend と同じ門）・倉庫が ok で写しにも当たった時だけ true＝その後で席に入れる */
  async function sendDirect(H, ops, redraw) {
    if (H.busy || dead) return false;
    const say = (m) => { H.msg = m; redraw(); return false; };
    if (stopped) return say('今は書き込めません（上の帯を見てください）。');
    if (writeBlocked()) return say((H.words && H.words.closed) || 'この部屋は終わりました（終えています）。名簿は直せません。');
    if (heldInfo(outbox)) return say('止まっている書き込みがあります。先にそちらを片付けてください。');
    flushMerge(true, true);
    if (outbox.length && offline() && H.words && H.words.offline) return say(H.words.offline); // NEXTOFF 止め1：電波なしで並びが残る時は「送っています」ではなく電波の字（kick は電波なしでは送らない）
    if (outbox.length) { kick(); return say('前に入れた点を送っています。送れたら、もう一度押してください。'); }
    if (st.needs_upload) return say((H.words && H.words.upload) || 'この端末の点をまだ部屋に入れていません。入れてから戻してください。');
    if (offline() && H.words && H.words.offline) return say(H.words.offline); // NEXTOFF
    if (offline()) return say('電波がつながってから戻せます。');
    if (lane) { H.busy = true; say(LANE_WAIT); const ok = await laneFree(); H.busy = false; if (dead) return false; if (!ok) return say('読み込み中です。少し待ってもう一度押してください。'); H.msg = null; return sendDirect(H, ops, redraw); }
    const k = JSON.stringify(ops);
    if (!H.p || H.p.k !== k) H.p = { k, op_id: uuid() }; // 返りが切れた後の押し直しは同じ op_id（倉庫は made 0）
    lane = true; H.busy = true; H.msg = null; redraw();
    let res;
    try { res = await rpcRaw('mj_write', { p_room_id: rid, p_op_id: H.p.op_id, p_ops: ops }, uid); }
    catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
    lane = false; H.busy = false;
    if (dead) return false;
    const d = res && res.data, s = outboxStep(res);
    if (s.kind !== 'retry') H.p = null;
    if (s.kind === 'done') {
      aizuOut(d);
      const a = applyOps(st, ops, aopts({ direct: true, role: room.role }));
      if (a.ok) { st = a.state; keep(KEYR, st); }
      sync();
      if (!a.ok) { redraw(); return false; } // 写しに当たらない＝席に入れない（読み直しで合わせる）
      return true;
    }
    if (s.kind === 'login') { loginStop(s.err); return false; }
    if (s.kind === 'reload') { goneStop(); return false; }
    if (s.kind === 'closed') { roomInfo({ closed: true }); render(); return false; }
    if (s.kind === 'retry') return say('送れませんでした。電波を確かめてもう一度押してください。');
    if (['dup', 'left', 'mj_role'].includes(s.err)) sync();
    if (ops.some((o) => o.op === 'table_next')) { // 5w §3：他の端末が先に押した（conflict）＝since=null で読み直す（'same' で古い写しのまま回らない・table_rules の conflict と同じ）
      if (s.kind === 'conflict') { since = null; sync(); H.lost = true; return false; }
      if (s.err === 'settled') return say('この日は終わっています。次の対局へは進めません。');
      if (s.err === 'bad' && s.at === 'kai') { since = null; sync(); return say('点を入れていない半荘があるか、この回戦にまだ半荘がありません。入れてから押してください。'); }
    }
    if (H === lwH && s.kind === 'conflict') { since = null; sync(); H.lost = true; return false; } // LGSWAP 止め3：他の端末が先に卓を区切った＝読み直して卓の頁＋字（席は書いていない）
    if (H === lwH && s.err === 'settled') return say('この日は締めました。人は替えられません。');
    return say(meiboErr({ err: s.err }) || errText({ err: s.err, what: s.what, at: s.at }, 'write'));
  }
  const restoreOps = (mid) => [{ op: 'member_active', member_id: mid, active: true }];
  function addMember(nm) {
    const r = commit([{ op: 'member_add', member_id: uuid(), name: nm }]);
    if (!r.ok && r.err === 'dup') return { dup: r.member_id };
    if (!r.ok) return { err: r.msg || '名前は1〜20字です。' };
    rememberName(nm);
    return { mid: st.members[st.members.length - 1].member_id };
  }
  function seat(mid) {
    if (picking.lw) return lwSeat(mid);
    const s = picking.seats, n = picking.n;
    if (s.includes(mid)) s.splice(s.indexOf(mid), 1);
    else if (s.length < n) s.push(mid);
    else { el.querySelector('#pErr').textContent = 'もう' + n + '人です。外す人を先に押してください。'; return false; }
    return true;
  }
  function pickDone(mid) { const full = !!(mid && !picking.seats.includes(mid) && !seat(mid) && !(picking.lw && lwAt(picking).has(mid))); renderPick(); if (full) el.querySelector('#pErr').textContent = 'もう' + picking.n + '人です。外す人を先に押してください。'; } // 12-02：足した人が入らない時は字を残す（描き直しで消えていた＝黙って入らない）

  // D2 止め2：人を選ぶ所は開いた時の卓に結ぶ（tid・n）
  const pickOf = (o) => ({ seen0: seenN(table.table_id), kai0: curKai(st, table.table_id), ...o, tid: table.table_id, n }); // 4n v3 (1)：新しい回を打ち始めた最初の時（選ぶ頁を開いた時）の鎖の回の数
  // NINZUU-KAE v1.1 §1：組（4人・3人・4人3打ち＝comboOf）が前に半荘が入った卓（P）と違い、まだ半荘0本の卓（T＝鎖の最後）は、点の前に人を選ぶ頁を必ず通す
  const liveIn = (tid) => st.hanchans.some((h) => h.table_id === tid && !h.voided);
  function kumiPrev(t) { const ch = tableChain(st, t.table_id); for (let j = ch.indexOf(t.table_id) - 1; j >= 0; j--) if (liveIn(ch[j])) return st.tables.find((x) => x.table_id === ch[j]) || null; return null; } // P＝T より前で取り消していない半荘が最後に入った卓（1つ前の卓ではない・止め1）
  function needPick(t) { if (!t || liveIn(t.table_id)) return false; const p = kumiPrev(t); return !!(p && comboOf(p.rules) !== comboOf(t.rules)); }
  const chainOpen = (t) => { const ch = tableChain(st, t.table_id); return st.hanchans.some((h) => ch.includes(h.table_id) && !h.voided && h.cells.some((v) => v === null)); };
  const pickedK = new Set(); // §3：この端末で人を選んだ卓（［始める］で付ける・端末の中だけ）
  function kumiPick(t, o) { const ls = lastSeats(), p = kumiPrev(t), d = kumiDraft.get(t.table_id), tS = (tOf(t.table_id) || t).seats; const ch = tableChain(st, t.table_id), pv = st.tables.find((x) => x.table_id === ch[ch.indexOf(t.table_id) - 1]), cp = !!(pv && Array.isArray(pv.seats) && Array.isArray(tS) && pv.seats.length === tS.length && pv.seats.every((m, i) => tS[i] === m)); const tOk = !cp && Array.isArray(tS) && tS.length === t.rules.players && tS.every(actOf); /* 12-02 本番前 taiketsu 止め：ルール替えで前の卓から写しただけの席（並びまで同じ）は［始める］で送った席ではない＝前の半荘の席を先に */ picking = pickOf({ seats: (d ? d.filter(actOf) : tOk ? tS : ls || (p && p.seats) || []).slice(), carry: {}, tobiM: [], yakiM: [], reN: true, reK: 'new', lab: playersLabel(t.rules), fromRule: !!(o && o.fromRule) }); page = 'pick'; render(); } /* NINZUU-START（12-11 司さん）：ルールを変えた直後に開いた選ぶ頁（fromRule）は［始める］で卓の頁へ戻す＝点の頁は［n回目の点を入れる］を押した時だけ */
  function lastSeats() {
    const ch = tableChain(st, table.table_id);
    const hs = ch.flatMap((tid) => st.hanchans.filter((x) => x.table_id === tid && !x.voided));
    return hs.length ? hs[hs.length - 1].seats.slice() : null;
  }
  // E1 §6：保存の形 tobi_to = {"r":[並べた重ならない席]}。昔の鍵の形（テスト線だけ）は押していない扱い
  const tobiROf = (t) => (t && Array.isArray(t.r) ? t.r.filter((x) => Number.isInteger(x)) : []);
  const tobiRSorted = (a) => [...new Set(a)].sort((x, y) => x - y);
  // A29 §5：やきとりの印を人で運ぶ（席の並びが替わっても同じ人に付ける・居ない人は落とす）
  const yakiMove = (r, from, to) => tobiRSorted(r.map((i) => to.indexOf(from[i])).filter((i) => i >= 0));
  // 3m F6：［n回目の点を入れる］の n は押して開く回＝鎖に開いている回（点がまだの席が在る）が在ればその回（startEntry と同じ選び）
  function addNo(v) {
    if (!table) return v.nextNo;
    const ch = tableChain(st, table.table_id), op = st.hanchans.find((h) => ch.includes(h.table_id) && !h.voided && h.cells.some((x) => x === null));
    const r = op ? v.rows.find((y) => y.hanchan_id === op.hanchan_id) : null;
    return r ? r.no : v.nextNo;
  }
  function startEntry(hid) {
    dupNote = null; // DUPVOID §1：点の頁を開いたら帯を消す
    // E2 §3：鎖に開いている回（取り消していない・点がまだの席が在る）が在れば、新しい回でなくその回を開く（鎖に1つだけ）
    if (!hid && table) { const ch = tableChain(st, table.table_id); const op = st.hanchans.find((h) => ch.includes(h.table_id) && !h.voided && h.cells.some((v) => v === null)); if (op) hid = op.hanchan_id; }
    if (hid) {
      const x = st.hanchans.find((y) => y.hanchan_id === hid);
      // C4 §5a：番号は鎖の通し番号・数えはその回の卓のルール（直す書きはその回の卓のまま＝運ばない）
      const xr = chainView(st, table.table_id).rows.find((y) => y.hanchan_id === hid);
      const xt = st.tables.find((y) => y.table_id === x.table_id);
      entry = { hanchan_id: hid, tid: x.table_id, K: comboOf(xt ? xt.rules : R), no: xr ? (xr.no ?? xr.vno) : x.no, R: xt ? xt.rules : R, seats: x.seats.slice(), cells: x.cells.map((v) => (v === null ? '' : boxNum(Number(v)))), lost: String(x.lost || 0), marks: x.cells.includes(null) ? [] : orderCovered(xt ? xt.rules : R, x.cells, x.ton_order, Object.prototype.hasOwnProperty.call(x, 'order_cells') ? x.order_cells : null) ? marksFromOrder(xt ? xt.rules : R, x.cells, orderIdx(x)) : [], voided: x.voided, tobiR: tobiROf(x.tobi_to), yakiR: yakiR(x).slice(), // A13：前の並びから同じ点の人の［上家］の印を戻す（§6＝覆っていない新しい同点なら印は空＝押し直し・行ごと）
        // 開いた時の値と版（2d §3「edit の entry の版は今のまま」＝読み直しで写しが替わっても、ぶつかれば conflict で止める）
        orig: { cells: x.cells.slice(), cell_ver: x.cell_ver.slice(), lost: x.lost, version: x.version, ton_order: x.ton_order, order_version: x.order_version, order_cells: Object.prototype.hasOwnProperty.call(x, 'order_cells') ? x.order_cells : null, tobiR: tobiROf(x.tobi_to), tobi_version: x.tobi_version, yakiR: yakiR(x).slice(), yaki_version: yakiV(x) } };
    } else {
      // L A23：リーグの日は nextSeats（卓の席が正しければそれ・空なら前の半荘・他の卓と重なる・外した人入り＝null＝選ぶ）。ふつうの部屋は今まで通り
      const lgT = lgDay(table), ls = lastSeats();
      { // 8b §1-7：前の回か卓の席に消した人が居れば点の頁へ行かず人を選ぶ（preSeats・nextSeats より前）
        const tS = (tOf(table.table_id) || table).seats, tA = Array.isArray(tS) && tS.length ? tS : null;
        const base = lgT ? tA || ls : ls || tA;
        if (Array.isArray(base) && base.some((m) => !actOf(m))) { picking = pickOf({ seats: base.filter(actOf), carry: {}, tobiM: [], yakiM: [], offB: base.filter((m) => !actOf(m)).map(nameOf) }); page = 'pick'; render(); return; }
      }
      if (!lgT && needPick(table) && !pickedK.has(table.table_id)) { kumiPick(table); return; } // NINZUU-KAE §3：組が替わった卓の1本目は、この端末で選ぶまで点の頁へ行かない（席の数が合っていても）
      const tK = (tOf(table.table_id) || table).seats, kSeats = pickedK.has(table.table_id) && !liveIn(table.table_id) && Array.isArray(tK) && tK.length === n ? tK.slice() : null; // 12-02 本番前 taiketsu 止め：選ぶ頁で［始める］の後（印）は、この卓にまだ半荘が無ければ選んだ卓の席（前の半荘の席より先）
      const sd = lgT ? null : seatDraft.get(table.table_id), dS = sd && sd.han === chainHan(table.table_id) && sd.seats.every(actOf) ? sd.seats.slice() : null; // 12-07 SIM R3：戻る前に選んだ席（半荘が増えた・消した人が居る時は使わない）
      if (sd && !dS) seatDraft.delete(table.table_id);
      const seats = lgT ? nextSeats(st, table.table_id, n, { league: true }) || (ls && ls.length !== n ? ls : null) : dS || kSeats || ls || preSeats(); // 半荘が在れば前の席・無ければ前もって決めた卓の人（A20 の人数違いはリーグの日も選び直しの帯）
      if (!seats) { picking = pickOf({ seats: [], lwOk: true }); page = 'pick'; render(); return; }
      if (seats.length !== n) { picking = pickOf({ seats, carry: {}, tobiM: [], yakiM: [], reN: true }); page = 'pick'; render(); return; } // A20 §1-2・§3：前の回と人数が違う＝打つ人を選び直す
      entry = { seats, tid: table.table_id, K: comboOf(R), no: chainView(st, table.table_id).nextNo, R, cells: new Array(n).fill(''), lost: '0', marks: [], tobiR: [], yakiR: [], seen0: seenN(table.table_id), kai0: curKai(st, table.table_id) }; // 4n 止め1：seen_n は開いた時の鎖の回の数 ／ D2 止め2：保存は開いた時の卓へ
    }
    page = 'edit'; render();
  }
  // その回の卓のルール（C4 §5a：前の回は前の卓のルールで数える・新しい回は鎖の最後の卓）
  // A20 §4・§9 任意1：新しい回は描く時・押す時に毎回、結んだ卓の今の鎖の最後を引く（entry.tid・no も付いて行く）。直す回は今まで通りその回の卓
  function eFollow() {
    const e = entry;
    if (!e || e.hanchan_id) return null;
    const t = tOf(e.tid);
    if (t) { e.tid = t.table_id; e.no = chainView(st, t.table_id).nextNo; }
    return t;
  }
  const eRules = () => { const t = eFollow(); const R1 = (t && t.rules) || (entry && entry.R) || R; return { R: R1, n: R1.players, kieru: R1.kyotaku_end === 'kieru' }; };
  const needReN = () => { const t = eFollow(); return !!(t && (t.rules.players !== entry.seats.length || (entry.K && comboOf(t.rules) !== entry.K))); }; // NINZUU-KAE §4：組が開いた時（entry.K）と違えば選び直す（読み直しと［保存］で同じ判じ）
  // A20 §3：人数が替わった＝打つ人を選び直す（点は人ごとに残す・［飛び賞］の印も人に付ける）。呼ぶ前に readCells（edit の頁の時）
  function reNPick() {
    const e = entry, t = eFollow();
    const carry = { ...(e.carry || {}) };
    e.seats.forEach((m, i) => { if (String(e.cells[i]).trim() !== '') carry[m] = e.cells[i]; else delete carry[m]; });
    picking = { seats: e.seats.slice(), tid: t.table_id, n: t.rules.players, carry, tobiM: e.tobiR.map((i) => e.seats[i]), yakiM: e.yakiR.map((i) => e.seats[i]), reN: true, reK: t.rules.players === e.seats.length ? 'kae' : null, lab: playersLabel(t.rules), seen0: e.seen0, kai0: e.kai0 }; // 4n v3 (2) // NINZUU-KAE §4：人数が同じで組だけ替わった時は組の字
    entry = null; page = 'pick'; render();
  }
  // 8b §1-7 v1 止め3：新しい回の点の頁で［入れる］の時に消した人が居る＝積まずに人を選ぶ（打った点は人ごとに carry）
  function offPick() {
    const e = entry, t = eFollow() || tOf(e.tid);
    const carry = { ...(e.carry || {}) };
    e.seats.forEach((m, i) => { if (String(e.cells[i]).trim() !== '') carry[m] = e.cells[i]; else delete carry[m]; });
    picking = { seats: e.seats.filter(actOf), tid: t.table_id, n: t.rules.players, carry, tobiM: e.tobiR.map((i) => e.seats[i]).filter(actOf), yakiM: e.yakiR.map((i) => e.seats[i]).filter(actOf), offB: e.seats.filter((m) => !actOf(m)).map(nameOf), seen0: e.seen0, kai0: e.kai0 }; // 4n v3 (2)
    entry = null; page = 'pick'; render();
  }
  // A20 §1-2：入力中の読み直し（sync の後）＝人数が違えば選び直し・同じ人数でルールが替わったら見えている数えを替える（送る卓と揃える）
  //   箱の形（［飛び賞］釦・［消えた供託］の欄）が同じなら描き直さず合計と［上家］の字だけ（打っている途中で鍵盤を閉じない）
  const eShape = () => String(tobiBtnOn()) + String(yakiBtnOn()) + String(eRules().kieru);
  function entryFollow() {
    if (page !== 'edit' || !entry || entry.hanchan_id) return;
    if (needReN()) { readCells(); reNPick(); return; }
    if (entry.shownR === cn(eRules().R)) return;
    if (eShape() !== entry.shownK) { readCells(); render(); return; }
    entry.shownR = cn(eRules().R); liveUpdate();
  }
  function liveCalc() {
    const e = entry;
    const { R, n, kieru } = eRules();
    const cells = e.cells.map(toInt);
    const lostRaw = kieru ? toInt(e.lost || '0') : 0;
    const lost = Number.isNaN(lostRaw) ? 0 : lostRaw;
    const want = R.start_pts * n - lost;
    const filled = cells.every((x) => !Number.isNaN(x));
    const got = cells.reduce((a, x) => a + (Number.isNaN(x) ? 0 : x), 0);
    // 残り（司さん 11-21 17:26「1人入れた時点で残りの点数も出して」）＝want − 入れた箱の和。数の箱が n−1 で空が1つなら、その箱に残りを薄く勧める
    const nums = cells.filter((x) => !Number.isNaN(x)).length;
    const empty = e.cells.map((v, i) => (String(v).trim() === '' ? i : -1)).filter((i) => i >= 0);
    const rest = want - got;
    const sug = nums === n - 1 && empty.length === 1 && rest % 100 === 0 && Math.abs(rest) <= CELL_MAX ? empty[0] : -1;
    return { want, got, filled, nums, rest, sug }; // E1：行の pt の字は消した（pt と順位は対局の一覧で出す）
  }
  function sumLine(c) {
    const W = c.want.toLocaleString('ja-JP');
    if (c.filled && c.got === c.want) return '<p class="r-check ok" id="eSum">✓ 素点の合計 ' + W + '</p>';
    if (c.filled) return '<p class="r-check bad" id="eSum">素点の合計 ' + boxNum(c.got) + '・' + W + ' より ' + Math.abs(c.got - c.want).toLocaleString('ja-JP') + (c.got > c.want ? ' 多い' : ' 少ない') + '</p>';
    return '<p class="r-check mada" id="eSum">素点の合計 ' + W + (c.nums ? '・残り ' + (c.rest < 0 ? '−' : '') + Math.abs(c.rest).toLocaleString('ja-JP') : '') + '</p>';
  }
  const sugText = (c, i) => (c.sug === i ? boxNum(c.rest) : '');
  function renderEdit() {
    const e = entry;
    if (needReN()) return reNPick(); // A20 §1-2
    const { n, kieru } = eRules();
    e.shownR = cn(eRules().R); e.shownK = eShape();
    bar({ back: rirekiBack ? '対局履歴' : '対局', onBack: toRoom, title: e.hanchan_id ? hanText(e.tid, e.hanchan_id, e.no) + 'の点を直す' : newText(e.tid, e.kai0) + 'の点を入れる' }); // 5w §5（v2.3 §1 止めA）
    let h = '';
    {
      const c = liveCalc();
      // A13（11-23 司さん）＝全員の行の点のすぐ左に、いつも［上家］（押したら色だけ変わる・番号は出さない）
      const lb = kamLabels(); // A13 v2 §1：描くたびに labels から（3w 12-02：字はいつも 上家・色だけ）
      // E1（A19 11-26 司さん）＝行は［名前］…［飛び賞］［上家］［点］・pt の字は消して点の箱を右端に。［飛び賞］は押した人がもらう（何人でも）
      // A29（絵 yakitori_e_v4）＝やきとりを使う卓だけ［焼鳥］（やきとりの人の行で押す）を前に・字を小さく（［飛び賞］は［飛賞］）
      const tb = tobiBtnOn(), yk = yakiBtnOn();
      h += '<div class="r-ent' + (yk ? (tb ? ' r-ent-yk' : ' r-ent-yk r-ent-yk1') : tb ? ' r-ent-tb' : '') + '">' + e.seats.map((m, i) => '<div class="r-er">' + C5('r-er-n', nameOf(m)) + '' + (yk ? '<button type="button" class="r-kam r-tobi" data-yaki="' + i + '" aria-pressed="' + e.yakiR.includes(i) + '" aria-label="' + esc(nameOf(m)) + 'がやきとり">焼鳥</button>' : '') + (tb ? '<button type="button" class="r-kam r-tobi" data-tobi="' + i + '" aria-pressed="' + e.tobiR.includes(i) + '" aria-label="' + esc(nameOf(m)) + 'が飛び賞をもらう">' + (yk ? '飛賞' : '飛び賞') + '</button>' : '') + '<button type="button" class="r-kam" data-kam="' + i + '" aria-pressed="' + lb[i].on + '" aria-label="' + esc(nameOf(m)) + 'が' + lb[i].text + '">' + lb[i].text + '</button><input class="r-er-v" readonly inputmode="none" data-c="' + i + '" value="' + esc(e.cells[i]) + '" placeholder="' + esc(sugText(c, i)) + '" autocomplete="off" aria-label="' + esc(nameOf(m)) + 'の素点"></div>').join('') + '</div>';
      if (e.note) h += '<p class="r-check mada" id="eNote">' + esc(e.note) + '</p>';
      if (e.alt) h += '<button class="btn btn-line" id="eAlt">別の回として入れる</button>'; // DUPVOID §1 (b)：押した時だけ新しい回を打った点つきで開く
      if (kieru) h += '<label class="r-in"><span>消えた供託</span><input id="eLost" readonly inputmode="none" value="' + esc(e.lost) + '" autocomplete="off"></label>';
      h += sumLine(c) + '<p class="r-hint" id="eHint">' + (yakiBtnOn() ? (tobiBtnOn() ? '焼鳥＝やきとり・飛賞＝飛び賞。' : '焼鳥＝やきとり。') + '押したら色が変わる（もう1回で外す・何人でも）。' : 'pt と順位は点から自動で出す。') + '</p>';
    }
    h += '<p class="err" id="eErr"></p>';
    h += '<button class="btn btn-main" id="eOk">' + (e.hanchan_id ? '直す' : '入れる') + '</button>';
    if (e.hanchan_id) h += '<button class="btn btn-line" id="eVoid">' + (e.voided ? 'この半荘を戻す' : 'この半荘を取り消す') + '</button>';
    else h += '<button class="btn btn-line" id="ePeople">人を替える</button>';
    h += '<div class="kp-sp" id="eKpSp" hidden></div>' + KP_HTML;
    el.innerHTML = h;
    wireEdit();
  }
  // アプリの数字鍵盤（司さん 11-21 夜「iPhoneでもAndroidでもキーボードだしたらよかろが」）＝A17 から js/kenban.mjs（A8）の部品。鍵は箱に入った時に部品が描く
  //   KP_SPEC＝−あり・小数なし・10桁（A18：±20億 CELL_MAX の外は保存の時に字で弾く）
  const KP_SPEC = { neg: true, dec: false, max: 10 };
  const KP_HTML = '<div class="kp" id="eKp" role="group" aria-label="数字の鍵盤" hidden></div>';
  // LASTTAP（12-11 司さん）：他の箱が全部数の時は、残りの箱を押すと（値が入っていても・直しの後も）持ち点×人数−他の和を入れる。打てば今まで通り置き換わる
  function lastTap(i) {
    readCells();
    const { R, n, kieru } = eRules();
    const o = entry.cells.map(toInt).filter((_, j) => j !== i);
    if (o.length !== n - 1 || o.some((x) => Number.isNaN(x))) return null;
    const lr = kieru ? toInt(entry.lost || '0') : 0;
    const rest = R.start_pts * n - (Number.isNaN(lr) ? 0 : lr) - o.reduce((a, x) => a + x, 0);
    return rest % 100 === 0 && Math.abs(rest) <= CELL_MAX ? rest : null;
  }
  function readCells() {
    for (const inp of el.querySelectorAll('[data-c]')) entry.cells[Number(inp.dataset.c)] = inp.value;
    const lost = el.querySelector('#eLost'); if (lost) entry.lost = lost.value;
  }
  function liveUpdate() {
    readCells();
    const c = liveCalc();
    for (const inp of el.querySelectorAll('[data-c]')) inp.placeholder = sugText(c, Number(inp.dataset.c));
    fitInp([...el.querySelectorAll('[data-c]'), el.querySelector('#eLost')]); // NAMEALL6：長い桁（1,234,500）も欄に入る大きさ
    el.querySelector('#eSum').outerHTML = sumLine(c);
    drawKam();
  }
  // A13 v2：［上家］の字と押した印は今の点と印から毎回引く（同じ点の組は点で変わる）
  // E1：［飛び賞］釦は飛び賞を使う卓（tobi true・tobi_pt≥1）で払う先が「飛ばした人」の時だけ（「全員」は今のまま・釦なし）
  function tobiBtnOn() { const R0 = eRules().R; return tobiUsed(R0) && R0.tobi_from === 'busted'; }
  // TOBIWASURE v1.1（12-15 司さん「マイナスが出て飛び賞ルールなら入れる釦で飛び賞を押して下さいと出せ」）：飛んだ人が居て、押した印でお金が1つも動かない（印0・飛んだ本人の行だけ＝lib tobiPt の pt10 が全部0）なら止める
  const TOBI_NG = ['飛び賞を押して下さい', '飛ばした人の飛び賞を押して下さい']; // 12-15 コンサル：280 で「い」が1字だけ次の行＝括弧を外して1行（280〜440）
  function tobiStop(cells) {
    if (!tobiBtnOn()) return false;
    const e = entry, bs = bustedSeats(eRules().R, cells.map((x) => (Number.isNaN(x) ? null : x)));
    if (!bs.length || e.tobiR.some((s) => bs.some((b) => b !== s))) return false;
    const x = el.querySelector('#eErr'); x.textContent = TOBI_NG[e.tobiR.length ? 1 : 0]; x.style.visibility = '';
    const b = [...el.querySelectorAll('[data-tobi]')].find((q) => !bs.includes(Number(q.dataset.tobi)));
    if (b) b.scrollIntoView({ block: 'center' });
    return true;
  }
  // A29：［焼鳥］釦はやきとりを使う卓（yakitori true・yakitori_pt≥1＝lib yakiUsed）だけ
  function yakiBtnOn() { return yakiUsed(eRules().R); }
  function kamLabels() { const e = entry; return labels(eRules().R, e.cells.map(toInt), e.marks); }
  function drawKam() {
    const lb = kamLabels();
    for (const b of el.querySelectorAll('[data-kam]')) { const i = Number(b.dataset.kam), x = lb[i]; b.setAttribute('aria-pressed', String(x.on)); b.textContent = x.text; b.setAttribute('aria-label', nameOf(entry.seats[i]) + 'が' + x.text); }
  }
  function entryNext() {
    const e = entry;
    const { R, n, kieru } = eRules();
    const err = (t) => { const x = el.querySelector('#eErr'); x.textContent = t; x.style.visibility = ''; };
    {
      readCells();
      if (needReN()) return reNPick(); // A20 §1-2：［保存］を押した時も人数を見る（古い長さのまま送らない）
      if (!e.hanchan_id && e.seats.some((m) => !actOf(m))) return offPick(); // 8b §1-7 v1 止め3
      const cells = e.cells.map(toInt);
      // E2 §1（11-26 司さん＝代表1人でも各自でも）：1つでも入っていれば入れる（空いた席は null）・全部空は止める
      const blank = e.cells.map((v) => String(v).trim() === '');
      if (blank.every(Boolean) || cells.some((x, i) => Number.isNaN(x) && !blank[i])) return err('全員の点を数で入れてください。');
      if (e.hanchan_id && blank.some((b, i) => b && e.orig.cells[i] !== null)) return err('入っている点は消せません。数を入れてください。');
      const got = cells.filter((x) => !Number.isNaN(x));
      if (got.some((x) => x % 100 !== 0)) return err('点は100点単位で入れてください。');
      if (got.some((x) => Math.abs(x) > CELL_MAX)) return err('点は ±' + CELL_MAX.toLocaleString('ja-JP') + ' までです。');
      const lost = kieru ? toInt(e.lost || '0') : 0;
      if (Number.isNaN(lost) || lost < 0 || lost % 1000 !== 0 || lost > LOST_MAX) return err('消えた供託は0〜' + LOST_MAX.toLocaleString('ja-JP') + 'の1000点単位です。');
      if (blank.some(Boolean)) { if (tobiStop(cells)) return; e.num = cells.map((x) => (Number.isNaN(x) ? null : x)); e.lostNum = lost; e.order = []; return save1(); } // E2 §2：合計と［上家］は全員そろってから
      const c = checkEntry(R, cells, lost);
      if (!c.ok && c.why === 'sum') return err('素点の合計が ' + diffText(c.diff) + 'です。');
      if (!c.ok) return err('点が読めません。打ち直してください。'); // 4o
      e.num = cells; e.lostNum = lost;
      // A13：同じ点の人がいて［上家］の印が足りなければ同じ画面で止める（別の画面・窓にしない）
      const k = c.needOrder ? fromMarks(R, cells, e.marks) : { need: false };
      if (k.need && !k.ok) return err('同じ点の人の［上家］を押してください。');
      e.order = k.need ? k.order : [];
      if (tobiStop(cells)) return;
      return save1();
    }
  }
  function seenN(tid) { const ch = tableChain(st, tid); return st.hanchans.filter((h) => ch.includes(h.table_id)).length; } // 4n v3：pickOf から呼ぶ＝function で上げる
  const eErrSay = () => { const x = el.querySelector('#eErr'); x.style.visibility = ''; return x; }; // 3m：上家で隠した場所に次の字を出す
  function save1() {
    const e = entry;
    let ops;
    if (!e.hanchan_id) {
      eFollow(); // A20 §1-1：押した時に見えていた卓＝この端末の鎖の最後
      const op = { op: 'hanchan_start', hanchan_id: uuid(), table_id: e.tid, seats: e.seats, cells: e.num, lost: e.lostNum, follow: false, seen_n: Number.isInteger(e.seen0) ? e.seen0 : seenN(e.tid) }; if (hasKai(st, e.tid)) { const lk = tOf(e.tid).kai; op.kai = Number.isInteger(e.kai0) && e.kai0 >= 1 && e.kai0 <= lk ? e.kai0 : lk; } // 5w §1 止め1：kai は開いた時の回戦（倉庫が 5w を当て済みの卓だけ＝鍵の無い卓に送ると bad で並びが止まる・v3.4 止め1） // E2 §5 seen_n＝この端末が持つ鎖の回の数（取り消しも数える）・A20 §1-1：follow:false＝倉庫に届いた時に区切られていてもその卓に入る（押した時のルール）
      if (e.order.length) { op.ton_order = e.order.map((i) => e.seats[i]); op.seen_cells = e.num.slice(); }
      if (tobiBtnOn() && e.tobiR.length) op.tobi_to = { r: tobiRSorted(e.tobiR) };
      if (yakiBtnOn() && e.yakiR.length) op.yaki_r = tobiRSorted(e.yakiR); // A29 §3：印を付けて始める（無ければ付けない） // E1 §6 // 順は member_id の配列（§6-6）・A13 §6＝見た点を付ける
      ops = [op];
      // L A23：L がリーグの日に［人を替える］で替えた＝同じ組で卓の席も替える（次の半荘も同じ人）。送る卓＝押した時の鎖の最後（e.tid）
      if (e.tSeats && lgDay(tOf(e.tid)) && isL()) { const tl = tOf(e.tid); if (tl && cn(tl.seats || []) !== cn(e.seats)) ops.push({ op: 'table_seats', table_id: tl.table_id, seats: e.seats.slice() }); }
    } else {
      const h = { hanchan_id: e.hanchan_id, ...e.orig };
      ops = [];
      e.num.forEach((v, i) => { if (v !== h.cells[i]) ops.push({ op: 'cell_set', hanchan_id: h.hanchan_id, seat: i, value: v, base_version: h.cell_ver[i] ?? 0 }); }); // E2 §4：行が無い席は版0（倉庫が v1 で入れる）
      // E1 §6：押した人が変わった時だけ tobi_set（版＝開いた時の tobi_version）。点を直しても押した人は変えない
      if (tobiBtnOn() && canon(tobiRSorted(e.tobiR)) !== canon(tobiRSorted(h.tobiR))) ops.push({ op: 'tobi_set', hanchan_id: h.hanchan_id, tobi_to: { r: tobiRSorted(e.tobiR) }, base_version: h.tobi_version });
      // A29 §3：やきとりの印が変わった時だけ yaki_set（版＝開いた時の yaki_version）
      if (yakiBtnOn() && canon(tobiRSorted(e.yakiR)) !== canon(tobiRSorted(h.yakiR))) ops.push({ op: 'yaki_set', hanchan_id: h.hanchan_id, yaki_r: tobiRSorted(e.yakiR), base_version: h.yaki_version });
      if (e.lostNum !== h.lost) ops.push({ op: 'kyotaku_set', hanchan_id: h.hanchan_id, value: e.lostNum, base_version: h.version });
      const was = h.ton_order ? h.ton_order.map((m) => e.seats.indexOf(m)) : null;
      // A13：同じ点の組の中の前後が前と同じなら並びは書かない（同じ点でない人の位置は答えを変えない＝要らない版上げをしない）
      // A13 §6：前と同じでも、保存した人が見た点（order_cells）が今の同点の組を覆っていなければ見た点を付けて書き直す
      const cov = e.num.includes(null) ? true : orderCovered(eRules().R, e.num, h.ton_order, h.order_cells); // E2：点がまだの回は並びを書かない（e.order は空）
      const ton = e.order.length && !(was && sameTie(eRules().R, e.num, was, e.order) && cov) ? e.order.map((i) => e.seats[i]) : null;
      if (ton && (canon(ton) !== canon(h.ton_order) || !cov)) ops.push({ op: 'hanchan_order', hanchan_id: h.hanchan_id, ton_order: ton, base_version: h.order_version, seen_cells: e.num.slice(), seen_seats: e.seats.slice() });
    }
    if (ops.length) {
      const r = commit(ops);
      if (!r.ok) { if (r.err === 'conflict' && localConflict(ops, r)) return; eErrSay().textContent = r.msg ? r.msg : r.err === 'conflict' ? CELL_CONFLICT_T : '入れられません。' + errText(r); return; } // 4n：生の JSON を出さない
    }
    toRoom();
  }

  // 精算の数は lib の sessionBreakdown（S2 v1.1 止め4＝取り消していない・レートのある卓だけ・卓ごとのレートは kei で分ける）
  function seisanData(sid, mode) { // v8：sid は呼ぶ側が渡す（table.session_id を中で見ない）
    if (mode === 'result') { const sids = lgDays().map((x) => x.session_id); return { ...leagueBreakdown(st, sids), s: leagueSeisan(st, sids) }; } // LGFIX v4 F5：結果の画面＝リーグの通しの精算（全部の日を1回で）
    return { ...sessionBreakdown(st, sid), s: sessionSeisan(st, sid) };
  }
  const ratesText = (rates) => (rates.length > 1 ? 'レートは卓ごと' : rateText(rates.length ? rates[0] : null));
  const keiText = (kei) => Object.keys(kei).map(Number).sort((a, b) => a - b).map((r) => fmtPt(kei[r]) + 'pt × ' + r.toLocaleString('ja-JP')).join(' ＋ ');
  // SETSUMEI v3 N1：bun＝リーグ終了の窓の文の形（「卓2 の2回目の点がまだです（…）」・末尾の「。」は呼ぶ側）。既定は今の行の形のまま
  // 卓の名＝鎖の頭の卓の名（m.table は開催の全卓の中の順＝ルール変更の続きの卓も数える・それを字に出すと卓1の続きが「卓3」になった）
  function missTaku(m, sid) {
    const t = st.tables.filter((x) => x.session_id === sid)[(m.table || 1) - 1];
    const hd = t ? st.tables.find((x) => x.table_id === tableChain(st, t.table_id)[0]) : null;
    return (hd && hd.label) || (t && t.label) || '卓' + m.table;
  }
  function missingText(m, many, sid, bun) {
    if (bun) {
      let t = missingText(m, false, sid, false);
      if (m.no) { t = t.replace('＝', 'の'); if (m.why === 'cells') t = t.replace('点がまだ', '点がまだです'); else if (m.why === 'sum' || m.why === 'order') t += 'です'; }
      return (many ? missTaku(m, sid) + ' の' : '') + t.replace(/。$/, '');
    }
    const pre = many ? missTaku(m, sid) + '：' : '';
    if (m.no) {
      // C4 §5a：鎖の卓の回は通し番号で呼ぶ（m.table は開催の卓の順・m.no は卓の中の no）
      const t = st.tables.filter((x) => x.session_id === sid)[(m.table || 1) - 1];
      const h = t && st.hanchans.find((x) => x.table_id === t.table_id && x.no === m.no);
      const r = h && chainView(st, t.table_id).rows.find((x) => x.hanchan_id === h.hanchan_id);
      if (r) m = { ...m, no: r.no };
      const T = r ? hanText(t.table_id, h.hanchan_id, r.no) : hanText(null, null, m.no); // 5w §5
      if (m.why === 'sum') return pre + T + '＝素点の合計が ' + diffText(m.diff);
      if (m.why === 'order') return pre + T + '＝同じ点の人の［上家］がまだ';
      if (m.why === 'cells') return pre + T + '＝点がまだ' + (h ? cellsWho(h.hanchan_id, m.seats) : '');
      return pre + T + '＝入れ直しが要ります';
    }
    // 自由な項目（2c-3b）：合計が合わない／お金の数え方がこの版に無い（③-2 の前）
    if (typeof m.what === 'string' && m.what.startsWith('c:')) {
      const nm = typeof m.name === 'string' ? m.name : m.what;
      return pre + nm + 'の合計が ' + fmtCnt(m.diff) + ' で合いません';
    }
    // A29 §4：前の形のやきとり（チップと同じ枚数の行）が0でない卓＝止める（黙って0円にしない）
    if (m.what === 'yaki_old') return pre + '前の形のやきとりの枚数が残っているので、やきとりを数えられません';
    // 名を知る種だけ名で呼ぶ（知らない what は名前を当てない＝v1.1 任意5）
    if (m.what === 'mochi') return pre + '対局前の得点の合計が ' + fmtPt(m.diff) + ' pt 合いません'; // mochi §1-8
    if (m.what === 'mochi_chip') return pre + '対局前のチップ・祝儀の合計が ' + fmtCnt(m.diff) + ' 枚 合いません'; // 4k §1-5
    if (m.what === 'mochi_chip_val') return pre + '対局前のチップ・祝儀の1枚の pt が入っていません';
    const KN = { chip: 'チップ', shugi: '祝儀', yaki: 'やきとり', tobi: '飛び賞' };
    if (Object.prototype.hasOwnProperty.call(KN, m.what)) return pre + KN[m.what] + 'の合計が ' + fmtCnt(m.diff) + ' で合いません（' + (m.what === 'yaki' || m.what === 'tobi' ? KN[m.what] : 'チップ・祝儀') + 'を入れていません）';
    return pre + '知らない項目の合計が合いません。アプリを読み直してください。';
  }
  // ①［対局終了］（shuuryou_v1.md v4〜v4.3・司さん 11-21「対局終了にしろ」）
  // ★入っていない物が1件でもある間（今か、終えた時の控えに）は、お金の数を1つも出さない（止めて警告）★＝partial の1つの判じを下の全部が見る
  function renderSeisan(sid, mode) {
    const ask = endAsk; endAsk = false; // A27 §1（止め1）：早い return（読み込み中・出せない・足し①）の前に必ず下ろす＝後の［精算を見る］で締めない
    const R_ = mode === 'result', ended = lgEnded() || R_; // LGFLASH v4：結果の画面（result は終えたリーグだけに立つ）は ok の後の読みの前でも終えた形（#sGo を出さない）
    if (ended) viewSnap = false; // v7：終えたリーグは控えを見せない（1か所）
    shownTag = tagKey();
    if (R_) { // LEAGUE-SHUURYOU v7・v7.1：結果の画面＝同じ精算の体＋上に全体の順位・下に［途中経過］［ホームへ戻る］だけ（早い return でも順位とホーム）
      if (closedHold()) { bar(resBar('結果')); el.innerHTML = '<div class="r-top"><span></span>' + liveTag() + '</div>' + bandsHtml() + '<button class="btn btn-line" id="sHome">ホームへ戻る</button>'; wireBands(); wireResult(); return; } // v8.1 止め2：帯だけ
      if (!sid) { bar(resBar('結果')); el.innerHTML = '<div class="r-top"><span></span>' + liveTag() + '</div>' + bandsHtml() + rankBlock() + (lgDone ? '<p class="setsumei" id="sNoHan">まだ半荘がありません</p>' : '') + resultBtns(); wireBands(); wireResult(); return; }
    }
    const pre = R_ ? rankBlock() : '', post = R_ ? resultBtns() : '';
    bar(R_ ? resBar('精算') : { back: '対局', onBack: toRoom, title: '精算' });
    const d = seisanData(sid, mode), s = d.s;
    const dTxt = d.date ? (R_ && d.dateTo && d.dateTo !== d.date ? md(d.date) + '〜' + md(d.dateTo) : md(d.date)) : ''; // LGFIX v4 F5：結果は期間
    const top = '<div class="r-top"><span>' + (dTxt ? esc(dTxt) + '・' : '') + ratesText(d.rates) + '・半荘' + d.count + '回</span>' + liveTag() + '</div>' + bandsHtml() + staleHtml() + pre; // 精算の頁の上（2d §3 読めない時）
    const fin = () => { wireBands(); if (R_) wireResult(); };
    if (!s.ok && s.err === 'unloaded') { // P5 §4：開いた開催が loaded に無い＝sessions に入れて読み直してから出す（額は出さない）
      const usid = s.sid || d.sid; // LGFIX v4 F5：通しの時は読めていない日
      if (usid && !want.has(usid)) { want.add(usid); sync(); }
      el.innerHTML = '<div class="r-top"><span>' + (d.date ? esc(md(d.date)) : '') + '</span>' + liveTag() + '</div>' + bandsHtml() + staleHtml() + pre + (R_ ? '<div class="r-red" id="sLoading"><b>この日の精算を読み込めません</b><button class="btn btn-main" id="sAgain">もう一度</button></div>' : '<div class="r-red" id="sLoading"><b>この日の記録を読み込んでいます</b></div>') + post; fin(); return; // 半荘の数・レートも読めるまで出さない
    }
    if (!s.ok || d.bigNg) { el.innerHTML = top + '<div class="r-red"' + (s.err === 'big' || d.bigNg ? ' id="sBig"' : '') + '><b>' + (s.err === 'voided' ? 'この対局は取り消されています（精算は出しません）' : s.err === 'big' || d.bigNg ? BIG_TEXT : '精算を出せません。' + esc(errText(s))) + '</b></div>' + post; fin(); return; } // A18 §2：big＝払う表も1人ずつも出さない
    // 足し①＝この端末の写しの点が部屋に入っていない＝partial と同じく誰が誰に・1人ずつの額を1つも出さない（v3 止め2・s.missing が空でも出す）
    if (closedHold()) { el.innerHTML = top + '<div class="r-red" id="sClosedNo"><b>この端末の点の一部が' + (ended ? 'リーグ' : '部屋') + 'に入っていないので、精算の額は出しません。</b></div>' + post; fin(); return; }
    const settles = st.settles.filter((x) => x.session_id === d.sid);
    const snap = settles[settles.length - 1];
    const last = ended || R_ || !(snap && snapContentOk(snap.content)) ? null : snap; // v6 止め1：終えたリーグの日は控えが無いものとして描く（部分も s.missing だけ）・YOMERU-ALL §3：中身の読めない控え（古い写しの {} 等）も控え無しと同じ
    if (!last) viewSnap = false; // YOMERU-ALL §3：控えの無い時は終えた時の額を見る道も無い（viewSnap のまま last.content を読まない）
    const lastMissing = last ? (last.missing || []) : [];
    const partial = lastMissing.length > 0 || s.missing.length > 0;
    if (partial) viewSnap = false; // 終えた時の額を見る道も無い（N2）
    const tenCh = last && !partial ? tenChanged(last.content.ten, s.ten) : []; // 鍵を合わせて比べる（S2 v1.1 止め2）
    const ptCh = last && !partial ? tenChanged(last.content.pt10NoRate || {}, s.pt10NoRate || {}) : []; // w2a：レートなしの卓の pt も比べる（締めた後の変わり・お金）
    const outCh = last && !partial ? tenChanged(last.content.out || {}, s.out || {}) : [], outPtCh = last && !partial ? tenChanged(last.content.outPt10NoRate || {}, s.outPt10NoRate || {}) : []; // CUSTOM-B1a：外へ払う額も比べる（鍵の無い古い控え＝0）
    const chWho = [...new Set([...tenCh, ...ptCh, ...outCh, ...outPtCh])]; // 重ねずに数える（点と pt の両方が変わった人は1人）
    const changed = !!last && (partial ? cn(lastMissing) !== cn(s.missing) : chWho.length > 0);
    const many = chainHeads(d.sid).length > 1; // C4：区切った卓の鎖は1つの卓と数える
    const nDays = R_ ? lgDays().length : 1;
    const mt = (m) => (R_ && m.sid ? (nDays > 1 ? md((st.sessions.find((x) => x.session_id === m.sid) || {}).date || '') + '・' : '') + missingText(m, chainHeads(m.sid).length > 1, m.sid) : missingText(m, many, d.sid)); // LGFIX v4 F5：通しの時は日付を前に
    const goBtn = s.missing.length && ended ? '<div class="r-red" id="sMiss"><b>まだ精算できないので、精算は出ません</b>' + s.missing.map((m) => '<span>・' + esc(mt(m)) + '</span>').join('') + '</div>' // v7：終えたリーグは #sGo を出さない（行だけ）
      : s.missing.length ? '<button class="r-red r-red-btn" id="sGo"><b>まだ精算できません</b>' + s.missing.map((m) => '<span>・' + esc(mt(m)) + '</span>').join('') + '<span class="r-link">押すとその場所へ</span></button>' : '';
    const errLine = closeErr ? '<div class="r-red"><b>' + (closeErr === HELD_GATE ? esc(HELD_GATE) : endW(d.sid, '対局終了を残せませんでした。') + esc(closeErr)) + '</b></div>' : '';
    // ［対局終了］の所＝入っていない物があれば1回目は確かめ（同じ位置に［戻って入れる］・その下に赤の箱と［n件のまま対局終了］）
    // 終えた部屋は［対局終了］を出さない・終える送りの最中は押せない形（B3b-1 §3）
    const cz = closingOn() || goHome ? ' disabled' : ''; // A11：ホームへ行く送りの間も押せない
    const bz = ' aria-busy="' + (goHome ? 'true' : 'false') + '"';
    // L §1 A23：リーグの日は L だけ・字は［リーグを終了］・卓2つ以上は1回確かめ
    const closeArea = (label) => (shut() || (lgEndSid(d.sid) && !isL()) ? '' : lgAsk === 'seisan' ? lgAskHtml(d.sid, 's') : confirming && s.missing.length
      ? '<button class="btn btn-line" id="sBack">戻って入れる</button><p class="r-check bad" id="sCloseQ">このまま終えると、この対局の精算は出ません。</p><button class="btn btn-main" id="sClose2"' + cz + bz + '>' + endW(d.sid, '対局終了') + '</button>'
      : '<button class="btn btn-main" id="sClose"' + cz + bz + '>' + endW(d.sid, label) + '</button>');
    let h = top;
    if (ended && snap && snapContentOk(snap.content) && snap.content.sig !== sessionSig(st, d.sid)) h += '<div class="r-white" id="sAfterStop">終えた後に変わりました。今の数が最後の精算です</div>'; // v5.1 stop1
    if (last) {
      const endAt = ' に対局終了'; // WORDS §2：中断の字は出さない（リーグの日の精算は結果の画面だけ＝ここに来ない）
      if (lastMissing.length) h += '<div class="r-red"><b>' + hm(last.at) + endAt + '（精算できない所が残ったまま・精算なし）</b></div>';
      else h += '<div class="r-white">' + hm(last.at) + endAt + '</div>';
    }
    const outTen = (x) => x.toLocaleString('ja-JP'), outPt = (x) => fmtPt(x).replace('+', '') + 'pt'; // 払う額はいつも0以上＝＋を付けない
    const outSec = (id, title, by, list, f) => {
      const ms = Object.keys(by || {}).filter((m) => by[m] !== 0);
      if (!ms.length) return '';
      ms.sort((a, b) => { const i = d.order.indexOf(a), k = d.order.indexOf(b); return (i < 0 ? 1e9 : i) - (k < 0 ? 1e9 : k); }); // 「1人ずつ」と同じ並び・席に居ない人は後ろ
      return '<p class="sec">' + title + '</p><div class="list" id="' + id + '">' + ms.map((m) => {
        const bits = list.filter((c) => c.by[m] && c.by[m].n).map((c) => c.name + ' ' + c.by[m].n + '枚');
        return '<div class="li">' + N5(s.name(m)) + '<span class="b">' + f(by[m]) + '</span>' + (bits.length ? '<span class="r-out-sub">' + bits.map((x) => '<span>' + esc(x) + '</span>').join('') + '</span>' : '') + '</div>';
      }).join('') + '<div class="li r-out-sum"><span class="b">合計</span><span class="b">' + f(ms.reduce((a, m) => a + by[m], 0)) + '</span></div></div>';
    };
    if (changed && !viewSnap) {
      if (partial) {
        const ca0 = closeArea('今の中身で対局終了し直す'); // SETSUMEI v3.1 止め2：今0（全部入った）は逆に読めない字
        h += s.missing.length ? '<div class="r-red"><b>終えた後に、まだ精算できない所が変わりました</b></div>' + goBtn
          : '<div class="r-white" id="sAllIn"><b>終えた時に精算できなかった所は、全部入りました。</b>' + (ca0.includes('id="sClose"') ? '<span>［今の中身で対局終了し直す］を押すと精算が出ます。</span>' : '') + '</div>';
      } else {
        h += '<div class="r-red"><b>終えた後に変わりました（' + chWho.length + '人）</b><span>' + chWho.map((m) => esc(s.name(m))).join('・') + '</span></div>';
        if (tenCh.length) h += '<p class="sec">終えた時 → 今</p><div class="list">' + tenCh.map((m) => { const a = last.content.ten[m] || 0, b = s.ten[m] || 0; return '<div class="li">' + C5('b', s.name(m)) + '<span class="li-v">' + fmt(a) + ' →</span><span class="' + sign(b) + ' b">' + fmt(b) + '</span></div>'; }).join('') + '</div>';
        if (ptCh.length) h += '<p class="sec">レートなしの卓（pt）</p><div class="list">' + ptCh.map((m) => { const a = (last.content.pt10NoRate || {})[m] || 0, b = (s.pt10NoRate || {})[m] || 0; return '<div class="li">' + C5('b', s.name(m)) + '<span class="li-v">' + fmtPt(a) + 'pt →</span><span class="' + sign(b) + ' b">' + fmtPt(b) + 'pt</span></div>'; }).join('') + '</div>'; // w2a
        const chOut = (title, ms, was, now, f) => (ms.length ? '<p class="sec">' + title + '（終えた時 → 今）</p><div class="list">' + ms.map((m) => '<div class="li">' + C5('b', s.name(m)) + '<span class="li-v">' + f((was || {})[m] || 0) + ' →</span><span class="b">' + f((now || {})[m] || 0) + '</span></div>').join('') + '</div>' : '');
        h += chOut('払う額（場の外へ）', outCh, last.content.out, s.out, outTen) + chOut('払う額（レートなし・pt）', outPtCh, last.content.outPt10NoRate, s.outPt10NoRate, outPt);
      }
      h += errLine + closeArea('今の中身で対局終了し直す');
      if (!partial) h += '<button class="btn btn-line" id="sSnap">終えた時のまま見る</button>';
      el.innerHTML = h; fitNums(el, ".r-card-big"); fitNums(el, ".r-pay-n"); wireSeisanAll(d, settles.length); if (R_) wireResult(); return; // L7 E21：満額の道でも結果の釦を配線
    }
    if (!viewSnap) {
      h += goBtn;
      if (!partial) {
        if (!s.noRateTables.length) h += '<p class="r-check ok">✓ ' + d.count + '回とも合計0' + (d.used.chip ? '・チップ0' : '') + (d.used.shugi ? '・祝儀0' : '') + (d.used.yaki ? '・やきとり0' : '') + d.cust.map((c) => '・' + esc(c.name) + '0').join('') + '</p>';
        else h += '<div class="r-red"><b>レートなしの卓は点に入れていません（pt で下に別に出します）</b></div>';
      }
    }
    if (!partial) {
      const pay = viewSnap ? last.content.pay : s.pay;
      const ten = viewSnap ? last.content.ten : s.ten;
      if (Object.keys(ten).length) {
        h += '<p class="sec">誰が誰に（' + pay.length + '回' + (viewSnap ? '' : 'で済む') + '）</p>';
        if (pay.length) h += '<div class="list" data-nmg>' + pay.map((x) => '<div class="li r-pay">' + C5('minus b', s.name(x.from)) + '<span class="plus b r-pay-to">→ ' + N5(s.name(x.to)) + '</span><span class="r-pay-n">' + x.ten.toLocaleString('ja-JP') + '</span></div>').join('') + '</div>';
        else h += '<p class="setsumei">払う人はいません。</p>';
        h += '<p class="sec">1人ずつ（点＝pt × レート）</p>';
        // 札は今の並び＋点にだけ在る人・内訳の無い人と終えた時のまま見る間は名前と額だけ（内訳は今の数＝控えと混ざる・N1）
        for (const m of d.order.concat(Object.keys(ten).filter((k) => !d.order.includes(k)))) {
          if (ten[m] === undefined) continue;
          const b = d.by[m];
          const head = '<div class="r-card"><div class="r-card-top"><span class="r-w-name">' + N5(s.name(m)) + '</span><span class="r-card-big ' + sign(ten[m]) + '">' + fmt(ten[m]) + '</span></div>';
          if (!b || viewSnap) { h += head + '</div>'; continue; }
          const parts = ['半荘 ' + b.n + '回 ' + fmtPt(b.han)];
          if (d.used.chip) parts.push('チップ ' + fmtCnt(b.chip) + '枚 ' + fmtPt(b.chip10));
          if (d.used.shugi) parts.push('祝儀 ' + fmtCnt(b.shugi) + '枚 ' + fmtPt(b.shugi10));
          if (d.used.yaki) parts.push('やきとり ' + fmtCnt(b.yaki) + '枚 ' + fmtPt(b.yaki10));
          for (const c of d.cust) { const x = c.by[m]; if (x && (x.n || x.pt10)) parts.push(c.name + ' ' + fmtCnt(x.n) + '枚 ' + fmtPt(x.pt10)); } // CUSTOM-A1：これが無いと内訳の和が計と合わない
          if (b.mochi10) parts.push('対局前の得点 ' + fmtPt(b.mochi10)); // mochi §6-6：kei と内訳の和を合わせる
          const total10 = b.han + b.chip10 + b.shugi10 + b.yaki10 + (b.tobi10 || 0) + b.cust10 + (b.mochi10 || 0); // lib の kei と同じ足し方（E1：飛び賞は半荘の pt に入る・昔の種 tobi の行は0）
          h += head + '<div class="r-card-sub">' + parts.map((x) => '<span>' + esc(x) + '</span>').join('') + '</div><div class="r-card-kei">計 ' + (Object.keys(b.kei).length ? keiText(b.kei) : fmtPt(total10) + 'pt') + '</div></div>';
        }
      }
      // CUSTOM-B1a：場の外へ払う額（場代など）＝誰が誰に・計に混ぜない別の節。点が空でも出す（if (ten) の外）・終えた時のまま見る間は額と合計だけ（枚は今の数＝控えと混ざる）
      const src = viewSnap ? last.content : s;
      h += outSec('sOut', '払う額（場の外へ）', src.out, viewSnap ? [] : outList(d.outParts.rated), outTen);
      const nr = Object.entries((viewSnap ? last.content.pt10NoRate : s.pt10NoRate) || {}); // w2a：終えた時のまま見る間は控えの pt
      const mn = viewSnap ? [] : Object.entries(s.mochiNoRate || {}).filter(([, x]) => x !== 0); // mochi §8-5：レートなしの対局前の得点＝pt だけ（円は 0）
      if (mn.length) h += '<p class="sec">対局前の得点（レートなし・pt）</p><div class="list" id="sMochiNoRate">' + mn.map(([m, x]) => '<div class="li">' + N5(s.name(m)) + '<span class="' + sign(x) + ' b">' + fmtPt(x) + 'pt</span></div>').join('') + '</div>';
      if (nr.length) h += '<p class="sec">レートなしの卓（pt）</p><div class="list">' + nr.map(([m, x]) => '<div class="li">' + N5(s.name(m)) + '<span class="' + sign(x) + ' b">' + fmtPt(x) + 'pt</span></div>').join('') + '</div>';
      h += outSec('sOutNoRate', '払う額（レートなし・pt）', src.outPt10NoRate, viewSnap ? [] : outList(d.outParts.noRate), outPt);
    }
    if (!viewSnap) h += R_ ? (d.sids || []).map((x) => splitHtml(x, partial)).join('') : splitHtml(d.sid, partial); // LGFIX v4 F5
    if (R_) h += post;
    else if (viewSnap) h += '<button class="btn btn-line" id="sNow">今の数に戻る</button>';
    else if (last && !goHome) h += (shut() ? '' : '<button class="btn btn-main" id="sCont">対局を続ける</button>') + '<button class="btn btn-line" id="sHome">ホームへ戻る</button>' + (lgEndSid(d.sid) && isL() && !shut() && !lgGone() ? lgEndHtml('s') : ''); // LEAGUE-SHUURYOU §2(b) ／ 12-04 司さん：終えた後は結果の画面に残る・続ける＝同じ部屋の卓へ（終えた控えはそのまま）
    else if (!last && !shut()) {
      h += errLine + closeArea('対局終了');
      h += lgEndSid(d.sid) ? (isL() ? '<p class="r-hint" id="sLgHint">' + LG_HINT + '</p>' : '') : '<p class="r-hint">対局終了すると、次に開いた時は新しい対局になる（この対局の点は消えない）。単位は点（円は出さない）。</p>';
    }
    el.innerHTML = h; fitNums(el, ".r-card-big"); fitNums(el, ".r-pay-n"); // BIG8：10桁の額（−12,345,678,900）も札・精算の行に入る大きさ
    wireSeisanAll(d, settles.length);
    if (R_) wireResult(); // L7 E21：満額の道でも［途中経過］#tAgain を配線
    // A27 §1：部屋の頁の［対局終了］＝この頁の［対局終了］を押したのと同じ（入っていない物があれば確かめ・無ければ締めてホーム）。次の手で、その時の頁の釦を引き直して押す（古い d で配線を続けない）
    if (ask) setTimeout(() => { if (dead || page !== 'seisan') return; const b = el.querySelector('#sClose'); if (b && !b.disabled) b.click(); }, 0);
  }
  function wireSeisanAll(d, revs) { wireSeisan(d, revs); wireFix(); wireBands(); wireLgEnd('s'); }
  // C4 §5：開催の取り消していない卓の鎖の頭（区切っていない卓は自分）
  function chainHeads(sid) {
    const live = st.tables.filter((t) => t.session_id === sid && !t.voided);
    return live.filter((t) => !st.tables.some((x) => x.next_table_id === t.table_id)).map((t) => t.table_id);
  }
  /* C4 §3b・§5：精算の内訳を区切りごとに（式は変えない＝卓ごとの tableView の数を出すだけ）。
   * 鍵が違う区切り（split_same でない）で前の卓に枚の行が残っている時だけ、その欄に［直す］＝今の値を出し、打った値を extra_set（前の卓のまま） */
  // 5w §5（v2.3 §1 の10）：リーグの日の区切りの名＝行の半荘の名（hanText）・最後の部分で行が無い＝「次の半荘から」
  function lgRange(head, v, i, from, upto) {
    const L = (k) => { const r = v.rows.find((y) => y.no === k); return r ? hanText(head, r.hanchan_id, k) : null; };
    if (upto < from && i < v.parts.length - 1) return partName(i, from, upto) + '（半荘なし）';
    if (i === v.parts.length - 1) return L(from) ? L(from) + 'から' : '次の半荘から';
    return from === upto ? L(from) : L(from) + '〜' + L(upto);
  }
  function splitHtml(sid, partial) {
    let h = '';
    for (const head of chainHeads(sid)) {
      const v = chainView(st, head);
      if (v.parts.length < 2) continue;
      v.parts.forEach((p, i) => {
        const from = i === 0 ? 1 : v.splits[i - 1].upto + 1, upto = i < v.splits.length ? v.splits[i].upto : v.nextNo - 1; // DUPVOID §2：生きた回の数
        const range = lgOn(head) ? lgRange(head, v, i, from, upto) : i === v.parts.length - 1 ? hanText(null, null, from) + 'から' : from === upto ? hanText(null, null, from) : upto < from ? partName(i, from, upto) + '（半荘なし）' : from + '〜' + hanText(null, null, upto); // 3n
        const fix = i < v.splits.length && !v.splits[i].same && st.extras.some((e) => e.table_id === p.table_id);
        h += '<p class="sec" data-part="' + i + '">' + esc(range) + '</p><div class="list" data-part-t="' + esc(p.table_id) + '">';
        for (const w of p.windows) {
          const bits = [];
          if (!partial) bits.push('半荘 ' + fmtPt(w.hanPt10));
          for (const { kind, label } of KINDS) if (p.used[kind] && !fix) bits.push(label + ' ' + fmtCnt(w[kind]) + '枚');
          if (!fix) for (const c of custList([p])) bits.push(c.name + ' ' + fmtCnt((c.by[w.member_id] || { n: 0 }).n) + '枚');
          if (!fix) for (const c of outList([p])) bits.push(c.name + ' ' + (c.by[w.member_id] || { n: 0 }).n + '枚');
          h += '<div class="li"><span class="b">' + esc(w.name) + '</span><span class="li-v">' + esc(bits.join('・')) + '</span></div>';
          if (!fix || shut()) continue;
          // A35 §7-4b：前の卓の［直す］＝チップ・祝儀（使う物）＋自由な項目（c:<id>・外へ払う種は符号なし・0〜999・［±］なし）。値は窓の枚／種の by
          const fk = KINDS.filter(({ kind }) => p.used[kind]).map(({ kind, label }) => ({ kind, label, n: w[kind] }))
            .concat([true, false].flatMap((z) => (p.cust || []).filter((c) => c.sum0 === z)).map((c) => ({ kind: c.kind, label: c.name, n: c.by[w.member_id] || 0, out: !c.sum0 })));
          for (const { kind, label, n, out } of fk) {
            const nT = out ? String(n) : fmtCnt(n);
            const on = fixing && fixing.t === p.table_id && fixing.m === w.member_id && fixing.kind === kind;
            const key = esc(p.table_id + '|' + w.member_id + '|' + kind);
            h += '<div class="li li-sub" data-fixrow="' + key + '"><span>' + esc(label) + '</span><span class="li-v">' + (on
              ? '<input class="box" id="sFixV" inputmode="numeric" value="' + esc(nT) + '" autocomplete="off" aria-label="' + esc(w.name) + 'の' + esc(label) + 'の枚">' + (out ? '' : '<button type="button" class="btn-s" id="sFixNeg" aria-label="＋−を替える">±</button>') + '<button type="button" class="btn-s" id="sFixGo">入れる</button>'
              : '<b class="r-fixv">' + nT + '</b>枚<button type="button" class="btn-s" data-fix="' + key + '"' + (closingOn() || goHome ? ' disabled' : '') + '>直す</button>') + '</span></div>';
          }
        }
        h += '</div>';
        if (fix && fixing && fixing.err && fixing.t === p.table_id) h += '<p class="err" id="sFixErr">' + esc(fixing.err) + '</p>';
      });
    }
    return h;
  }
  function wireFix() {
    for (const b of el.querySelectorAll('[data-fix]')) b.onclick = () => { const [t, m, kind] = b.dataset.fix.split('|'); const r0 = st.extras.find((e) => e.table_id === t && e.member_id === m && e.kind === kind); fixing = { t, m, kind, out: (tableView(st, t).cust || []).some((c) => c.kind === kind && !c.sum0), bv: r0 ? r0.version : 0 }; render(); const i = el.querySelector('#sFixV'); if (i) i.focus(); };
    const neg = el.querySelector('#sFixNeg'), go = el.querySelector('#sFixGo'), inp = el.querySelector('#sFixV');
    if (neg) neg.onclick = () => { const x = toInt(inp.value); if (!Number.isNaN(x)) inp.value = fmtCnt(-x); };
    if (go) go.onclick = () => {
      const x = toInt(String(inp.value).replace(/^\+/, ''));
      if (fixing.out && !(x >= 0 && x <= 999)) { fixing = { ...fixing, err: '枚は 0〜999 の整数です。' }; render(); return; }
      if (Number.isNaN(x) || Math.abs(x) > 999) { fixing = { ...fixing, err: '枚は −999〜999 の整数です。' }; render(); return; }
      // LOSTUPD §3b：base_version＝［直す］を押した時に握った版（押した時の st の版は使わない＝他の端末の枚を黙って戻さない）。倉庫で当たる conflict は今の並びの帯
      const r = commit([{ op: 'extra_set', table_id: fixing.t, member_id: fixing.m, kind: fixing.kind, value: x, base_version: fixing.bv }]);
      if (!r.ok && r.err === 'conflict') { const row = st.extras.find((e) => e.table_id === fixing.t && e.member_id === fixing.m && e.kind === fixing.kind); fixing = { t: fixing.t, m: fixing.m, kind: fixing.kind, out: fixing.out, bv: row ? row.version : 0, err: '他の人が先に直しました。今の枚を出したので、もう一度入れてください。' }; render(); return; } // LOSTUPD §3b：今の版に握り直して今の枚を出す（次の［入れる］は通る）
      if (!r.ok) { fixing = { ...fixing, err: r.msg || '入れられませんでした。' + errText(r) }; render(); return; }
      fixing = null; render();
    };
  }
  function wireSeisan(d, revs) {
    const q = (x) => el.querySelector(x);
    const goMissing = () => {
      confirming = false;
      const m = d.s.missing[0];
      if (m && m.no) {
        const t = st.tables.filter((x) => x.session_id === d.sid)[(m.table || 1) - 1];
        const h = t && st.hanchans.find((x) => x.table_id === t.table_id && x.no === m.no);
        if (h) { setTable(t); startEntry(h.hanchan_id); return; } // D2：その回の卓を開いてから（卓が何卓でも番号と戻り先が合う）
      }
      toRoom();
    };
    // §3 settle_snap：content（精算の中身）・used（使った版）・missing（入っていない物の一覧＝n件のまま終えた時はここに残る）。at は倉庫の now()
    const doClose = () => {
      const s = d.s;
      const ss = st.sessions.find((x) => x.session_id === d.sid);
      // 使った版（S2 v1.1 D'）＝取り消していない卓だけ・卓は実際に使ったレート（倉庫は used の中身を見ない）
      const tabs = st.tables.filter((t) => t.session_id === d.sid && !t.voided);
      const used = {
        session: { session_id: d.sid, date: ss.date, rate: ss.rate, version: ss.version ?? 1 },
        tables: tabs.map((t) => ({ table_id: t.table_id, rate_mode: rateModeOf(t), rate: tableRate(t, ss), version: t.version ?? 1 })),
        hanchans: st.hanchans.filter((h) => tabs.some((t) => t.table_id === h.table_id)).map((h) => ({ hanchan_id: h.hanchan_id, table_id: h.table_id, version: h.version, cell_ver: h.cell_ver.slice(), order_version: h.order_version, tobi_version: h.tobi_version, yakitori_version: h.yakitori_version ?? 1 })),
      };
      goHome = !st.needs_upload; // A11：commit の中の送りが早く返る道（canSend 偽など）でも落とせるよう、先に立てる
      const r = commit([{ op: 'settle_snap', session_id: d.sid, rev: revs + 1, content: { ten: s.ten, pt10: s.pt10, pt10NoRate: s.pt10NoRate, out: s.out, outPt10NoRate: s.outPt10NoRate, pay: s.pay, sig: sessionSig(st, d.sid) }, used, missing: s.missing }]);
      confirming = false;
      closeErr = r.ok ? null : (r.msg || closeErrText(r));
      if (!r.ok) goHome = false;
      if (r.ok) viewSnap = false;
      if (homeTry()) return; // 並びに積まずに空のまま（起きない見込み・積んだら done で飛ぶ）
      render();
    };
    const pressClose = () => {
      if (goHome) return;
      if (lgNeedAsk(d.sid) && !lgOk) { lgAsk = 'seisan'; closeErr = null; render(); return; } // L：卓2つ以上は先に全部の卓を締める確かめ
      if (d.s.missing.length) { confirming = true; closeErr = null; render(); return; } // 1回目は確かめだけ
      doClose();
    };
    const END_Q = '#sCont, #sHome, #sTochu, #sClose2, #sLgGo'; // AU3（SIM-ZEN G2_NG 3）：［対局終了］の2度押しの2つ目が、終えた後の同じ所の［対局を続ける］［ホームへ戻る］・確かめの［対局終了］を押していた＝TAPDBL と同じ 0.4秒・30px の捨て
    if (q('#sClose')) q('#sClose').onclick = (ev) => { quietTap(ev, END_Q); pressClose(); };
    if (q('#sCont')) q('#sCont').onclick = () => toRoom(); // 12-04：対局を続ける＝同じ部屋の卓の頁
    if (q('#sHome')) q('#sHome').onclick = () => location.assign('/'); // 12-04：ホームへ戻る（人が押した時だけ）
    if (q('#sLgGo')) q('#sLgGo').onclick = () => { if (goHome || closingOn()) return; lgAsk = false; lgOk = true; pressClose(); };
    if (q('#sLgNo')) q('#sLgNo').onclick = () => { lgAsk = false; lgOk = false; render(); };
    if (q('#sClose2')) q('#sClose2').onclick = (ev) => { quietTap(ev, END_Q); if (confirming && !goHome) doClose(); };
    if (q('#sBack')) q('#sBack').onclick = goMissing;
    if (q('#sGo')) q('#sGo').onclick = goMissing;
    if (q('#sSnap')) q('#sSnap').onclick = () => { viewSnap = true; render(); };
    if (q('#sNow')) q('#sNow').onclick = () => { viewSnap = false; render(); };
  }

  function plusMinus(mid, kind, add) {
    if (tabStop()) return { ok: false, err: 'tab' };
    if (writeBlocked()) return blockRes(); // ★写しに直に保存する前（applyOps より前）で止める★（± は commit を通らない・v3.1 naoshi）
    if (heldAny(outbox) || ndAt() >= 0) { pmErr = HELD_GATE; render(); return; } // P-b §1-2：± の門も同じ // P6g §4
    const r = applyOps(st, [{ op: 'extra_add', table_id: table.table_id, member_id: mid, kind, add, follow: true }], aopts());
    if (!r.ok) { pmErr = r.res && r.res.at === 'member_id' ? 'この人はこの卓の席にいないので、入れられませんでした' : '入れられませんでした'; render(); return; }
    pmErr = null; ruleNote = null; takuNote = null;
    st = r.state;
    if (!st.needs_upload) { addOpen(table.table_id, mid, kind, add); keep(OUTR, outbox); } // P-a §1-1：押した時に並びへ（needs_upload の部屋は写しが元）
    keep(KEYR, st); // ★並びを先・写しを後★
    clearTimeout(mergeTimer);
    mergeTimer = setTimeout(flushMerge, 300); // 2c-2f：最後の押しから 0.3秒で並べる（1秒未満で他の端末へ）
    render();
  }
  // P-a §1-1：並びの最後が open（sent_at・held 無し）なら同じ（卓・人・kind）の add に足す・無ければ op を足す（OPS_MAX なら閉じて新しい open）。add 0 の op・op 0 の組は外す
  function addOpen(tid, mid, kind, add) {
    const op0 = { op: 'extra_add', table_id: tid, member_id: mid, kind, add, follow: true };
    const last = outbox[outbox.length - 1];
    if (!(last && last.open && !last.sent_at && !last.held)) { outbox = [...outbox, { op_id: uuid(), ops: [op0], open: true }]; return; }
    const ops = last.ops.slice();
    const j = ops.findIndex((o) => o.op === 'extra_add' && o.table_id === tid && o.member_id === mid && o.kind === kind);
    if (j >= 0) { const a = ops[j].add + add; if (a) ops[j] = { ...ops[j], add: a }; else ops.splice(j, 1); }
    else if (ops.length >= OPS_MAX) { outbox = [...outbox.slice(0, -1), closeOpen(last), { op_id: uuid(), ops: [op0], open: true }]; return; } // open は常に最後の1つだけ
    else ops.push(op0);
    outbox = ops.length ? [...outbox.slice(0, -1), { ...last, ops }] : outbox.slice(0, -1);
  }
  // P-a §1-5：open の組を閉じる（＋noSend でなければ送る）。noSend＝読みの置き換えの前・開き直し
  function flushMerge(quiet, noSend) {
    clearTimeout(mergeTimer);
    if (gave()) return; // UNSENT-2TAB
    if (dead) return; // ★（止め1）古い頁（開き直した後の pagehide・flushNow）は何もしない＝古い配列で OUTR を上書きしない★
    if (writeBlocked()) return blockRes(); // 閉じた部屋では open の組は並びに残る（closedHold が数える）
    if (!outbox.some((g) => g && g.open)) return; // 自分の並びに open の組が無い＝保存しない
    outbox = outbox.map((g) => (g && g.open ? closeOpen(g) : g));
    keep(OUTR, outbox);
    if (noSend === true) return;
    sendOutbox(); if (!quiet && page === 'room') render();
  }
  const myFlush = () => flushMerge(true);
  flushNow = myFlush;

  function wireRoom() {
    const q = (s) => el.querySelector(s);
    mochiWire(); // mochi §4
    if (q('#rAdd')) q('#rAdd').onclick = (ev) => { if (Date.now() - eOkAt < 700 && Math.abs(ev.clientX - eOkX) < 24 && Math.abs(ev.clientY - eOkY) < 24) return; if (tabStop()) return; if (!writeBlocked()) needTable(() => startEntry(null)); }; // DBLTAP：［入れる］の2度押しの2回目は捨てる
    // D2 止め1：リーグの日で L でない人は卓の席を決めない（選んだ人はそのまま点を入れる所へ＝席は hanchan_start の seats だけ）
    for (const b of el.querySelectorAll('[data-seats]')) b.onclick = () => { if (tabStop()) return; if (!shut()) needTable(() => { picking = pickOf({ seats: preSeats() || [], only: !nonL(table), lwOk: true }); page = 'pick'; render(); }); };
    if (q('#rDay')) q('#rDay').onchange = (e) => { viewSid = e.target.value; setTable(closedTable()); render(); }; // 5v §3
    for (const b of el.querySelectorAll('[data-tk]')) b.onclick = () => { nextNote = null; pickTaku(b.dataset.tk); }; // 5w §3：卓の表はいつも今の回戦
    // LGMIX §4（12-08）：もう一方のルール（rules_alt／rules_alt2）の在る日は［＋卓］で組を選ぶ・無い日はすぐ主の卓
    if (q('#rLwSwap')) q('#rLwSwap').onclick = () => { if (writeBlocked() || shut() || !table) return; const t = tOf(table.table_id); const s0 = stopT(t) ? [] : (baseSeats(st, t.table_id, t.rules.players).seats || []).filter(actOf); /* STOPTAKU：やめた卓から開いても古い席を入れない */ picking = pickOf({ seats: s0, lwOk: true, lwSwap: true }); entry = null; page = 'pick'; render(); };
    if (q('#rLwSwapN')) q('#rLwSwapN').onclick = () => { if (writeBlocked() || shut() || !table || !canRule()) return; if (ruleMem === null) loadRuleMem(); /* S2-1：人数が替わる時の覚え（A20 と同じ） */ const id = table.table_id, sd = seatDraft.get(id), t = tOf(id), ls = lastSeats(); const tS = t && t.rules && Array.isArray(t.seats) && t.seats.length === t.rules.players && t.seats.every(actOf) && !liveIn(t.table_id) && (!ls || ls.length !== t.rules.players) ? t.seats : null; /* SIM N3：人数を替えた後（鎖の最後に半荘なし）は卓の席＝前の半荘の人数の席を出さない（押すと黙って人数が戻る） */ const s0 = ((sd && sd.han === chainHan(id) ? sd.seats : null) || tS || ls || preSeats() || []).filter(actOf); picking = pickOf({ seats: s0.slice(), lwOk: true, lwSwap: true }); entry = null; page = 'pick'; render(); };
    if (q('#rTakuAdd')) q('#rTakuAdd').onclick = () => { if (writeBlocked()) return; if (altsOf(table.session_id).length) { takuPick = !takuPick; render(); return; } addTaku(null); };
    if (q('#rTakuMain')) q('#rTakuMain').onclick = () => addTaku(null);
    if (q('#rTakuAlt')) q('#rTakuAlt').onclick = () => addTaku('alt');
    if (q('#rTakuAlt2')) q('#rTakuAlt2').onclick = () => addTaku('alt2');
    if (q('#rTochu')) q('#rTochu').onclick = () => { page = 'tochu'; render(); };
    if (q('#rRireki')) q('#rRireki').onclick = () => { page = 'rireki'; render(); }; // RIREKI
    for (const sw of el.querySelectorAll('.r-kt-sw')) { // TAKUSWIPE：開いた時は選んだ卓の表へ送る・指で動かしたら横の卓の名と選んだ卓（読み直しまで）を替える
      const no = Number(sw.dataset.kai), nm = el.querySelector('.r-kt-nm[data-kai="' + no + '"]'), pgs = [...sw.children];
      const at = pgs.find((x) => x.dataset.tk === sw.dataset.at); if (at) sw.scrollLeft = at.offsetLeft - pgs[0].offsetLeft;
      sw.onscroll = () => { const x = sw.scrollLeft; let best = pgs[0]; for (const q of pgs) if (Math.abs(q.offsetLeft - pgs[0].offsetLeft - x) < Math.abs(best.offsetLeft - pgs[0].offsetLeft - x)) best = q; if (nm && nm.textContent !== best.dataset.nm) nm.textContent = best.dataset.nm; kaiPick.set(no, best.dataset.tk); };
    }
    if (q('#rNearOn')) q('#rNearOn').onclick = () => nearPress('on');
    if (q('#rShareTop')) q('#rShareTop').onclick = async () => { // SHARE v2.1 §2-4：2度押しは1回（押している間は止める）
      if (shareWait) return;
      shareWait = true; shareMsg = null; render();
      let m = null;
      try { m = await onShare(); } finally { shareWait = false; }
      if (dead) return;
      shareMsg = m || null; render();
    };
    if (q('#rNext')) q('#rNext').onclick = () => { if (!writeBlocked()) nextPick(); }; // 5w §3［次の対局へ］
    if (q('#rTkDel')) q('#rTkDel').onclick = () => { if (!table || writeBlocked()) return; const hd = tableChain(st, table.table_id)[0]; if (chainPts(hd)) { takuDel = hd; render(); return; } takuVoid(hd, true); };
    if (q('#rTkDel2')) q('#rTkDel2').onclick = () => { if (takuDel) takuVoid(takuDel, true); };
    if (q('#rTkDelNo')) q('#rTkDelNo').onclick = () => { takuDel = null; render(); };
    el.querySelectorAll('[data-tkback]').forEach((b) => { b.onclick = () => takuVoid(b.dataset.tkback, false); });
    if (q('#rSeisan')) q('#rSeisan').onclick = () => { page = 'seisan'; viewSnap = false; confirming = false; closeErr = null; render(); };
    if (q('#rLgRes')) q('#rLgRes').onclick = () => { page = 'seisan'; result = true; viewSnap = false; render(); }; // LGFIX v4 F5b
    const toEnd = () => { page = 'seisan'; viewSnap = false; confirming = false; closeErr = null; endAsk = true; render(); };
    if (q('#rEnd')) q('#rEnd').onclick = (ev) => { quietTap(ev, '#sClose, #sClose2, #sLgGo'); if (closingOn() || goHome) return; /* AU3：2度押しの2つ目が精算の頁の同じ所の［対局終了］を押して確かめを飛ばさない */ if (table && lgNeedAsk(table.session_id) && !lgOk) { lgAsk = 'room'; render(); return; } toEnd(); };
    if (q('#rLgGo')) q('#rLgGo').onclick = () => { if (closingOn() || goHome) return; lgAsk = false; lgOk = true; toEnd(); };
    if (q('#rLgNo')) q('#rLgNo').onclick = () => { lgAsk = false; lgOk = false; render(); };
    for (const b of el.querySelectorAll('.r-no')) b.onclick = () => { if (!shut()) startEntry(b.dataset.h); };
    for (const b of el.querySelectorAll('.r-pm')) b.onclick = () => plusMinus(b.dataset.m, b.dataset.k, Number(b.dataset.a));
  }
  function wirePick() {
    const q = (s) => el.querySelector(s);
    const inp = q('#pNew');
    inp.addEventListener('input', drawCand);
    inp.addEventListener('compositionend', drawCand);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) pRegister(); });
    q('#pAdd').onclick = pRegister;
    mbWire();
    el.querySelectorAll('[data-ptk]').forEach((b) => { b.onclick = () => lwTo(b.dataset.ptk); });
    for (const b of q('#pBase').querySelectorAll('[data-pick]')) b.onclick = () => { if (seat(b.dataset.pick)) renderPick(); };
    wireHist(); // FIX2 §9
    q('#pGo').onclick = (ev) => { quietTap(ev, '#ePeople, #vRoom button, #vRoom a');
      const seats = picking.seats.slice(), only = picking.only, fromRule = picking.fromRule, t = tOf(picking.tid);
      if (!t) { el.querySelector('#pErr').textContent = 'この卓は無くなりました。戻って卓を選んでください。'; return; }
      if (t.rules.players !== picking.n) { picking.tid = t.table_id; picking.n = t.rules.players; picking.reN = true; picking.reK = null; if (!picking.carry) picking.carry = {}; if (!picking.tobiM) picking.tobiM = []; if (!picking.yakiM) picking.yakiM = []; renderPick(); return; } // A20 §1-2：選んでいる間に人数が替わった
      if (picking.nx) { nextGo(); return; } // 5w §3：［次の対局へ］の人＝直送（並びに積まない）
      const ch = tableChain(st, t.table_id);
      // 取り消していない半荘が0本の卓だけ、卓の席を倉庫へ（op table_seats・only でも同じ）。半荘が在る時は送らない（entry.seats＝半荘の席）
      // A20 §4：鎖に回が在っても、鎖の最後の卓に自分の回が無く席が違えば送る（3→4 で4人目のチップ・lib と倉庫は通す）
      // D2 §3 止め1：リーグの日で L でない人は送らない（table_seats は L だけ＝送ると held）
      const none = (ids) => !st.hanchans.some((h) => ids.includes(h.table_id) && !h.voided);
      if (!nonL(t) && (none(ch) || (none([t.table_id]) && cn(t.seats || []) !== cn(seats)))) {
        const r = commit([{ op: 'table_seats', table_id: t.table_id, seats }]);
        if (!r.ok) { el.querySelector('#pErr').textContent = r.msg || '卓の席を残せませんでした。もう一度押してください。'; return; }
      }
      const carry = picking.carry || {}, tobiM = picking.tobiM || [], yakiM = picking.yakiM || [], seen0 = Number.isInteger(picking.seen0) ? picking.seen0 : seenN(t.table_id), kai0 = Number.isInteger(picking.kai0) ? picking.kai0 : curKai(st, t.table_id); // 4n v3 (4) ／ 5w §1 止め1
      picking = null;
      pickedK.add(t.table_id); // NINZUU-KAE §3：どの選ぶ頁からでも［始める］で印
      kumiDraft.delete(t.table_id);
      if (only || fromRule) { toRoom(); return; } // NINZUU-START：ルール替えの直後の選ぶ頁は卓の頁へ（席は上の table_seats と pickedK で次の［点を入れる］に渡る）
      const tSeats = lgDay(t) && isL() && cn(t.seats || []) !== cn(seats); // L A23：L の［人を替える］は保存の時に table_seats も（L でない人はその半荘だけ）
      seatDraft.delete(t.table_id);
      entry = { picked: true, tSeats, seats, tid: t.table_id, K: comboOf(t.rules), no: chainView(st, t.table_id).nextNo, R: t.rules, cells: seats.map((m) => (Object.prototype.hasOwnProperty.call(carry, m) ? carry[m] : '')), lost: '0', marks: [], tobiR: seats.map((m, i) => (tobiM.includes(m) ? i : -1)).filter((i) => i >= 0), yakiR: seats.map((m, i) => (yakiM.includes(m) ? i : -1)).filter((i) => i >= 0), carry, seen0, kai0 }; // 4n 止め1 ／ A20 §3：点は人ごとに戻す（外した人の点は carry に残る＝送らない）・E1：［飛び賞］の印（1200 と同じ形・無いと描く所の e.tobiR.includes で落ちる＝CI 45891321404 d2 B4）
      page = 'edit'; render();
    };
  }
  function wireCand() {
    const q = (s) => el.querySelector(s);
    if (q('#pBack')) q('#pBack').onclick = async () => { // 3x：戻して入れる＝倉庫が ok の後だけ・押した時の選ぶ頁のままの時だけ席に入れる
      const mid = q('#pBack').dataset.m, p0 = picking;
      const ok = await sendDirect(backH, restoreOps(mid), () => { if (page === 'pick' && picking === p0 && el.querySelector('#pCand')) drawCand(); });
      if (!ok) return;
      backH.key = null;
      if (page === 'pick' && picking === p0) { const i = el.querySelector('#pNew'); if (i) i.value = ''; pickDone(mid); } else render();
    };
    if (q('#pOther')) q('#pOther').onclick = () => { const i = q('#pNew'); i.value = q('#pOther').dataset.n + '2'; drawCand(); i.focus(); };
  }
  function wireEdit() {
    const q = (s) => el.querySelector(s);
    q('#eOk').onclick = (ev) => { eOkAt = Date.now(); eOkX = ev.clientX; eOkY = ev.clientY; entryNext(); };
    for (const inp of el.querySelectorAll('[data-c]')) {
      inp.addEventListener('input', liveUpdate);
      // 勧めた残りは押せば値になる（全部を選ぶ＝打てば上書き）
      inp.addEventListener('focus', () => { const lt = lastTap(Number(inp.dataset.c)); if (lt !== null) { inp.value = boxNum(lt); liveUpdate(); inp.select(); return; } if (inp.value.trim() !== '' || !inp.placeholder) return; inp.value = inp.placeholder; liveUpdate(); inp.select(); });
      // 絵 nyuryoku4 ③＝枠の素点は「20,100」と区切って見せる（打っている間はそのまま・離れたら区切る）
      inp.addEventListener('blur', () => { const v = toInt(inp.value); if (!Number.isNaN(v)) { inp.value = boxNum(v); readCells(); fitInp([inp]); } });
    }
    fitInp([...el.querySelectorAll('[data-c]'), q('#eLost')]); // NAMEALL6：開いた時の値（直す時の 1,234,500 等）も欄に入る大きさ
    if (q('#eLost')) q('#eLost').addEventListener('input', liveUpdate);
    // 数字鍵盤（A17＝kenban.mjs の wireKeypad）：箱に入った時の最初の数の鍵は中身を置き換える（勧めた残りも打ち直せる）・入ってすぐ − 1 0 は −10
    if (q('#eKp')) wireKeypad(el, { boxes: () => [...el.querySelectorAll('[data-c]'), ...(q('#eLost') ? [q('#eLost')] : [])], spec: () => KP_SPEC, onChange: liveUpdate });
    if (q('#ePeople')) q('#ePeople').onclick = () => { readCells(); if (!tOf(entry.tid)) return; reNPick(); picking.reN = false; render(); }; // A20 §3：人を替えても打った点は人ごとに残す
    if (q('#eAlt')) q('#eAlt').onclick = () => { const a = entry && entry.alt; if (!a) return; toRoom(); prefill = a; openPrefill(); }; // DUPVOID §1 (b)
    if (q('#eVoid')) q('#eVoid').onclick = () => { const r = commit([{ op: entry.voided ? 'hanchan_unvoid' : 'hanchan_void', hanchan_id: entry.hanchan_id }]); if (r && r.err === 'conflict' && r.at && r.at.what === 'kai_old') { eErrSay().textContent = kaiOldUnvoidT(r.at.kai); return; } /* STALEPT §5b */ if (r && r.msg) { eErrSay().textContent = r.msg; return; } toRoom(); }; // P6g §4：門で止めたら部屋へ戻らず字
    // E1［飛び賞］：押せばもらう印・もう1回で外す（何人でも）。鍵盤は閉じない（［上家］と同じ）
    // A29［焼鳥］：押せばやきとりの印・もう1回で外す（何人でも）。［飛び賞］と同じ（鍵盤は閉じない）
    for (const b of el.querySelectorAll('[data-yaki]')) {
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.onclick = () => {
        readCells();
        const i = Number(b.dataset.yaki);
        entry.yakiR = entry.yakiR.includes(i) ? entry.yakiR.filter((x) => x !== i) : [...entry.yakiR, i];
        b.setAttribute('aria-pressed', String(entry.yakiR.includes(i)));
      };
    }
    for (const b of el.querySelectorAll('[data-tobi]')) {
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.onclick = () => {
        readCells();
        const i = Number(b.dataset.tobi);
        entry.tobiR = entry.tobiR.includes(i) ? entry.tobiR.filter((x) => x !== i) : [...entry.tobiR, i];
        b.setAttribute('aria-pressed', String(entry.tobiR.includes(i)));
        const x = el.querySelector('#eErr'); if (x && TOBI_NG.includes(x.textContent)) x.textContent = ''; // TOBIWASURE §2：消すのはこの止めの字だけ
      };
    }
    // A13［上家］：押せば印・もう1回で外す。鍵盤が開いていても箱から focus を外さない（鍵盤を閉じない＝頁がずれず押した手が逃げない）
    for (const b of el.querySelectorAll('[data-kam]')) {
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.onclick = () => {
        readCells();
        entry.marks = tapMark(eRules().R, entry.cells.map(toInt), entry.marks, Number(b.dataset.kam)); // 2人の同点は相手の印を外す（ラジオ）
        const er = q('#eErr'); if (er && er.textContent) er.style.visibility = 'hidden'; // 3m：字を消しても場所は残す（下の［直す］［取り消す］が上へ跳ねない）
        liveUpdate();
      };
    }
  }

  const onHide = () => flushMerge(true);
  window.addEventListener('pagehide', onHide);

  // ── 読み直しの時計（2d §3）：開いた時・送りで並びが空になった時・10秒ごと（頁が見えている間だけ）・見えた時・'online' の時 ──
  const poll = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState === 'visible') { tabSee(); sync(); } }, POLL_MS);
  const tick = setInterval(refreshTag, 2000); // 30秒の札を出す（描くのは札が変わった時だけ）
  const onVis = () => { if (document.visibilityState === 'visible') { tabSee(); sync(); } };
  const onTab = (ev) => { if (ev.type !== 'storage' || ev.key === TABK) tabSee(); };
  const onShow = (ev) => { if (!ev.persisted || dead || !gave()) return; if (grabDrafts(true).length) tabCover(uid, false); else location.reload(); }; // ［戻る］で前の頁がそのまま出た時
  window.addEventListener('storage', onTab); window.addEventListener('focus', onTab); window.addEventListener('pageshow', onShow);
  const onOnline = () => { kick(); sync(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('online', onOnline);
  unmountPrev = () => {
    flushMerge(true, true);
    dead = true;
    ownerPage(null);
    clearInterval(poll); clearInterval(tick); clearTimeout(retryTimer); clearTimeout(mergeTimer); clearTimeout(gapTimer); clearTimeout(firstTimer); clearTimeout(psTimer); // 4i
    leaveChan(); // 2c-2f：部屋を出る・別の部屋へ移る時は合図から外す
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('storage', onTab); window.removeEventListener('focus', onTab); window.removeEventListener('pageshow', onShow);
    window.removeEventListener('pagehide', onHide); // P-a 止め1：mount ごとに足した pagehide を外す
    if (flushNow === myFlush) flushNow = null; // P-a（naoshi 任意）：108・109 の flushNow も古い頁を呼ばない
  };
  mounted = true;
  // UNSENT-OWNER-A：案内から元の人で戻った時＝［ログインし直す］の後と同じ（並び・印・写しには触らない）
  ownerPage({ as: uid, relogin, gave, tab: () => grabDrafts(true), take: () => { try { sessionStorage.setItem(TAKE, OUTR); } catch { /* 番号は開き直しで新しくなる＝印が無くても取れる */ } }, back: () => { if (dead) return; if (stopped === 'login') { stopped = null; loginErr = null; } retryN = 0; rerender(); tabSee(); kick(); sync(); } });
  joinChan(); // 2c-2f：控えの channel_key で合図に入る（無ければ最初の mj_read の後に roomInfo で入る）
  render();
  if (!sync() && firstWait && offline()) firstDone('offline'); // 開いた時（読み終えたら並びを送る）・4i：電波なしで開いた＝待たない
  // D2 §3：リーグの対局は開いた時に日を決める（L＝開いている日か今日で session_add・L でない入＝開いている日を読むだけ）
  tgOpen(); // ID-TSUNAGU §2b：開いた時に1回（入室とは別・失敗しても開く）
  if (LG && !table && !shut() && !stopped) needTable(() => render(), false); // 5v：見るだけは開いた時に日を作らない
}
