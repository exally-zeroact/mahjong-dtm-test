/* 4l（4l_sadame v1）：1人の読みの席（倉庫 mj_read は人ごとに同時4本・5本目はすぐ busy read_one）を踏まない並べ読み。
 * poolMap(items, fn, { max, waits, isSeatBusy, sleep }) → Promise<結果の配列（items と同じ順）>
 *   同時に走る fn は max 本まで（既定 3＝1本は同じ頁の合図の読みに空ける）。
 *   isSeatBusy(結果, item) が true（席が空いていない＝busy read_one だけ）の時だけ waits[k] 待って読み直す（3回まで）・それでも busy なら最後の返しのまま。
 *   busy read（1分の量の門）・read_slow・ほかの err は読み直さない（混みを隠さない）。fn が投げたら Promise.all と同じく落ちる。 */
export const POOL_MAX = 3;
export const POOL_WAITS = Object.freeze([300, 800, 1600]);
export const seatBusy = (r) => !!r && r.ok === false && r.err === 'busy' && r.what === 'read_one';

export function poolMap(items, fn, o = {}) {
  const max = o.max ?? POOL_MAX;
  const waits = o.waits ?? POOL_WAITS;
  const isSeatBusy = o.isSeatBusy || seatBusy;
  const sleep = o.sleep || ((ms) => new Promise((res) => setTimeout(res, ms)));
  const list = [...items];
  const out = new Array(list.length);
  let next = 0;
  async function one(i) {
    let r = await fn(list[i], i);
    for (let k = 0; k < waits.length && isSeatBusy(r, list[i]); k++) { await sleep(waits[k]); r = await fn(list[i], i); }
    out[i] = r;
  }
  async function lane() { while (next < list.length) { const i = next++; await one(i); } }
  const lanes = [];
  for (let k = 0; k < Math.min(max, list.length); k++) lanes.push(lane());
  return Promise.all(lanes).then(() => out);
}
