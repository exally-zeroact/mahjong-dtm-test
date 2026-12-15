/* near.live.mjs — ★NEARBY：近くの対局の倉庫（room_near・mj_near_set/off/near・近くの部屋の数え）を本物のテスト倉庫で叩く★
 * =============================================================================
 * 定め＝memory/mahjong_nearby_sadame_2026-12-15.md v3.6 §3・§5（倉庫の列）。手元・鍵が要る（tests-no-ci.json）。倉庫は khaw だけ（ref の指紋で照らす）。
 * 1つの取引の塊（最後にわざと例外を投げて全部戻す＝倉庫に何も残さない）。同じ取引の中は now() が同じ＝人ごとの1分の窓は呼ぶ前に空ける（Z）。
 * 一覧：144m は出る・156m は出ない（経度の向きも）・閉じた／消した部屋は行が消える・from_share は出せる・リーグ（後から付けたのも）／隠れた名は弾く・
 *   取り消したリーグだけは出せる・solo は弾く・入っている人／持ち主／ban には出ない・返す鍵は room_no・name・owner_name だけ・一覧の番号とパスで入れる・
 *   owner/kan 以外の set/off は弾く・set（新しい時だけ）／off で read_ver が上がり mj_read の near が変わる・上限は自分の分だけ。
 * 数え：way pass の5回止め・way name の外れは近くの部屋に1つ・止め中は locked（全部止めなら人の数えは増えない／出していない同名が在れば増える）・
 *   入っている人は止め中も入る・出していない同名には入れる・別の候補に当たっても外れた近くの部屋は数える・ambiguous でも数える・
 *   作る／共有／secret の同じ組は当たり外れによらず数える（共有・secret の dup で塊が戻っても残る）・止め中は busy・secret は自分の部屋で busy にならない・
 *   名の違う共有は数えない・近くに出していない名の way name は今と同じ（fail_count 0）。
 * --waza：数えを外す・止めを外す・150→160・リーグを見ない・閉じても消さない 等で狙いが赤になるか。
 * 使い方: node tests/near.live.mjs [--waza]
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
const MAIL = 'mj-near.invalid';
const NB = 'nr' + crypto.randomBytes(3).toString('hex');
const EP = `floor(extract(epoch from now()))`;
const AMRF = `jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', ${AMRF})::text, true);`;
const L = (x) => (x === null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'");
const N_U = 8;
const OWNER_NAME = '持ち主一';

/* 場所：海の上（客の部屋が無い所）。lat/lng は numeric(7,4)＝4桁で丸めた所に置く */
const BLAT = -45.1234, BLNG = -170.5678;
const R_E = 6371000;
const hav = (la1, ln1, la2, ln2) => {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(ln2 - ln1) / 2) ** 2;
  return 2 * R_E * Math.asin(Math.sqrt(a));
};
const P = {
  A: [BLAT + 0.0013, BLNG], B: [BLAT + 0.0014, BLNG], L1: [BLAT, BLNG + 0.0018], L2: [BLAT, BLNG + 0.0020],
  C: [BLAT + 0.0005, BLNG], D: [BLAT + 0.0006, BLNG], E: [BLAT + 0.0007, BLNG], F: [BLAT + 0.0008, BLNG], F2: [BLAT + 0.0009, BLNG],
  G: [BLAT + 0.0010, BLNG], R: [BLAT - 0.0300, BLNG], R2: [BLAT - 0.0301, BLNG],
};
const DIST = Object.fromEntries(Object.entries(P).map(([k, [a, b]]) => [k, hav(BLAT, BLNG, +a.toFixed(4), +b.toFixed(4))]));
const pos = (k) => `${P[k][0].toFixed(4)}, ${P[k][1].toFixed(4)}`;

