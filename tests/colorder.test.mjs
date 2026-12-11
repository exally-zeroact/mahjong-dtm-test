/*
 * COLORDER（colorder_sadame v1・司さん 12-11「抜けたやつが右端で入った人は（残ってる人の右）左詰めにできるん？」）：点の表の列・窓の並び colOrder の期待値（手で出した順）。
 *   最後の半荘に座った人が左（今の順・入った人は後ろ）→今の席の人→抜けた人は右端。値は変えない・list を足さない消さない
 * 使い方: node tests/colorder.test.mjs ／ node tests/colorder.test.mjs --self-test（lib の写しを壊して赤になるか）
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const LIB = process.env.COLORDER_LIB ? pathToFileURL(process.env.COLORDER_LIB).href : '../lib/room-state.mjs';
const { emptyState, applyOps, chainView, colOrder } = await import(LIB);
const { defaultRules } = await import('../lib/rules.mjs');

if (process.argv.includes('--self-test')) selfTest();
else run();

function run() {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const J = JSON.stringify;
  const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false };
  const must = (st, ops) => { const r = applyOps(st, ops, { direct: true }); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; };
  const NM = { a: 'つかさ', b: 'たかし', c: 'たかお', d: 'りゅうき', e: 'こっちゃん', f: 'けん' };
  let st = emptyState(); st.rules = R4;
  st = must(st, [
    ...Object.entries(NM).map(([m, name]) => ({ op: 'member_add', member_id: m, name })),
    { op: 'session_add', session_id: 's1', date: '2026-12-11', rate: 100 },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'd'] },
  ]);
  const ids = (xs) => xs.map((x) => x.member_id).join('');
  const cols = (v) => { const inP = new Set(v.people.map((x) => x.member_id)); return ids(colOrder(v, v.rows.some((r) => !r.voided) ? v.people.concat(v.seatPeople.filter((x) => !inP.has(x.member_id))) : v.people.slice())); };
  const HS = (id, seats, cells) => ({ op: 'hanchan_start', hanchan_id: id, table_id: 't1', seats, cells });

  // (0) 半荘0＝席の順（今の 4c と同じ）
  { const s0 = must(st, [{ op: 'table_seats', table_id: 't1', seats: ['c', 'a', 'd', 'b'] }]); const v = chainView(s0, 't1');
    ok('(0) 半荘0：窓の並び＝席の順 c a d b', ids(colOrder(v, v.seatPeople)) === 'cadb', ids(colOrder(v, v.seatPeople))); }

  const s1 = must(st, [HS('h1', ['a', 'b', 'c', 'd'], [40000, 30000, 20000, 10000])]);
  { const v = chainView(s1, 't1'); ok('(1) 1回だけ＝今まで通り a b c d', cols(v) === 'abcd', cols(v)); }

  // (2) 司さんの形：2回目に りゅうき(d) が抜け こっちゃん(e) が入る＝こっちゃんは たかお の右・りゅうきは右端
  const s2 = must(s1, [{ op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'e'] }, HS('h2', ['a', 'b', 'c', 'e'], [35000, 30000, 20000, 15000])]);
  { const v = chainView(s2, 't1');
    ok('(2a) 列＝つかさ たかし たかお こっちゃん りゅうき（a b c e d）', cols(v) === 'abced', cols(v));
    ok('(2b) 窓も同じ順', ids(colOrder(v, v.windows)) === 'abced', ids(colOrder(v, v.windows)));
    ok('(2c) 古い並び（初めて出た順）は a b c d e だった＝変わった所がある', ids(v.people) === 'abcde', ids(v.people)); }

  // (3) 3回目に たかお(c) も抜け けん(f) が入る（座る順は a e f b）＝残った人は今の順（a b e）・入った f はその後ろ・抜けた c d は右端（初めて出た順）
  const s3 = must(s2, [{ op: 'member_add', member_id: 'g', name: 'まさ' }, { op: 'table_seats', table_id: 't1', seats: ['a', 'e', 'f', 'b'] }, HS('h3', ['a', 'e', 'f', 'b'], [30000, 30000, 25000, 15000])]);
  { const v = chainView(s3, 't1');
    ok('(3a) 列＝a b e f c d', cols(v) === 'abefcd', cols(v));
    ok('(3b) 窓も a b e f c d', ids(colOrder(v, v.windows)) === 'abefcd', ids(colOrder(v, v.windows)));
    ok('(3c) 値は変えない（総計の pt は並べ替えの前と同じ人に同じ数）', colOrder(v, v.windows).every((w) => w === v.windows.find((x) => x.member_id === w.member_id)) && v.windows.every((w) => Number.isSafeInteger(w.pt10))); }

  // (4) 取り消した最後の半荘は見ない
  { const v = chainView(must(s2, [{ op: 'hanchan_void', hanchan_id: 'h2' }]), 't1');
    ok('(4) 2回目を取り消す＝1回目の人で並べる（りゅうき d は右端へ行かない）', cols(v).startsWith('abcd'), cols(v)); }

  // (5) 席に足した人（半荘まだ）は最後の半荘の人の後ろ・抜けた人の前
  { const v = chainView(must(s2, [{ op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'f'] }]), 't1');
    ok('(5) 列＝a b c e（最後の半荘）→ f（席だけ）→ d（抜けた）', cols(v) === 'abcefd', cols(v)); }

  // (6) list を足さない・消さない・知らない人は最後
  { const v = chainView(s3, 't1'); const L = [{ member_id: 'zz' }, ...v.windows]; const o = colOrder(v, L);
    ok('(6) 長さ同じ・知らない人は最後', o.length === L.length && o[o.length - 1].member_id === 'zz' && new Set(o).size === L.length, ids(o));
    ok('(6b) 空の list は空', colOrder(v, []).length === 0); }

  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}

// 壊し試験：lib の写しを壊して、この試験が赤になるか
function selfTest() {
  const src = readFileSync(join(here, '../lib/room-state.mjs'), 'utf8');
  const BREAKS = [
    ['最後の半荘の人を左にしない（組0 を作らない）', 'if (last) { const inL', 'if (false) { const inL'],
    ['組で並べない（今までの順のまま）', 'a[1][0] - b[1][0] || a[1][1] - b[1][1]', '0'],
    ['取り消した半荘も最後に数える', '.filter((r) => r && !r.voided && r.by', '.filter((r) => r && r.by'],
    ['席の人を組1 にしない', "for (const p of (v && Array.isArray(v.seatPeople) ? v.seatPeople : [])) put(p && p.member_id, 1);", ''],
  ];
  let red = 0;
  const dir = mkdtempSync(join(tmpdir(), 'colorder-'));
  try {
    for (const f of readdirSync(join(here, '../lib'))) if (f.endsWith('.mjs')) copyFileSync(join(here, '../lib', f), join(dir, f));
    for (const [name, a, b] of BREAKS) {
      if (src.split(a).length !== 2) { console.log('  ✗ 壊しの目当てが lib に1つでない：' + name); continue; }
      writeFileSync(join(dir, 'room-state.mjs'), src.replace(a, b));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, COLORDER_LIB: join(dir, 'room-state.mjs') }, encoding: 'utf8' });
      if (r.status !== 0) { red++; console.log('  ✓ 赤になった：' + name); } else console.log('  ✗ 緑のまま：' + name);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('\nself-test ' + red + '/' + BREAKS.length);
  console.log(red + ' passed, ' + (BREAKS.length - red) + ' failed'); // kensan の段の数え（ci-3tsu）が読む形
  process.exit(red === BREAKS.length ? 0 : 1);
}
