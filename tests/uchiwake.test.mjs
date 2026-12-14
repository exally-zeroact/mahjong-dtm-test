/*
 * CHIPUCHIWAKE（uchiwake_sadame v1.1・司さん 12-14「合計の下にポイントだけ・祝儀などだけ」）：札の hanBig（半荘の点だけ）と big−hanBig（祝儀など）の期待値（手で出した数）。
 *   ポイント＋祝儀など＝合計（big）がいつも同じ・鎖とリーグの日は big と同じ門（レートのある卓だけ／レートなしは pt10）
 * 使い方: node tests/uchiwake.test.mjs ／ node tests/uchiwake.test.mjs --self-test（lib の写しを壊して赤になるか）
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const LIB = process.env.UCHIWAKE_LIB ? pathToFileURL(process.env.UCHIWAKE_LIB).href : '../lib/room-state.mjs';
const { emptyState, applyOps, tableView, chainView, leagueDayWindows } = await import(LIB);
const { defaultRules } = await import('../lib/rules.mjs');

if (process.argv.includes('--self-test')) selfTest();
else run();

function run() {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const J = JSON.stringify;
  const clone = (x) => JSON.parse(J(x));
  // 返し＝持ち点 25000・ウマ0・rate 100＝(素点−25000)/10 円・チップ 1枚＝1.0pt（100円）・祝儀 1枚＝2.0pt（200円）
  const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false, chip_pt10: 10, shugi_pt10: 20 };
  const DIRECT = { direct: true, role: 'kan' };
  const must = (st, ops) => { const r = applyOps(st, ops, DIRECT); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; };
  const T1B = '00000000-0000-4000-8000-0000000000b1';
  const NM = { a: 'つかさ', b: 'たかし', c: 'りゅうき', d: 'たかお', e: 'こっちゃん', f: 'けん', g: 'まさ', h: 'じゅん', z: 'よし' };
  const W = (v, m) => v && v.windows.find((w) => w.member_id === m);
  // 札の3つ＝[合計, ポイント, 祝儀など]・ポイント＋祝儀など＝合計
  const tri = (v, m) => { const w = W(v, m); return w ? [w.big, w.hanBig, w.big - w.hanBig] : null; };
  const allSum = (v) => v.windows.every((w) => typeof w.hanBig === 'number' && w.hanBig + (w.big - w.hanBig) === w.big);
  const base = (rate) => {
    let st = emptyState(); st.rules = R4;
    return must(st, [
      ...Object.entries(NM).map(([m, name]) => ({ op: 'member_add', member_id: m, name })),
      { op: 'session_add', session_id: 's1', date: '2026-12-14', rate },
      { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
      { op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'd'] },
      // たかし +4,600・つかさ −1,600・りゅうき −1,450・たかお −1,550（rate 100）
      { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['a', 'b', 'c', 'd'], cells: [9000, 71000, 10500, 9500] },
    ]);
  };
  const ex = (t, m, kind, add) => ({ op: 'extra_add', table_id: t, member_id: m, kind, add });
  const extras = (t) => [ex(t, 'b', 'chip', 2), ex(t, 'a', 'chip', -2), ex(t, 'c', 'shugi', 1), ex(t, 'd', 'shugi', -1)];

  // (1) rate 100：チップ たかし +2・つかさ −2（1枚 100）、祝儀 りゅうき +1・たかお −1（1枚 200）
  {
    const v = tableView(must(base(100), extras('t1')), 't1');
    ok('(1a) たかし 合計 4,800＝ポイント 4,600＋祝儀など 200', J(tri(v, 'b')) === J([4800, 4600, 200]), J(tri(v, 'b')));
    ok('(1b) つかさ −1,800＝−1,600＋−200', J(tri(v, 'a')) === J([-1800, -1600, -200]), J(tri(v, 'a')));
    ok('(1c) りゅうき −1,250＝−1,450＋200・たかお −1,750＝−1,550＋−200', J(tri(v, 'c')) === J([-1250, -1450, 200]) && J(tri(v, 'd')) === J([-1750, -1550, -200]), J([tri(v, 'c'), tri(v, 'd')]));
    ok('(1d) 全員 ポイント＋祝儀など＝合計・ポイントの和0', allSum(v) && v.windows.reduce((a, w) => a + w.hanBig, 0) === 0);
  }
  // (2) rate 50＝半分
  {
    const v = tableView(must(base(50), extras('t1')), 't1');
    ok('(2) rate 50：たかし 2,400＝2,300＋100・りゅうき −625＝−725＋100', J(tri(v, 'b')) === J([2400, 2300, 100]) && J(tri(v, 'c')) === J([-625, -725, 100]), J([tri(v, 'b'), tri(v, 'c')]));
  }
  // (3) レートなし＝pt10（たかし 46.0pt＋チップ 2.0pt＝48.0pt）
  {
    const v = tableView(must(base(null), extras('t1')), 't1');
    ok('(3) レートなし：たかし 480＝460＋20（pt10）・りゅうき −125＝−145＋20', J(tri(v, 'b')) === J([480, 460, 20]) && J(tri(v, 'c')) === J([-125, -145, 20]) && W(v, 'b').unit === 'pt', J([tri(v, 'b'), tri(v, 'c')]));
  }
  // (4) 合わないチップ（extrasOk false）＝big は半荘の点だけ・祝儀など 0・dim
  {
    const v = tableView(must(base(100), [ex('t1', 'b', 'chip', 3), ex('t1', 'a', 'chip', -2)]), 't1');
    ok('(4) チップの合計 +1（合わない）：たかし 4,600＝4,600＋0・dim', J(tri(v, 'b')) === J([4600, 4600, 0]) && W(v, 'b').dim === true && v.extrasOk === false, J([tri(v, 'b'), v.extrasOk]));
  }
  // (5) 席に居るが半荘の無い人（hanBig 0）
  {
    const v = tableView(must(base(100), [{ op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'z'] }]), 't1');
    const wz = W(v, 'z');
    ok('(5) 半荘の無い よし：窓に居れば 0＝0＋0（居なければ画面の0の見せ窓）', !wz || J(tri(v, 'z')) === J([0, 0, 0]), J(wz));
  }
  // (6) 鎖：前の卓レートなし → 後の卓 rate 100（big はレートのある卓だけ＝ポイントもその卓だけ）
  {
    let st = must(base(100), [{ op: 'table_edit', table_id: 't1', rate_mode: 'none' }, ...extras('t1')]);
    st = must(st, [{ op: 'table_rules', table_id: 't1', new_table_id: T1B, rules: { ...R4, start_pts: 30000, return_pts: 30000 } }]);
    st = must(st, [{ op: 'table_edit', table_id: T1B, rate_mode: 'num', rate: 100 },
      // 持ち点・返し 30000：こっちゃんは居ない・たかし +2,000（50000）・つかさ 0・りゅうき −500・たかお −1,500
      { op: 'hanchan_start', hanchan_id: 'h2', table_id: T1B, seats: ['a', 'b', 'c', 'd'], cells: [30000, 50000, 25000, 15000] },
      ex(T1B, 'b', 'chip', 1), ex(T1B, 'd', 'chip', -1)]);
    const v = chainView(st, T1B);
    ok('(6a) 鎖（レートなし→100）：たかし 合計 2,100＝ポイント 2,000＋祝儀など 100（前の卓の pt を入れない）', J(tri(v, 'b')) === J([2100, 2000, 100]), J(tri(v, 'b')));
    ok('(6b) りゅうき −500＝−500＋0（前の卓の祝儀は入らない）・全員 和が合う', J(tri(v, 'c')) === J([-500, -500, 0]) && allSum(v), J(tri(v, 'c')));
    // 両方 rate 100
    let s2 = must(base(100), extras('t1'));
    s2 = must(s2, [{ op: 'table_rules', table_id: 't1', new_table_id: T1B, rules: { ...R4, start_pts: 30000, return_pts: 30000 } },
      { op: 'hanchan_start', hanchan_id: 'h2', table_id: T1B, seats: ['a', 'b', 'c', 'd'], cells: [30000, 50000, 25000, 15000] }]);
    const v2 = chainView(s2, T1B);
    ok('(6c) 鎖（100→100）：たかし 6,800＝6,600＋200・りゅうき −1,750＝−1,950＋200', J(tri(v2, 'b')) === J([6800, 6600, 200]) && J(tri(v2, 'c')) === J([-1750, -1950, 200]), J([tri(v2, 'b'), tri(v2, 'c')]));
    // 前 rate 100 → 後 レートなし＝pt10 の和（ポイントも全卓の pt10）
    let s3 = must(base(100), extras('t1'));
    s3 = must(s3, [{ op: 'table_rules', table_id: 't1', new_table_id: T1B, rules: { ...R4, start_pts: 30000, return_pts: 30000 } }]);
    s3 = must(s3, [{ op: 'table_edit', table_id: T1B, rate_mode: 'none' },
      { op: 'hanchan_start', hanchan_id: 'h2', table_id: T1B, seats: ['a', 'b', 'c', 'd'], cells: [30000, 50000, 25000, 15000] }]);
    const v3 = chainView(s3, T1B);
    ok('(6d) 鎖（100→レートなし）：たかし 680＝660＋20（pt10）', J(tri(v3, 'b')) === J([680, 660, 20]) && allSum(v3), J(tri(v3, 'b')));
  }
  // (7) リーグの日：卓1 rate 100・卓2 rate 50・卓3 レートなし（日の和は big と同じ門＝レートのある卓だけ）
  {
    const LGID = '11111111-2222-4333-8444-555555555555';
    let st = must(base(100), [
      { op: 'table_add', table_id: 't2', session_id: 's1', label: '卓2' },
      { op: 'table_add', table_id: 't3', session_id: 's1', label: '卓3' },
    ]);
    for (const t of st.tables) t.kai = 1;
    st.sessions[0].league_id = LGID;
    st = must(st, [
      { op: 'table_edit', table_id: 't2', rate_mode: 'num', rate: 50 },
      { op: 'table_edit', table_id: 't3', rate_mode: 'none' },
      { op: 'table_seats', table_id: 't2', seats: ['e', 'f', 'g', 'h'] },
      // 卓2（rate 50）：こっちゃん +6,000pt10…＝(85000−25000)/10×50/100＝+3,000
      { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't2', seats: ['e', 'f', 'g', 'h'], cells: [85000, 6000, 5000, 4000] },
      ex('t2', 'e', 'chip', 1), ex('t2', 'f', 'chip', -1),
      ...extras('t1'),
    ]);
    // 卓1 の2回戦（kai2）で こっちゃんが卓1 へ・たかしが卓3（レートなし）で打つ
    st = must(st, [{ op: 'table_next', table_id: 't1', kai: 2 }, { op: 'table_seats', table_id: 't1', seats: ['a', 'e', 'c', 'd'] },
      { op: 'hanchan_start', hanchan_id: 'h3', table_id: 't1', seats: ['a', 'e', 'c', 'd'], cells: [26000, 35000, 24000, 15000] },
      { op: 'table_seats', table_id: 't3', seats: ['b', 'f', 'g', 'h'] },
      { op: 'hanchan_start', hanchan_id: 'h4', table_id: 't3', seats: ['b', 'f', 'g', 'h'], cells: [45000, 25000, 20000, 10000] }]);
    const x = clone(st); for (const s of x.sessions) delete s.league_id;
    const d = leagueDayWindows(x, 't1');
    // こっちゃん：卓2 +3,000（ポイント）＋チップ1枚 50＝3,050 ／ 卓1 h3 +1,000 → 合計 4,050＝ポイント 4,000＋祝儀など 50
    ok('(7a) リーグの日 こっちゃん 4,050＝ポイント 4,000（卓1 +1,000・卓2 +3,000）＋祝儀など 50', J(tri(d, 'e')) === J([4050, 4000, 50]), J(tri(d, 'e')));
    // たかし：卓1 +4,600＋チップ 200・卓3（レートなし）は入れない＝4,800＝4,600＋200
    ok('(7b) たかし 4,800＝4,600＋200（レートなしの卓3 の pt を入れない）', J(tri(d, 'b')) === J([4800, 4600, 200]), J(tri(d, 'b')));
    ok('(7c) 日の全員 ポイント＋祝儀など＝合計・他の卓の人（other）にも hanBig', allSum(d) && d.windows.some((w) => w.other) && d.windows.filter((w) => w.other).every((w) => typeof w.hanBig === 'number'), J(d.windows.map((w) => [w.member_id, w.big, w.hanBig, !!w.other])));
  }
  // (8) 対局前の得点（mochiIn＝big に足す）は祝儀など・別の行（mochiSep）は入らない
  {
    const st = must(base(100), [{ op: 'extra_set', table_id: 't1', member_id: 'a', kind: 'mochi', value: 100, base_version: 0 }, { op: 'extra_set', table_id: 't1', member_id: 'b', kind: 'mochi', value: -100, base_version: 0 }, { op: 'mochi_rate', table_id: 't1', rate: 100, base_version: 1 }]);
    const v = tableView(st, 't1');
    ok('(8a) mochiIn：つかさ 合計＝−1,600＋対局前の得点 → 祝儀など＝mochiYen', W(v, 'a').mochiSep === false && W(v, 'a').hanBig === -1600 && W(v, 'a').big - W(v, 'a').hanBig === W(v, 'a').mochiYen && W(v, 'a').mochiYen !== 0, J(W(v, 'a')));
    const st2 = must(base(100), [{ op: 'extra_set', table_id: 't1', member_id: 'a', kind: 'mochi', value: 100, base_version: 0 }, { op: 'extra_set', table_id: 't1', member_id: 'b', kind: 'mochi', value: -100, base_version: 0 }]);
    const v2 = tableView(st2, 't1');
    ok('(8b) mochiSep：つかさ −1,600＝−1,600＋0（別の行は祝儀などに入らない）', W(v2, 'a').mochiSep === true && J(tri(v2, 'a')) === J([-1600, -1600, 0]), J(W(v2, 'a')));
  }

  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}

// 壊し試験：lib の写しを壊して、この試験が赤になるか
function selfTest() {
  const src = readFileSync(join(here, '../lib/room-state.mjs'), 'utf8');
  const BREAKS = [
    ['卓の hanBig に祝儀を混ぜる（pt10 から）', 'hanBig: toBig(total10[m]),', 'hanBig: toBig(pt10),'],
    ['鎖：レートなしの卓の hanBig も足す（門を big と違える）', "} else if (v.rate !== null) { big = addS(big, w.big); hanBig = addS(hanBig, w.hanBig); }\r\n    }\r\n    return { ...base, pt10, big, hanPt10: han, hanBig,", "} else { if (v.rate !== null) big = addS(big, w.big); hanBig = addS(hanBig, w.hanBig); }\r\n    }\r\n    return { ...base, pt10, big, hanPt10: han, hanBig,"],
    ['鎖：最後の卓の hanBig のまま（和にしない）', 'return { ...base, pt10, big, hanPt10: han, hanBig, dim: dim ||', 'return { ...base, pt10, big, hanPt10: han, dim: dim ||'],
    ['リーグの日：hanBig を日の和にしない', 'const out = { ...base, pt10, big, hanPt10: han, hanBig, dim };', 'const out = { ...base, pt10, big, hanPt10: han, dim };'],
    ['リーグの日：レートなしの卓も hanBig に足す', "} else if (v.rate !== null) { big = addS(big, w.big); hanBig = addS(hanBig, w.hanBig); }\r\n    }\r\n    const home", "} else { if (v.rate !== null) big = addS(big, w.big); hanBig = addS(hanBig, w.hanBig); }\r\n    }\r\n    const home"],
  ];
  let red = 0;
  const dir = mkdtempSync(join(tmpdir(), 'uchiwake-'));
  try {
    for (const f of readdirSync(join(here, '../lib'))) if (f.endsWith('.mjs')) copyFileSync(join(here, '../lib', f), join(dir, f));
    const nl = src.includes('\r\n') ? '\r\n' : '\n'; // 倉庫は LF・手元の作業木は CRLF（目当ての改行を合わせる）
    for (const [name, a0, b0] of BREAKS) {
      const a = a0.split('\r\n').join(nl), b = b0.split('\r\n').join(nl);
      if (src.split(a).length !== 2) { console.log('  ✗ 壊しの目当てが lib に1つでない：' + name); continue; }
      writeFileSync(join(dir, 'room-state.mjs'), src.replace(a, b));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, UCHIWAKE_LIB: join(dir, 'room-state.mjs') }, encoding: 'utf8' });
      if (r.status !== 0) { red++; console.log('  ✓ 赤になった：' + name); } else console.log('  ✗ 緑のまま：' + name);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('\nself-test ' + red + '/' + BREAKS.length);
  console.log(red + ' passed, ' + (BREAKS.length - red) + ' failed'); // kensan の段の数え（ci-3tsu）が読む形
  process.exit(red === BREAKS.length ? 0 : 1);
}
