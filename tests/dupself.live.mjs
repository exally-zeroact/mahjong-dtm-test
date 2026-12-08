/* dupself.live.mjs — DUPSELF の live（定め memory/mahjong_tataki_2026-11-20/dupself_sadame.md v1.1 §①・12-08 司さん「これから違う名前でも新規でもならんようにしとけよ」）
 * 本物のテスト倉庫（khaw）で、持ち主（人1）の戦績の「たか」の行が、どの段でも1行のままかを数える：
 *   段0 つなぐ前：共有の部屋 rS（人2 が入っている）・1人の部屋 rP に「たかお」、1人の部屋 rT に「たかちゃん」（名前だけ）
 *   段1 たかお＋たかちゃんを［名前を統一］（mj_name_group merge）
 *   段2 新しく登録した人2（名 たかお）が rS の「たかお」を自分と選んでつなぐ（途中でつなぐ）
 *   段3 新しい部屋 rN で「たかお」（名前だけ）が打つ
 *   段4 新しい部屋 rM で「たかちゃん」（字の違う名）が打つ
 *   各段で mj_account('my_stats', {v:2}) と mj_my_names() を読み、lib/my-stats.mjs の myNameStats（画面と同じ数え）に通す。
 *   壊し：段2〜4 の頁から own を外すと「たか」が2行に分かれる＝この試験は分かれを見つけられる。
 * 手元・鍵が要る（tests-no-ci.json）。1つの塊で全部戻す（raise で終える＝khaw に残らない）。
 * 使い方: node tests/dupself.live.mjs [--with-schema]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk } from '../lib/rules.mjs';
import { myNameStats } from '../lib/my-stats.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }
const HEAD = process.argv.includes('--with-schema') ? 'begin;\n' + fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8') + '\n' : '';

async function mq(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  return { status: r.status, text: await r.text() };
}
async function rows(query) {
  const { status, text } = await mq(query);
  let j = null; try { j = JSON.parse(text); } catch (_) { /* 字 */ }
  if (status >= 300 || !Array.isArray(j)) throw new Error(`倉庫 ${status}: ${text.slice(0, 400)}`);
  return j;
}

