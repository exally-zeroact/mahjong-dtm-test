// 見切れの測り（司さん 12-07「画面の見切れはどんなサイズのスマホでも対応させろ」）＝全部の頁・状態・幅・エンジンで、横へはみ出す・切れる字・切れる釦を数える。
// node tests/e2e/mikire-e2e.cjs <作業木> [--chromium|--webkit|--both] [--self] [ONLY=page,...] [W=320,375]
//   既定は WebKit（CI の gamen の脚と同じ）。ONLY＝頁（index,taikyoku,room,league,senseki,login,invite,namae,tensu,hayami,machi）か 頁/状態。W＝測る幅（縦の幅か 568x320 の形）。
//   出し＝C:/Users/zeroa/reports/mikire/result.tsv（page,state,width,engine,kind,selector,detail）・shots/ に頁ごとの一番悪い絵（CI では MIKIRE_OUT か ./mikire-out）。
//   ★0 の時だけ exit 0★。--self＝わざと壊した物（600px の箱・切れる字・押し出した釦 ほか）が全部赤になるかを数え「mikire-e2e self: n/n 赤」。
// 台は gamen_2b／l2／c23／k2 の写し：本物の html・css・js を自分の http で配り、gamen-core だけ偽の倉庫（/__rpc）へ向けた包みに差し替える。
// ★外へ出る呼びは全部止めて数える（0 でなければ赤）★＝本物の倉庫には1本も届かない（supa-config も 127.0.0.1 に向ける）。
// 測り方：状態は 390x844 で作り、幅を替えて測る。見切れが出た（状態,幅）だけ、その幅で頁を作り直して測り直す（字を縮める部品 fit-num は描いた時の幅で決まる＝作り直した方を正にする）。
// 状態は手で並べた物（長い名前・多い半荘・3人と4人・鍵盤・窓）に加え、各状態の見えている釦を1つずつ押して新しく出た画面も測る（深さ SWEEP_DEPTH・既定 2）。
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require(require.resolve('playwright', { paths: [process.cwd(), path.resolve(process.argv[2] || '.'), 'C:/Users/zeroa/Exally-test'] }));
const ROOT = path.resolve(process.argv[2] || '.');
{ // 12-11 NOW35：MEASURE の TIGHT と js/fit-num.mjs の NM5_TIGHT が違えば測りが嘘になる＝止める
  const m = /NM5_TIGHT = "([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'js/fit-num.mjs'), 'utf8'));
  const t = /const TIGHT = '(\.[^']+)'/.exec(fs.readFileSync(__filename, 'utf8'));
  if (!m || !t || m[1] !== t[1] || !fs.readFileSync(path.join(ROOT, 'css/gamen.css'), 'utf8').includes(m[1] + ' { max-width: calc(5em + 2px); }')) { console.log('✗ NM5_TIGHT・mikire の TIGHT・gamen.css の狭い所の並びが違う'); process.exit(1); } }
const ARGV = process.argv.slice(3);
const SELF = ARGV.includes('--self');
// UPDBANNER（12-08）：BAND=1／--band＝各状態で「新しい版があります」の帯を出し、見えている押せる物が全部、どこかへ動かせば帯に被らず押せるかを数える（赤＝kind band）
const BAND = ARGV.includes('--band') || process.env.BAND === '1';
const ENGINES = ARGV.includes('--both') ? ['webkit', 'chromium'] : ARGV.includes('--chromium') ? ['chromium'] : ['webkit'];
const argOf = (k) => { const a = ARGV.find((x) => x.startsWith(k + '=')); return a ? a.slice(k.length + 1) : process.env[k] || ''; };
const ONLY = argOf('ONLY').split(',').filter(Boolean);
const SHOT_ALL = process.env.SHOT === '1';
const OUT = process.env.MIKIRE_OUT || (process.platform === 'win32' ? 'C:/Users/zeroa/reports/mikire' : path.join(process.cwd(), 'mikire-out'));
const DEPTH = Number(process.env.SWEEP_DEPTH || 2);
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ── 幅（縦は幅の約2.1倍・横は端末の実寸） ── */
const PORTRAIT = [280, 320, 360, 375, 390, 393, 412, 414, 430, 440].map((w) => ({ w, h: Math.round(w * 2.1), tag: String(w) }));
const LANDSCAPE = [[568, 320], [667, 375], [844, 390], [932, 430]].map(([w, h]) => ({ w, h, tag: w + 'x' + h }));
let SIZES = [...PORTRAIT, ...LANDSCAPE];
if (argOf('W')) {
  SIZES = argOf('W').split(',').filter(Boolean).map((t) => { const m = /^(\d+)(?:x(\d+))?$/.exec(t.trim()); if (!m) { console.log('✗ W の形が違う ' + t); process.exit(2); } const w = +m[1], h = m[2] ? +m[2] : Math.round(w * 2.1); return { w, h, tag: m[2] ? w + 'x' + h : String(w) }; });
}

/* ── 偽の gamen-core（l2 の写し＋ログインの窓は本物の部品を偽の sb で出す） ── */
const STUB = `export * from '/js/__core_real.mjs';
import { afterLogin as __afterLogin } from '/js/__core_real.mjs';
window.__pend = 0;
export async function currentUser() { return window.__out ? null : { id: window.__uid, email: 'mikire-long-address-for-width@example.invalid' }; }
export async function needLogin(cb, onOut) { const u = await currentUser(); if (u) { await __afterLogin(u); cb(u); return; } if (onOut) onOut(); showLogin(cb); }
async function call(fn, args) {
  window.__pend++;
  try {
    const r = await fetch('/__rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn, args, dev: window.__dev, uid: window.__uid }) });
    return await r.json();
  } catch (e) { return { data: null, error: { message: String((e && e.message) || e) } }; }
  finally { window.__pend--; }
}
window.__chans = {};
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
const fakeAuth = { onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }, getSession: async () => ({ data: { session: null } }), signOut: async () => ({}),
  signInWithPassword: async () => ({ error: { message: 'Invalid login credentials' } }), signUp: async () => ({ error: { message: 'User already registered' } }),
  resetPasswordForEmail: async () => ({}), updateUser: async () => ({ error: { message: 'New password should be different from the old password.' } }) };
export function sb() { return { auth: fakeAuth, rpc: call,
  channel(key) { const c = { on(t, ev, cb) { (window.__chans[key] = window.__chans[key] || []).push(cb); return c; }, subscribe(cb) { if (cb) cb('SUBSCRIBED'); return c; }, send() { return Promise.resolve('ok'); } }; return c; },
  removeChannel() { return Promise.resolve(); } }; }
export async function rpc(fn, args) {
  if (navigator.onLine === false) return { ok: false, err: 'offline' };
  const r = await call(fn, args);
  if (r.error) { const st = r.status || 0; if (st === 401 || st === 403) return { ok: false, err: 'mj_session' }; if (!st) return { ok: false, err: 'net' }; return { ok: false, err: 'server', detail: r.error.message, status: st }; }
  const d = r.data;
  if (!d || typeof d !== 'object') return { ok: false, err: 'server', detail: '返しが object でない' };
  return d;
}
let ui = null;
export function showLogin(cb) {
  if (!ui) {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    ui = globalThis.ExallyLogin.mount({ app: '麻雀の点数・精算', brand: '🀄 麻雀〜do the math〜', brandSub: '',
      theme: { bg: v('--c-haikei'), card: v('--c-men'), line: v('--c-sen'), accent: v('--c-kon'), accentDark: v('--c-kon'), title: v('--c-ji'), muted: v('--c-ji-usui'), ink: v('--c-ji'), link: v('--c-kon'), danger: v('--c-aka'), shadow: 'rgba(0,0,0,.08)' },
      note: '一度ログインすれば、次からは自動で入れます。戦績はアカウントごとに残ります。', sb: { auth: fakeAuth }, onLogin() {} });
  }
  ui.show();
}
`;

/* ── 偽の倉庫（l2 の写し：lib の applyOps を当てる・リーグも持つ） ── */
let LIB = null, RL = null, R4 = null, R3 = null, FX = null, FXMIX = null;
const DB = new Map();
let CFG = {};   // 状態ごと：noName（名前の門）・roomsFail（ホームの読み失敗）
const pad = (n) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); })();
const NOW = () => new Date().toISOString();
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const ME = 'u1';
// 長い名前（名前は20字まで＝20字ちょうど・全角と幅の広い英字）
const LONG = ['りゅうのすけ', 'こっちゃん', '寿限無寿限無五劫の擦り切れ海砂利水魚の', 'WWWWWWWWWWWWWWWWWWWW', 'ながいなまえのひとですよこれはほんとう', '山田太郎左衛門之助丸', 'ＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭＭ', '佐藤', '鈴木一郎', 'あいうえおかきくけこさしすせそたちつてと', '高橋', '中村'];
// NAMEWRAP（12-11 コンサル）：よくある長さの名前（5字のかな・こっちゃ/ん が表の頭で折れていた）
const MID = ['こっちゃん', 'たかおさん', 'まっちゃん', 'よしひろ', 'ゆうすけ', 'つかさ'];
const SHORT = ['山田', '鈴木', '佐藤', '高橋', '加藤', '中村', '渡辺', '松本', '伊藤', '小林'];
const NAMES = () => [...new Set([...LONG, ...MID, ...SHORT])].sort((a, b) => b.length - a.length); // 測る名前（長い順＝短い名前が長い名前の中で当たらない）
const LONGROOM = '金曜の夜の長い長い名前の麻雀部屋ですよ本当に長いのです四十字まであと少しだけ'; // 40字（部屋名の上限）
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
function fakeApply(R, ops, uid) {
  let st = clone(R.st); st.rules = R.rules;
  const days = clone(R.days);
  for (const op0 of ops) {
    const op = clone(op0);
    let lg = null;
    if (op.op === 'session_add' && op.league_id) {
      lg = R.leagues.find((l) => l.league_id === op.league_id);
      if (!lg || lg.voided) return { ok: false, err: 'bad', what: 'league_id' };
      delete op.league_id;
    }
    if (op.op === 'table_add') delete op.alt;
    const r = LIB.applyOps(st, [op], { roomRules: R.rules, now: NOW(), direct: op.op === 'table_rules', role: roleOf(R, uid) || 'nyu' });
    if (!r.ok) return r.res;
    st = r.state; st.rules = R.rules;
    if (op0.op === 'session_add' && op0.league_id) {
      const s = st.sessions.find((x) => x.session_id === op.session_id);
      s.league_id = lg.league_id;
      days.push({ session_id: s.session_id, rules: clone(lg.rules), rules_alt: null });
    }
    if (op.op === 'table_add') {
      const t = st.tables.find((x) => x.table_id === op.table_id);
      const d = days.find((x) => x.session_id === op.session_id);
      if (d) t.rules = clone(d.rules);
    }
  }
  return { ok: true, st, days };
}
function mkRoom(rid, { names = SHORT.slice(0, 4), rules = R4, name = '会' + rid, closed = false, kind = 'shared' } = {}) {
  let st = LIB.emptyState(); st.rules = rules;
  const r = names.length ? LIB.applyOps(st, names.map((n, i) => ({ op: 'member_add', member_id: 'm' + (i + 1), name: n })), { roomRules: rules, now: NOW(), role: 'kan' }) : { ok: true, state: st };
  if (!r.ok) throw new Error('mkRoom ' + JSON.stringify(r.res));
  DB.set(rid, { kind, name, rules, closed, read_ver: 1, channel_key: 'ch-' + rid, st: r.state, results: new Map(), roles: { u2: 'nyu' }, owner: ME, leagues: [], days: [], hist: [] });
  return DB.get(rid);
}
function mkLeague(rid, o) {
  const R = DB.get(rid);
  const lg = { league_id: o.league_id, name: o.name || '金曜リーグ', date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: o.rules.players, rules: o.rules, rules_alt: null, version: 1, l_uid: ME, voided: false };
  R.leagues.push(lg); return lg;
}
function seed(rid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, ME); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; delete o.loaded; delete o.absent; return o; };
function stPart(st, keep) {
  const o = stOut(st);
  const sids = new Set(o.sessions.filter(keep).map((s) => s.session_id));
  const tids = new Set(o.tables.filter((t) => sids.has(t.session_id)).map((t) => t.table_id));
  o.sessions = o.sessions.filter((s) => sids.has(s.session_id)); o.tables = o.tables.filter((t) => tids.has(t.table_id));
  o.hanchans = o.hanchans.filter((h) => tids.has(h.table_id)); o.extras = o.extras.filter((x) => tids.has(x.table_id)); o.settles = (o.settles || []).filter((x) => sids.has(x.session_id));
  return o;
}
const lgOut = (l, uid) => ({ league_id: l.league_id, name: l.name, date_from: l.date_from, date_to: l.date_to, rank_by: l.rank_by, min_games: l.min_games, players_main: l.players_main, rules: l.rules, rules_alt: l.rules_alt, version: l.version, voided: l.voided, l: l.l_uid === uid });
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  const room = { kind: R.kind, name: R.kind === 'shared' ? R.name : undefined, role: roleOf(R, uid), owner: roleOf(R, uid) === 'owner', closed: R.closed, rules: R.rules, channel_key: R.channel_key, ...(R.kind === 'shared' && typeof CFG.near === 'boolean' ? { near: CFG.near } : {}) }; // NEARBY：出ているか
  if (a.p_what === 'history') return { ok: true, groups: clone(R.hist).sort((x, y) => y.max_id - x.max_id), more: false, next_before: null };
  if (a.p_what === 'league') {
    const l = R.leagues.find((x) => x.league_id === args.league_id);
    if (!l) return { ok: false, err: 'bad', what: 'league_id' };
    if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
    const days = R.days.filter((d) => (R.st.sessions.find((s) => s.session_id === d.session_id) || {}).league_id === l.league_id);
    const p = stPart(R.st, (s) => s.league_id === l.league_id); p.sessions = p.sessions.map((s) => { const c = { ...s }; delete c.league_id; return c; });
    return { ok: true, read_ver: R.read_ver, room, league: lgOut(l, uid), days: clone(days), st: p };
  }
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  const o = stPart(R.st, (s) => !s.league_id);
  const st = { ...o, v: 3, members: o.members.map((m) => ({ ...m, n: 0, last: null })), loaded: o.sessions.map((s) => s.session_id), absent: [] };
  return { ok: true, read_ver: R.read_ver, room, st, leagues: R.leagues.map((l) => lgOut(l, uid)) };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  if (R.closed) return { ok: false, err: 'bad', at: 'closed' };
  const r = fakeApply(R, a.p_ops, uid);
  if (!r.ok) { R.results.set(a.p_op_id, r); return r; }
  R.st = r.st; R.days = r.days; R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
function myRooms(uid) {
  if (CFG.roomsFail) return { ok: false, err: 'server' };
  return { ok: true, rooms: [...DB.entries()].filter(([, R]) => roleOf(R, uid)).map(([rid, R], i) => ({ room_id: rid, kind: R.kind, name: R.name, role: roleOf(R, uid), owner: roleOf(R, uid) === 'owner', closed: R.closed, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), last_write_at: new Date(Date.UTC(2026, 11, 1) - i * 60000).toISOString() })) };
}
function rpcFake(fn, args, uid) {
  if (fn === 'mj_read') return mjRead(uid, args);
  if (fn === 'mj_write') return mjWrite(uid, args);
  if (fn === 'mj_my_rooms') { if (args.p_deleted) return { ok: true, rooms: [] }; return myRooms(uid); }
  if (fn === 'mj_my_name') return args.p_name == null ? { ok: true, name: CFG.noName ? null : SHORT[0] } : { ok: true, name: args.p_name, linked: [] };
  if (fn === 'mj_my_rules') return { ok: true, rules: {} };
  if (fn === 'mj_room_create') { const rid = 'new' + (DB.size + 1); mkRoom(rid, { names: [], name: args.p_name || '対局', kind: args.p_name ? 'shared' : 'solo' }); return { ok: true, room_id: rid, kind: args.p_name ? 'shared' : 'solo', channel_key: 'ch-' + rid }; }
  if (fn === 'mj_room_join') return { ok: false, err: 'mismatch' };
  if (fn === 'mj_near') return CFG.nearRows ? { ok: true, rooms: [LONGROOM, 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', '卓', LONGROOM, 'あ'].map((n, i) => ({ room_no: String(10000000 + i), name: n, owner_name: i % 2 ? null : (i ? 'WWWWWWWWWWWWWWWWWWWW' : '山田太郎左衛門之助丸') })) } : { ok: true, rooms: [] }; // NEARBY：長い部屋名と持ち主の名
  if (fn === 'mj_near_set') return { ok: false, err: 'bad', what: 'league' }; // NEARBY：出せない字を出す
  if (fn === 'mj_account') return args.p_what === 'my_stats' ? (CFG.fxBig || CFG.fxBig7 || CFG.fxBig8 ? big10(clone(FX)) : CFG.fx10 ? ren10(clone(FX)) : CFG.fxLgAp ? lgAp(clone(FX)) : clone(CFG.fxMix ? FXMIX : FX)) : { ok: false, err: 'bad' };
  if (fn === 'mj_my_names') return { ok: true, rev: 0, groups: [] };
  return { ok: true };
}

/* ── 配る（作業木の中身・gamen-core だけ包みへ）。--self は selfCss を頁に足す ── */
let PORT = 0, EXT = [];
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    let o = {}; try { o = JSON.parse(body); } catch (_) { /* 空 */ }
    let d; try { d = rpcFake(o.fn, o.args || {}, o.uid); } catch (e) { d = { ok: false, err: 'server', detail: String(e.message) }; }
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: d, error: null, status: 200 })); return;
  }
  if (u.startsWith('/auth/v1/') || u.startsWith('/rest/v1/')) { r.writeHead(404, { 'content-type': 'application/json' }); r.end('{}'); return; } // 偽の倉庫の外の道＝何も返さない
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(STUB); return; }
  if (u === '/js/__core_real.mjs') u = '/js/gamen-core.mjs';
  if (u === '/js/supa-config.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(`window.SUPA = { url: 'http://127.0.0.1:${PORT}', key: 'fake-anon-key-mikire', env: 'test' };`); return; }
  if (u === '/js/sw-reg.js' && !BAND) { /* BAND＝本物を配る（SW は block で navigator に無い＝登録はせず帯の口だけ） */ r.writeHead(200, { 'content-type': MT['.js'] }); r.end('/* 試験では端末の控えを使わない */'); return; }
  if (u === '/') u = '/index.html';
  if (/^\/r(\/[^/]*)?$/.test(u)) u = '/taikyoku.html'; // vercel.json の rewrites と同じ（招待・URL で入る）
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f);
  r.writeHead(200, { 'content-type': MT[ext] || 'application/octet-stream' });
  if (CFG.outOn && u === '/lib/room-state.mjs') { // CUSTOM-B1a：札の止め（not_yet）を外す前に「払う額」の節を測る＝この状態だけ wait を false にして配る
    const s = fs.readFileSync(f, 'utf8'), a = 'wait: x.sum0 === false && xs.some((e) => e.value !== 0)'; if (!s.includes(a)) throw new Error('not_yet の止めの字が無い'); r.end(s.replace(a, 'wait: false')); return;
  }
  r.end(fs.readFileSync(f));
});

