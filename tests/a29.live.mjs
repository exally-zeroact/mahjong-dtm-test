/* a29.live.mjs — ★A29 §3 の倉庫：やきとりの印 yaki_r を付けた半荘が、3つの読み口（mj_read の room・league／mj_r_league3 の league v3／mj_account my_stats）で同じ鍵と同じ値になるか★（手元・鍵が要る＝tests-no-ci.json）
 * 定め memory/mahjong_tataki_2026-11-20/a29_yaki_sadame.md v1.1（計算 11-29 の頼み (2)）。
 *   ふつうの開催（room の読み・my_stats）とリーグの開催（league の読み・my_stats）に同じ3つを置く（room の読みはリーグの開催を返さない作り）
 *   HM＝印を付けて始めた半荘（hanchan_start yaki_r [0,2]）→ yaki_version 2
 *   HS＝印なしで始め、yaki_set で [1] を付けた半荘 → yaki_version 2
 *   HN＝印なしの半荘 → yaki_version 1・どの読みにも yaki_r／yaki_version の鍵が無い（古い写しはそのまま読める）
 *   5つの読み（room v2・room v3・league・league v3・my_stats）で HM と HS の鍵の並びと yaki_r・yaki_version が全部同じ・鍵は lib の KNOWN_H の中だけ
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか（壊した関数は塊の初めに当てる＝塊ごと戻る）
 * 使い方: node tests/a29.live.mjs [--waza]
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
const MAIL = 'mj-a29.invalid';
const NB = 'a29' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind = 'read:u1m';`;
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

const R4 = (() => { const x = rulesOk({ ...defaultRules(4), rate: 100, yakitori: true, yakitori_pt: 10 }); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; })();
const FR = { players: 4, rate: 100, chip_pt10: 20, kyotaku_end: 'kieru', tobi: true, tobi_pt: 10, yakitori: true, yakitori_pt: 10 };
const M = [U(), U(), U(), U()];
const L1 = U(), S0 = U(), T0 = U(), S1 = U(), T1 = U();
/* ふつうの開催（room の読みが返す）と リーグの開催（league の読みが返す・room の読みは返さない）に 3つずつ */
const HM = U(), HS = U(), HN = U(), LM = U(), LS = U(), LN = U();
const S4 = M.slice();
const C4 = [40000, 30000, 20000, 10000];
const hs3 = (tid, m, sx, n) => [
  { op: 'hanchan_start', hanchan_id: m, table_id: tid, seats: S4, cells: C4, yaki_r: [0, 2] },
  { op: 'hanchan_start', hanchan_id: sx, table_id: tid, seats: S4, cells: C4 },
  { op: 'hanchan_start', hanchan_id: n, table_id: tid, seats: S4, cells: C4 },
];
const BASE0 = [
  ...M.map((id, i) => ({ op: 'member_add', member_id: id, name: '山田鈴木佐藤高橋'.slice(i * 2, i * 2 + 2) })),
  { op: 'session_add', session_id: S0, date: '2026-11-19', rate: 100 },
  { op: 'table_add', table_id: T0, session_id: S0, label: '卓1' }, { op: 'table_seats', table_id: T0, seats: S4 },
  ...hs3(T0, HM, HS, HN),
];
const BASE = [
  { op: 'league_create', league_id: L1, name: 'A29 リーグ', date_from: '2026-11-01', date_to: null, rank_by: 'avg_pt', min_games: 1, players_main: 4, rules: FR, rules_alt: { players: 3 } },
  { op: 'session_add', session_id: S1, date: '2026-11-20', rate: null, league_id: L1 },
  { op: 'table_add', table_id: T1, session_id: S1, label: '卓1' }, { op: 'table_seats', table_id: T1, seats: S4 },
  ...hs3(T1, LM, LS, LN),
];
const READS = [
  ['room v2', `public.mj_read(ra, 'room', '{}'::jsonb)`],
  ['room v3', `public.mj_read(ra, 'room', jsonb_build_object('v', 3))`],
  ['league', `public.mj_read(ra, 'league', jsonb_build_object('league_id', ${lit(L1)}))`],
  ['league v3', `public.mj_read(ra, 'league', jsonb_build_object('league_id', ${lit(L1)}, 'v', 3))`],
  ['my_stats', `public.mj_account('my_stats', jsonb_build_object('v', 1))`],
];
const hv = (h) => ROW('db_' + h.slice(0, 8), `select jsonb_build_object('r', x.yaki_r, 'v', x.yaki_version) from mahjong.hanchans x where x.id = ${lit(h)}::uuid`);

