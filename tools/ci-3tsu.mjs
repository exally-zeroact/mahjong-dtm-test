/* ci-3tsu.mjs — （rakually-test の写し＋麻雀で「自己確認: a/b」を約束の行に足した・11-22 件5-a'）★GitHub の run の 緑を 4つ組に 割る★（走らせず・ログを 読むだけ）
 * ============================================================================
 * ★なぜ★ … 「CI success・256段」は ★中で 抜けた段（未測定）を 割っていない 盛り★。
 *   同じ _bunrui を GitHub の ログに 当てて、測った/一部抜け/丸ごと抜け/読めない/exit0failed に 割る。
 * ★使い方★ … node tools/ci-3tsu.mjs [--run=<id>]   （--run 無しは main の 最新 CI）
 * ★注★ … ブラウザ/倉庫の 段は CI では 抜ける（鍵が 無い）＝★この 本数には 入らない★
 *   （網の 側の 本数は bunrui を oshu-mae に 配線した 後の 押しで 出る）。
 */
import { spawnSync } from 'node:child_process';
import { bunrui, OKE_JUN, danNoKetsuron } from './_bunrui.mjs';

const gh = (args) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) { console.error('gh ' + args.join(' ') + ' が 失敗:\n' + (r.stderr || '')); process.exit(2); }
  return r.stdout || '';
};
/* 12-02 ★ログは job ごとに 1本ずつ 引く★（34脚の run の 再実行分で `gh run view --log` が「too many API requests」で 断られ、抜けた段を 数えられなかった）。
   断られたら 間を あけて 引き直す（5秒→10→20→40→80）。それでも 引けない job は 黙って 落とさず 止める（exit 2）。 */
