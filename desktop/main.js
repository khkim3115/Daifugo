'use strict';
// 대부호 트레이 앱 main 프로세스. 트레이 빌드(개발 <저장소>/dist-tray, 패키지 resources/renderer)를 app://daifugo/tray.html 로 엶
// - 판정은 lib/*.cjs 순수 모듈이 하고(시험도 거기서 함) 이 파일은 Electron 에 잇기만 함
// - 최상위(ready 전) 순서: 스모크 인자, userData, 스킴 특권, enableSandbox, AUMID, 단일 인스턴스 잠금, whenReady (lib/mainSource.test.ts 가 봄)
// - tray-build.json 이 없거나 틀리거나 tray.html 이 없으면 처리기, 창, 트레이를 만들지 않고 오류 상자 뒤 exit 1
// - IPC 처리기는 createGuardedIpc 로만 등록함. 렌더러로 보내는 것은 sendToTray 하나뿐임
// - 창은 liveWindow() 로만 만짐(없거나 파괴됐거나 종료 중이면 null). 보이기는 showWindow, 숨기기는 hideWindow 하나씩
// - hooks 는 바깥(스모크 실행기)이 꽂는 연결점. 비어 있으면 기록하지 않고 허용 주소는 시스템 브라우저로 엶
// - 스모크(--df-smoke, 런처 scripts/smoke.cjs 가 붙임)는 prepareSmoke 한 곳에서 준비하고 smoke/run.cjs 는 그때만 require 함.
//   임시 프로필, ?smoke 진입, 기록 전용 열기, 원격 요청 기록과 취소, 콘솔 수집. 오류 상자는 띄우지 않음(stderr 와 exit 1)
// - 시각은 모두 performance.now() 로 잼
// - 원격 확인(호환 신호, macOS 새 버전)과 자동 업데이트(Windows)는 패키지이고 스모크가 아닐 때만 돎. electron-updater 는 startUpdater 의 판정 뒤에서만 require 함

const { app, BrowserWindow, ClipboardItem, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, net, protocol, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { APP_SCHEME, ENTRY_FILE, ENTRY_URL, SCHEME_PRIVILEGES, TRAY_BUILD_FILE, buildFileIndex, resolveAppRequest } = require('./lib/appProtocol.cjs');
const {
  AUTOSTART_NAME,
  autostartChecked,
  canManageLoginItems,
  firstRunAutostart,
  launchedHidden,
  loginItemQuery,
  loginItemSettings,
  secondInstanceAction,
} = require('./lib/autostart.cjs');
const { CHANNELS } = require('./lib/channels.cjs');
const {
  COMPAT_FIRST_DELAY_MS,
  COMPAT_MAX_BYTES,
  COMPAT_TIMEOUT_MS,
  COMPAT_URL,
  compareVersions,
  isUpdateRequired,
  nextCompatDelay,
  parseCompat,
  readRemoteText,
} = require('./lib/compat.cjs');
const { createGuardedIpc } = require('./lib/ipcGuard.cjs');
const { FEEDBACK_URL, WEB_URL, externalHref } = require('./lib/links.cjs');
const { createNavigationGuards } = require('./lib/navigation.cjs');
const { denyDownload, isPermissionAllowed, selectNoCertificate } = require('./lib/permissions.cjs');
const { DEFAULT_SIZE, MIN_SIZE, MOVE_TOLERANCE, isUserMove, placeWindow } = require('./lib/position.cjs');
const { DEFAULT_SETTINGS, OPACITY_STEPS, SETTINGS_FILE, THEMES, THEME_BACKGROUND, createSaver, readSettings, writeSettings } = require('./lib/settings.cjs');
const { parseSmokeArgs } = require('./lib/smokeArgs.cjs');
const { isLocalRequest } = require('./lib/smokeResult.cjs');
const { parseTrayBuild } = require('./lib/trayBuildInfo.cjs');
const { APP_LABEL, buildTrayMenuTemplate, titleLabel } = require('./lib/trayMenu.cjs');
const {
  EMPTY_UPDATE_VIEW,
  LATEST_YML_URL,
  RELEASES_URL,
  UPDATE_CHECK_MS,
  UPDATE_FIRST_DELAY_MS,
  parseLatestYmlVersion,
  shouldCheckRemote,
  shouldStartUpdater,
} = require('./lib/update.cjs');
const { BLUR_GRACE_MS, deferredBlurAction, shouldReloadAfterCrash, shouldHideOnBlur, trayClickAction, trayDoubleClickAction } = require('./lib/windowPolicy.cjs');
const { trayWindowPreferences } = require('./lib/windowPrefs.cjs');

/** @typedef {import('./lib/settings.cjs').Settings} Settings */
/** @typedef {import('./lib/update.cjs').UpdateView} UpdateView */
/**
 * 원격 글 읽기 하나(readRemoteText 결과, reject 없음). startRemoteChecks 가 판정 뒤 만듦
 * @typedef {(url: string) => Promise<{ ok: true, text: string } | { ok: false, error: string }>} RemoteRead
 */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/** @typedef {'start' | 'tray' | 'menu' | 'second-instance'} ShowReason */
/** @typedef {'blur' | 'request' | 'close' | 'toggle'} HideReason */
/**
 * 결정 기록 한 건. 탐색 가드의 { kind: 'navigate' | 'window-open', url, opened },
 * 권한의 { kind: 'permission-request' | 'permission-check', permission, url, allowed }, 로그인 항목의 { kind: 'login-item', on, managed }.
 * 스모크는 여기에 열기 { kind: 'open', url }, 원격 요청 { kind: 'request', url, method, resourceType, fromPage } 를 더함
 * @typedef {Record<string, unknown> & { kind: string }} MainRecord
 */
/**
 * 스모크 기록과 보고. smoke/run.cjs 의 ctx 가 같은 배열을 봄
 * @typedef {{
 *   records: { navigation: MainRecord[], permissions: MainRecord[], network: MainRecord[], loginItem: MainRecord[] },
 *   preloadReports: unknown[],
 *   cspReports: unknown[],
 *   consoleMessages: Array<{ level: string, message: string, sourceId: string, lineNumber: number }>
 * }} SmokeLog
 */

/** 개발 실행의 userData 폴더 이름(%APPDATA% 아래). 설치본과 저장소, 단일 인스턴스 잠금을 나눔 */
const DEV_USER_DATA = 'Daifugo-dev';
const WINDOW_TITLE = APP_LABEL;
const STATUS_TEXT = Object.freeze({ 404: 'Not Found', 405: 'Method Not Allowed' });
/** macOS 새 버전 첫 확인까지(시작 뒤 10초) */
const MAC_FIRST_CHECK_MS = 10000;

/**
 * 바깥에서 꽂는 연결점. record 는 결정 기록기, open 은 허용 주소를 여는 함수(없으면 shell.openExternal)
 * @type {{ record: ((entry: MainRecord) => void) | null, open: ((href: string) => void) | null }}
 */
const hooks = { record: null, open: null };

/** 스모크 인자. 런처가 붙인 --df-smoke 등이 없으면 { enabled: false, error: null } */
const smokeArgs = parseSmokeArgs(process.argv);
/** @type {SmokeLog | null} 스모크 실행일 때만 있음(prepareSmoke 가 만듦) */
let smokeLog = null;

/** @type {import('electron').BrowserWindow | null} 트레이 창. 닫기는 숨김이라 끝날 때까지 삶 */
let trayWindow = null;
/** @type {import('electron').Tray | null} 모듈 변수로 붙잡음(지역 변수면 GC 가 거둬 아이콘이 사라짐) */
let tray = null;
/** @type {Record<string, unknown> | null} 검증한 tray-build.json(parseTrayBuild 의 info). 스모크 실행기가 읽음 */
let trayBuild = null;
/** before-quit 과 업데이트 설치(installUpdate)에서 켬. 그 전의 창 닫기는 숨김 */
let isQuitting = false;
/** @type {Settings} 저장 설정. 바꿀 때는 새 객체로 바꿈 */
let settings = { ...DEFAULT_SETTINGS };
/** @type {string | null} */
let settingsFile = null;
/** @type {{ schedule: (s: Settings) => void, flush: () => void } | null} */
let saver = null;
/** 렌더러가 알린 판 진행 중 여부(혼자 하기 판, 온라인 방) */
let inGame = false;
/** 로그인 항목이 띄운 실행이라 첫 ready-to-show 에 보이지 않음 */
let startHidden = false;
/** 보이려는 상태. win.hide() 안에서 동기로 온 blur 를 바깥 클릭으로 읽지 않게 hide 전에 끔 */
let shownIntent = false;
let shownAt = -Infinity;
/** 렌더러가 죽어 자동으로 다시 읽은 마지막 시각(죽고 읽기 반복 방지) */
let lastCrashReloadAt = -Infinity;
/** @type {ShowReason | null} */
let showReason = null;
/** blur 로 숨긴 때. 트레이 좌클릭 경합 판정에 씀 */
let lastBlurHideAt = -Infinity;
/** 트레이 클릭, 더블클릭으로 보인 때. 더블클릭의 둘째 클릭이 바로 숨기지 않게 씀 */
let lastTrayShowAt = -Infinity;
/** @type {ReturnType<typeof setTimeout> | null} 유예 안에서 삼킨 blur 를 유예 뒤 한 번 더 보는 타이머 */
let deferredBlurTimer = null;
/** @type {Rect | null} 마지막 배치(또는 받아들인 사용자 이동) 뒤 getBounds() 로 읽은 창 사각형. 사용자 조작 판별의 기준 */
let lastPlacedBounds = null;
/**
 * @type {{ width: number, height: number } | null} 마지막으로 정한 크기(setBounds 에 넘긴 값, 또는 사용자가 바꾼 크기).
 * 소수 배율에서 getBounds() 의 폭과 높이는 넘긴 값보다 1~2 크게 돌아오고 다시 넣으면 계속 커지므로(150% 실측), 이동만 했을 때는 이 크기를 저장함
 */
let placedSize = null;
/** placeNow 가 setBounds 하는 중 */
let placing = false;
/** @type {UpdateView} 업데이트 상태(업데이트 필요, 받은 업데이트, macOS 새 버전). 바꿀 때는 setUpdateView 가 새 객체로 바꿈 */
let updateView = EMPTY_UPDATE_VIEW;
/** @type {ReturnType<typeof setTimeout> | null} 호환 신호 다음 확인 */
let compatTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} macOS 새 버전 다음 확인 */
let macCheckTimer = null;
/** @type {ReturnType<typeof setInterval> | null} Windows 업데이트 확인 주기. 받은 뒤에는 멈춤 */
let updaterTimer = null;
/** 첫 확인 지연 타이머 */
let updaterFirstTimer = null;
/** @type {import('electron-updater').AppUpdater | null} 시작한 업데이터(Windows 설치본만) */
let updater = null;
/** installUpdate 가 설치를 시작함. 설치 시작이 실패하면(던짐, error 이벤트) isQuitting 과 함께 되돌림 */
let installingUpdate = false;

