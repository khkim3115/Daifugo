// desktop/main.js 소스 시험. 주석을 지운 소스를 글자로 읽어 배선 규칙만 봄(실행하지 않음)
// 글자로는 조건, 콜백 순서를 보지 못함. 실제 동작은 개발 실행과 스모크가 봄. electron 은 불러오지 않음
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { CHANNELS } = require('./channels.cjs') as { CHANNELS: Record<string, string> };

// 주석을 지운 소스. 문자열 안의 '//', '/*' 는 그대로 두고 블록 주석 자리의 줄바꿈은 남김(정규식 리터럴은 다루지 않음)
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, '');
      i = stop;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const SOURCE = stripComments(readFileSync(new URL('../main.js', import.meta.url), 'utf8'));

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

// `call` 바로 뒤 괄호 안 글(짝을 맞춰 자름)
function callArguments(text: string, call: string): string {
  const start = text.indexOf(call);
  if (start === -1) return '';
  let depth = 1;
  let i = start + call.length;
  for (; i < text.length && depth > 0; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth--;
  }
  return text.slice(start + call.length, i - 1);
}

// `function name(...) { ... }` 의 본문(중괄호 짝을 맞춰 자름). 없으면 ''
function functionBody(text: string, name: string): string {
  const start = text.indexOf(`function ${name}(`);
  if (start === -1) return '';
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i !== -1 && i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

describe('stripComments', () => {
  it('주석은 지우고 문자열 안의 // 와 줄 구조는 둠', () => {
    const src = ["const a = 'app://x'; // 꼬리", '/* 덩이', ' 주석 */ const b = "c/*d*/";'].join('\n');
    expect(stripComments(src)).toBe(["const a = 'app://x'; ", '', ' const b = "c/*d*/";'].join('\n'));
  });
});

describe('main.js 배선', () => {
  it('new BrowserWindow( 는 한 번이고 webPreferences 는 trayWindowPreferences( 호출뿐임', () => {
    expect(count(SOURCE, 'new BrowserWindow(')).toBe(1);
    expect(count(SOURCE, 'webPreferences')).toBe(1);
    const options = callArguments(SOURCE, 'new BrowserWindow(');
    expect(options).toMatch(/\bwebPreferences:\s*trayWindowPreferences\(/);
  });

  it('최상위 순서: userData, 스킴 특권, enableSandbox, AUMID, 단일 인스턴스 잠금, whenReady (각각 한 번)', () => {
    const calls = [
      "app.setPath('userData'",
      'protocol.registerSchemesAsPrivileged(',
      'app.enableSandbox()',
      'app.setAppUserModelId(',
      'app.requestSingleInstanceLock()',
      'app.whenReady()',
    ];
    for (const call of calls) expect(count(SOURCE, call), call).toBe(1);
    const positions = calls.map((call) => SOURCE.indexOf(call));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('스킴 특권은 SCHEME_PRIVILEGES 그대로임', () => {
    const args = callArguments(SOURCE, 'protocol.registerSchemesAsPrivileged(');
    expect(args).toMatch(/\bscheme:\s*APP_SCHEME\s*[,}]/);
    expect(args).toMatch(/\bprivileges:\s*SCHEME_PRIVILEGES\s*[,}]/);
  });

  it('additionalArguments 를 쓰지 않음', () => {
    expect(SOURCE).not.toContain('additionalArguments');
  });

  it('판 진행 중에 따라 setBackgroundThrottling( 을 부름', () => {
    expect(SOURCE).toMatch(/setBackgroundThrottling\(\s*!inGame\s*\)/);
  });

  it('ipcMain 은 require 구조 분해와 createGuardedIpc(ipcMain, 에만 나옴', () => {
    const electronImport = /\bconst\s*\{([^}]*)\}\s*=\s*require\(\s*'electron'\s*\)\s*;/.exec(SOURCE);
    expect(electronImport).not.toBeNull();
    const [statement = '', names = ''] = electronImport ?? [];
    expect(names.split(',').map((name) => name.trim())).toContain('ipcMain');
    expect(SOURCE).toMatch(/\bcreateGuardedIpc\(\s*ipcMain\s*,/);
    const rest = SOURCE.replace(statement, '').replace(/\bcreateGuardedIpc\(\s*ipcMain\s*,/g, '');
    expect(rest.match(/\bipcMain\b/g)).toBeNull();
  });

  it('AUMID 는 AUTOSTART_NAME 상수로만 씀', () => {
    expect(SOURCE).toContain('app.setAppUserModelId(AUTOSTART_NAME)');
    expect(SOURCE).not.toContain('com.khkim.daifugo');
  });

  it('애플리케이션 메뉴를 없앰', () => {
    expect(SOURCE).toContain('Menu.setApplicationMenu(null)');
  });

  it('app:// 처리기는 한 번 등록함', () => {
    expect(count(SOURCE, 'protocol.handle(')).toBe(1);
    expect(SOURCE).toMatch(/protocol\.handle\(\s*APP_SCHEME\s*,/);
  });

  it('webContents.send( 는 sendToTray 안에만 있고 부르는 곳은 모두 CHANNELS 의 키를 씀', () => {
    expect(count(SOURCE, 'function sendToTray(')).toBe(1);
    const body = functionBody(SOURCE, 'sendToTray');
    expect(count(body, 'webContents.send(')).toBeGreaterThan(0);
    expect(count(SOURCE, 'webContents.send(')).toBe(count(body, 'webContents.send('));
    const callSites = count(SOURCE, 'sendToTray(') - count(SOURCE, 'function sendToTray(');
    const keys = [...SOURCE.matchAll(/\bsendToTray\(\s*CHANNELS\.(\w+)\s*,/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys).toHaveLength(callSites);
    for (const key of keys) expect(Object.keys(CHANNELS), key).toContain(key);
  });

  it('IPC 채널은 글자가 아니라 CHANNELS 의 키로 씀', () => {
    expect(SOURCE).not.toMatch(/'df-[a-z-]+'/);
    for (const key of ['appInfo', 'setInGame', 'setPinned', 'hide']) expect(SOURCE, key).toContain(`CHANNELS.${key}`);
  });

  it('렌더러로 상태 전체를 df-state 로 보냄', () => {
    expect(SOURCE).toContain('sendToTray(CHANNELS.state, viewState())');
    expect(SOURCE).not.toContain('CHANNELS.pinned');
  });

  it('setLoginItemSettings 는 setLoginItem 본문 안에 한 번만 나옴', () => {
    expect(count(SOURCE, 'function setLoginItem(')).toBe(1);
    expect(SOURCE.match(/\bsetLoginItemSettings\b/g) ?? []).toHaveLength(1);
    expect(functionBody(SOURCE, 'setLoginItem').match(/\bsetLoginItemSettings\b/g) ?? []).toHaveLength(1);
  });

  it('openDevTools 는 같은 줄이나 바로 위 줄의 개발 실행과 DF_DEVTOOLS 조건 아래에서만 부름', () => {
    const lines = SOURCE.split('\n');
    let seen = 0;
    lines.forEach((line, i) => {
      if (!line.includes('openDevTools')) return;
      seen++;
      const above = lines
        .slice(0, i)
        .reverse()
        .find((candidate) => candidate.trim() !== '');
      const guard = `${above ?? ''}\n${line}`;
      expect(guard).toContain("process.env.DF_DEVTOOLS === '1'");
      expect(guard).toContain('!app.isPackaged');
    });
    expect(seen).toBe(1);
  });

  it('트레이 빌드를 못 읽으면 정해진 글로 오류 상자를 띄우고 exit 1', () => {
    const body = functionBody(SOURCE, 'failClosed');
    expect(body).toContain("dialog.showErrorBox('트레이 화면 파일을 읽지 못해 종료함', 'npm run build:tray 를 먼저 실행함')");
    expect(body).toContain('app.exit(1)');
  });

  it('405 응답은 Allow: GET, HEAD 를 담음', () => {
    expect(functionBody(SOURCE, 'plainResponse')).toMatch(/allow\W+GET, HEAD'/);
  });

  it('렌더러가 죽으면 판 진행 중 값을 비우고 정상 종료가 아니면 같은 입구로 다시 읽음', () => {
    expect(SOURCE).toMatch(/on\('render-process-gone', \(_event, details\) => onRendererGone\(details\)\)/);
    const body = functionBody(SOURCE, 'onRendererGone');
    expect(body).toContain('setInGame(false)');
    expect(body).toMatch(/shouldReloadAfterCrash\(\{ reason: details\.reason/);
    expect(body).toContain('loadEntry(win)');
    // 첫 로드와 다시 읽기가 한 곳(loadEntry)만 씀. 스모크의 ?smoke 도 거기서만 붙음
    expect(count(SOURCE, 'loadURL(')).toBe(1);
    expect(functionBody(SOURCE, 'loadEntry')).toContain("loadURL(ENTRY_URL + (smokeArgs.enabled ? '?smoke' : ''))");
  });

  it('창 제목과 툴팁은 DF', () => {
    expect(SOURCE).toContain('WINDOW_TITLE = APP_LABEL');
    expect(SOURCE).toContain('tray.setToolTip(titleLabel(app.getVersion()))');
    expect(count(SOURCE, '대부호')).toBe(1);
    expect(functionBody(SOURCE, 'failReady')).toContain('대부호');
  });

  it('창 배경은 테마 바탕색, 만든 뒤 저장 투명도', () => {
    expect(callArguments(SOURCE, 'new BrowserWindow(')).toContain('backgroundColor: THEME_BACKGROUND[settings.theme]');
    expect(SOURCE).toContain('setOpacity(settings.opacity / 100)');
    expect(SOURCE).not.toContain('WINDOW_BACKGROUND');
  });

  it('테마를 바꾸면 배경색, 상태, 메뉴를 갱신', () => {
    const body = functionBody(SOURCE, 'setTheme');
    expect(body).toContain('setBackgroundColor(');
    expect(body).toContain('sendState()');
    expect(body).toContain('refreshTrayMenu()');
  });

  it('투명도는 단계 값만', () => {
    expect(functionBody(SOURCE, 'setOpacity')).toContain('OPACITY_STEPS.includes(');
  });

  it('메인 프레임의 문서 간 탐색이 시작되면 판 진행 중 값을 비움', () => {
    expect(SOURCE).toMatch(
      /on\('did-start-navigation', \(details\) => \{\s*if \(details\.isMainFrame && !details\.isSameDocument\) setInGame\(false\);/,
    );
  });
});

describe('main.js 업데이트와 호환 신호', () => {
  it('electron-updater 는 startUpdater 안에서 판정 뒤에만 require', () => {
    expect(count(SOURCE, "require('electron-updater')")).toBe(1);
    const body = functionBody(SOURCE, 'startUpdater');
    const gate = body.indexOf('shouldStartUpdater({ platform: process.platform, isPackaged: app.isPackaged, smoke: smokeArgs.enabled })');
    const load = body.indexOf("require('electron-updater')");
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(load).toBeGreaterThan(gate);
    // 판정은 맨 앞의 이른 반환
    expect(body).toMatch(/^\s*if \(!shouldStartUpdater\(\{[^}]*\}\)\) return;/);
  });

  it('업데이트 시작이 던져도 앱을 끄지 않음', () => {
    const body = functionBody(SOURCE, 'startUpdater');
    const gate = body.search(/^\s*if \(!shouldStartUpdater\(/);
    const tryAt = body.indexOf('try {');
    const load = body.indexOf("require('electron-updater')");
    const catchAt = body.indexOf('catch (');
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(tryAt).toBeGreaterThan(gate);
    expect(load).toBeGreaterThan(tryAt);
    expect(catchAt).toBeGreaterThan(load);
    const handler = body.slice(catchAt);
    expect(handler).toContain('stopUpdaterChecks()');
    expect(handler).toContain('updater = null;');
    expect(handler).toContain('logError(');
    // 첫 확인 타이머도 정리 대상
    expect(functionBody(SOURCE, 'stopUpdaterChecks')).toContain('updaterFirstTimer');
  });

  it('업데이트 설정', () => {
    const body = functionBody(SOURCE, 'startUpdater');
    expect(body).toContain('autoUpdater.autoDownload = true;');
    expect(body).toContain('autoUpdater.autoInstallOnAppQuit = false;');
    expect(body).toContain('autoUpdater.allowPrerelease = false;');
    expect(SOURCE).not.toContain('checkForUpdatesAndNotify');
    // 확인은 모두 catch 를 붙임(시작 때 한 번과 주기)
    expect(count(SOURCE, 'checkForUpdates()')).toBe(count(SOURCE, 'checkForUpdates().catch('));
    expect(body).toContain('setInterval(');
    expect(body).toContain('UPDATE_CHECK_MS');
    // 첫 확인은 지연 뒤, 받기 약속의 거절도 삼킴
    expect(body).toContain('UPDATE_FIRST_DELAY_MS');
    expect(body).toMatch(/checkForUpdates\(\)\.catch\(\(\) => null\)\.then\(/);
    expect(body).toContain('downloadPromise.catch(');
    expect(body).toMatch(/autoUpdater\.on\('update-downloaded',/);
    expect(body).toMatch(/autoUpdater\.on\('error',/);
  });

  it('업데이트 설치는 isQuitting 을 먼저 켬', () => {
    const body = functionBody(SOURCE, 'installUpdate');
    const quitting = body.indexOf('isQuitting = true');
    expect(quitting).toBeGreaterThanOrEqual(0);
    expect(body.indexOf('quitAndInstall(true, true)')).toBeGreaterThan(quitting);
    expect(count(SOURCE, 'quitAndInstall(')).toBe(1);
  });

  it('업데이트 설치 실패면 isQuitting 을 되돌림', () => {
    expect(SOURCE).toContain('let installingUpdate = false;');
    const install = functionBody(SOURCE, 'installUpdate');
    const flag = install.indexOf('installingUpdate = true');
    expect(flag).toBeGreaterThanOrEqual(0);
    expect(install.indexOf('quitAndInstall(true, true)')).toBeGreaterThan(flag);
    // 동기로 던지면 되돌림
    expect(install).toMatch(
      /try \{\s*updater\.quitAndInstall\(true, true\);\s*\} catch \(err\) \{\s*isQuitting = false;\s*installingUpdate = false;\s*logError\(/,
    );
    // 설치 시작이 error 로 끝나면 되돌림. downloaded 는 그대로 둠(메뉴 항목이 남음)
    const updater = functionBody(SOURCE, 'startUpdater');
    expect(updater).toMatch(
      /autoUpdater\.on\('error', \(err\) => \{\s*if \(installingUpdate\) \{\s*isQuitting = false;\s*installingUpdate = false;\s*\}\s*logError\(/,
    );
    const onError = callArguments(updater, "autoUpdater.on('error',");
    expect(onError).not.toContain('downloaded');
    expect(onError).not.toContain('setUpdateView');
  });

  it('원격 확인은 shouldCheckRemote 뒤 readRemoteText(net.fetch', () => {
    const body = functionBody(SOURCE, 'startRemoteChecks');
    const gate = body.indexOf('shouldCheckRemote({ isPackaged: app.isPackaged, smoke: smokeArgs.enabled })');
    const read = body.indexOf('readRemoteText(net.fetch,');
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(read).toBeGreaterThan(gate);
    expect(body).toMatch(/^\s*if \(!shouldCheckRemote\(\{[^}]*\}\)\) return;/);
    // 원격 읽기는 여기 한 곳뿐
    expect(count(SOURCE, 'readRemoteText(')).toBe(1);
    expect(body).toContain('COMPAT_FIRST_DELAY_MS');
    expect(body).toContain("process.platform === 'darwin'");
  });

  it('onReady 는 창을 만든 뒤 startRemoteChecks, startUpdater 를 부름', () => {
    const body = functionBody(SOURCE, 'onReady');
    const created = body.indexOf('createWindow()');
    expect(created).toBeGreaterThanOrEqual(0);
    expect(body.indexOf('startRemoteChecks()')).toBeGreaterThan(created);
    expect(body.indexOf('startUpdater()')).toBeGreaterThan(created);
    // 부르는 곳은 onReady 한 곳(정의 줄은 뺌)
    expect(count(SOURCE, 'startRemoteChecks()') - count(SOURCE, 'function startRemoteChecks()')).toBe(1);
    expect(count(SOURCE, 'startUpdater()') - count(SOURCE, 'function startUpdater()')).toBe(1);
  });

  it('화면 상태와 메뉴는 updateView 를 읽고, 메뉴의 설치와 새 버전 받기를 잇고, 종료 때 타이머를 지움', () => {
    expect(SOURCE).toContain('let updateView = EMPTY_UPDATE_VIEW;');
    expect(functionBody(SOURCE, 'viewState')).toContain('updateRequired: updateView.required');
    const menu = functionBody(SOURCE, 'buildMenuTemplate');
    expect(menu).toContain('update: updateView,');
    expect(menu).toContain('installUpdate: () => installUpdate(),');
    expect(menu).toContain('openReleases: () => openExternal(RELEASES_URL),');
    expect(SOURCE).toMatch(/app\.on\('before-quit', \(\) => \{[^}]*\bclearUpdateTimers\(\);[^}]*\}\);/);
  });
});

describe('main.js 스모크 연결', () => {
  it('스모크 인자는 userData 보다 먼저 읽고, 틀리면 exit 1, 스모크는 런처가 준 프로필을 userData 로 씀', () => {
    expect(count(SOURCE, 'parseSmokeArgs(process.argv)')).toBe(1);
    expect(SOURCE.indexOf('parseSmokeArgs(process.argv)')).toBeLessThan(SOURCE.indexOf("app.setPath('userData'"));
    expect(SOURCE).toMatch(/if \(smokeArgs\.error !== null\) \{\s*userDataReady = false;\s*logError\([^\n]*\);\s*app\.exit\(1\);/);
    expect(SOURCE).toMatch(/const dir = smokeArgs\.enabled \? smokeArgs\.profile :/);
  });

  it('실행기는 prepareSmoke 안에서만 require 하고 prepareSmoke 는 스모크일 때만 부름', () => {
    expect(count(SOURCE, "require('./smoke/run.cjs')")).toBe(1);
    expect(functionBody(SOURCE, 'prepareSmoke')).toContain("require('./smoke/run.cjs')");
    expect(count(SOURCE, 'prepareSmoke(') - count(SOURCE, 'function prepareSmoke(')).toBe(1);
    expect(SOURCE).toContain('smokeArgs.enabled ? prepareSmoke(ipc, root, smokeArgs) : null');
  });

  it('스모크 IPC 두 채널은 registerIpc 가 돌려준 같은 발신자 검증 창구로 받음', () => {
    expect(functionBody(SOURCE, 'registerIpc')).toContain('return ipc;');
    const body = functionBody(SOURCE, 'prepareSmoke');
    expect(body).toContain('ipc.on(CHANNELS.smokePreload,');
    expect(body).toContain('ipc.on(CHANNELS.smokeCsp,');
  });

  it('스모크는 원격 요청을 기록하고 취소하며 허용 주소도 열지 않고 기록만 함', () => {
    const body = functionBody(SOURCE, 'prepareSmoke');
    expect(body).toMatch(/webRequest\.onBeforeRequest\(\(details, callback\) => \{\s*const local = isLocalRequest\(details\.url, root\);\s*callback\(\{ cancel: !local \}\);/);
    expect(body).toMatch(/hooks\.open = \(href\) => \{\s*records\.navigation\.push\(\{ kind: 'open', url: href \}\);\s*\};/);
  });

  it('스모크는 오류 상자를 띄우지 않고 로그인 항목 판정에 실제 스모크 여부를 넘김', () => {
    const boxes = [...SOURCE.matchAll(/^.*dialog\.showErrorBox\(.*$/gm)].map((m) => m[0]);
    expect(boxes).toHaveLength(2);
    for (const line of boxes) expect(line).toMatch(/^\s*if \(!smokeArgs\.enabled\) dialog\.showErrorBox\(/);
    expect(SOURCE).toContain('canManageLoginItems({ isPackaged: app.isPackaged, smoke: smokeArgs.enabled, platform: process.platform })');
  });

  it('clipboard, ClipboardItem 은 require 구조 분해와 스모크 실행기 ctx 에만 나옴', () => {
    const body = functionBody(SOURCE, 'prepareSmoke');
    expect(body).toMatch(/^\s*clipboard,$/m);
    expect(body).toMatch(/^\s*ClipboardItem,$/m);
    expect(count(SOURCE, 'clipboard')).toBe(2);
    expect(count(SOURCE, 'ClipboardItem')).toBe(2);
  });

  it('콘솔은 개발 실행이나 스모크일 때만 받음', () => {
    expect(SOURCE).toContain("if (!app.isPackaged || smokeLog !== null) win.webContents.on('console-message', (details) => onConsoleMessage(details));");
  });
});
