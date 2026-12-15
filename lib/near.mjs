/* near.mjs — NEARBY（近くの対局［入る］・定め mahjong_nearby_sadame v3.6）の端末側の小物（1本だけ）
 * 場所は端末に置かない。精度 >100m は送らない（§2）。座標は倉庫の numeric(7,4) に合わせて小数4桁。
 * ブラウザだけで動く（navigator.geolocation）。node の試験は permState/getPos に偽の navigator を渡す。
 */
export const ACC_MAX = 100; // §2：精度 >100m は送らない
export const POS_MS = 10000; // 場所を待つ切り
export const HOME_GAP_MS = 60000; // §2：ホームの引きは前の引きから60秒は引き直さない

/* 'granted'｜'denied'｜'prompt'｜'unknown'（permissions.query が無い・落ちた） */
export async function permState(nav = globalThis.navigator) {
  try {
    if (!nav || !nav.permissions || !nav.permissions.query) return 'unknown';
    const s = await nav.permissions.query({ name: 'geolocation' });
    return s && ['granted', 'denied', 'prompt'].includes(s.state) ? s.state : 'unknown';
  } catch { return 'unknown'; }
}

const r4 = (x) => Math.round(x * 10000) / 10000;
/* {ok:true, lat, lng}｜{ok:false, err:'denied'|'fail'} */
export function getPos(nav = globalThis.navigator) {
  return new Promise((done) => {
    if (!nav || !nav.geolocation || !nav.geolocation.getCurrentPosition) { done({ ok: false, err: 'fail' }); return; }
    let end = false;
    const fin = (v) => { if (!end) { end = true; clearTimeout(t); done(v); } };
    const t = setTimeout(() => fin({ ok: false, err: 'fail' }), POS_MS + 2000); // 端末が返さない時も止める
    try {
      nav.geolocation.getCurrentPosition((p) => {
        const c = p && p.coords;
        if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || !Number.isFinite(c.accuracy) || c.accuracy > ACC_MAX) { fin({ ok: false, err: 'fail' }); return; }
        fin({ ok: true, lat: r4(c.latitude), lng: r4(c.longitude) });
      }, (e) => fin({ ok: false, err: e && e.code === 1 ? 'denied' : 'fail' }), { enableHighAccuracy: true, timeout: POS_MS, maximumAge: 30000 });
    } catch { fin({ ok: false, err: 'fail' }); }
  });
}

/* §1 失敗の字。null＝この表に無い（呼ぶ側が今の errText／relogin へ） */
export function nearErr(res) {
  const e = res && res.err;
  if (e === 'denied') return '位置の使用が許可されていません。';
  if (e === 'fail') return '場所が取れませんでした。もう一度押してください。';
  if (e === 'busy') return '少し待ってから押してください。';
  return null;
}