// 최상위(ready 전, 동기). 순서가 의미를 가짐
// 0. 스모크 인자(smokeArgs, 위에서 읽음)가 틀리면 아무것도 만들지 않고 끝냄
// 1. userData: 잠금과 저장소가 이 폴더에 걸리므로 맨 먼저 정함. 스모크는 런처가 준 임시 프로필, 개발 실행은 Daifugo-dev, 패키지는 기본값
let userDataReady = true;
if (smokeArgs.error !== null) {
  userDataReady = false;
  logError(`smoke: ${smokeArgs.error}`);
  app.exit(1);
} else if (smokeArgs.enabled || !app.isPackaged) {
  const dir = smokeArgs.enabled ? smokeArgs.profile : path.join(app.getPath('appData'), DEV_USER_DATA);
  try {
    fs.mkdirSync(dir, { recursive: true });
    app.setPath('userData', dir);
  } catch (err) {
    userDataReady = false;
    logError(`userData: ${errorText(err)} (${dir})`);
    app.exit(1);
  }
}
if (userDataReady) {
  // 2. app:// 특권(ready 전에만 됨). 값은 SCHEME_PRIVILEGES 하나에서만 옴
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: SCHEME_PRIVILEGES }]);
  // 3. 모든 렌더러를 sandbox 로. 잠금보다 먼저 부름
  app.enableSandbox();
  // 4. Windows 앱 사용자 모델 ID(자동 실행 이름과 같은 상수)
  if (process.platform === 'win32') app.setAppUserModelId(AUTOSTART_NAME);
  // 5. 단일 인스턴스. 이미 떠 있으면 그쪽이 second-instance 로 창을 보이고 이쪽은 끝남
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', (_event, argv) => onSecondInstance(argv));
    // 트레이 앱이라 창이 없어도 끝나지 않음
    app.on('window-all-closed', () => {});
    app.on('before-quit', () => {
      isQuitting = true;
      clearDeferredBlur();
      clearUpdateTimers();
      flushSettings();
    });
    app.whenReady().then(() => onReady()).catch((err) => failReady(err));
  }
}

