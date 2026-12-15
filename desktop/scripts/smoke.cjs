'use strict';
// 트레이 앱 스모크 런처. 루트에서 npm run build:tray 뒤 npm --prefix desktop run smoke (시간 제한은 -- --timeout=<10~90>, 기본 60초)
// - 패키지 앱: npm --prefix desktop run smoke -- --exe=release/win-unpacked/Daifugo.exe (경로는 cwd 기준, npm 아래에선 desktop/).
//   그 exe 를 스모크 인자만으로 띄우고 트레이 빌드는 <exe 폴더>/resources/renderer/tray-build.json 을 확인함
// - 실제 앱을 이번 실행만의 임시 프로필로 띄우고(--df-smoke 인자) 앱이 쓴 smoke-out/result.json 으로 판정함(판정 규칙은 lib/smokeResult.cjs)
// - Electron 을 내려받지 않음. 바이너리가 없으면 설치 명령을 알리고 exit 1
// - 임시 폴더는 os.tmpdir()/df-smoke-<nonce> 하나(앱 프로필과 앱의 TMP, TEMP)이고 끝나면 지움. 실행 앞뒤 df-smoke-* 목록이 같아야 통과
// - 시간을 넘기면 앱을 PID 로 끔(Windows 는 taskkill /T /F. 이미지 이름으로 끄지 않음)
// - 산출물: smoke-out/result.json(앱), screenshot.png(앱), summary.json(런처), 콘솔 검사 표. 판정이 ok 면 exit 0, 아니면 1

const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { formatSmokeArgs } = require('../lib/smokeArgs.cjs');
const { childEnv, packagedTarget, parseLaunchArgs } = require('../lib/smokeLaunch.cjs');
const { REQUIRED_CHECKS, judgeSmoke } = require('../lib/smokeResult.cjs');