const mkSql = (prefix = '') => `do ${q('a29')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..1 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 1) k;
  ${undo('s', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    ${W('b0', BASE0)}
    ${W('ys', [{ op: 'yaki_set', hanchan_id: HS, yaki_r: [1], base_version: 1 }])}
    ${W('ys2', [{ op: 'yaki_set', hanchan_id: HS, yaki_r: [1], base_version: 2 }])}
    -- shared の部屋は締めの無い開催があると次の開催を作れない（c22 と同じ）＝S0 を締めてからリーグの開催
    ${W('st0', [{ op: 'settle_snap', session_id: S0, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }])}
    ${W('b', BASE)}
    ${W('lys', [{ op: 'yaki_set', hanchan_id: LS, yaki_r: [1], base_version: 1 }])}
    ${W('la', [{ op: 'member_link', member_id: M[0] }])}
    ${[HM, HS, HN, LM, LS, LN].map(hv).join(' ')}
    -- my_stats の at（now()＝塊の始め）より後に作った部屋・開催は入らない＝c22 と同じく1時間前へ
    update mahjong.rooms x set created_at = x.created_at - interval '1 hour' where x.id = ra;
    update mahjong.sessions x set created_at = x.created_at - interval '1 hour' where x.room_id = ra;
    ${READS.map(([, e], k) => `${RS} ${T('rd' + k, e)}`).join('\n    ')}
    ${ROW('rb_want', `select jsonb_object_agg(x.id::text, x.rank_by) from mahjong.leagues x where x.room_id = ra`)}
    ${ROW('lc_want', `select jsonb_object_agg(x.id::text, to_char(x.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) from mahjong.leagues x where x.room_id = ra`)}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('a29')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

/* lib/room-state.mjs の KNOWN_H（写しの門）を字で読む＝lib と倉庫の鍵がずれたら赤 */
const KNOWN_H = (() => {
  const t = fs.readFileSync(path.join(ROOT, 'lib/room-state.mjs'), 'utf8');
  const m = /const KNOWN_H = new Set\(\[([^\]]*)\]\)/.exec(t);
  if (!m) throw new Error('lib/room-state.mjs の KNOWN_H が見つからない');
  return new Set([...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]));
})();
const hansOf = (o, k) => {
  const r = o['rd' + k];
  if (READS[k][0] === 'my_stats') return (r?.rows || []).filter((w) => w.room_id === o.made?.room_id).flatMap((w) => w.st?.hanchans || []);
  return r?.st?.hanchans || [];
};
const okOf = (o, k) => o['rd' + k]?.ok === true;

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台：部屋・人・開催・卓・半荘・締め・リーグ・つなぎ', o.made?.room_id && [o.b0, o.st0, o.b, o.la].every((x) => x?.ok === true), J([o.made, o.b0, o.st0, o.b, o.la]).slice(0, 500));
  ok('§3 yaki_set [1]：ok・版 2（ふつう・リーグ）', [o.ys, o.lys].every((x) => x?.ok === true && x?.results?.[0]?.v === 2), J([o.ys, o.lys]).slice(0, 300));
  ok('§3 yaki_set 同じ値をもう一度：ok・版は 2 のまま', o.ys2?.ok === true && o.ys2?.results?.[0]?.v === 2, J(o.ys2).slice(0, 300));
  const db = (h) => o['db_' + h.slice(0, 8)];
  ok('§3 倉庫：印つきで始めた HM LM＝[0,2] 版 2', [HM, LM].every((h) => J(db(h)) === J({ r: [0, 2], v: 2 })), J([db(HM), db(LM)]));
  ok('§3 倉庫：yaki_set の HS LS＝[1] 版 2', [HS, LS].every((h) => J(db(h)) === J({ r: [1], v: 2 })), J([db(HS), db(LS)]));
  ok('§3 倉庫：印なしの HN LN＝[] 版 1', [HN, LN].every((h) => J(db(h)) === J({ r: [], v: 1 })), J([db(HN), db(LN)]));
  // 読みごとに返す半荘の組（room＝ふつうの開催だけ・league＝リーグの開催だけ・my_stats＝両方）
  const SETS = { 'room v2': [0], 'room v3': [0], league: [1], 'league v3': [1], my_stats: [0, 1] };
  const TRIO = [[HM, HS, HN], [LM, LS, LN]];
  READS.forEach(([nm], k) => ok(`読み ${nm}：ok・返すはずの半荘が全部在る`, okOf(o, k) && SETS[nm].every((t) => TRIO[t].every((h) => hansOf(o, k).some((x) => x.hanchan_id === h))),
    J(o['rd' + k]).slice(0, 300)));
  const views = [];   // [読み, 組, 種(M/S/N), 半荘]
  READS.forEach(([nm], k) => SETS[nm].forEach((t) => ['M', 'S', 'N'].forEach((kind, j) => views.push([nm, t, kind, hansOf(o, k).find((x) => x.hanchan_id === TRIO[t][j])]))));
  const want = { M: { yaki_r: [0, 2], yaki_version: 2 }, S: { yaki_r: [1], yaki_version: 2 } };
  const keysOf = (x) => J(Object.keys(x || {}).sort());
  for (const [kind, nmH] of [['M', 'HM（印つきで始めた）'], ['S', 'HS（yaki_set）']]) {
    const per = views.filter((v) => v[2] === kind);
    per.forEach(([nm, t, , x]) => ok(`§3 ${nmH} の ${nm}${t ? '（リーグ）' : ''}：yaki_r と yaki_version が倉庫と同じ`, x && J(x.yaki_r) === J(want[kind].yaki_r) && x.yaki_version === want[kind].yaki_version, J(x).slice(0, 300)));
    // room と league と my_stats（他の人の席を仮の id にするだけ）で鍵の並びが全部同じ
    ok(`§3 ${nmH}：5つの読みの鍵の並びが全部同じ`, per.every((v) => v[3]) && per.every((v) => keysOf(v[3]) === keysOf(per[0][3])), J(per.map(([nm, t, , x]) => [nm + t, Object.keys(x || {}).sort()])));
    ok(`§3 ${nmH}：鍵は lib の KNOWN_H の中だけ`, per.every((v) => v[3] && Object.keys(v[3]).every((kk) => KNOWN_H.has(kk))),
      J(per.map(([nm, t, , x]) => [nm + t, Object.keys(x || {}).filter((kk) => !KNOWN_H.has(kk))])));
  }
  views.filter((v) => v[2] === 'N').forEach(([nm, t, , x]) => ok(`§3 印なしの HN の ${nm}${t ? '（リーグ）' : ''}：yaki_r・yaki_version・yakitori の鍵が無い`, x && !('yaki_r' in x) && !('yaki_version' in x) && !('yakitori' in x), J(x).slice(0, 300)));
  // 3s（12-01 司さん「日付と時間で管理できるやろ」）：my_stats の leagues[] に作った日時（倉庫の leagues.created_at・UTC・Z・小数なし＝A24 と同じ形）
  {
    const ms = (o['rd' + READS.findIndex((x) => x[0] === 'my_stats')]?.rows || []).filter((w) => w.room_id === o.made?.room_id).flatMap((w) => w.leagues || []);
    const want = o.lc_want || {}, CA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
    ok(CA_NAME, ms.length >= 1 && Object.keys(want).length >= 1 && ms.every((x) => typeof x.created_at === 'string' && CA.test(x.created_at) && x.created_at === want[x.league_id]), J([ms, want]).slice(0, 600));
    const rb = o.rb_want || {}; // RKAVG：順位の決め方（戦績のリーグの表の初めの並び）＝当て忘れはここで赤
    ok(RB_NAME, ms.length >= 1 && Object.values(rb).includes('avg_pt') && ms.every((x) => typeof x.rank_by === 'string' && x.rank_by === rb[x.league_id]), J([ms, rb]).slice(0, 600));
  }
  return L;
}
const RB_NAME = 'RKAVG my_stats の leagues[].rank_by が倉庫の順位の決め方と同じ';
const CA_NAME = '3s my_stats の leagues[].created_at が倉庫の作った日時（UTC・Z・小数なし）';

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
const EMIT = "|| case when hh.yaki_version > 1 then pg_catalog.jsonb_build_object('yaki_r', hh.yaki_r, 'yaki_version', hh.yaki_version) else '{}'::jsonb end";
const EMIT_OFF = "|| '{}'::jsonb";
const CA3S = `'created_at', pg_catalog.to_char(l.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))`;
const WZ = [
  ['Z1 league v3（mj_r_league3）が印を出さない', () => brk('mahjong_private.mj_r_league3', [[EMIT, EMIT_OFF]]), ['§3 HM（印つきで始めた） の league v3', '§3 HM（印つきで始めた）：5つ']],
  ['Z2 mj_read（room・league）が印を出さない', () => brk('public.mj_read', [[EMIT, EMIT_OFF]]), ['§3 HM（印つきで始めた） の room v2', '§3 HM（印つきで始めた）：5つ']],
  ['Z3 my_stats が印を出さない', () => brk('public.mj_account', [[EMIT, EMIT_OFF]]), ['§3 HM（印つきで始めた） の my_stats', '§3 HM（印つきで始めた）：5つ']],
  ['Z4 my_stats が版 1 の半荘にも印の鍵を出す', () => brk('public.mj_account', [['case when hh.yaki_version > 1 then', 'case when hh.yaki_version >= 1 then']]), ['§3 印なしの HN の my_stats', '§3 HM（印つきで始めた）：5つ']],
  ['Z5 印つきで始めても版 1 のまま', () => brk('mahjong_private.mj_w_op', [["or p_o -> 'yaki_r' = '[]'::jsonb then 1 else 2 end", "or true then 1 else 2 end"]]), ['§3 倉庫：印つきで始めた HM LM']],
  ['Z6 my_stats の leagues に作った日時を出さない（3s）', () => brk('public.mj_account', [[",\n                 " + CA3S, ')']]), [CA_NAME]],
  ['Z7 my_stats の作った日時に小数（3s）', () => brk('public.mj_account', [[CA3S, CA3S.replace('HH24:MI:SS', 'HH24:MI:SS.US')]]), [CA_NAME]],
  ['Z8 my_stats の作った日時を東京で（3s）', () => brk('public.mj_account', [[CA3S, CA3S.replace("time zone 'UTC'", "time zone 'Asia/Tokyo'")]]), [CA_NAME]],
  ['Z9 my_stats の leagues に順位の決め方を出さない（RKAVG）', () => brk('public.mj_account', [["'rank_by', l.rank_by,", '']]), [RB_NAME]],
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
  console.log(`\na29: ${pass} passed, ${fail} failed`);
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
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${rr.err ? '塊が落ちた ' + rr.err.slice(0, 200) : hit.length ? '赤：' + hit.map(([nm]) => nm).join(' ／ ') : '狙いが赤にならない'}`);
    }
    await leftCheck();
    console.log(`\na29 --waza: ${red}/${n} 狙いが赤になった`);
    process.exitCode = red === n && fail === 0 ? 0 : 1;
  }
}
