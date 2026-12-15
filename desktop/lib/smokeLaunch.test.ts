// 스모크 런처 인자와 앱 env 시험
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { DEFAULT_TIMEOUT_SEC, parseLaunchArgs, childEnv, packagedTarget } = require('./smokeLaunch.cjs');

describe('parseLaunchArgs', () => {
  it('인자 없으면 60초', () => {
    expect(DEFAULT_TIMEOUT_SEC).toBe(60);
    expect(parseLaunchArgs([], {})).toEqual({ timeoutSec: 60, exe: null });
  });

  it('--timeout=<10~90>', () => {
    expect(parseLaunchArgs(['--timeout=30'], {})).toEqual({ timeoutSec: 30, exe: null });
    expect(parseLaunchArgs(['--timeout=10'], {})).toEqual({ timeoutSec: 10, exe: null });
    expect(parseLaunchArgs(['--timeout=90'], {})).toEqual({ timeoutSec: 90, exe: null });
  });

  it('--exe=<경로> 는 그대로 돌려줌(풀기는 런처가 함), --timeout 과 함께 씀', () => {
    expect(parseLaunchArgs(['--exe=release/win-unpacked/Daifugo.exe'], {})).toEqual({ timeoutSec: 60, exe: 'release/win-unpacked/Daifugo.exe' });
    expect(parseLaunchArgs(['--exe=release/win-unpacked/Daifugo.exe', '--timeout=30'], {})).toEqual({ timeoutSec: 30, exe: 'release/win-unpacked/Daifugo.exe' });
    expect(parseLaunchArgs(['--timeout=30', '--exe=release/win-unpacked/Daifugo.exe'], {})).toEqual({ timeoutSec: 30, exe: 'release/win-unpacked/Daifugo.exe' });
    expect(parseLaunchArgs(['--exe=C:\\a b\\Daifugo.exe'], {})).toEqual({ timeoutSec: 60, exe: 'C:\\a b\\Daifugo.exe' });
  });

  it('--exe 빈 값, 값 없음, 두 번은 오류', () => {
    for (const argv of [['--exe='], ['--exe'], ['--exe=a.exe', '--exe=b.exe'], ['--exe=a.exe', '--exe=a.exe']]) {
      expect(parseLaunchArgs(argv, {}), argv.join(' ')).toEqual({ error: expect.any(String) });
    }
    expect(parseLaunchArgs(['--exe='], {})).toEqual({ error: expect.stringContaining('--exe') });
    expect(parseLaunchArgs(['--exe=a.exe', '--exe=b.exe'], {})).toEqual({ error: expect.stringContaining('두 번') });
  });

  it('범위 밖, 숫자 아님, 모르는 인자, 중복은 오류', () => {
    for (const argv of [['--timeout=5'], ['--timeout=91'], ['--timeout='], ['--timeout=3e1'], ['--timeout=30.5'], ['--timeout=abc'], ['--timeout'], ['--foo'], ['30'], ['--timeout=30', '--timeout=40']]) {
      expect(parseLaunchArgs(argv, {}), argv.join(' ')).toEqual({ error: expect.any(String) });
    }
  });

  it('npm 이 --timeout 을 가로채 env 로 넘긴 경우는 -- 뒤에 쓰라는 오류', () => {
    const r = parseLaunchArgs([], { npm_config_timeout: '30' });
    expect(r).toEqual({ error: expect.stringContaining('npm 인자는 -- 뒤에 씀') });
  });

  it('npm 이 --exe 를 가로챈 경우도 같은 오류(개발 앱을 대신 돌리지 않음)', () => {
    const r = parseLaunchArgs([], { npm_config_exe: 'release/win-unpacked/Daifugo.exe' });
    expect(r).toEqual({ error: expect.stringContaining('npm 인자는 -- 뒤에 씀') });
  });
});

describe('packagedTarget', () => {
  it('exe 는 cwd 기준으로 풀고 트레이 빌드 확인은 <exe 폴더>/resources/renderer/tray-build.json', () => {
    const cwd = resolve('desktop');
    const t = packagedTarget('release/win-unpacked/Daifugo.exe', cwd);
    const exe = resolve(cwd, 'release', 'win-unpacked', 'Daifugo.exe');
    expect(t).toEqual({ exe, trayBuild: join(dirname(exe), 'resources', 'renderer', 'tray-build.json') });
  });

  it('절대 경로는 그대로 씀', () => {
    const exe = resolve('somewhere', 'Daifugo.exe');
    expect(packagedTarget(exe, resolve('other')).exe).toBe(exe);
  });
});

describe('childEnv', () => {
  const base = {
    PATH: 'C:\\Windows',
    ELECTRON_RUN_AS_NODE: '1',
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    DF_DEVTOOLS: '1',
    NODE_OPTIONS: '--require x.js',
    ELECTRON_FORCE_IS_PACKAGED: 'true',
    TMP: 'C:\\Temp',
    TEMP: 'C:\\Temp',
    UNSET: undefined,
  };

  it('다섯 변수를 빼고 TMP, TEMP, 경고 변수를 넣음', () => {
    const env = childEnv(base, 'D:\\t\\df-smoke-x\\tmp');
    expect(env).toEqual({
      PATH: 'C:\\Windows',
      TMP: 'D:\\t\\df-smoke-x\\tmp',
      TEMP: 'D:\\t\\df-smoke-x\\tmp',
      ELECTRON_ENABLE_SECURITY_WARNINGS: 'true',
    });
  });

  it('이름은 대소문자를 가리지 않고 빼고 덮어씀(Windows env)', () => {
    const env = childEnv({ Temp: 'C:\\Temp', tmp: 'C:\\Temp', node_options: '--inspect', Path: 'C:\\Windows' }, 'D:\\t');
    expect(env).toEqual({ Path: 'C:\\Windows', TMP: 'D:\\t', TEMP: 'D:\\t', ELECTRON_ENABLE_SECURITY_WARNINGS: 'true' });
  });

  it('입력 env 는 바꾸지 않음', () => {
    const input = { ...base };
    childEnv(input, 'D:\\t');
    expect(input).toEqual(base);
  });
});
