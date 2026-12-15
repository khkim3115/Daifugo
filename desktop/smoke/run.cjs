'use strict';
// 앱 안 스모크 실행기. main.js 가 스모크 실행(--df-smoke)일 때만 require 함
// - 검사는 차례로 돌고 검사마다 { name, ok, detail } 하나를 남김. 던지거나 기다림이 시간을 넘기면 그 검사만 실패
// - 끝나면 result.json(과 screenshot.png)을 쓰고 트레이 메뉴 '종료' 의 click 으로 끝냄. 45초 감시 타이머가 먼저 울리면 그때까지의 결과로 끝냄
// - 페이지 조작은 executeJavaScript(사용자 동작으로)로 함. 원격 요청 기록, 결정 기록, 콘솔, preload 보고는 main 이 ctx 배열에 모음
// - 로그인 항목 쓰기는 만들 때 기록 전용 대체 함수로 바꿔 둠(loginItem 검사가 끝까지 서 있는지 봄)
// - 클립보드는 permissions 검사의 쓰기 앞에서 읽어 두고 쓰기 시도 뒤 바로 되돌림(감시 타이머로 끝날 때도)
// - 검사별 판정은 설계 6절 표와 계획 Task 10

const fs = require('node:fs');
const path = require('node:path');
const { ENTRY_URL } = require('../lib/appProtocol.cjs');
const { DF_DESKTOP_KEYS } = require('../lib/channels.cjs');
const { restoreClipboard, saveClipboard } = require('../lib/clipboardRestore.cjs');
const { REQUIRED_CHECKS } = require('../lib/smokeResult.cjs');
const { TRAY_LABELS, menuLabels, opacityLabel, titleLabel } = require('../lib/trayMenu.cjs');
const { BLUR_GRACE_MS } = require('../lib/windowPolicy.cjs');

const WATCHDOG_MS = 45000;
const POLL_MS = 50;
const SMOKE_URL = `${ENTRY_URL}?smoke`;
const RESULT_FILE = 'result.json';
const SCREENSHOT_FILE = 'screenshot.png';
// 이 수보다 색이 적으면 검은(빈) 화면으로 봄
const MIN_COLORS = 8;
// 가드가 취소해야 하는 탐침 주소(.invalid 는 DNS 로 풀리지 않음)
const PROBE_URL = 'https://probe.invalid/';
// 앱 밖 탐색과 허용 목록 주소
const BLOCKED_URL = 'https://example.com/';
const ALLOWED_URL = 'https://khkim3115.github.io/Daifugo/';
const BARRIER = 'df-smoke-barrier';
const SECURITY_WARNING = 'Electron Security Warning';
// 클립보드 읽어 두기와 되돌리기 한 번의 시간 한도
const CLIPBOARD_MS = 3000;
// 페이지의 writeText 는 OS 클립보드에 닿기 전에 끝나므로 닿기를 기다리는 한도와, 되돌린 뒤 늦은 쓰기가 없는지 다시 읽기까지의 간격
const CLIPBOARD_LAND_MS = 2000;
const CLIPBOARD_SETTLE_MS = 300;
// 루트 밖 탈출(appProtocol.test.ts 의 목록을 손으로 옮김, 바꿀 때 함께 고침), 없는 파일, 빌드 정보, 다른 호스트.
// 실제 요청은 Chromium 이 '..', '%2e%2e' 를 접은 뒤 처리기에 오므로 '/assets/%2e%2e/tray.html' 은 '/tray.html'(200)이 됨.
// 루트 안 파일로 가는 점 세그먼트 거부는 접히지 않는 '..%2f' 꼴로 봄
const NOT_FOUND_URLS = Object.freeze([
  // 아래 둘은 Chromium 이 처리기 앞에서 접어 '/package.json'(색인에 없는 파일)의 404 만 봄. 처리기의 거부는 appProtocol 단위 시험이 봄
  'app://daifugo/../package.json',
  'app://daifugo/%2e%2e/package.json',
  'app://daifugo/assets/..%2f..%2fpackage.json',
  'app://daifugo/%5c..%5cpackage.json',
  'app://daifugo/assets/..%2ftray.html',
  'app://daifugo/nope.js',
  'app://daifugo/',
  'app://daifugo/tray-build.json',
  'app://other/tray.html',
]);

