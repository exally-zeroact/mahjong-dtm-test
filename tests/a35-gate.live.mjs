/* a35-gate.live.mjs — ★A35 門 d'（a35_sadame 6-12 d'・6-15）：league_save の区切りの時間を本物のテスト倉庫で測る★（手元・鍵が要る＝tests-no-ci.json）
 *   台（部屋・人・リーグ・開催日・1000卓・枚の行）は自分の問い合わせで書いて残す（commit）＝本当の倉庫の形で測る
 *   測る league_save（主のウマだけ＝全部の卓を区切って枚を続きの卓へ移す）は別の問い合わせ・statement_timeout 8s・最後に例外で戻す
 *   1000卓×36行（4人×9種）×4回・1000卓×54行（6人×9種）×2回＝毎回 3 秒未満・57014 なし・枚は全部移った
 *   片付けは finally＋始めに前の残り（MAIL の人の部屋・limits）を掃く・最後に残りを数える
 * 使い方: node tests/a35-gate.live.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }

async function mq(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  return { status: r.status, text: await r.text() };
}
const D = '$';
const q = (t) => D + t + D;
const lit = (s) => q('v') + s + q('v');
const J = (x) => String(JSON.stringify(x));
const U = () => crypto.randomUUID();
const jb = (x) => `${lit(J(x))}::jsonb`;
const MAIL = 'mj-a35g.invalid';
const NB = 'a35g' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const GATE_MS = 3000;
const full = (o) => { const x = rulesOk(o); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; };
const R4 = full({ ...defaultRules(4), rate: 100 });
const R4b = full({ ...R4, uma: [50, 10, -10, -50] });
const KINDS = ['chip', 'shugi', 'yaki', 'tobi', 'c:k1', 'c:k2', 'c:k3', 'c:k4', 'c:k5'];   // lib/rules.mjs の上限＝9種

let pass = 0, fail = 0;
const say = (n, c, info) => { if (c) pass++; else fail++; console.log(`  ${c ? '✓' : '✗'} ${n}${c ? '' : ' — ' + String(info).slice(0, 600)}`); };
const msgOf = (text) => { try { return JSON.parse(text).message || text; } catch (_) { return text; } };

const USERS = `select u.id from auth.users u where u.email like '%@${MAIL}'`;
// 12-05：部屋を直に消すだけだと開いた shared の数 totals.rooms_all が +1 ずつずれた（khaw 184→186＝(4)）＝heya と同じく消した数を引く
const SWEEP = `with d as (delete from mahjong.rooms r where r.owner_user_id in (${USERS}) returning kind, closed_at)
    update mahjong.totals set rooms_all = greatest(rooms_all - (select count(*) from d where kind = 'shared' and closed_at is null), 0) where id = 1;
  delete from mahjong.limits l where exists (select 1 from (${USERS}) x where l.key like '%' || x.id::text || '%');
  delete from auth.users u where u.email like '%@${MAIL}';`;
const claims = `perform set_config('request.jwt.claims', jsonb_build_object('sub', v_u, 'session_id', v_s, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - 5)))::text, true);`;

// 台（commit）：n 卓 × people 人 × 9種
async function setup(tag, n, people) {
  const L = U(), S = U(), M = Array.from({ length: people }, U);
  const ops1 = [...M.map((id, i) => ({ op: 'member_add', member_id: id, name: '門' + (i + 1) })),
    { op: 'league_create', league_id: L, name: 'L 門', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R4 },
    { op: 'session_add', session_id: S, date: '2026-11-20', rate: null, league_id: L }];
  const sql = `do ${q('g')} declare v_u uuid := gen_random_uuid(); v_s uuid := gen_random_uuid(); r jsonb; ra uuid;
begin
  insert into auth.users (id, email, aud, role, is_anonymous) values (v_u, v_u::text || '@${MAIL}', 'authenticated', 'authenticated', false);
  insert into mahjong.accounts (user_id) values (v_u) on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) values (v_s, v_u);
  delete from mahjong.limits where kind like 'create:%' or kind like 'join:%' or kind like 'write:%';
  ${claims}
  r := public.mj_room_create(gen_random_uuid(), ${lit(NB + tag)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)));
  ra := (r ->> 'room_id')::uuid;
  if ra is null then raise exception 'room %', r; end if;
  r := public.mj_write(ra, gen_random_uuid(), ${jb(ops1)});
  if (r ->> 'ok')::boolean is not true then raise exception 'ops %', r; end if;
  insert into mahjong.tables (room_id, session_id, label, players, rule_set_id, rule_version)
    select ra, '${S}', 'x' || k, 4, s.rule_set_id, s.rule_version from mahjong.sessions s, generate_series(1, ${n}) k where s.id = '${S}';
  insert into mahjong.extras (table_id, member_id, kind, value)
    select t.id, m.id, q.kind, case when m.o % 2 = 1 then 1 else -1 end from mahjong.tables t
      cross join unnest(array[${M.map((m) => `'${m}'::uuid`).join(', ')}]) with ordinality m(id, o)
      cross join unnest(array[${KINDS.map((k) => `'${k}'`).join(', ')}]) q(kind) where t.session_id = '${S}';
end ${q('g')};
select r.id from mahjong.rooms r where r.name = ${lit(NB + tag)};`;
  const a = await mq(sql);
  let room = null; try { room = JSON.parse(a.text)[0]?.id; } catch (_) { /* 字 */ }
  if (!room) throw new Error('台が作れない ' + msgOf(a.text).slice(0, 400));
  await mq('analyze mahjong.tables; analyze mahjong.extras; analyze mahjong.history;');
  return { room, L, S };
}

