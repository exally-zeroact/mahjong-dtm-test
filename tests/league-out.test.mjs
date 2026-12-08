/* league-out.test.mjs — lib/league-out.mjs（LEAGUE-SHUURYOU 定め v11.1 §5：この端末に残ったリーグの送れていない点の帯）の期待値
 * 使い方: node tests/league-out.test.mjs  /  node tests/league-out.test.mjs --self-test（lib をわざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'lib', 'league-out.mjs');
const J = JSON.stringify;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function store(o) {
  const m = new Map(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => { m.delete(k); }, has: (k) => m.has(k) };
}
const U = 'u1';
const op = (x = {}) => ({ op_id: 'o' + Math.random(), ops: [{ op: 'cell_set' }], ...x });
const info = (league, rid) => ({ league, days: [], ...(rid ? { rid } : {}) });

async function run(L) {
  let p = 0, f = 0;
  const ok = (name, cond, got) => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (got !== undefined ? ' — ' + J(got) : '')); } };
  const ls = store({
    'mj-league-out:u1:LA': [op(), op()],                                   // 続いている・止まっていない・rid あり
    'mj-league-info:u1:LA': info({ name: 'A リーグ' }, 'R1'),
    'mj-league-out:u1:LB': [op({ sent_at: '2026-12-05T00:00:00Z' })],      // 終えた・先頭は送った印
    'mj-league-info:u1:LB': info({ name: 'B', ended_at: '2026-12-05T01:00:00Z' }, 'R1'),
    'mj-league-out:u1:LC': [op({ held: { err: 'conflict' } })],            // 続いている・先頭が止まった・控え無し
    'mj-league-out:u1:LD': [op()],                                          // 控え無し・止まっていない
    'mj-league-info:u1:LE': info({ name: 'E', voided: true }, 'R2'),
    'mj-league-out:u1:LE': [op()],                                          // 取り消したリーグ
    'mj-league-out:u1:LF': [],                                              // 空＝出さない
    'mj-league-out:u2:LA': [op()],                                          // 他の人＝出さない
    'mj-out:u1:R1': [op()],                                                 // 部屋の並び＝出さない
  });
  const s = L.scan(U, ls);
  const by = Object.fromEntries(s.map((x) => [x.lid, x]));
  ok('拾うのは u1 の空でないリーグの並びだけ（LA LB LC LD LE）', J(s.map((x) => x.lid)) === J(['LA', 'LB', 'LC', 'LD', 'LE']), s.map((x) => x.lid));
  ok('LA 続いている・止まっていない＝［開く］だけ・［捨てる］なし（送れば入る点を捨てさせない）', by.LA.canOpen && !by.LA.canDrop && by.LA.n === 2 && by.LA.name === 'A リーグ', by.LA);
  ok('LB 終えた＝［捨てる］あり・先頭は送った印', by.LB.canDrop && by.LB.sent === true, by.LB);
  ok('LC 先頭が止まった＝［捨てる］あり・控え無し＝［開く］なし・名は「リーグ」', by.LC.canDrop && !by.LC.canOpen && by.LC.name === 'リーグ', by.LC);
  ok('LD 控え無し・止まっていない＝どちらも無し', !by.LD.canDrop && !by.LD.canOpen, by.LD);
  ok('LE 取り消した＝［捨てる］あり', by.LE.canDrop, by.LE);
  ok('確かめの字：送った印あり＝「確かめられません」・「入りません」と言わない', /確かめられません/.test(L.confirmText(by.LB)) && !/入りません/.test(L.confirmText(by.LB)), L.confirmText(by.LB));
  ok('確かめの字：送った印なし＝「部屋には入りません」', /部屋には入りません/.test(L.confirmText(by.LE)), L.confirmText(by.LE));
  const hA = L.bandHtml(by.LA, esc, null), hD = L.bandHtml(by.LD, esc, null), hB = L.bandHtml(by.LB, esc, 'LB');
  ok('帯 LA：字・［開く］の先＝taikyoku.html?room=R1&league=LA・捨てる釦なし', /まだ保存されていない点が 2 件/.test(hA) && !/送れていない点/.test(hA) && hA.includes('taikyoku.html?room=R1&amp;league=LA'.replace('&amp;', '&')) && !hA.includes('data-lgdrop'), hA);
  ok('帯 LD：「この端末では確かめられません」を足す（黙らない）', hD.includes('この端末では確かめられません'), hD);
  ok('帯 LB 確かめ中：［捨てる］［やめる］と確かめの字', hB.includes('data-lgdrop2="LB"') && hB.includes('data-lgno') && hB.includes('確かめられません'), hB);
  ok('名前は esc される', L.bandHtml({ ...by.LA, name: '<b>' }, esc, null).includes('&lt;b&gt;'));
  L.drop(U, 'LB', ls);
  ok('drop はそのリーグの並びだけ消す（他のリーグ・控え・部屋の並びは残る）', !ls.has('mj-league-out:u1:LB') && ls.has('mj-league-info:u1:LB') && ls.has('mj-league-out:u1:LA') && ls.has('mj-out:u1:R1') && ls.has('mj-league-out:u2:LA'));
  ok('drop の後は帯に出ない', !L.scan(U, ls).some((x) => x.lid === 'LB'));
  ok('uid 無し＝何も拾わない', J(L.scan(null, ls)) === '[]');
  return { p, f };
}

const MUT = [
  ['続いているリーグにも［捨てる］', 'canDrop: over || !!head.held', 'canDrop: true'],
  ['送った印を見ない', 'return it.sent\n', 'return false\n'],
  ['他の人の並びも拾う', "const p = OUT_P(uid), out = [];", "const p = 'mj-league-out:', out = [];"],
  ['rid を見ない', 'canOpen: !!rid', 'canOpen: true'],
];

if (process.argv.includes('--self-test')) {
  const src = fs.readFileSync(LIB, 'utf8');
  let p = 0, f = 0;
  for (const [name, a, b] of MUT) {
    if (!src.includes(a)) { f++; console.log('  ✗ 壊しの目当てが無い: ' + name); continue; }
    const tmp = path.join(ROOT, 'lib', '.league-out.mut.' + process.pid + '.mjs');
    fs.writeFileSync(tmp, src.replace(a, b));
    try {
      let r; try { r = await run(await import(pathToFileURL(tmp).href + '?m=' + p + '_' + f)); } catch { r = { f: 1 }; } // 壊した lib で落ちる＝赤
      if (r.f > 0) { p++; console.log('  ✓ 壊し「' + name + '」は赤'); } else { f++; console.log('  ✗ 壊し「' + name + '」が緑のまま'); }
    } finally { fs.unlinkSync(tmp); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f));
  process.exit(f ? 1 : 0);
} else {
  const r = await run(await import(pathToFileURL(LIB).href));
  console.log('\n' + r.p + ' passed, ' + r.f + ' failed');
  process.exit(r.f ? 1 : 0);
}
