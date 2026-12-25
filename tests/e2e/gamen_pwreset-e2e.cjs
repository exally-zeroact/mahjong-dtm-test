// PWRESET 画面の試験（mahjong_pwreset_sadame v3）。node gamen_pwreset-e2e.cjs <作業木> [--chromium|--self] [ONLY=P1,P2]
// パス再設定のメールのリンクで開いた時に、札が出る・★だれもログインさせない（端末の B は B のまま）★・変わるのはリンクの人だけ・期限切れは字つきのログイン・別タブは奪われない を本物の WebKit で数える。
// 偽の倉庫は PUT /user が通ると、その人のリンク以外のログインを切る（refresh＝400・rpc＝401）＝本物の倉庫と同じ。
// 本物の js/gamen-core.mjs・js/exally-login.js・vendor/supabase-js を使い、倉庫の向き先（supa-config）だけを自分の http の偽の auth/rest へ向ける。
// ★外へ出る呼びは全部止めて数える（0 でなければ赤）★＝本物の倉庫には1本も届かない。
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const pw = require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test', process.cwd()] }));
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self'), CR = process.argv.includes('--chromium');
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const U = { id: '00000000-0000-4000-8000-00000000a7e5', aud: 'authenticated', role: 'authenticated', email: 'tpw@example.invalid', is_anonymous: false, app_metadata: {}, user_metadata: {} };
const UB = { ...U, id: '00000000-0000-4000-8000-0000000000b0', email: 'tpwb@example.invalid' }; // 別の人（PWRESET-HITO）
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const nowS = () => Math.floor(Date.now() / 1000);
const jwt = (name, exp, who = U) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: who.id, email: who.email, exp, role: 'authenticated', aud: 'authenticated', jti: name, session_id: 'spw' }) + '.c2ln';
const session = (name, rt, who = U, e = nowS() + 3600) => { return { access_token: jwt(name, e, who), token_type: 'bearer', expires_in: 3600, expires_at: e, refresh_token: rt, user: who }; };

