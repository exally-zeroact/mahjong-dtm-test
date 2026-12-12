/* fix2-people.live.mjs — ★FIX2：public.mj_my_people()（自分の全部の部屋の名簿の人）を本物のテスト倉庫（khaw）で叩く★
 * 定め＝memory/mahjong_tataki_2026-11-20/fix2_meibo_sadame_v1.md v4.1「倉庫」「試験」。手元・鍵が要る（tests-no-ci.json）。1つの取引の塊（最後に例外で全部戻す＝倉庫に何も残さない）。
 *  ① 出るのは自分が開ける部屋（持ち主か room_accounts）の active な人だけ＝入っていない部屋・消した部屋・締め出された部屋・抜けた部屋・消した名簿の人は出ない
 *  ② 同じ name_key は1つ（一番新しく動いた部屋の字）・並び＝部屋の coalesce(last_write_at, created_at) desc・同じ時は name_key の字の順
 *  ③ 上限 300・session 無しは mj_session
 *  ④ 権限：definer・search_path 空・anon と PUBLIC に EXECUTE 無し・authenticated だけ
 * --with-schema：作業木の schema.sql を同じ取引の頭で当ててから回す（塊ごと戻る）／--waza：関数を壊して狙った試験が赤になるか
 * 使い方: node tests/fix2-people.live.mjs [--with-schema] [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk } from '../lib/rules.mjs';
import { nameKey } from '../lib/name-key.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }
const WAZA = process.argv.includes('--waza');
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
const MAIL = 'mj-fix2.invalid';
const NB = 'fx' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'create:%' or kind like 'join:%';`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sql) => `res := res || jsonb_build_object('${key}', (${sql}));`;

const R4 = (() => { const x = rulesOk({ players: 4, rate: 100 }); if (!x.ok) throw new Error('ルール'); return x.rules; })();
const W = (key, room, ops) => `${RS} ${T(key, `public.mj_write(${room}, gen_random_uuid(), ${jb(ops)})`)}`;
const CR = (name) => `public.mj_room_create(gen_random_uuid(), ${lit(name)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`;
const ADD = (ms) => ms.map((name) => ({ op: 'member_add', member_id: U(), name }));
const OTSU = U();
const PPL = (key) => T(key, 'public.mj_my_people()');
/* 人1・人2。部屋（持ち主＝人2）：A 甲・乙（後で消す）・丙・ヤノ／B 甲・やの（A より新しく動いた）／C 己（人1 は入らない）／D 庚（消した部屋）／E 辛（締め出し）／F 壬（抜けた）。部屋 G（持ち主＝人1）癸（一番新しい） */
const mkSql = (prefix = '') => `${HEAD}do ${q('mm')} declare res jsonb := '{}'; r jsonb; i int; ra uuid; rb uuid; rc uuid; rd uuid; re uuid; rf uuid; rg uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..2 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 2) k;
  ${asWho(2)}
  ${RS} ${T('mk_a', CR(NB + 'a'))} ra := (r ->> 'room_id')::uuid;
  ${W('add_a', 'ra', [{ op: 'member_add', member_id: OTSU, name: '乙' }, ...ADD(['甲', '丙', 'ヤノ'])])}
  ${W('off_a', 'ra', [{ op: 'member_active', member_id: OTSU, active: false }])}
  ${RS} ${T('mk_b', CR(NB + 'b'))} rb := (r ->> 'room_id')::uuid;
  ${W('add_b', 'rb', ADD(['甲', 'やの']))}
  ${RS} ${T('mk_c', CR(NB + 'c'))} rc := (r ->> 'room_id')::uuid;
  ${W('add_c', 'rc', ADD(['己']))}
  ${RS} ${T('mk_d', CR(NB + 'd'))} rd := (r ->> 'room_id')::uuid;
  ${W('add_d', 'rd', ADD(['庚']))}
  ${RS} ${T('mk_e', CR(NB + 'e'))} re := (r ->> 'room_id')::uuid;
  ${W('add_e', 're', ADD(['辛']))}
  ${RS} ${T('mk_f', CR(NB + 'f'))} rf := (r ->> 'room_id')::uuid;
  ${W('add_f', 'rf', ADD(['壬']))}
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) select x, us[1], 'nyu', 'pass' from unnest(array[ra, rb, rd, re, rf]) x;
  update mahjong.rooms set deleted_at = now() where id = rd;
  insert into mahjong.room_bans (room_id, user_id) values (re, us[1]);
  delete from mahjong.room_accounts where room_id = rf and user_id = us[1];
  ${asWho(1)}
  ${RS} ${T('mk_g', CR(NB + 'g'))} rg := (r ->> 'room_id')::uuid;
  ${W('add_g', 'rg', ADD(['癸']))}
  update mahjong.rooms set last_write_at = now() - interval '3 hours' where id = ra;
  update mahjong.rooms set last_write_at = now() - interval '2 hours' where id = rb;
  update mahjong.rooms set last_write_at = now() - interval '1 hours' where id = rg;
  ${PPL('p1')}
  ${asWho(2)}
  ${PPL('p2')}
  /* ③ 上限 300：人1 の部屋 G に 310 人（直に入れる） */
  insert into mahjong.members (room_id, name, name_key) select rg, 'z' || k, 'z' || lpad(k::text, 4, '0') from generate_series(1, 310) k;
  ${asWho(1)}
  ${PPL('p300')}
  perform set_config('request.jwt.claims', '', true);
  ${PPL('anon')}
  ${ROW('acl', `jsonb_build_object(
    'anon', has_function_privilege('anon', 'public.mj_my_people()', 'execute'),
    'auth', has_function_privilege('authenticated', 'public.mj_my_people()', 'execute'),
    'pub', exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where p.oid = 'public.mj_my_people()'::regprocedure and x.grantee = 0),
    'definer', (select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = 'public.mj_my_people()'::regprocedure))`)}
  raise exception 'MJRESULT%', res::text;
end ${q('mm')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}
const isOk = (r) => r && r.ok === true;
const names = (r) => (isOk(r) && Array.isArray(r.people) ? r.people.map((p) => p.name) : null);

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  const setup = ['mk_a', 'add_a', 'off_a', 'mk_b', 'add_b', 'mk_c', 'add_c', 'mk_d', 'add_d', 'mk_e', 'add_e', 'mk_f', 'add_f', 'mk_g', 'add_g'];
  ok('台：部屋7つと名前が倉庫に当たった', setup.every((k) => isOk(o[k])), J(setup.filter((k) => !isOk(o[k])).map((k) => k + '=' + J(o[k]))).slice(0, 400));
  const tie = [nameKey('甲'), nameKey('やの')].sort();
  const byKey = { [nameKey('甲')]: '甲', [nameKey('やの')]: 'やの' };
  const want = ['癸', ...tie.map((k) => byKey[k]), '丙'];
  ok('① 出るのは開ける部屋の active な人だけ（己・庚・辛・壬・乙は出ない）', isOk(o.p1) && ['己', '庚', '辛', '壬', '乙'].every((n) => !names(o.p1).includes(n)), J(o.p1));
  ok('② 同じ name_key は1つ・新しく動いた部屋の字（ヤノでなくやの）・並びは部屋の新しい順・同じ時は key の順', J(names(o.p1)) === J(want), J([names(o.p1), want]));
  ok('② name_key も返す', isOk(o.p1) && o.p1.people.every((p) => typeof p.name_key === 'string' && p.name_key), J(o.p1));
  ok('① 人2 には人1 の部屋 G（入っていない）の癸が出ない・自分の部屋の人は出る', isOk(o.p2) && !names(o.p2).includes('癸') && names(o.p2).includes('己') && !names(o.p2).includes('乙'), J(names(o.p2)));
  ok('③ 上限 300', isOk(o.p300) && o.p300.people.length === 300, J(o.p300 && o.p300.people && o.p300.people.length));
  ok('③ session 無しは mj_session', o.anon && o.anon.ok === false && o.anon.err === 'mj_session', J(o.anon));
  const a = o.acl || {};
  ok('④ 権限：anon・PUBLIC に無し・authenticated だけ・definer・search_path 空', a.anon === false && a.pub === false && a.auth === true && a.definer === true, J(a));
  return L;
}
const brk = (fn, from, to) => `fd := pg_get_functiondef('${fn}'::regprocedure); fd2 := replace(fd, ${q('a')}${from}${q('a')}, ${q('b')}${to}${q('b')});
  if fd2 = fd then raise exception 'waza の字が見つからない'; end if; execute fd2;`;
const FP = 'public.mj_my_people()';
const WZ = [
  ['Z1 部屋の門を外す', brk(FP, "and (x.owner_user_id = v_me or exists (select 1 from mahjong.room_accounts a where a.room_id = x.id and a.user_id = v_me))", ''), ['① 出るのは開ける部屋']],
  ['Z2 消した部屋も出す', brk(FP, 'and x.deleted_at is null', ''), ['① 出るのは開ける部屋']],
  ['Z3 締め出しを見ない', brk(FP, "and not exists (select 1 from mahjong.room_bans b where b.room_id = x.id and b.user_id = v_me)", ''), ['① 出るのは開ける部屋']],
  ['Z4 消した人も出す', brk(FP, 'where m.active and', 'where'), ['① 出るのは開ける部屋']],
  ['Z5 上限を外す', brk(FP, 'limit 300', ''), ['③ 上限 300']],
];
let pass = 0, fail = 0, exit = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 600) : '')); } };
const leftCheck = async () => {
  const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`))[0];
  say('倉庫に試しの人・部屋が残っていない', lf.u === 0 && lf.r === 0, J(lf));
};
const withFd = (body) => body.replace('declare res jsonb', 'declare fd text; fd2 text; res jsonb');
if (HEAD) console.log('  （--with-schema：作業木の schema.sql を同じ取引の頭で当てて回す＝塊ごと戻る）');
if (!WAZA) {
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nfix2-people: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  let red = 0;
  const base = await runA('');
  const b0 = base.err ? null : check(base.out);
  if (!b0 || b0.some(([, c]) => !c)) { console.log('★中止★ 壊す前の素の回りが緑でない: ' + (base.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ '))); exit = 1; }
  else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    for (const [name, pre, wants] of WZ) {
      const { text } = await mq(withFd(mkSql(pre)));
      let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
      const at = msg.indexOf('MJRESULT');
      if (at < 0) { console.log(`  ✗ ${name}：塊が回らなかった ${msg.slice(0, 300)}`); exit = 1; continue; }
      const L = check(JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]));
      const hit = wants.map((w) => L.find(([n, c]) => n.startsWith(w) && !c));
      if (hit.every(Boolean)) { red++; console.log(`  ✓ ${name} → 狙いが赤`); } else { console.log(`  ✗ ${name} → 狙いが緑のまま`); exit = 1; }
    }
  }
  await leftCheck();
  console.log(`\nfix2-people waza: ${red}/${WZ.length} red`);
  process.exitCode = exit || (fail ? 1 : 0);
}