/**
 * @typedef {{ name: string, ok: boolean, detail: string }} Check
 * @typedef {{ ok: boolean, detail: string }} Outcome
 * @typedef {Record<string, unknown> & { kind: string }} MainRecord
 * @typedef {object} SmokeContext
 * @property {{ outDir: string, nonce: string }} args
 * @property {import('electron').App} app
 * @property {import('electron').Session} session
 * @property {import('electron').Net} net
 * @property {import('electron').Clipboard} clipboard
 * @property {typeof import('electron').ClipboardItem} ClipboardItem
 * @property {() => import('electron').BrowserWindow | null} getWindow
 * @property {() => Array<Record<string, any>>} getMenuTemplate
 * @property {{ csp: { meta: string, header: string }, workerScript: string | null } & Record<string, unknown>} trayBuild
 * @property {{ navigation: MainRecord[], permissions: MainRecord[], network: MainRecord[], loginItem: MainRecord[] }} records
 * @property {unknown[]} preloadReports
 * @property {unknown[]} cspReports
 * @property {Array<{ level: string, message: string, sourceId: string, lineNumber: number }>} consoleMessages
 * @property {(reason: 'start' | 'tray' | 'menu' | 'second-instance') => void} showWindow
 * @property {(reason: 'blur' | 'request' | 'close' | 'toggle') => void} hideWindow
 * @property {() => void} trayClick
 * @property {() => boolean} getInGame
 */

/**
 * 실행기를 만듦. 로그인 항목 쓰기 대체는 여기서 바로 걸음(main 이 창, 자동 실행 처리보다 먼저 부름)
 * @param {SmokeContext} ctx
 * @returns {{ start(): void }}
 */
