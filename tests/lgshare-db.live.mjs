/* lgshare-db.live.mjs — ★LGSHARE-DB：public.mj_my_rooms の lg_name（隠れたリーグの部屋のリーグ名）を本物のテスト倉庫で叩く★
 * =============================================================================
 * 定め＝memory/mahjong_tataki_2026-11-20/lgshare_db_sadame_v1.md v1.1 §2・§4。手元・鍵が要る（tests-no-ci.json）。倉庫は khaw だけ（ref の指紋で照らす）。
 * 1つの取引の塊（最後にわざと例外を投げて全部戻す＝倉庫に何も残さない）：
 *  h1 隠れた部屋（token の頭5字＝名の末尾）・リーグ3つ（古い・新しい＝終えた・一番新しいのは voided）→ 新しい（終えた）リーグ名
 *  h2 隠れた部屋・url_token null（room_secret の後）→ リーグ名
 *  n1・n2 普通の部屋（近藤・token 在り／null）にリーグ → null／v1 voided のリーグだけ → null／t1 token の頭5字が名の末尾と違う → null／s1 solo → null／e1 リーグ無し → null
 *  o1 他人の部屋（入っていない）は出ない／d1 消した部屋（p_deleted=true）でも lg_name／全部の行に lg_name の鍵
 * --waza：判じを外す・voided を見ない・token を見ない・古い順 の4つで狙いが赤になるか。
 * 使い方: node tests/lgshare-db.live.mjs [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }
const WAZA = process.argv.includes('--waza');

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
const MAIL = 'mj-lgsharedb.invalid';
const NB = 'lgdb' + crypto.randomBytes(3).toString('hex');
const EP = `floor(extract(epoch from now()))`;
const AMRF = `jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', ${AMRF})::text, true);`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const L = (x) => (x === null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'");
const H5 = 'abcde';
const TOK = (h) => h + '0'.repeat(27);

/* 部屋 k：名（NB の後に付く）・url_token・持ち主 o・kind・消した印・リーグ [名, 何分前, voided, ended] の列 */
const ROOMS = {
  h1: { nm: ' ' + H5, tok: TOK(H5), o: 1, lg: [['L古い', 300, false, false], ['L新しい', 200, false, true], ['L取消', 100, true, false]] },
  h2: { nm: ' ' + H5, tok: null, o: 1, lg: [['Lひみつ後', 100, false, false]] },
  n1: { nm: ' 近藤', tok: TOK('12345'), o: 1, lg: [['L普通', 100, false, false]] },
  n2: { nm: ' 近藤', tok: null, o: 1, lg: [['L普通ひみつ後', 100, false, false]] },
  v1: { nm: ' ' + H5, tok: TOK(H5), o: 1, lg: [['L取消だけ', 100, true, false]] },
  t1: { nm: ' ' + H5, tok: TOK('fffff'), o: 1, lg: [['Lトークン違い', 100, false, false]] },
  s1: { nm: ' ' + H5, tok: TOK(H5), o: 1, kind: 'solo', lg: [['Lソロ', 100, false, false]] },
  e1: { nm: ' ' + H5, tok: TOK(H5), o: 1, lg: [] },
  o1: { nm: ' ' + H5, tok: TOK(H5), o: 2, lg: [['L他人', 100, false, false]] },
  d1: { nm: ' ' + H5, tok: TOK(H5), o: 1, del: true, lg: [['L消した部屋', 100, false, false]] },
};
const mkRoom = (k, r, i) => {
  const v = crypto.randomUUID(), g = crypto.randomUUID();
  const out = [`insert into mahjong.rooms (id, name, kind, room_no, pass_hash, url_token_hash, url_token, owner_user_id, channel_key, created_at, last_write_at, deleted_at)
    values ('${v}', ${L(NB + k + r.nm)}, '${r.kind || 'shared'}', lpad((floor(random() * 100000000))::bigint::text, 8, '0'), 'x', md5(random()::text) || md5(random()::text), ${L(r.tok)},
            us[${r.o}], md5(random()::text), now() - interval '1 day', now() - make_interval(mins => ${i + 1}), ${r.del ? "now() - interval '1 hour'" : 'null'});
  insert into mahjong.rule_sets (id, version, room_id, rules) values ('${g}', 1, '${v}', mahjong_private.mj_rules_ok('{"players":4}'));
  update mahjong.rooms set rule_set_id = '${g}', rule_version = 1 where id = '${v}';
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values ('${v}', us[${r.o}], 'kan', 'create');`];
  for (const [n, m, vd, en] of r.lg) out.push(`insert into mahjong.leagues (room_id, name, rule_set_id, rule_version, owner_user_id, voided, ended_at, created_at)
    values ('${v}', ${L(n)}, '${g}', 1, us[${r.o}], ${vd}, ${en ? 'now()' : 'null'}, now() - make_interval(mins => ${m}));`);
  return { v, sql: out.join('\n  ') };
};
const BUILT = Object.fromEntries(Object.entries(ROOMS).map(([k, r], i) => [k, mkRoom(k, r, i)]));

