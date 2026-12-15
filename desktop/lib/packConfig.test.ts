// 패키징 설정 시험. desktop/package.json 의 build 값, 제거 스크립트(installer.nsh), fuse 값, 렌더러 폴더 확인
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTrayCsp } from '../../scripts/trayBuild';

const require = createRequire(import.meta.url);
const { FUSE_FLAGS, checkRendererDir } = require('./packConfig.cjs');
const { AUTOSTART_NAME } = require('./autostart.cjs');

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const INSTALLER_NSH = readFileSync(new URL('../build/installer.nsh', import.meta.url), 'utf8');

// 브리프의 build 값 그대로
const EXPECTED_BUILD = {
  appId: 'com.khkim.daifugo',
  productName: 'Daifugo',
  directories: { output: 'release', buildResources: 'build' },
  files: ['main.js', 'preload.js', 'lib/**/*.cjs', 'smoke/**/*.cjs', 'assets/**', 'package.json'],
  extraResources: [{ from: '../dist-tray', to: 'renderer' }],
  beforePack: 'scripts/before-pack.cjs',
  afterPack: 'scripts/after-pack.cjs',
  win: { target: 'nsis', icon: 'build/icon.png' },
  nsis: {
    artifactName: 'Daifugo-Tray-Setup.exe',
    oneClick: true,
    perMachine: false,
    createDesktopShortcut: false,
    createStartMenuShortcut: true,
    runAfterFinish: true,
    shortcutName: 'Daifugo',
    include: 'build/installer.nsh',
  },
  mac: { target: 'dmg', icon: 'build/icon.png', category: 'public.app-category.games', extendInfo: { LSUIElement: true } },
  dmg: { artifactName: 'Daifugo-Tray.dmg', title: 'Daifugo' },
  publish: { provider: 'github', owner: 'khkim3115', repo: 'Daifugo' },
};

describe('package.json build', () => {
  it('브리프 값과 같음', () => {
    expect(PKG.build).toEqual(EXPECTED_BUILD);
  });

  it('동결 이름: appId, productName, 설치 파일, dmg', () => {
    expect(PKG.build.appId).toBe('com.khkim.daifugo');
    expect(PKG.build.appId).toBe(AUTOSTART_NAME);
    expect(PKG.build.productName).toBe('Daifugo');
    expect(PKG.productName).toBe('Daifugo');
    expect(PKG.build.nsis.artifactName).toBe('Daifugo-Tray-Setup.exe');
    expect(PKG.build.dmg.artifactName).toBe('Daifugo-Tray.dmg');
  });

  it('렌더러는 ../dist-tray 를 resources/renderer 로', () => {
    expect(PKG.build.extraResources).toEqual([{ from: '../dist-tray', to: 'renderer' }]);
  });

  it('files: 스모크 실행기는 넣고 시험과 scripts 는 넣지 않음', () => {
    const files: string[] = PKG.build.files;
    expect(files).toContain('smoke/**/*.cjs');
    expect(files.some((f) => f.includes('.test.') || f.endsWith('.ts') || f.endsWith('**/*'))).toBe(false);
    expect(files.some((f) => f.startsWith('scripts'))).toBe(false);
  });

  it('nsis: 원클릭, 사용자 단위, 바탕화면 바로가기 없음, 시작 메뉴 있음, 설치 뒤 실행', () => {
    const { oneClick, perMachine, createDesktopShortcut, createStartMenuShortcut, runAfterFinish } = PKG.build.nsis;
    expect({ oneClick, perMachine, createDesktopShortcut, createStartMenuShortcut, runAfterFinish }).toEqual({
      oneClick: true,
      perMachine: false,
      createDesktopShortcut: false,
      createStartMenuShortcut: true,
      runAfterFinish: true,
    });
  });

  it('publish 는 github khkim3115/Daifugo, dist 는 업로드하지 않음', () => {
    expect(PKG.build.publish).toEqual({ provider: 'github', owner: 'khkim3115', repo: 'Daifugo' });
    expect(PKG.scripts.dist).toBe('electron-builder --publish never');
  });

  it('dependencies 는 electron-updater 하나, 패키징 도구는 devDependencies', () => {
    expect(Object.keys(PKG.dependencies)).toEqual(['electron-updater']);
    for (const name of ['electron', 'electron-builder', '@electron/fuses', '@electron/asar']) {
      expect(PKG.devDependencies[name], name).toEqual(expect.any(String));
    }
  });
});