/* ── 測る（頁の中で走る）。返し＝[{ kind, sel, detail }] ── */
function MEASURE(fitSel) {
  const TIGHT = '.r-tc .nm5'; // js/fit-num.mjs の NM5_TIGHT と同じ（下の起動で突き合わせる）
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const out = [], hit = new Set();
  const CS = new Map(); const S = (e) => { let s = CS.get(e); if (!s) { s = getComputedStyle(e); CS.set(e, s); } return s; };
  const r1 = (n) => Math.round(n);
  const selOf = (e) => {
    const part = (x) => { let s = x.tagName.toLowerCase(); if (x.id) return '#' + x.id; const c = [...x.classList].filter((k) => !/^(on|open|is-)/.test(k)).slice(0, 2); if (c.length) s += '.' + c.join('.'); const d = [...x.attributes].find((a) => a.name.startsWith('data-') && a.name !== 'data-ready' && !a.name.startsWith('data-envbar')); if (d) s += '[' + d.name + ']'; return s; };
    if (e.id) return '#' + e.id;
    const chain = [part(e)]; let p = e.parentElement, n = 0;
    while (p && p !== document.body && n < 3) { const s = part(p); chain.unshift(s); if (p.id) break; p = p.parentElement; n++; }
    return chain.join(' > ');
  };
  const txt = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const visible = (e) => {
    if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const s = S(e); if (s.display === 'none' || s.visibility === 'hidden') return false;
    const b = e.getBoundingClientRect(); return b.width > 0.5 && b.height > 0.5;
  };
  // dyn＝描いた時の幅で js が字の大きさ等を決めた所（style に font-size／white-space）＝幅を替えただけでは描き直さない＝その幅で作り直して測り直す
  const push = (kind, e, detail) => { const k = kind + '|' + selOf(e); if (hit.has(k)) return; hit.add(k); out.push({ kind, sel: selOf(e), detail: detail + (txt(e) ? ' 「' + txt(e) + '」' : ''), dyn: !(fitSel && (e.closest(fitSel) || e.querySelector(fitSel))) && !!(e.closest('[style*="font-size"], [style*="white-space"]') || e.querySelector('[style*="font-size"], [style*="white-space"]')) }); };
  const de = document.documentElement, body = document.body;
  const sw = Math.max(de.scrollWidth, body.scrollWidth);
  if (sw > vw + 1) out.push({ kind: 'hscroll', sel: 'html', detail: 'scrollWidth ' + sw + ' > ' + vw });
  // 先祖の切り（overflow が visible でない箱）で見える横の範囲を出す。fixed は先祖の切りを抜ける
  const clipX = new Map(), hardX = new Map(); // 要素 → [左,右]（全部の切り／hidden・clip だけ＝流して出せない切り）
  const rangeOf = (e) => {
    if (clipX.has(e)) return [clipX.get(e), hardX.get(e)];
    let all = [0, vw], hard = [0, vw];
    const p = e.parentElement;
    if (p && p !== de && S(e).position !== 'fixed') {
      const [pa, ph] = rangeOf(p);
      all = pa.slice(); hard = ph.slice();
      const ps = S(p);
      if (ps.overflowX !== 'visible') {
        const b = p.getBoundingClientRect(), l = b.left + p.clientLeft, rr = l + p.clientWidth;
        all = [Math.max(all[0], l), Math.min(all[1], rr)];
        if (ps.overflowX === 'hidden' || ps.overflowX === 'clip') hard = [Math.max(hard[0], l), Math.min(hard[1], rr)];
      }
    }
    clipX.set(e, all); hardX.set(e, hard); return [all, hard];
  };
  const els = [...body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'BR', 'OPTION', 'svg', 'path', 'g', 'rect', 'circle', 'line', 'polyline', 'text'].includes(e.tagName) && !(e.closest('svg') && e.tagName !== 'svg'));
  const vis = new Set(els.filter(visible));
  const isUi = (e) => e.matches('button, a[href], .btn, .btn-s, [role="button"], input:not([type="hidden"]), select, textarea, summary');
  // 中身（字と子）の横の幅が箱の内側（padding の箱）を越える px。::after 等の見えない押す所は数えない（scrollWidth は数えてしまう）
  // NAMEALL：中の子が hidden／clip で切っている字（.nm5 の…）は、その子の箱で切った幅で数える（切れた字は子が見せていない＝親の外へは出ない）
  const over = (e) => {
    if (!e.clientWidth || !e.firstChild) return 0;
    const rs = []; const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.textContent.trim()) continue;
      let lo = -1e9, hi = 1e9; for (let q = n.parentElement; q && q !== e; q = q.parentElement) { const qs = getComputedStyle(q); if (/hidden|clip/.test(qs.overflowX)) { const qb = q.getBoundingClientRect(); lo = Math.max(lo, qb.left); hi = Math.min(hi, qb.right); } }
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const x of rg.getClientRects()) { if (x.width <= 0.5 || x.height <= 0.5) continue; const L = Math.max(x.left, lo), R = Math.min(x.right, hi); if (R - L > 0.5) rs.push({ left: L, right: R }); }
    }
    if (!rs.length) return 0;
    const b = e.getBoundingClientRect(), l = b.left + e.clientLeft, rr = l + e.clientWidth;
    return Math.max(Math.max(...rs.map((x) => x.right)) - rr, l - Math.min(...rs.map((x) => x.left)));
  };
  const overP = (e) => { // 小数の幅で（clientWidth は丸める）
    if (!e.firstChild) return 0;
    const rg = document.createRange(); rg.selectNodeContents(e);
    const rs = [...rg.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5); if (!rs.length) return 0;
    const b = e.getBoundingClientRect(), cs = getComputedStyle(e), l = b.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), rr = b.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
    return Math.max(Math.max(...rs.map((x) => x.right)) - rr, l - Math.min(...rs.map((x) => x.left)));
  };
  let lwFz = null;
  // NAMEALL（12-11 テスト版 280 の点を入れる行で名前の欄が 0 幅に潰れた＝見えない物は他の測りが飛ばす）：名前の箱が潰れて字が見えないのは赤
  for (const e of body.querySelectorAll('.nm5')) { if (!(e.textContent || '').trim() || !e.parentElement || !vis.has(e.parentElement)) continue; const s0 = S(e); if (s0.display === 'none' || s0.visibility === 'hidden') continue; const w0 = e.getBoundingClientRect().width; if (w0 < 0.5 * parseFloat(s0.fontSize)) push('name5', e, '名前の箱が潰れて字が見えない（幅 ' + r1(w0) + 'px）'); const tight = e.matches(TIGHT); const mw = parseFloat(s0.maxWidth); if (tight && !(mw <= 6 * parseFloat(s0.fontSize) + 2.5)) push('nm5max', e, '名前の箱の最大幅が5字＋…分を越える（' + s0.maxWidth + '）＝6字からも…にならない'); const t6 = (e.textContent || '').trim(); if (tight && [...t6].length > 5) { const rg6 = document.createRange(); rg6.selectNodeContents(e); if (rg6.getBoundingClientRect().width <= e.getBoundingClientRect().width + 0.05 && !(e.scrollWidth > e.clientWidth)) push('name6full', e, '6字からの名前「' + t6 + '」が…にならず全部出る'); } if (!tight) { // 12-11 21:05 司さん「この画面は名前長くてもはいるやろが」：広い所で、行に全部入るのに…で切る＝赤
      const rgF = document.createRange(); rgF.selectNodeContents(e); const fw = rgF.getBoundingClientRect().width, eb = e.getBoundingClientRect();
      if (fw > eb.width + 0.5) { // NAMEALL3（コンサル：箱の最大幅で測ると切れても「入らない」になる）：最大幅を外してみて、字が全部出て、上の箱（6段）の中に収まり（釦は scrollWidth に出ない）画面も横にはみ出さなければ「入るのに切った」
        const cR = (x) => x.getBoundingClientRect().right - parseFloat(S(x).borderRightWidth) - parseFloat(S(x).paddingRight); const anc = []; for (let a = e.parentElement, k = 0; a && a !== body && k < 6; a = a.parentElement, k++) anc.push([a, a.scrollWidth - a.clientWidth, eb.right <= cR(a) + 0.5]); // 前に名前が中に収まっていた箱は、外した後も収まる事（はみ出しを元から持つ箱＝戦績の数の行 でも見る）
        const sibs = []; for (let a = e, k = 0; a && a !== body && k < 3; a = a.parentElement, k++) for (const sb of a.parentElement ? a.parentElement.children : []) if (sb !== a) sibs.push([sb, sb.getBoundingClientRect().width]); // 表の数の列など横の箱を縮めて入ったのは「入る」にしない
        const dw0 = document.documentElement.scrollWidth, mw0 = e.style.maxWidth; e.style.maxWidth = 'none';
        const fw2 = rgF.getBoundingClientRect().width, eb2 = e.getBoundingClientRect();
        let fits = fw2 <= eb2.width + 0.5 && anc.every(([a, o, inside]) => a.scrollWidth - a.clientWidth <= Math.max(0, o) + 0.5 && (!inside || eb2.right <= cR(a) + 0.5)) && document.documentElement.scrollWidth <= dw0 + 0.5 && sibs.every(([sb, w]) => sb.getBoundingClientRect().width >= w - 0.5);
        for (let a = e, k = 0; fits && a && a !== body && k < 3; a = a.parentElement, k++) for (let sb = a.nextElementSibling; fits && sb; sb = sb.nextElementSibling) { const r = sb.getBoundingClientRect(); if (r.width && r.top < eb2.bottom && r.bottom > eb2.top && r.left < eb2.right - 0.5 && r.right > eb2.left) fits = false; }
        e.style.maxWidth = mw0;
        if (fits) push('namecutroom', e, '広い所の名前「' + t6 + '」が、行に入る（' + r1(fw) + 'px）のに…で切れる'); } } } // 12-11 NOW35：細いかな（りゅうのすけ）は 5em に入る＝字の数で数える
    // NAMEALL4（12-12 司さん 21:05 の戦績の絵「やまだたろ…」）：戦績の一覧（.s-tb＝順位の表・相手）は名前を切らない＝名前の欄が狭い時は行を2段にして名前に行の幅を全部渡す。名前の左から表の右端までに全部入るのに…で切れていたら赤
  // NAMEALL5（12-12 コンサル：人の頁 280 の題が右に 60px 空いているのに…）：見出しの題が切れる・2段に折れる時、‹戻る の右から右の釦（無ければ右端）までに今の字の大きさで1行に入るなら赤
  for (const h of body.querySelectorAll('.appbar h1')) { if (!h.getClientRects().length || !(h.textContent || '').trim()) continue; const bar = h.closest('.appbar'), bk = bar.querySelector('.back'); const rg = document.createRange(); rg.selectNodeContents(h); const tw = rg.getBoundingClientRect().width, hb = h.getBoundingClientRect(); const tops = new Set(); { const tw0 = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); for (let n = tw0.nextNode(); n; n = tw0.nextNode()) { const rn = document.createRange(); rn.selectNodeContents(n); for (const q of rn.getClientRects()) if (q.width > 0.5) tops.add(Math.round(q.top)); } } const lines = tops.size; /* 字の行だけ（.nm5 の箱の枠を行に数えない） */ if (!(tw > hb.width + 0.5 || lines > 1)) continue;
    const bs = S(bar), br = bar.getBoundingClientRect(); const L = bk && bk.getClientRects().length ? bk.getBoundingClientRect().right + 8 : br.left + parseFloat(bs.paddingLeft); let R = br.right - parseFloat(bs.paddingRight); for (const q of bar.querySelectorAll('.bar-r, .appbar-r')) if (q.getClientRects().length && q.getBoundingClientRect().width) R = Math.min(R, q.getBoundingClientRect().left - 8);
    const sv = [h.style.maxWidth, h.style.whiteSpace], ns = [...h.querySelectorAll('.nm5')].map((n) => [n, n.style.maxWidth]); h.style.maxWidth = 'none'; h.style.whiteSpace = 'nowrap'; for (const [n] of ns) n.style.maxWidth = 'none'; const nat = rg.getBoundingClientRect().width; h.style.maxWidth = sv[0]; h.style.whiteSpace = sv[1]; for (const [n, m] of ns) n.style.maxWidth = m;
    if (nat <= R - L - 0.5) push('titlecutroom', h, '見出しの題「' + (h.textContent || '').trim().slice(0, 20) + '」が、空き（' + r1(R - L) + 'px）に1行で入る（' + r1(nat) + 'px）のに' + (lines > 1 ? '2段に折れる' : '…で切れる')); }
  // NAMEALL6（12-12 司さん 280 の点の表「1位 45,000」が隣とくっつく・重なる）：別の箱（どちらも他方を中に持たない）の字どうしが、同じ高さで重なるか 2px より近い＝赤（textclash）
  { const clipR = new Map(); const clipOf = (e) => { if (!e || e === body || e === de) return [-1e9, -1e9, 1e9, 1e9]; if (clipR.has(e)) return clipR.get(e); let c = S(e).position === 'fixed' ? [-1e9, -1e9, 1e9, 1e9] : clipOf(e.parentElement).slice(); const ps = S(e); if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') { const b = e.getBoundingClientRect(); if (ps.overflowX !== 'visible') { c[0] = Math.max(c[0], b.left + e.clientLeft); c[2] = Math.min(c[2], b.left + e.clientLeft + e.clientWidth); } if (ps.overflowY !== 'visible') { c[1] = Math.max(c[1], b.top + e.clientTop); c[3] = Math.min(c[3], b.top + e.clientTop + e.clientHeight); } } clipR.set(e, c); return c; };
    const layer = (e) => { for (let a = e; a && a !== body; a = a.parentElement) { const p = S(a).position; if (p === 'fixed' || p === 'sticky' || p === 'absolute') return a; } return body; };
    const blk = (e) => { for (let a = e; a && a !== body; a = a.parentElement) { const d = S(a).display; if (d !== 'inline' && d !== 'contents') return a; } return body; };
    const T = []; const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { const p = n.parentElement; if (!p || !n.textContent.trim() || !vis.has(p) || p.closest('svg')) continue; const c = clipOf(p); const rg = document.createRange(); rg.selectNodeContents(n);
      for (const q of rg.getClientRects()) { if (q.width < 0.5 || q.height < 0.5) continue; const L = Math.max(q.left, c[0]), R = Math.min(q.right, c[2]), t = Math.max(q.top, c[1]), b = Math.min(q.bottom, c[3]); if (R - L < 0.5 || b - t < 0.5) continue; T.push({ L, R, t, b, B: blk(p), Y: layer(p), p, N: /^[+\-−±]?[0-9]/.test(n.textContent.trim()) }); } }
    T.sort((x, y) => x.t - y.t);
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length && T[j].t < T[i].b; j++) { const a = T[i], c = T[j]; if (a.B === c.B || a.Y !== c.Y || a.B.contains(c.B) || c.B.contains(a.B)) continue; const vo = Math.min(a.b, c.b) - Math.max(a.t, c.t); if (vo < 0.3 * Math.min(a.b - a.t, c.b - c.t)) continue; const gap = Math.max(c.L - a.R, a.L - c.R); /* NAMEALL7（コンサル 12-12：点の表「+1244.5」「−1049.9」がほぼくっつく＝数どうしは 6px 空ける） */ if (gap < (a.N && c.N ? 6 : 2)) push('textclash', a.p, '字が隣の字「' + (c.p.textContent || '').trim().slice(0, 12) + '」と' + (gap < 0 ? r1(-gap) + 'px 重なる' : 'くっつく（間 ' + Math.round(gap * 10) / 10 + 'px）')); } }
  // NAMEALL6（司さん「桁が増えても大丈夫か」）：数の字（±・桁・,・.）が自分の箱の外へ出る（真ん中寄せで左へ出る分も）＝赤（numover）
  for (const e of vis) { const s9 = S(e); if (s9.display === 'inline' || s9.display === 'contents') continue; let own = ''; for (const n of e.childNodes) if (n.nodeType === 3) own += n.textContent; own = own.trim(); if (!/^[+\-−±]?[0-9][0-9,.]*/.test(own) || !/[0-9]{3}|,/.test(own)) continue; const rg = document.createRange(); let L = 1e9, R = -1e9; for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 0.5) { L = Math.min(L, q.left); R = Math.max(R, q.right); } } if (!(R > L)) continue; const b = e.getBoundingClientRect(), bl = b.left + parseFloat(s9.borderLeftWidth), br = b.right - parseFloat(s9.borderRightWidth); const ov = Math.max(R - br, bl - L); if (ov > 0.5) push('numover', e, '数「' + own.slice(0, 14) + '」が箱の外へ ' + Math.round(ov * 10) / 10 + 'px'); }
  for (const e of body.querySelectorAll('table.s-tb .nm5')) { if (!(e.textContent || '').trim() || !vis.has(e.parentElement)) continue; const t6 = (e.textContent || '').trim(); const stb = e.closest('table.s-tb'); if (!e.matches(TIGHT)) { const rgS = document.createRange(); rgS.selectNodeContents(e); const fwS = rgS.getBoundingClientRect().width, ebS = e.getBoundingClientRect(); if (fwS > ebS.width + 0.5 && fwS <= stb.getBoundingClientRect().right - ebS.left - 4) push('sensekicut', e, '戦績の一覧の名前「' + t6 + '」が、行の幅に入る（' + r1(fwS) + 'px）のに…で切れる'); } }
  const overY = (e) => {
    if (!e.clientHeight || !e.firstChild) return 0;
    const rg = document.createRange(); rg.selectNodeContents(e);
    const rs = [...rg.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5); if (!rs.length) return 0;
    const b = e.getBoundingClientRect(), t = b.top + e.clientTop, bt = t + e.clientHeight;
    return Math.max(Math.max(...rs.map((x) => x.bottom)) - bt, t - Math.min(...rs.map((x) => x.top)));
  };
  const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const outBy = new Set();
  // smallrows＝表の形の点の表で、同じ行の「n位 素点」が 1行の列と 2行の列が混ざる（行の高さがそろわない・nm8-room-440 の2列目だけ折れた）
  for (const e of body.querySelectorAll('table.r-hyou:not(.r-stk)')) if (e.getClientRects().length) for (const tr of e.querySelectorAll('tbody tr')) { const ls = [...tr.querySelectorAll('td small')].map((x) => { const rg = document.createRange(); rg.selectNodeContents(x); return new Set([...rg.getClientRects()].filter((q) => q.width > 0.5).map((q) => Math.round(q.top))).size; }); if (ls.length > 1 && Math.min(...ls) !== Math.max(...ls)) { push('smallrows', tr, '同じ行の「n位 素点」が ' + ls.join('/') + ' 行（そろわない）'); break; } }
  for (const e of els) {
    if (!vis.has(e)) continue;
    const b = e.getBoundingClientRect(), s = S(e);
    const [all, hard] = rangeOf(e);
    // 1 out：見える部分が画面の左右を越える（一番外の物だけ）
    const L = Math.max(b.left, all[0] === 0 ? -1e9 : all[0]), R = Math.min(b.right, all[1] === vw ? 1e9 : all[1]);
    if (R - L > 0.5 && (L < -1 || R > vw + 1)) {
      let p = e.parentElement, inherited = false;
      while (p && p !== body) { if (outBy.has(p)) { inherited = true; break; } p = p.parentElement; }
      outBy.add(e);
      if (!inherited) push('out', e, 'L' + r1(L) + ' R' + r1(R) + ' > ' + vw);
    }
    // 2 text：hidden／clip／ellipsis の箱で字が切れる（横・縦）
    const clipBox = (s.overflowX === 'hidden' || s.overflowX === 'clip' || s.textOverflow === 'ellipsis');
    const ov = over(e);
    const isBack = e.matches('.appbar .back-t');
    const hdNm = e.matches('.r-hyou thead .nm, .r-lw-slot > span, .nm5'); // NAMEALL：.nm5（人の名前）も同じ決め＝5字までは切れたら赤・6字からは…でよい // LGTAKUWAKE：リーグの卓分けの札の名前も同じ決め // NAMEWRAP v3（12-11 司さん「デフォで5文字はいるように」）：表の頭の名前は6字からは…で切ってよい・5字までは切れたら赤（name5）
    const ov5 = hdNm ? overP(e) : 0; // 12-11 コンサル（b2 の絵 390「こっち…」）：…は 1px 未満のはみ出しでも出る＝名前は小数の幅で 0.05px を越えたら赤
    if (hdNm && ov5 > 0.05 && [...(e.textContent || '').trim()].length <= 5) push('name5', e, '5字までの名前が…で切れる（' + r1(ov5) + 'px 足りない）');
    if (e.matches('.r-lw-slot > span')) { const fz = s.fontSize; if (lwFz == null) lwFz = fz; else if (fz !== lwFz) push('lwsize', e, '卓分けの札で字の大きさが違う（' + lwFz + ' と ' + fz + '）'); } // 12-11 コンサル（b2 の絵 280）：頁の札は全部1つの大きさ
    else if (!hdNm && !isBack && clipBox && (e.innerText || '').trim() && ov > 1) push('text', e, '字の幅が箱を ' + r1(ov) + 'px 越える');
    // HDR280（12-13 コンサル：‹戻る は1行で …）：‹戻る の … は、全部の名が title で読めて、字が2字は見える幅（44px）ならよい。title が無い・44px より潰れたら赤
    if (isBack && clipBox && ov > 1) { const bk = e.closest('.back'), bw0 = e.getBoundingClientRect().width; if (!(bk && (bk.title || '').trim())) push('text', e, '‹戻る が …で切れるのに全部の名が title に無い（' + r1(ov) + 'px）'); else if (bw0 < 44) push('backcut', e, '‹戻る が …で ' + r1(bw0) + 'px まで潰れる（字が2字見えない）'); }
    const ovy = (s.overflowY === 'hidden' || s.overflowY === 'clip') && s.display !== 'inline' ? overY(e) : 0;
    if (ovy > 1 && (e.innerText || '').trim()) push('text', e, '字の高さが箱を ' + r1(ovy) + 'px 越える');
    // 3 spill：字を持つ箱（visible）の中身が箱の外へはみ出す
    if (!clipBox && ownText(e) && /^(block|inline-block|flex|inline-flex|grid|list-item|table-cell)$/.test(s.display) && ov > 1 && !isUi(e)) {
      // 12-07 麻雀席の頼み：はみ出した字が行（tr・無ければ親の箱）の中に全部収まり、行の中の他の字と重ならない時は見えている＝数えない（戦績 .s-cnt の作り）
      const box = e.closest('tr'); // 表の行の中だけ（親の箱まで広げると、壊し「字が箱からはみ出す」が緑になる＝自己確認で測った）
      const mine = []; for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); mine.push(...[...rg.getClientRects()].filter((x) => x.width > 0.5)); }
      const bb = box ? box.getBoundingClientRect() : null;
      const inRow = !!bb && mine.every((x) => x.left >= bb.left - 1 && x.right <= bb.right + 1 && x.top >= bb.top - 1 && x.bottom <= bb.bottom + 1);
      let clash = false;
      if (inRow) { const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n && !clash; n = tw.nextNode()) { if (!n.textContent.trim() || e.contains(n)) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const o of rg.getClientRects()) { if (o.width < 0.5) continue; if (mine.some((x) => x.left < o.right - 1 && x.right > o.left + 1 && x.top < o.bottom - 1 && x.bottom > o.top + 1)) { clash = true; break; } } } }
      if (!inRow || clash) push('spill', e, '字が箱の外へ ' + r1(ov) + 'px' + (!inRow ? ' 行の外' : ' 重なる'));
    }
    // 4 btn：押す物が切れる（hidden／clip の箱か画面）・字が釦からはみ出す・欄の字が切れる
    if (isUi(e)) {
      if (b.left < hard[0] - 1 || b.right > hard[1] + 1) push('btn', e, 'L' + r1(b.left) + ' R' + r1(b.right) + ' 見える ' + r1(hard[0]) + '〜' + r1(hard[1]));
      else if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') {
        if (e.readOnly && (e.value || '') && e.scrollWidth > e.clientWidth + 1) push('btn-text', e, '見せる欄の字 ' + e.scrollWidth + ' > ' + e.clientWidth); // 打つ欄は長い字を流して見せる＝数えない・見せるだけの欄（点）は切れたら赤
        else if (!e.value && e.placeholder) { // MIKIRE-PH：空の欄の薄い字（placeholder）は流して見られない＝入らなければ赤（12-08 幅280のログインで「6文字以上）」が切れていた）
          const ps = getComputedStyle(e, '::placeholder'), es = getComputedStyle(e);
          const cv = (window.__phCv ||= document.createElement('canvas').getContext('2d'));
          cv.font = [ps.fontStyle, ps.fontWeight, ps.fontSize, ps.fontFamily].join(' ');
          const tw = cv.measureText(e.placeholder).width, inner = e.clientWidth - parseFloat(es.paddingLeft) - parseFloat(es.paddingRight);
          if (tw > inner + 1) push('ph', e, '薄い字「' + e.placeholder + '」' + r1(tw) + ' > ' + r1(inner));
        }
      }
      else if (e.tagName !== 'SELECT' && ov > 1 && !e.matches('.r-lw-slot')) push('btn-text', e, '字が釦の外へ ' + r1(ov) + 'px');
    }
    // 5 fixed-v：fixed の窓の中の物が画面の上下を越え、流して出せない
    if ((b.bottom > vh + 1 || b.top < -1) && b.height > 0) {
      let p = e, fixedRoot = null, scrollOk = false;
      while (p && p !== body) {
        const ps = S(p);
        if ((ps.overflowY === 'auto' || ps.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1) { const pb = p.getBoundingClientRect(); if (pb.bottom <= vh + 1 && pb.top >= -1) scrollOk = true; }
        if (ps.position === 'fixed') { fixedRoot = p; break; }
        p = p.parentElement;
      }
      if (fixedRoot && !scrollOk) {
        let q = e.parentElement, inh = false;
        while (q && q !== fixedRoot.parentElement) { if (hit.has('fixed-v|' + selOf(q))) { inh = true; break; } q = q.parentElement; }
        if (!inh) push('fixed-v', e, 'top ' + r1(b.top) + ' bottom ' + r1(b.bottom) + ' 画面 ' + vh);
      }
    }
    // 6 numsplit：数（−99,900 等・2字以上）が途中で次の行へ折れる（MIKIRE 止め S2：280 幅で「1位 −9 / 9,900」）。BIG8（12-12 テスト版の絵 280：戦績の人の頁の合計「−1,140,025 / ,940」が2段）＝表の升だけでなく全部の箱で見る
    if (ownText(e)) {
      for (const n of e.childNodes) {
        if (n.nodeType !== 3) continue;
        if (n.textContent.includes('://')) continue; // URL（部屋の共有 #mUrl 等）は長い1語＝どこで折れてもよい（全部の箱へ広げた時に URL の中の数を赤に数えた・b8full3 18件）
        for (const m of n.textContent.matchAll(/[−\-+]?\d[\d,.]*\d/g)) {
          const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          const tops = new Set([...rg.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top)));
          if (tops.size > 1) { push('numsplit', e, '数「' + m[0] + '」が ' + tops.size + ' 行に折れる'); break; }
        }
      }
      // BIG8-YOMU（12-12）tinyname＝点の表の頭の名前の字が 8px（名前の下限 NM5_MIN）未満は赤（fitFive が前の…の幅を外さず測り直し、幅が変わるたびに 8.2→4.4px と縮み続けた）
      if (e.matches('.r-hyou thead .nm') && (e.textContent || '').trim()) { const fn = parseFloat(S(e).fontSize); if (fn < 7.95) push('tinyname', e, '表の頭の名前「' + e.textContent.trim() + '」の字が ' + Math.round(fn * 10) / 10 + 'px（8px 未満）'); }
      // BIG8-YOMU 直し（12-12 コンサル nm8-room-390「やま…」「りゅう…」）name5cut＝表の頭・順位の表の名前は 5字（＋6字からは…）が必ず入る＝先頭5字（6字からは＋「…」）が名前の箱より広いと赤／namegap＝頭の名前の字が升の内側の端から 3px 未満（隣の名前とくっつく）
      if (e.matches('.r-hyou thead .nm, .r-tc .nm5') && (e.textContent || '').trim()) {
        const t5 = [...e.textContent.trim()], es = S(e), n0 = e.firstChild;
        if (n0 && n0.nodeType === 3) {
          const rg5 = document.createRange(); rg5.setStart(n0, 0); rg5.setEnd(n0, t5.slice(0, 5).join('').length);
          const cvx = document.createElement('canvas').getContext('2d'); cvx.font = [es.fontStyle, es.fontWeight, es.fontSize, es.fontFamily].join(' ');
          const need = rg5.getBoundingClientRect().width + (t5.length > 5 ? cvx.measureText('…').width : 0);
          if (need > e.clientWidth + 0.5) push('name5cut', e, '名前「' + t5.join('') + '」の先頭5字' + (t5.length > 5 ? '＋…' : '') + '（' + r1(need) + 'px）が箱 ' + e.clientWidth + 'px に入らない');
          const th = e.closest('th');
          if (th && e.matches('.r-hyou thead .nm')) { const rgA = document.createRange(); rgA.selectNodeContents(e); const rb = rgA.getBoundingClientRect(), tb = th.getBoundingClientRect(), eb = e.getBoundingClientRect(), ov = rb.width > e.clientWidth + 0.5, L = ov ? eb.left : rb.left, R = ov ? eb.right : rb.right; /* はみ出す（…で切れる）名前は見えるのは箱の中だけ */ if (L - tb.left < 2.95 || tb.right - R < 2.95) push('namegap', e, '表の頭の名前「' + t5.join('') + '」が升の端から ' + r1(Math.min(L - tb.left, tb.right - R)) + 'px（3px 未満＝隣とくっつく）'); }
        }
      }
      // BIG8-YOMU（12-12 コンサル：280 の部屋の表で 8桁の pt が 7px＝読めない）tinynum＝数（2字以上）の字が 10px 未満は赤・numcomma＝pt（小数1桁の数）が 1,000 以上で「,」が無いのは赤（素点・額は「,」付き＝そろえる）
      const fz = parseFloat(S(e).fontSize);
      for (const n of e.childNodes) {
        if (n.nodeType !== 3) continue;
        const tx = n.textContent; if (tx.includes('://')) continue;
        if (fz < 9.95) { const m = tx.match(/[−\-+]?\d[\d,.]*\d/); if (m) { push('tinynum', e, '数「' + m[0] + '」の字が ' + Math.round(fz * 10) / 10 + 'px（10px 未満）'); break; } }
      }
      for (const n of e.childNodes) {
        if (n.nodeType !== 3) continue;
        const m = n.textContent.match(/(^|[^\d,.])([−\-+]?\d{4,}\.\d)(?![\d.])/); if (m) { push('numcomma', e, 'pt「' + m[2] + '」に「,」が無い'); break; }
      }
    }
  }
  // NAMEALL7 直し（fba0994 の絵 280：数の間を空けようとして4人の点の表が箱より広がり右の列が切れた）：4人までの点の表（頭の列＋4列まで）は箱（.r-hyou-wrap）に入る＝横に流れたら赤（hyouscroll）
  for (const w of body.querySelectorAll('.r-hyou-wrap')) { const t = w.querySelector('table.r-hyou'); if (!vis.has(w) || !t) continue; const r0 = (t.tHead && t.tHead.rows[0]) || t.rows[0]; if (!r0 || r0.cells.length > 5) continue; if (w.scrollWidth > w.clientWidth + 0.5) { let wk = ''; let wv = -1e9; for (const e of t.querySelectorAll('tbody td b, tbody td small, tfoot td b, tfoot td small')) { const rg = document.createRange(); rg.selectNodeContents(e); const v = rg.getBoundingClientRect().width - e.clientWidth; if (v > wv) { wv = v; wk = e.tagName.toLowerCase() + '「' + (e.textContent || '').trim().slice(0, 14) + '」' + S(e).fontSize + ' 字' + r1(rg.getBoundingClientRect().width) + '/升' + e.clientWidth; } } push('hyouscroll', t, '' + (r0.cells.length - 1) + '人の点の表が箱より ' + (w.scrollWidth - w.clientWidth) + 'px 広い（横に流れて右の列が切れる・一番きつい字 ' + wk + '）'); } }
  // NAMEALL7（コンサル 12-12：280 の点の表で長い数だけ小さく短い数だけ大きい＝そろわない）：同じ表の中の数の字（同じ札の種類＝b どうし・small どうし）は同じ大きさ＝違えば赤（numsize）
  for (const t of body.querySelectorAll('table')) { if (!vis.has(t)) continue; const sz = new Map(); for (const e of t.querySelectorAll('tbody td b, tfoot td b, tbody td small, tfoot td small')) { if (!vis.has(e) || !/^[+\-−±]?[0-9]/.test((e.textContent || '').trim())) continue; const k = e.tagName; if (!sz.has(k)) sz.set(k, new Map()); sz.get(k).set(Math.round(parseFloat(S(e).fontSize) * 2) / 2, e); } for (const [k, m] of sz) if (m.size > 1) { const ks = [...m.keys()].sort((x, y) => x - y); push('numsize', m.get(ks[0]), '同じ表の数（' + k.toLowerCase() + '）の字の大きさがそろわない（' + ks.join('／') + 'px）'); } }
  // 12-11 NOW35 labelsplit（戦績 280 で［4人打/ち］）：決まった字の釦・札（空白の無い 10字までの字）が字の途中で2行に折れるのは赤（縮めて1行に）
  for (const e of body.querySelectorAll('button, [role="tab"], .seg > *, .appbar .back')) { // NAMEALL7：‹戻る（‹ 戦績）も（12-12 テスト版の絵 280：「戦/績」の2段）
    if (!vis.has(e) || e.querySelector('.nm5')) continue;
    const tw2 = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); // 字の塊（1つの字の節）ごと＝別の字の塊どうしの間で折れるのは数えない
    for (let n2 = tw2.nextNode(); n2; n2 = tw2.nextNode()) {
      const tx = (n2.textContent || '').trim().replace(/^‹\s*/, ''); if (!tx || /\s/.test(tx) || [...tx].length > 10 || [...tx].length < 2) continue;
      const rg = document.createRange(); rg.selectNodeContents(n2);
      // NAMEALL7：行は縦に重なる字の塊を1行に数える（「‹」と「戦績」は字の形が違い上の位置が 1px ずれる＝同じ行を2行と数えていた）
      const tops = new Set(); { const ln = []; for (const x of [...rg.getClientRects()].filter((x) => x.width > 0.5)) { const o = ln.find((l) => Math.min(l.b, x.bottom) - Math.max(l.t, x.top) > 0.5 * Math.min(l.b - l.t, x.height)); if (o) { o.t = Math.min(o.t, x.top); o.b = Math.max(o.b, x.bottom); } else ln.push({ t: x.top, b: x.bottom }); } ln.forEach((l, i) => tops.add(i)); }
      if (tops.size > 1) { push('labelsplit', e, '釦の字「' + tx + '」が途中で ' + tops.size + ' 行に折れる'); break; }
    }
  }
  // 7 namesplit（NAMEWRAP 12-11）：人の名前が字の途中で次の行へ折れる。赤＝点の表（.r-hyou・表を広げて入れる所）では折れたら全部／他は 10px の字なら箱の幅に1行で入るのに折れた時（他は表の中・点を入れる行・名簿の、名前だけの欄＝字が名前そのものの時。窓の名前・札・文の中の名前は司さんの決め（表の頭）の外＝数えない）
  const NM = (window.__mkNames || []).filter((x) => x.length >= 2);
  if (NM.length) {
    const cv = (window.__nmCv ||= document.createElement('canvas').getContext('2d'));
    const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const p = n.parentElement; if (!p || !vis.has(p)) continue;
      const t = n.textContent; if (t.trim().length < 2) continue;
      const done = [];
      for (const nm of NM) {
        let i = t.indexOf(nm);
        while (i >= 0) {
          if (!done.some(([a, b]) => i < b && i + nm.length > a)) {
            done.push([i, i + nm.length]);
            const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + nm.length);
            const tops = new Set([...rg.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top)));
            if (tops.size > 1) {
              let bx = p; while (bx.parentElement && /^(inline|contents)$/.test(S(bx).display)) bx = bx.parentElement;
              const bs = S(bx), avail = bx.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
              const ps = S(p); cv.font = [ps.fontStyle, ps.fontWeight, '10px', ps.fontFamily].join(' ');
              const w10 = cv.measureText(nm).width;
              if (t.trim() === nm || p.closest('.r-hyou')) push('namesplit', p, '名前「' + nm + '」が ' + tops.size + ' 行に折れる（10px で ' + r1(w10) + ' ／ 箱 ' + r1(avail) + '）'); // NAMEALL（12-11 司さん「揃えろ」）：名前だけの所は全部、2行にしない
              else push('namebun', p, '文の中の名前「' + nm + '」が ' + tops.size + ' 行に折れる');
            }
            if (t.trim() === nm) { // NAMEALL：名前だけの所は 5字までは全部見える・6字からは…（title に全部の名前）
              let bx = p; while (bx && bx !== body && !/hidden|clip/.test(S(bx).overflowX)) bx = bx.parentElement;
              if (bx && bx !== body) {
                const bb = bx.getBoundingClientRect(), bs = S(bx), rr = bb.right - parseFloat(bs.borderRightWidth) - parseFloat(bs.paddingRight), ll = bb.left + parseFloat(bs.borderLeftWidth) + parseFloat(bs.paddingLeft);
                const rs = [...rg.getClientRects()].filter((x) => x.width > 0.5); const cut = rs.length ? Math.max(Math.max(...rs.map((x) => x.right)) - rr, ll - Math.min(...rs.map((x) => x.left))) : 0;
                if (cut > 0.05) {
                  if ([...nm].length <= 5) { if (!bx.matches('.r-hyou thead .nm, .r-lw-slot > span')) push('name5', p, '5字までの名前「' + nm + '」が切れる（' + r1(cut) + 'px）'); }
                  else if (bs.textOverflow !== 'ellipsis') push('namecut', p, '6字からの名前「' + nm + '」が…なしで切れる');
                  else if (!((p.closest('[title]') || {}).title || '').includes(nm)) push('nametitle', p, '…で切れた名前「' + nm + '」に title が無い');
                }
                else if ([...nm].length > 5 && !p.closest('.nm5') && bx.matches('.r-hyou thead .nm') && !(bx.scrollWidth > bx.clientWidth)) push('name6full', p, '6字からの名前「' + nm + '」が…にならず全部出る'); // 12-11 NOW35：名前だけの所は 6字から…（.nm5 は上で数える）
              }
            }
          }
          i = t.indexOf(nm, i + 1);
        }
      }
    }
  }
  return out;
}
// 見えている押せる物の印（押して新しい画面を探す）
// 帯を出した時に押せない物（帯に被る）を数える。押せる物を1つずつ真ん中へ動かし、真ん中の点に帯が来たら赤（動かせない固定の物もそのまま見る）
function TAP() {
  const band = document.querySelector('.mj-swband:not([hidden])');
  if (!band) return [{ kind: 'band', sel: '(帯なし)', detail: '帯が出ていない' }];
  const vis = (e) => { if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
  const sig = (e) => { if (e.id) return '#' + e.id; let s = e.tagName.toLowerCase(); const c = [...e.classList].slice(0, 3); if (c.length) s += '.' + c.join('.'); const d = [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => '[' + a.name + (a.name === 'data-kp' ? '=' + a.value : '') + ']').join(''); return s + d; };
  const modal = [...document.querySelectorAll('dialog[open]')].find((d) => { try { return d.matches(':modal'); } catch (_) { return false; } });
  const sx = scrollX, sy = scrollY, out = [], seen = new Set();
  const all = [...document.querySelectorAll('button, [role="button"], summary, a[href], input:not([type="hidden"]), select, textarea')];
  for (const e of all) {
    if (!vis(e) || e.disabled) continue;
    if (modal && !modal.contains(e)) continue; // 窓の外は押せない（帯も窓の下）
    if (e.closest('[inert]')) continue;
    e.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue; // 画面の外（横の流れの奥など）は見切れの数え（MEASURE）の物
    const hit = document.elementFromPoint(x, y);
    if (band.contains(e)) { if (!hit || !e.contains(hit)) out.push({ kind: 'band', sel: sig(e), detail: '帯の釦が押せない' }); continue; }
    if (hit && band.contains(hit)) { const k = sig(e); if (seen.has(k)) continue; seen.add(k); out.push({ kind: 'band', sel: k, detail: ((e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 12)) + ' 帯に被る y=' + Math.round(y) + '/' + innerHeight }); }
  }
  scrollTo(sx, sy);
  return out;
}
// 帯を出す（直した後は sw-reg.js の試験の口・無い版＝直す前は同じ形の帯を手で置く＝直す前の赤を数えられる）
async function bandOn(pg) {
  await pg.evaluate(() => {
    if (window.MJ_SWBAND_TEST) { window.MJ_SWBAND_TEST(); return; }
    const b = document.createElement('div'); b.className = 'mj-swband'; b.setAttribute('role', 'status');
    const m = document.createElement('span'); m.textContent = '新しい版があります'; const k = document.createElement('button'); k.type = 'button'; k.className = 'mj-swband-btn'; k.textContent = '入れ替える';
    b.appendChild(m); b.appendChild(k); document.body.appendChild(b);
  });
  await sleep(60);
}
function CLICKABLES() {
  const vis = (e) => { if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
  const sig = (e) => { if (e.id) return '#' + e.id; let s = e.tagName.toLowerCase(); const c = [...e.classList].slice(0, 3); if (c.length) s += '.' + c.join('.'); const d = [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => '[' + a.name + ']').join(''); return s + d; };
  const seen = new Map(), out = [];
  for (const e of document.querySelectorAll('button, [role="button"], summary, a[href^="#"], a:not([href]), input[readonly], input[data-c], .r-nm, select')) {
    if (!vis(e) || e.disabled || e.closest('.kp') || e.closest('#loginOv') || e.closest('.mj-swband')) continue; // 帯の釦は押す先にしない（押すと帯が閉じる＝その先の画面は帯なしで測ってしまう・12-08 CI 赤 294/574）
    const s = sig(e); const i = seen.get(s) || 0; seen.set(s, i + 1);
    if (i === 0) out.push({ sig: s, idx: 0, text: (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 16) });
  }
  return out;
}
// 画面の形の印（見えている id と class の組）＝押した後に新しい画面が出たか
function SHAPE() {
  const set = new Set();
  for (const e of document.body.querySelectorAll('*')) {
    if (e.checkVisibility && !e.checkVisibility()) continue;
    if (e.closest('svg')) continue;
    if (e.id) set.add('#' + e.id); else if (e.classList.length) set.add('.' + [...e.classList].sort().join('.'));
  }
  return [...set].sort().join(' ') + ' @' + location.pathname + location.search;
}

/* ── 状態の並び（page／state）。db＝偽の倉庫と CFG・ls＝端末の控え・url・ready＝出たかの印・act＝作った後に押す物 ── */
const LGID = U(900), LGID2 = U(901), LGID3 = U(902);
const BIG4 = [[1234500, -999900, -67200, -67400], [-999900, 1234500, -67400, -67200], [-67200, -67400, 1234500, -999900], [-67400, -999900, -67200, 1234500]], BIG3 = [[1234500, -999900, -129600], [-999900, 1234500, -129600], [-129600, -999900, 1234500]]; // NAMEALL6（12-12 司さん「桁が増えても大丈夫か」）：素点 1,234,500／−999,900（合計は決まりの通り・同点を作らない＝tie:kamicha で ton_order が無いと半荘が数えられず戦績が空になる）
// BIG7（12-12 司さん「1,000,000PT代は大丈夫か？」）：素点 1,234,567,800／−1,098,765,400＝pt 7桁（+1,234,537.8）・レート 1000 で額 10桁。合計は持ち点×人数（4人 100,000・3人 105,000）・同点なし
const BIG7_4 = [[1234567800, -1098765400, -67851000, -67851400], [-1098765400, 1234567800, -67851400, -67851000], [-67851000, -67851400, 1234567800, -1098765400], [-67851400, -1098765400, -67851000, 1234567800]], BIG7_3 = [[1234567800, -1098765400, -135697400], [-1098765400, 1234567800, -135697400], [-135697400, -1098765400, 1234567800]];
// BIG8（12-12 司さん「1,000万もみとかないかんやろが」）：素点 12,345,678,900／−10,987,654,300＝pt 8桁（+12,345,648.9）・レート 100 で額 10桁（+1,234,564,890）
const BIG8_4 = [[1999999900, -1899999900, -49949900, -49950100], [1999999900, -1899999900, -49949900, -49950100], [1999999900, -1899999900, -49949900, -49950100], [1999999900, -1899999900, -49949900, -49950100]], BIG8_3 = [[1999999900, -1899999900, -99895000], [1999999900, -1899999900, -99895000], [1999999900, -1899999900, -99895000]]; // BIG8 直し：素点は倉庫の限界 ±20億まで（lib/safe-int M）＝同じ並びを毎回にして計・戦績の合計で pt 8桁（6半荘で 12,0xx,xxx）・額はレート 100 で 10桁・同点なし（同点は上家の順が要る）
const cellsOf = (n, i) => CFG.big8 ? (n === 4 ? BIG8_4[i % 4] : BIG8_3[i % 3]) : CFG.big7 ? (n === 4 ? BIG7_4[i % 4] : BIG7_3[i % 3]) : CFG.big ? (n === 4 ? BIG4[i % 4] : BIG3[i % 3]) : (n === 4 ? [[123400, -45600, 30000, -7800], [40000, 30000, 20000, 10000], [-99900, 150000, 25000, 24900], [52300, 31200, 11800, 4700]][i % 4] : [[150000, -30000, -15000], [50000, 35000, 20000], [-80000, 120000, 65000]][i % 3]);
function roomOps(n, names, { tables = 1, hanchans = 12, league = null, pool = 0 } = {}) { // pool＝1卓目の半荘ごとに座る人を pool 人の中で回す（列＝その卓に出た全員）
  const ops = [], S1 = U(1);
  ops.push({ op: 'session_add', session_id: S1, date: TODAY, rate: league ? league.rules.rate : 1000, ...(league ? { league_id: league.league_id } : {}) });
  let hid = 300;
  for (let t = 0; t < tables; t++) {
    const tid = U(100 + t);
    ops.push({ op: 'table_add', table_id: tid, session_id: S1, label: '卓' + (t + 1) });
    const seats = Array.from({ length: n }, (_, k) => 'm' + (((t * n + k) % names.length) + 1));
    for (let h = 0; h < (t === 0 ? hanchans : 3); h++) ops.push({ op: 'hanchan_start', hanchan_id: U(hid++), table_id: tid, seats: t === 0 && pool ? Array.from({ length: n }, (_, k) => 'm' + (((h + k) % pool) + 1)) : seats, cells: cellsOf(n, h) });
  }
  return ops;
}
const ctlRoom = (rid) => { const R = DB.get(rid); return { room_id: rid, kind: R.kind, name: R.name, role: 'kan', owner: true, rules: R.rules, channel_key: 'ch-' + rid, at: 1 }; };
const lsRooms = (...rids) => ({ ['mj-rooms:' + ME]: rids.map(ctlRoom), ['mj-named:' + ME]: '1' });
const BIGK = Number(process.env.BIGK || 155); // 半荘の数＝8×BIGK
const LG_AP = '00000000-0000-4000-8000-00000000a0a1';
const lgAp = (d) => { for (const row of d.rows) { for (const ss of row.st.sessions || []) ss.league_id = LG_AP; row.leagues = [{ league_id: LG_AP, name: '東京西支部金曜夜の部リーグ戦', date_from: null, date_to: null, created_at: '2026-11-20T01:05:00Z', rank_by: 'avg_pt' }]; } return d; }; // RKAVG：平均pt のリーグ
const big10 = (d) => { for (const row of d.rows) { for (const ss of row.st.sessions || []) ss.rate = CFG.fxBig8 ? 100 : 1000; const hs = row.st.hanchans || [], add = []; for (let k = 1; k < (CFG.fxBig7 || CFG.fxBig8 ? 1 : BIGK); k++) for (const h of hs) add.push({ ...clone(h), hanchan_id: h.hanchan_id.slice(0, -4) + String(k).padStart(4, '0'), no: h.no + k * 100 }); hs.push(...add); hs.forEach((h, i) => { h.cells = CFG.fxBig8 ? (h.cells.length === 4 ? BIG8_4[i % 4].slice() : BIG8_3[i % 3].slice()) : CFG.fxBig7 ? (h.cells.length === 4 ? BIG7_4[i % 4].slice() : BIG7_3[i % 3].slice()) : h.cells.length === 4 ? BIG4[i % 4].slice() : BIG3[i % 3].slice(); h.cell_ver = h.cells.map(() => 1); }); } return d; }; // NAMEALL6：半荘 1,240・素点 1,234,500／−999,900・レート 1000（戦績の数の箱が長い桁で切れない・はみ出さない）
const ren10 = (d) => { for (const row of d.rows) for (const m of row.st.members || []) if (m.name === LONG[0]) m.name = '山田太郎左衛門之助丸'; return d; }; // NAMEALL5：人の頁の題が10字（真ん中には入らず ‹戻る の右からなら入る長さ）
const named = { ['mj-named:' + ME]: '1' };
const R4big = () => RL.rulesOk({ ...RL.defaultRules(4), rate: CFG.big8 ? 100 : 1000, chip_pt10: 20, tobi_pt: 30 }).rules;
const R3big = () => RL.rulesOk({ ...RL.defaultRules(3), rate: CFG.big8 ? 100 : 1000, chip_pt10: 20 }).rules;
function room4(rid, names, o) { mkRoom(rid, { names, rules: R4big(), name: o && o.roomName || LONGROOM }); seed(rid, roomOps(4, names, o)); }
function room3(rid, names, o) { mkRoom(rid, { names, rules: R3big(), name: o && o.roomName || LONGROOM }); seed(rid, roomOps(3, names, o)); }
// HOMEHIST-A：戦績から開いた対局の札（いちばん長い形）＝6人・長い名・大きい点・レート1000→なし（［レートありの回…］の行）・祝儀の枚が合わない（赤い字）・一部の回だけ（注の字）
const MINE_HS = [300, 301, 302, 303, 350].map(U);
function roomMine(rid) {
  const r0 = RL.rulesOk({ ...R4big(), shugi_pt10: 50 }).rules, r2 = RL.rulesOk({ ...r0, rate: null }).rules, t1 = U(100), t2 = U(150);
  mkRoom(rid, { names: LONG, rules: r0, name: LONGROOM });
  const ex = (tid, i, kind, value) => ({ op: 'extra_set', table_id: tid, member_id: 'm' + i, kind, value, base_version: 0 });
  seed(rid, [...roomOps(4, LONG, { hanchans: 6, pool: 6 }), ex(t1, 1, 'shugi', 120), ex(t1, 2, 'shugi', -119), ex(t1, 3, 'chip', 99), ex(t1, 4, 'chip', -99),
    { op: 'table_rules', table_id: t1, new_table_id: t2, rules: r2 }, ...[0, 1].map((h) => ({ op: 'hanchan_start', hanchan_id: U(350 + h), table_id: t2, seats: ['m1', 'm2', 'm3', 'm4'], cells: cellsOf(4, h) })), ex(t2, 1, 'shugi', 30), ex(t2, 2, 'shugi', -30)]);
}
// CUSTOM-A1：自由に作れる項目5つ（名10字＝かな・英字の続き）・±999・1枚の額が大きい
function roomCust(rid) {
  const nm = ['とてもながい項目の名', 'WWWWWWWWWW', 'リーチ代', '役満ご祝儀の分です', 'MMMMMMMMMM'];
  const q = RL.rulesOk({ ...R4big(), shugi_pt10: 50, tane_custom: nm.map((name, i) => ({ id: 'c' + i, name, pt10: 9999, sum0: true })) });
  if (!q.ok) throw new Error('roomCust のルールが通らない ' + JSON.stringify(q));
  mkRoom(rid, { names: LONG, rules: q.rules, name: LONGROOM });
  seed(rid, [...roomOps(4, LONG, { hanchans: 4 }), ...nm.flatMap((_, i) => [[1, 999], [2, -999]].map(([m, value]) => ({ op: 'extra_set', table_id: U(100), member_id: 'm' + m, kind: 'c:c' + i, value, base_version: 0 })))]);
}
/* CUSTOM-B1a：場の外へ払う項目5つ（長い名）×999枚。卓100（レートあり）に全員ぶん＝「払う額」の節の一番長い形 */
function roomOut(rid) {
  const nm = ['とてもながい場代の名', 'WWWWWWWWWW', '場代', '飲み物代の割り勘です', 'MMMMMMMMMM'];
  const q = RL.rulesOk({ ...R4big(), tane_custom: nm.map((name, i) => ({ id: 'o' + i, name, pt10: 9999, sum0: false })) });
  if (!q.ok) throw new Error('roomOut のルールが通らない ' + JSON.stringify(q));
  mkRoom(rid, { names: LONG, rules: q.rules, name: LONGROOM });
  seed(rid, [...roomOps(4, LONG, { hanchans: 4 }), ...nm.flatMap((_, i) => [1, 2, 3, 4].map((m) => ({ op: 'extra_set', table_id: U(100), member_id: 'm' + m, kind: 'c:o' + i, value: 999, base_version: 0 })))]);
}
function leagueRoom(rid, n, names = LONG) {
  const rules = n === 4 ? R4big() : R3big();
  mkRoom(rid, { names, rules, name: LONGROOM });
  const lg = mkLeague(rid, { league_id: LGID, name: '金曜の夜の長い長い名前のリーグですよ本当にとても長い四十字まであと', rules });
  mkLeague(rid, { league_id: LGID2, name: '月曜リーグ', rules });
  mkLeague(rid, { league_id: LGID3, name: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', rules });
  seed(rid, roomOps(n, names, { tables: 3, hanchans: 8, league: lg }));
}
const histOf = (R) => { let id = 0; for (let i = 0; i < 6; i++) { const a = ++id; R.hist.push({ group_id: 'g' + a, min_id: a, max_id: a, at: '2026-12-01T03:04:00Z', actor_role: 'kan', actor_name: LONG[0], rows: [{ id: a, col: 'name', op: 'member_rename', tbl: 'members', row_key: { id: 'm2' }, before_value: LONG[2], after_value: LONG[1] }], touched: {}, hidden: 0 }); } };
const roomReady = '#vRoom .r-top, #vRoom .r-hyou, #rEmpty';
const T = (u) => 'taikyoku.html' + u;
async function cust5(pg, SEL) { const five = ['とてもながい項目の名', 'WWWWWWWWWW', 'リーチ代', '役満ご祝儀の分です', 'MMMMMMMMMM']; for (let i = 0; i < 5; i++) { await pg.click(SEL + ' [data-tadd]'); await pg.fill(SEL + ' [data-tn="' + i + '"]', five[i]); } } // CUSTOM-A2：自由な項目を5つ、名10字で打つ
// パス再設定のリンク（本物の形・長いメール）と、［これにする］の返事を作って終わりの画面まで進める
const J64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const RESET_URL = 'index.html?pwreset=1#access_token=' + J64({ alg: 'HS256', typ: 'JWT' }) + '.' + J64({ sub: '00000000-0000-4000-8000-0000000000a9', email: 'mikire-very-long-address-for-width-check@example.invalid', exp: 4102444800 }) + '.c2ln&expires_in=3600&refresh_token=rtrec&token_type=bearer&type=recovery';
const resetPut = async (pg, status, other) => {
  await pg.route('**/auth/v1/user', (rt) => rt.fulfill({ status, contentType: 'application/json', body: '{}' }));
  if (other) await pg.evaluate(() => localStorage.setItem('mj-auth', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: 4102444800, user: { id: 'u-other' } })));
  await pg.fill('#loginNew', 'abcdef'); await pg.click('#btnSetPass');
};
const STATES = [
  // ホーム
  { page: 'index', state: 'empty', db: () => {}, ls: named, url: 'index.html', ready: '.h-grid' },
  { page: 'index', state: 'many-cards-long', db: () => { for (let i = 0; i < 12; i++) room4('h' + i, i % 2 ? LONG : SHORT.slice(0, 4), { roomName: i % 3 ? LONGROOM : 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', hanchans: 3 }); }, ls: () => lsRooms(...Array.from({ length: 12 }, (_, i) => 'h' + i)), url: 'index.html', ready: '.h-card', act: async (pg) => { await clickIf(pg, '[data-more]'); } },
  { page: 'index', state: 'card-confirm', db: () => { room4('hx0', SHORT.slice(0, 4), { roomName: 'SIM倉庫ABCD', hanchans: 1 }); room4('hx1', LONG, { roomName: 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', hanchans: 1 }); }, ls: () => lsRooms('hx0', 'hx1'), url: 'index.html', ready: '.h-card', act: async (pg) => { const n = await pg.evaluate(() => { const bs = [...document.querySelectorAll('[data-x="ask"], [data-x="lask"]')]; bs.forEach((b) => b.click()); return bs.length; }); if (!n) throw new Error('card-confirm: [消す]/[出る] が無い'); await sleep(200); } }, // 12-07 コンサル（SIM-ZEN G5）：カードの確かめの窓を開いた状態（.h-r が280で…になっていた）
  { page: 'index', state: 'near-rows-long', db: () => { CFG.nearRows = true; room4('h0', LONG, { hanchans: 2 }); }, geo: { perm: 'granted' }, ls: () => lsRooms('h0'), url: 'index.html', ready: '#hNear .h-card', sweep: false }, // NEARBY：近くの対局5行（40字の部屋名・持ち主の名・名なし）
  { page: 'index', state: 'near-ask-error', db: () => {}, geo: { perm: 'prompt', code: 3 }, ls: named, url: 'index.html', ready: '#hNearAsk', act: async (pg) => { await pg.click('#hNearAsk'); await pg.waitForSelector('.h-near-e'); } }, // NEARBY：［近くの対局］と取れない字
  { page: 'index', state: 'read-fail-band', db: () => { CFG.roomsFail = true; room4('h0', LONG, { hanchans: 2 }); }, ls: () => lsRooms('h0'), url: 'index.html', ready: '#hBand:not([hidden])' },
  { page: 'login', state: 'card', db: () => {}, ls: {}, out: true, url: 'index.html', ready: '#btnIn', act: async (pg) => { await pg.click('#btnIn'); await pg.waitForSelector('#loginOv .login-card'); } },
  { page: 'login', state: 'card-error', db: () => {}, ls: {}, out: true, url: 'index.html', ready: '#btnIn', act: async (pg) => { await pg.click('#btnIn'); await pg.fill('#loginEmail', 'mikire-very-long-address-for-width-check@example.invalid'); await pg.fill('#loginPass', 'xxxxxx'); await pg.click('#btnLogin'); await sleep(400); } },
  { page: 'login', state: 'reset-sent', db: () => {}, ls: {}, out: true, url: 'index.html', ready: '#btnIn', act: async (pg) => { await pg.click('#btnIn'); await pg.fill('#loginEmail', 'mikire-very-long-address-for-width-check@example.invalid'); await pg.click('#btnForgot'); await pg.waitForSelector('#loginResetSent'); } },
  { page: 'login', state: 'reset-form', db: () => {}, ls: {}, out: true, url: RESET_URL, ready: '#loginReset', act: async (pg) => { await pg.fill('#loginNew', 'abc'); await pg.click('#btnSetPass'); await sleep(300); } },
  { page: 'login', state: 'reset-done', db: () => {}, ls: {}, out: true, url: RESET_URL, ready: '#loginReset', act: async (pg) => { await resetPut(pg, 200, false); await pg.waitForSelector('#btnLogin'); } }, // 決めた後のログイン欄（メール入り）
  { page: 'login', state: 'reset-end', db: () => {}, ls: {}, out: true, url: RESET_URL, ready: '#loginReset', act: async (pg) => { await resetPut(pg, 200, true); await pg.waitForSelector('#loginResetEnd'); } }, // 別の人が入っている端末の終わりの知らせ
  { page: 'login', state: 'reset-dead', db: () => {}, ls: {}, out: true, url: RESET_URL, ready: '#loginReset', act: async (pg) => { await resetPut(pg, 403, false); await pg.waitForSelector('#btnLogin'); } }, // 押したら切れていた
  { page: 'login', state: 'signup-error', db: () => {}, ls: {}, out: true, url: 'index.html', ready: '#btnIn', act: async (pg) => { await pg.click('#btnIn'); await pg.fill('#loginEmail', 'mikire-very-long-address-for-width-check@example.invalid'); await pg.fill('#loginPass', 'abc'); await pg.click('#btnSignup'); await sleep(400); } },
  { page: 'login', state: 'taikyoku-out', db: () => {}, ls: {}, out: true, url: T(''), ready: '#vLogin:not([hidden])' },
  { page: 'login', state: 'league-out', db: () => {}, ls: {}, out: true, url: 'league.html', ready: '#vLogin:not([hidden])' },
  { page: 'login', state: 'senseki-out', db: () => {}, ls: {}, out: true, url: 'senseki.html', ready: '#vLogin:not([hidden]), #loginOv .login-card' },
  { page: 'invite', state: 'url-join-error', db: () => {}, ls: named, url: 'r/0123456789abcdef0123456789abcdef', ready: '#vUrlJoin:not([hidden])', act: async (pg) => { await pg.waitForFunction(() => document.getElementById('uErr').textContent.trim() !== ''); } },
  { page: 'invite', state: 'invite-join-error', db: () => {}, ls: named, url: 'r/#i=mikireInviteToken_0123456789abcdefABCDEF-xy', ready: '#vUrlJoin:not([hidden])', act: async (pg) => { await pg.waitForFunction(() => document.getElementById('uErr').textContent.trim() !== ''); } },
  { page: 'namae', state: 'gate', db: () => { CFG.noName = true; }, ls: {}, url: 'index.html', ready: '#nmGate' },
  { page: 'namae', state: 'gate-error', db: () => { CFG.noName = true; }, ls: {}, url: 'index.html', ready: '#nmGate', act: async (pg) => { await pg.click('#nmGo'); await sleep(200); } },
  // 対局（部屋の外）
  { page: 'taikyoku', state: 'choose-make', db: () => {}, ls: named, url: T(''), ready: '#vChoose:not([hidden])', act: async (pg) => { await pg.fill('#cName', LONGROOM); } },
  { page: 'taikyoku', state: 'choose-join-error', db: () => {}, ls: named, url: T(''), ready: '#vChoose:not([hidden])', act: async (pg) => { await pg.click('#chSeg [data-p="pJoin"]'); await pg.fill('#jName', LONGROOM); await pg.fill('#jPass', '1234'); await pg.click('#btnJoin'); await sleep(500); } },
  { page: 'taikyoku', state: 'rules', db: () => {}, ls: named, url: T(''), ready: '#vChoose:not([hidden])', act: async (pg) => { await pg.fill('#cName', LONGROOM); await pg.fill('#cPass', '1234'); await pg.click('#goRules'); await pg.waitForSelector('#cRules .li, #cRules input, #cRules button'); await sleep(300); }, sweep: true },
  { page: 'taikyoku', state: 'rules-cust', db: () => {}, ls: named, url: T(''), ready: '#vChoose:not([hidden])', act: async (pg) => { await pg.fill('#cName', LONGROOM); await pg.fill('#cPass', '1234'); await pg.click('#goRules'); await pg.waitForSelector('#cRules .li, #cRules input, #cRules button'); await cust5(pg, '#cRules'); await sleep(300); } }, // CUSTOM-A2：打つ形（長い名5つ）
  { page: 'taikyoku', state: 'near-join-error', db: () => {}, ls: named, url: T('?near=12345678&nn=' + encodeURIComponent(LONGROOM)), ready: '#vNearJoin:not([hidden])', act: async (pg) => { await pg.fill('#nPass', '1234'); await pg.click('#btnNearJoin'); await pg.waitForFunction(() => document.getElementById('nErr').textContent !== ''); } }, // NEARBY：パスだけの画面（題に40字の部屋名）と失敗の字
  { page: 'taikyoku', state: 'made-qr', db: () => {}, ls: named, url: T(''), ready: '#vChoose:not([hidden])', act: async (pg) => { await pg.fill('#cName', LONGROOM); await pg.fill('#cPass', '1234'); await pg.click('#goRules'); await pg.waitForSelector('#btnCreate'); await sleep(300); await pg.click('#btnCreate'); await pg.waitForSelector('#vMade:not([hidden])'); await sleep(300); } },
  // 部屋の中
  { page: 'room', state: '4p-long-many', db: () => { room4('r4', LONG, { tables: 3, hanchans: 14 }); histOf(DB.get('r4')); }, ls: () => lsRooms('r4'), url: T('?room=r4'), ready: roomReady, sweep: true },
  { page: 'room', state: '4p-big', db: () => { CFG.big = true; room4('r4b', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r4b'), url: T('?room=r4b'), ready: roomReady, sweep: true }, // NAMEALL6：点の表・計の札・精算を長い桁で
  { page: 'room', state: '3p-big', db: () => { CFG.big = true; room3('r3b', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r3b'), url: T('?room=r3b'), ready: roomReady, sweep: false },
  { page: 'room', state: '4p-big7', db: () => { CFG.big7 = true; room4('r4b7', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r4b7'), url: T('?room=r4b7'), ready: roomReady, sweep: true }, // BIG7：点の表・計・窓の札・精算を pt 7桁で
  { page: 'room', state: '3p-big7', db: () => { CFG.big7 = true; room3('r3b7', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r3b7'), url: T('?room=r3b7'), ready: roomReady, sweep: true },
  { page: 'room', state: '4p-big8', db: () => { CFG.big8 = true; room4('r4b8', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r4b8'), url: T('?room=r4b8'), ready: roomReady, sweep: true }, // BIG8：pt 8桁・額 10桁
  { page: 'room', state: '3p-big8', db: () => { CFG.big8 = true; room3('r3b8', LONG, { hanchans: 6 }); }, ls: () => lsRooms('r3b8'), url: T('?room=r3b8'), ready: roomReady, sweep: true },
  { page: 'room', state: '4p-6ppl', db: () => { room4('r46', LONG, { hanchans: 8, pool: 6 }); }, ls: () => lsRooms('r46'), url: T('?room=r46'), ready: roomReady, sweep: true }, // MIKIRE 止め S2：1卓に6人が出た＝表が6列（280 で順位と点の字）
  { page: 'room', state: '3p-long-many', db: () => { room3('r3', LONG, { tables: 2, hanchans: 12 }); }, ls: () => lsRooms('r3'), url: T('?room=r3'), ready: roomReady, sweep: true },
  { page: 'room', state: '4p-keypad', db: () => { room4('r4k', LONG, { hanchans: 3 }); }, ls: () => lsRooms('r4k'), url: T('?room=r4k'), ready: roomReady, act: async (pg) => { await pg.click('#rAdd'); await pg.waitForSelector('[data-c="0"]'); await pg.click('[data-c="0"]'); await pg.waitForSelector('#eKp:not([hidden])'); for (const k of ['neg', '1', '2', '3', '4', '5', '6', '7', '8', '9']) await clickIf(pg, '#eKp [data-kp="' + k + '"]'); } , sweep: true },
  { page: 'room', state: '3p-keypad', db: () => { room3('r3k', LONG, { hanchans: 3 }); }, ls: () => lsRooms('r3k'), url: T('?room=r3k'), ready: roomReady, act: async (pg) => { await pg.click('#rAdd'); await pg.waitForSelector('[data-c="0"]'); await pg.click('[data-c="0"]'); await pg.waitForSelector('#eKp:not([hidden])'); } },
  { page: 'room', state: 'league-4p', db: () => leagueRoom('lg4', 4), ls: () => lsRooms('lg4'), url: T('?room=lg4&league=' + LGID), ready: roomReady, sweep: true },
  // NAMEWRAP：5字のかなの名前（こっちゃん）で 5人・6人の表・リーグの表・0回目の頭
  { page: 'room', state: '4p-5ppl-mid', db: () => { room4('r5m', MID, { hanchans: 8, pool: 5 }); }, ls: () => lsRooms('r5m'), url: T('?room=r5m'), ready: roomReady },
  { page: 'room', state: '4p-6ppl-mid', db: () => { room4('r6m', MID, { hanchans: 8, pool: 6 }); }, ls: () => lsRooms('r6m'), url: T('?room=r6m'), ready: roomReady },
  { page: 'room', state: 'league-4p-mid', db: () => leagueRoom('lg4m', 4, MID), ls: () => lsRooms('lg4m'), url: T('?room=lg4m&league=' + LGID), ready: roomReady, sweep: true },
  { page: 'room', state: 'empty-mid', db: () => { mkRoom('rem', { names: MID.slice(0, 4), rules: R4big(), name: '卓' }); }, ls: () => lsRooms('rem'), url: T('?room=rem'), ready: roomReady },
  { page: 'room', state: 'near-on', db: () => { CFG.near = true; room4('rnr', LONG, { hanchans: 2 }); }, ls: () => lsRooms('rnr'), url: T('?room=rnr'), ready: '#vRoom .r-top' }, // NEARBY：出ている部屋（12-16 司さん＝説明の行は出さない＝近くの行なし）
  { page: 'room', state: 'near-off-error', db: () => { CFG.near = false; room4('rnf', LONG, { hanchans: 2 }); }, geo: { perm: 'granted' }, ls: () => lsRooms('rnf'), url: T('?room=rnf'), ready: '#rNearOn', act: async (pg) => { await pg.click('#rNearOn'); await pg.waitForSelector('#rNearMsg'); } }, // NEARBY：出ていない行＋出せない字（2行）
  { page: 'room', state: 'empty-short', db: () => { mkRoom('re', { names: SHORT.slice(0, 4), rules: R4big(), name: '卓' }); }, ls: () => lsRooms('re'), url: T('?room=re'), ready: roomReady },
  { page: 'room', state: '4p-view', db: () => { room4('r4v', LONG, { tables: 2, hanchans: 8 }); }, ls: () => lsRooms('r4v'), url: T('?room=r4v&view=1'), ready: roomReady, sweep: true }, // AU4：見るだけで開いた対局（戦績の履歴・途中経過から）
  { page: 'room', state: '4p-mine', db: () => { CFG.big = true; roomMine('r4m'); }, ls: () => lsRooms('r4m'), url: T('?room=r4m&view=1&sid=' + U(1) + '&tid=' + U(100) + '&from=hist&sk=x&hs=' + encodeURIComponent(MINE_HS.join(','))), ready: '#vRoom .r-mado .r-w-split', sweep: true }, // HOMEHIST-A：戦績から開いた対局の札
  { page: 'room', state: '4p-cust', db: () => { CFG.big = true; roomCust('r4c'); }, ls: () => lsRooms('r4c'), url: T('?room=r4c'), ready: roomReady }, // CUSTOM-A1：札の項目の行
  { page: 'room', state: '4p-cust-end', db: () => { CFG.big = true; roomCust('r4ce'); }, ls: () => lsRooms('r4ce'), url: T('?room=r4ce'), ready: roomReady, act: async (pg) => { await pg.click('#rEnd'); await pg.waitForSelector('.r-card .r-card-sub'); } }, // CUSTOM-A1：精算の内訳の行
  { page: 'room', state: '4p-out-end', db: () => { CFG.big = true; CFG.outOn = true; roomOut('r4o'); }, ls: () => lsRooms('r4o'), url: T('?room=r4o'), ready: roomReady, act: async (pg) => { await pg.click('#rEnd'); await pg.waitForSelector('#sOut .r-out-sub'); } }, // CUSTOM-B1a：払う額の節
  // リーグ
  { page: 'league', state: 'list', db: () => { leagueRoom('lg4', 4); leagueRoom('lg3', 3); }, ls: () => lsRooms('lg4', 'lg3'), url: 'league.html', ready: '#vList:not([hidden]) [data-lg], #vList:not([hidden]) .lg-row', sweep: true },
  { page: 'league', state: 'room-only', db: () => { leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: 'league.html?room=lg4', ready: '#vList:not([hidden]) [data-lg], #vList:not([hidden]) .lg-row' },
  // AU4（12-08 MIKIRE-ALL の残り）：リーグを作る・設定を変える・途中経過（見るだけ）・見るだけの対局・戦績の人の頁
  { page: 'league', state: 'create-form', db: () => { leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: 'league.html', ready: '#lAdd', act: async (pg) => { await pg.click('#lAdd'); await pg.waitForSelector('#vForm:not([hidden]) input, #vPick:not([hidden]) [data-pick]'); if (await pg.$('#vPick:not([hidden]) [data-pick]')) { await pg.click('#vPick [data-pick]'); await pg.waitForSelector('#vForm:not([hidden]) input'); } await sleep(300); }, sweep: true },
  { page: 'league', state: 'create-cust-net', db: () => { leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: 'league.html', ready: '#lAdd', act: async (pg) => { await pg.click('#lAdd'); await pg.waitForSelector('#vForm:not([hidden]) input, #vPick:not([hidden]) [data-pick]'); if (await pg.$('#vPick:not([hidden]) [data-pick]')) { await pg.click('#vPick [data-pick]'); await pg.waitForSelector('#vForm:not([hidden]) input'); } await pg.fill('#fName', '項目リーグ'); await cust5(pg, '#fRules'); await pg.route('**/__rpc', (rt) => (/mj_write/.test(rt.request().postData() || '') ? rt.abort() : rt.continue())); await pg.click('#fGo'); await pg.waitForFunction(() => !document.querySelector('#fRules [data-tn]')); await sleep(300); } }, // CUSTOM-A2：送りが切れた後の見るだけの行（長い名5つ）
  { page: 'league', state: 'edit-form', db: () => { leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: 'league.html', ready: '[data-edit]:not([disabled])', act: async (pg) => { await pg.click('[data-edit]:not([disabled])'); await pg.waitForSelector('#vForm:not([hidden]) input'); await sleep(300); }, sweep: true },
  { page: 'league', state: 'tochu-big', db: () => { CFG.big = true; leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: T('?room=lg4&league=' + LGID + '&view=1&from=list'), ready: roomReady + ', #vRoom .r-white, #vRoom .r-red', sweep: true }, // NAMEALL6：リーグの途中経過・順位の合計を長い桁で
  { page: 'league', state: 'tochu-big7', db: () => { CFG.big7 = true; leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: T('?room=lg4&league=' + LGID + '&view=1&from=list'), ready: roomReady + ', #vRoom .r-white, #vRoom .r-red', sweep: true }, // BIG7
  { page: 'league', state: 'tochu-big8', db: () => { CFG.big8 = true; leagueRoom('lg4', 4); }, ls: () => lsRooms('lg4'), url: T('?room=lg4&league=' + LGID + '&view=1&from=list'), ready: roomReady + ', #vRoom .r-white, #vRoom .r-red', sweep: true }, // BIG8
  { page: 'league', state: 'tochu-view', db: () => leagueRoom('lg4', 4), ls: () => lsRooms('lg4'), url: T('?room=lg4&league=' + LGID + '&view=1&from=list'), ready: roomReady + ', #vRoom .r-white, #vRoom .r-red', sweep: true },
  // 戦績
  { page: 'senseki', state: 'main', db: () => {}, ls: named, url: 'senseki.html', ready: '#sRank, #sEmpty', sweep: true },
  { page: 'senseki', state: 'mix', db: () => { CFG.fxMix = true; }, ls: named, url: 'senseki.html', ready: '#sRank, #sEmpty', sweep: false },
  { page: 'senseki', state: 'person', db: () => {}, ls: named, url: 'senseki.html', ready: '[data-person]', act: async (pg) => { await pg.click('[data-person]'); await pg.waitForSelector('.s-grp, #sPerson, [data-pl]'); await sleep(300); }, sweep: true },
  { page: 'senseki', state: 'person-10ji', db: () => { CFG.fx10 = true; }, ls: named, url: 'senseki.html', ready: '[data-person]', act: async (pg) => { await pg.locator('tr[data-person]').filter({ hasText: '山田太郎左衛門之助丸' }).first().click(); await pg.waitForSelector('.s-grp, #sPerson, [data-pl]'); await sleep(300); }, sweep: false }, // NAMEALL5（12-12 コンサル：人の頁 280 の題が右に空きがあるのに…）＝10字の名前の人の頁（一番上の行は りゅうのすけ で真ん中に入る）
  { page: 'senseki', state: 'league-avgpt', db: () => { CFG.fxLgAp = true; }, ls: named, url: 'senseki.html', ready: '#sLg', act: async (pg) => { await pg.click('#sLg'); await pg.waitForSelector('[data-sort="ap"]'); await sleep(300); }, sweep: true }, // RKAVG：［平均pt］の列
  { page: 'senseki', state: 'main-big', db: () => { CFG.fxBig = true; }, ls: named, url: 'senseki.html', ready: '#sRank', sweep: false }, // NAMEALL6：長い桁
  { page: 'senseki', state: 'person-big', db: () => { CFG.fxBig = true; }, ls: named, url: 'senseki.html', ready: '[data-person]', act: async (pg) => { await pg.click('[data-person]'); await pg.waitForSelector('.s-grp, #sPerson, [data-pl]'); await sleep(300); }, sweep: true }, // NAMEALL6：人の頁の数の箱（合計・平均順位・半荘）を長い桁で
  { page: 'senseki', state: 'rireki-big', db: () => { CFG.fxBig = true; }, ls: named, url: 'senseki.html?rireki=1&m=all', ready: '#sRk', sweep: true }, // HOMEHIST-B：対局履歴（長い名・長い桁）
  { page: 'senseki', state: 'main-big7', db: () => { CFG.fxBig7 = true; }, ls: named, url: 'senseki.html', ready: '#sRank', sweep: true }, // BIG7：戦績の合計 pt 7桁
  { page: 'senseki', state: 'person-big7', db: () => { CFG.fxBig7 = true; }, ls: named, url: 'senseki.html', ready: '[data-person]', act: async (pg) => { await pg.click('[data-person]'); await pg.waitForSelector('.s-grp, #sPerson, [data-pl]'); await sleep(300); }, sweep: true }, // BIG7：人の頁（合計・レート別・相手・履歴）
  { page: 'senseki', state: 'main-big8', db: () => { CFG.fxBig8 = true; }, ls: named, url: 'senseki.html', ready: '#sRank', sweep: true }, // BIG8
  { page: 'senseki', state: 'person-big8', db: () => { CFG.fxBig8 = true; }, ls: named, url: 'senseki.html', ready: '[data-person]', act: async (pg) => { await pg.click('[data-person]'); await pg.waitForSelector('.s-grp, #sPerson, [data-pl]'); await sleep(300); }, sweep: true }, // BIG8
  // 道具（他の席の物も測る）
  { page: 'tensu', state: 'default', db: () => {}, ls: {}, url: 'tensu.html', ready: 'main', sweep: true },
  { page: 'hayami', state: 'default', db: () => {}, ls: {}, url: 'hayami.html', ready: 'main', sweep: true },
  { page: 'machi', state: 'default', db: () => {}, ls: {}, url: 'machi.html', ready: 'main', sweep: true },
];
async function clickIf(pg, sel) { const e = await pg.$(sel); if (e) { await e.click({ timeout: 2000 }).catch(() => e.evaluate((x) => x.click())); await sleep(150); } }

/* ── 1つの状態を作る ── */
async function settle(pg) {
  for (let i = 0; i < 40; i++) { const p = await pg.evaluate(() => window.__pend || 0).catch(() => 0); if (!p) break; await sleep(100); }
  await pg.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))).catch(() => {});
  await sleep(120);
}
async function prep(br, st, size, pathClicks, extra) {
  DB.clear(); CFG = {};
  st.db();
  const ls = typeof st.ls === 'function' ? st.ls() : st.ls || {};
  const ctx = await br.newContext({ viewport: { width: size.w, height: size.h }, serviceWorkers: 'block' });
  await ctx.route('**/*', (rt) => { const h = new URL(rt.request().url()).hostname; if (h === '127.0.0.1') return rt.continue(); EXT.push(rt.request().url()); return rt.abort(); });
  await ctx.addInitScript(([uid, s, out]) => {
    window.__dev = 'mk'; window.__uid = uid; window.__out = out;
    if (!sessionStorage.getItem('__seeded')) { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); sessionStorage.setItem('__seeded', '1'); }
  }, [ME, ls, !!st.out]);
  await ctx.addInitScript((nm) => { window.__mkNames = nm; }, NAMES());
  if (st.geo) await ctx.addInitScript((g) => { // NEARBY：場所は偽装（許可の状態と返し）
    try { Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: g.perm }) }, configurable: true }); } catch (_) { /* 無い */ }
    try { Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition(ok, er) { setTimeout(() => (g.code ? er({ code: g.code }) : ok({ coords: { latitude: 35.6812, longitude: 139.7671, accuracy: 10 } })), 20); } }, configurable: true }); } catch (_) { /* 無い */ }
  }, st.geo);
  const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
  const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 160)));
  await pg.goto(`http://127.0.0.1:${PORT}/${st.url}`);
  await pg.waitForSelector(st.ready, { timeout: 15000 });
  await settle(pg);
  if (st.act) { try { await st.act(pg); } catch (e) { const t = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(-240)).catch(() => ''); await ctx.close(); throw new Error(String(e.message).split('\n')[0] + ' 画面「' + t + '」' + errs.join(' ')); } await settle(pg); }
  if (BAND) await bandOn(pg);
  for (const c of pathClicks || []) { await clickSig(pg, c); await settle(pg); }
  if (extra) await extra(pg);
  return { ctx, pg, errs };
}
async function clickSig(pg, c) {
  const ok = await pg.evaluate(([sig, idx]) => {
    const all = [...document.querySelectorAll('button, [role="button"], summary, a[href^="#"], a:not([href]), input[readonly], input[data-c], .r-nm, select')].filter((e) => {
      if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
      const s = e.id ? '#' + e.id : (() => { let s = e.tagName.toLowerCase(); const c = [...e.classList].slice(0, 3); if (c.length) s += '.' + c.join('.'); return s + [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => '[' + a.name + ']').join(''); })();
      return s === sig;
    });
    const e = all[idx]; if (!e) return false;
    e.scrollIntoView({ block: 'center' });
    if (e.tagName === 'SELECT') { if (e.options.length > 1) { e.selectedIndex = e.options.length - 1; e.dispatchEvent(new Event('change', { bubbles: true })); } return true; }
    e.focus && e.focus();
    e.click();
    return true;
  }, [c.sig, c.idx]).catch(() => false);
  await pg.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  return ok;
}

/* ── 走らせる ── */
const INFO = [];          // namebun（文の中で折れる名前）＝数を見せるだけ
const ROWS = [];          // { page, state, width, engine, kind, sel, detail }
const WORST = new Map();  // page|engine → n
const STATS = [];         // 状態ごとの数
const ERRS = [];
// 字を縮める部品（js/fit-num.mjs fitNums）の所（js の fitNums(…, '<所>') を読んで集めた所）。NAMEALL6（12-12）：前は幅を替えるたびに試験が縮めをかけ直していた＝アプリが縮め直さない穴（テスト版の絵 440→280 で表・窓・合計がはみ出し）が見えなかった＝かけ直しは外した（アプリが resize で縮め直す）
const FITSEL = (() => { const a = []; for (const f of fs.readdirSync(path.join(ROOT, 'js'))) { if (!/\.m?js$/.test(f) || f === 'fit-num.mjs') continue; for (const m of fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').matchAll(/fitNums\([^,]+,\s*'([^']+)'(?:,\s*(\{[^}]*\}))?\)/g)) a.push([m[1], m[2] ? Function('return (' + m[2] + ')')() : null]); } if (!a.length) throw new Error('FITSEL: js に fitNums の呼びが見つからない'); return a; })(); // [所, opts]（MIKIRE S2：opts 付きの呼びも同じ opts でかけ直す）
const FITSTR = FITSEL.map((x) => x[0]).join(', '); // MEASURE が見る所（字の大きさを js が決めた所）＝所の字だけを並べた1本の選び
async function measureAll(br, engine, st, name, pathClicks, base) {
  const res = new Map(); // tag → rows
  const { ctx, pg, errs } = base || (await prep(br, st, { w: 390, h: 844 }, pathClicks));
  try {
    for (const sz of SIZES) {
      await pg.setViewportSize({ width: sz.w, height: sz.h });
      await pg.evaluate(() => window.dispatchEvent(new Event('resize'))).catch(() => {});
      await settle(pg);
      res.set(sz.tag, await pg.evaluate(BAND ? TAP : MEASURE, FITSTR));
      if (SHOT_ALL && !(pathClicks && pathClicks.length)) { fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true }); await pg.screenshot({ path: path.join(OUT, 'shots', st.page + '-' + st.state + '-' + sz.tag + '-' + engine + '.png'), fullPage: true }).catch(() => {}); } // SHOT=1＝赤が無くても各状態×幅の本物の絵を残す（司さんに見せる絵）
    }
    for (const e of errs) ERRS.push(name + ' ' + e);
    const worst = SIZES.reduce((m, sz) => (res.get(sz.tag).length > res.get(m.tag).length ? sz : m), SIZES[0]);
    if (res.get(worst.tag).length && !res.get(worst.tag).some((r) => r.dyn)) { await pg.setViewportSize({ width: worst.w, height: worst.h }); await settle(pg); await shotIf(pg, st.page, engine, res.get(worst.tag).length, name + ' @' + worst.tag); }
  } finally { await ctx.close(); }
  // 出た幅だけ、その幅で作り直して測り直す（描いた時の幅で決まる物を正に）
  for (const sz of SIZES) {
    if (!res.get(sz.tag).some((r) => r.dyn)) continue; // js が幅で決めた所が無い＝幅を替えて測った数が正
    let p2 = null;
    try {
      p2 = await prep(br, st, sz, pathClicks);
      const again = await p2.pg.evaluate(BAND ? TAP : MEASURE, FITSTR);
      res.set(sz.tag, again);
      if (again.length) await shotIf(p2.pg, st.page, engine, again.length, name + ' @' + sz.tag);
    } catch (e) { ERRS.push(name + ' @' + sz.tag + ' 作り直せない ' + String(e.message).split('\n')[0]); }
    finally { if (p2) await p2.ctx.close(); }
  }
  let n = 0;
  for (const sz of SIZES) for (const r of res.get(sz.tag)) { delete r.dyn; if (r.kind === 'namebun') { INFO.push({ page: st.page, state: name, width: sz.tag, engine, ...r }); continue; } ROWS.push({ page: st.page, state: name, width: sz.tag, engine, ...r }); n++; } // NAMEALL：文の中の名前が文と一緒に折れるのは見せるだけ（赤にしない＝名前だけの所は namesplit で赤）
  STATS.push({ page: st.page, state: name, engine, n });
  return n;
}
async function shotIf(pg, page, engine, n, label) {
  const k = page + '|' + engine;
  if ((WORST.get(k) || { n: 0 }).n >= n) return;
  WORST.set(k, { n, label });
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
  await pg.evaluate((M) => { const rs = (0, eval)('(' + M[0] + ')')(M[1]); for (const r of rs) { if (r.sel === 'html') continue; try { for (const e of document.querySelectorAll(r.sel)) e.style.outline = '3px solid #ff00ff'; } catch (_) { /* 印の付かない形 */ } } }, [(BAND ? TAP : MEASURE).toString(), FITSTR]).catch(() => {});
  await pg.screenshot({ path: path.join(OUT, 'shots', page + '_' + engine + '.png'), fullPage: true }).catch(() => {});
  fs.writeFileSync(path.join(OUT, 'shots', page + '_' + engine + '.txt'), label + '  ' + n + '件\n');
}
const want0 = (st) => !ONLY.length || ONLY.some((o) => o === st.page || o === st.page + '/' + st.state);
// 12-12 NAMEALL6 直し2：PART=i/n＝当たる状態を n 本に分けて i 本目だけ（CI の脚が 15 分の枠を越えたので部屋を2脚に分ける・並びの順で交互＝足した状態もどれかの脚に必ず入る）
const PART = /^(\d+)\/(\d+)$/.exec(argOf('PART'));
const want = (st) => { if (!want0(st)) return false; if (!PART) return true; const i = STATES.filter(want0).indexOf(st); return i % +PART[2] === +PART[1] - 1; };
async function runState(br, engine, st) {
  const t0 = Date.now();
  let n = 0;
  try { n += await measureAll(br, engine, st, st.state); } catch (e) { ERRS.push(st.page + '/' + st.state + ' 作れない ' + String(e.message).split('\n')[0]); return; }
  let subs = 0;
  if (st.sweep && DEPTH > 0) {
    // 押して出る画面を探す（同じ形は1回だけ測る）
    const shapes = new Set();
    const q = [[]];
    const b0 = await prep(br, st, { w: 390, h: 844 }, []); shapes.add(await b0.pg.evaluate(SHAPE)); await b0.ctx.close();
    while (q.length) {
      const pathNow = q.shift();
      if (pathNow.length >= DEPTH) continue;
      let cur = await prep(br, st, { w: 390, h: 844 }, pathNow);
      const shape0 = await cur.pg.evaluate(SHAPE);
      const list = await cur.pg.evaluate(CLICKABLES);
      for (const c of list) {
        if (/ホーム|ログアウト/.test(c.text) || c.sig === '#barBack') continue;
        let okc = false, shp = null;
        try { okc = await clickSig(cur.pg, c); await settle(cur.pg); shp = await cur.pg.evaluate(SHAPE); } catch (_) { shp = null; }
        if (!okc && shp === shape0) continue;
        const sameUrl = shp && shp.split(' @').pop().split('?')[0] === shape0.split(' @').pop().split('?')[0];
        if (shp && sameUrl && !shapes.has(shp)) {
          shapes.add(shp);
          const p2 = [...pathNow, c];
          const name = st.state + '>' + p2.map((x) => x.sig + (x.text ? '(' + x.text + ')' : '')).join('>');
          subs++;
          try { n += await measureAll(br, engine, st, name, p2, cur); } catch (e) { ERRS.push(name + ' ' + String(e.message).split('\n')[0]); }
          q.push(p2);
          cur = await prep(br, st, { w: 390, h: 844 }, pathNow);
        } else if (shp !== shape0) { // 頁を移った・見たことのある形へ変わった＝元へ作り直す
          await cur.ctx.close().catch(() => {}); cur = await prep(br, st, { w: 390, h: 844 }, pathNow);
        }
      }
      await cur.ctx.close().catch(() => {});
    }
  }
  console.log((n ? '✗ ' : '✓ ') + engine + ' ' + st.page + '/' + st.state + '  ' + n + ' 件' + (subs ? '（押して出た画面 ' + subs + '）' : '') + '  ' + Math.round((Date.now() - t0) / 1000) + 's');
}

/* ── 出典（selector の class が書いてある所） ── */
function whereCss(sel) {
  const last = sel.split(' > ').pop();
  const keys = [...last.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => '.' + m[1]);
  const id = /^#([A-Za-z0-9_-]+)/.exec(last);
  const files = ['css/gamen.css', 'css/app.css', 'js/exally-login.js', 'js/env-badge.js'];
  for (const k of [...keys, ...(id ? ['#' + id[1]] : [])]) {
    for (const f of files) {
      const p = path.join(ROOT, f); if (!fs.existsSync(p)) continue;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      const i = lines.findIndex((l) => new RegExp('\\' + k.replace(/-/g, '\\-') + '(?![A-Za-z0-9_-])').test(l));
      if (i >= 0) return f + ':' + (i + 1);
    }
  }
  return '';
}

/* ── 自分の確かめ（わざと壊す） ── */
const BREAKS = [
  ['10px 未満の数（BIG8-YOMU）', ['tinynum'], `const d = document.createElement('p'); d.style.cssText = 'font-size:7px'; d.textContent = '+12,000,059.4'; document.querySelector('main').appendChild(d);`],
  ['表の頭の6字の名前が5字未満で…になる（BIG8-YOMU 直し）', ['name5cut'], `const d = document.createElement('table'); d.className = 'r-hyou'; d.style.width = '300px'; d.innerHTML = '<thead><tr><th><span class="nm" style="font-size:15px;max-width:56px">りゅうのすけ</span></th></tr></thead>'; document.querySelector('main').appendChild(d);`],
  ['表の頭の名前が升の端にくっつく（BIG8-YOMU 直し）', ['namegap'], `const d = document.createElement('table'); d.className = 'r-hyou'; d.style.cssText = 'width:120px;table-layout:fixed'; d.innerHTML = '<thead><tr><th style="padding:0;width:120px;text-align:left"><span class="nm" style="display:block;font-size:16px;text-align:left">こっちゃん</span></th></tr></thead>'; document.querySelector('main').appendChild(d);`],
  ['同じ行の「n位 素点」の行数がそろわない（BIG8-YOMU 直し）', ['smallrows'], `const d = document.createElement('table'); d.className = 'r-hyou'; d.style.cssText = 'width:200px;table-layout:fixed'; d.innerHTML = '<tbody><tr><td><small style="white-space:normal;width:40px;display:block">4位 −1,899,999,900</small></td><td><small>1位 9</small></td></tr></tbody>'; document.querySelector('main').appendChild(d);`],
  ['表の頭の名前が 8px 未満（BIG8-YOMU）', ['tinyname'], `const d = document.createElement('table'); d.className = 'r-hyou'; d.innerHTML = '<thead><tr><th><span class="nm" style="font-size:4.4px">こっちゃん</span></th></tr></thead>'; document.querySelector('main').appendChild(d);`],
  ['「,」の無い pt（BIG8-YOMU）', ['numcomma'], `const d = document.createElement('p'); d.textContent = '計 +12000059.4'; document.querySelector('main').appendChild(d);`],
  ['600px の箱（横へ流れる・画面を越える）', ['hscroll', 'out'], `const d = document.createElement('div'); d.style.cssText = 'width:600px;height:20px;background:red'; d.textContent = 'x'; document.querySelector('main').appendChild(d);`],
  ['切れる字（hidden の箱に nowrap の長い字）', ['text'], `const d = document.createElement('div'); d.style.cssText = 'width:120px;overflow:hidden;white-space:nowrap'; d.textContent = '寿限無寿限無五劫の擦り切れ海砂利水魚の水行末雲来末風来末'; document.querySelector('main').appendChild(d);`],
  ['… で切れる字（ellipsis）', ['text'], `const d = document.createElement('p'); d.style.cssText = 'width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; d.textContent = 'WWWWWWWWWWWWWWWWWWWW'; document.querySelector('main').appendChild(d);`],
  ['右へ押し出した釦（hidden の箱で切れる）', ['btn'], `const w = document.createElement('div'); w.style.cssText = 'overflow:hidden;width:100%'; const b = document.createElement('button'); b.textContent = '押す'; b.style.cssText = 'position:relative;left:calc(100% - 20px);width:80px'; w.appendChild(b); document.querySelector('main').appendChild(w);`],
  ['画面の外へ出た釦', ['out'], `const b = document.createElement('button'); b.textContent = '外'; b.style.cssText = 'position:absolute;top:60px;left:calc(100vw - 30px);width:80px'; document.body.appendChild(b);`],
  ['字が釦からはみ出す', ['btn-text'], `const b = document.createElement('button'); b.textContent = 'とても長い釦の字とても長い釦の字'; b.style.cssText = 'width:60px;white-space:nowrap'; document.querySelector('main').appendChild(b);`],
  ['見せるだけの欄の字が切れる', ['btn-text'], `const i = document.createElement('input'); i.readOnly = true; i.value = '12345678901234567890123456789'; i.style.cssText = 'width:60px;font-size:16px'; document.querySelector('main').appendChild(i);`],
  ['空の欄の薄い字が切れる（placeholder）', ['ph'], `const i = document.createElement('input'); i.placeholder = 'パスワード（6文字以上）'; i.style.cssText = 'width:120px;font-size:16px'; document.querySelector('main').appendChild(i);`],
  ['字が箱からはみ出す（visible）', ['spill'], `const d = document.createElement('div'); d.style.cssText = 'width:80px;white-space:nowrap'; d.textContent = 'はみ出す字はみ出す字はみ出す字'; document.querySelector('main').appendChild(d);`],
  ['表の升の数が途中で折れる（break-all）', ['numsplit'], `const t = document.createElement('table'); t.innerHTML = '<tr><td style="width:40px;max-width:40px"><small style="display:block;font-size:11px;word-break:break-all">1位 −99,900</small></td></tr>'; document.querySelector('main').appendChild(t);`],
  ['点の表の頭で名前が途中で折れる', ['namesplit'], `const t = document.createElement('table'); t.className = 'r-hyou'; t.style.cssText = 'width:40px;table-layout:fixed'; t.innerHTML = '<thead><tr><th style="width:40px;font-size:15px;word-break:break-all">こっちゃん</th></tr></thead>'; document.querySelector('main').appendChild(t);`],
  ['点の表の頭で5字の名前が…で切れる', ['name5'], `const t = document.createElement('table'); t.className = 'r-hyou'; t.style.cssText = 'width:40px;table-layout:fixed'; t.innerHTML = '<thead><tr><th style="width:40px"><span class="nm" style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px">こっちゃん</span></th></tr></thead>'; document.querySelector('main').appendChild(t);`],
  ['卓分けの札で 5字の名前が 1px 足らずで…になる', ['name5'], `const d = document.createElement('button'); d.className = 'r-lw-slot'; d.innerHTML = '<span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:14px">こっちゃん</span>'; d.style.cssText = 'width:70px;padding:0'; document.querySelector('main').appendChild(d); const sp = d.firstChild; const r = document.createRange(); r.selectNodeContents(sp); d.style.width = (r.getBoundingClientRect().width - 0.4) + 'px';`],
  ['卓分けの札で字の大きさが違う', ['lwsize'], `for (const z of ['14px', '11px']) { const d = document.createElement('button'); d.className = 'r-lw-slot'; d.innerHTML = '<span style="display:block;font-size:' + z + '">佐藤</span>'; d.style.width = '80px'; document.querySelector('main').appendChild(d); }`],
  ['順位の表の名前だけの欄が 10px なら入るのに折れる', ['namesplit'], `const t = document.createElement('table'); t.className = 'r-tc'; t.innerHTML = '<tr><td style="width:56px;max-width:56px;font-size:20px;word-break:break-all">こっちゃん</td></tr>'; document.querySelector('main').appendChild(t);`],
  ['名前だけの所（表の外）で名前が2行に折れる', ['namesplit'], `const d = document.createElement('div'); d.style.cssText = 'width:40px;font-size:15px;word-break:break-all'; d.textContent = 'たかおさん'; document.querySelector('main').appendChild(d);`],
  ['狭い所（順位の表）の .nm5 で6字の細いかなの名前が…にならず全部出る', ['name6full'], `const d = document.createElement('table'); d.className = 'r-tc'; d.innerHTML = '<tr><td><span class="nm5" title="りゅうのすけ" style="display:inline-block;max-width:20em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">りゅうのすけ</span></td></tr>'; document.querySelector('main').appendChild(d);`],
  ['札（釦）の名前が、行に入るのに釦の中の5字の幅で…になる', ['namecutroom'], `const d = document.createElement('div'); d.className = 'chips'; d.innerHTML = '<button type="button" style="max-width:100%"><span class="nm5" title="やまだたろうざえもん" style="display:inline-block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px;max-width:4em">やまだたろうざえもん</span></button>'; document.querySelector('main').appendChild(d);`],
  ['カードの名前が、額との間が空いているのに…になる', ['namecutroom'], `const d = document.createElement('div'); d.className = 'r-card'; d.innerHTML = '<div class="r-card-top" style="display:flex;justify-content:space-between;width:300px"><span class="r-w-name" style="min-width:0"><span class="nm5" title="りゅうのすけ" style="display:inline-block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px;max-width:3em">りゅうのすけ</span></span><span class="r-card-big">+1,000</span></div>'; document.querySelector('main').appendChild(d);`],
  ['見出しの題（人の名前）が、右に空きがあるのに真ん中寄せの幅で…になる', ['titlecutroom'], `const d = document.createElement('header'); d.className = 'appbar'; d.style.cssText = 'position:relative;width:280px'; d.innerHTML = '<a class="back" href="#">‹ 戦績</a><h1 style="max-width:120px"><span class="nm5" title="やまだたろうざえもん">やまだたろうざえもん</span></h1>'; document.querySelector('main').appendChild(d);`],
  ['表の升の下の字（1位 45,000）が真ん中寄せで升を越えて隣の列の字とくっつく', ['textclash', 'numover'], `const t = document.createElement('table'); t.style.cssText = 'table-layout:fixed;width:120px;border-spacing:0'; t.innerHTML = '<tr><td style="width:60px;padding:0;text-align:center"><small style="display:block;white-space:nowrap;font-size:14px">1位 45,000</small></td><td style="width:60px;padding:0;text-align:center"><small style="display:block;white-space:nowrap;font-size:14px">2位 30,000</small></td></tr>'; document.querySelector('main').appendChild(t);`],
  ['長い桁の数が箱からはみ出す（真ん中寄せ・visible）', ['numover'], `const d = document.createElement('div'); d.style.cssText = 'width:50px;text-align:center;white-space:nowrap;font-size:17px;margin:0 auto'; d.innerHTML = '<b style="display:block">−1,234,500</b>'; document.querySelector('main').appendChild(d);`],
  ['戦績の一覧（数の列が決まった幅の表）で名前が行の幅に入るのに…で切れる', ['sensekicut'], `const t = document.createElement('table'); t.className = 's-tb'; t.style.cssText = 'width:300px;table-layout:fixed'; t.innerHTML = '<tr><td style="width:36px">1</td><td><span class="nm5" title="やまだたろうざえもん" style="display:inline-block;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px">やまだたろうざえもん</span></td><td style="width:84px">+1,000</td><td style="width:72px">2.00</td><td style="width:44px">10</td></tr>'; document.querySelector('main').appendChild(t);`],
  ['広い所の名前が行に入るのに…で切れる', ['namecutroom'], `const d = document.createElement('div'); d.style.cssText = 'width:300px;display:flex'; d.innerHTML = '<span class="nm5" title="やまだたろうざえもん" style="display:inline-block;max-width:4em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:15px">やまだたろうざえもん</span>'; document.querySelector('main').appendChild(d);`],
  ['決まった字の札が字の途中で2行に折れる', ['labelsplit'], `const d = document.createElement('div'); d.className = 'seg'; d.innerHTML = '<button type="button" style="flex:none;width:40px;font-size:15px;white-space:normal;word-break:break-all">4人打ち</button>'; document.querySelector('main').appendChild(d);`],
  ['6字からの名前が…なしで切れる', ['namecut'], `const d = document.createElement('div'); d.style.cssText = 'width:60px;overflow:hidden;white-space:nowrap;font-size:15px'; d.textContent = '山田太郎左衛門之助丸'; document.querySelector('main').appendChild(d);`],
  ['.nm5 で5字の名前が…で切れる', ['name5'], `const d = document.createElement('div'); d.innerHTML = '<span class="nm5" title="まっちゃん" style="display:inline-block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:30px;font-size:15px">まっちゃん</span>'; document.querySelector('main').appendChild(d);`],
  ['名前の箱が 0 幅に潰れる', ['name5'], `const d = document.createElement('div'); d.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) 300px;width:200px'; d.innerHTML = '<span class="nm5" title="つかさ" style="display:inline-block;overflow:hidden;white-space:nowrap;min-width:0">つかさ</span><span>x</span>'; document.querySelector('main').appendChild(d);`],
  ['狭い所（順位の表）で名前の型の最大幅を上書きして6字からも全部出る', ['nm5max'], `const d = document.createElement('table'); d.className = 'r-tc'; d.innerHTML = '<tr><td><span class="nm5" title="山田太郎左衛門之助丸" style="display:inline-block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:100%;font-size:15px">山田太郎左衛門之助丸</span></td></tr>'; document.querySelector('main').appendChild(d);`],
  ['画面より高い fixed の窓（流せない）', ['fixed-v'], `const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.3)'; const c = document.createElement('div'); c.style.cssText = 'height:2000px;background:#fff'; const b = document.createElement('button'); b.textContent = '決める'; c.appendChild(b); const b2 = document.createElement('button'); b2.textContent = '下の釦'; b2.style.cssText = 'position:absolute;top:1900px'; c.style.position = 'relative'; c.appendChild(b2); o.appendChild(c); document.body.appendChild(o);`],
  ['点の表の数どうしが 4px でくっつく（司さん「ひっついとる」）', ['textclash'], `const t = document.createElement('table'); t.style.cssText = 'table-layout:fixed;width:120px;border-spacing:0'; t.innerHTML = '<tr><td style="width:60px;padding:0;text-align:right"><b style="display:block;font-size:14px">+1244.5</b></td><td style="width:60px;padding:0 0 0 4px;text-align:left"><b style="display:block;font-size:14px">−1049.9</b></td></tr>'; document.querySelector('main').appendChild(t);`],
  ['点の表で長い数だけ小さく短い数は大きい', ['numsize'], `const t = document.createElement('table'); t.innerHTML = '<tbody><tr><td><b style="font-size:12px">−1049.9</b></td><td><b style="font-size:17px">−87.2</b></td></tr></tbody>'; document.querySelector('main').appendChild(t);`],
  ['4人の点の表が箱より広がって横に流れる', ['hyouscroll'], `const w = document.createElement('div'); w.className = 'r-hyou-wrap'; w.style.cssText = 'width:200px;overflow:auto'; w.innerHTML = '<table class="r-hyou" style="min-width:320px"><thead><tr><th>回</th><th>あ</th><th>い</th><th>う</th><th>え</th></tr></thead><tbody><tr><th>1</th><td><b>+1</b></td><td><b>-1</b></td><td><b>+2</b></td><td><b>-2</b></td></tr></tbody></table>'; document.querySelector('main').appendChild(w);`],
  ['見出しの ‹戻る が押されて字の途中で2段に割れる', ['labelsplit'], `const d = document.createElement('header'); d.className = 'appbar'; d.innerHTML = '<a class="back" href="#" style="width:20px"><span class="back-t" style="white-space:normal;word-break:break-all">‹ 戦績</span></a>'; document.querySelector('main').appendChild(d);`], // HDR280：.back-t は1行（nowrap）になった＝前の折れる形を字に書いて見張りを残す
  ['見出しの ‹戻る が …で2字も見えない幅に潰れる（HDR280）', ['backcut'], `const d = document.createElement('header'); d.className = 'appbar'; d.innerHTML = '<a class="back" href="#" title="金曜の夜のリーグ" style="width:30px;flex:none"><span class="back-t">‹ 金曜の夜のリーグ</span></a>'; document.querySelector('main').appendChild(d);`],
  ['見出しの ‹戻る が …で切れるのに title が無い（HDR280）', ['text'], `const d = document.createElement('header'); d.className = 'appbar'; d.innerHTML = '<a class="back" href="#" style="width:90px;flex:none"><span class="back-t">‹ 金曜の夜の長い長いリーグ</span></a>'; document.querySelector('main').appendChild(d);`],
];
// BAND の壊し：帯の下へ固定した釦／帯の分の空きを外して頁の一番下の釦を帯の下へ
const BAND_BREAKS = [
  ['帯の高さに固定した釦（空きを取っても被る）', ['band'], `const b = document.createElement('button'); b.textContent = '下の釦'; b.style.cssText = 'position:fixed;left:24px;bottom:14px;z-index:5;height:36px'; document.body.appendChild(b);`],
  ['帯の分の空きを外す（頁の一番下の釦が帯の下）', ['band'], `const de = document.documentElement; de.classList.remove('mj-swband-on'); de.style.removeProperty('--mj-swband-h'); const m = document.querySelector('main'); const d = document.createElement('div'); d.style.height = '1600px'; m.appendChild(d); const b = document.createElement('button'); b.textContent = '一番下'; b.style.cssText = 'display:block;height:36px;margin:0'; m.appendChild(b); document.body.style.paddingBottom = '0';`],
];
async function selfRun(br, engine) {
  // 壊さない元（hayami）＝0 が正。壊しは1つずつ足して、その形の赤が出るか
  const st = STATES.find((s) => s.page === 'hayami');
  const sz = { w: 375, h: 788 };
  let red = 0;
  const base = await prep(br, st, sz, []);
  const b0 = await base.pg.evaluate(BAND ? TAP : MEASURE, FITSTR); await base.ctx.close();
  console.log((b0.length ? '✗ 壊さない元で ' + b0.length + ' 件（' + b0.map((r) => r.kind + ' ' + r.sel).join('・').slice(0, 300) + '）' : '✓ 壊さない元（hayami 375）は 0 件'));
  for (const [nm, kinds, js] of (BAND ? BAND_BREAKS : BREAKS)) {
    const p = await prep(br, st, sz, [], (pg) => pg.evaluate(js));
    await settle(p.pg);
    const rs = await p.pg.evaluate(BAND ? TAP : MEASURE, FITSTR); await p.ctx.close();
    const got = kinds.every((k) => rs.some((r) => r.kind === k));
    console.log((got ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + rs.map((r) => r.kind).join(',') + '）');
    if (got) red++;
  }
  return { red, n: (BAND ? BAND_BREAKS : BREAKS).length, clean: b0.length === 0 };
}

(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  R4 = RL.defaultRules(4); R3 = RL.defaultRules(3);
  { // 戦績の台＝c23 と同じ fixture（v2 の形）・名前は長い物に替える
    const FX0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/my-stats-live.json'), 'utf8'));
    const d = clone(FX0.ra); d.v = 2; delete d.unlinked; d.rows = d.rows.filter((r) => r.side === 'in').map((r) => { delete r.me; delete r.al; return r; });
    let k = 0; const ren = new Map();
    for (const row of d.rows) for (const m of row.st.members || []) { if (!ren.has(m.name)) ren.set(m.name, LONG[k++ % LONG.length]); m.name = ren.get(m.name); }
    FX = d;
    // 12-11 NOW35：人数の札（全体／4人打ち／4人3打ち）が出る形＝同じ部屋をもう1つ 4人3打ち（yon3）にして足す（札が2つ以上で出る）
    const m = clone(d), r2 = clone(m.rows[0]); r2.room_id = (r2.room_id || 'r') + '-y3'; r2.name = (r2.name || '') + '3打ち';
    for (const t of r2.st.tables || []) if (t.rules) t.rules.yon3 = true;
    const r3 = clone(m.rows[0]); r3.room_id = (r3.room_id || 'r') + '-3p'; r3.name = (r3.name || '') + '3人';
    for (const t of r3.st.tables || []) { t.rules = clone(R3); t.seats = (t.seats || []).slice(0, 3); }
    for (const h of r3.st.hanchans || []) { h.seats = (h.seats || []).slice(0, 3); h.cells = [50000, 35000, 20000]; h.cell_ver = [1, 1, 1]; }
    m.rows.push(r2, r3); FXMIX = m; // 札が4つ（全体／4人打ち／3人打ち／4人3打ち）＝テスト版 280 で［4人打/ち］が折れた形
  }
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  PORT = srv.address().port;
  if (SELF) {
    let allRed = 0, allN = 0, clean = true;
    for (const eng of ENGINES) { const br = await pw[eng].launch(); try { const r = await selfRun(br, eng); allRed += r.red; allN += r.n; clean = clean && r.clean; } finally { await br.close(); } }
    const okExt = EXT.length === 0;
    if (!okExt) console.log('✗ 外へ出た呼び ' + EXT.length + '  ' + EXT.slice(0, 3).join(' '));
    // 壊さない元が 0 でない・外へ出た＝自分の確かめは赤（数を床に届かせない）
    const red = clean && okExt ? allRed / ENGINES.length : 0;
    const NB = (BAND ? BAND_BREAKS : BREAKS).length;
    console.log(`mikire-e2e${BAND ? ' band' : ''} self: ${red}/${NB} 赤`);
    srv.close(); process.exit(red === NB ? 0 : 1);
  }
  if (PART) { const n = STATES.filter(want).length; console.log('PART ' + PART[0] + '＝' + n + ' 状態／' + STATES.filter(want0).length); if (!n) { console.log('✗ PART に当たる状態が 0（測らずに緑にしない）'); process.exit(1); } }
  const t0 = Date.now();
  for (const eng of ENGINES) {
    const br = await pw[eng].launch();
    try { for (const st of STATES) if (want(st)) await runState(br, eng, st); }
    finally { await br.close(); }
  }
  // 出し
  fs.mkdirSync(OUT, { recursive: true });
  const esc = (s) => String(s).replace(/[\t\n\r]/g, ' ');
  fs.writeFileSync(path.join(OUT, 'result.tsv'), 'page\tstate\twidth\tengine\tkind\tselector\tdetail\n' + ROWS.map((r) => [r.page, r.state, r.width, r.engine, r.kind, r.sel, r.detail].map(esc).join('\t')).join('\n') + '\n');
  const byPE = new Map();
  for (const r of ROWS) { const k = r.page + '\t' + r.engine; byPE.set(k, (byPE.get(k) || 0) + 1); }
  const byW = new Map(); for (const r of ROWS) byW.set(r.width, (byW.get(r.width) || 0) + 1);
  const bySel = new Map(); for (const r of ROWS) { const k = r.kind + '\t' + r.sel; const o = bySel.get(k) || { n: 0, widths: new Set(), pages: new Set() }; o.n++; o.widths.add(r.width); o.pages.add(r.page); bySel.set(k, o); }
  console.log('\n── 頁×エンジン ──');
  for (const st of [...new Set(STATES.filter(want).map((s) => s.page))]) for (const eng of ENGINES) console.log(st + '\t' + eng + '\t' + (byPE.get(st + '\t' + eng) || 0));
  console.log('── 幅ごと ──');
  console.log(SIZES.map((s) => s.tag + '=' + (byW.get(s.tag) || 0)).join('  '));
  console.log('── 多い所（上位25） ──');
  for (const [k, o] of [...bySel.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) { const [kind, sel] = k.split('\t'); console.log(o.n + '\t' + kind + '\t' + sel + '\t' + whereCss(sel) + '\t幅 ' + [...o.widths].join(',') + '\t' + [...o.pages].join(',')); }
  if (ROWS.length) { console.log('── 赤の中身（種類×選び×幅×エンジンごとに1行・上位40） ──'); const seen = new Set(); let k = 0; for (const r of ROWS) { const key = r.kind + '|' + r.sel + '|' + r.width + '|' + r.engine; if (seen.has(key)) continue; seen.add(key); console.log('  ' + [r.state, r.width, r.engine, r.kind, r.sel, String(r.detail).slice(0, 220)].join('\t')); if (++k >= 40) break; } } // BIG8 直し（12-12 53c8b55 の CI 赤：Linux の字でだけ出た赤の一番きつい字がログに無く、手元で再現できなかった）
  if (ERRS.length) { console.log('── 頁の例外・作れない（数には入れない・' + ERRS.length + '） ──'); for (const e of [...new Set(ERRS)].slice(0, 20)) console.log('  ' + e); }
  const okExt = EXT.length === 0;
  console.log((okExt ? '✓' : '✗') + ' 外へ出た呼び ' + EXT.length + (okExt ? '' : '  ' + EXT.slice(0, 3).join(' ')));
  const made = STATS.length;
  console.log(`mikire-e2e${BAND ? ' band' : ''} ${ENGINES.join('+')}: ${BAND ? '帯に被る' : '見切れ'} ${ROWS.length} 件（測った画面 ${made}・幅 ${SIZES.length}）  ${Math.round((Date.now() - t0) / 1000)}s  出し ${path.join(OUT, 'result.tsv')}`);
  srv.close();
  const broke = [...new Set(ERRS.filter((e) => / 作れない | 作り直せない /.test(e)))].length;
  if (broke) console.log('✗ 作れなかった状態 ' + broke + '（測れていない＝赤）');
  // CI の中身の読み（tools/ci-3tsu.mjs）が読める約束の行＝見切れの出た画面を failed・作れなかった状態を未測定に数える（12-07 kensan「読めない 2」）
  const redScr = new Set(ROWS.map((r) => [r.engine, r.page, r.state, r.width].join('|'))).size;
  console.log('（見せるだけ）文の中で折れる名前 namebun ' + INFO.length + ' 件');
  console.log('KEKKA ' + JSON.stringify({ passed: Math.max(0, made - redScr), failed: redScr + (okExt ? 0 : 1), mimiso: broke + (made > 0 ? 0 : 1) }));
  process.exit(ROWS.length === 0 && okExt && made > 0 && !broke ? 0 : 1);
})().catch((e) => { console.log('✗ 例外 ' + (e && e.stack || e)); process.exit(1); });
