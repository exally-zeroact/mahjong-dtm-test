/* sw.js — 麻雀〜do the math〜 の PWA（件3・設計 tataki/sw_sekkei_v1.md v3.3）
 * ============================================================================
 * ★VER と名簿は手で書かない★＝ node scripts/sw-assets.mjs --write が書く（tests/sw.test.mjs が引き直して突き合わせる）。
 * 芯＝★版を道に入れる（控えの中だけ）★：install で html の <script src> と <link rel="stylesheet" href> の名簿の道を
 *   /v/<VER>/<道> に書き換えて控えに入れる。import は全部相対なので、1つの画面の取りはその html の版の控えにしか行かない＝混ざらない。
 *   repo の html・js は1字も変えない（ネットで開く時は普通のウェブ）。a href・manifest・apple-touch-icon は触らない。
 * 控え：mj-<VER>（完了印 /__mj_done つきの物だけ使う）・mj-part（取りかけの続きの置き場・画面と activate が作る）・mj-tmp-<VER>-*（取りかけ）・mj-conf（supa-config.js の写し・mj-part が無い時の続きの置き場）。
 * ★install は続きの置き場を作らない★（swupd_sadame v1.3.1 §1：WebKit は落ちた install だけが触った控えを中身ごと捨て、名前だけ残して以後の put を黙って捨てる＝11-27 測った）。
 * 入れ替え：install で skipWaiting しない。画面の［入れ替える］で SKIP_WAITING が来た時だけ（js/sw-reg.js）。
 */