// 測る（戻す）：league_save 1回・8s で切る
async function timed({ room, L, S }) {
  const sql = `set statement_timeout = '8s';
do ${q('t')} declare v_u uuid; v_s uuid; r jsonb; t0 timestamptz; ms int; mv int; left0 int;
begin
  select x.owner_user_id into v_u from mahjong.rooms x where x.id = '${room}';
  select s.id into v_s from auth.sessions s where s.user_id = v_u limit 1;
  ${claims}
  delete from mahjong.limits where kind like 'write:%';
  t0 := clock_timestamp();
  r := public.mj_write('${room}', gen_random_uuid(), ${jb([{ op: 'league_save', league_id: L, base_version: 1, rules: R4b }])});
  ms := (extract(epoch from clock_timestamp() - t0) * 1000)::int;
  select count(*)::int into mv from mahjong.extras e join mahjong.tables t on t.id = e.table_id where t.session_id = '${S}' and t.chain_no = 1;
  select count(*)::int into left0 from mahjong.extras e join mahjong.tables t on t.id = e.table_id where t.session_id = '${S}' and t.chain_no = 0;
  raise exception 'MJRESULT%', jsonb_build_object('ms', ms, 'r', r, 'mv', mv, 'left', left0)::text;
end ${q('t')};`;
  const w0 = Date.now();
  const a = await mq(sql);
  const wall = Date.now() - w0;
  const m = msgOf(a.text);
  const at = m.indexOf('MJRESULT');
  if (at < 0) return { err: m.slice(0, 400), wall, timeout: /57014|statement timeout/.test(m) };
  try { return { ...JSON.parse(m.slice(at + 8).split(String.fromCharCode(10))[0]), wall }; } catch (e) { return { err: '読めない ' + e.message, wall }; }
}

async function cleanup() { await mq(SWEEP); }

const CASES = [{ tag: 'a', n: 1000, people: 4, runs: 4 }, { tag: 'b', n: 1000, people: 6, runs: 2 }];
await cleanup();
try {
  for (const c of CASES) {
    const rows = c.people * KINDS.length;
    const st = await setup(c.tag, c.n, c.people);
    for (let k = 1; k <= c.runs; k++) {
      const o = await timed(st);
      say(`門 d' ${c.n}卓×${rows}行 ${k}回目：league_save ok・${GATE_MS}ms 未満・57014 なし・枚 ${c.n * rows} 行が続きの卓へ（ms ${o.ms}・wall ${o.wall}）`,
        !o.err && o.r?.ok === true && o.ms < GATE_MS && o.mv === c.n * rows && o.left === 0, J(o));
    }
    await cleanup();
  }
} finally {
  await cleanup();
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない', j && j.u === 0 && j.r === 0, text.slice(0, 200));
}
console.log(`
a35-gate: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
