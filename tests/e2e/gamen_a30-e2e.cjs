// A30（司さん 11-29「どの画面でも入力しようとしたらいちいち拡大みたいになって見にくい」）：iPhone の Safari は字が 16px 未満の欄を押すと拡大する。
// 欄（input・select・textarea の打てる物）の字の大きさを本物の WebKit（iPhone の幅）で数え、16px 未満が 0 かを見る。node gamen_a30-e2e.cjs <作業木> [--self]
// 数える所：
//  P 7つの頁（ログインしていない形・倉庫へは出さない）＋ ログインの窓（index の［ログイン］）
//  R 部屋の画面（mountRoom を台で開く）＝対局・点を入れる（数字鍵盤）・ルール・人を選ぶ・あなたの名前
//  C 型の見本：css の「… input/select/textarea」で終わる選び全部と、js/html で欄に付いている class 全部を、その入れ物の中に作って数える（js が後から作る欄も漏らさない）
// --self：直す前の字（15px）に1つずつ戻して、全部赤になるか（壊し n/n 赤）
const http = require('http'), fs = require('fs'), path = require('path');
const pw = require(require.resolve('playwright', { paths: [process.cwd(), 'C:/Users/zeroa/Exally-test'] }));
const ROOT = path.resolve(process.argv[2] || '.');
const SELF = process.argv.includes('--self');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PAGES = ['index.html', 'taikyoku.html', 'league.html', 'senseki.html', 'tensu.html', 'hayami.html', 'machi.html'];
const TEXTY = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=range]):not([type=color]):not([type=file]):not([type=image]), select, textarea";