const VER = 'b60560ab4287';
const ASSETS = /*ASSETS-BEGIN*/[
  ['/css/app.css', 'c34914a219901b77948c1776e5a8f3c5a8f051af46cfc0cd32c85ddd08dd3555'],
  ['/css/gamen.css', '8fdf11129e3077c2b7212466c591266ca4bea75f1c2d98c70dda25b520babdcc'],
  ['/hayami.html', 'c7bc810ac6db0b854f1c390ed4eeaba37c95f4c4685d4ad8f50db8f36d598cc4'],
  ['/icons/apple-touch-icon.png', '21c5521d6542c0ba80efacadf3821ee9a56c499a008619075f75f6c6d9f56ff0'],
  ['/icons/icon-192.png', '5857277bafb6ddcbfa834336110ec15859121db6bc7371f4bab8021fc5b6dc6a'],
  ['/icons/icon-512.png', 'ff686a73f1bc0a7fb0c475cee7f023fa12b92b1f5d3796b5b66c8f9231f794f3'],
  ['/index.html', '8c377546a6d74fa3d8b248c58b0f147a4d07a101cbea62912e30fdd7969ce82d'],
  ['/js/appbar.mjs', '4175cd85be21cae594b958d6f7164f80adecc843b5e4af5b3bcc2131b4727583'],
  ['/js/env-badge.js', '30640dd937852a701454d15305038370525bb5d836156d910e7691118fc736df'],
  ['/js/exally-login.js', 'c1ae4c8326817a57034585403957437635903f5b70f4015f0fefdc2fdc59b29f'],
  ['/js/fit-num.mjs', 'ce0500096a124d76d672953760a0ddbad90c579ff5186c7d37ecfea10fdbfe48'],
  ['/js/gamen-core.mjs', 'c6de47cddf644edd2c93b1568b70613c4cdbbc0dc6e1ab34b5f97b254d49dfab'],
  ['/js/gamen-home.mjs', '201d70a412b64f738b5da02898a99715ed5012e3b710bf4ab25452f947eac676'],
  ['/js/gamen-league.mjs', '13c45d480244156fad9ecc7aaf037c8d4c22f888fe6aa07f6855373ffb29c04b'],
  ['/js/gamen-namae.mjs', '81d8f5821daaa09b0bdbd416e86ca09456deb0e36847631540a68d2cc6b23fd2'],
  ['/js/gamen-room.mjs', '7a484d8f276544b9a2a383a74675bc2f68903e668160c22840a73223acd94991'],
  ['/js/gamen-rules.mjs', '13c04934050b8b783c0f490118a9e9cc35d539897bdee3830cc51b00ee450e08'],
  ['/js/gamen-senseki.mjs', 'd4b0738f5c224b5efbcc07ab2288c8e90fa27545f497fd9cc66a0e0b6ee3e882'],
  ['/js/gamen-taikyoku.mjs', 'aa1b670078e15b1699311e12f7a5b506114fb314227bbed3497766e57ed4c59b'],
  ['/js/hayami.js', '6ee71fe3a4b5d20fe0c0074186b5be3b0e14eeb4af57942bae94cf6a7396c5a0'],
  ['/js/heya-modosu.mjs', 'b20a4fee6d28a8c9c7a2987c982658a29efdb8a20e6a5833e590eb95e4d7e283'],
  ['/js/kenban.mjs', 'fcdf11b46dc6b1a341b5de30666e31b22025d72ce594ddff9457a1aa8026e462'],
  ['/js/machi.js', '41f45200da88fb91a0cb6d080b668e123e4674050571e9a4627e27b990efc475'],
  ['/js/rules-memory.mjs', '8a7f3c888b261ac50a8c89fddbba678f265ee6bfae7b539272bded877c0abfbb'],
  ['/js/sw-reg.js', 'dc9469d46d4f7503572b7b8dee18e0a08411131fe9e752202f31eb8f0898be45'],
  ['/js/tensu.js', 'fa4e1ea1e61b71a2f701b1e0e364b0d13af616f6c4c43baafa69f8294fa3f802'],
  ['/js/tile-svg.mjs', '215a0635d07aadc3e93122a5dfcf35326a223775eef70cbe6e668e05d069d7ef'],
  ['/league.html', 'ebd4763f2de31f957203de216ddfc151be036d88115db9816c41d9d0346a5965'],
  ['/lib/aizu-read.mjs', '753d3a178348aa8c4fe3ab48f6de21e02ba3277c62661ef7f2751369684d28ce'],
  ['/lib/drafts.mjs', 'b7b39f29cdf0f0115b017988a5a7a9789a8bd213892d31bc2b43317fc82a60d0'],
  ['/lib/hanchan-pt.mjs', 'dce54e2996f048a4fb535b38f627da1c468ed2208e3fce3b1b395abe2abee06a'],
  ['/lib/kamicha.mjs', '81b97b12e8de435e524750263a5300b3090e543eff3d0477cd86babf9933b1c8'],
  ['/lib/league-alt.mjs', 'ebf0c6636e0695c21c9279fea6b8743a41c49f8dedeedef342ee37357f0dbf1c'],
  ['/lib/league-out.mjs', '63998fd848da86e4347013a2316cfb251a032da7e9359e27c87d5223ad3f8d30'],
  ['/lib/league-rank.mjs', 'b251885c5ff3099699f40747c272a4fb44feeb98585a37afd66c1c5269a0d96e'],
  ['/lib/league-round.mjs', '981dc0a14cf17d766c05abb525ebbf48cfed57489955f2b86c9fd0152fad00f8'],
  ['/lib/lg-room-name.mjs', '96f8e0e14f8a6ecfbaa2df33ff3490bdc8ce3303242c6a46ef8728424d17883c'],
  ['/lib/list-safe.mjs', '528d795f2ea2ba4fc3fcf08fa8338457e8d796cba5d0c187ed926026a8c7380a'],
  ['/lib/meibo.mjs', '3d6c9946f9a223580917269d4d8191f2de2b8a631336a8413316be8f183b258f'],
  ['/lib/my-stats.mjs', 'a5cb538f04c9b1b4f636c5c2b27bbde8cde3b129ff21d14b075b7f085d408b96'],
  ['/lib/name-group.mjs', 'a518b0089a6940169985d1c0ec3dc2bcc1192ee3d512f2515467e39ae14fb5b8'],
  ['/lib/name-hist.mjs', 'e54a1705339aba9cb6bd18021a3a5872ff228a35e7154c5dfe0a89dec2e29989'],
  ['/lib/name-key-tables.mjs', 'b3b0307014b691b1d582672e62b418e9557a5e58b40df67619f3fbefb7042e4b'],
  ['/lib/name-key.mjs', '1c6f3330771d05cbf53307bf75e2697700d4dd1a213c531a74f260ad4aa6da2c'],
  ['/lib/near.mjs', 'ae7bd61cd784a89ec7b704cbca42cb6e1dec604c848d229e3ba7c1a107e214c4'],
  ['/lib/needs-order.mjs', 'ce391d9728b7d0b7697b40a83452f23395c12277997351ca4396166d95e5f2e2'],
  ['/lib/outbox.mjs', 'fce5629bc2999d283adc6c25725219affb939e8ec2d226682c27131ce7173dad'],
  ['/lib/players-label.mjs', '87a7305f8e48aed623ac23ccca49de55c9f1be3a49bcff8f8b16626d7662a554'],
  ['/lib/read-pool.mjs', '4e21759eda65ab84afb6f7315c8766cdbd7c2f4f4d198f126b88efe05a93e826'],
  ['/lib/revert.mjs', 'eb3a5a56df4f0772cfd4bce131772a51584e464c6b1db911151838ea38481a1c'],
  ['/lib/room-league.mjs', '397cb69b2b747d8b69ef5ebbb566f039b99647db7737f790e34d4c908994389b'],
  ['/lib/room-state.mjs', 'dd6f1038ea3a96a41ce0937a5b368fbb0e15d5e58cccaee1cef03970582e08d1'],
  ['/lib/rules.mjs', '26192fadeeb81a74815ee8e836b89664f9194cf89f7a0f8c69326b18f5814043'],
  ['/lib/safe-int.mjs', 'c3d97c57acb9e2308a2e0e827a715a18b39659985877044b8c5b8d4379fb6b83'],
  ['/lib/score-table.mjs', 'ebde7f0da8aa0905d774caeef696b46e1c2c6832f8674cf2c3fbb38a73644dd0'],
  ['/lib/score.mjs', '8bb312dcb210b70cf618df8f3b8bf30a40260f21a3943443cefe0fddb118d824'],
  ['/lib/seisan.mjs', 'ac609fc99604e74543278c4b327f3dc13e1efb2ad340768f24e3954890c573bb'],
  ['/lib/shanten.mjs', 'c996f78b984a5b40c966f53bb9ae2c33e6e5ec9d5de9e07c568a31ebcce10512'],
  ['/lib/share-pass.mjs', 'dcc49bc6f867a5909bdd275871131cc06c0ff8a501ec3695ba3fa40980c78a0f'],
  ['/lib/tab-room.mjs', '30009453cbaaf70c8e1d65acddbf8705f0c717a63d50238dfdac6a0e01cc7968'],
  ['/lib/tiles.mjs', 'e2bd47542544f03e5a57d71cb09627dd995ca3b011f602fbdf108c1f6993abc5'],
  ['/lib/tsunagi.mjs', 'fef58d5f5d86a31748ed55dd23e9f50003d2cce962fe0dddc5aeb8ee061ede06'],
  ['/lib/url-token.mjs', '3da56fa9b00c2cbe2dadddd168b41212e9edb062523e57bcaa8d46d3ea1dc079'],
  ['/machi.html', 'e90ddcde5e14ffd8830168be90dd8e021a431dd7580c040fd6b2e3a46c9da54e'],
  ['/manifest.json', '5d695eeb2f751e68f43ffd19adfec9144eccf4466f69dd9f86a48c4e00508afa'],
  ['/senseki.html', '7c3984756d59af8e1ae2303151da03fee4209d2fbb9a94b98f16a251ea27cc39'],
  ['/taikyoku.html', '3411277fcc53243c3610d44f75a72baac2038a706313317476f3bf54048b8863'],
  ['/tensu.html', '9ecd17a292b5d4619c8cee2aca9039db40fe244189b60d3ce0ef9001c11a0f0c'],
  ['/vendor/qrcode-generator.js', '79ec86f82856005b1c887905cfccfcfbec3821ca61c7fd5a952faa5f778f791c'],
  ['/vendor/supabase-2.112.4.js', 'f8ce7fab799af1916019cbd0b485b39bb80dbdbc6dc062909a751c9e5198e04c'],
]/*ASSETS-END*/;