let S = null;
const fresh = () => { S = { puts: [], pwLogins: 0, ext: [], n: 0, putSt: [], putDelay: 0, cut: new Set(), refresh: 0, rpcs: [] }; return S; };
function sbApi(q, r, u, body) {
  const send = (st, o) => { r.writeHead(st, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(o)); };
  // 券の人（sub）で答える＝誰の券で来たかを数える
  const tk = (() => { try { return JSON.parse(Buffer.from(String(q.headers.authorization || '').split('.')[1], 'base64url').toString()); } catch { return {}; } })(), sub = tk.sub || '';
  const me = sub === UB.id ? UB : U;
  const dead = !sub || tk.exp < nowS() || (S.cut.has(sub) && !/^(rec|new)/.test(tk.jti));
  if (u.pathname === '/auth/v1/user' && q.method === 'GET') return dead ? send(403, { code: 403, error_code: 'session_not_found', msg: 'x' }) : send(200, me);
  if (u.pathname === '/auth/v1/user' && q.method === 'PUT') { let b = {}; try { b = JSON.parse(body || '{}'); } catch { /* 空 */ } S.puts.push({ ...b, sub });
    const c = S.putSt.length ? S.putSt.shift() : 200, ans = () => { if (c === 200) S.cut.add(sub); send(c, c === 200 ? me : { code: c, error_code: c === 422 ? 'same_password' : 'x', msg: 'fake ' + c }); };
    if (S.putDelay) return void setTimeout(ans, S.putDelay); return ans(); }
  if (u.pathname === '/auth/v1/token') {
    if (u.query.grant_type === 'password') { S.pwLogins++; return send(200, session('new' + (++S.n), 'rtnew' + S.n, /tpwb@/.test(body) ? UB : U)); }
    const w = /rtB/.test(body) ? UB : U;
    if (S.refresh) return send(S.refresh, { code: S.refresh, msg: 'fake' });
    if (S.cut.has(w.id) && !/rtnew/.test(body)) return send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    return send(200, session('at' + (++S.n), w === UB ? 'rtB' : 'rt' + S.n, w));
  }
  if (u.pathname === '/auth/v1/logout') return send(204, {});
  const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname);
  if (m) {
    const fn = m[1];
    S.rpcs.push(fn + ' ' + (sub === UB.id ? 'B' : sub ? 'A' : '-'));
    if (dead) return send(401, { code: 'PGRST301', message: 'JWT expired' });
    if (fn === 'mj_my_rooms') return send(200, { ok: true, rooms: [{ room_id: sub === UB.id ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222', name: sub === UB.id ? 'Bの部屋' : 'Aの部屋', kind: 'shared', role: null, owner: true, last_at: '2026-12-25T00:00:00Z', at: '2026-12-25T00:00:00Z' }].filter(() => !/"p_deleted":true/.test(body)) });
    if (fn === 'mj_my_name') return send(200, { ok: true, name: '試験' });
    if (fn === 'mj_my_names') return send(200, { ok: true, rev: 0, groups: [] });
    return send(200, { ok: true });
  }
  return send(404, { message: 'no fake ' + u.pathname });
}
// 再設定の札・ログインの重ねが一度でも出たかを最初の描きから数える（別タブの奪われを見る）
const SEEN = `(() => { const w = window; w.__seen = { ov: 0, reset: 0 };
  const chk = () => { const o = document.getElementById('loginOv'); if (o && o.classList.contains('open')) w.__seen.ov++; if (document.getElementById('loginNew')) w.__seen.reset++; };
  new MutationObserver(chk).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  document.addEventListener('DOMContentLoaded', chk); })();`;

let mutate = null, PORT = 0;
const srv = http.createServer((q, r) => {
  let body = '';
  q.on('data', (d) => { body += d; });
  q.on('end', () => {
    const u = url.parse(q.url, true), p = decodeURIComponent(u.pathname);
    if (q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); r.end(); return; }
    if (p.startsWith('/auth/v1/') || p.startsWith('/rest/v1/')) return sbApi(q, r, u, body);
    if (p === '/__seed.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end('<!doctype html><meta charset="utf-8"><title>seed</title>'); return; }
    if (p === '/js/supa-config.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(`window.SUPA = { url: 'http://127.0.0.1:${PORT}', key: 'fake-anon-key-pw', env: 'test' };`); return; }
    if (p === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end('/* 試験では端末の控えを使わない */'); return; }
    const f = path.join(ROOT, (p === '/' ? '/index.html' : /^\/r(\/|$)/.test(p) ? '/taikyoku.html' : p).replace(/^\/+/, ''));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    let b = fs.readFileSync(f);
    const ext = path.extname(f);
    if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
      b = b.toString('utf8').replace(/\r\n/g, '\n');
      if (mutate && f.endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, () => mutate.to); if (mutate.more) { if (!b.includes(mutate.more[0])) { console.log('✗ 壊しの字が無い ' + mutate.more[0]); process.exit(2); } b = b.replace(mutate.more[0], () => mutate.more[1]); } }
    }
    r.writeHead(200, { 'content-type': MT[ext] || 'application/octet-stream' }); r.end(b);
  });
});

async function run(br) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (SELF) throw new Error('赤 ' + name); } };
  const base = `http://127.0.0.1:${PORT}`;
  const want = (t) => !ONLY.length || ONLY.includes(t);
  const newCtx = async () => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', (rt) => { const h = new URL(rt.request().url()).hostname; if (h === '127.0.0.1') { if (S.putSt[0] === 0 && rt.request().method() === 'PUT') { S.putSt.shift(); S.puts.push({ sub: '切れた' }); return rt.abort(); } return rt.continue(); } S.ext.push(rt.request().url()); return rt.abort(); });
    await ctx.addInitScript(SEEN);
    return ctx;
  };
  const page = async (ctx, loggedIn) => {
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 15000 : 30000);
    await pg.goto(base + '/__seed.html');
    await pg.evaluate((v) => { localStorage.clear(); if (v) localStorage.setItem('mj-auth', v); }, loggedIn ? JSON.stringify(session('at0', 'rt0')) : null);
    return pg;
  };
  const recLink = (pg0) => { const s = session('rec', 'rtrec'); return pg0 + '?pwreset=1#access_token=' + s.access_token + '&expires_at=' + s.expires_at + '&expires_in=3600&refresh_token=rtrec&token_type=bearer&type=recovery'; };
  const deadLink = (pg0) => pg0 + '?pwreset=1#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  const st = (pg) => pg.evaluate(() => { const o = document.getElementById('loginOv'), g = (i) => document.getElementById(i), e = g('loginErr'), h = document.body.innerText;
    let ken = ''; try { ken = JSON.parse(localStorage.getItem('mj-auth')).user.email; } catch { /* 居ない */ }
    return { open: !!(o && o.classList.contains('open')), reset: !!g('loginNew'), login: !!g('btnLogin'), end: !!g('loginResetEnd'), card: o ? o.innerText : '', mail: g('loginEmail') ? g('loginEmail').value : '', err: e ? e.textContent : '', ken, A: /Aの部屋/.test(h), B: /Bの部屋/.test(h), href: location.pathname + location.search + location.hash, seen: window.__seen }; }).catch(() => ({ card: '', err: '', href: '', seen: {} }));
  const until = async (f, ms) => { const end = Date.now() + ms; for (;;) { if (await f()) return true; if (Date.now() > end) return false; await sleep(100); } };
  let ctx = null;
  try {
    const PGS = ['/index.html', '/taikyoku.html', '/senseki.html', '/league.html'];
    const CLEAN = (s) => !/pwreset|type=recovery|access_token|error/.test(s.href);
    const put = async (cx, sess) => { const t = await cx.newPage(); await t.goto(base + '/__seed.html'); await t.evaluate((v) => { if (v) localStorage.setItem('mj-auth', v); else localStorage.removeItem('mj-auth'); }, sess ? JSON.stringify(sess) : null); await t.close(); };
    const till = async (pg, f, ms = 15000) => { let s; await until(async () => { s = await st(pg); return f(s); }, ms); return s; };
    const card = (pg) => till(pg, (s) => s.open && s.reset);
    const BS = () => session('atB', 'rtB', UB);
    // 札まで開く。sess＝端末に先に入っている人・refresh＝券の引き直しへの返事（0＝通る）
    const openLink = async (pg0, sess, link = recLink(pg0), refresh = 0) => { fresh(); S.refresh = refresh; ctx = await newCtx(); await page(ctx, false).then((t) => t.close()); if (sess) await put(ctx, sess); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 15000 : 30000); await pg.goto(base + link); const s = await card(pg); return [pg, s]; };
    const press = async (pg, pass) => { await pg.fill('#loginNew', pass); await pg.click('#btnSetPass'); return till(pg, (s) => s.open && (s.login || s.end)); };
    const away = async (pg, sel) => { const nav = pg.waitForNavigation({ timeout: 15000 }).catch(() => null); await pg.click(sel); await nav; await sleep(1200); return st(pg); };
    const resetErr = (pg) => pg.evaluate(() => (document.getElementById('loginResetErr') || {}).textContent || '');
    const onlyA = (nm, n = 1) => ok(nm + ' ★変えたのはリンクの人だけ・' + n + '回★', S.puts.length === n && S.puts.every((x) => x.sub === U.id || x.sub === '切れた'), S.puts);
    const done = async () => { await ctx.close(); ctx = null; };
    // P1/P2 リンクで開く（未ログイン／その人が入っている）⇒ 4頁とも札（メールつき）・開いただけでは入らない・決めたらメール入りのログイン欄・入れる
    for (const T of ['P1', 'P2']) if (want(T)) for (const pg0 of PGS) {
      const [pg, s0] = await openLink(pg0, T === 'P2' ? session('at0', 'rt0') : null), nm = T + ' ' + pg0;
      ok(nm + ' 札が出る・その人のメール', s0.reset && s0.card.includes(U.email) && CLEAN(s0), s0);
      await sleep(600); ok(nm + ' 開いただけで入らない', T === 'P2' || (await st(pg)).ken === '', await st(pg));
      let s = await press(pg, 'NewPass-123'); onlyA(nm);
      ok(nm + ' 決めました＋メール入りのログイン欄（古いログインで中を開かない）', s.login && /決めました/.test(s.err) && s.mail === U.email && CLEAN(s), s);
      if (s.login) { await pg.fill('#loginPass', 'NewPass-123'); s = await away(pg, '#btnLogin'); ok(nm + ' 新しいパスで入れて、その人の頁が始まる', s.ken === U.email && !s.open && S.rpcs.some((x) => / A$/.test(x)), { s, r: S.rpcs }); }
      await done();
    }
    // P3/P4 期限切れ ⇒ 居ない：字つきのログイン／居る：塞がない。URL は掃除
    for (const T of ['P3', 'P4']) if (want(T)) {
      fresh(); ctx = await newCtx(); const pg = await page(ctx, false); if (T === 'P4') await put(ctx, BS());
      await pg.goto(base + deadLink('/index.html')); const s = await till(pg, (x) => (T === 'P4' ? x.B : /期限切れ/.test(x.err)));
      ok(T + ' 札は出ない・URL の掃除', !s.seen.reset && CLEAN(s), s);
      ok(T + (T === 'P3' ? ' 字つきのログイン' : ' 塞がない'), T === 'P3' ? s.open && s.login && /期限切れ/.test(s.err) : s.B && s.seen.ov === 0 && s.ken === UB.email, s);
      await done();
    }
    // P3b 目印の無い #error（倉庫が戻り先を変えた時）⇒ 訳の字。前の券も捨てる
    if (want('P3b')) {
      const [pg] = await openLink('/index.html'); await pg.goto(base + '/senseki.html#error=access_denied&error_code=otp_expired'); const s = await till(pg, (x) => /使えません/.test(x.err), 6000);
      ok('P3b 訳の字・前の札は出ない', s.open && s.login && !s.reset && /使えません/.test(s.err) && CLEAN(s), s);
      await done();
    }
    // P5 別のタブ（a＝入っている・b＝窓から入った）は、リンクのタブに奪われない
    if (want('P5')) for (const mode of ['a', 'b']) {
      fresh(); ctx = await newCtx(); const t1 = await page(ctx, mode === 'a'); await t1.goto(base + '/taikyoku.html');
      if (mode === 'b') { await till(t1, (s) => s.login); await t1.fill('#loginEmail', U.email); await t1.fill('#loginPass', 'OldPass-1'); await t1.click('#btnLogin'); await till(t1, (s) => !s.open); } else await sleep(1500);
      const before = await st(t1), t2 = await ctx.newPage(); await t2.goto(base + recLink('/index.html')); const c = await card(t2); await sleep(2000); const after = await st(t1);
      ok('P5' + mode + ' リンクのタブに札・前のタブはそのまま', c.reset && after.seen.reset === 0 && !after.open && after.href === before.href, { before, after });
      await done();
    }
    // P8 ★B が入っている端末で A のリンク★ ⇒ 開いても決めても端末は B のまま・札の裏で頁を始めない・ログイン欄を出さず［とじる］で B の画面
    if (want('P8')) for (const pg0 of PGS) {
      const [pg, s0] = await openLink(pg0, BS()), nm = 'P8 ' + pg0; await sleep(1000); let s = await st(pg);
      ok(nm + ' ★開いても B のまま★', s0.reset && s.ken === UB.email && !S.rpcs.length, { s, r: S.rpcs });
      s = await press(pg, 'Hito-Pass-8'); onlyA(nm); ok(nm + ' 決めた知らせ・ログイン欄は出さない', s.end && !s.login && /決めました/.test(s.card) && s.ken === UB.email, s);
      if (s.end) { s = await away(pg, '#btnEndReset'); ok(nm + ' B の画面へ', s.ken === UB.email && !s.open && CLEAN(s) && !S.rpcs.some((x) => / A$/.test(x)), { s, r: S.rpcs }); }
      await done();
    }
    // P8b B の別のタブのホーム ⇒ A の部屋に替わらない・読み直さない
    if (want('P8b')) {
      fresh(); ctx = await newCtx(); const x = await page(ctx, false); await put(ctx, BS()); await x.goto(base + '/index.html'); await till(x, (s) => s.B); await x.evaluate(() => { window.__same = 1; });
      const p = await ctx.newPage(); await p.goto(base + recLink('/index.html')); await card(p); await sleep(1500); await press(p, 'Hito-Pass-8b'); await sleep(800); const s = await st(x);
      ok('P8b ★B のホームは B の部屋のまま★', s.B && !s.A && !s.open && s.ken === UB.email && await x.evaluate(() => window.__same === 1) && !S.rpcs.some((y) => / A$/.test(y)), { s, r: S.rpcs });
      await done();
    }
    // P9 目印だけ（券なし）⇒ 札を出さない
    if (want('P9')) for (const b of [true, false]) {
      fresh(); ctx = await newCtx(); const pg = await page(ctx, false); if (b) await put(ctx, BS()); await pg.goto(base + '/index.html?pwreset=1'); const s = await till(pg, (x) => (b ? x.B : /使えません/.test(x.err)));
      ok('P9 目印だけ・' + (b ? '居る＝塞がない' : '居ない＝訳の字'), !s.seen.reset && CLEAN(s) && (b ? s.B && !s.open : s.open && s.login && /使えません/.test(s.err)), s);
      await done();
    }
    // P10 札のまま読み直す ⇒ 続く。寿命を過ぎた券は消える
    if (want('P10')) {
      const [pg] = await openLink('/index.html', BS()); await pg.reload(); let s = await card(pg); ok('P10 読み直しても札が続く', s.reset && s.card.includes(U.email) && s.ken === UB.email, s);
      const had = await pg.evaluate(() => { const v = JSON.parse(sessionStorage.getItem('mj-pwlink') || 'null'); if (!v) return false; v.until = Date.now() - 1; sessionStorage.setItem('mj-pwlink', JSON.stringify(v)); return true; });
      await pg.reload(); s = await till(pg, (x) => x.B); ok('P10 寿命を過ぎたら消えて B の画面', had && s.B && !s.open && !s.reset, s);
      await done();
    }
    // P11 券が断られた ⇒ 訳の字・居る人にはログイン欄を出さない・券は消える
    if (want('P11')) for (const c0 of [401, 403]) for (const b of [false, true]) {
      const [pg] = await openLink('/index.html', b ? BS() : null); S.putSt = [c0]; let s = await press(pg, 'Hito-Pass-11'); const nm = 'P11 ' + c0 + (b ? ' B が居る' : ' 居ない'); onlyA(nm);
      ok(nm + ' 訳の字', /使えません/.test(s.card) && (b ? s.end && !s.login : s.login && s.mail === U.email), s);
      await pg.reload(); await sleep(1000); s = await st(pg); ok(nm + ' 券は消えている', !s.reset && s.ken === (b ? UB.email : ''), s);
      await done();
    }
    // P12 通信切れ・5xx・429 ⇒ 札は残り つながらない字・もう一度で決まる（same_password も決まった）
    if (want('P12')) for (const [c0, c1] of [[0, 200], [500, 422], [429, 200]]) {
      const [pg] = await openLink('/index.html'); S.putSt = [c0, c1]; await pg.fill('#loginNew', 'Hito-Pass-12'); await pg.click('#btnSetPass');
      const said = await until(async () => /つながりません/.test(await resetErr(pg)), 6000); ok('P12 ' + c0 + ' つながらない字・札は残る', said && (await st(pg)).reset, await resetErr(pg));
      if (said) { const s = await press(pg, 'Hito-Pass-12'); onlyA('P12 ' + c0, 2); ok('P12 ' + c0 + '→' + c1 + ' もう一度で決まる', s.login && /決めました/.test(s.err), s); }
      await done();
    }
    // P12b 返事が来ない ⇒ 30秒で諦める（時計だけ縮める）
    if (want('P12b')) {
      fresh(); ctx = await newCtx(); await ctx.addInitScript(() => { const f = window.setTimeout; window.setTimeout = (g, ms, ...a) => f(g, ms === 30000 ? 900 : ms, ...a); });
      const pg = await page(ctx, false); await pg.goto(base + recLink('/index.html')); await card(pg); S.putDelay = 60000; await pg.fill('#loginNew', 'Hito-Pass-12'); await pg.click('#btnSetPass');
      const said = await until(async () => /つながりません/.test(await resetErr(pg)), 6000); ok('P12b 30秒で諦めて札は残る', said && await pg.isEnabled('#btnSetPass'), await resetErr(pg));
      await done();
    }
    // P13 札の間に、別のタブで B が入る ⇒ 変わるのはリンクの人・B のまま
    if (want('P13')) {
      const [pg] = await openLink('/index.html'); await put(ctx, BS()); const s = await press(pg, 'Hito-Pass-13'); onlyA('P13'); ok('P13 B のまま・ログイン欄を出さない', s.end && !s.login && s.ken === UB.email, s);
      await done();
    }
    // P19 決めた後（切れた後）のログイン欄が残る間に、別のタブで B が入る ⇒ その欄では入れない・B のまま（B の別タブの未送信が A で送られない）
    if (want('P19')) for (const [c0, btn] of [[200, '#btnLogin'], [200, '#btnSignup'], [401, '#btnLogin']]) {
      const [pg] = await openLink('/index.html'); S.putSt = [c0]; let s = await press(pg, 'Hito-Pass-19'); const nm = 'P19 ' + c0 + ' ' + btn, had = s.login;
      await put(ctx, BS()); await pg.fill('#loginPass', 'Hito-Pass-19'); await pg.click(btn); s = await till(pg, (x) => x.end || x.ken !== UB.email, 5000);
      ok(nm + ' 入れずに知らせ・B のまま', had && s.end && !s.login && s.ken === UB.email && !S.rpcs.some((x) => / A$/.test(x)), s);
      if (s.end) { s = await away(pg, '#btnEndReset'); ok(nm + ' とじる＝B の画面', s.ken === UB.email && !s.open && !s.reset, s); }
      await done();
    }
    // P14 釦と Enter の二度押し ⇒ 1回・送る間は［やめる］も押せない
    if (want('P14')) {
      const [pg] = await openLink('/index.html'); S.putDelay = 800; await pg.fill('#loginNew', 'Hito-Pass-14'); await pg.press('#loginNew', 'Enter'); await pg.press('#loginNew', 'Enter');
      const q = await pg.isDisabled('#btnQuitReset'); const s = await till(pg, (x) => x.login); await sleep(1000); onlyA('P14'); ok('P14 終わる・送る間は［やめる］も押せない', s.login && q, s);
      await done();
    }
    // P15 ［やめる］⇒ 券を捨てて今の人の画面（居なければ普通の画面）
    if (want('P15')) for (const b of [true, false]) {
      const [pg] = await openLink('/index.html', b ? BS() : null); let s = await away(pg, '#btnQuitReset'); if (b) s = await till(pg, (x) => x.B);
      ok('P15 やめる・' + (b ? 'B の画面' : '居ない'), !s.reset && !s.open && s.ken === (b ? UB.email : '') && !S.puts.length && CLEAN(s), s); await pg.reload(); await sleep(800); ok('P15 札は戻らない', !(await st(pg)).reset);
      await done();
    }
    // P16 B の券が切れていて、引き直しが転ぶ（503）⇒ だれも居ないと間違えない＝ログイン欄を出さない・端末は B のまま
    if (want('P16')) {
      const [pg] = await openLink('/index.html', session('atB', 'rtB', UB, nowS() - 60), undefined, 503); let s = await press(pg, 'Hito-Pass-16'); onlyA('P16'); ok('P16 ★ログイン欄を出さない★', s.end && !s.login && s.ken === UB.email, s);
      if (s.end) { s = await away(pg, '#btnEndReset'); await sleep(6000); s = await st(pg); ok('P16 B のまま', s.ken === UB.email && !s.open, s); }
      await done();
    }
    // P17 sessionStorage が使えない台 ⇒ その頁の間は同じに決められる
    if (want('P17')) for (const b of [true, false]) {
      fresh(); ctx = await newCtx(); const pg = await page(ctx, false); if (b) await put(ctx, BS()); await ctx.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('x', 'SecurityError'); } }); });
      await pg.goto(base + recLink('/index.html')); await card(pg); const s = await press(pg, 'Hito-Pass-17'); onlyA('P17'); ok('P17 ' + (b ? 'B のまま' : '決めました＋ログイン欄'), b ? s.end && s.ken === UB.email : s.login && /決めました/.test(s.err), s);
      await done();
    }
    // P18 部屋の URL（/r/）で送ったメール ⇒ B が札の裏でも後でもその部屋に入らない・居なければ入った後に進む・切れたリンクでも B は入らない
    if (want('P18')) {
      const R = '/r/0123456789abcdef0123456789abcdef', J = () => S.rpcs.filter((x) => /room_join/.test(x));
      let [pg] = await openLink(R, BS()); await sleep(800); await press(pg, 'Hito-Pass-18'); let s = await away(pg, '#btnEndReset'); ok('P18 ★B は部屋に入らない・ホームへ★', !J().length && s.href === '/' && s.ken === UB.email, { s, j: J() }); await done();
      [pg] = await openLink(R); s = await press(pg, 'Hito-Pass-18'); if (s.login) { await pg.fill('#loginPass', 'Hito-Pass-18'); await away(pg, '#btnLogin'); } ok('P18 居ない＝入った A が部屋へ', J().join() === 'mj_room_join A', J()); await done();
      fresh(); ctx = await newCtx(); pg = await page(ctx, false); await put(ctx, BS()); await pg.goto(base + deadLink(R)); s = await till(pg, (x) => x.B, 8000); ok('P18 切れたリンク＝B はホームへ', s.B && !J().length, { s, j: J() }); await done();
    }
    // P6 印なしで普通に開く（ログイン済み）⇒ 重ねは一度も出ない
    if (want('P6')) {
      for (const pg0 of ['/index.html', '/taikyoku.html']) {
        fresh(); ctx = await newCtx(); const pg = await page(ctx, true);
        await pg.goto(base + pg0); await sleep(2500);
        const s = await st(pg);
        ok('P6 ' + pg0 + ' 普通に開くと重ねも札も出ない', s.seen.ov === 0 && s.seen.reset === 0, s);
        await ctx.close(); ctx = null;
      }
    }
    ok('外へ出た呼び 0', S.ext.length === 0, S.ext.slice(0, 5));
  } catch (e) { if (!SELF || !String(e.message).startsWith('赤 ')) bad.push('例外 ' + String(e.message).split('\n')[0]); fail++; }
  if (ctx) await ctx.close().catch(() => {});
  return { pass, fail, bad };
}

