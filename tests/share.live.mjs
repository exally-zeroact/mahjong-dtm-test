/* share.live.mjs — ★SHARE v2.1 §1（部屋の URL の字を倉庫に置く）を本物のテスト倉庫で叩く★（手元・鍵が要る＝tests-no-ci.json）
 * =============================================================================
 * 定め mahjong_tataki_2026-11-20/share_sadame_v1.md v2.1 §4 live：
 *   room_share：url_token が無い・字でない・hash と違う・大文字・43字 base64url は bad at url_token（部屋なしのまま・url_token null）／ok で url_token と from_share が置かれる
 *   ★共有した URL の token で mj_room_join url が ok（作った人とは別の人で）★
 *   mj_read：owner・kan・nyu に url_token が出る・入っていない人と外した人は gone・リーグの頁の読み（league・v3）にも出る・終えた部屋は null（from_share は返す）
 *   mj_room_create：鍵2つ（url_token_hash＋url_token）ok で置かれる・3つは bad secrets・hash と違う／43字は bad url_token・鍵1つ（古い画面）は null・部屋なしにも置ける
 *   room_secret：url_token を null に戻す／履歴（history）・op_results に url_token の字が無い／rooms は客から直に読めない・realtime の表に無い
 * 倉庫には何も残さない（do の塊の最後でわざと例外を投げて結果を持ち帰る＝仮の人・部屋も全部戻る）。
 * --waza：門を1つずつ外した関数を塊の頭で当てて回し、狙った試験が赤になるか（塊ごと戻る）。
 * 使い方: node tests/share.live.mjs [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { newToken, tokenHash } from '../lib/url-token.mjs';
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
async function rows(query) {
  const { status, text } = await mq(query);
  let j = null; try { j = JSON.parse(text); } catch (_) { /* 字 */ }
  if (status >= 300 || !Array.isArray(j)) throw new Error(`倉庫 ${status}: ${text.slice(0, 400)}`);
  return j;
}

const J = (x) => JSON.stringify(x);
const D = '$';
const q = (t) => D + t + D;
const lit = (s) => q('v') + s + q('v');
const jb = (x) => `${lit(J(x))}::jsonb`;
const MAIL = 'mj-share.invalid';
const NB = 'sh' + crypto.randomBytes(3).toString('hex');      // 回りごとの名前の頭（khaw の他の部屋と当たらない）
const P = (s) => NB + 'の' + s;
const N_U = 8;                                                 // 1＝持ち主 2＝URL で入る人 3＝管（直に足す） 4＝入っていない人 5＝外した人 6＝作る道の持ち主 7＝作る道へ URL で入る人
const EP = `floor(extract(epoch from now()))`;
const AMRF = `jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', ${AMRF})::text, true);`;
const R4 = (() => { const x = rulesOk({ ...defaultRules(4), rate: 100 }); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; })();

/* 字（lib で作る＝自分で作って自分で hash しない） */
const TOK_A = newToken(), TOKH_A = await tokenHash(TOK_A);     // ［共有］の URL
const TOK_B = newToken(), TOKH_B = await tokenHash(TOK_B);     // 違う hash の組に使う
const TOK_C = newToken(), TOKH_C = await tokenHash(TOK_C);     // 作る道（鍵2つ）
const TOK_S = newToken(), TOKH_S = await tokenHash(TOK_S);     // 部屋なしの作り（url_token なし）
const TOK_O = newToken(), TOKH_O = await tokenHash(TOK_O);     // 作る道（鍵1つ＝古い画面）
const TOK_Q = newToken(), TOKH_Q = await tokenHash(TOK_Q);     // 部屋なしの作り（鍵2つ）
const TOK_N = newToken(), TOKH_N = await tokenHash(TOK_N);     // room_secret の新しい hash
const UP = TOK_B.toUpperCase().replace(/^[0-9]/, 'A'), UPH = crypto.createHash('sha256').update(UP).digest('hex');   // 大文字の字と、その字の本当の hash
const B43 = crypto.randomBytes(32).toString('base64url'), B43H = crypto.createHash('sha256').update(B43).digest('hex'); // 43字 base64url と、その本当の hash
if (!/^[0-9a-f]{32}$/.test(TOK_A) || B43.length !== 43 || !/[A-F]/.test(UP)) throw new Error('試しの字の形が違う');
const ALLTOK = [TOK_A, TOK_C, TOK_Q];