const O = self.location.origin;
const C = 'mj-' + VER;
const TMP = 'mj-tmp-' + VER + '-';
const CONF = 'mj-conf';
const CONF_PATH = '/js/supa-config.js';
const PART = 'mj-part';                        // 続きの置き場（install の外＝画面の sw-reg.js と activate が作る）
const FB = 'mj-tmp-' + VER + '-x';              // mj-part も mj-conf も無い時の使い捨て（続きは無い）
const DONE = O + '/__mj_done';
const CACHE_RE = /^mj-[0-9a-f]{12}$/;
const V_RE = /^\/v\/([0-9a-f]{12})(\/.*)$/;
const PATHS = new Map(ASSETS);
const WAIT = self.MJ_WAIT_MS || 3000;          // 画面と supa-config のネット待ち
const RETRY = self.MJ_RETRY_MS || 30000;       // 取り直しが落ちた後に、次に走れるまで
const vkey = (ver, p) => O + '/v/' + ver + p;
const TRIES = self.MJ_TRIES || [0, 500, 1500]; // 1つの素材を取る回数と、その前に待つ ms（iOS の電波の揺れ・一時の 5xx）
const POOL = 4;                                // 同時に取る本数（45本を1本ずつだと遅い＝取り込みの途中で iOS が SW を止める）
const INSTALL_MS = self.MJ_INSTALL_MS || 90000; // install 全体の締め切り（iOS で返らない取りが在っても install を終わらせ、画面に「取り込めませんでした」）
const FETCH_MS = self.MJ_FETCH_MS || 20000;     // 1回の取りの締め切り（返事が無い取りは1回の落ちとして取り直す）
const VPRE = O + '/v/';
const SHA_H = 'x-mj-sha';                      // 仮の控えに入れた素材の「取った中身の sha」＝次の取り込みで飛ばしてよいかの印
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 控えの html の書き換え＝<script src> と <link rel="stylesheet" href> の、名簿の道と一致する物だけ。<!-- --> の中は触らない。 */
function rewriteHtml(text, htmlPath) {
  const swap = (tag, attr) => tag.replace(new RegExp('(\\s' + attr + '\\s*=\\s*")([^"]*)(")'), (all, a, ref, z) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref) || /[?#]/.test(ref)) return all;
    const p = decodeURIComponent(new URL(ref, 'https://x' + htmlPath).pathname);
    return PATHS.has(p) ? a + '/v/' + VER + p + z : all;
  });
  const parts = text.split(/(<!--[\s\S]*?-->)/);
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i]
      .replace(/<script\b[^>]*>/gi, (t) => swap(t, 'src'))
      .replace(/<link\b[^>]*>/gi, (t) => (/\srel\s*=\s*"[^"]*\bstylesheet\b[^"]*"/i.test(t) ? swap(t, 'href') : t));
  }
  return parts.join('').replace(/<head\b[^>]*>/i, (h) => h + '<meta name="mj-ver" content="' + VER + '">');
}