const DESKTOP_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(DESKTOP_DIR, 'smoke-out');
const TRAY_BUILD = path.join(DESKTOP_DIR, '..', 'dist-tray', 'tray-build.json');
const TEMP_PREFIX = 'df-smoke-';
// 시간 초과로 끈 뒤 exit 를 기다리는 시간(두 번까지 끔)
const KILL_WAIT_MS = 10000;
const DETAIL_WIDTH = 160;

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`[smoke] 런처 오류: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    process.exit(1);
  },
);

/** @returns {Promise<number>} 런처 exit 코드 */
async function main() {
  const launch = parseLaunchArgs(process.argv.slice(2), process.env);
  if ('error' in launch) {
    console.error(`[smoke] ${launch.error}`);
    return 1;
  }
  const target = appTarget(launch.exe);
  if (target === null) return 1;

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const nonce = crypto.randomBytes(16).toString('hex');
  const tempBefore = smokeTemps();
  const smokeDir = path.join(os.tmpdir(), `${TEMP_PREFIX}${nonce}`);
  const profile = path.join(smokeDir, 'profile');
  const tmp = path.join(smokeDir, 'tmp');
  fs.mkdirSync(profile, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });

  const startedAt = Date.now();
  const args = [...target.args, ...formatSmokeArgs({ outDir: OUT_DIR, profile, nonce })];
  const run = await runApp(target.command, args, target.cwd, childEnv(process.env, tmp), launch.timeoutSec);
  const result = readResult();
  removeSmokeDir(smokeDir);
  const tempAfter = smokeTemps();
  const tempNew = tempAfter.filter((name) => !tempBefore.includes(name));

  const judged = judgeSmoke({ result, nonce, exitCode: run.exitCode, signal: run.signal, timedOut: run.timedOut, tempNew });
  const summary = { verdict: judged.verdict, reasons: judged.reasons, nonce, finishedAt: new Date().toISOString(), tempNew };
  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  printTable(result, judged, run, Date.now() - startedAt, target.label);
  return judged.verdict === 'ok' ? 0 : 1;
}

/**
 * 띄울 앱. exe 가 없으면 개발 실행(Electron 바이너리 + desktop/), 있으면 그 패키지 앱. 준비가 안 됐으면 알리고 null
 * @param {string | null} exe
 * @returns {{ command: string, args: string[], cwd: string, label: string } | null}
 */
function appTarget(exe) {
  if (exe !== null) {
    const packaged = packagedTarget(exe, process.cwd());
    if (!fs.existsSync(packaged.exe)) {
      console.error(`[smoke] ${packaged.exe} 없음. npm run build:tray 뒤 npm --prefix desktop run dist -- --win 으로 먼저 패키징함`);
      return null;
    }
    if (!fs.existsSync(packaged.trayBuild)) {
      console.error(`[smoke] ${packaged.trayBuild} 없음. 패키지에 트레이 빌드(renderer)가 빠짐`);
      return null;
    }
    return { command: packaged.exe, args: [], cwd: path.dirname(packaged.exe), label: `패키지 앱 ${packaged.exe}` };
  }
  if (!fs.existsSync(TRAY_BUILD)) {
    console.error(`[smoke] ${TRAY_BUILD} 없음. 저장소 루트에서 npm run build:tray 를 먼저 실행함`);
    return null;
  }
  const electron = electronBinary();
  if (electron === null) {
    console.error('[smoke] Electron 바이너리 없음(런처는 내려받지 않음). npm --prefix desktop ci 뒤 node desktop/node_modules/electron/install.js 로 받음');
    return null;
  }
  return { command: electron, args: [DESKTOP_DIR], cwd: DESKTOP_DIR, label: `개발 실행 ${DESKTOP_DIR}` };
}

/**
 * 설치된 Electron 바이너리 경로. electron 패키지가 없거나 바이너리를 아직 받지 않았으면 null
 * @returns {string | null}
 */
function electronBinary() {
  try {
    const binary = require('electron');
    return typeof binary === 'string' && fs.existsSync(binary) ? binary : null;
  } catch {
    return null;
  }
}

/** @returns {string[]} os.tmpdir() 의 df-smoke-* 이름 */
function smokeTemps() {
  return fs
    .readdirSync(os.tmpdir())
    .filter((name) => name.startsWith(TEMP_PREFIX))
    .sort();
}

/**
 * 앱을 띄우고 끝나기를 기다림. 시간을 넘기면 PID 로 끔
 * @param {string} command Electron 바이너리 또는 패키지 앱 exe
 * @param {string[]} args
 * @param {string} cwd
 * @param {Record<string, string>} env
 * @param {number} timeoutSec
 * @returns {Promise<{ exitCode: number | null, signal: string | null, timedOut: boolean, error: string | null }>}
 */
function runApp(command, args, cwd, env, timeoutSec) {
  return new Promise((resolve) => {
    let timedOut = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let giveUp = null;
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(`[smoke] ${timeoutSec}초 초과. 앱(PID ${child.pid})을 끔`);
      killTree(child);
      // 끝나는 데 오래 걸리는 때가 있어(실측) 한 번 더 끄고, 그래도 exit 가 오지 않으면 끄는 명령을 알리고 판정으로 넘어감
      giveUp = setTimeout(() => {
        killTree(child);
        const error = `exit 를 받지 못함. 앱이 남았으면 taskkill /PID ${child.pid} /T /F 로 끔`;
        giveUp = setTimeout(() => resolve({ exitCode: null, signal: null, timedOut, error }), KILL_WAIT_MS);
      }, KILL_WAIT_MS);
    }, timeoutSec * 1000);
    child.once('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: null, signal: null, timedOut, error: err.message });
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      if (giveUp !== null) clearTimeout(giveUp);
      resolve({ exitCode: code, signal, timedOut, error: null });
    });
  });
}

/**
 * 앱 프로세스 트리를 PID 로 끔
 * @param {import('node:child_process').ChildProcess} child
 */
function killTree(child) {
  if (child.pid === undefined) return;
  if (process.platform !== 'win32') {
    child.kill('SIGKILL');
    return;
  }
  const res = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8' });
  if (res.status !== 0) console.error(`[smoke] taskkill 실패 (status ${res.status}): ${res.error?.message ?? ''}${res.stdout}${res.stderr}`.trim());
}

/** @returns {unknown} result.json 의 값. 없거나 JSON 이 아니면 null */
function readResult() {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'result.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 임시 폴더 삭제. 앱의 하위 프로세스가 잠깐 파일을 쥐고 있을 수 있어 EBUSY, EPERM 등은 몇 번 다시 함
 * @param {string} dir
 */
function removeSmokeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch (err) {
    console.error(`[smoke] 임시 폴더를 지우지 못함: ${dir} (${err instanceof Error ? err.message : String(err)})`);
  }
}

/**
 * 콘솔 검사 표와 판정
 * @param {unknown} result
 * @param {{ verdict: string, reasons: string[] }} judged
 * @param {{ exitCode: number | null, signal: string | null, timedOut: boolean, error: string | null }} run
 * @param {number} elapsedMs
 * @param {string} label 띄운 앱
 */
function printTable(result, judged, run, elapsedMs, label) {
  const record = result !== null && typeof result === 'object' ? /** @type {Record<string, any>} */ (result) : {};
  const checks = Array.isArray(record.checks) ? record.checks : [];
  const width = Math.max(...REQUIRED_CHECKS.map((name) => name.length), ...checks.map((c) => String(c?.name ?? '').length));
  const lines = ['', '스모크 검사'];
  for (const check of checks) {
    const mark = check?.ok === true ? 'ok  ' : 'FAIL';
    lines.push(`  ${mark}  ${String(check?.name).padEnd(width)}  ${clip(String(check?.detail ?? ''))}`);
  }
  const names = new Set(checks.map((c) => c?.name));
  for (const name of REQUIRED_CHECKS) if (!names.has(name)) lines.push(`  빠짐  ${name}`);
  const versions = record.versions ? `app ${record.versions.app}, electron ${record.versions.electron}, chrome ${record.versions.chrome}` : '버전 모름';
  const exit = run.signal !== null ? `신호 ${run.signal}` : `exit ${run.exitCode}`;
  lines.push('', `대상: ${label}`);
  lines.push(`${versions}. 앱 안 ${record.ms ?? '?'}ms, 전체 ${elapsedMs}ms, 앱 ${exit}${run.error ? ` (${run.error})` : ''}`);
  lines.push(`verdict: ${judged.verdict}`);
  for (const reason of judged.reasons) lines.push(`  - ${reason}`);
  lines.push(`결과: ${OUT_DIR}`);
  console.log(lines.join('\n'));
}

/** @param {string} text */
function clip(text) {
  return text.length > DETAIL_WIDTH ? `${text.slice(0, DETAIL_WIDTH)}...` : text;
}
