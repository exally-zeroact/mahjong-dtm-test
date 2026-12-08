/* x5.live.mjs — ★5x（5x_sadame v2）の倉庫：league_delete と戦績から外す・終えた部屋の単独の消す・期間の門を外した★を本物のテスト倉庫で叩く（手元・鍵が要る＝tests-no-ci.json）
 * 台：人1＝部屋の持ち主で L（リーグ LA・LB・LC を作る）・人2＝入・人3＝管（L でない）。M0 に人1 をつなぐ。
 *   S0（ふつうの日・T0・H0）・SA（LA の日・TA・HA）・SB（LB の日・TB・HB）。LC は期間 11/01〜11/30（過ぎた）。
 * 叩く：入と管の league_delete＝mj_role need L・L＝ok（voided・版+1・履歴1・開催/卓/半荘は消えない）・2度目＝bad at league・知らない id＝bad at league_id・
 *   戦績（my_stats）＝消す前 H0 HA HB／消した後 H0 HB（消していないリーグと部屋の半荘は同じ数）・消したリーグへの session_add＝bad at league_id・
 *   期間の過ぎた LC で今日の session_add＝ok（期間の門なし）・部屋を終えた後：league_delete と他の op の組＝bad closed・league_delete 1つ＝ok・member_rename だけ＝bad closed・戦績 H0 だけ。
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか
 * 使い方: node tests/x5.live.mjs [--waza]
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
const MAIL = 'mj-x5.invalid';
const NB = 'x5' + crypto.randomBytes(3).toString('hex');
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
const P1 = `jsonb_build_object('v', 1)`;
const ACC = (key) => `${RS} ${T(key, `public.mj_account('my_stats', ${P1})`)}`;

const R4 = (() => { const x = rulesOk({ ...defaultRules(4), rate: 100 }); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = [U(), U(), U(), U()];
const [LA, LB, LC] = [U(), U(), U()];
const [S0, SA, SB, SC] = [U(), U(), U(), U()];
const [T0, TA, TB] = [U(), U(), U()];
const [H0, HA, HB] = [U(), U(), U()];
const C4 = [40000, 30000, 20000, 10000];
const lc = (id, name, f = {}) => ({ op: 'league_create', league_id: id, name, date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: 4, rules: R4, rules_alt: null, ...f });
const day = (sid, tid, hid, lid) => [
  lid ? { op: 'session_add', session_id: sid, date: '2026-12-04', rate: null, league_id: lid } : { op: 'session_add', session_id: sid, date: '2026-12-04', rate: 100 },
  { op: 'table_add', table_id: tid, session_id: sid, label: '卓1' },
  { op: 'table_seats', table_id: tid, seats: M },
  { op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: M, cells: C4 },
];
const ld = (id) => ({ op: 'league_delete', league_id: id });

const mkSql = (prefix = '') => `do ${q('x5')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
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
    ${W('ca', [lc(LA, 'リA')])} ${W('cb', [lc(LB, 'リB')])} ${W('cc', [lc(LC, 'リC', { date_from: '2026-11-01', date_to: '2026-11-30' })])} ${W('c5y', [lc(U(), 'リY', { date_from: '10000-01-01' })])} ${W('c5z', [lc(U(), 'リZ', { date_to: '10000-01-01' })])}
    ${W('d0', day(S0, T0, H0, null))} ${W('da', day(SA, TA, HA, LA))} ${W('db', day(SB, TB, HB, LB))}
    -- 1つの塊の中では now() が塊の始め・開催の created_at は clock_timestamp()＝読みの at（now()）より後になる（c22 と同じ）＝開催を1時間前へ
    update mahjong.sessions x set created_at = x.created_at - interval '1 hour' where x.room_id = ra;
    ${ACC('st0')}
    ${ROW('n0', `select jsonb_build_object('s', (select count(*) from mahjong.sessions where league_id = '${LA}'), 't', (select count(*) from mahjong.tables where session_id = '${SA}'), 'h', (select count(*) from mahjong.hanchans where table_id = '${TA}'))`)}
    ${asWho(2)} ${W('x_nyu', [ld(LA)])}
    ${asWho(3)} ${W('x_kan', [ld(LA)])}
    ${ROW('v_mid', `select jsonb_build_object('voided', voided, 'v', version) from mahjong.leagues where id = '${LA}'`)}
    ${asWho(1)} ${W('x_ok', [ld(LA)])}
    ${ROW('v_ok', `select jsonb_build_object('voided', voided, 'v', version) from mahjong.leagues where id = '${LA}'`)}
    ${ROW('h_ok', `select jsonb_agg(jsonb_build_object('tbl', h.tbl, 'col', h.col, 'b', h.before_value, 'a', h.after_value, 'op', h.op)) from mahjong.history h where h.room_id = ra and h.op = 'league_delete'`)}
    ${ROW('n1', `select jsonb_build_object('s', (select count(*) from mahjong.sessions where league_id = '${LA}'), 't', (select count(*) from mahjong.tables where session_id = '${SA}'), 'h', (select count(*) from mahjong.hanchans where table_id = '${TA}'))`)}
    ${W('x_again', [ld(LA)])}
    ${W('x_none', [ld(U())])}
    ${ACC('st1')}
    ${W('sa_dead', [{ op: 'session_add', session_id: U(), date: '2026-12-04', rate: null, league_id: LA }])}
    ${undo('term', `${W('sc_term', [{ op: 'session_add', session_id: SC, date: '2026-12-04', rate: null, league_id: LC }])}`)}
    ${W('cl', [{ op: 'room_close' }])}
    ${W('c_mix', [ld(LB), { op: 'member_rename', member_id: M[1], name: '鈴木2' }])}
    ${ROW('v_mix', `select voided from mahjong.leagues where id = '${LB}'`)}
    ${W('c_ren', [{ op: 'member_rename', member_id: M[1], name: '鈴木2' }])}
    ${W('c_one', [ld(LB)])}
    ${ROW('v_one', `select voided from mahjong.leagues where id = '${LB}'`)}
    ${ACC('st2')}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('x5')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const sortJ = (a) => J([...(a || [])].sort());
const hOf = (x, ra) => ((x?.rows || []).find((w) => w.room_id === ra)?.st?.hanchans || []).map((h) => h.hanchan_id);
const sOf = (x, ra) => ((x?.rows || []).find((w) => w.room_id === ra)?.st?.sessions || []).map((s) => s.session_id);
const isErr = (x, err, f = {}) => x?.ok === false && x?.err === err && Object.entries(f).every(([k, v]) => J(x[k]) === J(v));
const atOf = (x) => x?.at || x?.what;

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  const ra = o.made?.room_id;
  ok('台：部屋・名簿・つなぎ・リーグ3つ・日3つ', ra && ['bm', 'lk', 'ca', 'cb', 'cc', 'd0', 'da', 'db'].every((k) => o[k]?.ok === true), J(['bm', 'lk', 'ca', 'cb', 'cc', 'd0', 'da', 'db'].map((k) => o[k])).slice(0, 600));
  ok('戦績 消す前：H0 HA HB（部屋の日・2つのリーグの日）', o.st0?.ok === true && sortJ(hOf(o.st0, ra)) === sortJ([H0, HA, HB]), J(hOf(o.st0, ra)));
  ok('YOMERU-ALL §4 5桁の年の date_from → bad at date_from', o.c5y?.ok === false && o.c5y?.err === 'bad' && atOf(o.c5y) === 'date_from', J(o.c5y));
  ok('YOMERU-ALL §4 5桁の年の date_to → bad at date_to', o.c5z?.ok === false && o.c5z?.err === 'bad' && atOf(o.c5z) === 'date_to', J(o.c5z));
  ok('① 入の league_delete → mj_role need L（何も書かない）', isErr(o.x_nyu, 'mj_role', { need: 'L' }), J(o.x_nyu));
  ok('① 管（L でない）の league_delete → mj_role need L', isErr(o.x_kan, 'mj_role', { need: 'L' }), J(o.x_kan));
  ok('① 断られた後は voided false・版1 のまま', o.v_mid?.voided === false && o.v_mid?.v === 1, J(o.v_mid));
  ok('① L の league_delete → ok・版2', o.x_ok?.ok === true && o.x_ok?.results?.[0]?.v === 2, J(o.x_ok));
  ok('① 倉庫：voided true・version 2', o.v_ok?.voided === true && o.v_ok?.v === 2, J(o.v_ok));
  ok('① 履歴1行：leagues・voided・false→true', Array.isArray(o.h_ok) && o.h_ok.length === 1 && o.h_ok[0].tbl === 'leagues' && o.h_ok[0].col === 'voided' && J(o.h_ok[0].b) === 'false' && J(o.h_ok[0].a) === 'true', J(o.h_ok));
  ok('① 行は消さない：開催・卓・半荘の数は消す前と同じ', J(o.n1) === J(o.n0) && o.n0?.s === 1 && o.n0?.t === 1 && o.n0?.h === 1, J([o.n0, o.n1]));
  ok('① もう消したリーグ → bad at league', o.x_again?.ok === false && o.x_again.err === 'bad' && atOf(o.x_again) === 'league', J(o.x_again));
  ok('① 部屋に無いリーグ → bad at league_id', o.x_none?.ok === false && o.x_none?.err === 'bad' && atOf(o.x_none) === 'league_id', J(o.x_none));
  ok('③ 戦績 消した後：H0 HB だけ（HA が出ない・SA の開催も出ない）', o.st1?.ok === true && sortJ(hOf(o.st1, ra)) === sortJ([H0, HB]) && !sOf(o.st1, ra).includes(SA), J([hOf(o.st1, ra), sOf(o.st1, ra)]));
  ok('消したリーグへの session_add → bad at league_id', o.sa_dead?.ok === false && o.sa_dead?.err === 'bad' && atOf(o.sa_dead) === 'league_id', J(o.sa_dead));
  ok('② 期間の過ぎたリーグ（11/01〜11/30）で 12/04 の session_add → ok（期間の門なし）', o.sc_term?.ok === true, J(o.sc_term));
  ok('S1 部屋を終える → ok', o.cl?.ok === true, J(o.cl));
  ok('S1 終えた部屋：league_delete と他の op の組 → bad closed（LB は消えない）', o.c_mix?.ok === false && o.c_mix?.err === 'bad' && atOf(o.c_mix) === 'closed' && o.v_mix === false, J([o.c_mix, o.v_mix]));
  ok('S1 終えた部屋：member_rename だけ → bad closed', o.c_ren?.ok === false && o.c_ren?.err === 'bad' && atOf(o.c_ren) === 'closed', J(o.c_ren));
  ok('S1 終えた部屋：league_delete 1つ → ok・LB voided', o.c_one?.ok === true && o.v_one === true, J([o.c_one, o.v_one]));
  ok('③ 戦績 2つとも消した後：H0 だけ', o.st2?.ok === true && sortJ(hOf(o.st2, ra)) === sortJ([H0]), J(hOf(o.st2, ra)));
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
const OP = 'mahjong_private.mj_w_op', WR = 'public.mj_write', AC = 'public.mj_account';
const WZ = [
  ['X1 戦績が消したリーグを見ない', () => brk(AC, [['and (s.league_id is null or not exists (select 1 from mahjong.leagues lv where lv.id = s.league_id and lv.voided))', '']]), ['③ 戦績 消した後']],
  ['X2 league_delete の役の門を外す', () => brk(OP, [["    perform mahjong_private.mj_w_role(p_room, v_op, v_id, null, p_me, p_role, p_i);\n    update mahjong.leagues x set voided = true", "    update mahjong.leagues x set voided = true"]]), ['① 入の league_delete', '① 管', '① もう消した']],
  ['X3 voided を立てない', () => brk(OP, [['update mahjong.leagues x set voided = true, version = x.version + 1 where x.id = v_id;', 'update mahjong.leagues x set version = x.version + 1 where x.id = v_id;']]), ['① 倉庫']],
  ['X4 消す時に開催を消す', () => brk(OP, [['update mahjong.leagues x set voided = true, version = x.version + 1 where x.id = v_id;', 'update mahjong.leagues x set voided = true, version = x.version + 1 where x.id = v_id; delete from mahjong.sessions z where z.league_id = v_id;']]), ['① 行は消さない']],
  ['X5 終えた部屋で league_delete を通さない', () => brk(WR, [["and not ((t.o ->> 'op') = 'league_delete' and pg_catalog.jsonb_array_length(p_ops) = 1)", '']]), ['S1 終えた部屋：league_delete 1つ']],
  ['X6 終えた部屋で league_delete の組を混ぜても通す', () => brk(WR, [["and not ((t.o ->> 'op') = 'league_delete' and pg_catalog.jsonb_array_length(p_ops) = 1)", "and not (p_ops @> '[{\"op\": \"league_delete\"}]'::jsonb)"]]), ['S1 終えた部屋：league_delete と他の op']],
  ['X7 期間の門を戻す', () => brk(OP, [["      -- 5x：期間の門は外した（司さん 12-04「期間とかあるしのけろ」・列 date_from／date_to は残して読まない）\n", "      if (g.date_from is not null and v_d < g.date_from) or (g.date_to is not null and v_d > g.date_to) then\n        perform mahjong_private.mj_w_bad(p_i, 'date');\n      end if;\n"]]), ['② 期間の過ぎたリーグ']],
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
  console.log(`\nx5: ${pass} passed, ${fail} failed`);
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
    console.log(`\nx5 --waza: ${red}/${n} 狙いが赤になった`);
    process.exitCode = red === n && fail === 0 ? 0 : 1;
  }
}