/**
 * ready 뒤 시작. 렌더러 검증과 색인, app:// 처리기, 세션 처리기, 인증서, 탐색 가드, IPC, (스모크 준비), 설정, 트레이, 창,
 * 자동 실행 첫 실행 처리, 원격 확인과 업데이트 시작, (스모크 시작) 순서. 모두 동기라 처리기가 첫 요청, 첫 탐색, 첫 IPC 보다 먼저 섬. 던지면 failReady 가 받음
 */
function onReady() {
  Menu.setApplicationMenu(null);
  const root = app.isPackaged ? path.join(process.resourcesPath, 'renderer') : path.join(__dirname, '..', 'dist-tray');
  const renderer = loadRenderer(root);
  if (!renderer.ok) {
    failClosed(renderer.reason);
    return;
  }
  trayBuild = renderer.build;
  const { index } = renderer;
  const cspHeader = renderer.build.csp.header;
  protocol.handle(APP_SCHEME, (request) => serveApp(request, index, cspHeader));
  guardSession();
  app.on('select-client-certificate', selectNoCertificate);
  app.on('web-contents-created', (_event, contents) => guardWebContents(contents));
  const ipc = registerIpc();
  const smokeRun = smokeArgs.enabled ? prepareSmoke(ipc, root, smokeArgs) : null;
  loadSettings();
  const loginItem = process.platform === 'darwin' ? app.getLoginItemSettings() : {};
  startHidden = launchedHidden({ platform: process.platform, argv: process.argv, loginItem });
  createTray();
  createWindow();
  applyFirstRunAutostart();
  // 보이는 중에 디스플레이가 바뀌면 다시 배치함. 숨긴 창은 다음 표시가 배치함
  screen.on('display-added', () => placeIfShown());
  screen.on('display-removed', () => placeIfShown());
  screen.on('display-metrics-changed', () => placeIfShown());
  // 패키지이고 스모크가 아닐 때만 돎(판정은 각 함수 맨 앞)
  startRemoteChecks();
  startUpdater();
  if (smokeRun !== null) smokeRun.start();
}

/**
 * 렌더러 루트 검증. tray-build.json 읽기와 검증, 파일 색인, tray.html 유무. throw 하지 않음
 * @param {string} root
 * @returns {{ ok: true, index: Map<string, { filePath: string, contentType: string }>, build: { csp: { meta: string, header: string } } & Record<string, unknown> } | { ok: false, reason: string }}
 */
function loadRenderer(root) {
  const buildFile = path.join(root, TRAY_BUILD_FILE);
  let text;
  try {
    text = fs.readFileSync(buildFile, 'utf8');
  } catch (err) {
    return { ok: false, reason: `${TRAY_BUILD_FILE}: 읽지 못함 (${errorText(err)})` };
  }
  const parsed = parseTrayBuild(text);
  if (!parsed.ok) return { ok: false, reason: `${TRAY_BUILD_FILE}: ${parsed.error} (${buildFile})` };
  let index;
  try {
    index = buildFileIndex(root);
  } catch (err) {
    return { ok: false, reason: `renderer: 렌더러 루트를 훑지 못함 (${errorText(err)})` };
  }
  if (!index.has(ENTRY_FILE)) return { ok: false, reason: `${ENTRY_FILE}: 렌더러 루트에 없음 (${root})` };
  return { ok: true, index, build: parsed.info };
}

/**
 * 트레이 빌드를 못 읽음. 처리기, 창, 트레이를 만들지 않고 알린 뒤 끝냄(fail-closed)
 * @param {string} reason
 */
function failClosed(reason) {
  logError(reason);
  // 스모크는 사람이 없어 모달 상자가 실행을 멈추므로 띄우지 않음(런처가 exit 1 과 stderr 로 앎)
  if (!smokeArgs.enabled) dialog.showErrorBox('트레이 화면 파일을 읽지 못해 종료함', 'npm run build:tray 를 먼저 실행함');
  app.exit(1);
}

/**
 * ready 뒤 시작이 던짐. 반쯤 선 채 두지 않고 끝냄
 * @param {unknown} err
 */
function failReady(err) {
  const stack = err instanceof Error && typeof err.stack === 'string' ? `\n${err.stack}` : '';
  logError(`ready: ${errorText(err)}${stack}`);
  if (!smokeArgs.enabled) dialog.showErrorBox('대부호를 시작하지 못해 종료함', errorText(err));
  app.exit(1);
}

// app:// 처리기

/**
 * app:// 요청 하나에 답함(판정은 resolveAppRequest). 무엇이 잘못돼도 reject 하지 않고 404 를 냄
 * 200 은 파일 본문에 Content-Type(색인), nosniff, CSP 헤더. HEAD 는 본문 없이 헤더만
 * @param {Request} request
 * @param {Map<string, { filePath: string, contentType: string }>} index
 * @param {string} cspHeader
 * @returns {Promise<Response>}
 */
async function serveApp(request, index, cspHeader) {
  const method = request.method;
  try {
    const resolved = resolveAppRequest({ method, url: request.url }, index);
    if (resolved.status !== 200) return plainResponse(resolved.status, method);
    const headers = {
      'content-type': resolved.contentType,
      'x-content-type-options': 'nosniff',
      'content-security-policy': cspHeader,
    };
    if (method === 'HEAD') return new Response(null, { status: 200, headers });
    const file = await net.fetch(pathToFileURL(resolved.filePath).toString());
    if (!file.ok) return plainResponse(404, method);
    return new Response(file.body, { status: 200, headers });
  } catch {
    return plainResponse(404, method);
  }
}

/**
 * 본문이 한 줄인 404, 405(text/plain). 405 는 Allow 를 담음. HEAD 는 본문 없이
 * @param {404 | 405} status
 * @param {string} method
 * @returns {Response}
 */
function plainResponse(status, method) {
  /** @type {Record<string, string>} */
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' };
  if (status === 405) headers['allow'] = 'GET, HEAD';
  return new Response(method === 'HEAD' ? null : STATUS_TEXT[status], { status, headers });
}

// 보안 처리기

/**
 * 기본 세션 처리기. Electron 은 처리기가 없으면 권한을 모두 허락하고 다운로드를 받음.
 * 결정(callback, 반환값)을 먼저 내고 그 뒤에 기록함. 장치(HID, USB, 시리얼) 권한은 모두 거부
 */
function guardSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const allowed = isPermissionAllowed({ permission, requestingUrl: details.requestingUrl });
    callback(allowed);
    recordEntry({ kind: 'permission-request', permission, url: details.requestingUrl, allowed });
  });
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    const allowed = isPermissionAllowed({ permission, requestingOrigin, requestingUrl: details?.requestingUrl });
    recordEntry({ kind: 'permission-check', permission, url: requestingOrigin, allowed });
    return allowed;
  });
  ses.setDevicePermissionHandler(() => false);
  ses.on('will-download', denyDownload);
}