// 部屋の台（gamen_kenban-e2e と同じ作り・page は ?pg）
const H = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/gamen.css"><div id="bar"></div><div id="app"></div>
<script type="module">
import { mountRoom } from '/js/gamen-room.mjs';
import { emptyState, applyOps } from '/lib/room-state.mjs';
import { defaultRules } from '/lib/rules.mjs';
const p = new URLSearchParams(location.search);
const R = { ...defaultRules(4), rate: 100, chip_pt10: 20, shugi_pt10: null };
let st = emptyState(); st.rules = R;
const ops = [
  { op: 'member_add', member_id: 'm1', name: 'A' }, { op: 'member_add', member_id: 'm2', name: 'B' },
  { op: 'member_add', member_id: 'm3', name: 'C' }, { op: 'member_add', member_id: 'm4', name: 'D' },
  { op: 'session_add', session_id: 's1', date: '2026-11-29', rate: 100 },
  { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
];
const r = applyOps(st, ops, { roomRules: R, now: '2026-11-29T00:00:00Z' });
if (!r.ok) document.body.dataset.err = JSON.stringify(r.res);
localStorage.clear();
const t = r.state.tables.find((x) => x.table_id === 't1'); if (t && p.get('pg') !== 'pick') t.seats = ['m1', 'm2', 'm3', 'm4']; // pick は部屋の中からしか開けない（直に開くと picking が空）＝卓の席を空けて room で開き［点を入れる］で進む
localStorage.setItem('mj-room:u1:r1', JSON.stringify(r.state));
mountRoom(document.getElementById('app'), { me: { id: 'u1' }, room: { room_id: 'r1', rules: R, role: 'kan', owner: true }, showShare() {}, bar(b) { document.getElementById('bar').textContent = b.title; }, page: p.get('pg') === 'pick' ? 'room' : (p.get('pg') || 'room') });
document.body.dataset.ready = '1';
</script>`;

// 型の見本の材料（css と js/html の字から機械で拾う）
function cssSelectors() {
  const out = [];
  for (const f of ['css/app.css', 'css/gamen.css']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of src.matchAll(/([^{}]+)\{[^}]*\}/g)) {
      for (let s of m[1].split(',')) {
        s = s.trim();
        if (!/(^|[\s>])(input|select|textarea)(\.[\w-]+)*$/.test(s)) continue;
        if (/[:\[#~+*@]/.test(s)) continue; // 疑似・属性・id は形を作れない＝下の class の見本で拾う
        out.push(s);
      }
    }
  }
  return [...new Set(out)];
}
function sourceClasses() {
  const out = new Set();
  const files = [...fs.readdirSync(path.join(ROOT, 'js')).filter((f) => /\.m?js$/.test(f)).map((f) => 'js/' + f), ...PAGES];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/<(?:input|select|textarea)\b[^>]*?class=\\?"([^"\\]+)\\?"/g)) out.add(m[1].trim());
  }
  return [...out];
}

const B = [
  ['.box を 15px に', { file: 'css/gamen.css', from: 'text-align: center; font: inherit; font-size: 16px; font-weight: 700; border: 1.5px solid var(--c-kon)', to: 'text-align: center; font: inherit; font-size: 15px; font-weight: 700; border: 1.5px solid var(--c-kon)' }],
  ['.h-in を 15px に', { file: 'css/gamen.css', from: 'padding: 0; font: inherit; font-size: 16px; text-align: right;', to: 'padding: 0; font: inherit; font-size: 15px; text-align: right;' }],
  ['.lg-date を 15px に', { file: 'css/gamen.css', from: 'flex: none; font-size: 16px; }', to: 'flex: none; font-size: 15px; }' }],
  ['欄の土台を外す（UA の既定）', { file: 'css/app.css', from: 'input, select, textarea { font-size: 16px; }', to: '' }],
  ['.r-er-v を 15px に', { file: 'css/gamen.css', from: 'text-align: right; font-size: 18px; font-weight: 700;', to: 'text-align: right; font-size: 15px; font-weight: 700;' }],
  ['.r-in input を 15px に', { file: 'css/gamen.css', from: '.r-in input { min-width: 0; text-align: right; font-size: 17px; }', to: '.r-in input { min-width: 0; text-align: right; font-size: 15px; }' }],
  ['.field input を 15px に', { file: 'css/gamen.css', from: 'min-height: 44px; padding: 0 12px; font-size: 16px;\n', to: 'min-height: 44px; padding: 0 12px; font-size: 15px;\n' }],
  ['.r-nd-name を 15px に', { file: 'css/gamen.css', from: '.r-nd-name { height: 44px; padding: 0 12px; font: inherit; font-size: 16px;', to: '.r-nd-name { height: 44px; padding: 0 12px; font: inherit; font-size: 15px;' }],
  ['.opts select を 15px に', { file: 'css/app.css', from: '.opts select { font: inherit; font-size: 16px;', to: '.opts select { font: inherit; font-size: 15px;' }],
  ['ログインの欄を 15px に', { file: 'js/exally-login.js', from: '".login-inp{width:100%;box-sizing:border-box;font-size:16px;', to: '".login-inp{width:100%;box-sizing:border-box;font-size:15px;' }],
];
// --dry：倉庫も WebKit も使わず、拾った選び・class と壊しの字が当たるかだけ出す
if (process.argv.includes('--dry')) {
  console.log('css の選び', JSON.stringify(cssSelectors()));
  console.log('欄の class', JSON.stringify(sourceClasses()));
  let miss = 0;
  for (const [name, m] of B) { const n = fs.readFileSync(path.join(ROOT, m.file), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10)).split(m.from).length - 1; console.log((n === 1 ? '  ✓ ' : '  ✗ ') + name + ' 当たり ' + n); if (n !== 1) miss++; }
  process.exit(miss ? 1 : 0);
}
let mutate = null;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__h.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end(H); return; }
  const f = path.join(ROOT, u === '/' ? 'index.html' : u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  let b = fs.readFileSync(f);
  if (/\.(html|m?js|css|json)$/.test(f)) {
    b = b.toString('utf8').replace(/\r\n/g, '\n');
    if (mutate && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  }
  r.writeHead(200, { 'content-type': MT[path.extname(f)] || 'application/octet-stream' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); } };
  const ctx = await br.newContext({ ...pw.devices['iPhone 13'], defaultBrowserType: undefined, serviceWorkers: 'block' });
  await ctx.route('**/*', (rt) => (new URL(rt.request().url()).hostname === '127.0.0.1' ? rt.continue() : rt.abort()));
  const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 20000);
  const small = () => pg.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => ({ id: e.id || null, cls: e.className || null, fs: parseFloat(getComputedStyle(e).fontSize) })).filter((x) => !(x.fs >= 16)), TEXTY);
  const count = () => pg.evaluate((sel) => document.querySelectorAll(sel).length, TEXTY);
  try {
    // P 頁
    let seen = 0;
    for (const p of PAGES) {
      await pg.goto(`http://127.0.0.1:${port}/${p}`, { waitUntil: 'load' }); await pg.waitForTimeout(600);
      if (p === 'index.html' && (await pg.$('#btnIn'))) { await pg.click('#btnIn'); await pg.waitForTimeout(300); }
      seen += await count();
      const s = await small();
      ok('P ' + p + ' の欄の字は全部 16px 以上', s.length === 0, s);
    }
    ok('P 頁の欄を数えた（0 本は数えていないのと同じ）', seen >= 5, seen);
    // R 部屋の画面
    const open = async (pgName) => { await pg.goto(`http://127.0.0.1:${port}/__h.html?pg=${pgName}`); await pg.waitForSelector('body[data-ready="1"]'); const e = await pg.getAttribute('body', 'data-err'); if (e) throw new Error('台の op が弾かれた ' + e); await pg.waitForTimeout(300); };
    let rseen = 0;
    for (const v of ['room', 'rules', 'pick', 'me']) {
      await open(v); if (v === 'pick') { await pg.click('#rAdd'); await pg.waitForSelector('[data-pick]'); await pg.waitForTimeout(300); } rseen += await count();
      const s = await small(); ok('R ' + v + ' の欄の字は全部 16px 以上', s.length === 0, s);
    }
    await open('room');
    if (await pg.$('#rAdd')) { await pg.click('#rAdd'); await pg.waitForTimeout(300); rseen += await count(); const s = await small(); ok('R 点を入れる（数字鍵盤）の欄の字は全部 16px 以上', s.length === 0, s); }
    else ok('R ［n回目の点を入れる］が在る', false);
    ok('R 部屋の欄を数えた', rseen >= 5, rseen);
    // C 型の見本
    const sels = cssSelectors(), classes = sourceClasses();
    await pg.goto(`http://127.0.0.1:${port}/taikyoku.html`, { waitUntil: 'load' }); await pg.waitForTimeout(300);
    const probe = await pg.evaluate(({ sels, classes }) => {
      const ua = document.createElement('style'); ua.textContent = ':where(input, select, textarea) { font-size: 13px; }'; document.head.prepend(ua); // iPhone の UA の既定（16px 未満）を一番弱い効き（:where＝0）で真似る＝CI の Linux の WebKit は既定が 16px 以上で、土台の行を外しても見えない（3bcd613 の CI で壊し 9/10）
      const box = document.createElement('div'); box.id = '__probe'; document.body.appendChild(box);
      const res = [];
      const make = (sel) => {
        const parts = sel.split(/\s*>\s*|\s+/).filter(Boolean);
        let host = box, bodyCls = [];
        for (let i = 0; i < parts.length; i++) {
          const [tag, ...cls] = parts[i].split('.');
          if (tag === 'body' || tag === 'html') { bodyCls.push(...cls); continue; }
          const e = document.createElement(i === parts.length - 1 ? tag || 'input' : tag || 'div');
          if (cls.length) e.className = cls.join(' ');
          host.appendChild(e); host = e;
        }
        bodyCls.forEach((c) => document.body.classList.add(c));
        const fs = parseFloat(getComputedStyle(host).fontSize);
        bodyCls.forEach((c) => document.body.classList.remove(c));
        return fs;
      };
      for (const s of sels) res.push({ s, fs: make(s) });
      for (const c of classes) for (const wrap of ['', 'div.li ', 'div.list div.li ', 'div.r-in ', 'div.lg-roster div.lg-ed ', 'div.uma-row label ']) res.push({ s: wrap + 'input.' + c.split(/\s+/).join('.'), fs: make(wrap + 'input.' + c.split(/\s+/).join('.')) });
      for (const wrap of ['', 'div.li ', 'div.r-in ', 'div.field ', 'div.opts ']) for (const t of ['input', 'select', 'textarea']) res.push({ s: wrap + t, fs: make(wrap + t) });
      return res;
    }, { sels, classes });
    const sm = probe.filter((x) => !(x.fs >= 16));
    ok('C 型の見本 ' + probe.length + ' 個（css の選び ' + sels.length + '・欄の class ' + classes.length + '）の字は全部 16px 以上', sm.length === 0, sm);
    ok('C 型の見本を拾えた', sels.length >= 5 && classes.length >= 4, { sels: sels.length, classes: classes.length });
  } catch (e) { ok('例外なし', false, String(e.message || e).slice(0, 300)); }
  await ctx.close();
  return { pass, fail, bad };
}

