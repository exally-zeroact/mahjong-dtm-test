// ③-2 B 画面の自己確認（gamen_32b_sadame.md v1.1 §7）＋KPSP（鍵盤の下の空きは釦より下）。node yaki-e2e.cjs <作業木> [--self]
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const pw = require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test'] }));
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const H = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/gamen.css"><div id="app"></div><div id="rr"></div>
<script type="module">
import { mountRoom } from '/js/gamen-room.mjs';
import { mountRules } from '/js/gamen-rules.mjs';
import { emptyState, applyOps } from '/lib/room-state.mjs';
import { defaultRules } from '/lib/rules.mjs';
const p = new URLSearchParams(location.search);
const R = { ...defaultRules(4), rate: 50, chip_pt10: null, shugi_pt10: null, yakitori: p.get('y') === '1', yakitori_pt: Number(p.get('pt') || 0) };
if (p.get('mode') === 'rules') { window.ctl = mountRules(document.getElementById('rr'), { rules: { ...R, ...(p.get('hid') === '1' ? { aka: 1, tenpai_ryo: 2000, atozuke: false, tane_custom: [{ id: 'a1', name: '一発', pt10: 5, sum0: true }] } : {}) } }); }
else if (p.get('mode') === 'cust') { const M4 = { ...defaultRules(4), rate: 200, tane_custom: [...(p.get('out') === '1' ? [{ id: 'ba', name: '場代', pt10: 10, sum0: false }] : []), { id: 'a1', name: '一発', pt10: 5, sum0: true }] }; window.ctl = mountRules(document.getElementById('rr'), { rules: JSON.parse(JSON.stringify(M4)), memory: { 3: null, 4: M4 }, custEdit: true }); }
else if (p.get('mode') === 'mem') { const M4 = { ...defaultRules(4), rate: 200, chip_pt10: 20, aka: 0, tane_custom: [{ id: 'a1', name: '一発', pt10: 5, sum0: true }] }; window.ctl = mountRules(document.getElementById('rr'), { rules: JSON.parse(JSON.stringify(M4)), memory: { 3: null, 4: M4 } }); }
else {
  let st = emptyState(); st.rules = R;
  const r = applyOps(st, [
    { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
    { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
    { op: 'session_add', session_id: 's1', date: '2026-11-21', rate: 50 },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'], cells: [40000, 30000, 20000, 10000] },
  ], { roomRules: R });
  if (!r.ok) { document.body.dataset.err = JSON.stringify(r.res); }
  localStorage.setItem('mj-room:u1:r1', JSON.stringify(r.state));
  mountRoom(document.getElementById('app'), { me: { id: 'u1' }, room: { room_id: 'r1', rules: R, closed: p.get('cl') === '1' }, showShare() {}, bar() {}, page: p.get('page') || 'room' });
}
document.body.dataset.ready = '1';
</script>`;
let mutate = null;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  // 作る時の門：本物の taikyoku.html に、ログインと rpc だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(`export * from '/js/__core_real.mjs';
export async function needLogin(cb) { cb({ id: 'u1' }); }
export async function rpc(fn, args) { (window.__rpc = window.__rpc || []).push({ fn, args }); return { ok: false, err: 'stub' }; }
`); return; }
  if (u === '/js/__core_real.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(fs.readFileSync(path.join(ROOT, 'js', 'gamen-core.mjs'), 'utf8')); return; }
  if (u === '/__h.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end(H); return; }
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  let b = fs.readFileSync(f, 'utf8');
  if (mutate && f.endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[path.extname(f)] || 'text/plain' }); r.end(b);
});
// A8：ルールの箱は readonly＋inputmode none（アプリの数字鍵盤）＝fill できない。箱を押し ⌫ で空にして鍵で打つ（− は neg・. は dot）
async function kpPut(pg, sel, v) {
  const K = (k) => pg.click('.kp:not([hidden]) [data-kp="' + k + '"]');
  await pg.click(sel);
  for (let j = 0; j < 12; j++) await K('bs');
  for (const ch of String(v)) await K(ch === '-' || ch === '−' ? 'neg' : ch === '.' ? 'dot' : ch);
  await K('ok'); // 人と同じく ✓ で閉じる（開いたままだと下の［部屋を作る］が鍵盤の下に隠れる・CI 45811332647）
}
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info ? '  ' + info : '')); } };
  const open = async (qs) => { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000); await pg.goto(`http://127.0.0.1:${port}/__h.html?${qs}`); await pg.waitForSelector('body[data-ready="1"]'); return { pg, ctx }; };
  const txt = (pg, s) => pg.$eval(s, (e) => e.textContent).catch(() => null);
  // A29：部屋のやきとりの ± 行・精算の枚の分（前の 0〜2）は外した＝点の行の［焼鳥］釦は gamen_a29-e2e.cjs が持つ
  // 3. on・pt 0 と off
  for (const [qs, want, nm] of [['y=1&pt=0', 'あり・0 pt＝数えません', 'on・pt0'], ['y=0&pt=5', 'なし', 'off'], ['y=1&pt=5', '5 pt・それぞれ', 'on・pt5（A29 見るだけの字）']]) {
    const { pg, ctx } = await open(qs);
    ok(nm + '：やきとりの行が出ない', (await pg.$$('.r-pm[data-k="yaki"]')).length === 0);
    await ctx.close();
    const o = await open(qs + '&page=rules&cl=1'); // KENGEN v4：入った人も打てる形になった＝見るだけの字は閉じた部屋で見る
    const t = await o.pg.evaluate(() => [...document.querySelectorAll('.li')].map((e) => e.textContent).find((s) => s.startsWith('やきとり')) || null);
    ok(nm + '：ルールの字「やきとり' + want + '」', t === 'やきとり' + want, t);
    await o.ctx.close();
  }
  // 4. ルールの画面（作る側）の read()
  { const { pg, ctx } = await open('y=0&pt=0&mode=rules');
    let r = await pg.evaluate(() => window.ctl.read());
    ok('read()：off の既定＝yakitori false・pt は数', r.yakitori === false && Number.isInteger(r.yakitori_pt), JSON.stringify([r.yakitori, r.yakitori_pt]));
    // A29 §5：やきとりは「点」の節の［あり］［なし］（0点ちょうどの下）・あり＝pt の箱と払い方。チップ・祝儀の節には無い
    ok('A29 なし＝pt の箱・払い方は出ない', (await pg.$$('#rYaki')).length === 0 && (await pg.$$('[data-yto]')).length === 0);
    const where = await pg.evaluate(() => { const rows = [...document.querySelectorAll('.li')]; const i0 = rows.findIndex((e) => e.textContent.startsWith('0点ちょうど')), iy = rows.findIndex((e) => e.querySelector('[data-yk]')); const secs = [...document.querySelectorAll('h3.sec')].map((h) => h.textContent); const yRow = rows[iy]; let sec = null; for (let p = yRow && yRow.parentElement; p; p = p.previousElementSibling) if (p.matches && p.matches('h3.sec')) { sec = p.textContent; break; } return [i0, iy, sec, secs]; });
    ok('A29 やきとりの行は「点」の節で 0点ちょうどのすぐ下', where[0] >= 0 && where[1] === where[0] + 1 && where[2] === '点', JSON.stringify(where));
    await pg.click('[data-yk="true"]');
    ok('A29 あり＝箱は 5（空にしない）・払い方は［それぞれ］が押されている・同点の選びは出ない', (await pg.$eval('#rYaki', (x) => x.value)) === '5' && (await pg.$eval('[data-yto="\\"each\\""]', (x) => x.getAttribute('aria-pressed'))) === 'true' && (await pg.$$('[data-ytie]')).length === 0);
    await kpPut(pg, '#rYaki', '7');
    r = await pg.evaluate(() => window.ctl.read());
    ok('read()：あり・7＝yakitori true・pt 7・each・yakitori_top_tie は送らない', r.yakitori === true && r.yakitori_pt === 7 && r.yakitori_to === 'each' && !('yakitori_top_tie' in r), JSON.stringify([r.yakitori, r.yakitori_pt, r.yakitori_to, r.yakitori_top_tie]));
    await pg.click('[data-yto="\\"top\\""]'); r = await pg.evaluate(() => window.ctl.read());
    ok('A29 v1.2 ［トップ］＝同点の選び（1位が同点）は出ない', (await pg.$$('[data-ytie]')).length === 0 && !(await pg.evaluate(() => document.body.textContent.includes('1位が同点'))));
    ok('A29 read()：［トップ］＝top・pt 7 のまま・yakitori_top_tie は送らない', r.yakitori_to === 'top' && !('yakitori_top_tie' in r) && r.yakitori_pt === 7, JSON.stringify([r.yakitori_to, r.yakitori_top_tie, r.yakitori_pt]));
    ok('A29 払い方の選びは2つだけ（等分は無い）', (await pg.$$eval('[data-yto]', (xs) => xs.map((x) => x.textContent).join('|'))) === 'それぞれ|トップ');
    await kpPut(pg, '#rYaki', '0'); r = await pg.evaluate(() => window.ctl.read());
    ok('read()：あり・0＝pt 0 のまま渡る（作る門で止める）', r.yakitori === true && r.yakitori_pt === 0);
    await kpPut(pg, '#rYaki', ''); await pg.click('[data-yk="false"]'); r = await pg.evaluate(() => window.ctl.read());
    ok('read()：空の箱のまま なし＝yakitori false・pt 0（NaN を残さない・A8 で字は打てない）', r.yakitori === false && r.yakitori_pt === 0, JSON.stringify([r.yakitori, r.yakitori_pt]));
    // P-c（11-26 司さん「勝手に上限決めるな」）＝レート・持ち点・返しは10桁＝機械の線 20億まで打てる・11桁目は入らない
    await pg.click('[data-open="ps"]'); // 持ち点・返しの箱は［持ち点／返し］の行を開いた時だけ出る（CI 46194123386 で #rStart を待って赤）
    for (const id of ['#rRate', '#rStart', '#rReturn']) await kpPut(pg, id, '2000000000');
    r = await pg.evaluate(() => window.ctl.read());
    const clip = await pg.evaluate(() => ['rRate', 'rStart', 'rReturn'].map((id) => { const x = document.getElementById(id), cs = getComputedStyle(x), c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; return [id, x.value, Math.ceil(c.measureText(x.value).width), x.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)]; }));
    ok('P-c 10桁の字が箱で切れない（字の幅 ≤ 箱の中の幅）', clip.every((c) => c[1] === '2,000,000,000' && c[2] <= c[3]), JSON.stringify(clip));
    ok('P-c read()：レート・持ち点・返し 2,000,000,000 が渡る', r.rate === 2000000000 && r.start_pts === 2000000000 && r.return_pts === 2000000000, JSON.stringify([r.rate, r.start_pts, r.return_pts]));
    await kpPut(pg, '#rStart', '12345678901'); r = await pg.evaluate(() => window.ctl.read());
    ok('P-c 持ち点は10桁まで（11桁目は入らない）', r.start_pts === 1234567890, String(r.start_pts));
    await ctx.close(); }
  // 4c. 3q（3q_sadame_v1）新しい対局で4人の覚え（レート200・チップ2・aka 0・種1つ）だけ在る人が［3人］＝3人の既定＋レート100／［4人］に戻すと4人の覚え
  { const { pg, ctx } = await open('y=0&pt=0&mode=mem');
    await pg.click('[data-players="3"]'); let r = await pg.evaluate(() => window.ctl.read());
    ok('3q 3人の覚え無しで［3人］＝レート100・チップ無し・持ち点35000・aka 2・種無し', r.players === 3 && r.rate === 100 && r.chip_pt10 === null && r.start_pts === 35000 && r.aka === 2 && !(Array.isArray(r.tane_custom) && r.tane_custom.length), JSON.stringify([r.players, r.rate, r.chip_pt10, r.start_pts, r.aka, r.tane_custom]));
    await pg.click('[data-players="4"]'); r = await pg.evaluate(() => window.ctl.read());
    ok('3q［4人］に戻す＝4人の覚え（レート200・チップ2・種1つ）', r.players === 4 && r.rate === 200 && r.chip_pt10 === 20 && Array.isArray(r.tane_custom) && r.tane_custom.length === 1, JSON.stringify([r.players, r.rate, r.chip_pt10, r.tane_custom]));
    await ctx.close(); }
  // 4b. P-d（yc-v1-⑤）画面に出ない鍵を read() が黙って既定に戻さない／人数を替えたら人数で違う鍵（aka）だけ新しい人数の既定
  { const { pg, ctx } = await open('y=0&pt=0&mode=rules&hid=1');
    let r = await pg.evaluate(() => window.ctl.read());
    ok('P-d read()：aka 1・tenpai_ryo 2000・atozuke false・tane_custom 一発 が残る', r.aka === 1 && r.tenpai_ryo === 2000 && r.atozuke === false && Array.isArray(r.tane_custom) && r.tane_custom.length === 1 && r.tane_custom[0].name === '一発', JSON.stringify([r.aka, r.tenpai_ryo, r.atozuke, r.tane_custom]));
    await pg.click('[data-players="3"]'); r = await pg.evaluate(() => window.ctl.read());
    ok('P-d 3人に替える＝aka は3人の既定 2・kita nuki・tenpai_ryo 2000 と tane_custom はそのまま', r.players === 3 && r.aka === 2 && r.kita === 'nuki' && r.tenpai_ryo === 2000 && Array.isArray(r.tane_custom) && r.tane_custom.length === 1 && r.start_pts === 35000, JSON.stringify([r.players, r.aka, r.kita, r.tenpai_ryo, r.start_pts]));
    await ctx.close(); }
  // 7. CUSTOM-A2（定め v4 の網 i）：自由に作れる項目。打った直後に★本物の釦★へ直に移る（欄の外を1度押さない）
  { const tane = (pg) => pg.evaluate(() => (window.ctl.read().tane_custom || []).map((x) => [x.id, x.name, x.pt10, x.sum0]));
    const names = (pg) => pg.$$eval('[data-tn]', (a) => a.map((x) => x.value));
    { const { pg, ctx } = await open('mode=cust');
      await pg.fill('[data-tn="0"]', 'リーチ代'); await pg.click('[data-tadd]'); let t = await tane(pg);
      ok('A2 名前を打って［＋ 項目を足す］へ直に＝名前が残る・id は同じ・足した行は空と 1.0pt', t.length === 2 && t[0][0] === 'a1' && t[0][1] === 'リーチ代' && t[0][2] === 5 && /^[a-z0-9]{8}$/.test(t[1][0]) && t[1][1] === '' && t[1][2] === 10 && t[1][3] === true, JSON.stringify(t));
      ok('A2 足した行の名前の箱へ移る', (await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-tn'))) === '1');
      const id1 = t[1] && t[1][0];
      await kpPut(pg, '[data-tp="1"]', '2.5'); await pg.fill('[data-tn="1"]', '役満'); await pg.click('[data-tdel="0"]'); t = await tane(pg);
      ok('A2 名前を打って別の行の［消す］へ直に＝押した行だけ消える・役満 2.5pt が残る', t.length === 1 && t[0][0] === id1 && t[0][1] === '役満' && t[0][2] === 25, JSON.stringify(t));
      await pg.fill('[data-tn="0"]', '鳴き'); await pg.click('[data-players="3"]'); t = await tane(pg);
      ok('A2 名前を打って［3人］へ直に＝手で足した項目が残る', t.length === 1 && t[0][0] === id1 && t[0][1] === '鳴き' && t[0][2] === 25, JSON.stringify(t));
      await pg.click('[data-players="4"]'); t = await tane(pg);
      ok('A2［4人］に戻しても手で直した項目のまま（4人の覚えに替わらない）', t.length === 1 && t[0][0] === id1 && t[0][1] === '鳴き', JSON.stringify(t));
      await ctx.close(); }
    { const { pg, ctx } = await open('mode=cust');
      await pg.click('[data-players="3"]'); const t3 = await tane(pg); await pg.click('[data-players="4"]'); const t4 = await tane(pg);
      ok('A2 手を触れていない項目＝［3人］は覚え無しで項目なし・［4人］で覚えの一発', t3.length === 0 && t4.length === 1 && t4[0][0] === 'a1' && t4[0][1] === '一発', JSON.stringify([t3, t4]));
      await ctx.close(); }
    { const { pg, ctx } = await open('mode=cust');
      await pg.fill('[data-tn="0"]', '<!--'); await pg.click('[data-tadd]'); await pg.fill('[data-tn="1"]', 'a"b'); await pg.click('[data-tadd]');
      const n = await names(pg), lab = await pg.$$eval('[data-tdel]', (a) => a.map((x) => x.getAttribute('aria-label')));
      ok('A2 名前の「<!--」「a"b」が描き直しても字のまま', JSON.stringify(n) === JSON.stringify(['<!--', 'a"b', '']) && lab[0] === '<!--を消す' && lab[1] === 'a"bを消す', JSON.stringify([n, lab]));
      await kpPut(pg, '[data-tp="0"]', ''); await pg.click('[data-tadd]'); const pv = await pg.inputValue('[data-tp="0"]'), t = await tane(pg);
      ok('A2 空の pt は描き直しても空のまま（0.0・NaN を出さない）', pv === '' && !!t[0] && t[0][2] === null, JSON.stringify([pv, t]));
      await pg.click('[data-tadd]');
      const n5 = (await names(pg)).length, add5 = await pg.$$eval('[data-tadd]', (a) => a.length);
      await pg.click('[data-tdel="4"]'); const n4 = (await names(pg)).length, add4 = await pg.$$eval('[data-tadd]', (a) => a.length);
      ok('A2 5つで［＋］が消え、1つ消すと戻る', n5 === 5 && add5 === 0 && n4 === 4 && add4 === 1, JSON.stringify([n5, add5, n4, add4]));
      await ctx.close(); }
    { const { pg, ctx } = await open('mode=cust&out=1');
      const n = await names(pg); await pg.click('[data-tadd]'); await pg.click('[data-tdel="1"]'); const t = await tane(pg);
      ok('A2 合計0でない項目は箱に出さず、足しても消してもそのまま写す', JSON.stringify(n) === '["一発"]' && t.length === 2 && JSON.stringify(t[0]) === '["ba","場代",10,false]' && t[1][1] === '', JSON.stringify([n, t]));
      await ctx.close(); }
    { const { pg, ctx } = await open('y=0&pt=0&mode=mem');
      const c = await pg.$$eval('[data-tn],[data-tp],[data-tadd],[data-tdel]', (a) => a.length), s = await txt(pg, '#rr');
      ok('A2 custEdit を渡さない画面（作った後）＝箱も釦も無く「一発 1枚 ＝ 0.5 pt」だけ', c === 0 && s.replace(/\s+/g, '').includes('一発1枚＝0.5pt'), String(c));
      await ctx.close(); }
  }
  // 7b. 対局を作る画面：項目の誤りは字を出して送らない／直せば送る
  { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000);
    await pg.goto(`http://127.0.0.1:${port}/taikyoku.html`); await pg.waitForSelector('#cName', { state: 'visible' });
    await pg.fill('#cName', '試しの会'); await pg.fill('#cPass', '1234'); await pg.click('#goRules');
    const made = () => pg.evaluate(() => (window.__rpc || []).filter((x) => x.fn === 'mj_room_create').map((x) => x.args.p_rules.tane_custom));
    await pg.click('#cRules [data-tadd]'); await pg.click('#btnCreate'); await pg.waitForTimeout(300);
    const e1 = await txt(pg, '#cErr'), m1 = await made();
    ok('A2 作る門：名前が空＝どの行かを言って送らない', e1 === '1つ目の項目の名前を入れてください。' && m1.length === 0, JSON.stringify([e1, m1]));
    await pg.fill('#cRules [data-tn="0"]', 'チップ'); await pg.click('#btnCreate'); await pg.waitForTimeout(300);
    const e2 = await txt(pg, '#cErr'), m2 = await made();
    ok('A2 作る門：「チップ」は項目の名前に使えない', e2 === '「チップ」は項目の名前に使えません。' && m2.length === 0, JSON.stringify([e2, m2]));
    await pg.fill('#cRules [data-tn="0"]', 'リーチ代'); await pg.click('#btnCreate'); await pg.waitForFunction(() => (window.__rpc || []).some((x) => x.fn === 'mj_room_create')).catch(() => {});
    const m3 = await made(), x = m3.length === 1 && m3[0] && m3[0][0];
    ok('A2 直して作る＝リーチ代 1.0pt 合計0 が送られる', !!x && m3[0].length === 1 && /^[a-z0-9]{8}$/.test(x.id) && x.name === 'リーチ代' && x.pt10 === 10 && x.sum0 === true, JSON.stringify(m3));
    await ctx.close(); }
  // 5. 作る時の門（gamen-taikyoku doCreate）＝on・pt 0 は倉庫へ送らない／on・7 は yakitori true・7 で送る
  { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000);
    await pg.goto(`http://127.0.0.1:${port}/taikyoku.html`); await pg.waitForSelector('#cName', { state: 'visible' });
    await pg.fill('#cName', '試しの会'); await pg.fill('#cPass', '1234'); await pg.click('#goRules');
    await pg.click('[data-yk="true"]'); await kpPut(pg, '#rYaki', '0'); await pg.click('#btnCreate'); await pg.waitForTimeout(300);
    const e0 = await txt(pg, '#cErr'), n0 = await pg.evaluate(() => (window.__rpc || []).filter((x) => x.fn === 'mj_room_create').length); // A14g：開いた時に mj_my_rules を読む＝作る口だけ数える
    ok('作る門：on・pt 0＝字を出して倉庫へ送らない', e0 === 'やきとり1枚の pt は 1〜999 です（整数）。' && n0 === 0, JSON.stringify([e0, n0]));
    await kpPut(pg, '#rYaki', '7'); await pg.click('#btnCreate'); await pg.waitForFunction(() => (window.__rpc || []).some((x) => x.fn === 'mj_room_create')).catch(() => {});
    const c = await pg.evaluate(() => (window.__rpc || []).filter((x) => x.fn === 'mj_room_create').map((x) => [x.fn, x.args && x.args.p_rules && x.args.p_rules.yakitori, x.args && x.args.p_rules && x.args.p_rules.yakitori_pt]));
    ok('作る門：on・7＝mj_room_create に yakitori true・7', c.length === 1 && c[0][0] === 'mj_room_create' && c[0][1] === true && c[0][2] === 7, JSON.stringify(c));
    // SHARE §1-3（本番前 taiketsu 12-05 止め S1）：作る部屋は url_token の平文も送る＝鍵は2つだけ・hex 32・sha256＝url_token_hash
    const sec = await pg.evaluate(() => { const x = (window.__rpc || []).find((y) => y.fn === 'mj_room_create'); return x && x.args ? x.args.p_secrets : null; });
    const secOk = !!sec && Object.keys(sec).sort().join(',') === 'url_token,url_token_hash' && /^[0-9a-f]{32}$/.test(sec.url_token) && crypto.createHash('sha256').update(sec.url_token).digest('hex') === sec.url_token_hash;
    ok('SHARE §1-3 作る部屋の p_secrets＝url_token（hex 32）と url_token_hash（その sha256）の2つ', secOk, JSON.stringify(sec));
    await ctx.close(); }
  // 6. KPSP：鍵盤を開いたまま頁の一番下へずらすと［部屋を作る］が鍵盤より上に出て、そのまま押せる（下の空きが釦より下）
  { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000);
    await pg.goto(`http://127.0.0.1:${port}/taikyoku.html`); await pg.waitForSelector('#cName', { state: 'visible' });
    await pg.fill('#cName', '試しの会'); await pg.fill('#cPass', '1234'); await pg.click('#goRules');
    await pg.click('#rRate'); await pg.waitForSelector('.kp:not([hidden])');
    const g = await pg.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); const b = document.getElementById('btnCreate').getBoundingClientRect(), k = document.querySelector('.kp:not([hidden])').getBoundingClientRect(); return [Math.round(b.bottom), Math.round(k.top)]; });
    ok('KPSP：鍵盤を開いて一番下へずらすと［部屋を作る］の下の端が鍵盤の上の端より上', g[1] > 0 && g[0] <= g[1], JSON.stringify(g));
    let hit = null; try { await pg.click('#btnCreate', { timeout: SELF ? 2000 : 5000 }); hit = true; } catch (e) { hit = String(e.message).split(String.fromCharCode(10))[0]; }
    ok('KPSP：鍵盤を開いたまま［部屋を作る］を押せる', hit === true, String(hit));
    await ctx.close(); }
  return { pass, fail, bad };
}
(async () => {
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await pw.webkit.launch();
  if (!SELF) {
    const r = await run(br, port);
    console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`yaki-e2e: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const W = [
    ['read() から yakitori を抜く', 'js/gamen-rules.mjs', "yakitori: r.yakitori === true, yakitori_pt:", "zz: 0, yakitori_ptx:"],
    ['pt 0 の見せ方を「あり」に', 'js/gamen-rules.mjs', "'あり・0 pt＝数えません'", "'<b>0</b> pt'"],
    ['off で NaN を残す', 'js/gamen-rules.mjs', "else if (r.yakitori !== true && !(Number.isInteger(r.yakitori_pt) && r.yakitori_pt >= 1 && r.yakitori_pt <= 999)) r.yakitori_pt = 0;", "else if (false) r.yakitori_pt = 0;"],
    ['A29 read() が払い方を落とす', 'js/gamen-rules.mjs', "yakitori_to: r.yakitori_to === undefined ? 'each' : r.yakitori_to };", "yakitori_to: 'each' };"],
    ['SHARE §1-3 作る部屋で url_token を送らない（止め S1 の前の形）', 'js/gamen-taikyoku.mjs', 'return name === null ? { url_token_hash: h } : { url_token_hash: h, url_token: token };', 'return { url_token_hash: h };'],
    ['SHARE §1-3 送る url_token が hash と合わない', 'js/gamen-taikyoku.mjs', '{ url_token_hash: h, url_token: token }', "{ url_token_hash: h, url_token: token.replace(/^./, (c) => (c === '0' ? '1' : '0')) }"],
    ['作る門を外す', 'js/gamen-taikyoku.mjs', "if (rules.yakitori === true && !(Number.isInteger", "if (false && !(Number.isInteger"],
    ['P-d read() が画面に出ない鍵を落とす（前の形）', 'js/gamen-rules.mjs', '      const out = { ...keep, players: r.players,', '      const out = { players: r.players,'],
    ['P-d 人数を替えても aka を前の人数のまま', 'js/gamen-rules.mjs', 'const x = swapPlayers(r, n, null); for', 'const x = { ...swapPlayers(r, n, null), aka: r.aka }; for'],
    ['3q 覚えの無い人数へ替えても前の覚えを持ち越す（前の形）', 'js/gamen-rules.mjs', "          else if (memory && typeof memory === 'object') { for", "          else if (false) { for"],
    ['P-c 箱を広げない', 'js/kenban.mjs', "  x.style.width = n > 6 ? 'calc(' + n + 'ch + 18px)' : '';", "  x.style.width = '';"],
    ['P-c 鍵盤を6桁に戻す', 'js/gamen-rules.mjs', 'const KP_MAX = { rRate: 10, rStart: 10, rReturn: 10,', 'const KP_MAX = { rRate: 6, rStart: 6, rReturn: 6,'],
    ['A2 custEdit の既定を true にする（作った後の画面で直せてしまう）', 'js/gamen-rules.mjs', 'sp, custEdit = false })', 'sp, custEdit = true })'],
    ['A2 名前の箱から出た時に描き直す（押した釦が消えて効かない）', 'js/gamen-rules.mjs', "    wireKeypad(el, { boxes: () => [...el.querySelectorAll('input.box')], spec: kpSpec", "    el.onfocusout = (e) => { if (e.target.dataset.tn !== undefined && !el._b) { el._b = 1; readBoxes(); render(); el._b = 0; } };\n    wireKeypad(el, { boxes: () => [...el.querySelectorAll('input.box')], spec: kpSpec"],
    ['A2 打った名前を写さずに描く', 'js/gamen-rules.mjs', 'items()[Number(x.dataset.tn)].name = btrim(x.value);', 'void 0;'],
    ['A2 人数を替えると手で足した項目を捨てる', 'js/gamen-rules.mjs', 'if (touched) r.tane_custom = JSON.parse(mine);', 'if (false) r.tane_custom = JSON.parse(mine);'],
    ['A2 名前を直すと id を作り直す', 'js/gamen-rules.mjs', 'items()[Number(x.dataset.tn)].name = btrim(x.value);', 'Object.assign(items()[Number(x.dataset.tn)], { name: btrim(x.value), id: newId() });'],
    ['A2 名前の箱の esc を外す', 'js/gamen-rules.mjs', `value="' + esc(x.name) + '" placeholder`, `value="' + x.name + '" placeholder`],
    ['A2［消す］で合計0でない項目も落とす', 'js/gamen-rules.mjs', 'items().filter((_, i) => i !== Number(b.dataset.tdel))', 'items().filter((x, i) => x.sum0 !== false && i !== Number(b.dataset.tdel))'],
    ['A2 作る門の項目の字を外す', 'js/gamen-taikyoku.mjs', "if (te) { $('cErr').textContent = te; return; }", ''],
    ['A2 対局を作る画面に custEdit を渡さない', 'js/gamen-taikyoku.mjs', 'readOnly: false, custEdit: true, memory', 'readOnly: false, memory'],
    ['KPSP 作る頁の外の空きを外す（中の空き＝釦より上に戻る）', 'taikyoku.html', '<div class="kp-sp" id="cKpSp" hidden></div>', ''],
    ['KPSP 外の空きを使わない（空きが無くなる）', 'js/kenban.mjs', "sp = spOut || host.querySelector('.kp-sp');", "sp = host.querySelector('.kp-sp');"],
  ];
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br, port).catch((e) => ({ fail: 1, bad: ["例外 " + String(e.message).split(String.fromCharCode(10))[0]] }));
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）');
    if (r.fail) red++;
  }
  console.log(`yaki-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length ? 0 : 1);
})();