/**
 * 모든 webContents(트레이 창, DevTools 등)에 탐색 가드를 검. open, record 는 부를 때 hooks 를 읽음.
 * will-frame-navigate 와 will-redirect 는 details 이벤트 하나만 넘김(가드가 event.url 을 읽음).
 * will-frame-navigate 는 메인 프레임과 하위 프레임 탐색에 모두 오므로 will-navigate 는 걸지 않음(허용 탐색이 두 번 기록되지 않게)
 * @param {import('electron').WebContents} contents
 */
function guardWebContents(contents) {
  const guards = createNavigationGuards({ open: (href) => openExternal(href), record: (entry) => recordEntry(entry) });
  contents.on('will-frame-navigate', (details) => guards.willNavigate(details));
  contents.on('will-redirect', (details) => guards.willNavigate(details));
  contents.setWindowOpenHandler(guards.windowOpen);
  contents.on('will-attach-webview', guards.willAttachWebview);
}

/**
 * 허용 목록 주소를 시스템 브라우저로 엶. 탐색 가드와 트레이 메뉴가 같이 씀. externalHref 를 지난 값만 엶
 * @param {string} href
 */
function openExternal(href) {
  const safe = externalHref(href);
  if (safe === null) return;
  if (hooks.open !== null) {
    hooks.open(safe);
    return;
  }
  shell.openExternal(safe).catch((err) => logError(`openExternal: ${errorText(err)}`));
}

/**
 * 기록 한 건을 hooks.record 에 넘김. 기록기가 던지면 다음 tick 에 다시 던짐(이미 한 일은 그대로)
 * @param {MainRecord} entry
 */
function recordEntry(entry) {
  const record = hooks.record;
  if (record === null) return;
  try {
    record(entry);
  } catch (err) {
    setImmediate(() => {
      throw err;
    });
  }
}

// IPC

/**
 * IPC 처리기. 발신자는 메시지마다 트레이 창의 메인 프레임인지 봄. 받은 값은 여기서 검증하고 틀리면 무시함.
 * 등록 창구를 돌려줌(스모크 채널도 같은 발신자 검증으로 등록하게)
 * @returns {ReturnType<typeof createGuardedIpc>}
 */
function registerIpc() {
  const ipc = createGuardedIpc(ipcMain, () => {
    const win = liveWindow();
    return win === null ? null : win.webContents;
  });
  ipc.handle(CHANNELS.appInfo, () => appInfo());
  ipc.on(CHANNELS.setInGame, (_event, on) => setInGame(on));
  ipc.on(CHANNELS.setPinned, (_event, on) => setPinned(on));
  ipc.on(CHANNELS.hide, () => hideWindow('request'));
  return ipc;
}

/** df-app-info 응답(src/tray/desktop.ts 의 AppInfo) */
function appInfo() {
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    ...viewState(),
  };
}

/** 화면 상태(src/tray/desktop.ts 의 TrayViewState). updateRequired 는 호환 신호 판정 */
function viewState() {
  return { pinned: settings.pinned, theme: settings.theme, updateRequired: updateView.required };
}

/** 렌더러로 상태 전체를 보냄 */
function sendState() {
  sendToTray(CHANNELS.state, viewState());
}

// 스모크

/**
 * 스모크 준비(ready 뒤, 설정, 트레이, 창보다 먼저). 결정 기록을 모으고, 허용 주소는 열지 않고 기록만 하고,
 * app:, devtools:, data:, 렌더러 루트 안 file: 밖 요청은 모두 기록하고 취소함. 스모크 두 채널도 같은 발신자 검증으로 받음.
 * 실행기(smoke/run.cjs)는 여기서만 require 하고, 실행기는 만들 때 로그인 항목 쓰기를 기록 전용 대체 함수로 바꿈(자동 실행 처리보다 먼저).
 * clipboard, ClipboardItem 은 실행기가 클립보드 검사 앞뒤로 이 PC 의 클립보드를 읽어 두고 되돌리는 데만 씀
 * @param {ReturnType<typeof createGuardedIpc>} ipc
 * @param {string} root 렌더러 루트
 * @param {{ outDir: string, nonce: string }} args
 * @returns {{ start(): void }}
 */
function prepareSmoke(ipc, root, args) {
  /** @type {SmokeLog} */
  const log = {
    records: { navigation: [], permissions: [], network: [], loginItem: [] },
    preloadReports: [],
    cspReports: [],
    consoleMessages: [],
  };
  smokeLog = log;
  const { records } = log;
  hooks.record = (entry) => {
    if (entry.kind.startsWith('permission-')) records.permissions.push(entry);
    else if (entry.kind === 'login-item') records.loginItem.push(entry);
    else records.navigation.push(entry);
  };
  hooks.open = (href) => {
    records.navigation.push({ kind: 'open', url: href });
  };
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const local = isLocalRequest(details.url, root);
    callback({ cancel: !local });
    if (!local) {
      const fromPage = details.webContentsId !== undefined;
      records.network.push({ kind: 'request', url: details.url, method: details.method, resourceType: details.resourceType, fromPage });
    }
  });
  ipc.on(CHANNELS.smokePreload, (_event, report) => log.preloadReports.push(report));
  ipc.on(CHANNELS.smokeCsp, (_event, report) => log.cspReports.push(report));
  const { createSmokeRun } = require('./smoke/run.cjs');
  return createSmokeRun({
    args: { outDir: args.outDir, nonce: args.nonce },
    app,
    session: session.defaultSession,
    net,
    clipboard,
    ClipboardItem,
    getWindow: () => liveWindow(),
    getMenuTemplate: () => buildMenuTemplate(),
    trayBuild,
    ...log,
    showWindow: (reason) => showWindow(reason),
    hideWindow: (reason) => hideWindow(reason),
    trayClick: () => onTrayClick(),
    getInGame: () => getInGame(),
  });
}

/**
 * 렌더러로 보냄. main 에서 렌더러로 가는 것은 모두 이 함수임
 * @param {string} channel CHANNELS 의 값
 * @param {unknown} value
 */
function sendToTray(channel, value) {
  const win = liveWindow();
  if (win === null) return;
  win.webContents.send(channel, value);
}

// 설정

/** 설정을 동기로 읽음. 못 읽으면 한 줄 남기고 기본값(settings.cjs 가 첫 실행이 아닌 것으로 줌) */
function loadSettings() {
  const file = path.join(app.getPath('userData'), SETTINGS_FILE);
  const loaded = readSettings(file);
  settingsFile = file;
  settings = loaded.settings;
  if (loaded.error !== null) logError(`settings: 읽지 못해 기본값으로 시작함 (${loaded.error})`);
  saver = createSaver({ write: (s) => writeSettingsFile(s) });
}