const mkSql = (prefix = '') => `do ${q('lg')} declare res jsonb := '{}'; r jsonb; us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..2 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 2) k;
  ${Object.values(BUILT).map((x) => x.sql).join('\n  ')}
  ${asWho(1)}
  ${T('all', `public.mj_my_rooms(null, null, 50, false)`)}
  ${T('del', `public.mj_my_rooms(null, null, 50, false, true)`)}
  ${asWho(2)}
  ${T('u2', `public.mj_my_rooms(null, null, 50, false)`)}
  raise exception 'MJRESULT%', res::text;
end ${q('lg')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}
const J = (x) => JSON.stringify(x);

function check(o) {
  const out = [];
  const ok = (n, c, info) => out.push([n, !!c, info]);
  const all = (o.all && o.all.rooms) || [], del = (o.del && o.del.rooms) || [], u2 = (o.u2 && o.u2.rooms) || [];
  const row = (list, k) => list.find((x) => x.room_id === BUILT[k].v);
  const lg = (list, k) => { const x = row(list, k); return x ? (Object.prototype.hasOwnProperty.call(x, 'lg_name') ? x.lg_name : 'NOKEY') : 'NOROW'; };
  ok('呼びが例外を投げていない', o.all && o.all.ok === true && o.del && o.del.ok === true && o.u2 && o.u2.ok === true, J({ a: o.all, d: o.del && o.del.raised }));
  ok('h1 隠れた部屋は voided でない一番新しい（終えた）リーグ名', lg(all, 'h1') === 'L新しい', lg(all, 'h1'));
  ok('h2 url_token null（room_secret の後）でもリーグ名', lg(all, 'h2') === 'Lひみつ後', lg(all, 'h2'));
  ok('n1 普通の部屋にリーグが在っても null', lg(all, 'n1') === null, lg(all, 'n1'));
  ok('n2 普通の部屋（url_token null）にリーグが在っても null', lg(all, 'n2') === null, lg(all, 'n2'));
  ok('v1 voided のリーグだけの部屋は null', lg(all, 'v1') === null, lg(all, 'v1'));
  ok('t1 token の頭5字が名の末尾と違えば null', lg(all, 't1') === null, lg(all, 't1'));
  ok('s1 solo の部屋は null', lg(all, 's1') === null, lg(all, 's1'));
  ok('e1 リーグの無い隠れた名の部屋は null', lg(all, 'e1') === null, lg(all, 'e1'));
  ok('o1 他人の部屋は出ない（人1）・人2 には出てリーグ名', !row(all, 'o1') && lg(u2, 'o1') === 'L他人', J({ a: lg(all, 'o1'), u2: lg(u2, 'o1') }));
  ok('d1 消した一覧（p_deleted=true）でも lg_name', lg(del, 'd1') === 'L消した部屋' && !row(all, 'd1'), lg(del, 'd1'));
  ok('全部の行に lg_name の鍵', all.length >= 7 && [...all, ...del, ...u2].every((x) => Object.prototype.hasOwnProperty.call(x, 'lg_name')), all.length);
  return out;
}

const FN = 'public.mj_my_rooms(timestamptz, uuid, int, boolean, boolean)';
const brk = (from, to) => `fd := pg_get_functiondef('${FN}'::regprocedure); fd2 := replace(fd, ${q('a')}${from}${q('a')}, ${q('b')}${to}${q('b')});
  if fd2 = fd then raise exception 'waza の字が見つからない'; end if; execute fd2;`;
const WZ = [
  ['WL1 隠れた名の判じを外す', brk("and q.name ~ '^.+ [0-9a-f]{5}$'", ''), ['n2']],
  ['WL2 voided を見ない', brk('and not l.voided', ''), ['v1', 'h1']],
  ['WL3 url_token を見ない', brk('(q.url_token is null or pg_catalog.right(q.name, 5) = pg_catalog.left(q.url_token, 5))', 'true'), ['t1']],
  ['WL4 古い順で選ぶ', brk('order by l.created_at desc, l.id desc limit 1) lg', 'order by l.created_at, l.id limit 1) lg'), ['h1']],
  ['WL5 solo を見ない', brk("where q.kind = 'shared' and", 'where'), ['s1']],
];

let pass = 0, fail = 0, exit = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? ' — ' + String(info).slice(0, 600) : '')); } };
const leftCheck = async () => {
  const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
    (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`))[0];
  say('倉庫に試しの人・部屋が残っていない', lf.u === 0 && lf.r === 0, J(lf));
};
const withFd = (body) => body.replace("declare res jsonb", 'declare fd text; fd2 text; res jsonb');

if (!WAZA) {
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nlgshare-db: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  let red = 0;
  const base = await runA('');
  const b0 = base.err ? null : check(base.out);
  if (!b0 || b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない: ' + (base.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    exit = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    for (const [name, pre, wants] of WZ) {
      const { text } = await mq(withFd(mkSql(pre)));
      let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
      const at = msg.indexOf('MJRESULT');
      if (at < 0) { console.log(`  ✗ ${name}：塊が回らなかった ${msg.slice(0, 300)}`); exit = 1; continue; }
      const Lr = check(JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]));
      const hit = wants.map((w) => Lr.find(([n, c]) => n.startsWith(w) && !c));
      if (hit.every(Boolean)) { red++; console.log(`  ✓ ${name} → 狙いが赤・赤は全部で ${Lr.filter(([, c]) => !c).length}`); }
      else { console.log(`  ✗ ${name} → 狙いが赤にならない`); exit = 1; }
    }
  }
  await leftCheck();
  console.log(`\nlgshare-db --waza: ${red}/${WZ.length} 狙いが赤になった`);
  process.exitCode = red === WZ.length && !exit ? 0 : 1;
}
