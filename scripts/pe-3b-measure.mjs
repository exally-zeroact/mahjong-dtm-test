/* pe-3b-measure.mjs — P-e の門 3b（pe_sadame v1.1 §2 T2）：本物の画面で A が［✓］を押してから B の表に行が描かれるまで（最大 < 1 秒）
 * 本物のテスト倉庫（khaw だけ・rt-hon.live と同じ門）に捨てアカウント2人 → A が部屋を作り B が名前＋パスで入る → A が人4人・開催日・卓・席を置く →
 * 2枚の本物の画面（taikyoku.html?room=）を開き、A で［＋］→ 点を打つ →［✓］（#eOk）の直前の時刻から B の .r-hyou tbody の行が増えた時刻まで。
 * 同じ機械の Date.now を両方の画面で使う（時計は1つ）。試しの人・部屋・数え・合図の行は finally で消して残り0を数える。
 * 本番前の門（重い・手元のテスト線 push 前には回さない＝CLAUDE.md 規則10）。テスト版の画面か、手元で配った木（旧版と新版を混ぜる）で回す。
 * 使い方: PW_FROM=<package.json（supabase-js と playwright を借りる）> node scripts/pe-3b-measure.mjs [--engine webkit|chromium] [--n 20]
 *          [--a <URL か 木の道>] [--b <URL か 木の道>]   既定はどちらも https://mahjong-dtm-test.vercel.app
 *   木の道を渡すとその木を 127.0.0.1 で配る（js/supa-config.js が test の木だけ）。旧版＝git worktree add <道> <前の commit>。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from './apply-schema.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const ENGINE = arg('--engine', 'webkit');
const N = Number(arg('--n', '20'));
const GATE = 1000;
const DEF = 'https://mahjong-dtm-test.vercel.app';
const SRC_A = arg('--a', DEF), SRC_B = arg('--b', DEF);

const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const url = /url:\s*'([^']+)'/.exec(src)[1];
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url)[1];
const anonKey = /key:\s*'([^']+)'/.exec(src)[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
if (!process.env.PW_FROM) { console.log('★中止★ PW_FROM（supabase-js と playwright を借りる package.json）が無い'); process.exit(1); }
const req = createRequire(process.env.PW_FROM);
const { createClient } = req('@supabase/supabase-js');
const pw = req('playwright');
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }

async function mq(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) { /* 字 */ }
  return { status: r.status, text: t, j };
}
const lit = (s) => '$v$' + s + '$v$';
const J = (x) => JSON.stringify(x);
const MAIL = 'mj-pe3b.invalid';
const RNAME = 'p3' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 600) : '')); } };

// 木の道なら手元で配る（SW は使わない＝毎回その木の字）
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const servers = [];
async function base(s) {
  if (/^https?:\/\//.test(s)) return s.replace(/\/$/, '');
  const dir = path.resolve(s);
  const cfg = stripJsComments(fs.readFileSync(path.join(dir, 'js/supa-config.js'), 'utf8'));
  if (!/env:\s*'test'/.test(cfg) || !cfg.includes(ref)) throw new Error('配る木が test の倉庫でない ' + dir);
  const sv = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dir, p);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': MT[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((res) => sv.listen(0, '127.0.0.1', res));
  servers.push(sv);
  return 'http://127.0.0.1:' + sv.address().port;
}

const AU = (pth, o = {}, key = anonKey) => fetch(`${url}/auth/v1${pth}`, { ...o, headers: { apikey: key, 'Content-Type': 'application/json', ...(o.headers || {}) } })
  .then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) }));
