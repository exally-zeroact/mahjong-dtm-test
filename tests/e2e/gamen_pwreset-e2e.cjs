// PWRESET 画面の試験（mahjong_pwreset_sadame v3）。node gamen_pwreset-e2e.cjs <作業木> [--chromium|--self] [ONLY=P1,P2]
// パス再設定のメールのリンクで開いた時に、ログイン済みでも再設定の札が出る・期限切れは字つきのログイン・別タブは奪われない を本物の WebKit で数える。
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
const jwt = (name, exp, who = U) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: who.id, exp, role: 'authenticated', aud: 'authenticated', jti: name, session_id: 'spw' }) + '.c2ln';
const session = (name, rt, who = U) => { const e = nowS() + 3600; return { access_token: jwt(name, e, who), token_type: 'bearer', expires_in: 3600, expires_at: e, refresh_token: rt, user: who }; };

let S = null;
const fresh = () => { S = { puts: [], pwLogins: 0, ext: [], n: 0, userDelay: 0, putSt: [], putDelay: 0 }; return S; };
function sbApi(q, r, u, body) {
  const send = (st, o) => { r.writeHead(st, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(o)); };
  // 券の人（sub）で答える＝誰の券で来たかを数える
  const sub = (() => { try { return JSON.parse(Buffer.from(String(q.headers.authorization || '').split('.')[1], 'base64url').toString()).sub; } catch { return ''; } })();
  const me = sub === UB.id ? UB : U;
  if (u.pathname === '/auth/v1/user' && q.method === 'GET') { if (S.userDelay) return void setTimeout(() => send(200, me), S.userDelay); return send(200, me); }
  if (u.pathname === '/auth/v1/user' && q.method === 'PUT') { let b = {}; try { b = JSON.parse(body || '{}'); } catch { /* 空 */ } S.puts.push({ ...b, sub });
    const c = S.putSt.length ? S.putSt.shift() : 200, ans = () => send(c, c === 200 ? me : { code: c, msg: 'fake ' + c });
    if (S.putDelay) return void setTimeout(ans, S.putDelay); return ans(); }
  if (u.pathname === '/auth/v1/token') {
    if (u.query.grant_type === 'password') S.pwLogins++;
    return send(200, session('at' + (++S.n), 'rt' + S.n, /rtB/.test(body) ? UB : U));
  }
  if (u.pathname === '/auth/v1/logout') return send(204, {});
  const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname);
  if (m) {
    const fn = m[1];
    if (fn === 'mj_my_rooms') return send(200, { ok: true, rooms: [] });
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
    const f = path.join(ROOT, (p === '/' ? '/index.html' : p).replace(/^\/+/, ''));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    let b = fs.readFileSync(f);
    const ext = path.extname(f);
    if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
      b = b.toString('utf8').replace(/\r\n/g, '\n');
      if (mutate && f.endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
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
  const st = (pg) => pg.evaluate(() => { const o = document.getElementById('loginOv'); const e = document.getElementById('loginErr');
    return { open: !!(o && o.classList.contains('open')), reset: !!document.getElementById('loginNew'), login: !!document.getElementById('btnLogin'), err: e ? e.textContent : '', href: location.pathname + location.search + location.hash, seen: window.__seen }; });
  const until = async (f, ms) => { const end = Date.now() + ms; for (;;) { if (await f()) return true; if (Date.now() > end) return false; await sleep(100); } };
  let ctx = null;
  try {
    // P1/P2 リンクで開く（未ログイン／ログイン済み）⇒ 4頁とも再設定の札が出る・決めたら PUT で新しいパス・読み直して印なし・札が出ない
    for (const logged of [false, true]) {
      const T = logged ? 'P2' : 'P1';
      if (!want(T)) continue;
      for (const pg0 of ['/index.html', '/taikyoku.html', '/senseki.html', '/league.html']) {
        fresh(); ctx = await newCtx(); const pg = await page(ctx, logged);
        await pg.goto(base + recLink(pg0));
        const shown = await until(async () => { const s = await st(pg); return s.open && s.reset; }, 15000);
        ok(T + ' ' + pg0 + ' 再設定の札が出る', shown, await st(pg));
        if (shown) {
          await pg.fill('#loginNew', 'NewPass-123');
          const nav = pg.waitForNavigation({ timeout: 15000 }).catch(() => null);
          await pg.click('#btnSetPass');
          await nav; await sleep(1500);
          const s = await st(pg);
          ok(T + ' ' + pg0 + ' 新しいパスを送った', S.puts.length === 1 && S.puts[0].password === 'NewPass-123', S.puts);
          ok(T + ' ' + pg0 + ' 決めた後は印なし・札も重ねも出ない', !/pwreset|type=recovery/.test(s.href) && !s.reset && !s.open, s);
        }
        await ctx.close(); ctx = null;
      }
    }
    // P3/P4 期限切れのリンク ⇒ 未ログイン：字つきのログイン（札は出ない）／ログイン済み：塞がない。どちらも URL の印と誤りは消す
    for (const logged of [false, true]) {
      const T = logged ? 'P4' : 'P3';
      if (!want(T)) continue;
      fresh(); ctx = await newCtx(); const pg = await page(ctx, logged);
      await pg.goto(base + deadLink('/index.html'));
      if (!logged) await until(async () => { const s = await st(pg); return s.open && s.login && /期限切れ/.test(s.err); }, 15000); else await sleep(3000);
      const s = await st(pg);
      ok(T + ' 期限切れで再設定の札は出ない', s.seen.reset === 0 && !s.reset, s);
      ok(T + ' URL の印と誤りが消える', !/pwreset|error/.test(s.href), s.href);
      if (!logged) ok('P3 未ログイン＝字つきのログインの窓', s.open && s.login && /期限切れ/.test(s.err), s);
      else ok('P4 ログイン済み＝重ねを出さない', s.seen.ov === 0, s);
      await ctx.close(); ctx = null;
    }
    // P5 別タブ：tab1 が対局（a=ログイン済みで窓を出していない／b=窓からログインした＝部品が mount 済み）⇒ tab2 でリンクを開いても tab1 は奪われない
    for (const mode of ['a', 'b']) {
      if (!want('P5')) break;
      fresh(); ctx = await newCtx(); const t1 = await page(ctx, mode === 'a');
      await t1.goto(base + '/taikyoku.html');
      if (mode === 'b') {
        await until(async () => (await st(t1)).login, 15000);
        await t1.fill('#loginEmail', U.email); await t1.fill('#loginPass', 'OldPass-1'); await t1.click('#btnLogin');
        await until(async () => !(await st(t1)).open, 15000);
      } else await sleep(1500);
      const before = await st(t1);
      const t2 = await ctx.newPage();
      await t2.goto(base + recLink('/index.html'));
      const t2ok = await until(async () => (await st(t2)).reset, 15000);
      await sleep(2500);
      const after = await st(t1);
      ok('P5' + mode + ' リンクのタブには札が出る', t2ok);
      ok('P5' + mode + ' 前のタブは札に奪われない（' + (mode === 'b' ? '窓から入った' : '窓を出していない') + '）', after.seen.reset === 0 && !after.reset && !after.open && after.href === before.href, { before, after, pw: S.pwLogins });
      await ctx.close(); ctx = null;
    }
    // P7 倉庫の返事が遅い（電波の遅いスマホ）＝札が出てすぐ打つ ⇒ 遅れて来る PASSWORD_RECOVERY で札が作り直されず、打った字のまま新しいパスが送られる
    if (want('P7')) {
      for (const pg0 of ['/index.html', '/taikyoku.html']) {
        fresh(); S.userDelay = 1500; ctx = await newCtx(); const pg = await page(ctx, false);
        await pg.goto(base + recLink(pg0));
        const shown = await until(async () => { const s = await st(pg); return s.open && s.reset; }, 15000);
        ok('P7 ' + pg0 + ' 再設定の札が出る', shown, await st(pg));
        if (shown) {
          await pg.fill('#loginNew', 'Slow-Pass-7');
          await sleep(3000);
          const v = await pg.evaluate(() => (document.getElementById('loginNew') || {}).value);
          ok('P7 ' + pg0 + ' 遅れた合図の後も打った字が残る', v === 'Slow-Pass-7', v);
          const nav = pg.waitForNavigation({ timeout: 15000 }).catch(() => null);
          await pg.click('#btnSetPass');
          await nav; await sleep(1500);
          ok('P7 ' + pg0 + ' 打った字で新しいパスを送った', S.puts.length === 1 && S.puts[0].password === 'Slow-Pass-7', S.puts);
        }
        await ctx.close(); ctx = null;
      }
    }
    // ── PWRESET-HITO（12-25）：変わるのは必ずリンクの人。札を出すのはリンクの券が在る時だけ ──
    const who = (pg) => pg.evaluate(() => { try { return JSON.parse(localStorage.getItem('mj-auth')).user.email; } catch { return ''; } });
    const other = async (cx, sess) => { const t = await cx.newPage(); await t.goto(base + '/__seed.html'); await t.evaluate((v) => { if (v) localStorage.setItem('mj-auth', v); else localStorage.removeItem('mj-auth'); }, sess ? JSON.stringify(sess) : null); await t.close(); };
    const card = (pg) => until(async () => { const s = await st(pg); return s.open && s.reset; }, 15000);
    const openLink = async (pg0) => { fresh(); ctx = await newCtx(); const pg = await page(ctx, false); await pg.goto(base + recLink(pg0)); const c = await card(pg); await until(async () => (await who(pg)) !== '', 5000); return [pg, c]; };
    const press = async (pg, pass) => { await pg.fill('#loginNew', pass); const nav = pg.waitForNavigation({ timeout: 6000 }).catch(() => null); await pg.click('#btnSetPass'); await nav; await sleep(1200); };
    const resetErr = (pg) => pg.evaluate(() => (document.getElementById('loginResetErr') || {}).textContent || '');
    // P8 A の札が出たまま、別のタブで B が入る ⇒ 変わるのは A だけ・B の画面へ戻る
    if (want('P8')) for (const pg0 of ['/index.html', '/taikyoku.html', '/senseki.html', '/league.html']) {
      const [pg, c] = await openLink(pg0); ok('P8 ' + pg0 + ' 札が出る', c, await st(pg));
      await other(ctx, session('atB', 'rtB', UB)); await press(pg, 'Hito-Pass-8'); const s = await st(pg);
      ok('P8 ' + pg0 + ' ★変わったのはリンクの人だけ★', S.puts.length === 1 && S.puts[0].sub === U.id, S.puts);
      ok('P8 ' + pg0 + ' B の画面へ戻る', (await who(pg)) === UB.email && !s.reset && !s.open && !/pwreset|access_token/.test(s.href), s);
      await ctx.close(); ctx = null;
    }
    // P9 目印だけ（券なし）⇒ 札を出さない。入っている人は普通に・居なければ訳の字
    if (want('P9')) for (const logged of [true, false]) {
      fresh(); ctx = await newCtx(); const pg = await page(ctx, logged); await pg.goto(base + '/index.html?pwreset=1'); await sleep(2500); const s = await st(pg);
      ok('P9 目印だけ・ログイン' + (logged ? '済み' : '前') + ' 札を出さない', !s.seen.reset && !/pwreset/.test(s.href), s);
      ok('P9 目印だけ・ログイン' + (logged ? '済み＝塞がない' : '前＝訳の字'), logged ? !s.open : s.open && s.login && /使えません/.test(s.err), s);
      await ctx.close(); ctx = null;
    }
    // P10 札のまま読み直す（# は部品が消した後）⇒ 札が続き、B が入っていても変わるのは A
    if (want('P10')) {
      const [pg] = await openLink('/index.html'); await other(ctx, session('atB', 'rtB', UB)); await pg.reload(); const c = await card(pg);
      ok('P10 読み直しても札が続く', c, await st(pg));
      if (c) { await press(pg, 'Hito-Pass-10'); ok('P10 ★変わったのはリンクの人だけ★', S.puts.length === 1 && S.puts[0].sub === U.id, S.puts); }
      await ctx.close(); ctx = null;
    }
    // P11 券が断られた（401/403）⇒ 札を閉じて訳の字。もう一度は送らない
    if (want('P11')) for (const c0 of [401, 403]) {
      const [pg] = await openLink('/index.html'); S.putSt = [c0]; await press(pg, 'Hito-Pass-11'); const s = await st(pg);
      ok('P11 ' + c0 + ' ログインの札に訳の字', s.open && s.login && !s.reset && /使えません/.test(s.err) && !/pwreset/.test(s.href) && S.puts.length === 1, s);
      await ctx.close(); ctx = null;
    }
    // P12 通信切れ・500 ⇒ 札は残り つながらない字・もう一度押せて変わる
    if (want('P12')) for (const c0 of [0, 500]) {
      const [pg] = await openLink('/index.html'); S.putSt = [c0]; await pg.fill('#loginNew', 'Hito-Pass-12'); await pg.click('#btnSetPass');
      const said = await until(async () => /つながりません/.test(await resetErr(pg)), 6000);
      ok('P12 ' + c0 + ' つながらない字・札は残る', said && (await st(pg)).reset, await resetErr(pg));
      const nav = pg.waitForNavigation({ timeout: 6000 }).catch(() => null); await pg.click('#btnSetPass').catch(() => null); await nav; await sleep(1200); const s = await st(pg);
      ok('P12 ' + c0 + ' もう一度で変わる', S.puts.length === 2 && S.puts[1].sub === U.id && !s.reset && !s.open, { p: S.puts, s });
      await ctx.close(); ctx = null;
    }
    // P13 決めた時に誰も入っていない ⇒ 変わった事を言ってログインの札
    if (want('P13')) {
      const [pg] = await openLink('/index.html'); await other(ctx, null); await press(pg, 'Hito-Pass-13'); const s = await st(pg);
      ok('P13 変わった・ログインの札でそう言う', S.puts.length === 1 && S.puts[0].sub === U.id && s.open && s.login && /変えました/.test(s.err), { p: S.puts, s });
      await ctx.close(); ctx = null;
    }
    // P14 釦と Enter の二度押し ⇒ 送るのは1回
    if (want('P14')) {
      const [pg] = await openLink('/index.html'); S.putDelay = 800; await pg.fill('#loginNew', 'Hito-Pass-14'); await pg.press('#loginNew', 'Enter'); await pg.press('#loginNew', 'Enter'); await sleep(3000); const s = await st(pg);
      ok('P14 送るのは1回・入れる', S.puts.length === 1 && !s.reset && !s.open, { p: S.puts, s });
      await ctx.close(); ctx = null;
    }
    // P15 リンクの確かめ（GET /user）が詰まり、変える方だけ通る ⇒ 札が固まらない。誰も居なければ変わった事を言う・別の人が居ればその人の画面へ
    if (want('P15')) for (const b of [false, true]) {
      const nm = 'P15 ' + (b ? '別の人が居る' : '誰も居ない');
      fresh(); S.userDelay = 90000; ctx = await newCtx(); const pg = await page(ctx, false);
      if (b) { await pg.goto(base + '/index.html'); await other(ctx, session('atB', 'rtB', UB)); }
      await pg.goto(base + recLink('/index.html')); const c = await card(pg); ok(nm + ' 札が出る', c, await st(pg));
      if (c) {
        await pg.fill('#loginNew', 'Hito-Pass-15'); await pg.click('#btnSetPass');
        const out = await until(async () => { const s = await st(pg).catch(() => null); return !!s && !s.reset && (b || /変えました/.test(s.err)); }, 14000); await sleep(1200);
        const s = await st(pg);
        ok(nm + ' ★固まらない★', !!out && S.puts.length === 1 && S.puts[0].sub === U.id && !s.reset && !/pwreset|access_token/.test(s.href), { p: S.puts, s });
        ok(nm + ' 行き先', b ? (await who(pg)) === UB.email && !s.open : s.open && s.login && /変えました/.test(s.err), s);
      }
      await ctx.close(); ctx = null;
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
  const C = 'js/gamen-core.mjs';
  const W = [
    ['リンクの門を呼ばない', C, 'resetLinkGate().catch(() => { /* 門が落ちても頁は普通に動く */ });', ''],
    ['再設定の印でも窓を出さない', C, '    return;\n  }\n  showLogin(afterReset);\n}', '    return;\n  }\n}'],
    ['期限切れを見ない（札が出る）', C, '  if (!LINK) {\n    dropLinkMarks();', '  if (false) {\n    dropLinkMarks();'],
    ['期限切れの印を消さない', C, '  if (!LINK) {\n    dropLinkMarks();', '  if (!LINK) {'],
    ['期限切れの字を出さない', C, '    loginUi.error(LINK_DEAD);', ''],
    ['ログイン済みでも期限切れで塞ぐ', C, '    if (u) return;\n    showLogin(afterReset);', '    showLogin(afterReset);'],
    ['別タブの合図を通す', C, "if (ev === 'PASSWORD_RECOVERY' && !LINK) return;", ''],
    ['★今入っている人の券で送る★', C, 'updateUser: (x) => setLinkPass(x.password),', 'updateUser: (x) => A.updateUser(x),'],
    ['目印だけでも札を出す', C, '  if (!LINK) {\n    dropLinkMarks();', '  if (LINK_ERR.test(h)) {\n    dropLinkMarks();'],
    ['券を置かない（読み直しで切れる）', C, 'tabBox.set(LINK_KEY, v ? JSON.stringify(v) : null);', ''],
    ['断られても札のまま', C, 'if (r.st === 401 || r.st === 403)', 'if (r.st === 1)'],
    ['変えた事を言わない', C, "if (!u) tabBox.set(SAY_KEY, 'done');", ''],
    ['二度押しを止めない', C, 'return pwRun || (pwRun', 'return (pwRun'],
    ['札が在っても遅れた合図を通す（打った字が消える）', C, "if (ev === 'PASSWORD_RECOVERY' && document.getElementById('loginNew')) return; ", ''],
    ['部品に包みでなく素の sb を渡す', C, 'sb: loginSb(),', 'sb: sb(),'],
    ['決めた後もリンクと印が残る', C, 'LINK = null; tabBox.set(LINK_KEY, null); dropLinkMarks(); }', 'LINK = null; }'],
    ['今の人を訊く待ちを区切らない（固まる）', C, 'setTimeout(() => go(late), SESSION_WAIT_MS)', 'setTimeout(() => go(late), 9e5)'],
    ['区切った時に端末に残る人を見ない', C, '(g === late ? (storedAuth() || {}).user :', '(g === late ? null :'],
  ];
  const part = /^(\d+)\/(\d+)$/.exec(process.env.PART || ''); // PART=1/3＝手元で分けて並べる時だけ（既定は全部）
  if (part) W.splice(0, W.length, ...W.filter((_, i) => i % +part[2] === +part[1] - 1));
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）' + (r.fail && r.bad[0] ? '  例: ' + r.bad[0] : ''));
    if (r.fail) red++;
  }
  console.log(`pwreset-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length && W.length ? 0 : 1);
})();
