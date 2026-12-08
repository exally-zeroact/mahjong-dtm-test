/* lgend.live.mjs — ★LEAGUE-SHUURYOU §4（定め v11.1）の倉庫：league_end と終えたリーグの門★を本物のテスト倉庫で叩く（手元・鍵が要る＝tests-no-ci.json）
 * 台：人1＝部屋の持ち主で L（リーグ LA・LB）・人2＝入・人3＝管（L でない）。LA の日 SA（TA・HA）・LB の日 SB（TB・HB）。
 * 叩く：入と管の league_end＝mj_role need L・L＝ok（ended_at・版+1・履歴1）・2度目＝ok 版そのまま・履歴なし・知らない id＝bad at league・
 *   終えた LA へ session_add・session_edit・table_add・hanchan_start・cell_set・settle_snap・league_save＝bad at league（LB への同じ書きは ok）・
 *   league_owner_set は通る・mj_read の room と league で LA に ended_at（LB には無い）・戦績（my_stats）は終えたリーグの半荘も数える・
 *   終えた LA の league_delete＝ok・部屋を終えた後の league_end＝bad closed。
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか
 * 使い方: node tests/lgend.live.mjs [--waza]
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
const WAZA = process.argv.includes('--waza');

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
const MAIL = 'mj-lgend.invalid';
const NB = 'le' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'read:%';`;
const jb = (x) => `${lit(J(x))}::jsonb`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sel) => `res := res || jsonb_build_object('${key}', (${sel}));`;
const undo = (key, body) => `
  begin
    ${body}
    raise exception 'MJUNDO';
  exception when others then
    if sqlerrm <> 'MJUNDO' then res := res || jsonb_build_object('${key}_err', sqlerrm); end if;
  end;`;
const W = (key, ops) => `${RS} ${T(key, `public.mj_write(ra, gen_random_uuid(), ${jb(ops)})`)}`;
const RD = (key, what, args) => `${RS} ${T(key, `public.mj_read(ra, '${what}', ${args})`)}`;
const ACC = (key) => `${RS} ${T(key, `public.mj_account('my_stats', jsonb_build_object('v', 1))`)}`;

const R4 = (() => { const x = rulesOk({ ...defaultRules(4), rate: 100 }); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = [U(), U(), U(), U()];
const [LA, LB] = [U(), U()];
const [SA, SB] = [U(), U()];
const [TA, TB] = [U(), U()];
const [HA, HB] = [U(), U()];
const C4 = [40000, 30000, 20000, 10000];
const lc = (id, name) => ({ op: 'league_create', league_id: id, name, date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: 4, rules: R4, rules_alt: null });
const day = (sid, tid, hid, lid) => [
  { op: 'session_add', session_id: sid, date: '2026-12-05', rate: null, league_id: lid },
  { op: 'table_add', table_id: tid, session_id: sid, label: '卓1' },
  { op: 'table_seats', table_id: tid, seats: M },
  { op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: M, cells: C4 },
];
const le = (id) => ({ op: 'league_end', league_id: id });
/* 終えたリーグへの書き（日・卓・半荘・点・精算・リーグの直し）＝LA は全部 bad at league・LB は全部 ok */
const AFTER = (lid, sid, tid, hid) => [
  ['sa', [{ op: 'session_add', session_id: U(), date: '2026-12-06', rate: null, league_id: lid }]],
  ['se', [{ op: 'session_edit', session_id: sid, place: '雀荘' }]],
  ['ta', [{ op: 'table_add', table_id: U(), session_id: sid, label: '卓2' }]],
  ['hs', [{ op: 'hanchan_start', hanchan_id: U(), table_id: tid, seats: M, cells: C4 }]],
  ['cs', [{ op: 'cell_set', hanchan_id: hid, seat: 0, value: 41000, base_version: 1 }]],
  ['sn', [{ op: 'settle_snap', session_id: sid, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }]],
  ['ls', [{ op: 'league_save', league_id: lid, base_version: 1, name: '改名' }]],
];
const AF_A = AFTER(LA, SA, TA, HA), AF_B = AFTER(LB, SB, TB, HB);
const LGA = `jsonb_build_object('league_id', '${LA}')`;