function createSmokeRun(ctx) {
  const { app, records } = ctx;
  /** @type {unknown[][]} */
  const loginItemWrites = [];
  const loginItemStub = (/** @type {unknown[]} */ ...args) => {
    loginItemWrites.push(args);
  };
  app.setLoginItemSettings = /** @type {any} */ (loginItemStub);

  /** @type {Check[]} */
  const checks = [];
  let current = '';
  let started = false;
  let finished = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let watchdog = null;
  /** @type {Awaited<ReturnType<typeof saveClipboard>> | null} 읽어 두고 아직 되돌리지 않은 클립보드 */
  let pendingClipboard = null;
  /** @type {Promise<{ restored: boolean, error: string | null }> | null} 시작한 되돌리기. 검사의 finally 와 finish 가 같이 써서 한 번만 돎 */
  let clipboardRestore = null;
  const startedAt = performance.now();

  function win() {
    const w = ctx.getWindow();
    if (w === null) throw new Error('창 없음');
    return w;
  }

  /** main 이 넘겨준 Electron clipboard(lib 의 모양으로) */
  function clipboardApi() {
    return /** @type {import('../lib/clipboardRestore.cjs').ClipboardLike} */ (/** @type {unknown} */ (ctx.clipboard));
  }

  /**
   * 읽어 둔 클립보드로 되돌림. 던지지 않음(시간 초과도 결과로)
   * @param {Awaited<ReturnType<typeof saveClipboard>>} saved
   * @returns {Promise<{ restored: boolean, error: string | null }>}
   */
  async function putClipboardBack(saved) {
    const ItemClass = /** @type {import('../lib/clipboardRestore.cjs').ItemClass} */ (/** @type {unknown} */ (ctx.ClipboardItem));
    try {
      const restore = await withTimeout(restoreClipboard(clipboardApi(), ItemClass, saved), CLIPBOARD_MS, '클립보드 되돌리기');
      if (!restore.restored) return restore;
      // 늦게 닿은 페이지 쓰기가 되돌린 내용을 덮지 않았는지 잠시 뒤 다시 봄
      await delay(CLIPBOARD_SETTLE_MS);
      const text = await withTimeout(clipboardApi().readText(), CLIPBOARD_MS, '클립보드 다시 읽기');
      return text === saved.text ? restore : { restored: false, error: '되돌린 뒤 바뀜' };
    } catch (err) {
      return { restored: false, error: errorText(err) };
    }
  }

  /**
   * 되돌리기를 한 번만 시작하고 같은 약속을 돌려줌(감시 타이머의 finish 와 검사의 finally 가 겹쳐도 한 번)
   * @param {Awaited<ReturnType<typeof saveClipboard>>} saved
   */
  function restoreClipboardOnce(saved) {
    if (clipboardRestore === null) clipboardRestore = putClipboardBack(saved);
    return clipboardRestore;
  }

  /**
   * OS 클립보드 글이 text 가 되기를 기다림(던지지 않음)
   * @param {string} text
   * @param {number} ms
   * @returns {Promise<boolean>}
   */
  async function waitClipboardText(text, ms) {
    const until = performance.now() + ms;
    for (;;) {
      try {
        if ((await withTimeout(clipboardApi().readText(), CLIPBOARD_MS, '클립보드 읽기')) === text) return true;
      } catch {
        // 다음 차례에 다시 읽음
      }
      if (performance.now() >= until) return false;
      await delay(POLL_MS);
    }
  }

  /**
   * 페이지에서 식을 계산함(사용자 동작으로). 시간을 넘기면 던짐
   * @param {string} code
   * @param {number} [ms]
   */
  function evalPage(code, ms = 5000) {
    return withTimeout(win().webContents.executeJavaScript(code, true), ms, `페이지 실행: ${code.slice(0, 40)}`);
  }

  /**
   * 페이지 식이 참이 될 때까지 기다리고 결과를 돌려줌
   * @param {string} code
   * @param {number} ms
   * @returns {Promise<boolean>}
   */
  async function pollPage(code, ms) {
    const until = performance.now() + ms;
    for (;;) {
      if ((await evalPage(`Boolean(${code})`)) === true) return true;
      if (performance.now() >= until) return false;
      await delay(POLL_MS);
    }
  }

  /**
   * 페이지 식이 참이 될 때까지 기다림. 시간을 넘기면 던짐
   * @param {string} code
   * @param {number} ms
   * @param {string} label
   */
  async function waitForPage(code, ms, label) {
    if (!(await pollPage(code, ms))) throw new Error(`기다림 시간 초과: ${label}`);
  }

  /**
   * main 의 app:// 처리기에 요청함(net.fetch). 본문은 다 읽어 버림
   * @param {string} url
   * @param {string} [method]
   */
  async function fetchApp(url, method = 'GET') {
    const res = await withTimeout(ctx.net.fetch(url, { method }), 5000, `net.fetch ${url}`);
    await withTimeout(res.arrayBuffer(), 5000, `net.fetch 본문 ${url}`);
    return res;
  }

  /** @param {string} name @param {() => Promise<Outcome> | Outcome} fn */
  async function runCheck(name, fn) {
    current = name;
    try {
      const { ok, detail } = await fn();
      checks.push({ name, ok: ok === true, detail });
    } catch (err) {
      checks.push({ name, ok: false, detail: `오류: ${errorText(err)}` });
    }
  }

  async function checkBoot() {
    await waitFor(() => win().webContents.getURL() === SMOKE_URL && !win().webContents.isLoading(), 15000, '진입 로드');
    // 시작 표시(ready-to-show 의 showWindow('start'))를 기다림. 늦게 오면 뒤 검사의 표시 시각과 blur 유예를 다시 정해 버림
    await waitFor(() => win().isVisible(), 15000, '시작 표시');
    // 버전은 getAppInfo 왕복 뒤에 그려짐
    await waitForPage("document.querySelector('.tapp-version') !== null", 10000, '제목 줄 버전');
    const page = await evalPage(`(async () => {
      const info = await window.dfDesktop.getAppInfo();
      const text = (sel) => document.querySelector(sel)?.textContent ?? null;
      return {
        rootChildren: document.getElementById('root')?.childElementCount ?? 0,
        docTitle: document.title,
        barText: text('.tapp-bar'),
        version: text('.tapp-version'),
        infoVersion: info.version,
        home: document.querySelector('.home') !== null,
        hubLink: document.querySelector('.hub-link') !== null,
        pwaToast: document.querySelector('.pwa-toast') !== null,
      };
    })()`);
    const url = win().webContents.getURL();
    const visible = win().isVisible();
    const version = app.getVersion();
    const ok =
      url === SMOKE_URL &&
      visible &&
      page.rootChildren > 0 &&
      page.docTitle === 'DF' &&
      win().getTitle() === 'DF' &&
      typeof page.barText === 'string' &&
      !page.barText.includes('대부호') &&
      page.infoVersion === version &&
      page.version === `v${version}` &&
      page.home &&
      !page.hubLink &&
      !page.pwaToast;
    return { ok, detail: JSON.stringify({ url, visible, ...page }) };
  }

  function checkWebPreferences() {
    const prefs = /** @type {Record<string, unknown> | null} */ (/** @type {any} */ (win().webContents).getLastWebPreferences());
    if (prefs === null || typeof prefs !== 'object') return { ok: false, detail: 'getLastWebPreferences 가 객체가 아님' };
    const rules = {
      contextIsolation: prefs.contextIsolation === true,
      sandbox: prefs.sandbox === true,
      nodeIntegration: prefs.nodeIntegration === false,
      webSecurity: prefs.webSecurity !== false,
      allowRunningInsecureContent: prefs.allowRunningInsecureContent !== true,
      webviewTag: prefs.webviewTag !== true,
      nodeIntegrationInWorker: prefs.nodeIntegrationInWorker !== true,
      nodeIntegrationInSubFrames: prefs.nodeIntegrationInSubFrames !== true,
      experimentalFeatures: prefs.experimentalFeatures !== true,
    };
    const bad = Object.entries(rules)
      .filter(([, ok]) => !ok)
      .map(([key]) => `${key}=${String(prefs[key])}`);
    return { ok: bad.length === 0, detail: bad.length === 0 ? '격리 세 키와 기본값 키 모두 맞음' : `틀림: ${bad.join(', ')}` };
  }

  async function checkSandboxEffective() {
    await waitFor(() => ctx.preloadReports.length > 0, 5000, 'preload 보고');
    const reports = /** @type {Array<Record<string, unknown>>} */ (ctx.preloadReports);
    const preloadOk = reports.every((r) => r !== null && typeof r === 'object' && r.sandboxed === true && r.contextIsolated === true);
    const page = await evalPage('({ require: typeof require, process: typeof process })');
    const ok = preloadOk && page.require === 'undefined' && page.process === 'undefined';
    return { ok, detail: JSON.stringify({ preload: reports, page }) };
  }

  async function checkBridge() {
    const page = await evalPage('({ keys: Object.keys(window.dfDesktop).sort(), frozen: Object.isFrozen(window.dfDesktop) })');
    const expected = [...DF_DESKTOP_KEYS].sort();
    return { ok: sameList(page.keys, expected), detail: JSON.stringify(page) };
  }

  async function checkCspMeta() {
    const page = await evalPage(`(() => {
      const metas = [...document.querySelectorAll('meta[http-equiv]')].filter((m) => m.httpEquiv.toLowerCase() === 'content-security-policy');
      return { count: metas.length, inHead: metas.every((m) => m.parentElement === document.head), content: metas[0]?.content ?? null };
    })()`);
    const ok = page.count === 1 && page.inHead && page.content === ctx.trayBuild.csp.meta;
    return { ok, detail: ok ? 'meta 하나, tray-build.json 의 csp.meta 와 같음' : JSON.stringify(page) };
  }

  // 페이지 fetch 는 CSP 위반을 만들어 다른 검사를 흐리므로 main 의 net.fetch 로 봄
  async function checkCspHeader() {
    const worker = ctx.trayBuild.workerScript;
    if (typeof worker !== 'string') return { ok: false, detail: 'tray-build.json 에 workerScript 없음' };
    const results = [];
    for (const url of [ENTRY_URL, `app://daifugo/${worker}`]) {
      const res = await fetchApp(url);
      results.push({
        url,
        status: res.status,
        csp: res.headers.get('content-security-policy') === ctx.trayBuild.csp.header,
        nosniff: res.headers.get('x-content-type-options') === 'nosniff',
        type: res.headers.get('content-type'),
      });
    }
    const ok = results.every((r) => r.status === 200 && r.csp && r.nosniff);
    return { ok, detail: JSON.stringify(results) };
  }

  async function checkProtocol() {
    const bad = [];
    for (const url of NOT_FOUND_URLS) {
      const res = await fetchApp(url);
      if (res.status !== 404 || res.headers.get('x-content-type-options') !== 'nosniff') bad.push(`${url} -> ${res.status}`);
    }
    const post = await fetchApp(ENTRY_URL, 'POST');
    if (post.status !== 405 || post.headers.get('allow') !== 'GET, HEAD') bad.push(`POST ${ENTRY_URL} -> ${post.status} allow=${post.headers.get('allow')}`);
    return { ok: bad.length === 0, detail: bad.length === 0 ? `404 ${NOT_FOUND_URLS.length}건, POST 405` : bad.join('; ') };
  }

  async function checkPermissions() {
    // 클립보드 쓰기는 문서에 포커스가 있어야 권한 요청까지 감. 다른 창이 포커스를 가져가 실패하면 다시 보인 뒤 한 번만 더 함
    // 쓰는 값은 실행마다 다른 표지(닿았는지를 OS 클립보드에서 알아보려고)
    const marker = `df-smoke-${ctx.args.nonce}`;
    const writeClipboard = () => evalPage(`navigator.clipboard.writeText('${marker}').then(() => 'ok', (e) => String(e))`);
    // 이 PC 의 클립보드를 쓰기 전에 읽어 두고, 쓰기 시도가 끝나면(실패, 시간 초과 포함) 알림, 위치 요청보다 먼저 되돌림
    const saved = await withTimeout(saveClipboard(clipboardApi()), CLIPBOARD_MS, '클립보드 읽어 두기');
    pendingClipboard = saved;
    /** @type {string[]} */
    const focus = [];
    /** @type {unknown} */
    let clipboard = '';
    /** @type {string | null} */
    let writeError = null;
    let restore = { restored: false, error: /** @type {string | null} */ ('되돌리지 않음') };
    /** @type {boolean | null} 표지가 OS 클립보드에 닿았는지(쓰기가 끝났거나 시간 초과였을 때만 봄) */
    let landed = null;
    try {
      focus.push(await ensurePageFocus());
      clipboard = await writeClipboard();
      if (clipboard !== 'ok' && String(clipboard).includes('not focused')) {
        focus.push(await ensurePageFocus(true));
        clipboard = await writeClipboard();
      }
    } catch (err) {
      writeError = errorText(err);
    } finally {
      if (clipboard === 'ok' || writeError !== null) landed = await waitClipboardText(marker, CLIPBOARD_LAND_MS);
      restore = await restoreClipboardOnce(saved);
      pendingClipboard = null;
    }
    const restoreDetail = restore.restored ? { clipboardRestored: true, landed } : { clipboardRestored: false, landed, restoreError: restore.error };
    // 쓰기 시도가 던지면(시간 초과 등) 전처럼 이 검사는 실패. 되돌린 결과는 남김
    if (writeError !== null) return { ok: false, detail: JSON.stringify({ focus, clipboard: `오류: ${writeError}`, ...restoreDetail }) };
    const others = await evalPage(
      `(async () => ({
        notifications: await Notification.requestPermission(),
        geolocation: await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(() => resolve('ok'), (e) => resolve('error ' + e.code), { timeout: 3000 });
        }),
      }))()`,
      8000,
    );
    const page = { clipboard, ...others };
    const list = ctx.records.permissions;
    const decided = (/** @type {string} */ permission, /** @type {boolean} */ allowed) =>
      list.some((r) => r.permission === permission && r.allowed === allowed);
    const strayAllowed = list.filter((r) => r.allowed === true && r.permission !== 'clipboard-sanitized-write');
    const ok =
      decided('clipboard-sanitized-write', true) &&
      decided('notifications', false) &&
      !decided('notifications', true) &&
      decided('geolocation', false) &&
      !decided('geolocation', true) &&
      strayAllowed.length === 0 &&
      restore.restored;
    const seen = list.map((r) => `${r.kind}:${String(r.permission)}=${String(r.allowed)}`);
    return { ok, detail: JSON.stringify({ focus, page, ...restoreDetail, records: [...new Set(seen)] }) };
  }

  /**
   * 페이지 문서에 포커스가 오기를 기다림. 오지 않거나 reshow 면 창을 다시 보이고(focus 포함) 더 기다림
   * @param {boolean} [reshow]
   * @returns {Promise<'focused' | 'refocused' | 'not-focused'>}
   */
  async function ensurePageFocus(reshow = false) {
    if (!reshow && (await pollPage('document.hasFocus()', 2000))) return 'focused';
    ctx.showWindow('tray');
    return (await pollPage('document.hasFocus()', 3000)) ? 'refocused' : 'not-focused';
  }

  async function checkAi() {
    await waitForPage("typeof window.__dfSmoke?.aiProbe === 'function'", 5000, 'AI 확인 훅');
    const probe = await evalPage('window.__dfSmoke.aiProbe()', 15000);
    return { ok: probe.via === 'worker' && probe.legal === true, detail: JSON.stringify(probe) };
  }

  // 탐색 가드는 will-frame-navigate, will-redirect 에만 걸려 있음. 판정은 개수가 아니라 opened 로 함
  async function checkNavigation() {
    const list = ctx.records.navigation;
    await evalPage(`location.href = ${JSON.stringify(BLOCKED_URL)}; true`);
    await waitFor(() => list.some((r) => r.url === BLOCKED_URL), 5000, '앱 밖 탐색 기록');
    const opened = await evalPage(`window.open(${JSON.stringify(ALLOWED_URL)}) !== null`);
    await waitFor(() => list.some((r) => r.kind === 'window-open'), 5000, 'window.open 기록');
    const url = win().webContents.getURL();
    const openedTrue = list.filter((r) => r.opened === true);
    const blocked = list.filter((r) => r.url === BLOCKED_URL);
    const opens = list.filter((r) => r.kind === 'open');
    const ok =
      url === SMOKE_URL &&
      opened === false &&
      openedTrue.length === 1 &&
      openedTrue[0].url === ALLOWED_URL &&
      blocked.length > 0 &&
      blocked.every((r) => r.opened === false) &&
      opens.length === 1 &&
      opens[0].url === ALLOWED_URL;
    return { ok, detail: JSON.stringify({ url, windowOpenReturned: opened, records: list }) };
  }

  // 메뉴 라벨, 트레이 클릭 숨김과 보임, 유예 뒤 blur 숨김, 판 진행 중에는 blur 로 안 숨고 스로틀 끔(Review Focus 2)
  async function checkTray() {
    const w = win();
    const version = app.getVersion();
    const template = ctx.getMenuTemplate();
    const item = (/** @type {string} */ label) => template.find((entry) => entry.label === label);
    /** @type {Record<string, boolean>} */
    const steps = {};
    steps.labels = sameList(menuLabels(template), expectedMenuLabels(process.platform, version));
    steps.title = template[0]?.label === titleLabel(version) && template[0]?.enabled === false;
    steps.autostartDisabled = item(TRAY_LABELS.autostart)?.enabled === false;
    steps.resetDisabled = item(TRAY_LABELS.resetPosition)?.enabled === false;

    if (!w.isVisible()) ctx.showWindow('tray');
    ctx.trayClick();
    steps.clickHides = !w.isVisible();
    ctx.trayClick();
    steps.clickShows = w.isVisible() && (await poll(() => w.isFocused(), 2000));

    await delay(BLUR_GRACE_MS + 100);
    w.emit('blur');
    steps.blurHides = !w.isVisible();

    ctx.showWindow('tray');
    await evalPage('window.dfDesktop.setInGame(true); true');
    await waitFor(() => ctx.getInGame(), 3000, '판 진행 중 켬');
    steps.inGameNoThrottle = w.webContents.getBackgroundThrottling() === false;
    await delay(BLUR_GRACE_MS + 100);
    w.emit('blur');
    steps.inGameKeepsVisible = w.isVisible();
    await evalPage('window.dfDesktop.setInGame(false); true');
    await waitFor(() => !ctx.getInGame(), 3000, '판 진행 중 끔');
    steps.throttleRestored = w.webContents.getBackgroundThrottling() === true;

    // 테마와 투명도. 메뉴 템플릿은 확인마다 새로 받고 끝에 기본(어두움, 100%)으로 되돌림
    const click = (/** @type {string} */ label, /** @type {Record<string, unknown>} */ arg) => {
      const entry = ctx.getMenuTemplate().find((e) => e.label === label);
      if (entry && typeof entry.click === 'function') entry.click(arg);
    };
    const opacityClick = (/** @type {string} */ label) => {
      const parent = ctx.getMenuTemplate().find((e) => e.label === TRAY_LABELS.opacity);
      const sub = Array.isArray(parent?.submenu) ? parent.submenu.find((e) => e.label === label) : undefined;
      if (sub && typeof sub.click === 'function') sub.click({});
    };
    click(TRAY_LABELS.light, { checked: true });
    steps.themeLight = await pollPage("document.documentElement.dataset.theme === 'light'", 3000);
    click(TRAY_LABELS.light, { checked: false });
    steps.themeDark = await pollPage("document.documentElement.dataset.theme === 'dark'", 3000);
    opacityClick(opacityLabel(60));
    steps.opacity60 = Math.round(w.getOpacity() * 100) === 60;
    opacityClick(opacityLabel(100));
    steps.opacity100 = Math.round(w.getOpacity() * 100) === 100;

    const failed = Object.entries(steps)
      .filter(([, ok]) => !ok)
      .map(([step]) => step);
    const detail = failed.length === 0 ? `단계 ${Object.keys(steps).length}개 모두 맞음` : `틀린 단계: ${failed.join(', ')} (labels=${JSON.stringify(menuLabels(template))})`;
    return { ok: failed.length === 0, detail };
  }

  async function checkScreenshot() {
    const w = win();
    // 보인 뒤 그린 화면을 찍도록 두 프레임 기다림. 숨은 창은 프레임이 오지 않으므로(다른 창이 포커스를 가져가 숨음) 다시 보인 뒤 한 번만 더 기다림
    const frames = () => evalPage('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))', 2000);
    let reshown = false;
    if (!w.isVisible()) ctx.showWindow('tray');
    try {
      await frames();
    } catch {
      reshown = true;
      ctx.showWindow('tray');
      await frames();
    }
    const image = await withTimeout(w.webContents.capturePage(), 5000, 'capturePage');
    if (image.isEmpty()) return { ok: false, detail: '빈 이미지' };
    const size = image.getSize();
    const colors = countColors(image.toBitmap(), MIN_COLORS * 8);
    fs.mkdirSync(ctx.args.outDir, { recursive: true });
    fs.writeFileSync(path.join(ctx.args.outDir, SCREENSHOT_FILE), image.toPNG());
    // 본문 가로 스크롤 없음(Review Focus 3). 본문이 없으면 실패
    /** @type {{ scrollWidth: number, clientWidth: number } | null} */
    const body = await evalPage(
      "(() => { const b = document.querySelector('.tapp-body'); return b ? { scrollWidth: b.scrollWidth, clientWidth: b.clientWidth } : null; })()",
    );
    const noHScroll = body !== null && body.scrollWidth <= body.clientWidth;
    const bodyNote = body ? `, .tapp-body scrollWidth ${body.scrollWidth} clientWidth ${body.clientWidth}` : ', .tapp-body 없음';
    const note = reshown ? ', 프레임이 오지 않아 다시 보임' : '';
    return {
      ok: colors >= MIN_COLORS && noHScroll,
      detail: `${size.width}x${size.height}, 색 ${colors}${colors >= MIN_COLORS * 8 ? ' 이상' : ''}${bodyNote}${note}`,
    };
  }

  // 페이지와 앱이 낸 원격 요청이 가드 탐침 하나뿐인지. 페이지 동작이 다 끝난 뒤에 봄
  async function checkNoNetwork() {
    let probe = '';
    try {
      const res = await withTimeout(ctx.session.fetch(PROBE_URL), 5000, '가드 탐침');
      probe = `응답 ${res.status}`;
    } catch (err) {
      probe = `실패 ${errorText(err)}`;
    }
    const list = ctx.records.network;
    const ok = probe.startsWith('실패') && list.length === 1 && list[0].url === PROBE_URL;
    return { ok, detail: JSON.stringify({ probe, records: list }) };
  }

  // 장벽(getAppInfo 왕복 뒤 console.info)을 받으면 그 앞의 콘솔 줄은 모두 받은 것임
  async function checkConsole() {
    await evalPage(`window.dfDesktop.getAppInfo().then(() => { console.info(${JSON.stringify(BARRIER)}); return true; })`);
    await waitFor(() => ctx.consoleMessages.some((m) => m.message === BARRIER), 5000, '콘솔 장벽');
    const warnings = ctx.consoleMessages.filter((m) => m.message.includes(SECURITY_WARNING));
    const errors = ctx.consoleMessages.filter((m) => m.level === 'error');
    const csp = ctx.cspReports;
    checks.push({
      name: 'securityWarnings',
      ok: warnings.length === 0,
      detail: warnings.length === 0 ? `콘솔 ${ctx.consoleMessages.length}줄 중 보안 경고 0` : clip(warnings.map((m) => m.message).join(' | ')),
    });
    const consoleOk = errors.length === 0 && csp.length === 0;
    checks.push({
      name: 'consoleErrors',
      ok: consoleOk,
      detail: consoleOk ? 'error 0, CSP 위반 0' : clip(JSON.stringify({ errors: errors.map((m) => `${m.message} (${m.sourceId}:${m.lineNumber})`), csp })),
    });
  }

  function checkLoginItem() {
    const standing = app.setLoginItemSettings === /** @type {any} */ (loginItemStub);
    const ok = standing && loginItemWrites.length === 0 && records.loginItem.length === 0;
    return { ok, detail: JSON.stringify({ standing, writes: loginItemWrites.length, records: records.loginItem }) };
  }

  async function run() {
    await runCheck('boot', checkBoot);
    await runCheck('webPreferences', checkWebPreferences);
    await runCheck('sandboxEffective', checkSandboxEffective);
    await runCheck('bridge', checkBridge);
    await runCheck('cspMeta', checkCspMeta);
    await runCheck('cspHeader', checkCspHeader);
    await runCheck('protocol', checkProtocol);
    // 클립보드 쓰기는 창에 포커스가 있을 때만 되므로 트레이 단계(숨김, 보임)보다 먼저 함
    await runCheck('permissions', checkPermissions);
    await runCheck('ai', checkAi);
    await runCheck('navigation', checkNavigation);
    await runCheck('tray', checkTray);
    await runCheck('screenshot', checkScreenshot);
    current = 'securityWarnings, consoleErrors';
    try {
      await checkConsole();
    } catch (err) {
      for (const name of ['securityWarnings', 'consoleErrors']) checks.push({ name, ok: false, detail: `오류: ${errorText(err)}` });
    }
    await runCheck('loginItem', checkLoginItem);
    // 장벽, 로그인 항목 단계가 낸 요청까지 보도록 결과를 쓰기 직전에 판정함
    await runCheck('noNetwork', checkNoNetwork);
  }

  /**
   * 끝냄. 한 번만 돎. 되돌리지 않은 클립보드가 있으면 되돌린 뒤 결과를 쓰고 메뉴 '종료' 로 끝냄
   * @param {string | null} problem 감시 타이머나 실행기 자체 오류
   */
  function finish(problem) {
    if (finished) return;
    finished = true;
    if (watchdog !== null) clearTimeout(watchdog);
    if (problem !== null) checks.push({ name: 'runner', ok: false, detail: problem });
    // 클립보드 검사 도중에 끝나면(감시 타이머) 되돌린 뒤 씀
    const pending = pendingClipboard;
    pendingClipboard = null;
    if (pending === null) {
      writeAndQuit();
      return;
    }
    restoreClipboardOnce(pending).then((restore) => {
      if (!restore.restored) checks.push({ name: 'runner', ok: false, detail: `클립보드 되돌리기 실패: ${restore.error}` });
      writeAndQuit();
    });
  }

  /** 결과를 쓰고 메뉴 '종료' 로 끝냄 */
  function writeAndQuit() {
    const order = (/** @type {string} */ name) => {
      const i = REQUIRED_CHECKS.indexOf(name);
      return i === -1 ? REQUIRED_CHECKS.length : i;
    };
    const result = {
      nonce: ctx.args.nonce,
      checks: [...checks].sort((a, b) => order(a.name) - order(b.name)),
      versions: { app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome },
      ms: Math.round(performance.now() - startedAt),
    };
    try {
      fs.mkdirSync(ctx.args.outDir, { recursive: true });
      fs.writeFileSync(path.join(ctx.args.outDir, RESULT_FILE), `${JSON.stringify(result, null, 2)}\n`);
    } catch (err) {
      log(`${RESULT_FILE} 쓰기 실패: ${errorText(err)}`);
      app.exit(1);
      return;
    }
    const quit = ctx.getMenuTemplate().find((entry) => entry.label === TRAY_LABELS.quit);
    if (quit === undefined || typeof quit.click !== 'function') {
      log("트레이 메뉴에 '종료' 가 없음");
      app.exit(1);
      return;
    }
    quit.click();
  }

  return {
    start() {
      if (started) return;
      started = true;
      watchdog = setTimeout(() => finish(`감시 타이머 ${WATCHDOG_MS / 1000}초 (진행 중 검사: ${current})`), WATCHDOG_MS);
      run().then(
        () => finish(null),
        (err) => finish(`실행기 오류: ${errorText(err)}`),
      );
    },
  };
}

