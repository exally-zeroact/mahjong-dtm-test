/* room-league.test.mjs — LGNOLID（12-13）：?league 無しで開いたリーグの部屋が、どのリーグの表を開くか（lib/room-league.mjs pickRoomLeague）
 * node tests/room-league.test.mjs ／ --self-test（lib の写しをわざと壊して赤になるか）
 * 期待は手で出した物（created_at は 03:00Z＝UTC でも日本でも同じ日）：
 *   K＝近藤（ふつうの名）：リーグでない日 12-07・Kリーグ 作った 12-10（控えの日 12-12）→ Kリーグ
 *   ふつうの日 12-13 が後 → null（リーグの後でふつうの対局を始めた）／同じ日 → リーグ
 *   控えが無く作った日 12-10 ＜ ふつう 12-11 → null・控えの日 12-12 が在る → リーグ・取り消した控えの日は数えない
 *   終えたリーグだけ・取り消したリーグだけ → null／ふつうの日が無い → 続いているリーグ
 *   続いているリーグが2つ → 新しい方（created_at・同じなら league_id の大きい方）
 *   隠れた部屋（「Kリーグ ab12c」・token ab12c…）→ 終えたリーグでも一番新しい取り消していない物・ふつうの日が後でもリーグ
 *   leagues 無し・空・形の悪い league_id → null／取り消したふつうの日は数えない */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'room-league.mjs');
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333';
const at = (d) => d + 'T03:00:00Z';
const lg = (id, d, x = {}) => ({ league_id: id, name: 'L', created_at: at(d), ...x });
const ss = (...ds) => ds.map((d, i) => (typeof d === 'string' ? { session_id: 's' + i, date: d } : { session_id: 's' + i, ...d }));
const K = { name: '近藤', token: 'ffffffffffffffffffffffffffffffff' };
const H = { name: 'Kリーグ ab12c', token: 'ab12c' + '0'.repeat(27) };
const days = (m) => (lid) => m[lid] || [];
const CASES = [
  ['近藤：ふつう 12-07・リーグ 12-10（控え 12-12）→ リーグ', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-07'), daysOf: days({ [A]: [{ date: '2026-12-12' }] }) }, A],
  ['ふつうの日 12-13 が後 → ふつう', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-07', '2026-12-13'), daysOf: days({ [A]: [{ date: '2026-12-12' }] }) }, null],
  ['同じ日 → リーグ', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-12'), daysOf: days({ [A]: [{ date: '2026-12-12' }] }) }, A],
  ['控え無し・作った日 12-10 ＜ ふつう 12-11 → ふつう', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-11') }, null],
  ['控えの字の日 12-12 → リーグ', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-11'), daysOf: days({ [A]: ['2026-12-12'] }) }, A],
  ['取り消した控えの日は数えない', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss('2026-12-11'), daysOf: days({ [A]: [{ date: '2026-12-12', voided: true }] }) }, null],
  ['控えが投げる → 作った日だけ', { room: K, leagues: [lg(A, '2026-12-12')], sessions: ss('2026-12-11'), daysOf: () => { throw new Error('x'); } }, A],
  ['終えたリーグだけ → ふつう', { room: K, leagues: [lg(A, '2026-12-10', { ended_at: at('2026-12-12') })], sessions: [] }, null],
  ['取り消したリーグだけ → ふつう', { room: K, leagues: [lg(A, '2026-12-10', { voided: true })], sessions: [] }, null],
  ['ふつうの日が無い → リーグ', { room: K, leagues: [lg(A, '2026-12-01')], sessions: [] }, A],
  ['取り消したふつうの日は数えない', { room: K, leagues: [lg(A, '2026-12-10')], sessions: ss({ date: '2026-12-13', voided: true }) }, A],
  ['続く2つ → 新しい方', { room: K, leagues: [lg(B, '2026-12-11'), lg(A, '2026-12-05')], sessions: [] }, B],
  ['続く2つ（終えた方が新しい）→ 続く方', { room: K, leagues: [lg(A, '2026-12-05'), lg(B, '2026-12-11', { ended_at: at('2026-12-12') })], sessions: [] }, A],
  ['同じ時刻 → league_id の大きい方', { room: K, leagues: [lg(C, '2026-12-05'), lg(A, '2026-12-05')], sessions: [] }, C],
  ['隠れた部屋：終えたリーグでもリーグ・ふつうが後でも', { room: H, leagues: [lg(A, '2026-12-01', { ended_at: at('2026-12-02') })], sessions: ss('2026-12-13') }, A],
  ['隠れた部屋：取り消した物は除いて一番新しい', { room: H, leagues: [lg(A, '2026-12-01'), lg(B, '2026-12-09', { voided: true })], sessions: [] }, A],
  ['token の頭が違う「… 5字」はふつう扱い（ふつうが後）', { room: { name: 'Kリーグ ab12c', token: 'cccccc' + '0'.repeat(26) }, leagues: [lg(A, '2026-12-01')], sessions: ss('2026-12-13') }, null],
  ['leagues 無し → ふつう', { room: K, leagues: undefined, sessions: [] }, null],
  ['leagues 空 → ふつう', { room: K, leagues: [], sessions: [] }, null],
  ['形の悪い league_id → ふつう', { room: K, leagues: [lg('x', '2026-12-10')], sessions: [] }, null],
];
async function run(M, quiet) {
  let p = 0, f = 0;
  for (const [n, a, want] of CASES) {
    let got; try { got = M.pickRoomLeague(a); } catch (e) { got = 'throw:' + e.message; }
    if (got === want) { p++; if (!quiet) console.log('  ✓ ' + n); } else { f++; if (!quiet) console.log('  ✗ ' + n + ' — 期待 ' + want + ' ／ 出た ' + got); }
  }
  return { p, f };
}
const self = process.argv.includes('--self-test');
const L0 = await import(pathToFileURL(LIB).href);
if (!self) {
  const { p, f } = await run(L0, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
} else {
  const src = fs.readFileSync(LIB, 'utf8');
  const W = [
    ['取り消したリーグも数える', 'l.voided !== true);', 'true);'],
    ['終えたリーグも続くにする', 'live.filter((l) => !l.ended_at)', 'live.filter((l) => true)'],
    ['隠れた部屋を見ない', 'if (room && isHiddenName(room.name, room.token)) return top(live).league_id;', ''],
    ['控えの日を見ない', "try { ds = typeof daysOf === 'function' ? daysOf(lg.league_id) : []; } catch { ds = []; }", ''],
    ['取り消した控えの日も数える', "if (x && typeof x === 'object' && x.voided === true) continue; ", ''],
    ['取り消したふつうの日も数える', 'if (!s || s.voided === true) continue;', 'if (!s) continue;'],
    ['同じ日はふつう', 'return lgDay >= normal ? lg.league_id : null;', 'return lgDay > normal ? lg.league_id : null;'],
    ['ふつうの日が無い時もふつう', 'if (!normal) return lg.league_id;', 'if (!normal) return null;'],
    ['古い方を選ぶ', '(a && !newer(b, a) ? a : b)', '(a && newer(b, a) ? a : b)'],
  ];
  let p = 0, f = 0;
  console.log('[room-league --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    if (!src.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.room-league.waza.' + p + f + '.mjs');
    fs.writeFileSync(tmp, src.replace(from, to));
    try {
      const M = await import(pathToFileURL(tmp).href);
      if ((await run(M, true)).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
    } catch (e) { p++; console.log('  ✓ ' + n + '（投げた：' + String(e.message).slice(0, 60) + '）'); } finally { fs.unlinkSync(tmp); }
  }
  console.log('self-test ' + p + '/' + W.length);
  process.exit(f ? 1 : 0);
}