const C = (name, pass, secrets, op = 'gen_random_uuid()') =>
  `public.mj_room_create(${op}, ${name === null ? 'null' : lit(name)}, ${pass === null ? 'null' : lit(pass)}, '{"players":4}'::jsonb, ${secrets})`;
const SECS = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(', ')})`;
const JU = (key) => `public.mj_room_join('url', null, ${lit(key)}, null)`;
const SH = (f) => `jsonb_build_array(jsonb_build_object('op', 'room_share', 'name', ${lit(P('共有'))}, 'pass', '2741'${Object.entries(f).map(([k, v]) => `, '${k}', ${v}`).join('')}))`;
const WR = (room, ops) => `public.mj_write(${room}, gen_random_uuid(), ${ops})`;
const RD = (room, args = `'{}'::jsonb`, what = 'room') => `public.mj_read(${room}, '${what}', ${args})`;
const Z = `delete from mahjong.limits where kind in ('create:u1m', 'join:ubf1m', 'read:u1m') or kind like 'write:%';`;
const T = (key, expr) => `${Z} begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sql) => `res := res || jsonb_build_object('${key}', (${sql}));`;
const RROW = (key, rid) => ROW(key, `select jsonb_build_object('kind', kind, 'url_token', url_token, 'from_share', from_share, 'h', url_token_hash, 'closed', closed_at is not null) from mahjong.rooms where id = ${rid}`);
const undo = (key, body) => `
  begin
    ${body}
    raise exception 'MJUNDO';
  exception when others then
    if sqlerrm <> 'MJUNDO' then res := res || jsonb_build_object('${key}_err', sqlerrm); end if;
  end;`;
const LEAK = (key) => ROW(key, `select jsonb_build_object(
    'hist', (select count(*) from mahjong.history h where ${ALLTOK.map((t) => `strpos(h::text, '${t}') > 0`).join(' or ')}),
    'opr', (select count(*) from mahjong.op_results o where ${ALLTOK.map((t) => `strpos(o::text, '${t}') > 0`).join(' or ')}))`);