async function isDone(name) {
  if (!(await caches.has(name))) return false;
  return !!(await (await caches.open(name)).match(DONE));
}

const stopped = (signal) => !!(signal && signal.aborted);

/** 1つの素材をネットから取り、sha を照らす。落ち・ok でない・寄り道・中身違い・FETCH_MS 越えは待ってやり直す（TRIES の回数）。全部だめなら投げる。
 *  signal（install の締め切り）が切れたら、次の取り直しをしない・今の取りも切る。 */
async function fetchOne(p, want, signal) {
  let last = null;
  for (const wait of TRIES) {
    if (wait) await pause(wait);
    if (stopped(signal)) throw new Error('締め切り');
    const ac = new AbortController();
    const cut = () => ac.abort();
    if (signal) signal.addEventListener('abort', cut);
    const t = setTimeout(cut, FETCH_MS);
    try {
      const r = await fetch(new Request(O + p, { cache: 'reload', signal: ac.signal }));
      if (!r.ok || r.redirected) { last = new Error('取れない ' + p + ' ' + r.status); continue; }
      const buf = await r.arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', buf)) !== want) { last = new Error('中身が違う ' + p); continue; }
      return { buf, ct: r.headers.get('Content-Type') };
    } catch (err) { last = err; } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', cut); }
  }
  throw last;
}