const D = '$';
const q = (t) => D + t + D;
const lit = (s) => q('v') + s + q('v');
const J = (x) => String(JSON.stringify(x));
const U = () => crypto.randomUUID();
const jb = (x) => `${lit(J(x))}::jsonb`;
const MAIL = 'mj-dupself.invalid';
const NB = 'ds' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const NU = 2; // 人1 持ち主（司）・人2 たかお（新しく登録した人）
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'create:%' or kind like 'join:%';`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
  res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sql) => `res := res || jsonb_build_object('${key}', (${sql}));`;
const R4 = (() => { const x = rulesOk({ players: 4, rate: 100 }); if (!x.ok) throw new Error('ルール'); return x.rules; })();
const CR = (name) => `public.mj_room_create(gen_random_uuid(), ${lit(name)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`;
const W = (key, room, ops) => `${RS} ${T(key, `public.mj_write(${room}, gen_random_uuid(), ${jb(ops)})`)}`;
const LM = (key, room, member = 'null') => `${RS} ${T(key, `public.mj_link_me(${room}, ${member}, false, null)`)}`;
const NM = (key, name) => `${RS} ${T(key, `public.mj_my_name(${lit(name)})`)}`;
const MU = (room, mid) => `(select m.user_id from mahjong.members m where m.room_id = ${room} and m.id = '${mid}'::uuid)`;
const READ = (k) => `${ROW('st' + k, `public.mj_account('my_stats', jsonb_build_object('v', 2, 'at', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))`)} ${ROW('nm' + k, `public.mj_my_names()`)}`;

/* 部屋ごとの名と半荘1つ（持ち主＝司も座る＝my_stats は自分が座った卓だけ返す・たか の席は 40000 のトップ＝行の点の和は 40000×n・トップ n） */
const room = (tag, taka) => {
  const m = { me: U(), t: U(), a: U(), b: U() }, s = U(), t = U(), h = U();
  return {
    m, taka,
    add: [{ op: 'member_add', member_id: m.me, name: '司' }, { op: 'member_add', member_id: m.t, name: taka }, { op: 'member_add', member_id: m.a, name: tag + '1' }, { op: 'member_add', member_id: m.b, name: tag + '2' }],
    pt: [{ op: 'session_add', session_id: s, date: '2026-12-08', rate: 100 }, { op: 'table_add', table_id: t, session_id: s, label: '卓1' },
      { op: 'hanchan_start', hanchan_id: h, table_id: t, seats: [m.t, m.me, m.a, m.b], cells: [40000, 30000, 20000, 10000] }],
  };
};
const RM = { S: room('S', 'たかお'), P: room('P', 'たかお'), T: room('T', 'たかちゃん'), N: room('N', 'たかお'), M: room('M', 'たかちゃん') };
const MK = (k, v) => `${RS} ${T('mk_' + k, CR(NB + k))} ${v} := (r ->> 'room_id')::uuid; ${W('add_' + k, v, RM[k].add)} ${W('pt_' + k, v, RM[k].pt)} ${LM('me_' + k, v, `'${RM[k].m.me}'::uuid`)}`;

const SQL = `${HEAD}do ${q('ds')} declare res jsonb := '{}'; r jsonb; i int; rs uuid; rp uuid; rt uuid; rn uuid; rm uuid; nk jsonb; us uuid[] := '{}'; ss uuid[] := '{}';
begin
  for i in 1..${NU} loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, ${NU}) k;
  ${asWho(1)} ${NM('n1', '司')}
  ${MK('S', 'rs')} ${MK('P', 'rp')} ${MK('T', 'rt')}
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (rs, us[2], 'nyu', 'pass');
  /* 段0 つなぐ前 */
  ${READ(0)}
  /* 段1 たかお＋たかちゃんを統一（名前だけの鍵＝members.name_key） */
  nk := (select jsonb_agg(distinct m.name_key) from mahjong.members m where m.room_id in (rp, rt) and m.name in ('たかお', 'たかちゃん'));
  ${RS} ${T('merge', `public.mj_name_group(coalesce((public.mj_my_names() ->> 'rev')::bigint, 0), jsonb_build_object('op', 'merge', 'keys', nk, 'shown_name', 'たかお'))`)}
  ${READ(1)}
  /* 段2 新しく登録した人2 が rS の「たかお」を自分と選ぶ */
  ${asWho(2)} ${NM('n2', 'たかお')}
  ${LM('lk0', 'rs')}
  ${LM('lk', 'rs', `'${RM.S.m.t}'::uuid`)}
  ${ROW('lk_u', MU('rs', RM.S.m.t) + ' = us[2]')}
  ${asWho(1)}
  ${READ(2)}
  /* 段3 新しい部屋 rN で「たかお」（名前だけ） */
  ${MK('N', 'rn')}
  ${READ(3)}
  /* 段4 新しい部屋 rM で「たかちゃん」 */
  ${MK('M', 'rm')}
  ${READ(4)}
  raise exception 'MJRESULT%', res::text;
end ${q('ds')};`;

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 600) : '')); } };
const isOk = (r) => r && r.ok === true;

if (HEAD) console.log('  （--with-schema：作業木の schema.sql を同じ取引の頭で当てて回す＝塊ごと戻る）');
const { text } = await mq(SQL);
let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
const at = msg.indexOf('MJRESULT');
let o = null;
if (at < 0) say('塊が回った', false, msg.slice(0, 800));
else o = JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]);
if (o) {
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  say('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  const setup = ['n1', 'n2', 'merge', 'lk', ...['S', 'P', 'T', 'N', 'M'].flatMap((k) => ['mk_' + k, 'add_' + k, 'pt_' + k, 'me_' + k])];
  say('台：部屋5つ・名前・半荘・統一・つなぐが倉庫に当たった', setup.every((k) => isOk(o[k])), J(setup.filter((k) => !isOk(o[k])).map((k) => [k, o[k]])));
  say('段2 人2 が rS の「たかお」につながった（倉庫の members.user_id）', o.lk_u === true, J([o.lk0, o.lk, o.lk_u]));
  const pages = (k, strip) => [{ after: null, data: strip ? { ...o['st' + k], rows: (o['st' + k].rows || []).map(({ own, ...x }) => (void own, x)) } : o['st' + k] }];
  const stat = (k, strip) => myNameStats(pages(k, strip), { mode: 'pt', groups: isOk(o['nm' + k]) ? o['nm' + k].groups : [] });
  const taka = (r) => (r.ok ? r.names.filter((x) => /たか/.test(x.name || '') || /たか/.test(x.shown_name || '')) : []);
  const tot = (x) => (x.groups && x.groups[4] ? x.groups[4] : null);
  const show = (r) => J(r.ok ? r.names.map((x) => [x.key || x.group_id, x.name || x.shown_name, x.n]) : r);
  const want = [[0, 2, 'つなぐ前・統一の前＝たかお n2（rS rP）・たかちゃん は別の行'], [1, 3, '統一の後＝1行 n3'], [2, 3, '人2 が途中でつないだ後も1行 n3（増えない・分かれない）'], [3, 4, '新しい部屋で名前だけの「たかお」＝1行 n4'], [4, 5, '新しい部屋で「たかちゃん」＝1行 n5']];
  for (const [k, n, label] of want) {
    const pg = o['st' + k];
    say(`段${k} 読みが ok・1頁（more なし）・v2`, isOk(pg) && pg.more === false && pg.v === 2 && isOk(o['nm' + k]), J([pg && pg.err, pg && pg.more, o['nm' + k]]).slice(0, 300));
    const r = stat(k, false), tk = taka(r);
    if (k === 0) {
      const ta = tk.filter((x) => x.name === 'たかお');
      say(`段0 ${label}`, r.ok && ta.length === 1 && ta[0].n === 2 && tk.length === 2, show(r));
    } else {
      say(`段${k} ${label}`, r.ok && tk.length === 1 && tk[0].n === n && tot(tk[0]) && tot(tk[0]).n === n && tot(tk[0]).scoreSum === 40000 * n && tot(tk[0]).top === n, show(r));
    }
  }
  /* own の行が倉庫から来ている（段2 で rS は共有＝持ち主から見て own＝'m '） */
  say('段2 my_stats v2 の行は全部 own を持つ（持ち主＝m）', isOk(o.st2) && o.st2.rows.length === 3 && o.st2.rows.every((x) => x.own === 'm '), J(isOk(o.st2) && o.st2.rows.map((x) => x.own)));
  /* 壊し：own を外すと分かれる＝この試験は分かれを見つけられる */
  for (const k of [2, 3]) {
    const b = taka(stat(k, true));
    say(`壊し 段${k} の頁から own を外すと「たか」が2行に分かれる（この試験が赤にできる）`, b.length >= 2, show(stat(k, true)));
  }
}
const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
  (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`))[0];
say('倉庫に試しの人・部屋が残っていない', lf.u === 0 && lf.r === 0, J(lf));
console.log(`\ndupself.live: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