const mkSql = (prefix = '') => `do ${q('sh')} declare res jsonb := '{}'; r jsonb; i int;
  us uuid[] := '{}'; ss uuid[] := '{}'; s1 uuid; c1 uuid; c2 uuid; c3 uuid; lid uuid := gen_random_uuid();
begin
  ${prefix}
  for i in 1..${N_U} loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u;
  insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, ${N_U}) k;

  /* ── 部屋なし→［共有］ ── */
  ${asWho(1)}
  ${T('s_make', C(null, null, SECS({ url_token_hash: lit(TOKH_S) })))}
  s1 := (r->>'room_id')::uuid;
  ${RROW('s_row0', 's1')}
  ${T('sh_none', WR('s1', SH({ url_token_hash: lit(TOKH_A) })))}
  ${T('sh_num', WR('s1', SH({ url_token: '12345', url_token_hash: lit(TOKH_A) })))}
  ${T('sh_mis', WR('s1', SH({ url_token: lit(TOK_B), url_token_hash: lit(TOKH_A) })))}
  ${T('sh_up', WR('s1', SH({ url_token: lit(UP), url_token_hash: lit(UPH) })))}
  ${T('sh_b43', WR('s1', SH({ url_token: lit(B43), url_token_hash: lit(B43H) })))}
  ${RROW('s_row1', 's1')}
  ${T('sh_ok', WR('s1', SH({ url_token: lit(TOK_A), url_token_hash: lit(TOKH_A) })))}
  ${RROW('s_row2', 's1')}
  ${T('rd_own', RD('s1'))}
  /* 作った人とは別の人が共有の URL で入る */
  ${asWho(2)} ${T('j_url', JU(TOK_A))}
  ${ROW('j_role', `select role from mahjong.room_accounts where room_id = s1 and user_id = us[2]`)}
  ${T('rd_nyu', RD('s1'))}
  /* 管（直に足す）・入っていない人・外した人 */
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (s1, us[3], 'kan', 'url'), (s1, us[5], 'nyu', 'url');
  insert into mahjong.room_bans (room_id, user_id) values (s1, us[5]);
  ${asWho(3)} ${T('rd_kan', RD('s1'))}
  ${asWho(4)} ${T('rd_out', RD('s1'))}
  ${asWho(5)} ${T('rd_ban', RD('s1'))}
  /* リーグの頁の読み（league_id・v3） */
  ${asWho(1)}
  ${T('lg_make', WR('s1', `jsonb_build_array(${jb({ op: 'league_create', name: 'SHARE リーグ', date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: 4, rules: R4, rules_alt: null })} || jsonb_build_object('league_id', lid))`))}
  ${ROW('lg_id', `select id from mahjong.leagues where room_id = s1 and id = lid`)}
  ${T('rd_lg', RD('s1', `jsonb_build_object('league_id', lid)`, 'league'))}
  ${T('rd_lg3', RD('s1', `jsonb_build_object('league_id', lid, 'v', 3)`, 'league'))}
  ${LEAK('leak1')}
  /* 終えた部屋＝null（from_share は返す） */
  ${undo('cl', `${T('cl_do', WR('s1', `jsonb_build_array(jsonb_build_object('op', 'room_close'))`))}
    ${T('rd_cl', RD('s1'))}
    ${asWho(2)} ${T('rd_cl_nyu', RD('s1'))}`)}
  /* room_secret＝null に戻す */
  ${undo('sc', `${asWho(1)} ${T('sc_do', WR('s1', `jsonb_build_array(jsonb_build_object('op', 'room_secret', 'pass', '8642', 'url_token_hash', ${lit(TOKH_N)}))`))}
    ${RROW('sc_row', 's1')}
    ${T('rd_sc', RD('s1'))}`)}

  /* ── 作る道 ── */
  ${asWho(6)}
  ${T('c_two', C(P('作'), '1357', SECS({ url_token_hash: lit(TOKH_C), url_token: lit(TOK_C) })))}
  c1 := (r->>'room_id')::uuid;
  ${RROW('c_row', 'c1')}
  ${T('rd_c', RD('c1'))}
  ${T('c_three', C(P('作3'), '1357', SECS({ url_token_hash: lit(TOKH_B), url_token: lit(TOK_B), x: `'1'` })))}
  ${T('c_mis', C(P('作違'), '1357', SECS({ url_token_hash: lit(TOKH_B), url_token: lit(TOK_A) })))}
  ${T('c_b43', C(P('作43'), '1357', SECS({ url_token_hash: lit(B43H), url_token: lit(B43) })))}
  ${T('c_num', C(P('作数'), '1357', SECS({ url_token_hash: lit(TOKH_B), url_token: '7' })))}
  ${ROW('c_bad_rooms', `select count(*) from mahjong.rooms where name in (${[P('作3'), P('作違'), P('作43'), P('作数')].map(lit).join(', ')})`)}
  ${T('c_old', C(P('作古'), '2468', SECS({ url_token_hash: lit(TOKH_O) })))}
  c2 := (r->>'room_id')::uuid;
  ${RROW('c_old_row', 'c2')}
  ${T('rd_c_old', RD('c2'))}
  ${T('c_solo', C(null, null, SECS({ url_token_hash: lit(TOKH_Q), url_token: lit(TOK_Q) })))}
  c3 := (r->>'room_id')::uuid;
  ${RROW('c_solo_row', 'c3')}
  ${asWho(7)} ${T('j_c', JU(TOK_C))}
  ${T('rd_c_nyu', RD('c1'))}
  ${LEAK('leak2')}
  ${ROW('grant', `select jsonb_build_object('auth', has_table_privilege('authenticated', 'mahjong.rooms', 'select'), 'anon', has_table_privilege('anon', 'mahjong.rooms', 'select'),
     'col', has_column_privilege('authenticated', 'mahjong.rooms', 'url_token', 'select'),
     'pub', (select count(*) from pg_publication_tables p where p.schemaname = 'mahjong' and p.tablename = 'rooms'))`)}
  raise exception 'MJRESULT%', res::text;
end ${q('sh')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const isErr = (r, err, f = {}) => !!r && r.ok === false && r.err === err && Object.entries(f).every(([k, v]) => r[k] === v);
const badAt = (r, at) => isErr(r, 'bad', { at });
const rm = (r) => (r && r.ok === true ? r.room || {} : null);

function checkA(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない（internal の外）', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('部屋なしを作る（url_token なし）→ url_token null・from_share false', o.s_make?.ok === true && o.s_row0?.kind === 'solo' && o.s_row0.url_token === null && o.s_row0.from_share === false, J([o.s_make, o.s_row0]));
  ok('room_share：url_token が無い → bad at url_token', badAt(o.sh_none, 'url_token'), J(o.sh_none));
  ok('room_share：url_token が字でない → bad at url_token', badAt(o.sh_num, 'url_token'), J(o.sh_num));
  ok('room_share：url_token の hash が url_token_hash と違う → bad at url_token', badAt(o.sh_mis, 'url_token'), J(o.sh_mis));
  ok('room_share：大文字の hex（hash は合う）→ bad at url_token', badAt(o.sh_up, 'url_token'), J(o.sh_up));
  ok('room_share：43字 base64url（hash は合う）→ bad at url_token', badAt(o.sh_b43, 'url_token'), J(o.sh_b43));
  ok('room_share の bad の後も部屋なしのまま・url_token null', o.s_row1?.kind === 'solo' && o.s_row1.url_token === null && o.s_row1.from_share === false, J(o.s_row1));
  ok('room_share：ok・kind shared・url_token が置かれる・from_share true・hash も同じ組', o.sh_ok?.ok === true && o.s_row2?.kind === 'shared' && o.s_row2.url_token === TOK_A && o.s_row2.from_share === true && o.s_row2.h === TOKH_A, J([o.sh_ok, o.s_row2]));
  ok('mj_read：持ち主に url_token・from_share true', rm(o.rd_own)?.url_token === TOK_A && rm(o.rd_own)?.from_share === true, J(rm(o.rd_own)));
  ok('★共有した URL の token で別の人が mj_room_join url → ok（nyu）★', o.j_url?.ok === true && o.j_url.again === false && o.j_role === 'nyu', J([o.j_url, o.j_role]));
  ok('mj_read：入（nyu）に url_token', rm(o.rd_nyu)?.url_token === TOK_A && rm(o.rd_nyu)?.role === 'nyu', J(rm(o.rd_nyu)));
  ok('mj_read：管（kan）に url_token', rm(o.rd_kan)?.url_token === TOK_A && rm(o.rd_kan)?.role === 'kan', J(rm(o.rd_kan)));
  ok('mj_read：入っていない人 → gone（url_token を返さない）', isErr(o.rd_out, 'gone') && !J(o.rd_out).includes(TOK_A), J(o.rd_out));
  ok('mj_read：外した人 → gone（url_token を返さない）', isErr(o.rd_ban, 'gone') && !J(o.rd_ban).includes(TOK_A), J(o.rd_ban));
  ok('リーグを作れる（読みの支度）', o.lg_make?.ok === true && !!o.lg_id, J([o.lg_make, o.lg_id]));
  ok('mj_read（リーグの頁 league_id）：url_token', rm(o.rd_lg)?.url_token === TOK_A && rm(o.rd_lg)?.from_share === true, J(rm(o.rd_lg) || o.rd_lg));
  ok('mj_read（リーグの頁 v3）：url_token', rm(o.rd_lg3)?.url_token === TOK_A && rm(o.rd_lg3)?.from_share === true, J(rm(o.rd_lg3) || o.rd_lg3));
  ok('終えた部屋：mj_read の url_token は null（持ち主も入も）・from_share は返す', o.cl_do?.ok === true && rm(o.rd_cl)?.closed === true && rm(o.rd_cl).url_token === null && rm(o.rd_cl).from_share === true
    && rm(o.rd_cl_nyu)?.url_token === null, J([o.cl_do, rm(o.rd_cl), rm(o.rd_cl_nyu) || o.rd_cl_nyu]));
  ok('room_secret：url_token を null に戻す（倉庫の行も mj_read も）', o.sc_do?.ok === true && o.sc_row?.url_token === null && o.sc_row.h === TOKH_N && rm(o.rd_sc)?.url_token === null, J([o.sc_do, o.sc_row, rm(o.rd_sc)]));
  ok('作る：鍵2つ（url_token_hash＋url_token）→ ok・url_token が置かれる・from_share false', o.c_two?.ok === true && o.c_row?.url_token === TOK_C && o.c_row.from_share === false && o.c_row.h === TOKH_C, J([o.c_two, o.c_row]));
  ok('作る道の部屋：mj_read の持ち主に url_token・from_share false', rm(o.rd_c)?.url_token === TOK_C && rm(o.rd_c)?.from_share === false, J(rm(o.rd_c)));
  ok('作る：鍵3つ → bad secrets', isErr(o.c_three, 'bad', { what: 'secrets' }), J(o.c_three));
  ok('作る：url_token の hash が違う → bad url_token', isErr(o.c_mis, 'bad', { what: 'url_token' }), J(o.c_mis));
  ok('作る：43字 base64url（hash は合う）→ bad url_token', isErr(o.c_b43, 'bad', { what: 'url_token' }), J(o.c_b43));
  ok('作る：url_token が字でない → bad url_token', isErr(o.c_num, 'bad', { what: 'url_token' }), J(o.c_num));
  ok('作る：bad の4つは部屋を作らない', Number(o.c_bad_rooms) === 0, J(o.c_bad_rooms));
  ok('作る：鍵1つ（古い画面）→ ok・url_token null・mj_read も null', o.c_old?.ok === true && o.c_old_row?.url_token === null && rm(o.rd_c_old) && rm(o.rd_c_old).url_token === null, J([o.c_old, o.c_old_row, rm(o.rd_c_old)]));
  ok('作る：部屋なしにも url_token を置ける', o.c_solo?.ok === true && o.c_solo_row?.kind === 'solo' && o.c_solo_row.url_token === TOK_Q, J([o.c_solo, o.c_solo_row]));
  ok('作る道の URL で別の人が入る → ok・その人の mj_read に url_token', o.j_c?.ok === true && rm(o.rd_c_nyu)?.url_token === TOK_C, J([o.j_c, rm(o.rd_c_nyu)]));
  ok('履歴（history）・op_results に url_token の字が無い', o.leak1 && o.leak2 && [o.leak1, o.leak2].every((x) => Number(x.hist) === 0 && Number(x.opr) === 0), J([o.leak1, o.leak2]));
  ok('rooms は客（authenticated・anon）から直に読めない・url_token の列も・realtime の表に無い', o.grant && o.grant.auth === false && o.grant.anon === false && o.grant.col === false && Number(o.grant.pub) === 0, J(o.grant));
  return L;
}

/* ── --waza の壊し方 ── */
const SCHEMA = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const fnText = (name) => {
  const a = SCHEMA.indexOf(`create or replace function ${name}(`);
  const b = SCHEMA.indexOf('$fn$;', SCHEMA.indexOf('$fn$', a) + 4);
  if (a < 0 || b < 0) throw new Error('関数が見つからない: ' + name);
  return SCHEMA.slice(a, b + '$fn$;'.length);
};
const SIG = { 'mahjong_private.mj_w_op': '(uuid, uuid, text, uuid, int, jsonb)' };
const brk = (fn, pairs) => {
  let t = fnText(fn);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error(`壊す字が無い（${fn}）: ${from.slice(0, 80)}`); t = t.split(from).join(to); }
  return t + (SIG[fn] ? `\nrevoke all on function ${fn}${SIG[fn]} from public, anon, authenticated;` : '');
};
const HASHEQ = (v) => ` or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_utok, 'UTF8')), 'hex') <> ${v}`;
const WZ = [
  ['W1 room_share が字の形を見ない', () => brk('mahjong_private.mj_w_op', [["if v_utok is null or v_utok !~ '^[0-9a-f]{32}$'" + HASHEQ('v_kd'), 'if v_utok is null' + HASHEQ('v_kd')]]),
    ['room_share：大文字の hex', 'room_share：43字 base64url']],
  ['W2 room_share が hash と比べない', () => brk('mahjong_private.mj_w_op', [[HASHEQ('v_kd') + ' then', ' then']]),
    ['room_share：url_token の hash が url_token_hash と違う']],
  ['W3 room_share が url_token を置かない', () => brk('mahjong_private.mj_w_op', [['url_token = v_utok, from_share = true', 'from_share = true']]),
    ['room_share：ok・kind shared・url_token が置かれる', 'mj_read：持ち主に url_token']],
  ['W4 room_share が from_share を立てない', () => brk('mahjong_private.mj_w_op', [['url_token = v_utok, from_share = true', 'url_token = v_utok']]),
    ['room_share：ok・kind shared・url_token が置かれる', 'mj_read：持ち主に url_token・from_share true']],
  ['W5 mj_read が終えた部屋でも url_token を出す', () => brk('public.mj_read', [["case when r.closed_at is null and r.deleted_at is null and v_role in", 'case when v_role in']]),
    ['終えた部屋：mj_read の url_token は null']],
  ['W6 mj_read のリーグの頁（v3）が url_token を出さない', () => {
    const t = fnText('public.mj_read'); const k = "'url_token', case when r.closed_at is null and r.deleted_at is null and v_role in ('owner', 'kan', 'nyu') then r.url_token end";
    const a = t.indexOf(k); if (a < 0 || t.indexOf(k, a + 1) < 0) throw new Error('壊す字が無い（mj_read の3か所）');
    return t.slice(0, a) + "'url_token', null" + t.slice(a + k.length);   // 1か所目（v3）だけ
  }, ['mj_read（リーグの頁 v3）']],
  ['W7 room_secret が url_token を残す', () => brk('mahjong_private.mj_w_op', [['channel_key = v_kd, url_token = null,', 'channel_key = v_kd,']]),
    ['room_secret：url_token を null に戻す']],
  ['W8 作るが鍵ちょうど1つに戻る', () => brk('public.mj_room_create', [["k not in ('url_token_hash', 'url_token')", "k <> 'url_token_hash'"]]),
    ['作る：鍵2つ', '作る道の部屋']],
  ['W9 作るが hash と比べない', () => brk('public.mj_room_create', [[HASHEQ('v_url') + ' then', ' then']]),
    ['作る：url_token の hash が違う']],
  ['W10 作るが url_token を置かない', () => brk('public.mj_room_create', [['v_url, v_me, v_ch, v_rs, 1, 1, v_kind, v_nk, v_utok);', 'v_url, v_me, v_ch, v_rs, 1, 1, v_kind, v_nk, null);']]),
    ['作る：鍵2つ', '作る：部屋なしにも url_token を置ける', '作る道の URL で別の人が入る']],
];

let pass = 0, fail = 0, exit = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 600) : '')); } };
const leftCheck = async () => {
  const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
    (select count(*)::int from mahjong.rooms where name like '${NB}%' or url_token in (${[TOK_A, TOK_C, TOK_Q].map((t) => `'${t}'`).join(', ')})) as r`))[0];
  say('倉庫に試しの人・部屋が残っていない', lf.u === 0 && lf.r === 0, J(lf));
};