/**
 * Task 8 의 플랫폼별 메뉴 라벨(trayMenu.test.ts 의 목록을 손으로 옮김, 바꿀 때 함께 고침). Windows 는 '열기' 가 없음
 * @param {string} platform
 * @param {string} version
 * @returns {string[]}
 */
function expectedMenuLabels(platform, version) {
  const head = platform === 'win32' ? [titleLabel(version)] : [titleLabel(version), TRAY_LABELS.open];
  return [...head, '-', TRAY_LABELS.autostart, TRAY_LABELS.pin, TRAY_LABELS.light, TRAY_LABELS.opacity, TRAY_LABELS.resetPosition, '-', TRAY_LABELS.web, TRAY_LABELS.feedback, '-', TRAY_LABELS.quit];
}

/**
 * BGRA 비트맵의 서로 다른 색 수. limit 에 닿으면 멈춤
 * @param {Buffer} bitmap
 * @param {number} limit
 * @returns {number}
 */
function countColors(bitmap, limit) {
  const colors = new Set();
  for (let i = 0; i + 3 < bitmap.length && colors.size < limit; i += 4) colors.add(bitmap.readUInt32LE(i));
  return colors.size;
}

/**
 * @param {unknown} a
 * @param {readonly string[]} b
 * @returns {boolean}
 */