/**
 * 설정 파일 쓰기. 실패는 한 줄 남기고 삼킴(타이머 안에서 던지면 메인 프로세스 예외가 됨)
 * @param {Settings} s
 */
function writeSettingsFile(s) {
  if (settingsFile === null) return;
  try {
    writeSettings(settingsFile, s);
  } catch (err) {
    logError(`settings: ${errorText(err)} (${settingsFile})`);
  }
}

/** 지금 설정의 저장을 예약함(300ms 뒤 마지막 값 한 번) */
function saveSettings() {
  if (saver !== null) saver.schedule(settings);
}

/** 남은 저장을 바로 씀. 종료, 로그오프, 첫 실행 표시 때 */
function flushSettings() {
  if (saver === null) return;
  try {
    saver.flush();
  } catch (err) {
    logError(`settings: ${errorText(err)}`);
  }
}

// 자동 실행

/** 로그인 항목을 관리하는 실행인가(패키지이고 스모크가 아니고 win32, darwin). 개발 실행과 스모크는 이 PC 의 로그인 항목을 바꾸지 않음 */
function managesLoginItems() {
  return canManageLoginItems({ isPackaged: app.isPackaged, smoke: smokeArgs.enabled, platform: process.platform });
}

/**
 * 로그인 항목을 켜거나 끔. setLoginItemSettings 는 이 함수에서만 부르고 관리하는 실행에서만 OS 를 부름
 * @param {boolean} on
 */
function setLoginItem(on) {
  const managed = managesLoginItems();
  if (managed) {
    const options = loginItemSettings(process.platform, on);
    if (options !== null) app.setLoginItemSettings(options);
  }
  recordEntry({ kind: 'login-item', on, managed });
}

/** 첫 실행이면 자동 실행 기본값을 적용함(Windows 는 켬). 관리하는 실행에서만 하고 적용했다고 곧바로 씀 */
function applyFirstRunAutostart() {
  if (!managesLoginItems() || settings.autostartDefaultApplied) return;
  if (firstRunAutostart(process.platform)) setLoginItem(true);
  settings = { ...settings, autostartDefaultApplied: true };
  saveSettings();
  flushSettings();
}

/**
 * 메뉴 '자동 실행'. Windows 는 OS 가 원본이라 적지 않고, macOS 는 체크 상태를 설정에 적음(확인 안 함)
 * @param {boolean} on
 */
function setAutostart(on) {
  setLoginItem(on);
  if (process.platform === 'darwin') {
    settings = { ...settings, macAutostart: on };
    saveSettings();
  }
  refreshTrayMenu();
}

// 호환 신호와 업데이트

/**
 * 원격 확인 시작(패키지이고 스모크가 아닐 때만). 호환 신호는 모든 OS, 새 버전 알림은 macOS 만.
 * 원격 읽기는 판정 뒤 여기서 만든 read 하나로만 함(시간 제한, 크기 제한, reject 없음)
 */
function startRemoteChecks() {
  if (!shouldCheckRemote({ isPackaged: app.isPackaged, smoke: smokeArgs.enabled })) return;
  /** @type {RemoteRead} */
  const read = (url) => readRemoteText(net.fetch, url, { timeoutMs: COMPAT_TIMEOUT_MS, maxBytes: COMPAT_MAX_BYTES });
  compatTimer = setTimeout(() => runCheck(() => checkCompat(read)), COMPAT_FIRST_DELAY_MS);
  if (process.platform === 'darwin') macCheckTimer = setTimeout(() => runCheck(() => checkMacNewer(read)), MAC_FIRST_CHECK_MS);
}

/**
 * 확인 하나를 돌림. 던지면 한 줄 남김(다음 확인은 상태를 바꾸기 전에 이미 예약함)
 * @param {() => Promise<void>} check
 */
function runCheck(check) {
  check().catch((err) => logError(`remote: ${errorText(err)}`));
}

/**
 * 호환 신호 한 번 확인. 다음 확인을 먼저 예약하고(nextCompatDelay) 성공일 때만 업데이트 필요 여부를 바꿈. 실패면 지난 값 유지
 * @param {RemoteRead} read
 */
async function checkCompat(read) {
  compatTimer = null;
  const res = await read(COMPAT_URL);
  if (isQuitting) return;
  const parsed = res.ok ? parseCompat(res.text) : res;
  compatTimer = setTimeout(() => runCheck(() => checkCompat(read)), nextCompatDelay(parsed.ok));
  if (!parsed.ok) {
    logError(`compat: ${parsed.error}`);
    return;
  }
  setUpdateView({ required: isUpdateRequired(app.getVersion(), parsed.minTrayVersion) });
}

/**
 * macOS 새 버전 한 번 확인. latest.yml 의 버전이 지금보다 높으면 macNewer 로 둠. 다음 확인은 UPDATE_CHECK_MS 뒤. 못 읽으면 지난 값 유지
 * @param {RemoteRead} read
 */
async function checkMacNewer(read) {
  macCheckTimer = null;
  const res = await read(LATEST_YML_URL);
  if (isQuitting) return;
  macCheckTimer = setTimeout(() => runCheck(() => checkMacNewer(read)), UPDATE_CHECK_MS);
  const version = res.ok ? parseLatestYmlVersion(res.text) : null;
  if (version === null) {
    logError(`latest.yml: ${res.ok ? '버전 줄이 없거나 형식이 틀림' : res.error}`);
    return;
  }
  setUpdateView({ macNewer: compareVersions(version, app.getVersion()) === 1 ? version : null });
}

/**
 * 업데이트 상태 일부를 바꿈. 새 얼린 객체로 바꾸고, 바뀐 값이 있으면 메뉴를, required 가 바뀌면 렌더러 상태도 갱신함
 * @param {Partial<UpdateView>} patch
 */
function setUpdateView(patch) {
  const prev = updateView;
  const next = Object.freeze({ ...prev, ...patch });
  if (next.required === prev.required && next.downloaded === prev.downloaded && next.macNewer === prev.macNewer) return;
  updateView = next;
  if (next.required !== prev.required) sendState();
  refreshTrayMenu();
}

/**
 * Windows 자동 업데이트(설치본, 스모크 아님). electron-updater 는 판정 뒤 여기서만 불러옴(개발 실행과 스모크는 모듈을 읽지 않음).
 * 첫 확인은 UPDATE_FIRST_DELAY_MS 뒤, 그 뒤 UPDATE_CHECK_MS 마다 확인하고, 받아 두면 메뉴에 설치 항목을 띄우고 확인을 멈춤. 오류는 한 줄 남기기만 함.
 * 시작이 던져도 앱은 자동 업데이트 없이 계속 뜸(onReady 로 번지면 오류 창과 종료가 매번 반복됨)
 */