/* SQL の部品 */
const Z = `delete from mahjong.limits where kind like 'create:%' or kind like 'write:%' or kind like 'secret:%' or kind like 'read:%' or kind in ('join:ubf1m', 'join:ufail1m', 'join:ok1h');`;
const ZZ = `${Z} delete from mahjong.limits where kind in ('join:ufail1d', 'join:nfail1h') or kind like 'near:%';`;
const T = (key, expr) => `${Z} begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const V = (key, expr) => `res := res || jsonb_build_object('${key}', (${expr}));`;
const ID = (k) => `(ids->>'${k}')::uuid`;
const NO = (k) => `(ids->>'${k}#no')`;
const URLH = `md5(random()::text) || md5(random()::text)`;
const MK = (k, who, name, pass) => `${asWho(who)} ${T('mk_' + k, `public.mj_room_create(gen_random_uuid(), ${name === null ? 'null' : L(NB + name)}, ${pass === null ? 'null' : L(pass)}, '{"players":4}'::jsonb, jsonb_build_object('url_token_hash', ${URLH}))`)}
    ids := ids || jsonb_build_object('${k}', res->'mk_${k}'->>'room_id', '${k}#no', res->'mk_${k}'->>'room_no');`;
const SET = (key, k, p) => T(key, `public.mj_near_set(${ID(k)}, ${p})`);
const OFF = (key, k) => T(key, `public.mj_near_off(${ID(k)})`);
const NEAR = (key, la = BLAT, ln = BLNG) => T(key, `public.mj_near(${la}, ${ln})`);
const JP = (key, k, pass) => T(key, `public.mj_room_join('pass', ${NO(k)}, null, ${L(pass)})`);
const JN = (key, name, pass) => T(key, `public.mj_room_join('name', null, null, ${L(pass)}, ${L(NB + name)})`);
const WR = (key, k, ops) => T(key, `public.mj_write(${ID(k)}, gen_random_uuid(), ${ops})`);
const OPS = (op, f = {}) => `jsonb_build_array(jsonb_build_object('op', '${op}'${Object.entries(f).map(([a, b]) => `, '${a}', ${b}`).join('')}))`;
const SH = (name, pass) => `(select jsonb_build_array(jsonb_build_object('op', 'room_share', 'name', ${L(NB + name)}, 'pass', ${L(pass)}, 'url_token', q.t, 'url_token_hash', encode(sha256(convert_to(q.t, 'UTF8')), 'hex'))) from (select md5(random()::text) t) q)`;
const FC = (k) => `(select fail_count from mahjong.rooms where id = ${ID(k)})`;
const LK = (k) => `(select coalesce(locked_until > now(), false) from mahjong.rooms where id = ${ID(k)})`;
const RV = (k) => `(select read_ver from mahjong.rooms where id = ${ID(k)})`;
const NROW = (k) => `(select count(*)::int from mahjong.room_near where room_id = ${ID(k)})`;
const LOCK = (k) => `update mahjong.rooms set fail_count = 0, locked_until = now() + interval '15 minutes' where id = ${ID(k)};`;
const UNLOCK = (k) => `update mahjong.rooms set fail_count = 0, locked_until = null where id = ${ID(k)};`;
const UF = (i) => `(select coalesce(sum(count), 0)::int from mahjong.limits where kind = 'join:ufail1d' and key = us[${i}]::text)`;
const NF = (i, name) => `(select coalesce(sum(count), 0)::int from mahjong.limits where kind = 'join:nfail1h' and key = mahjong_private.mj_name_key(${L(NB + name)}) || ':' || us[${i}]::text)`;
/* 何人かの数え（ZZ の後から） */
const CNT = (key, ks, us2 = []) => V(key, `jsonb_build_object(${[...ks.map((k) => `'${k}', ${FC(k)}, '${k}L', ${LK(k)}`), ...us2.map(([i, nm]) => `'uf${i}', ${UF(i)}, 'nf${i}', ${NF(i, nm)}`)].join(', ')})`);

const body = () => `
  for i in 1..${N_U} loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u;
  insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  update mahjong.accounts set display_name = ${L(OWNER_NAME)}, name_key = ${L(OWNER_NAME)} where user_id = us[1];
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, ${N_U}) k;
  ${ZZ}
  /* ── 一覧 ── */
  ${MK('A', 1, '近A', '1234')}
  ${V('rvA0', RV('A'))}
  ${SET('setA', 'A', pos('A'))}
  ${V('rvA1', RV('A'))}
  ${SET('setA2', 'A', pos('A'))}
  ${V('rvA2', RV('A'))}
  ${MK('B', 1, '遠B', '1234')} ${SET('setB', 'B', pos('B'))}
  ${MK('L1', 1, '経L1', '1234')} ${SET('setL1', 'L1', pos('L1'))}
  ${MK('L2', 1, '経L2', '1234')} ${SET('setL2', 'L2', pos('L2'))}
  ${MK('C', 1, '閉C', '1234')} ${SET('setC', 'C', pos('C'))}
  ${asWho(1)} ${WR('closeC', 'C', OPS('room_close'))}
  ${V('nrC', NROW('C'))}
  ${MK('D', 1, '消D', '1234')} ${SET('setD', 'D', pos('D'))}
  ${asWho(1)} ${WR('delD', 'D', OPS('room_delete'))}
  ${V('nrD', NROW('D'))}
  ${MK('E', 1, null, null)}
  ${asWho(1)} ${WR('shE', 'E', SH('共E', '5678'))}
  ${V('fsE', `(select from_share from mahjong.rooms where id = ${ID('E')})`)}
  ${SET('setE', 'E', pos('E'))}
  ${MK('F', 1, '普F', '1234')} ${SET('setF', 'F', pos('F'))}
  insert into mahjong.leagues (room_id, name, rule_set_id, rule_version, owner_user_id, voided, ended_at, created_at)
    select x.id, 'L後', x.rule_set_id, x.rule_version, us[1], false, null, now() from mahjong.rooms x where x.id = ${ID('F')};
  ${SET('setF2nd', 'F', pos('F'))}
  ${MK('F2', 1, '取F2', '1234')}
  insert into mahjong.leagues (room_id, name, rule_set_id, rule_version, owner_user_id, voided, ended_at, created_at)
    select x.id, 'L取消', x.rule_set_id, x.rule_version, us[1], true, null, now() from mahjong.rooms x where x.id = ${ID('F2')};
  ${SET('setF2', 'F2', pos('F2'))}
  ${MK('G', 1, '隠G abcde', '1234')}
  update mahjong.rooms set url_token = 'abcde' || repeat('0', 27) where id = ${ID('G')};
  ${SET('setG', 'G', pos('G'))}
  insert into mahjong.room_near (room_id, lat, lng, set_by) values (${ID('G')}, ${pos('G')}, us[1]);
  ${MK('S', 1, null, null)}
  ${SET('setS', 'S', pos('A'))}
  ${asWho(2)} ${JP('j2A', 'A', '1234')}
  insert into mahjong.room_bans (room_id, user_id) values (${ID('A')}, us[4]);
  ${asWho(3)} ${NEAR('n3')}
  ${asWho(2)} ${NEAR('n2')}
  ${asWho(4)} ${NEAR('n4')}
  ${asWho(1)} ${NEAR('n1')}
  ${asWho(3)} ${NEAR('nbad', 91, 0)}
  ${asWho(3)} ${T('j3E', `public.mj_room_join('pass', (select (x->>'room_no') from jsonb_array_elements(res->'n3'->'rooms') x where x->>'name' = ${L(NB + '共E')}), null, '5678')`)}
  /* 役 */
  ${asWho(2)} ${SET('set2', 'A', pos('A'))} ${OFF('off2', 'A')}
  ${asWho(5)} ${SET('set5', 'A', pos('A'))} ${OFF('off5', 'A')}
  ${V('nrA_mid', NROW('A'))}
  ${asWho(2)} ${T('rd2a', `public.mj_read(${ID('A')}, 'room', '{}'::jsonb)`)}
  ${V('rvA3', RV('A'))}
  ${asWho(1)} ${OFF('offA', 'A')}
  ${V('rvA4', RV('A'))}
  ${asWho(1)} ${OFF('offA2', 'A')}
  ${V('rvA5', RV('A'))}
  ${asWho(2)} ${T('rd2b', `public.mj_read(${ID('A')}, 'room', '{}'::jsonb)`)}
  /* 上限（自分の分だけ） */
  insert into mahjong.limits (kind, key, window_start, count) values ('near:set1h', us[1]::text, date_trunc('hour', now()), 30), ('near:get1h', us[5]::text, date_trunc('hour', now()), 60) on conflict (kind, key, window_start) do update set count = excluded.count;
  ${asWho(1)} ${SET('setcap', 'B', pos('B'))}
  ${asWho(5)} ${NEAR('n5cap')}
  ${asWho(6)} ${NEAR('n6')}
  ${ZZ}
  /* ── 数え（名 対R・近くに出す R・出していない Q） ── */
  ${MK('R', 1, '対R', '1111')} ${SET('setR', 'R', pos('R'))}
  ${asWho(7)} ${JP('j7R', 'R', '1111')}
  ${UNLOCK('R')} ${ZZ}
  ${MK('Q', 1, '対R', '2222')}
  ${CNT('c_mkQ', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  ${MK('Cdup', 2, '対R', '1111')}
  ${CNT('c_mkdup', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  /* way pass の5回 */
  ${[1, 2, 3, 4, 5].map((n) => `${asWho(3)} ${JP('wp' + n, 'R', '9999')} ${CNT('c_wp' + n, ['R'])} delete from mahjong.limits where kind in ('join:ufail1d', 'join:nfail1h');`).join('\n  ')}
  ${asWho(3)} ${JP('wp6', 'R', '1111')}
  ${UNLOCK('R')} ${ZZ}
  /* way name の外れ（R だけ近く・Q も同名＝Q も比べて外れ・R に1つ） */
  ${asWho(3)} ${JN('wn1', '対R', '9999')}
  ${CNT('c_wn1', ['R', 'Q'])}
  ${UNLOCK('R')} ${ZZ}
  /* 止め中：正しいパス＝locked・Q を比べた（外れ）＝人の数えは増える */
  ${LOCK('R')}
  ${asWho(3)} ${JN('wn2', '対R', '1111')}
  ${CNT('c_wn2', ['R'], [[3, '対R']])}
  ${ZZ}
  ${asWho(3)} ${JN('wn3', '対R', '2222')}
  ${CNT('c_wn3', ['R'])}
  ${asWho(7)} ${JN('wn4', '対R', '1111')}
  /* 作る・共有の止め中＝busy（当たりも外れも） */
  ${ZZ}
  ${MK('Cb1', 4, '対R', '1111')} ${MK('Cb2', 4, '対R', '7777')}
  ${CNT('c_cb', ['R'])}
  ${MK('S1', 4, null, null)} ${asWho(4)} ${WR('sh_lock', 'S1', SH('対R', '1111'))}
  ${CNT('c_shlock', ['R'])}
  /* secret の止め中：Q（自分の部屋でない近くの R が止め）＝busy・R 自身は busy にならない（下でする） */
  ${asWho(1)} ${WR('se_lock', 'Q', OPS('room_secret', { pass: L('3333'), url_token_hash: URLH }))}
  ${UNLOCK('R')} ${ZZ}
  /* 止めでない：共有の dup（塊が戻る）でも R は+1・別のパスの共有も+1・名の違う共有は数えない */
  ${MK('S2', 4, null, null)} ${asWho(4)} ${WR('sh_dup', 'S2', SH('対R', '1111'))}
  ${CNT('c_shdup', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  ${MK('S3', 4, null, null)} ${asWho(4)} ${WR('sh_ok', 'S3', SH('対R', '4444'))}
  ${CNT('c_shok', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  ${MK('S4', 4, null, null)} ${asWho(4)} ${WR('sh_other', 'S4', SH('対R 12:00', '1111'))}
  ${CNT('c_shother', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  ${asWho(1)} ${WR('se_dup', 'Q', OPS('room_secret', { pass: L('1111'), url_token_hash: URLH }))}
  ${CNT('c_sedup', ['R'])}
  ${UNLOCK('R')} ${ZZ}
  /* 全部止め：R だけの名（対T） */
  ${MK('T1', 1, '対T', '1212')} ${SET('setT1', 'T1', pos('R'))} ${UNLOCK('T1')} ${ZZ}
  ${LOCK('T1')}
  ${asWho(5)} ${JN('wt1', '対T', '1212')}
  ${CNT('c_wt1', ['T1'], [[5, '対T']])}
  ${UNLOCK('T1')} ${ZZ}
  /* R1 止め・R2 近く：外すと R2 が数える */
  ${MK('R2', 1, '対R', '5656')} ${SET('setR2', 'R2', pos('R2'))}
  ${UNLOCK('R')} ${UNLOCK('R2')} ${ZZ}
  ${LOCK('R')}
  ${asWho(5)} ${JN('wr2', '対R', '9999')}
  ${CNT('c_wr2', ['R', 'R2'], [[5, '対R']])}
  ${UNLOCK('R')} ${UNLOCK('R2')} ${ZZ}
  /* Q に当たって入る＝外れた R・R2 を数える */
  ${asWho(6)} ${JN('wq', '対R', '2222')}
  ${CNT('c_wq', ['R', 'R2'])}
  ${UNLOCK('R')} ${UNLOCK('R2')} ${ZZ}
  /* ambiguous：Q2 を Q と同じパスにする（段C前の同じ組）＝外れた R・R2 を数える */
  ${MK('Q2', 1, '対R', '8989')}
  update mahjong.rooms set pass_hash = (select pass_hash from mahjong.rooms where id = ${ID('Q')}) where id = ${ID('Q2')};
  ${UNLOCK('R')} ${UNLOCK('R2')} ${ZZ}
  ${asWho(8)} ${JN('wamb', '対R', '2222')}
  ${CNT('c_wamb', ['R', 'R2'])}
  ${UNLOCK('R')} ${UNLOCK('R2')} ${ZZ}
  /* 近くに出していない名は今と同じ */
  ${MK('PL', 1, '平P', '1313')} ${ZZ}
  ${asWho(3)} ${JN('wpl', '平P', '9999')}
  ${CNT('c_wpl', ['PL'])}
  /* secret は自分の部屋の止めで busy にならない */
  ${ZZ} ${LOCK('R')}
  ${asWho(1)} ${WR('se_self', 'R', OPS('room_secret', { pass: L('1010'), url_token_hash: URLH }))}
  ${V('end_rooms', `(select count(*)::int from mahjong.rooms where name like '${NB}%')`)}
`;

const mkSql = (prefix = '') => `do ${q('nr')} declare res jsonb := '{}'; r jsonb; ids jsonb := '{}'; us uuid[] := '{}'; ss uuid[] := '{}'; i int; fd text; fd2 text;
begin
  ${prefix}
  ${body()}
  raise exception 'MJRESULT%', res::text;
end ${q('nr')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 1200) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}
const J = (x) => JSON.stringify(x);

function check(o) {
  const out = [];
  const ok = (n, c, info) => out.push([n, !!c, info === undefined ? '' : (typeof info === 'string' ? info : J(info))]);
  const isOk = (x) => x && x.ok === true;
  const err = (x) => x && (x.err || (x.raised ? 'raised:' + x.raised : null));
  const names = (x) => ((x && x.rooms) || []).map((r) => r.name);
  const has = (x, k) => names(x).includes(NB + k);
  const nm = { A: '近A', B: '遠B', L1: '経L1', L2: '経L2', C: '閉C', D: '消D', E: '共E', F: '普F', F2: '取F2', G: '隠G abcde' };
  const H = (k) => has(o.n3, nm[k]);
  const c = (k) => o[k] || {};

  const mk = Object.keys(o).filter((k) => k.startsWith('mk_'));
  const mkBad = mk.filter((k) => !isOk(o[k]) && !['mk_Cdup', 'mk_Cb1', 'mk_Cb2'].includes(k));
  ok('前置き：作った部屋は全部 ok（作るの試し3つは除く）', mkBad.length === 0, mkBad.map((k) => k + ':' + J(o[k])).join(' '));
  ok('距離の前提：A 144m・L1 141m は 150 内・B 156m・L2 157m は外', DIST.A < 150 && DIST.L1 < 150 && DIST.B > 150 && DIST.L2 > 150, J(DIST));
  ok('set：A・B・L1・L2・C・D・E（from_share）・F2（取り消したリーグだけ）は ok', ['setA', 'setB', 'setL1', 'setL2', 'setC', 'setD', 'setE', 'setF', 'setF2'].every((k) => isOk(o[k])),
    ['setA', 'setB', 'setL1', 'setL2', 'setC', 'setD', 'setE', 'setF', 'setF2'].filter((k) => !isOk(o[k])).map((k) => k + ':' + J(o[k])).join(' '));
  ok('E は solo→共有（from_share）', o.shE && o.shE.ok === true && o.fsE === true, J({ sh: o.shE, fs: o.fsE }));
  ok('set（新しい行）で read_ver +1・返しの v が同じ／上書きでは上がらない', o.rvA1 === o.rvA0 + 1 && o.setA.v === o.rvA1 && o.rvA2 === o.rvA1 && isOk(o.setA2) && o.setA2.v === o.rvA2, J({ r0: o.rvA0, r1: o.rvA1, r2: o.rvA2, v: o.setA && o.setA.v }));
  ok('リーグを後から付けた部屋は set が bad league', err(o.setF2nd) === 'bad' && o.setF2nd.what === 'league', o.setF2nd);
  ok('隠れたリーグの名の形は set が bad league', err(o.setG) === 'bad' && o.setG.what === 'league', o.setG);
  ok('solo は set が bad kind', err(o.setS) === 'bad' && o.setS.what === 'kind', o.setS);
  ok('一覧（人3）：A 144m・L1 141m・E・F2 は出る', isOk(o.n3) && H('A') && H('L1') && H('E') && H('F2'), names(o.n3));
  ok('一覧：B 156m（緯度）・L2 157m（経度）は出ない', !H('B') && !H('L2'), names(o.n3));
  ok('閉じた C・消した D は行が消えて出ない', o.nrC === 0 && o.nrD === 0 && !H('C') && !H('D') && isOk(o.closeC) && isOk(o.delD), J({ c: o.nrC, d: o.nrD, cl: o.closeC, de: o.delD }));
  ok('リーグを付けた F・隠れた名の G は行が在っても出ない', !H('F') && !H('G'), names(o.n3));
  ok('近い順（L1 141m が A 144m より前）・5件まで', names(o.n3).indexOf(NB + nm.L1) < names(o.n3).indexOf(NB + nm.A) && names(o.n3).length <= 5, names(o.n3));
  const keysOk = ((o.n3 && o.n3.rooms) || []).every((x) => J(Object.keys(x).sort()) === J(['name', 'owner_name', 'room_no']));
  ok('返す鍵は room_no・name・owner_name だけ（座標・room_id を返さない）', keysOk && o.n3.rooms.length > 0 && Object.keys(o.n3).sort().join() === 'ok,rooms', J(o.n3 && o.n3.rooms && o.n3.rooms[0]));
  ok('owner_name は持ち主の名乗った名', ((o.n3 && o.n3.rooms) || []).every((x) => x.owner_name === OWNER_NAME), J(o.n3 && o.n3.rooms && o.n3.rooms.map((x) => x.owner_name)));
  ok('入っている人2には A が出ない（E は出る）', isOk(o.j2A) && isOk(o.n2) && !has(o.n2, nm.A) && has(o.n2, nm.E), J({ j: o.j2A, n: names(o.n2) }));
  ok('ban の人4には A が出ない', isOk(o.n4) && !has(o.n4, nm.A) && has(o.n4, nm.E), names(o.n4));
  ok('持ち主1には自分の部屋が出ない', isOk(o.n1) && names(o.n1).filter((x) => x.startsWith(NB)).length === 0, names(o.n1));
  ok('場所が範囲の外は bad pos', err(o.nbad) === 'bad' && o.nbad.what === 'pos', o.nbad);
  ok('一覧の番号と共有のパスで入れる（way pass）', isOk(o.j3E), o.j3E);
  ok('入っているだけの人（nyu）の set/off は mj_role', err(o.set2) === 'mj_role' && err(o.off2) === 'mj_role', J([o.set2, o.off2]));
  ok('入っていない人の set/off は gone（部屋が在るかも言わない）', err(o.set5) === 'gone' && err(o.off5) === 'gone' && o.nrA_mid === 1, J([o.set5, o.off5, o.nrA_mid]));
  ok('mj_read の near：出している時 true', o.rd2a && o.rd2a.ok !== false && o.rd2a.room && o.rd2a.room.near === true, J(o.rd2a && o.rd2a.room ? { near: o.rd2a.room.near } : o.rd2a).slice(0, 300));
  ok('off（行を消した）で read_ver +1・v が同じ／2回目の off は上がらない', isOk(o.offA) && o.rvA4 === o.rvA3 + 1 && o.offA.v === o.rvA4 && isOk(o.offA2) && o.rvA5 === o.rvA4, J({ r3: o.rvA3, r4: o.rvA4, r5: o.rvA5 }));
  ok('mj_read の near：off の後は false（2台目が読み直す版）', o.rd2b && o.rd2b.room && o.rd2b.room.near === false, J(o.rd2b && o.rd2b.room ? { near: o.rd2b.room.near } : o.rd2b).slice(0, 300));
  ok('上限：set 30/時・near 60/時に着いた人は busy user', err(o.setcap) === 'busy' && o.setcap.what === 'user' && err(o.n5cap) === 'busy' && o.n5cap.what === 'user', J([o.setcap, o.n5cap]));
  ok('上限は自分の分だけ（人6の一覧は出る）', isOk(o.n6) && has(o.n6, nm.E), o.n6);

  ok('作る：近くの R と同じ名で別のパス（Q）＝作れて R が+1', isOk(o.mk_Q) && c('c_mkQ').R === 1, J({ mk: o.mk_Q, c: o.c_mkQ }));
  ok('作る：R と同じ名とパス（当たり）＝作れず R が+1', !isOk(o.mk_Cdup) && c('c_mkdup').R === 1, J({ mk: o.mk_Cdup, c: o.c_mkdup }));
  ok('way pass：外れ4回まで数え・5回目で15分止め・止めの間は正しいパスも locked',
    [1, 2, 3, 4].every((n) => err(o['wp' + n]) === 'wrong' && c('c_wp' + n).R === n) && c('c_wp5').RL === true && err(o.wp6) === 'locked',
    J([1, 2, 3, 4, 5].map((n) => [err(o['wp' + n]), c('c_wp' + n)]).concat([err(o.wp6)])));
  ok('way name（別の垢）の外れ＝近くの R に1つ（二重に足さない）・出していない Q は数えない', err(o.wn1) === 'wrong' && c('c_wn1').R === 1 && c('c_wn1').Q === 0, J({ r: o.wn1, c: o.c_wn1 }));
  ok('止め中の R＋出していない同名 Q：正しい R のパス＝locked と until・Q を比べて外れた＝nfail/ufail1d が増える・R は数えない',
    err(o.wn2) === 'locked' && !!o.wn2.until && c('c_wn2').uf3 === 1 && c('c_wn2').nf3 === 1 && c('c_wn2').R === 0, J({ r: o.wn2, c: o.c_wn2 }));
  ok('止め中でも出していない同名の Q には入れる', isOk(o.wn3) && c('c_wn3').R === 0, J({ r: o.wn3, c: o.c_wn3 }));
  ok('入っている人は止め中の R に入れる', isOk(o.wn4), o.wn4);
  ok('止め中：作るは当たりも外れも busy・R は数えない', err(o.mk_Cb1) === 'busy' && err(o.mk_Cb2) === 'busy' && J(o.mk_Cb1) === J(o.mk_Cb2) && c('c_cb').R === 0, J([o.mk_Cb1, o.mk_Cb2, o.c_cb]));
  ok('止め中：共有は busy name・R は数えない', err(o.sh_lock) === 'busy' && o.sh_lock.what === 'name' && c('c_shlock').R === 0, J([o.sh_lock, o.c_shlock]));
  ok('止め中：同名の Q の secret は busy name（近くの R が止め）', err(o.se_lock) === 'busy' && o.se_lock.what === 'name', o.se_lock);
  ok('共有の dup（塊が戻る）でも R が+1（塊の外に残る）', err(o.sh_dup) === 'dup' && c('c_shdup').R === 1, J([o.sh_dup, o.c_shdup]));
  ok('共有で別のパス＝共有できて R が+1', isOk(o.sh_ok) && c('c_shok').R === 1, J([o.sh_ok, o.c_shok]));
  ok('名の違う共有（同じ分の普通の共有）は R を数えない', isOk(o.sh_other) && c('c_shother').R === 0, J([o.sh_other, o.c_shother]));
  ok('secret の dup（Q→R のパス）でも R が+1', err(o.se_dup) === 'dup' && c('c_sedup').R === 1, J([o.se_dup, o.c_sedup]));
  ok('同名の候補が全部止め中＝locked・nfail/ufail1d は増えない', err(o.wt1) === 'locked' && c('c_wt1').uf5 === 0 && c('c_wt1').nf5 === 0 && c('c_wt1').T1 === 0, J([o.wt1, o.c_wt1]));
  ok('止め中の R を盾に近くの R2 を外す＝locked でも R2 が+1・人の数えも増える', err(o.wr2) === 'locked' && c('c_wr2').R2 === 1 && c('c_wr2').R === 0 && c('c_wr2').uf5 === 1, J([o.wr2, o.c_wr2]));
  ok('Q に当たって入る時も外れた近くの R・R2 を+1', isOk(o.wq) && c('c_wq').R === 1 && c('c_wq').R2 === 1, J([o.wq, o.c_wq]));
  ok('ambiguous でも外れた近くの R・R2 を+1', err(o.wamb) === 'ambiguous' && c('c_wamb').R === 1 && c('c_wamb').R2 === 1, J([o.wamb, o.c_wamb]));
  ok('近くに出していない名の way name は今と同じ（wrong・fail_count 0）', err(o.wpl) === 'wrong' && c('c_wpl').PL === 0, J([o.wpl, o.c_wpl]));
  ok('secret は自分の部屋（R）の止めでは busy にならない', isOk(o.se_self), o.se_self);
  return out;
}

const brk = (fn, from, to) => `fd := pg_get_functiondef('${fn}'::regprocedure); fd2 := replace(fd, ${q('a')}${from}${q('a')}, ${q('b')}${to}${q('b')});
  if fd2 = fd then raise exception 'waza の字が見つからない %', ${L(from.slice(0, 40))}; end if; execute fd2;`;
const FJ = 'public.mj_room_join(text, text, text, text, text)', FN = 'public.mj_near(numeric, numeric)', FW = 'public.mj_write(uuid, uuid, jsonb)';
const FB = 'mahjong_private.mj_pair_bf(text, text, uuid, jsonb, uuid, text, boolean, uuid[])';
const FC_ = 'public.mj_room_create(uuid, text, text, jsonb, jsonb)', FO = 'mahjong_private.mj_w_op(uuid, uuid, text, uuid, int, jsonb)';
const WZ = [
  ['WN1 way name の外れを近くの部屋に数えない', brk(FJ, 'elsif cand.nr then\n          v_nmiss := v_nmiss || cand.id;', 'elsif false then'), ['way name（別の垢）', '止め中の R を盾に', 'Q に当たって']],
  ['WN2 止め中の近くの部屋も比べる', brk(FJ, 'if cand.nr and cand.locked_until is not null and cand.locked_until > pg_catalog.now() and not cand.mem then', 'if false then'), ['止め中の R＋', '同名の候補が全部']],
  ['WN3 150m → 160m', brk(FN, 'z.d <= 150', 'z.d <= 160'), ['一覧：B']],
  ['WN4 一覧がリーグを見ない', brk(FN, 'and not exists (select 1 from mahjong.leagues l where l.room_id = r.id and not l.voided)', ''), ['リーグを付けた F']],
  ['WN5 共有・secret の止め中を busy にしない（外の門と mj_pair_bf の門の2か所＝片方だけでは同じ busy が返る）', brk(FW, 'x.id = any(v_cnear) and x.locked_until is not null', 'false and x.locked_until is not null') + brk(FB, 'if exists (select 1 from mahjong.rooms r where r.id = any(v_near) and r.locked_until is not null', 'if false and exists (select 1 from mahjong.rooms r where r.id = any(v_near) and r.locked_until is not null'), ['止め中：共有', '止め中：同名の Q の secret']],
  ['WN6 作るで近くの部屋を数えない', brk(FC_, 'v_cnear := mahjong_private.mj_near_fail(mahjong_private.mj_near_ids(v_nk, null), true);', "v_cnear := '{}'::uuid[];"), ['作る：近くの R と同じ名で別']],
  ['WN7 閉じても近くの行を消さない', brk(FO, 'delete from mahjong.room_near n where n.room_id = p_room;   -- NEARBY §3：終えると', '-- '), ['閉じた C']],
];

let pass = 0, fail = 0, exit = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 700) : '')); } };
const leftCheck = async () => {
  const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
    (select count(*)::int from mahjong.rooms where name like '${NB}%') as r,
    (select count(*)::int from mahjong.room_near n join mahjong.rooms x on x.id = n.room_id where x.name like '${NB}%') as n`))[0];
  say('倉庫に試しの人・部屋・近くの行が残っていない', lf.u === 0 && lf.r === 0 && lf.n === 0, J(lf));
};

if (!WAZA) {
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nnear: ${pass} passed, ${fail} failed`);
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
      const a = await runA(pre);
      if (a.err) { console.log(`  ✗ ${name}：塊が回らなかった ${a.err.slice(0, 300)}`); exit = 1; continue; }
      const Lr = check(a.out);
      const hit = wants.map((w) => Lr.find(([n, c]) => n.startsWith(w) && !c));
      if (hit.every(Boolean)) { red++; console.log(`  ✓ ${name} → 狙いが赤・赤は全部で ${Lr.filter(([, c]) => !c).length}`); }
      else { console.log(`  ✗ ${name} → 狙いが赤にならない（${wants.filter((_, i) => !hit[i]).join(' ／ ')}）`); exit = 1; }
    }
  }
  await leftCheck();
  console.log(`\nnear --waza: ${red}/${WZ.length} 狙いが赤になった`);
  process.exitCode = red === WZ.length && !exit ? 0 : 1;
}