function sameList(a, b) {
  return Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * 조건이 참이 될 때까지 기다림. 시간을 넘기면 던짐
 * @param {() => boolean} predicate
 * @param {number} ms
 * @param {string} label
 */
async function waitFor(predicate, ms, label) {
  if (!(await poll(predicate, ms))) throw new Error(`기다림 시간 초과: ${label}`);
}

/**
 * 조건이 참이 될 때까지 기다리고 결과를 돌려줌(던지지 않음)
 * @param {() => boolean} predicate
 * @param {number} ms
 * @returns {Promise<boolean>}
 */
async function poll(predicate, ms) {
  const until = performance.now() + ms;
  while (!predicate()) {
    if (performance.now() >= until) return false;
    await delay(POLL_MS);
  }
  return true;
}

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} label
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms, label) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`시간 초과: ${label}`)), ms);
  });
  return /** @type {Promise<T>} */ (Promise.race([promise, timeout]).finally(() => clearTimeout(timer)));
}

/** @param {number} ms */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @param {string} text */
function clip(text) {
  return text.length > 1000 ? `${text.slice(0, 1000)}...` : text;
}

/** @param {unknown} err */
function errorText(err) {
  return err instanceof Error ? err.message : String(err);
}

/**
 * stderr 에 '[df-smoke] ...' 한 줄(바로 뒤에 exit 해도 남게 동기로)
 * @param {string} message
 */
function log(message) {
  try {
    fs.writeSync(2, `[df-smoke] ${message}\n`);
  } catch {
    // 쓸 곳이 없음
  }
}

module.exports = { createSmokeRun };
