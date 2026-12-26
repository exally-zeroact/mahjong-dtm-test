/* gamen-namae.mjs — ★登録の後に名前（使う前に必ず）★（ID-TSUNAGU 定め memory/mahjong_tataki_2026-11-20/id_tsunagu_sadame_v1.md v4.1 §1・§2b）
 * =============================================================================
 * nameGate(user[, { rpc, errText, uuid }])＝gamen-core の afterLogin が呼ぶ（io を渡さない時は gamen-core の物）（needLogin・showLogin の続き・ホームの currentUser の道の全部）。
 * - 倉庫 mj_my_name(null) で自分の名前を読む。★読めない時（電波・切れ）は通す★・null と確かめた時だけ「あなたの名前」の画面（1欄＋［決める］）。
 *   決めるまで他を出さない（返す Promise を決めた後に解く＝頁は続きを描かない）。名がある人はこの端末に印を置き、次からは読まない。
 * - 決めた返しの linked（終えた部屋でつないだ物）は黙ってそのまま（12-05 司さん「いっかい繋いだならそれでええ・違うやどうや出すな」）。
 * ★窓に説明の字を足さない★（題・欄・釦だけ）。★他の人のアドレス・user_id は出さない★（自分の名前しか扱わない）。
 */
import { nameOk } from '../lib/tsunagi.mjs';
import { rpc as coreRpc, errText as coreErr, uuid as coreUuid, otherHere, inRoomUrl } from './gamen-core.mjs'; // 循環の import（呼ぶ時にだけ使う）＝画面の試験の差し替えた gamen-core の rpc もそのまま通る

const NAMED = (uid) => 'mj-named:' + uid;
export function named(uid) { try { return localStorage.getItem(NAMED(uid)) === '1'; } catch { return false; } }
function markNamed(uid) { try { localStorage.setItem(NAMED(uid), '1'); } catch { /* 次も倉庫を読むだけ */ } }
const NAME_ERR = '名前は1〜20字です';

export async function nameGate(user, io0) {
  const io = io0 || { rpc: coreRpc, errText: coreErr, uuid: coreUuid };
  if (!user || typeof user.id !== 'string' || typeof io.rpc !== 'function') return;
  if (typeof document === 'undefined') return; // 画面の無い所（node の試験）＝出す所が無い＝通す
  if (named(user.id)) return;
  let r;
  try { r = await io.rpc('mj_my_name', { p_name: null }, user.id); } catch { return; }
  if (!r || r.ok !== true) return; // 読めない＝通す（§1）
  if (typeof r.name === 'string' && r.name) { markNamed(user.id); return; }
  if (r.name !== null) return;
  await askName(user, io);
}

function askName(user, io) {
  return new Promise((done) => {
    const old = document.getElementById('nmGate');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'nmGate'; box.className = 'nm-gate';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'nmTitle');
    box.innerHTML = '<div class="nm-card"><p class="nm-ttl" id="nmTitle">あなたの名前</p>'
      + '<input class="nm-in" id="nmIn" type="text" maxlength="20" autocomplete="off" aria-labelledby="nmTitle">'
      + '<p class="err" id="nmErr"></p><button type="button" class="btn btn-main" id="nmGo">登録</button></div>';
    document.body.appendChild(box);
    const inp = box.querySelector('#nmIn'), btn = box.querySelector('#nmGo'), err = box.querySelector('#nmErr');
    let busy = false;
    const go = async () => {
      if (busy) return; // 2度押しは1回だけ送る
      const c = nameOk(inp.value);
      if (!c.ok) { err.textContent = NAME_ERR; return; }
      // UNSENT-OWNER-B2：別の人でログイン中＝その人の名を書き換えない。今の人で頁を始め直す（部屋の URL のままだと、その人が部屋に入ってしまうのでホームへ）
      if (otherHere(user.id)) { if (inRoomUrl()) location.replace('/'); else location.reload(); return; }
      busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); err.textContent = '';
      let r;
      try { r = await io.rpc('mj_my_name', { p_name: c.name }, user.id); } catch (e) { r = { ok: false, err: 'net' }; }
      busy = false; btn.disabled = false; btn.setAttribute('aria-busy', 'false');
      if (r && r.ok === true) {
        markNamed(user.id);
        box.remove();
        done();
        return;
      }
      err.textContent = r && r.err === 'bad' ? NAME_ERR : io.errText ? io.errText(r || { err: 'net' }) : NAME_ERR;
    };
    btn.onclick = go;
    inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    try { inp.focus(); } catch { /* 前に出せなくても打てる */ }
  });
}