function startUpdater() {
  if (!shouldStartUpdater({ platform: process.platform, isPackaged: app.isPackaged, smoke: smokeArgs.enabled })) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = false;
    // 태그가 tray-vX.Y.Z 라 semver 가 아님. 켜면 릴리스를 건너뜀
    autoUpdater.allowPrerelease = false;
    autoUpdater.on('update-downloaded', (info) => {
      stopUpdaterChecks();
      setUpdateView({ downloaded: info.version });
    });
    autoUpdater.on('error', (err) => {
      // 설치 시작이 실패하면 앱이 끝나지 않으므로 종료 표시를 되돌림(downloaded 는 둬서 메뉴 항목이 남음)
      if (installingUpdate) {
        isQuitting = false;
        installingUpdate = false;
      }
      logError(`updater: ${errorText(err)}`);
    });
    updater = autoUpdater;
    const check = () => {
      // 거절은 error 이벤트가 이미 남김. 받기 약속의 거절도 같은 이벤트로 남으므로 삼킴
      autoUpdater.checkForUpdates().catch(() => null).then((r) => {
        if (r && r.downloadPromise) r.downloadPromise.catch(() => {});
      });
    };
    updaterFirstTimer = setTimeout(() => {
      updaterFirstTimer = null;
      check();
    }, UPDATE_FIRST_DELAY_MS);
    updaterTimer = setInterval(check, UPDATE_CHECK_MS);
  } catch (err) {
    stopUpdaterChecks();
    updater = null;
    logError(`updater: ${errorText(err)}`);
  }
}

/**
 * 받은 업데이트 설치(메뉴). 조용히 설치하고(isSilent) 끝나면 다시 띄움(isForceRunAfter). NSIS 는 설치기를 띄우고 app.quit() 을 부르며
 * before-quit 이 창을 닫기 전에 옴. isQuitting 을 먼저 켜 두는 것은 close 처리기가 종료를 막지 않게 하는 방어임.
 * 설치 시작이 실패하면 앱이 끝나지 않으므로 되돌림(던지면 여기서, 실패를 error 이벤트로 알리면 startUpdater 의 처리기에서)
 */
function installUpdate() {
  if (updater === null || updateView.downloaded === null) return;
  installingUpdate = true;
  isQuitting = true;
  try {
    updater.quitAndInstall(true, true);
  } catch (err) {
    isQuitting = false;
    installingUpdate = false;
    logError(`updater: ${errorText(err)}`);
  }
}

/** Windows 업데이트 확인 주기를 멈춤 */
function stopUpdaterChecks() {
  if (updaterFirstTimer !== null) clearTimeout(updaterFirstTimer);
  updaterFirstTimer = null;
  if (updaterTimer !== null) clearInterval(updaterTimer);
  updaterTimer = null;
}

/** 원격 확인과 업데이트 타이머를 모두 지움(종료 때) */
function clearUpdateTimers() {
  if (compatTimer !== null) clearTimeout(compatTimer);
  if (macCheckTimer !== null) clearTimeout(macCheckTimer);
  compatTimer = null;
  macCheckTimer = null;
  stopUpdaterChecks();
}

// 트레이

/** 트레이 아이콘과 툴팁. Windows 는 좌클릭이 팝업 토글이고 우클릭마다 메뉴를 새로 만들어 띄움. 그 밖은 메뉴를 붙임 */
function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  if (icon.isEmpty()) logError(`tray icon: 빈 이미지 (${iconPath})`);
  tray = new Tray(icon);
  tray.setToolTip(titleLabel(app.getVersion()));
  if (process.platform === 'win32') {
    tray.on('click', () => onTrayClick());
    tray.on('double-click', () => onTrayDoubleClick());
    tray.on('right-click', () => onTrayRightClick());
  }
  refreshTrayMenu();
}

/** 지금 상태로 만든 트레이 메뉴 템플릿. 자동 실행 체크는 관리하는 실행에서만 OS(또는 macOS 설정)를 읽고 그 밖은 꺼진 채 */
function buildMenuTemplate() {
  const platform = process.platform;
  const managed = managesLoginItems();
  const loginItem = managed && platform === 'win32' ? app.getLoginItemSettings(loginItemQuery(platform)) : {};
  return buildTrayMenuTemplate(
    {
      platform,
      version: app.getVersion(),
      autostart: managed && autostartChecked({ platform, loginItem, settings }),
      canAutostart: managed,
      pinned: settings.pinned,
      theme: settings.theme,
      opacity: settings.opacity,
      hasSavedBounds: settings.bounds !== null,
      update: updateView,
    },
    {
      open: () => showWindow('menu'),
      toggleAutostart: (on) => setAutostart(on),
      togglePin: (on) => setPinned(on),
      setTheme: (theme) => setTheme(theme),
      setOpacity: (step) => setOpacity(step),
      resetPosition: () => resetPosition(),
      openWeb: () => openExternal(WEB_URL),
      openFeedback: () => openExternal(FEEDBACK_URL),
      quit: () => app.quit(),
      installUpdate: () => installUpdate(),
      openReleases: () => openExternal(RELEASES_URL),
    },
  );
}

/** macOS, Linux 는 붙인 메뉴를 다시 만듦. Windows 는 우클릭 때 만드므로 할 일 없음 */
function refreshTrayMenu() {
  if (tray === null || isQuitting || process.platform === 'win32') return;
  tray.setContextMenu(Menu.buildFromTemplate(/** @type {any} */ (buildMenuTemplate())));
}

/** Windows 우클릭. 메뉴를 열 때마다 새로 만들어 자동 실행 체크가 그 순간의 OS 상태를 따름 */
function onTrayRightClick() {
  if (tray === null || isQuitting) return;
  tray.popUpContextMenu(Menu.buildFromTemplate(/** @type {any} */ (buildMenuTemplate())));
}

/** Windows 좌클릭. 트레이로 보인 직후면 무시하고(더블클릭의 둘째 클릭), 보이면 숨기고, blur 로 숨긴 직후면 무시하고(그 클릭이 낳은 blur), 그 밖은 보임 */
function onTrayClick() {
  const win = liveWindow();
  if (win === null) return;
  const now = performance.now();
  const action = trayClickAction({ now, visible: shownIntent && win.isVisible(), lastBlurHideAt, lastTrayShowAt });
  if (action === 'hide') hideWindow('toggle');
  else if (action === 'show') {
    lastTrayShowAt = now;
    showWindow('tray');
  }
}