/** 名簿を仮の控えへ（swupd_sadame v1.1 §2）。仮に在って印 x-mj-sha が名簿と同じ物は取らない＝取り込みが途中で止まっても（iOS が SW を止める・電波）
 *  次は残りだけ取る。同じ VER＝同じ名簿の sha なので混ざらない。POOL 本ずつ並べ、1つでも取れなければ他を取り終えてから投げる（取れた物は仮に残る）。 */
async function fillInto(tmpName, signal) {
  const tmp = await caches.open(tmpName);
  const todo = [];
  for (const [p, want] of ASSETS) {
    const have = await tmp.match(vkey(VER, p));
    if (!have || have.headers.get(SHA_H) !== want) todo.push([p, want]);
  }
  let next = 0, fail = null;
  const lane = async () => {
    while (next < todo.length && !stopped(signal)) {
      const [p, want] = todo[next++];
      try {
        const { buf, ct } = await fetchOne(p, want, signal);
        if (stopped(signal)) break;
        const headers = new Headers();
        if (ct) headers.set('Content-Type', ct);
        headers.set(SHA_H, want);
        const body = p.endsWith('.html') ? rewriteHtml(new TextDecoder().decode(buf), p) : buf;
        await tmp.put(vkey(VER, p), new Response(body, { status: 200, headers }));
      } catch (err) { if (!fail) fail = err; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(POOL, todo.length) }, lane));
  if (stopped(signal)) throw new Error('締め切り');
  if (fail) throw fail;
}

/** 置き場から mj-<VER> へ ★この VER の /v/ の物だけ★ 写し（mj-conf の supa-config は写さない）、名簿が全部そろったと数えてから完了印。
 *  置き場が mj-part・mj-conf なら写した物だけ消す（控えは残す）。使い捨て（mj-tmp-*）は控えごと消す。締め切りが切れたら写しも印もしない。 */
async function promote(tmpName, signal) {
  const tmp = await caches.open(tmpName);
  const c = await caches.open(C);
  const mine = (await tmp.keys()).filter((req) => req.url.startsWith(VPRE + VER + '/'));
  for (const req of mine) {
    if (stopped(signal)) throw new Error('締め切り');
    await c.put(req, await tmp.match(req));
  }
  for (const [p] of ASSETS) if (!(await c.match(vkey(VER, p)))) throw new Error('写しが欠けた ' + p);
  if (stopped(signal)) throw new Error('締め切り');
  await c.put(DONE, new Response(JSON.stringify({ ver: VER, at: Date.now() }), { headers: { 'Content-Type': 'application/json' } }));
  if (tmpName === PART || tmpName === CONF) { for (const req of mine) await tmp.delete(req); }
  else await caches.delete(tmpName);
}