(async () => {
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const port = srv.address().port;
  const br = await pw.webkit.launch();
  let code = 0;
  if (!SELF) {
    const r = await run(br, port);
    for (const b of r.bad) console.log('  ✗ ' + b);
    console.log((r.fail ? 'NG ' : 'OK ') + r.pass + '/' + (r.pass + r.fail));
    console.log('KEKKA ' + JSON.stringify({ passed: r.pass, failed: r.fail, mimiso: 0 }));
    code = r.fail ? 1 : 0;
  } else {
    // 直す前の字に1つずつ戻す（11-29 main の 15px と、土台の無い形）

    let red = 0;
    for (const [name, m] of B) {
      mutate = m;
      const r = await run(br, port);
      if (r.fail > 0) { red++; console.log('  ✓ 壊し「' + name + '」→ 赤 ' + r.fail + '（' + (r.bad[0] || '').slice(0, 120) + '）'); }
      else console.log('  ✗ 壊し「' + name + '」でも緑');
    }
    mutate = null;
    console.log('壊し ' + red + '/' + B.length + ' 赤');
    console.log('KEKKA ' + JSON.stringify({ passed: red, failed: B.length - red, mimiso: 0 }));
    code = red === B.length ? 0 : 1;
  }
  await br.close(); srv.close();
  process.exit(code);
})();
