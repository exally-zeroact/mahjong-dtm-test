/* near.test.mjs — NEARBY（12-15・定め mahjong_nearby_sadame v3.6 §1 §2）：lib/near.mjs の端末側の小物
 * 期待値は定めの字と数（精度 >100m は送らない・小数4桁・許可の3状態・失敗の字）を手で書いた。
 * node tests/near.test.mjs            ＝本物の lib
 * node tests/near.test.mjs --self-test ＝lib の写しを壊して赤が出るかを見る（壊しが全部捕まれば緑）
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const LIB = fileURLToPath(new URL('../lib/near.mjs', import.meta.url));

async function run(mod, quiet) {
  const { permState, getPos, nearErr, ACC_MAX, HOME_GAP_MS } = mod;
  let ok = 0, ng = 0;
  const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) ok++; else { ng++; if (!quiet) console.log('赤', name, JSON.stringify(got), '期待', JSON.stringify(want)); } };
  const perm = (state, fail) => ({ permissions: { query: async (q) => { if (fail) throw new Error('x'); if (q.name !== 'geolocation') return { state: 'denied' }; return { state }; } } });
  const geo = (fn) => ({ geolocation: { getCurrentPosition: fn } });
  const at = (lat, lng, acc) => geo((ok2) => ok2({ coords: { latitude: lat, longitude: lng, accuracy: acc } }));

  eq('ACC_MAX は 100（§2）', ACC_MAX, 100);
  eq('HOME_GAP_MS は 60秒（§2）', HOME_GAP_MS, 60000);
  // 許可の3状態＋読めない
  eq('perm granted', await permState(perm('granted')), 'granted');
  eq('perm denied', await permState(perm('denied')), 'denied');
  eq('perm prompt', await permState(perm('prompt')), 'prompt');
  eq('perm 知らない字', await permState(perm('weird')), 'unknown');
  eq('perm query が落ちる', await permState(perm('granted', true)), 'unknown');
  eq('perm permissions 無し', await permState({}), 'unknown');
  eq('perm navigator 無し', await permState(null), 'unknown');
  // 場所：小数4桁・精度の門
  eq('pos 4桁に丸める', await getPos(at(35.681236, 139.767125, 20)), { ok: true, lat: 35.6812, lng: 139.7671 });
  eq('pos 負の座標も4桁', await getPos(at(-33.868819, 151.209295, 5)), { ok: true, lat: -33.8688, lng: 151.2093 });
  eq('pos 精度ちょうど100 は送る', (await getPos(at(35, 139, 100))).ok, true);
  eq('pos 精度 100.1 は送らない', await getPos(at(35, 139, 100.1)), { ok: false, err: 'fail' });
  eq('pos 精度 NaN は送らない', await getPos(at(35, 139, NaN)), { ok: false, err: 'fail' });
  eq('pos 緯度 NaN は送らない', await getPos(at(NaN, 139, 10)), { ok: false, err: 'fail' });
  eq('pos coords 無し', await getPos(geo((ok2) => ok2({}))), { ok: false, err: 'fail' });
  eq('pos 許可なし code1＝denied', await getPos(geo((_, e) => e({ code: 1 }))), { ok: false, err: 'denied' });
  eq('pos 時間切れ code3＝fail', await getPos(geo((_, e) => e({ code: 3 }))), { ok: false, err: 'fail' });
  eq('pos 取れない code2＝fail', await getPos(geo((_, e) => e({ code: 2 }))), { ok: false, err: 'fail' });
  eq('pos geolocation 無し', await getPos({}), { ok: false, err: 'fail' });
  eq('pos 呼びが投げる', await getPos(geo(() => { throw new Error('x'); })), { ok: false, err: 'fail' });
  let opt = null;
  await getPos(geo((ok2, _e, o) => { opt = o; ok2({ coords: { latitude: 1, longitude: 2, accuracy: 3 } }); }));
  eq('pos 高い精度で訊く', opt && opt.enableHighAccuracy, true);
  eq('pos 2回返しても初めの1回だけ', await getPos(geo((ok2, e) => { ok2({ coords: { latitude: 1, longitude: 2, accuracy: 3 } }); e({ code: 1 }); })), { ok: true, lat: 1, lng: 2 });
  // §1 失敗の字
  eq('字 denied', nearErr({ err: 'denied' }), '位置の使用が許可されていません。');
  eq('字 fail', nearErr({ err: 'fail' }), '場所が取れませんでした。もう一度押してください。');
  eq('字 busy（上限）', nearErr({ ok: false, err: 'busy', what: 'user' }), '少し待ってから押してください。');
  eq('字 表に無い＝null（errText へ）', nearErr({ err: 'gone' }), null);
  eq('字 bad league＝null（呼ぶ側が字を持つ）', nearErr({ err: 'bad', what: 'league' }), null);
  eq('字 null', nearErr(null), null);
  return { ok, ng };
}

const self = process.argv.includes('--self-test');
if (!self) {
  const { ok, ng } = await run(await import(pathToFileURL(LIB).href));
  console.log(`near ${ok}/${ng}`);
  process.exit(ng ? 1 : 0);
}
// 壊し：lib の写しを1か所ずつ壊して、どれも赤が出る事を見る
const src = readFileSync(LIB, 'utf8');
const BREAKS = [
  ['ACC_MAX を 150', 'export const ACC_MAX = 100;', 'export const ACC_MAX = 150;'],
  ['精度の門を >=', 'c.accuracy > ACC_MAX', 'c.accuracy >= ACC_MAX'],
  ['丸めを3桁', 'Math.round(x * 10000) / 10000', 'Math.round(x * 1000) / 1000'],
  ['code1 を fail', "e.code === 1 ? 'denied' : 'fail'", "e.code === 2 ? 'denied' : 'fail'"],
  ['prompt を落とす', "['granted', 'denied', 'prompt']", "['granted', 'denied']"],
  ['busy の字を消す', "if (e === 'busy')", "if (e === 'busyX')"],
  ['高い精度で訊かない', 'enableHighAccuracy: true', 'enableHighAccuracy: false'],
  ['NaN 精度を通す', '!Number.isFinite(c.accuracy) || ', ''],
];
const dir = mkdtempSync(join(tmpdir(), 'near-self-'));
let caught = 0, missed = 0;
for (const [name, a, b] of BREAKS) {
  if (!src.includes(a)) { missed++; console.log('壊せない（字が無い）', name); continue; }
  const f = join(dir, 'near-' + caught + '-' + missed + '.mjs');
  writeFileSync(f, src.replace(a, b));
  const { ng } = await run(await import(pathToFileURL(f).href), true);
  if (ng > 0) caught++; else { missed++; console.log('赤が出ない壊し', name); }
}
console.log(`near --self-test 捕まえた ${caught}/${BREAKS.length}`);
process.exit(missed ? 1 : 0);