const matsu = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const KOTOWARI = /too many|rate limit|HTTP 429|HTTP 403|HTTP 5\d\d|timed? ?out|ECONNRESET/i;
const jobLog = (jobId, jobName) => {
  for (let i = 0; i < 6; i++) {
    const r = spawnSync('gh', ['run', 'view', '--job', String(jobId), '--log'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.status === 0) return r.stdout || '';
    if (i === 5 || !KOTOWARI.test(r.stderr || '')) { console.error('job ' + jobName + '（' + jobId + '）の ログが 引けない:\n' + (r.stderr || '')); process.exit(2); }
    matsu(5000 * 2 ** i);
  }
  return '';
};

const runArg = process.argv.find((x) => x.indexOf('--run=') === 0);
let runId = runArg ? runArg.split('=')[1] : null;
if (!runId) {
  const j = JSON.parse(gh(['run', 'list', '--branch', 'main', '--limit', '10', '--json', 'databaseId,name,headSha,conclusion']));
  const ci = j.find((x) => x.name === 'CI');
  if (!ci) { console.error('main の CI run が 見つかりません'); process.exit(2); }
  runId = String(ci.databaseId);
}

/* 段の 結論（success/failure/skipped）… job+step で 引く */
const jobs = JSON.parse(gh(['run', 'view', runId, '--json', 'jobs,headSha,displayTitle']));
const ketsuron = new Map();   /* key: job\tstep → conclusion */
jobs.jobs.forEach((jb) => jb.steps.forEach((st) => ketsuron.set(jb.name + '\t' + st.name, st.conclusion)));
const jobKetsuron = new Map(jobs.jobs.map((jb) => [jb.name, jb.conclusion]));   /* 段名が UNKNOWN STEP の 時だけ 使う */

/* ログを 段ごとに 束ねる（行頭＝job<TAB>step<TAB>時刻 本文） */
/* ★job ごとに 1本ずつ・間を 1秒 あける★（行の 形は `gh run view --log` と 同じ＝job<TAB>step<TAB>時刻 本文）。走らなかった job（skipped・結論 無し）は ログが 無いので 引かない */
let log = '';
let hiita = 0;
for (const jb of jobs.jobs) {
  if (!jb.databaseId || jb.conclusion === 'skipped' || !jb.conclusion) continue;
  if (hiita++) matsu(1000);
  log += jobLog(jb.databaseId, jb.name);
  if (!log.endsWith('\n')) log += '\n';
}
const NL = String.fromCharCode(10);
const dan = new Map();   /* key: job\tstep → 本文(連結) */
log.split(NL).forEach((line) => {
  const t1 = line.indexOf('\t'); if (t1 < 0) return;
  const t2 = line.indexOf('\t', t1 + 1); if (t2 < 0) return;
  const key = line.slice(0, t2);
  const rest = line.slice(t2 + 1).replace(/^\S+\s/, '');   /* 時刻を 落とす */
  dan.set(key, (dan.get(key) || '') + rest + NL);
});

const tally = {}; OKE_JUN.forEach((k) => (tally[k] = []));
let hiShiken = 0;   /* 非試験（passed/未測定/KEKKA を 1つも 持たない段＝setup 等） */
const yomikata = { 約束: 0, 目印: 0 };

for (const [key, out] of dan.entries()) {
  /* ★✓/✗ の 印も 信号に 含める（2026-10-03・⑧b）★＝✗だけの 段（わざと壊す 自己確認 等）を
     「非試験」として 黙って 除くと ★本物の「赤を緑」も 見逃す★。行頭の ✓␠/✗␠ だけ（凡例 ✓＝… は 外す）。 */
  const hasSignal = /\d+\s*passed|未測定|はかれない|測りません|^\s*KEKKA\s|^\s*自己確認:\s*\d+\s*\/\s*\d+\s*$|^\s*[✓✗]\s+\S/m.test(out);
  if (!hasSignal) { hiShiken++; continue; }   /* 試験でない段は 4つ組に 入れない */
  const [jobName, stepName] = key.split('\t');
  const con = danNoKetsuron(stepName, ketsuron.get(key), jobKetsuron.get(jobName));
  const status = con === 'success' ? 0 : (con === 'skipped' ? 'skip' : 1);
  if (status === 'skip') continue;
  const r = bunrui(status, out);
  tally[r.oke].push({ step: stepName === 'UNKNOWN STEP' ? jobName + '（段名 不明＝job の 結論）' : stepName, r });
  if (r.how === '約束') yomikata.約束++; else if (r.how === '目印') yomikata.目印++;
}

const n = (k) => tally[k].length;
console.log('\n[ci-3tsu] run=' + runId + '（' + (jobs.displayTitle || '') + '／' + (jobs.headSha || '').slice(0, 7) + '）');
console.log('  試験の段 ' + (OKE_JUN.reduce((a, k) => a + n(k), 0)) + ' ＝ 測った ' + n('測った')
  + '／一部抜け ' + n('一部抜け') + '／丸ごと抜け ' + n('丸ごと抜け') + '／読めない ' + n('読めない')
  + '／exit0failed ' + n('exit0failed') + '／赤 ' + n('赤'));
console.log('  読み方 … 約束の行 ' + yomikata.約束 + '本／字の目印 ' + yomikata.目印 + '本（約束を 増やし 目印を 減らす）');
console.log('  非試験の段（setup 等・4つ組の外） ' + hiShiken + '段');
console.log('  ★ブラウザ/倉庫の段は CI では 抜ける＝この 本数には 入らない★');

const dasu = (k, mark) => { if (n(k)) { console.log('  --- ' + k + ' ' + n(k) + '本 ---'); tally[k].forEach((x) => console.log('   ' + mark + ' ' + x.step + '  [' + x.r.how + ' p' + x.r.passed + ' f' + x.r.failed + ' 未' + x.r.mimiso + ']')); } };
dasu('exit0failed', '◆');   /* ★赤を 緑と 言う 試験＝まず 本数★ */
dasu('丸ごと抜け', '○');
dasu('読めない', '?');
dasu('一部抜け', '△');
dasu('赤', '✗');