(async () => {
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  PORT = srv.address().port;
  const br = await (CR ? pw.chromium : pw.webkit).launch();
  if (!SELF) {
    const r = await run(br);
    console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`pwreset-e2e ${CR ? 'Chromium' : 'WebKit'}: ${r.pass} passed, ${r.fail} failed`);
    await Promise.race([br.close(), sleep(10000)]); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const C = 'js/gamen-core.mjs', L = 'js/exally-login.js';
  // [名前, ファイル, 元の字, 壊した字, 走らせる場面]
  const W = [
    ['★リンクでログインさせる★', C, 'detectSessionInUrl: false', 'detectSessionInUrl: true', 'P8', ["history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));", '']],
    ['リンクの門を呼ばない', C, 'resetLinkGate().catch(() => { /* 門が落ちても頁は普通に動く */ });', '', 'P1'],
    ['URL を掃除しない', C, "history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));", '', 'P1'],
    ['期限切れを見ない', C, 'if (LINK_ERR.test(all)) dead = true;', 'if (false) dead = true;', 'P3b'],
    ['期限切れの字を出さない', C, '  loginUi.error(LINK_DEAD);', '', 'P3'],
    ['居る人も期限切れで塞ぐ', C, '  if (await currentUser().catch(() => null)) return;\n', '', 'P4'],
    ['目印だけを黙って捨てる', C, 'if (!v && (had || RESET_IN.test(all))) dead = true;', '', 'P9'],
    ['券を置かない（読み直しで切れる）', C, 'if (v) sessionStorage.setItem(LINK_KEY, JSON.stringify(v));', 'if (v) ;', 'P10'],
    ['寿命を見ない', C, ' || !(v.until > Date.now())', '', 'P10'],
    ['札の裏で頁を始める', C, 'let hold = CARD;', 'let hold = false;', 'P8'],
    ['★B が居てもログイン欄を出す★', C, 'return !!u && !(ok && u.id === LINK.s);', 'return false;', 'P8,P16'],
    ['決めた本人の古いログインで中を開く', C, 'return !!u && !(ok && u.id === LINK.s);', 'return !!u;', 'P2'],
    ['★倉庫に確かめられない＝だれも居ない★', C, 'const deviceUser = () => realUser((storedAuth() || {}).user);', 'const deviceUser = () => { const s = storedAuth(); return s && s.expires_at * 1000 > Date.now() ? realUser(s.user) : null; };', 'P16'],
    ['決めた後も券が残る', C, 'function endCard(ok) {\n  putLink(null);', 'function endCard(ok) {', 'P11'],
    ['やめるで券が残る', C, 'function leaveCard() {\n  putLink(null);', 'function leaveCard() {', 'P15'],
    ['B のまま部屋の URL を読み直す', C, 'if (u && u.id !== LINK.s && inRoomUrl()) ', 'if (false) ', 'P18'],
    ['切れたリンクの B を部屋に入れる', C, 'if (inRoomUrl() && deviceUser()) { hold = true; ', 'if (false) { ', 'P18'],
    ['★決めた後の欄で、後から入った B を見ない★', C, 'other: otherOnDevice', 'other: () => false', 'P19'],
    ['登録の前に見直さない', L, 'if (otherIn()) return;\n      err("");\n      busy(true);\n      var r = await sb.auth.signUp(', 'err("");\n      busy(true);\n      var r = await sb.auth.signUp(', 'P19'],
    ['入った後に読み直さない', C, 'if (CARD) { leaveCard(); return; }', '', 'P1'],
    ['★今入っている人の券で送る★', L, 'Authorization: "Bearer " + o.link.token', 'Authorization: "Bearer " + ((JSON.parse(localStorage.getItem("mj-auth") || "{}")).access_token || o.link.token)', 'P8'],
    ['札にメールを出さない', L, '(o.link.email ? esc(o.link.email) + "<br>" : "")', '""', 'P1'],
    ['断られても切れたと言わない', L, 'if (r.status === 401 || r.status === 403) return "dead";', '', 'P11'],
    ['429 を電波と言わない', L, 'r.status === 429 || ', '', 'P12'],
    ['same_password を決まったと見ない', L, 'return "ok";\n          return friendly', 'return friendly({ message: m });\n          return friendly', 'P12'],
    ['30秒で諦めない', L, 'stop.abort(); }, 30000)', '}, 30000)', 'P12b'],
    ['二度押しを止めない', L, 'if ($("btnSetPass").disabled) return;', '', 'P14'],
    ['送る間に［やめる］が押せる', L, '$("btnSetPass").disabled = $("btnQuitReset").disabled = true;', '$("btnSetPass").disabled = true;', 'P14'],
    ['決めた後のログイン欄にメールを入れない', L, '      $("loginEmail").value = o.link.email;\n', '', 'P1'],
    ['決めた事を言わない', L, 'if (r === "ok") err("パスワードを決めました。\\n新しいパスワードで入ってください", true);', 'if (r === "ok") err("");', 'P1'],
  ];
  const part = /^(\d+)\/(\d+)$/.exec(process.env.PART || ''); // PART=1/3＝手元で分けて並べる時だけ（既定は全部）
  if (part) W.splice(0, W.length, ...W.filter((_, i) => i % +part[2] === +part[1] - 1));
  let red = 0;
  for (const [nm, file, from, to, only, more] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to, more }; ONLY.splice(0, ONLY.length, ...only.split(',')); // 壊した所の場面だけ（赤にならなければ緑のままと出る）
    const r = await run(br);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）' + (r.fail && r.bad[0] ? '  例: ' + r.bad[0] : ''));
    if (r.fail) red++;
  }
  console.log(`pwreset-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length && W.length ? 0 : 1);
})();
