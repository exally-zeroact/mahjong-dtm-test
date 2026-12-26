/* UNSENT-2TAB：同じ人が同じ部屋を2つのタブで開いた時の持ち主（lib/tab-room.mjs）と、部屋の頁の止める所。正解は手書き。--self-test＝わざと壊して赤になるか */
import { readFileSync, readdirSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LIB = rd('lib/tab-room.mjs'), ROOM = rd('js/gamen-room.mjs'), CORE = rd('js/gamen-core.mjs');
const loadSrc = (s) => import('data:text/javascript;base64,' + Buffer.from(s + '\n//' + Math.random()).toString('base64'));
const A = 'aaaaaaaa-1', B = 'bbbbbbbb-1';
const cut = (s, a, z) => { const i = s.indexOf(a), j = s.indexOf(z, i); return i < 0 || j < 0 ? '' : s.slice(i, j); };
async function run(lib, room, core) {
  const { parsePage, nextSeq, takes, gaveTo, READS } = await loadSrc(lib);
  const bad = []; let n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(name + ' got=' + JSON.stringify(got)); };
  // 番号
  for (const [v, w] of [[null, 1], ['', 1], ['7', 8], ['x', 1], ['-3', 1], ['1.5', 1], ['999999', 1000000]]) eq('次の番号 ' + v, nextSeq(v), w);
  eq('字を読む', parsePage('12.' + A), { n: 12, u: A });
  for (const v of [null, '', '12', '12.', 'x.' + A, '{}', 5]) eq('壊れた字 ' + v, parsePage(v), null);
  // 取る：[今の字, 自分, 続けるの印, 取るか]
  for (const [c, me, f, w] of [
    [null, '1.' + A, false, true], ['壊れ', '1.' + A, false, true],
    ['1.' + A, '2.' + B, false, true],            // 後から開いた頁が取る
    ['2.' + B, '1.' + A, false, false],           // 前の頁は開き直しても取り返さない
    ['2.' + B, '1.' + A, true, true],             // ［ここで続ける］
    ['999999.' + B, '1.' + A, false, false], ['999999.' + B, '1.' + A, true, true], // 番号だけ消えた
    ['3.' + A, '3.' + B, false, true], ['3.' + B, '3.' + A, false, false],          // 同じ番号＝uuid で決まる
    ['10.' + A, '9.' + B, false, false],          // 字でなく数で比べる
    ['1.' + A, '1.' + A, false, false], [null, null, true, false],
  ]) eq('取る ' + c + ' / ' + me + ' / ' + f, takes(c, me, f), w);
  // 渡ったか
  for (const [c, me, w] of [['2.' + B, '1.' + A, true], ['1.' + A, '1.' + A, false], [null, '1.' + A, false], ['壊れ', '1.' + A, false], ['2.' + B, null, false]]) eq('渡った ' + c + ' / ' + me, gaveTo(c, me), w);
  // 呼び名：画面が使う全部の名が読みか書きのどちらか（新しい名が増えたらここで決める）
  const names = new Set();
  for (const f of readdirSync(new URL('../js/', import.meta.url)).filter((x) => x.endsWith('.mjs'))) for (const m of rd('js/' + f).matchAll(/\brpc(?:Raw|Auth)?\('(mj_[a-z_]+)'/g)) names.add(m[1]);
  const looksRead = [...names].filter((x) => /^mj_(read|my_|near$)/.test(x)).sort();
  eq('読みの名は READS に在る', looksRead.filter((x) => !READS.has(x)), []);
  eq('READS に書きが無い', [...READS].filter((x) => /write|link|leave|join|create|delete|set|add|end|void|push|name_/.test(x)), []);
  eq('書きの名は止まる', READS.has('mj_write') || READS.has('mj_link_me'), false);
  // 部屋の頁：止める所（1つ外れたら赤）
  const has = (name, src, z) => { n++; if (!src || !src.includes(z)) bad.push(name); };
  has('端末に書く口', cut(room, '  const keep = (k, v)', '\n'), '!gave()');
  has('commit', cut(room, '  function commit(ops) {', 'writeBlocked'), 'if (tabStop()) return');
  has('±', cut(room, '  function plusMinus(', 'writeBlocked'), 'if (tabStop()) return');
  has('まとめ', cut(room, '  function flushMerge(', 'writeBlocked'), 'if (gave()) return;');
  has('送り口は始めない', cut(room, '  async function sendOutbox() {', 'offline()'), 'if (gave()) {');
  has('飛んでいた返りを捨てる', cut(room, "p_op_id: head.op_id", 'aizuOut('), 'if (gave()) {');
  has('読みで置き換えない', cut(room, '  function takeRead0(', 'roomInfo('), "gave()) return 'skip'");
  has('卓を黙って作らない', cut(room, '  function ensureTable(', 'commit('), 'if (gave()) return null');
  has('始める口', cut(room, '  async function startShared(', 'writeBlocked'), 'if (gave()) {');
  has('ルール', cut(room, '  async function sendRules(', 'ruleBusy'), 'if (tabStop()) return');
  has('開いた時の名前つなぎ', cut(room, '  async function tgOpen() {', '\n    let r;'), 'gave()');
  for (const id of ['rDrop', 'rDropAll2', 'rNdSend', 'rNdDrop', 'rResend', 'rTgGo']) has('帯の ' + id, cut(room, "q('#" + id + "').onclick = ", '\n').slice(0, 120), 'if (tabStop()) return;');
  has('開いた時に日を決めるのは押しでない', room, 'needTable(() => render(), false)');
  has('持ち主を取るのは写しを読む前', cut(room, "const TABK = ", 'const mig = '), 'takes(');
  has('倉庫への書き', cut(core, 'async function rpcAuth(', 'rpcAuth1('), '!READS.has(fn) && tabGave(as)');
  has('印を書く前', cut(core, 'export function otherHere(', 'deviceUser()'), 'tabGave(as)');
  eq('並びを端末に書くのは keep だけ', (room.match(/setItem\(OUTR|setItem\(KEYR|save\(OUTR|save\(KEYR/g) || []).length, 0);
  // 案内の字（そのまま）
  for (const t of ['別のタブでこの部屋を開きました', '今の操作はしていません。', '前に入れた点は、この端末に残っています。', '次の数字はまだ入っていません。', "'ここで続ける'"]) has('案内の字 ' + t, core, t);
  return { n, bad };
}
if (process.argv.includes('--self-test')) {
  const M = [
    ['lib', '後の頁が取らない', 'p.n < me.n ||', 'p.n > me.n ||'],
    ['lib', '続けるの印を見ない', '!p || force', '!p'],
    ['lib', '前の頁が取り返す', 'return p.n < me.n || (p.n === me.n && p.u < me.u);', 'return true;'],
    ['lib', '壊れた字を渡ったと見る', 'page && parsePage(cur) && cur !== page', 'page && cur !== page'],
    ['lib', '書きを通す', "'mj_near',", "'mj_near', 'mj_write',"],
    ['lib', '読みを落とす', "'mj_read', ", ''],
    ['room', '端末に書く', 'if (!VIEW && !gave()) save(k, v);', 'if (!VIEW) save(k, v);'],
    ['room', '返りを使う', 'if (gave()) { homeOff(); tabSee(); return; }', ''],
    ['room', '送り始める', 'if (gave()) { homeOff(); return; }', ''],
    ['room', '読みで置き換える', "if (outbox.length && gave()) return 'skip';", ''],
    ['room', '黙って卓を作る', 'if (gave()) return null;', ''],
    ['room', '開いた時を押しと見る', 'needTable(() => render(), false)', 'needTable(() => render())'],
    ['core', '倉庫へ書く', 'if (as && !READS.has(fn) && tabGave(as)) {', 'if (false) {'],
    ['core', '今の操作を言わない', '今の操作はしていません。', ''],
  ];
  let red = 0;
  for (const [w, name, a, b] of M) {
    const src = { lib: LIB, room: ROOM, core: CORE };
    if (src[w].split(a).length !== 2) { console.log('NG 当たらない壊し：' + name); continue; }
    src[w] = src[w].replace(a, () => b);
    if ((await run(src.lib, src.room, src.core)).bad.length) red++; else console.log('NG 赤にならない：' + name);
  }
  console.log('self-test 赤 ' + red + '/' + M.length); process.exit(red === M.length ? 0 : 1);
}
const r = await run(LIB, ROOM, CORE);
for (const b of r.bad) console.log('NG ' + b);
console.log('tab-room ' + (r.n - r.bad.length) + '/' + r.n); process.exit(r.bad.length ? 1 : 0);
