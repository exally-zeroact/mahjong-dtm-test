/* tests/read-pool.test.mjs — 4l（4l_sadame v1）lib/read-pool.mjs の期待値
 * 使い方: node tests/read-pool.test.mjs  /  node tests/read-pool.test.mjs --self-test（lib をわざと壊して赤になるか） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'lib', 'read-pool.mjs');
const tick = () => new Promise((r) => setImmediate(r));
const BUSY1 = { ok: false, err: 'busy', what: 'read_one' };

async function run(L, quiet) {
  let p = 0, f = 0;
  const ok = (c, n) => { if (c) p++; else { f++; if (!quiet) console.log('  ✗ ' + n); } };
  const slept = []; const sleep = async (ms) => { slept.push(ms); await tick(); };
  // 1 順と同時の本数（10部屋＝倉庫の席4・既定 max 3）
  { let fly = 0, top = 0; const calls = [];
    const r = await L.poolMap([...Array(10).keys()], async (x) => { calls.push(x); fly++; top = Math.max(top, fly); for (let k = 0; k < (x % 3) + 1; k++) await tick(); fly--; return { ok: true, x }; }, { sleep });
    ok(r.length === 10 && r.every((v, i) => v.x === i), '結果は items の順');
    ok(top === 3, '同時は既定 3 本まで（実際 ' + top + '）');
    ok(calls.length === 10, '1部屋1回（' + calls.length + '）'); ok(L.POOL_MAX === 3, '既定 max 3'); }
  // 2 席が空かない（read_one）は待って読み直す→ ok
  { slept.length = 0; let n = 0;
    const r = await L.poolMap(['a'], async () => (++n < 3 ? BUSY1 : { ok: true }), { sleep });
    ok(r[0].ok === true && n === 3, 'read_one は読み直して ok（呼び ' + n + '）'); ok(slept.join() === '300,800', '待ちは 300,800（' + slept.join() + '）'); }
  // 3 読み直しは3回まで（呼び 4）→ busy のまま返す
  { slept.length = 0; let n = 0;
    const r = await L.poolMap(['a'], async () => { n++; return BUSY1; }, { sleep });
    ok(n === 4, '読み直しは3回まで（呼び ' + n + '）'); ok(r[0] === BUSY1, '最後の busy を返す'); ok(slept.join() === '300,800,1600', '待ちは 300,800,1600'); }
  // 4 量の門（busy read）・read_slow・ほかは読み直さない
  for (const e of [{ ok: false, err: 'busy', what: 'read' }, { ok: false, err: 'busy', what: 'read_slow' }, { ok: false, err: 'net' }, null]) {
    let n = 0; slept.length = 0;
    const r = await L.poolMap(['a'], async () => { n++; return e; }, { sleep });
    ok(n === 1 && slept.length === 0 && r[0] === e, '読み直さない ' + JSON.stringify(e));
  }
  // 5 isSeatBusy を替えられる（league の頁は readOne の字で見る）
  { let n = 0; const r = await L.poolMap(['a'], async () => (++n < 2 ? 'busy1' : 'ok'), { sleep, isSeatBusy: (v) => v === 'busy1' });
    ok(r[0] === 'ok' && n === 2, 'isSeatBusy を渡せる'); }
  { let n = 0; const seen = []; await L.poolMap(['r1'], async () => (++n < 2 ? 'busy' : 'ok'), { sleep, isSeatBusy: (v, it) => { seen.push(it); return v === 'busy' && it === 'r1'; } }); ok(n === 2 && seen[0] === 'r1', 'isSeatBusy に item が来る'); }
  // 6 空・max より少ない
  ok((await L.poolMap([], async () => 1, { sleep })).length === 0, '空は空');
  { let fly = 0, top = 0; await L.poolMap([1, 2], async () => { fly++; top = Math.max(top, fly); await tick(); fly--; }, { sleep, max: 3 }); ok(top === 2, '2件なら同時2'); }
  // 7 fn が投げたら落ちる（Promise.all と同じ）
  { let thrown = false; try { await L.poolMap([1], async () => { throw new Error('x'); }, { sleep }); } catch { thrown = true; } ok(thrown, '投げたら落ちる'); }
  ok(L.seatBusy(BUSY1) && !L.seatBusy({ ok: false, err: 'busy', what: 'read' }), 'seatBusy は read_one だけ');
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
    ['max を見ない（全部同時＝Promise.all と同じ）', 'k < Math.min(max, list.length)', 'k < list.length'],
    ['量の門 busy read も読み直す', "r.err === 'busy' && r.what === 'read_one'", "r.err === 'busy'"],
    ['読み直しの回数を数えない', 'k < waits.length && isSeatBusy(r, list[i])', 'isSeatBusy(r, list[i]) && k < 99'],
    ['既定 max を 4 にする', 'export const POOL_MAX = 3;', 'export const POOL_MAX = 4;'],
    ['順を崩す（返った順に積む）', 'out[i] = r;', 'out[out.filter(() => true).length] = r;'],
  ];
  let p = 0, f = 0, loose = 0;
  process.on('unhandledRejection', () => { loose++; });
  console.log('[read-pool --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    const s = src.replace(/\r\n/g, '\n');
    if (!s.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.read-pool.waza.' + p + f + '.mjs');
    fs.writeFileSync(tmp, s.replace(from, to));
    try { const M = await import(pathToFileURL(tmp).href); if ((await run(M, true)).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); } } finally { fs.unlinkSync(tmp); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f) + '（壊しの lib が受け取らなかった失敗 ' + loose + '）');
  process.exit(f ? 1 : 0);
}