/** 続きの置き場から、他の版の /v/ の物を消す（mj-conf の supa-config は触らない）。残るのは今の VER の分だけ。 */
async function cleanOther(name) {
  if (!(await caches.has(name))) return;
  const c = await caches.open(name);
  for (const req of await c.keys()) if (req.url.startsWith(VPRE) && !req.url.startsWith(VPRE + VER + '/')) await c.delete(req);
}

async function dropTmp(keepPrefix) {
  for (const k of await caches.keys()) if (k.startsWith('mj-tmp-') && !(keepPrefix && k.startsWith(keepPrefix))) await caches.delete(k);
}

/** 落ちても mj-<VER> を消さない（v1.3.1 §2：締め切りの後に遅れて落ちた古い取り込みが、次の install の出来上がった控えを消していた）。
 *  印の無い mj-<VER> は始めにだけ消す（取りの道は印の在る控えしか使わない＝fromCache・isDone）。置き場は残す＝次は残りだけ。 */
async function build(tmpName, signal) {
  await caches.delete(C);              // 印の無い mj-<VER> は使わない＝消して取り直す
  await fillInto(tmpName, signal);
  await promote(tmpName, signal);
}

/** 続きの置き場を選ぶ（install は作らない）：mj-part → mj-conf → 使い捨て。 */
async function pickStore() {
  if (await caches.has(PART)) return PART;
  if (await caches.has(CONF)) return CONF;
  return FB;
}

self.addEventListener('install', (e) => {
  const ac = new AbortController();
  let timer = null;
  const run = (async () => {
    await dropTmp(TMP);                // 他の版の仮は残骸
    await caches.delete(FB);           // 使い捨ては毎回新しく（dropTmp(TMP) は同じ版の名を残す）
    if (await isDone(C)) return;       // 完了印の在る控えは取り直さない
    await cleanOther(PART);
    await cleanOther(CONF);
    await build(await pickStore(), ac.signal);
  })();
  const deadline = new Promise((_, ng) => { timer = setTimeout(() => { ac.abort(); ng(new Error('install の締め切り')); }, INSTALL_MS); });
  e.waitUntil(Promise.race([run, deadline]).finally(() => { clearTimeout(timer); ac.abort(); }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // 今の版と、完了印の在る中で一番新しく完了した「1つ前」だけを残す。mj-conf・mj-tmp-* は形が違うので消さない。
    let prev = null, prevAt = -1;
    const olds = (await caches.keys()).filter((k) => CACHE_RE.test(k) && k !== C);
    for (const k of olds) {
      const m = await (await caches.open(k)).match(DONE);
      if (!m) continue;
      const at = (await m.json()).at;
      if (at > prevAt) { prevAt = at; prev = k; }
    }
    for (const k of olds) if (k !== prev) await caches.delete(k);
    await caches.open(PART);           // 次の版の続きの置き場（install の外で作る＝v1.3.1 §1）
    await self.clients.claim();
  })());
});

/** 画面からの「install は済んだか」（swupd_sadame v1.4.1 §2）。WebKit は install が済んだ直後に開いた画面に installing のまま動かない登録を渡す
 *  （11-27 CI で測った・statechange も来ない）＝画面は w.state を信じられない＝本人に訊く。答えは SW が止まって起こされても残る物だけで作る
 *  （自分の state・完了印）。redundant（落ちた・捨てられた）は済んでいない。 */
async function myState() {
  const st = self.serviceWorker ? self.serviceWorker.state : null;
  if (st === 'installed' || st === 'activating' || st === 'activated') return true;
  if (st === 'redundant') return false;
  try { return await isDone(C); } catch (_) { return false; }
}

self.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (d && d.type === 'MJ_STATE' && e.ports && e.ports[0] && !self.MJ_STATE_OFF) {
    const port = e.ports[0];
    e.waitUntil(myState().then((done) => port.postMessage({ done, ver: VER })));
  }
});