const mkSql = (prefix = '') => `do ${q('le')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..3 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 3) k;
  ${undo('s', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (ra, us[2], 'nyu', 'name'), (ra, us[3], 'kan', 'name');
    ${W('bm', M.map((id, k) => ({ op: 'member_add', member_id: id, name: NAMES[k] })))}
    ${W('lk', [{ op: 'member_link', member_id: M[0] }])}
    ${W('ca', [lc(LA, 'リA')])} ${W('cb', [lc(LB, 'リB')])}
    ${W('da', day(SA, TA, HA, LA))} ${W('db', day(SB, TB, HB, LB))}
    update mahjong.sessions x set created_at = x.created_at - interval '1 hour' where x.room_id = ra;
    ${asWho(2)} ${W('e_nyu', [le(LA)])}
    ${asWho(3)} ${W('e_kan', [le(LA)])}
    ${ROW('v_mid', `select jsonb_build_object('ended', ended_at is not null, 'v', version) from mahjong.leagues where id = '${LA}'`)}
    ${asWho(1)} ${W('e_ok', [le(LA)])}
    ${ROW('v_ok', `select jsonb_build_object('ended', ended_at is not null, 'v', version, 'voided', voided) from mahjong.leagues where id = '${LA}'`)}
    ${ROW('h_ok', `select jsonb_agg(jsonb_build_object('tbl', h.tbl, 'col', h.col, 'b', h.before_value, 'a', h.after_value)) from mahjong.history h where h.room_id = ra and h.op = 'league_end'`)}
    ${W('e_again', [le(LA)])}
    ${ROW('v_again', `select jsonb_build_object('v', version, 'h', (select count(*) from mahjong.history h where h.room_id = ra and h.op = 'league_end')) from mahjong.leagues where id = '${LA}'`)}
    ${W('e_none', [le(U())])}
    ${AF_A.map(([k, ops]) => W('a_' + k, ops)).join('\n    ')}
    ${undo('bside', AF_B.map(([k, ops]) => W('b_' + k, ops)).join('\n    '))}
    ${W('own', [{ op: 'league_owner_set', league_id: LA }])}
    ${RD('rd_room', 'room', 'null::jsonb')}
    ${RD('rd_lg', 'league', LGA)}
    ${ACC('st')}
    ${undo('del', `${W('e_del', [{ op: 'league_delete', league_id: LA }])} ${ROW('v_del', `select voided from mahjong.leagues where id = '${LA}'`)}`)}
    ${W('cl', [{ op: 'room_close' }])}
    ${W('e_closed', [le(LB)])}
    ${ROW('v_closed', `select ended_at is null from mahjong.leagues where id = '${LB}'`)}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('le')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const sortJ = (a) => J([...(a || [])].sort());
const hOf = (x, ra) => ((x?.rows || []).find((w) => w.room_id === ra)?.st?.hanchans || []).map((h) => h.hanchan_id);
const atOf = (x) => x?.at || x?.what;
const isBad = (x, at) => x?.ok === false && x?.err === 'bad' && atOf(x) === at;
const lgOf = (x, id) => (Array.isArray(x?.leagues) ? x.leagues : x?.league ? [x.league] : []).find((l) => l?.league_id === id);
const ZT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  const ra = o.made?.room_id;
  ok('台：部屋・名簿・つなぎ・リーグ2つ・日2つ', ra && ['bm', 'lk', 'ca', 'cb', 'da', 'db'].every((k) => o[k]?.ok === true), J(['bm', 'lk', 'ca', 'cb', 'da', 'db'].map((k) => o[k])).slice(0, 600));
  ok('E1 入の league_end → mj_role need L', o.e_nyu?.ok === false && o.e_nyu.err === 'mj_role' && o.e_nyu.need === 'L', J(o.e_nyu));
  ok('E1 管（L でない）の league_end → mj_role need L', o.e_kan?.ok === false && o.e_kan.err === 'mj_role' && o.e_kan.need === 'L', J(o.e_kan));
  ok('E1 断られた後は ended_at null・版1 のまま', o.v_mid?.ended === false && o.v_mid?.v === 1, J(o.v_mid));
  ok('E2 L の league_end → ok・版2', o.e_ok?.ok === true && o.e_ok?.results?.[0]?.v === 2, J(o.e_ok));
  ok('E2 倉庫：ended_at が立つ・version 2・voided false（精算も消すもしない）', o.v_ok?.ended === true && o.v_ok?.v === 2 && o.v_ok?.voided === false, J(o.v_ok));
  ok('E2 履歴1行：leagues・ended_at・null→時刻（Z）', Array.isArray(o.h_ok) && o.h_ok.length === 1 && o.h_ok[0].tbl === 'leagues' && o.h_ok[0].col === 'ended_at' && o.h_ok[0].b === null && ZT.test(String(o.h_ok[0].a)), J(o.h_ok));
  ok('E3 もう終えたリーグの league_end → ok・版2 のまま・履歴は1行のまま', o.e_again?.ok === true && o.e_again?.results?.[0]?.v === 2 && o.v_again?.v === 2 && o.v_again?.h === 1, J([o.e_again, o.v_again]));
  ok('E4 部屋に無いリーグの league_end → bad at league', isBad(o.e_none, 'league'), J(o.e_none));
  for (const [k] of AF_A) ok(`G1 終えた LA への ${k} → bad at league`, isBad(o['a_' + k], 'league'), J(o['a_' + k]));
  for (const [k] of AF_B) ok(`G2 続いている LB への ${k} → ${k === 'sa' ? 'bad at league でない（開いた日が在る＝dup）' : 'ok'}（門は終えたリーグだけ）`, k === 'sa' ? (o['b_' + k]?.ok === false && o['b_' + k]?.err === 'dup') : o['b_' + k]?.ok === true, J(o['b_' + k]));
  ok('G3 終えた LA の league_owner_set → ok（門を通す）', o.own?.ok === true, J(o.own));
  const ra1 = lgOf(o.rd_room, LA), rb1 = lgOf(o.rd_room, LB);
  ok('R1 mj_read room：LA に ended_at（Z・小数なし）・LB には ended_at の鍵が無い', o.rd_room?.ok === true && ZT.test(String(ra1?.ended_at)) && rb1 && !('ended_at' in rb1), J([ra1, rb1]).slice(0, 600));
  const rl = lgOf(o.rd_lg, LA);
  ok('R2 mj_read league：LA に ended_at（room と同じ字）', o.rd_lg?.ok === true && ZT.test(String(rl?.ended_at)) && rl?.ended_at === ra1?.ended_at, J([rl, o.rd_lg?.ok, o.rd_lg?.err]).slice(0, 600));
  ok('S1 戦績（my_stats）は終えたリーグの半荘も数える：HA HB', o.st?.ok === true && sortJ(hOf(o.st, ra)) === sortJ([HA, HB]), J(hOf(o.st, ra)));
  ok('D1 終えた LA の league_delete → ok・voided', o.e_del?.ok === true && o.v_del === true, J([o.e_del, o.v_del]));
  ok('C1 部屋を終えた後の league_end → bad closed（LB は終わらない）', o.cl?.ok === true && isBad(o.e_closed, 'closed') && o.v_closed === true, J([o.cl, o.e_closed, o.v_closed]));
  return L;
}

/* ── --waza ── */
const SCHEMA = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const fnText = (name) => {
  const a = SCHEMA.indexOf(`create or replace function ${name}(`);
  const b = SCHEMA.indexOf('$fn$;', SCHEMA.indexOf('$fn$', a) + 4);
  if (a < 0 || b < 0) throw new Error('関数が見つからない: ' + name);
  return SCHEMA.slice(a, b + '$fn$;'.length);
};
const brk = (fn, pairs) => {
  let t = fnText(fn);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error(`壊す字が無い（${fn}）: ${from.slice(0, 80)}`); t = t.split(from).join(to); }
  return t;
};
const OP = 'mahjong_private.mj_w_op', ROLE = 'mahjong_private.mj_w_role', RDF = 'public.mj_read';
const GATE = "    if g.ended_at is not null and p_op not in ('league_end', 'league_delete', 'league_owner_set') then perform mahjong_private.mj_w_bad(p_i, 'league'); end if;\n";
const ENDROLE = "    perform mahjong_private.mj_w_role(p_room, v_op, v_id, null, p_me, p_role, p_i);\n    if g.ended_at is not null then\n";
const WZ = [
  ['Z1 終えたリーグの門を外す', () => brk(ROLE, [[GATE, '']]), ['G1']],
  ['Z2 門で league_delete を通さない', () => brk(ROLE, [["p_op not in ('league_end', 'league_delete', 'league_owner_set')", "p_op not in ('league_end', 'league_owner_set')"]]), ['D1']],
  // Z3 は置かない：league_owner_set は mj_w_role を通らない（schema の league_owner_set の枝）＝門の例外から外しても変わらない。G3 は終えたリーグでも通る事だけを見る
  ['Z4 league_end の役の門を外す', () => brk(OP, [[ENDROLE, "    if g.ended_at is not null then\n"]]), ['E1 入', 'E1 管', 'E1 断られた']],
  ['Z5 2度目も書く（早い戻りを外す）', () => brk(OP, [["    if g.ended_at is not null then\n      return pg_catalog.jsonb_build_object('r', pg_catalog.jsonb_build_object('i', p_i, 'v', g.version), 'made', 0, 'hist', 0);\n    end if;\n    update mahjong.leagues x set ended_at", "    update mahjong.leagues x set ended_at"]]), ['E3']],
  ['Z6 mj_read で ended_at を返さない', () => brk(RDF, [["             || case when l.ended_at is not null then pg_catalog.jsonb_build_object('ended_at', pg_catalog.to_char(l.ended_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')) else '{}'::jsonb end", '']]), ['R1', 'R2']],
  ['Z7 終える時に voided も立てる', () => brk(OP, [['update mahjong.leagues x set ended_at = pg_catalog.now(), version', 'update mahjong.leagues x set voided = true, ended_at = pg_catalog.now(), version']]), ['E2 倉庫']],
];

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 900) : '')); } };
const leftCheck = async () => {
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない', j && j.u === 0 && j.r === 0, text.slice(0, 200));
};

const only = process.env.MJ_WAZA_ONLY;
if (!WAZA) {
  const r = await runA('');
  if (r.err) say('塊が回った', false, r.err);
  else for (const [n, c, info] of check(r.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nlgend: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  const r0 = await runA('');
  const L0 = r0.err ? null : check(r0.out);
  if (!L0 || L0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + (r0.err || L0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    process.exitCode = 1;
  } else {
    console.log(`  素の回り：${L0.length} passed, 0 failed（緑）`);
    let red = 0, n = 0;
    for (const [name, mk, wants] of WZ) {
      if (only && !name.includes(only)) continue;
      n++;
      const rr = await runA(mk());
      const L = rr.err ? null : check(rr.out);
      const hit = L && L.filter(([nm, c]) => !c && wants.some((w) => nm.startsWith(w)));
      const good = !!hit && hit.length > 0;
      if (good) red++;
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${rr.err ? '塊が落ちた ' + rr.err.slice(0, 200) : hit.length ? '赤：' + hit.map(([nm]) => nm).join(' ／ ') : '狙いが赤にならない（他の赤：' + L.filter(([, c]) => !c).map(([nm, , i]) => nm + ' ' + String(i).slice(0, 200)).join(' ／ ') + '）'}`);
    }
    await leftCheck();
    console.log(`\nlgend --waza: ${red}/${n} 狙いが赤になった`);
    process.exitCode = red === n && fail === 0 ? 0 : 1;
  }
}
