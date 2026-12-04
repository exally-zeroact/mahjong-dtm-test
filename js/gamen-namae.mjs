/* gamen-namae.mjs — ★登録の後に名前（使う前に必ず）★（ID-TSUNAGU 定め memory/mahjong_tataki_2026-11-20/id_tsunagu_sadame_v1.md v4.1 §1・§2b）
 * =============================================================================
 * nameGate(user[, { rpc, errText, uuid }])＝gamen-core の afterLogin が呼ぶ（io を渡さない時は gamen-core の物）（needLogin・showLogin の続き・ホームの currentUser の道の全部）。
 * - 倉庫 mj_my_name(null) で自分の名前を読む。★読めない時（電波・切れ）は通す★・null と確かめた時だけ「あなたの名前」の画面（1欄＋［決める］）。
 *   決めるまで他を出さない（返す Promise を決めた後に解く＝頁は続きを描かない）。名がある人はこの端末に印を置き、次からは読まない。
 * - 決めた返しの linked（終えた部屋でつないだ物）が在れば、画面の上に1回だけ「過去の n 部屋の「○○」をあなたにつなぎました ［違う］」。
 *   ［違う］＝今回つないだ全部を本人の member_unlink（倉庫が unlink の済みを書く）。
 * ★窓に説明の字を足さない★（題・欄・釦だけ）。★他の人のアドレス・user_id は出さない★（自分の名前しか扱わない）。
 */
import { nameOk, pastLine } from '../lib/tsunagi.mjs';
import { rpc as coreRpc, errText as coreErr, uuid as coreUuid } from './gamen-core.mjs'; // 循環の import（呼ぶ時にだけ使う）＝画面の試験の差し替えた gamen-core の rpc もそのまま通る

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
  try { r = await io.rpc('mj_my_name', { p_name: null }); } catch { return; }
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
      + '<p class="err" id="nmErr"></p><button type="button" class="btn btn-main" id="nmGo">決める</button></div>';
    document.body.appendChild(box);
    const inp = box.querySelector('#nmIn'), btn = box.querySelector('#nmGo'), err = box.querySelector('#nmErr');
    let busy = false;
    const go = async () => {
      if (busy) return; // 2度押しは1回だけ送る
      const c = nameOk(inp.value);
      if (!c.ok) { err.textContent = NAME_ERR; return; }
      busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); err.textContent = '';
      let r;
      try { r = await io.rpc('mj_my_name', { p_name: c.name }); } catch (e) { r = { ok: false, err: 'net' }; }
      busy = false; btn.disabled = false; btn.setAttribute('aria-busy', 'false');
      if (r && r.ok === true) {
        markNamed(user.id);
        box.remove();
        const line = pastLine(r.linked);
        if (line) showPast(line, r.linked, io);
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

/* 名を決めた後の1行（1回だけ・頁の一番上）。［違う］＝今回つないだ部屋ごとに本人の member_unlink（終えた部屋でも1つだけの組で通る） */
function showPast(line, linked, io) {
  const bar = document.createElement('div');
  bar.id = 'nmPast'; bar.className = 'nm-past';
  bar.innerHTML = '<span id="nmPastT"></span><button type="button" class="btn-s" id="nmPastNo">違う</button><span class="err" id="nmPastErr"></span>';
  bar.querySelector('#nmPastT').textContent = line;
  document.body.insertBefore(bar, document.body.firstChild);
  const no = bar.querySelector('#nmPastNo');
  let busy = false;
  no.onclick = async () => {
    if (busy || typeof io.uuid !== 'function') return;
    busy = true; no.disabled = true;
    const left = [];
    for (const x of linked) {
      let r;
      try { r = await io.rpc('mj_write', { p_room_id: x.room_id, p_op_id: io.uuid(), p_ops: [{ op: 'member_unlink', member_id: x.member_id }] }); } catch { r = { ok: false, err: 'net' }; }
      if (!r || r.ok !== true) left.push(x);
    }
    busy = false; no.disabled = false;
    if (!left.length) { bar.remove(); return; }
    linked = left; // 外せなかった部屋だけ残してもう一度押せる
    bar.querySelector('#nmPastErr').textContent = io.errText ? io.errText({ err: 'net' }) : '';
  };
}