describe('installer.nsh', () => {
  // 주석(; 또는 #)을 지운 줄
  const lines = INSTALLER_NSH.split(/\r?\n/)
    .map((line) => line.replace(/^\s*[;#].*$/, '').trim())
    .filter((line) => line.length > 0);
  const start = lines.indexOf('!macro customUnInstall');
  const end = lines.indexOf('!macroend', start);
  const macro = lines.slice(start + 1, end);

  it('customUnInstall 매크로 하나', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(lines.filter((line) => line.startsWith('!macro ')).length).toBe(1);
  });

  it('업데이트가 아닐 때만 두 Run 값을 지움', () => {
    expect(macro[0]).toBe('${ifNot} ${isUpdated}');
    expect(macro[macro.length - 1]).toBe('${endIf}');
    const body = macro.slice(1, -1);
    expect(body).toEqual([
      `DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "${AUTOSTART_NAME}"`,
      `DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run" "${AUTOSTART_NAME}"`,
    ]);
    expect(INSTALLER_NSH).toContain('com.khkim.daifugo');
  });

  it('매크로 밖에서 레지스트리를 지우지 않음', () => {
    const outside = [...lines.slice(0, start), ...lines.slice(end + 1)];
    expect(outside.some((line) => /DeleteReg|WriteReg/i.test(line))).toBe(false);
  });
});

describe('FUSE_FLAGS', () => {
  it('Node 로 돌기, NODE_OPTIONS, inspect 인자는 끄고 asar 에서만 앱을 읽음', () => {
    expect(FUSE_FLAGS).toEqual({
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      onlyLoadAppFromAsar: true,
    });
    expect(Object.isFrozen(FUSE_FLAGS)).toBe(true);
  });
});

describe('checkRendererDir', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'df-pack-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const csp = buildTrayCsp('https://abc.supabase.co');
  const validBuild = JSON.stringify({
    csp: { meta: csp.meta, header: csp.header },
    supabaseOrigin: csp.supabaseOrigin,
    workerScript: 'assets/ai.worker-x.js',
    builtAt: '2026-12-15T00:00:00.000Z',
  });

  it('빈 폴더는 tray.html, tray-build.json 둘 다 없음', () => {
    const errors: string[] = checkRendererDir(dir);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('tray.html');
    expect(errors[1]).toContain('tray-build.json');
  });

  it('없는 폴더도 오류', () => {
    expect(checkRendererDir(join(dir, 'none')).length).toBeGreaterThan(0);
  });

  it('tray-build.json 이 틀리면 그 오류 하나', () => {
    writeFileSync(join(dir, 'tray.html'), '<!doctype html>');
    writeFileSync(join(dir, 'tray-build.json'), JSON.stringify({ csp: { meta: 'x', header: 'x' } }));
    const errors: string[] = checkRendererDir(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('tray-build.json');
  });

  it('JSON 이 아니어도 오류', () => {
    writeFileSync(join(dir, 'tray.html'), '<!doctype html>');
    writeFileSync(join(dir, 'tray-build.json'), 'not json{');
    expect(checkRendererDir(dir)).toEqual([expect.stringContaining('tray-build.json')]);
  });

  it('정상 폴더는 오류 없음', () => {
    writeFileSync(join(dir, 'tray.html'), '<!doctype html>');
    writeFileSync(join(dir, 'tray-build.json'), validBuild);
    expect(checkRendererDir(dir)).toEqual([]);
  });

  it('fs 를 넘기면 그것만 씀', () => {
    const root = join('R', 'renderer');
    const files = new Map([
      [join(root, 'tray.html'), 'x'],
      [join(root, 'tray-build.json'), validBuild],
    ]);
    const fakeFs = {
      existsSync: (p: string) => files.has(p),
      readFileSync: (p: string) => {
        const text = files.get(p);
        if (text === undefined) throw Object.assign(new Error('no file'), { code: 'ENOENT' });
        return text;
      },
    };
    expect(checkRendererDir(root, fakeFs)).toEqual([]);
    files.delete(join(root, 'tray.html'));
    expect(checkRendererDir(root, fakeFs)).toEqual([expect.stringContaining('tray.html')]);
  });
});
