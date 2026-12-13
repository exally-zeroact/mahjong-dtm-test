/* onebad.test.mjs — ONEBAD（memory/mahjong_tataki_2026-11-20/onebad_sadame_v1.md v2 §1・§5）
 * 倉庫の一覧の1つが形の合わない物でも頁が白くならない／悪い組を吸う・変える道を塞ぐ、を期待値で見る。
 *  lib/name-group.mjs  namesRes（悪い組・ぶつかる組はその組だけ外す・先を残す・droppedKeys）・canAct
 *  lib/list-safe.mjs   leagueOk・leaguesShown・leaguesAllOk・pageKey
 *  画面の繋ぎ（js/gamen-*.mjs が上の部品を使っているか）
 * 使い方: node tests/onebad.test.mjs  /  node tests/onebad.test.mjs --self-test（lib をわざと壊して赤になるか） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIBG = path.join(ROOT, 'lib', 'name-group.mjs');
const LIBL = path.join(ROOT, 'lib', 'list-safe.mjs');
const J = JSON.stringify;
const KA = 'a 0123456789abcdec';
const G1 = { group_id: 'g1', shown_name: '司', keys: ['つかさ', 'もりかわ'] };
const G2 = { group_id: 'g2', shown_name: 'エー', keys: ['えー'] };
const G3 = { group_id: 'g3', shown_name: 'ビー', keys: [KA, 'びー'] };
const res = (groups) => ({ ok: true, rev: 4, groups });
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

async function run(LG, LS, quiet) {
  let p = 0, f = 0;
  const ok = (n, c, why) => { if (c) { p++; if (!quiet) console.log('  ✓ ' + n); } else { f++; if (!quiet) console.log('  ✗ ' + n + (why ? ' — ' + why : '')); } };
  const nr = (g) => LG.namesRes(res(g));

  if (!quiet) console.log('■ namesRes：悪い組はその組だけ外す（N1）');
  ok('全部良い＝そのまま・droppedKeys 空', J(nr([G1, G2, G3])) === J({ rev: 4, groups: [G1, G2, G3], droppedKeys: [] }), J(nr([G1, G2, G3])));
  ok('返し自体の形が違う＝null（ok でない・rev が負・groups が配列でない）', LG.namesRes({ ok: false }) === null && LG.namesRes({ ok: true, rev: -1, groups: [] }) === null && LG.namesRes({ ok: true, rev: 1, groups: {} }) === null && LG.namesRes(null) === null);
  ok('key の形が悪い組（ヤノ）だけ外す・残りは返す', J(nr([G1, { group_id: 'gx', shown_name: 'や', keys: ['ヤノ', 'えー2'] }, G2])) === J({ rev: 4, groups: [G1, G2], droppedKeys: ['ヤノ', 'えー2'] }), J(nr([G1, { group_id: 'gx', shown_name: 'や', keys: ['ヤノ', 'えー2'] }, G2])));
  ok('出す名前が悪い組（21字・空白だけ）を外す', J(nr([{ ...G2, shown_name: 'あ'.repeat(21) }, G1]).groups) === J([G1]) && J(nr([{ ...G2, shown_name: ' ' }]).droppedKeys) === J(['えー']));
  ok('group_id が字でない・空・keys が空・同じ key が2回の組を外す', nr([{ ...G2, group_id: 3 }]).groups.length === 0 && nr([{ ...G2, group_id: '' }]).groups.length === 0
    && nr([{ ...G2, keys: [] }]).groups.length === 0 && J(nr([{ ...G2, keys: ['えー', 'えー'] }])) === J({ rev: 4, groups: [], droppedKeys: ['えー'] }));
  ok('物でない組（null・字）は外し、key の無い物は droppedKeys に何も足さない', J(nr([null, 'x', G1])) === J({ rev: 4, groups: [G1], droppedKeys: [] }));
  ok('先の組と同じ key＝後の組を外す（先を残す）', J(nr([G1, { group_id: 'g9', shown_name: 'x', keys: ['もりかわ', 'しん'] }])) === J({ rev: 4, groups: [G1], droppedKeys: ['もりかわ', 'しん'] }));
  ok('先の組と同じ group_id＝後の組を外す（先を残す）', J(nr([G2, { ...G1, group_id: 'g2' }])) === J({ rev: 4, groups: [G2], droppedKeys: ['つかさ', 'もりかわ'] }));
  ok('外した組の key は後の良い組を止めない（先に外れた組は「使った」に数えない）', J(nr([{ ...G1, shown_name: '' }, { group_id: 'g5', shown_name: 'つ', keys: ['つかさ'] }]).groups.map((g) => g.group_id)) === J(['g5']));
  ok('返す組は写し（元の keys を変えても返しは変わらない）', (() => { const g = { ...G2, keys: ['えー'] }; const r = nr([g]); g.keys.push('zz'); return J(r.groups[0].keys) === J(['えー']); })());

  if (!quiet) console.log('■ canAct：外した組の key を含む行は釦を出さない');
  ok('外した key を含む＝false・含まない＝true', LG.canAct(['つかさ'], ['つかさ', 'x']) === false && LG.canAct(['つかさ', 'もりかわ'], ['もりかわ']) === false && LG.canAct(['えー'], ['つかさ']) === true);
  ok('droppedKeys が空・無い＝true／keys が配列でない＝false', LG.canAct(['えー'], []) === true && LG.canAct(['えー'], undefined) === true && LG.canAct(null, []) === false);

  if (!quiet) console.log('■ list-safe：リーグの一覧（N4・N5）');
  const L1 = { league_id: 'l1' }, L2 = { league_id: 'l2', voided: true }, BAD = [null, 'x', {}, { league_id: '' }, { league_id: 7 }];
  ok('leagueOk＝物で league_id が空でない字', LS.leagueOk(L1) && !BAD.some(LS.leagueOk) && !LS.leagueOk([]));
  ok('leaguesShown＝形の合う物だけ・順はそのまま・配列でない＝[]', J(LS.leaguesShown([L1, ...BAD, L2])) === J([L1, L2]) && J(LS.leaguesShown(null)) === '[]' && J(LS.leaguesShown({})) === '[]');
  ok('leaguesAllOk＝全部合う時だけ true（1つ悪い・配列でない＝false・空＝true）', LS.leaguesAllOk([L1, L2]) && LS.leaguesAllOk([]) && !LS.leaguesAllOk([L1, null]) && !LS.leaguesAllOk([L1, { league_id: '' }]) && !LS.leaguesAllOk(undefined));

  if (!quiet) console.log('■ list-safe：頁送りの鍵（N6）');
  ok('今の一覧＝last_write_at・無ければ created_at', J(LS.pageKey({ room_id: 'r1', last_write_at: 't2', created_at: 't1' }, false)) === J({ at: 't2', id: 'r1' }) && J(LS.pageKey({ room_id: 'r1', created_at: 't1' }, false)) === J({ at: 't1', id: 'r1' }));
  ok('消した一覧＝deleted_at（last_write_at は見ない）', J(LS.pageKey({ room_id: 'r1', deleted_at: 'd1', last_write_at: 't2' }, true)) === J({ at: 'd1', id: 'r1' }) && LS.pageKey({ room_id: 'r1', last_write_at: 't2' }, true) === null);
  ok('作れない＝null（行が物でない・room_id が無い／空・時刻が無い／字でない）', LS.pageKey(null, false) === null && LS.pageKey('x', false) === null && LS.pageKey({ last_write_at: 't' }, false) === null
    && LS.pageKey({ room_id: '', last_write_at: 't' }, false) === null && LS.pageKey({ room_id: 'r' }, false) === null && LS.pageKey({ room_id: 'r', last_write_at: 5 }, false) === null);

  if (!quiet) console.log('■ 画面の繋ぎ');
  const sen = src('js/gamen-senseki.mjs'), lg = src('js/gamen-league.mjs'), home = src('js/gamen-home.mjs'), room = src('js/gamen-room.mjs');
  ok('戦績：まとめる候補と［名前を変える］が canAct(…, names.droppedKeys) を見る', /canAct\(y\.keys, names\.droppedKeys\)/.test(sen) && /function nameActHtml\(x\) \{\n\s*if \(!canAct\(x\.keys, names\.droppedKeys\)\) return '';/.test(sen));
  ok('リーグ：一覧と点の印は leaguesShown・外すの名簿は leaguesAllOk で止める', (lg.match(/leaguesShown\(x\.read\.leagues\)/g) || []).length === 4 /* LGNOROOM v5：同じ名前を部屋をまたいで数える所も leaguesShown・LGSHARE：隠れた部屋のリーグの名を控える所も */ && /if \(!leaguesAllOk\(x\.read\.leagues\)\) \{ x\.mm = \{ err: true \}/.test(lg));
  ok('リーグ：頁の鍵が作れない＝読めなかった字（白くしない）', /before = pageKey\(res\.rooms\[res\.rooms\.length - 1\], false\);\s*\/\/[^\n]*\n\s*if \(!before\) \{ listMsg = /.test(lg));
  ok('ホーム：頁の鍵が作れない＝{ ok:false, err:net }', /before = pageKey\(res\.rooms\[res\.rooms\.length - 1\], deleted\);[^\n]*\n\s*if \(!before\) return \{ ok: false, err: 'net' \};/.test(home));
  ok('対局：名簿の消すは leaguesAllOk で止める', /if \(Array\.isArray\(d\.leagues\) && !leaguesAllOk\(d\.leagues\)\) \{ mb\.mm = \{ err: true \}/.test(room));
  return { p, f };
}

const self = process.argv.includes('--self-test');
if (!self) {
  const LG = await import(pathToFileURL(LIBG).href);
  const LS = await import(pathToFileURL(LIBL).href);
  const { p, f } = await run(LG, LS, false);
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
} else {
  const sG = fs.readFileSync(LIBG, 'utf8').replace(/\r\n/g, '\n');
  const sL = fs.readFileSync(LIBL, 'utf8').replace(/\r\n/g, '\n');
  const MUT = [
    ['G', '外さず頁ごと null（前の形）', 'continue;\n    }\n    ids.add', 'return null;\n    }\n    ids.add'],
    ['G', 'ぶつかる時に先を外して後を残す', 'if (!shapeOk || ids.has(g.group_id) || g.keys.some((k) => used.has(k))) {', 'if (!shapeOk) {'],
    ['G', 'droppedKeys を空で返す', 'droppedKeys: [...dropped]', 'droppedKeys: []'],
    ['G', 'key の形を見ない', '&& g.keys.every(keyOk) &&', '&&'],
    ['G', 'canAct がいつも true', 'return !keys.some((k) => d.has(k));', 'return true;'],
    ['L', 'leaguesAllOk がいつも true', 'Array.isArray(arr) && arr.every(leagueOk)', 'true'],
    ['L', 'leaguesShown が外さない', 'arr.filter(leagueOk)', 'arr'],
    ['L', 'pageKey が null を返さない（時刻を見ない）', 'return isStr(at) ? { at, id: last.room_id } : null;', 'return { at, id: last.room_id };'],
    ['L', '消した一覧でも last_write_at を使う', 'deleted ? last.deleted_at : ', ''],
  ];
  let red = 0;
  if ((await run(await import(pathToFileURL(LIBG).href), await import(pathToFileURL(LIBL).href), true)).f) { console.log('✗ 壊す前から赤'); process.exit(1); }
  for (const [i, [w, name, a, b]] of MUT.entries()) {
    const s = w === 'G' ? sG : sL;
    if (!s.includes(a)) { console.log('✗ 壊す所が無い: ' + name); continue; }
    const tmp = path.join(ROOT, 'lib', `.onebad.mm.${process.pid}.${i}.mjs`);
    fs.writeFileSync(tmp, s.replace(a, b));
    try {
      const m = await import(pathToFileURL(tmp).href + '?' + i);
      const LG = w === 'G' ? m : await import(pathToFileURL(LIBG).href);
      const LS = w === 'L' ? m : await import(pathToFileURL(LIBL).href);
      let f; try { ({ f } = await run(LG, LS, true)); } catch { f = 1; } // 壊した lib で投げた＝赤
      if (f > 0) { red++; console.log('✓ 壊すと赤: ' + name + '（' + f + '）'); } else console.log('✗ 壊しても緑: ' + name);
    } finally { fs.unlinkSync(tmp); }
  }
  console.log(`自己確認: ${red}/${MUT.length}`);
  process.exit(red === MUT.length ? 0 : 1);
}