const ks = await (await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys`, { headers: { Authorization: `Bearer ${token}` } })).json();
const srv = (Array.isArray(ks) ? ks : []).find((k) => k.name === 'service_role')?.api_key;

const who = [], sess = [];
let room = null, ck = null, browser = null;
console.log(`■ pe-3b ${ENGINE} ×${N}・A=${SRC_A}・B=${SRC_B}`);
try {
  if (!srv) throw new Error('service_role の鍵が引けない');
  const sb = [];
  for (let i = 0; i < 2; i++) {
    const email = `mjp3-${crypto.randomBytes(4).toString('hex')}@${MAIL}`;
    const pwd = 'Pw-' + crypto.randomBytes(12).toString('hex');
    const cu = await AU('/admin/users', { method: 'POST', headers: { Authorization: `Bearer ${srv}` }, body: J({ email, password: pwd, email_confirm: true }) }, srv);
    const id = cu.j?.id || cu.j?.user?.id || null;
    if (!id) throw new Error('捨てアカウントが作れない ' + cu.s);
    who.push(id);
    const c = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const li = await c.auth.signInWithPassword({ email, password: pwd });
    if (li.error) throw new Error('パスワードで入れない ' + li.error.message);
    sb.push(c); sess.push(li.data.session);
  }
  await mq(`insert into mahjong.accounts (user_id, human_at) select x::uuid, now() from unnest(array[${who.map((x) => `'${x}'`).join(', ')}]) x on conflict (user_id) do update set human_at = now(); select 1 as k`);
  const [A, B] = sb;
  const cr = await A.rpc('mj_room_create', { p_op_id: crypto.randomUUID(), p_name: RNAME, p_pass: PASS, p_rules: { players: 4 }, p_secrets: { url_token_hash: crypto.randomBytes(32).toString('hex') } });
  room = cr.data?.room_id || null; ck = cr.data?.channel_key || null;
  if (!room || !ck) throw new Error('部屋が作れない ' + J(cr.data ?? cr.error));
  const jn = await B.rpc('mj_room_join', { p_way: 'name', p_room_no: null, p_key: null, p_pass: PASS, p_name: RNAME });
  if (jn.data?.ok !== true) throw new Error('B が入れない ' + J(jn.data ?? jn.error));
  const m = [0, 1, 2, 3].map(() => crypto.randomUUID()), sid = crypto.randomUUID(), tid = crypto.randomUUID();
  const ops = [...m.map((id, i) => ({ op: 'member_add', member_id: id, name: '人' + (i + 1) })),
    { op: 'session_add', session_id: sid, date: new Date().toISOString().slice(0, 10), rate: 100 },
    { op: 'table_add', table_id: tid, session_id: sid, label: '卓1' },
    { op: 'table_seats', table_id: tid, seats: m }];
  const w = await A.rpc('mj_write', { p_room_id: room, p_op_id: crypto.randomUUID(), p_ops: ops });
  if (w.data?.ok !== true) throw new Error('人と卓が置けない ' + J(w.data ?? w.error));
  ok('捨ての2人・部屋・人4人と卓の席を置いた', true);

  browser = await pw[ENGINE].launch();
  const open = async (s, i, burl) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, ['mj-auth', J(s)]);
    const pg = await ctx.newPage();
    await pg.goto(`${burl}/taikyoku.html?room=${encodeURIComponent(room)}`);
    await pg.waitForSelector('#rAdd', { timeout: 30000 });
    return pg;
  };
  const pa = await open(sess[0], 0, await base(SRC_A));
  const pb = await open(sess[1], 1, await base(SRC_B));
  await pb.evaluate(() => {
    window.__rows = [];
    const n = () => document.querySelectorAll('.r-hyou tbody tr').length;
    let last = n();
    new MutationObserver(() => { const k = n(); if (k !== last) { last = k; window.__rows.push({ k, t: Date.now() }); } }).observe(document.body, { childList: true, subtree: true });
    window.__n = n;
  });
  ok('A と B の本物の画面が開いた', true);
  await sleep(3000); // 合図の管に入る間（setAuth → subscribe）
  const kpk = (k) => pa.click('#eKp [data-kp="' + k + '"]');
  const box = (i) => pa.locator('[data-c="' + i + '"]');
  const put = async (i, v) => { await box(i).click(); for (let j = 0; j < 9; j++) await kpk('bs'); for (const ch of String(v)) await kpk(ch); };
  const ms = [];
  for (let i = 0; i < N; i++) {
    const before = await pb.evaluate(() => window.__n());
    await pa.click('#rAdd');
    await put(0, '32000'); await put(1, '28000'); await put(2, '30000'); await box(3).click(); await kpk('ok');
    const t0 = await pa.evaluate(() => Date.now());
    await pa.click('#eOk');
    let tb = null;
    for (let k = 0; k < 150 && tb == null; k++) {
      tb = await pb.evaluate((b) => { const r = window.__rows.find((x) => x.k > b); return r ? r.t : null; }, before);
      if (tb == null) await sleep(20);
    }
    ms.push(tb == null ? 9999 : tb - t0);
    await pa.waitForSelector('#rAdd', { timeout: 15000 });
    await sleep(400);
  }
  const mx = Math.max(...ms);
  console.log(`    （${ENGINE} ${N}回 ms：${ms.join(',')}・最大 ${mx}・真ん中 ${ms.slice().sort((a, b) => a - b)[N >> 1]}）`);
  ok(`3b：A の［✓］→ B の表に描かれるまで ${N}回の最大が ${GATE}ms 未満（${ENGINE}）`, mx < GATE, `最大 ${mx}`);
} catch (e) {
  ok('回った', false, String(e.stack || e.message || e));
} finally {
  try { if (browser) await browser.close(); } catch (_) { /* 次 */ }
  for (const sv of servers) sv.close();
  try {
    const u = who.map((x) => `'${x}'`).join(', ') || 'null';
    const r = await mq(`with d as (delete from mahjong.rooms where owner_user_id in (${u}) or name = ${lit(RNAME)} returning kind, closed_at)
      update mahjong.totals set rooms_all = greatest(rooms_all - (select count(*) from d where kind = 'shared' and closed_at is null), 0) where id = 1;
      delete from mahjong.creates where user_id in (${u});
      delete from mahjong.limits where key in (${u}, ${room ? `'${room}'` : 'null'}, mahjong_private.mj_name_key(${lit(RNAME)})) or kind like 'write:%';
      ${ck ? `delete from realtime.messages where topic = ${lit(ck)};` : ''}
      delete from auth.users where id in (${u}); select 1 as k`);
    if (r.status >= 300) console.log('  ✗ 片付けが落ちた — ' + r.text.slice(0, 300));
  } catch (e) { console.log('  ✗ 片付けが落ちた — ' + String(e.message).slice(0, 300)); }
  const lf = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
    (select count(*)::int from mahjong.rooms where name = ${lit(RNAME)}) as r,
    (select count(*)::int from mahjong.accounts a left join auth.users x on x.id = a.user_id where x.id is null) as orphan
    ${ck ? `, (select count(*)::int from realtime.messages where topic = ${lit(ck)}) as m` : ''}`);
  const left = lf.j?.[0];
  ok('倉庫に試しの人・部屋・合図の行が残っていない', left && left.u === 0 && left.r === 0 && left.orphan === 0 && (left.m ?? 0) === 0, lf.text.slice(0, 200));
}
console.log(`\npe-3b ${ENGINE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
