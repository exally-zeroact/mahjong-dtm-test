/* err-ji-sites.test.mjs — 4o（4o_sadame v5.1）：客に英字のコード・鍵・英語の文を見せない（字が出る所の見張り）
 * js/*.{mjs,js} と lib/*.{mjs,js} の、コメントでない行を 6つの形で拾う（paren・kagi・emsg・retm・orcode・labelk）。
 * 拾った行は KEEP（客に出ない中の値・数と名前だけの括弧＝36行（SHARE v2.1 doShare の中の値 1行を足した・5x：取り消したリーグの畳みの行を外し、league_delete の中の値 2行を足した・LGEND P2：league_end の中の値 1行・打ちかけの直しの枚の1行（卓・名前・数だけ）・sendLgEnd の網の失敗の中の値 1行を足した）・字そのまま）の中に在る時だけ緑。
 *   直した 33 か所の元の字に戻った・新しく同じ形で漏らした ＝ 赤。
 * 自己確認（毎回走る）：直す前の 33 行を1つずつその file の写し（メモリの中）に足すと、33/33 が赤になるか。
 * ★見る範囲は この 6 つの形だけ★：'：' + esc(r.err) やテンプレートの ${r.err} のような形の外の漏れは拾わない
 *   （errText・ruleKeyErr・closeErrText・gateText の字そのものは err-ji.test.mjs が全コードで見る）。
 * KEEP の行を書き換えたら、その行は赤になる＝中身を見て、客に出ないならここの KEEP を直す。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHAPES = [
  ['paren', /（'\)? *\+/],
  ['kagi', /'[^']*「' *\+ *[\w.]+\.(err|why|what|key)\b/],
  ['emsg', /e\.message/],
  ['retm', /^\s*return m;\s*$/],
  ['orcode', /\|\| *[\w.]+\.(err|why|what|detail)\b(?! *[\]\(=!<>&?.:])/],
  ['labelk', /\[k\] *\|\| *k\b/],
];
// [file, 字そのまま（前後の空白を除く）]＝客に出ない（4o_table_v5.json の KEEP）
const KEEP = [
  ["js/exally-login.js","var m = String((e && e.message) || e || \"\");"],
  ["js/gamen-core.mjs","return /JWT expired|invalid JWT|JWSError|not authenticated/i.test(String(e.message || ''));"],
  ["js/gamen-core.mjs","const call = async () => { try { const b = sb().rpc(fn, args); return await (as && b && typeof b.setHeader === 'function' ? b.setHeader(OWNER_H, as) : b); } catch (e) { return { error: { message: String((e && e.message) || e) } }; } };"],
  ["js/gamen-core.mjs","const at = res && (res.at || res.what);"],
  ["js/gamen-core.mjs","const at = res && (res.at || res.what);"],
  ["js/gamen-core.mjs","const at = res && (res.at || res.what);"], // 5x errText league_delete（中の値）
  ["js/gamen-core.mjs","const at = res && (res.at || res.what);"], // LGEND P2 errText league_end（中の値）
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"], // LGEND P2 sendLgEnd（中の値・字は errText）
  ["js/gamen-room.mjs","if (v) { const t = st.tables.find((y) => y.table_id === fixing.t); L.push('直しかけの枚（' + ((t && t.label) || '卓') + ' ' + nameOf(fixing.m) + ' ' + (KN[fixing.kind] || custName(fixing.t, fixing.kind)) + ' ' + v + '枚）'); }"], // LGEND P2 grabDrafts（卓・名前・数だけ）
  ["js/gamen-league.mjs","const e = (res && res.err) || 'net', at = res && (res.at || res.what);"], // 5x sendDel（中の値）
  ["js/gamen-taikyoku.mjs","const e = res.err, at = res.at || res.what;"], // SHARE v2.1 doShare（中の値・比べるだけ・字は errText）
  ["js/gamen-league.mjs","const e = (res && res.err) || 'net', at = res && (res.at || res.what);"],
  ["js/gamen-room.mjs","} catch (e) { return { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","} catch (e) { return { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","const missT = (seats) => { const ms = p.seats.filter((m) => typed(m) !== null && !seats.includes(m)); return ms.length ? '（' + ms.map((m) => nameOf(m) + ' ' + boxNum(typed(m)) + '点').join('・') + ' は、この回に居ないので入れていません）' : ''; }; // 4n 止め2"],
  ["js/gamen-room.mjs","entry.note = other.length ? '他の端末が先に ' + noT + 'を入れました（' + other.join('・') + '）' : '他の端末が先に ' + noT + 'を始めました。空いた所に打った点を入れました。';"],
  ["js/gamen-room.mjs","const ruleChangedText = (v) => { const k = uptoOf(v), r = v.rows.find((y) => y.no === k); return k > 0 ? 'ルールが変わりました（' + hanText(table && table.table_id, r ? r.hanchan_id : null, k) + 'まで前のルール）' : 'ルールが変わりました'; }; // 5w §5"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","'<button class=\"btn btn-main\" id=\"rNdSend\">名前を変えて送る</button><button class=\"btn btn-line\" id=\"rNdDrop\">捨てる（' + nm + 'さんの点は入りません）</button></div>';"],
  ["js/gamen-room.mjs","h += '<div class=\"r-tc\" id=\"tAll\"><div class=\"r-tc-h\">全体の順位　' + esc(lgName) + '<span class=\"r-nw\">（' + rbH + '・' + r.count + '半荘）</span></div><div class=\"r-tc-wrap\"><table><tr><th>順位</th><th>' + (rkAll ? '合計' : 'ポイント') + '</th>' + (avg ? '<th>' + rbH + '</th>' : '') + '<th>半荘</th></tr>'; // CHIPUCHIWAKE v1.3（12-14 司さん）：［ポイント］［合計］で見せる数だけ替える（並びは lib のポイントのまま）"], // CHIPUCHIWAKE v1.3＋直し2 全体の順位の頭（名前・数だけ・切り替えで見出しだけ替わる）
  ["js/gamen-room.mjs","h += '<div class=\"r-tc\" id=\"tAll\"><div class=\"r-tc-h\">この対局の順位<span class=\"r-nw\">（' + (rkAll ? '合計' : 'ポイント') + '・' + n + '半荘）</span></div><div class=\"r-tc-wrap\"><table><tr><th>順位</th><th>' + (rkAll ? '合計' : 'ポイント') + '</th><th>半荘</th></tr>';"], // TOCHU-FUTSUU v1 普通の対局の途中経過の頭（名前・数だけ）
  ["js/gamen-room.mjs","h += '<button type=\"button\" class=\"r-tk\" data-tk=\"' + esc(t.table_id) + '\" aria-pressed=\"' + (t.table_id === on) + '\">' + esc(t.label || '卓') + (alt ? '<small>（' + esc(playersLabel(chainLast(t).rules)) + '）</small>' : '') + '</button>';"],
  ["js/gamen-room.mjs","if (mb0) h += '<div class=\"r-red\" id=\"rMochiBack\"><b>' + esc(mb0.name) + 'さんは前に名簿から消した人です。同じ人ですか？</b></div><button type=\"button\" class=\"btn btn-main\" id=\"mBack\"' + (mochiBackH.busy ? ' disabled' : '') + '>同じ人（' + esc(mb0.name) + 'を戻す）</button><button type=\"button\" class=\"btn btn-line\" id=\"mOther\">別の人（名前を変えて登録 例：' + esc(mb0.name) + '2）</button>' + (mochiBackH.msg ? '<p class=\"err\" id=\"mBackErr\">' + esc(mochiBackH.msg) + '</p>' : '');"],
  ["js/gamen-room.mjs","const cellsWho = (hid, seats) => { const h = st.hanchans.find((x) => x.hanchan_id === hid); const nm = h && Array.isArray(seats) ? seats.map((i) => nameOf(h.seats[i])).filter(Boolean) : []; return nm.length ? '（' + nm.join('・') + '）' : ''; };"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","const e = res.err, at = res.at || res.what;"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","'<button class=\"btn btn-main\" id=\"pBack\" data-m=\"' + esc(gone.member_id) + '\"' + (backH.busy ? ' disabled' : '') + '>同じ人（' + esc(gone.name) + 'を戻して入れる）</button>' +"],
  ["js/gamen-room.mjs","catch (e) { res = { error: { message: String((e && e.message) || e) } }; }"],
  ["js/gamen-room.mjs","if (Object.prototype.hasOwnProperty.call(KN, m.what)) return pre + KN[m.what] + 'の合計が ' + fmtCnt(m.diff) + ' で合いません（' + (m.what === 'yaki' || m.what === 'tobi' ? KN[m.what] : 'チップ・祝儀') + 'を入れていません）';"],
  ["js/gamen-room.mjs","h += '<div class=\"r-red\"><b>まだ精算できない所が変わりました（' + lastMissing.length + ' → ' + s.missing.length + ' か所）</b></div>' + goBtn;"], // SETSUMEI v2 W7（数だけの括弧）
  ["js/gamen-room.mjs","h += '<div class=\"r-red\"><b>終えた後に変わりました（' + chWho.length + '人）</b><span>' + chWho.map((m) => esc(s.name(m))).join('・') + '</span></div>';"],
  ["js/gamen-room.mjs","h += '<p class=\"sec\">誰が誰に（' + pay.length + '回' + (viewSnap ? '' : 'で済む') + '）</p>';"],
  ["js/gamen-taikyoku.mjs","const err = d && d.ok === false ? d.err : e && (e.status === 401 || res.status === 401 || /jwt/i.test(e.message || '')) ? 'mj_session' : 'net';"],
  ["lib/outbox.mjs","const msg = String(e.message || '');"],
  ["js/gamen-room.mjs","if (M.length) h += '<span class=\"r-lg-q\" id=\"' + pre + 'LgEndBox\">まだ精算できない所があります（' + M.length + ' か所）。このまま終えると、リーグの精算は出ません。</span>';"], // SETSUMEI v2（数だけの括弧）
  ["js/gamen-room.mjs","const goBtn = s.missing.length && ended ? '<div class=\"r-red\" id=\"sMiss\"><b>まだ精算できない所があります（' + s.missing.length + ' か所）。精算は出ません</b>' + s.missing.map((m) => '<span>・' + esc(mt(m)) + '</span>').join('') + '</div>' // v7：終えたリーグは #sGo を出さない（行だけ）"], // SETSUMEI v2（数だけの括弧）
  ["js/gamen-room.mjs",": s.missing.length ? '<button class=\"r-red r-red-btn\" id=\"sGo\"><b>まだ精算できない所があります（' + s.missing.length + ' か所）</b>' + s.missing.map((m) => '<span>・' + esc(mt(m)) + '</span>').join('') + '<span class=\"r-link\">押すとその場所へ</span></button>' : '';"], // SETSUMEI v2（数だけの括弧）
  ["js/gamen-room.mjs","? '<button class=\"btn btn-line\" id=\"sBack\">戻って入れる</button><p class=\"r-check bad\" id=\"sCloseQ\">まだ精算できない所があります（' + s.missing.length + ' か所）。このまま終えると、この対局の精算は出ません。</p><button class=\"btn btn-main\" id=\"sClose2\"' + cz + bz + '>' + endW(d.sid, '対局終了') + '</button>'"], // SETSUMEI v2（数だけの括弧）
  ["js/gamen-room.mjs","g += (many ? '<p class=\"r-rk-t\" data-tk=\"' + esc(x.t.table_id) + '\">' + esc(x.t.label || '卓') + (alt ? '<small>（' + esc(kl) + '）</small>' : '') + '</p>' : '') + tb;"], // RIREKI 対局履歴の卓の見出し（卓の名＋（3人）等＝playersLabel の字だけ）
];
// [file, 直す前の字]＝自己確認で足す（4o_table_v5.json の FIX）
const OLD = [
  ["js/exally-login.js","return m;"],
  ["js/gamen-core.mjs","if (!['write:rn1m', 'write:u1m', 'write:ur1m'].includes(w)) return '書ける数を越えました（' + w + '）。時間をおいてもう一度押してください。';"],
  ["js/gamen-core.mjs","return '入れた物が足りません（' + (w || '?') + '）。';"],
  ["js/gamen-core.mjs","case 'server': return '倉庫で止まりました（' + (res.detail || '') + '）。';"],
  ["js/gamen-core.mjs","default: return '止まりました（' + (e || '?') + '）。';"],
  ["js/gamen-core.mjs","export function ruleLabel(k) { return RULE_LABEL[k] || k; }"],
  ["js/gamen-league.mjs","if (!chk.ok) return { err: RULE_ERR[chk.err] || ('ルールの「' + chk.err + '」が入れられません。') };"],
  ["js/gamen-league.mjs","if (!c2.ok) return { err: RULE_ERR[c2.err] || ('ルールの「' + c2.err + '」が入れられません。') };"],
  ["js/gamen-league.mjs","needLogin(start, () => show('vLogin')).catch((e) => { $('vList').hidden = false; $('vList').innerHTML = '<p class=\"err\">止まりました：' + esc(e.message) + '</p>'; });"],
  ["js/gamen-room.mjs","else { startOp = null; fail = LG ? errText(d && typeof d === 'object' ? d : { err: s.err }, 'league') || '始められませんでした（' + s.err + '）。' : '始められませんでした（' + s.err + '）。'; }"],
  ["js/gamen-room.mjs",": '書ける数を越えたので止めました（' + (w || '?') + '）。この点は送れていません。');"],
  ["js/gamen-room.mjs","else h += '<div class=\"r-red\" id=\"rHeld\"><b>未送信 ' + hi.n + ' 件・この書き込みは入れられません（' + esc(HELD_WHY[hi.why] || hi.why) + '）</b><button class=\"btn btn-line\" id=\"rDrop\">捨てる</button></div>';"],
  ["js/gamen-room.mjs","if (!r.ok) { takuMsg = r.err === 'settled' ? SETTLED_T : r.msg || errText(r, 'league') || '卓を' + (v ? '消せ' : '戻せ') + 'ませんでした（' + r.err + '）'; render(); return; }"],
  ["js/gamen-room.mjs","if (!r.ok) { takuMsg = r.msg || errText(r, 'league') || '卓を足せませんでした（' + r.err + '）'; render(); return; }"],
  ["js/gamen-room.mjs","else mochiMsg = r.at === 'member_id' ? '名簿にいないので、入れられませんでした' : r.msg || '入れられませんでした（' + r.err + '）';"],
  ["js/gamen-room.mjs","return r.no + '回目：入れ直してください（' + r.why + '）';"],
  ["js/gamen-room.mjs","if (!chk.ok) return err(RULE_ERR[chk.err] || ('ルールの「' + chk.err + '」が入れられません。'));"],
  ["js/gamen-room.mjs","const ruleErrText = (r) => (r && r.err === 'settled' ? 'この日は終わっています。ルールは変えられません' : 'ルールを変えられません（' + (HELD_WHY[r && r.err] || (r && r.err) || '?') + '）'); // A35 2-4：締めた日の字 // A35 §7-4：倉庫・lib はルール変えをチップ等で止めない（bad at extras の字は無い）"],
  ["js/gamen-room.mjs","histMsg = '履歴を読めませんでした（' + errText(d && typeof d === 'object' ? d : { err: 'net' }) + '）';"],
  ["js/gamen-room.mjs","if (!r.ok) { histMsg = r.err === 'conflict' ? HIST_NG : r.msg || errText(r, 'league') || '取り消せませんでした（' + r.err + '）'; render(); return; }"],
  ["js/gamen-room.mjs","return say(errText(d || {}, 'room') || '出られませんでした（' + s.err + '）');"],
  ["js/gamen-room.mjs","if (!c.ok) return err('入れられません（' + c.why + '）。');"],
  ["js/gamen-room.mjs","if (!r.ok) { if (r.err === 'conflict' && localConflict(ops, r)) return; eErrSay().textContent = r.msg ? r.msg : '入れられません（' + r.err + '）。'; return; } // 4n：生の JSON を出さない"],
  ["js/gamen-room.mjs","return pre + '知らない項目（' + String(m.what) + '）の合計が合いません';"],
  ["js/gamen-room.mjs","if (!s.ok || d.bigNg) { el.innerHTML = top + '<div class=\"r-red\"' + (s.err === 'big' || d.bigNg ? ' id=\"sBig\"' : '') + '><b>' + (s.err === 'voided' ? 'この対局は取り消されています（精算は出しません）' : s.err === 'big' || d.bigNg ? BIG_TEXT : '精算を出せません（' + esc(s.err) + '）') + '</b></div>'; wireBands(); return; } // A18 §2：big＝払う表も1人ずつも出さない"],
  ["js/gamen-room.mjs","const errLine = closeErr ? '<div class=\"r-red\"><b>' + (closeErr === HELD_GATE ? esc(HELD_GATE) : endW(d.sid, '対局終了を残せませんでした（') + esc(closeErr) + '）') + '</b></div>' : '';"],
  ["js/gamen-room.mjs","if (!r.ok) { fixing = { ...fixing, err: r.msg || '入れられませんでした（' + r.err + '）' }; render(); return; }"],
  ["js/gamen-room.mjs","closeErr = r.ok ? null : (r.msg || r.err || '?');"],
  ["js/gamen-senseki.mjs","needLogin(start).catch((e) => { $('vStats').hidden = false; $('vStats').innerHTML = '<p class=\"err\">止まりました：' + esc(e.message) + '</p>'; });"],
  ["js/gamen-taikyoku.mjs","if (!chk.ok) { $('cErr').textContent = RULE_ERR[chk.err] || ('ルールの「' + chk.err + '」が入れられません。'); return; }"],
  ["js/gamen-taikyoku.mjs","needLogin(start, () => show('vLogin')).catch((e) => { obi('止まりました：' + esc(e.message), 'err'); });"],
  ["js/tensu.js","if (!r.ok) return `<p class=\"err\" id=\"err\">${ERR[r.err] || r.err}${r.err === 'flags' && r.why ? '：' + (WHY[r.why] || r.why) : ''}</p>`;"],
  ["lib/room-state.mjs","export const gateText = (g) => (g.mode === 'newer' ? NEWER_TEXT : 'この部屋のルールが読めません（' + g.why + '）');"],
];
let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
function readTree() {
  const files = {};
  for (const sub of ['js', 'lib']) for (const n of fs.readdirSync(path.join(ROOT, sub)).filter((x) => /\.(mjs|js)$/.test(x)).sort()) files[sub + '/' + n] = fs.readFileSync(path.join(ROOT, sub, n), 'utf8');
  return files;
}
function leaks(files) {
  const left = new Map();
  for (const [fl, t] of KEEP) { const k = fl + '\u0000' + t; left.set(k, (left.get(k) || 0) + 1); }
  const out = [];
  for (const [fl, s] of Object.entries(files)) s.split(/\r?\n/).forEach((t, i) => {
    if (/^\s*(\/\/|\*)/.test(t) || !SHAPES.some(([, re]) => re.test(t))) return;
    const k = fl + '\u0000' + t.trim();
    if (left.get(k) > 0) left.set(k, left.get(k) - 1); else out.push(fl + ':' + (i + 1) + ' ' + t.trim().slice(0, 120));
  });
  return out;
}
console.log('err-ji-sites（6つの形・js/ と lib/）');
ok('KEEP は 44 行・OLD は 33 行', KEEP.length === 44 && OLD.length === 33, KEEP.length + '/' + OLD.length);
const tree = readTree();
ok('js/ と lib/ を読んだ', Object.keys(tree).some((k) => k.startsWith('js/')) && Object.keys(tree).some((k) => k.startsWith('lib/')));
const now = leaks(tree);
ok('今の木に 漏れ 0', now.length === 0, now.join(' | '));
let red = 0;
OLD.forEach(([fl, t], i) => {
  if (!(fl in tree)) return;
  const copy = { ...tree, [fl]: tree[fl] + '\r\n' + t + '\r\n' };
  if (leaks(copy).length > 0) red++; else console.log('    自己確認が緑のまま: ' + (i + 1) + ' ' + fl);
});
ok('自己確認：直す前の字を1つずつ戻すと赤 ' + red + '/' + OLD.length, red === OLD.length);
console.log(p + ' ok / ' + f + ' ng');
console.log('KEKKA ' + JSON.stringify({ passed: p, failed: f, mimiso: 0 }));   // ci-3tsu の約束の行（4o の段が「読めない」だった）
process.exitCode = f ? 1 : 0;