let refilling = null, refillFailAt = 0;
/** 控えが欠けた・追い出された時の取り直し＝sw の中で1本だけ。 */
function startRefill(e) {
  if (refilling || Date.now() - refillFailAt < RETRY) return;
  refilling = (async () => {
    try {
      await build(TMP + 'r');          // 自分の仮の続きから・他の版の仮（新しい版の取り込み中の物）には触らない（§2・前は dropTmp(null) で消していた）
    } catch (_) {
      refillFailAt = Date.now();
    } finally {
      refilling = null;
    }
  })();
  e.waitUntil(refilling);
}

async function fromCache(ver, p) {
  const name = 'mj-' + ver;
  if (!(await isDone(name))) return null;
  return (await (await caches.open(name)).match(vkey(ver, p))) || null;
}

async function onNavigate(e, url) {
  let p = url.pathname;
  if (p === '/') p = '/index.html';
  else if (p === '/r' || p.startsWith('/r/')) p = '/taikyoku.html'; // ID-TSUNAGU §3 の /r/#i=・URLBROKEN：切れた /r/… も対局の頁で知らせる（/robots.txt 等は巻き込まない）
  const done = await isDone(C);
  if (!done) { startRefill(e); return fetch(e.request); }          // 控えが使えない＝この画面は全部ネット（素の html）
  if (PATHS.has(p) && p.endsWith('.html')) {
    const hit = await fromCache(VER, p);
    if (hit) return hit;
  }
  // 名簿の外の画面：ネットを3秒待つ。すぐ落ちた・3秒を越えた時は控えの /index.html。ネットの答えは ok でなくてもそのまま。
  const net = fetch(e.request);
  const timer = new Promise((res) => setTimeout(() => res('timeout'), WAIT));
  const r = await Promise.race([net.catch(() => 'error'), timer]);
  if (r !== 'timeout' && r !== 'error') return r;
  return (await fromCache(VER, '/index.html')) || Response.error();
}

async function onAsset(e, url) {
  const m = url.pathname.match(V_RE);
  if (m) {
    const [, ver, p] = m;
    const hit = url.search ? null : await fromCache(ver, p);
    if (hit) return hit;
    if (ver === VER) startRefill(e);
    return fetch(new Request(O + p + url.search, { cache: 'reload' }));   // /v/ のままネットへ行かない（rewrite は無い）
  }
  // 素の道（ネットで開いた画面の素材・manifest・icons）＝ネットを先に見る（ネットの html と同じ配信にそろう）。落ちた時だけ今の版の控え。
  try {
    return await fetch(e.request);
  } catch (err) {
    const hit = !url.search && PATHS.has(url.pathname) ? await fromCache(VER, url.pathname) : null;
    if (hit) return hit;
    throw err;
  }
}

/** supa-config.js：ネットを3秒待つ。ok なら mj-conf に入れ直す。3秒越え・落ちた・5xx は mj-conf、無ければネットの答え。 */
async function onConf(e) {
  const req = new Request(O + CONF_PATH, { cache: 'no-store' });
  const net = fetch(req).then(async (r) => {
    if (r.ok && !r.redirected) await (await caches.open(CONF)).put(O + CONF_PATH, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const old = await (await caches.open(CONF)).match(O + CONF_PATH);
  if (!old) return net;
  const timer = new Promise((res) => setTimeout(() => res(null), WAIT));
  const r = await Promise.race([net.catch(() => null), timer]);
  if (r && r.ok && !r.redirected) return r;
  return old;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== O) return;
  if (url.pathname === '/version.json' || url.pathname === '/sw.js') return;
  if (url.pathname === CONF_PATH) { e.respondWith(onConf(e)); return; }
  if (req.mode === 'navigate') { e.respondWith(onNavigate(e, url)); return; }
  e.respondWith(onAsset(e, url));
});