if (!WAZA) {
  const a = await runA('');
  if (a.err) { say('塊が回った', false, a.err); } else for (const [n, c, info] of checkA(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nshare: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  let red = 0;
  const base = await runA('');
  const b0 = base.err ? null : checkA(base.out);
  if (!b0 || b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + (base.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    exit = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    for (const [name, mkPrefix, wants] of WZ) {
      let pre;
      try { pre = mkPrefix(); } catch (e) { console.log(`  ✗ ${name}：${e.message}`); exit = 1; continue; }
      for (const w of wants) if (!b0.some(([n]) => n.startsWith(w))) { console.log(`  ✗ ${name}：狙った試験「${w}」が素の回りに無い`); exit = 1; }
      const r = await runA(pre);
      if (r.err) { console.log(`  ✗ ${name}：塊が回らなかった ${r.err.slice(0, 300)}`); exit = 1; continue; }
      const L = checkA(r.out);
      const hit = wants.map((w) => L.find(([n, c]) => n.startsWith(w) && !c));
      const reds = L.filter(([, c]) => !c).length;
      if (hit.every(Boolean)) { red++; console.log(`  ✓ ${name} → 狙い ${wants.length} つとも赤・赤は全部で ${reds}`); }
      else { console.log(`  ✗ ${name} → 狙いが赤にならない: ${wants.filter((_, i) => !hit[i]).join(' ／ ')}（全部の赤 ${reds}）`); exit = 1; }
    }
  }
  await leftCheck();
  console.log(`\nshare --waza: ${red}/${WZ.length} 狙いが赤になった`);
  process.exitCode = red === WZ.length && !exit && !fail ? 0 : 1;
}