/** Windows 더블클릭. 숨어 있으면 보이고 보이면 그대로 둠(숨기지 않음) */
function onTrayDoubleClick() {
  const win = liveWindow();
  if (win === null) return;
  if (trayDoubleClickAction({ visible: shownIntent && win.isVisible() }) === 'show') {
    lastTrayShowAt = performance.now();
    showWindow('tray');
  }
}

/**
 * 두 번째 실행. '--hidden' 이면 무시하고 아니면 창을 보임
 * @param {string[]} argv
 */
function onSecondInstance(argv) {
  if (secondInstanceAction(argv) === 'show') showWindow('second-instance');
}

// 트레이 창

/** 프레임 없는 팝업. 숨긴 채 만들고 ready-to-show 에 보임(로그인 실행이면 숨긴 채). 닫기는 숨김 */
function createWindow() {
  const win = new BrowserWindow({
    width: DEFAULT_SIZE.width,
    height: DEFAULT_SIZE.height,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    frame: false,
    resizable: true,
    maximizable: false,
    // 작업 표시줄 단추가 없어 최소화하면 되찾기 어려움
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: WINDOW_TITLE,
    backgroundColor: THEME_BACKGROUND[settings.theme],
    webPreferences: trayWindowPreferences(path.join(__dirname, 'preload.js')),
  });
  win.setOpacity(settings.opacity / 100);
  trayWindow = win;
  win.once('ready-to-show', () => {
    if (!startHidden) showWindow('start');
  });
  win.on('show', () => {
    shownIntent = true;
  });
  win.on('hide', () => {
    shownIntent = false;
    clearDeferredBlur();
  });
  win.on('blur', () => onBlur());
  win.on('moved', () => onBoundsChanged());
  win.on('resized', () => onBoundsChanged());
  win.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    hideWindow('close');
  });
  // Windows 로그오프, 종료에서는 before-quit 이 오지 않음
  win.on('session-end', () => flushSettings());
  win.webContents.on('render-process-gone', (_event, details) => onRendererGone(details));
  // 메인 프레임의 문서 전환은 새 렌더러 상태라 판 진행 중 값을 비움(새 화면이 마운트 때 자기 값을 보냄)
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) setInGame(false);
  });
  // 렌더러 콘솔. 개발 실행은 stderr 로 중계하고 스모크는 모음(securityWarnings, consoleErrors 검사)
  if (!app.isPackaged || smokeLog !== null) win.webContents.on('console-message', (details) => onConsoleMessage(details));
  // 개발 실행만 DevTools(분리 창)
  if (!app.isPackaged && process.env.DF_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'detach' });
  loadEntry(win);
}

/**
 * 트레이 화면 읽기. 첫 로드와 렌더러 복구가 같이 씀. 스모크는 ?smoke 로 열어 preload 보고와 페이지 AI 확인 훅을 켬
 * @param {import('electron').BrowserWindow} win
 */
function loadEntry(win) {
  win.loadURL(ENTRY_URL + (smokeArgs.enabled ? '?smoke' : '')).catch((err) => logError(`loadURL: ${errorText(err)}`));
}

/**
 * 렌더러 종료 처리. 판 진행 중 값을 비우고, 정상 종료가 아니면 다시 읽음(10초 안의 반복은 막음)
 * @param {{ reason: string, exitCode: number }} details
 */
function onRendererGone(details) {
  logError(`renderer: ${details.reason} (exit ${details.exitCode})`);
  setInGame(false);
  const now = performance.now();
  const win = liveWindow();
  if (win === null) return;
  if (shouldReloadAfterCrash({ reason: details.reason, now, lastReloadAt: lastCrashReloadAt })) {
    lastCrashReloadAt = now;
    loadEntry(win);
  } else if (details.reason !== 'clean-exit') {
    logError('renderer: 다시 읽기 생략(직전 자동 읽기 뒤 10초 안에 또 종료)');
  }
}

/**
 * 만져도 되는 트레이 창. 없거나 파괴됐거나 종료 중이면 null
 * @returns {import('electron').BrowserWindow | null}
 */
function liveWindow() {
  if (isQuitting || trayWindow === null || trayWindow.isDestroyed()) return null;
  return trayWindow;
}

/**
 * 창을 보이고 앞으로 가져옴. 시각과 이유를 먼저 정하고(blur 유예가 읽음) 다시 배치한 뒤 show, focus
 * @param {ShowReason} reason
 */
function showWindow(reason) {
  const win = liveWindow();
  if (win === null) return;
  shownAt = performance.now();
  showReason = reason;
  shownIntent = true;
  clearDeferredBlur();
  placeNow();
  win.show();
  win.focus();
}

/**
 * 창을 숨김. 보이려는 상태를 hide 전에 끄고, blur 로 숨긴 때만 시각을 남김
 * @param {HideReason} reason
 */
function hideWindow(reason) {
  const win = liveWindow();
  if (win === null) return;
  shownIntent = false;
  clearDeferredBlur();
  win.hide();
  if (reason === 'blur') lastBlurHideAt = performance.now();
}

/**
 * 판 진행 중 여부. 바뀔 때만 반영하고, 판 중에는 숨겨도 타이머가 늦어지지 않게 스로틀을 끔
 * @param {unknown} on
 */
function setInGame(on) {
  if (typeof on !== 'boolean' || on === inGame) return;
  inGame = on;
  const win = liveWindow();
  if (win !== null) win.webContents.setBackgroundThrottling(!inGame);
}

/** @returns {boolean} 판 진행 중 여부 */
function getInGame() {
  return inGame;
}

/**
 * 창 고정(바깥을 눌러도 숨지 않음). 렌더러 단추와 트레이 메뉴가 같이 쓰고, 바꿀 때마다 렌더러에 상태 전체를 보냄
 * @param {unknown} on
 */
function setPinned(on) {
  if (typeof on !== 'boolean') return;
  settings = { ...settings, pinned: on };
  saveSettings();
  sendState();
  refreshTrayMenu();
}

/**
 * 테마(dark, light). 단계 밖 값은 무시. 창 바탕색, 렌더러 상태, 트레이 메뉴를 함께 갱신
 * @param {unknown} theme
 */
function setTheme(theme) {
  if (typeof theme !== 'string' || !THEMES.includes(theme)) return;
  settings = { ...settings, theme: /** @type {'dark' | 'light'} */ (theme) };
  const win = liveWindow();
  if (win !== null) win.setBackgroundColor(THEME_BACKGROUND[settings.theme]);
  saveSettings();
  sendState();
  refreshTrayMenu();
}

/**
 * 창 투명도(%). OPACITY_STEPS 의 단계만 받음
 * @param {unknown} step
 */
function setOpacity(step) {
  if (typeof step !== 'number' || !OPACITY_STEPS.includes(step)) return;
  settings = { ...settings, opacity: step };
  const win = liveWindow();
  if (win !== null) win.setOpacity(step / 100);
  saveSettings();
  refreshTrayMenu();
}

/** 위치 초기화. 저장 사각형을 지우고 보이는 중이면 아이콘 쪽에 기본 크기로 다시 놓음 */
function resetPosition() {
  settings = { ...settings, bounds: null };
  saveSettings();
  placeIfShown();
  refreshTrayMenu();
}

/** blur. 고정, DevTools, 판 진행 중, 유예가 아니면 숨김. 유예 안에서 삼킨 blur 는 유예 뒤 한 번 더 봄(시작 때 보인 창은 빼고) */
function onBlur() {
  const win = liveWindow();
  if (win === null || !shownIntent || !win.isVisible()) return;
  const now = performance.now();
  const devToolsOpen = win.webContents.isDevToolsOpened();
  if (shouldHideOnBlur({ now, shownAt, pinned: settings.pinned, devToolsOpen, inGame, visible: true })) {
    hideWindow('blur');
    return;
  }
  const withinGrace = now - shownAt <= BLUR_GRACE_MS;
  if (withinGrace && showReason !== 'start' && deferredBlurTimer === null) {
    deferredBlurTimer = setTimeout(checkDeferredBlur, shownAt + BLUR_GRACE_MS + 1 - now);
  }
}

/** 유예가 끝난 때의 확인 */
function checkDeferredBlur() {
  deferredBlurTimer = null;
  const win = liveWindow();
  if (win === null) return;
  const action = deferredBlurAction({
    visible: shownIntent && win.isVisible(),
    focused: win.isFocused(),
    pinned: settings.pinned,
    devToolsOpen: win.webContents.isDevToolsOpened(),
    inGame,
  });
  if (action === 'hide') hideWindow('blur');
}

function clearDeferredBlur() {
  if (deferredBlurTimer === null) return;
  clearTimeout(deferredBlurTimer);
  deferredBlurTimer = null;
}

/**
 * 창을 놓음. 저장 사각형이 있으면 가장 많이 겹치는 디스플레이 작업영역 안으로, 없으면 아이콘이 있는 디스플레이(모르면 주 디스플레이)에서
 * 아이콘 쪽에 기본 크기로. 놓은 뒤의 사각형이 사용자 이동 판별의 기준이 됨
 */
function placeNow() {
  const win = liveWindow();
  if (win === null) return;
  const iconBounds = tray === null ? null : tray.getBounds();
  const trayBounds = iconBounds !== null && iconBounds.width > 0 && iconBounds.height > 0 ? iconBounds : null;
  const trayDisplay = trayBounds === null ? screen.getPrimaryDisplay() : screen.getDisplayMatching(trayBounds);
  const saved = settings.bounds;
  const savedWorkArea = saved === null ? null : screen.getDisplayMatching(saved).workArea;
  const bounds = placeWindow({ saved, savedWorkArea, trayBounds, trayWorkArea: trayDisplay.workArea });
  placing = true;
  try {
    win.setBounds(bounds);
  } finally {
    placing = false;
    lastPlacedBounds = win.getBounds();
    placedSize = { width: bounds.width, height: bounds.height };
  }
}

/** 보이는 중이면 다시 배치함 */
function placeIfShown() {
  const win = liveWindow();
  if (win === null || !shownIntent || !win.isVisible()) return;
  placeNow();
}

/**
 * moved, resized. 마지막 배치에서 위치(isUserMove)나 크기가 허용 오차보다 바뀌었으면 사용자 조작으로 보고 사각형을 저장함.
 * 크기를 바꿨으면 지금 크기를, 옮기기만 했으면 마지막으로 정한 크기를 씀(placedSize 설명). 아직 한 번도 놓지 않은 창은 보지 않음
 */
function onBoundsChanged() {
  const win = liveWindow();
  if (win === null || placing || lastPlacedBounds === null || placedSize === null) return;
  const current = win.getBounds();
  const resized = isUserResize(current, lastPlacedBounds);
  if (!resized && !isUserMove(current, lastPlacedBounds)) return;
  const size = resized ? { width: current.width, height: current.height } : placedSize;
  const hadSaved = settings.bounds !== null;
  settings = { ...settings, bounds: { x: current.x, y: current.y, width: size.width, height: size.height } };
  lastPlacedBounds = current;
  placedSize = size;
  saveSettings();
  if (!hadSaved) refreshTrayMenu();
}

/**
 * 폭이나 높이가 허용 오차보다 바뀌었는가
 * @param {Rect} current
 * @param {Rect} baseline
 * @returns {boolean}
 */
function isUserResize(current, baseline) {
  return Math.abs(current.width - baseline.width) > MOVE_TOLERANCE || Math.abs(current.height - baseline.height) > MOVE_TOLERANCE;
}

// 출력

/**
 * 렌더러 콘솔 한 줄. 스모크는 모으고 개발 실행은 중계함
 * @param {{ level?: unknown, message?: unknown, sourceId?: unknown, lineNumber?: unknown }} details
 */
function onConsoleMessage(details) {
  if (smokeLog !== null) {
    const { level, message, sourceId, lineNumber } = details;
    smokeLog.consoleMessages.push({ level: String(level), message: String(message), sourceId: String(sourceId), lineNumber: Number(lineNumber) });
  }
  if (!app.isPackaged) relayConsole(details);
}

/**
 * 개발 실행의 렌더러 콘솔 중계. 제어 문자를 공백으로 바꿔 한 줄로 씀(가짜 [df] 줄이 생기지 않게)
 * @param {{ level?: unknown, message?: unknown, sourceId?: unknown, lineNumber?: unknown }} details
 */
function relayConsole(details) {
  const text = `[renderer ${String(details.level)}] ${String(details.message)} (${String(details.sourceId)}:${String(details.lineNumber)})`;
  writeStderr(text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' '));
}

/**
 * stderr 에 '[df] ...' 한 줄을 동기로 씀(바로 뒤에 exit 해도 남음)
 * @param {string} message
 */
function logError(message) {
  writeStderr(`[df] ${message}`);
}

/** @param {string} line */
function writeStderr(line) {
  try {
    fs.writeSync(2, `${line}\n`);
  } catch {
    // 쓸 곳이 없음(콘솔 없는 GUI 실행)
  }
}

/**
 * @param {unknown} err
 * @returns {string}
 */
function errorText(err) {
  return err instanceof Error ? err.message : String(err);
}
