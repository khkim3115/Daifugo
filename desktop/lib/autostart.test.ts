// 자동 실행 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  AUTOSTART_NAME,
  HIDDEN_ARG,
  hasHiddenArg,
  loginItemQuery,
  loginItemSettings,
  autostartChecked,
  firstRunAutostart,
  canManageLoginItems,
  launchedHidden,
  secondInstanceAction,
} = require('./autostart.cjs');

describe('autostart', () => {
  it('상수', () => {
    expect(AUTOSTART_NAME).toBe('com.khkim.daifugo');
    expect(HIDDEN_ARG).toBe('--hidden');
  });
  it('hasHiddenArg 는 정확히 --hidden 만', () => {
    expect(hasHiddenArg(['a', '--hidden'])).toBe(true);
    expect(hasHiddenArg(['--hidden=1', '--HIDDEN'])).toBe(false);
  });
  it('등록 인자와 질의 args 가 같음', () => {
    expect(loginItemSettings('win32', true).args).toEqual(loginItemQuery('win32').args);
    expect(loginItemSettings('win32', false)).toEqual({ openAtLogin: false, args: ['--hidden'] });
    expect(loginItemQuery('darwin')).toEqual({});
    expect(loginItemSettings('darwin', true)).toEqual({ openAtLogin: true });
    expect(loginItemSettings('linux', true)).toBeNull();
  });
  it('autostartChecked', () => {
    const s = { macAutostart: true };
    expect(autostartChecked({ platform: 'win32', loginItem: { openAtLogin: true, executableWillLaunchAtLogin: true }, settings: s })).toBe(true);
    expect(autostartChecked({ platform: 'win32', loginItem: { openAtLogin: true, executableWillLaunchAtLogin: false }, settings: s })).toBe(false);
    expect(autostartChecked({ platform: 'win32', loginItem: { openAtLogin: false, executableWillLaunchAtLogin: true }, settings: s })).toBe(false);
    expect(autostartChecked({ platform: 'darwin', loginItem: {}, settings: s })).toBe(true);
    expect(autostartChecked({ platform: 'linux', loginItem: {}, settings: s })).toBe(false);
  });
  it('firstRunAutostart 는 win32 만', () => {
    expect(firstRunAutostart('win32')).toBe(true);
    expect(firstRunAutostart('darwin')).toBe(false);
  });
  it('canManageLoginItems 는 개발 실행, 스모크, linux 에서 false', () => {
    expect(canManageLoginItems({ isPackaged: false, smoke: false, platform: 'win32' })).toBe(false);
    expect(canManageLoginItems({ isPackaged: true, smoke: true, platform: 'win32' })).toBe(false);
    expect(canManageLoginItems({ isPackaged: true, smoke: false, platform: 'linux' })).toBe(false);
    expect(canManageLoginItems({ isPackaged: true, smoke: false, platform: 'win32' })).toBe(true);
    expect(canManageLoginItems({ isPackaged: true, smoke: false, platform: 'darwin' })).toBe(true);
  });
  it('launchedHidden', () => {
    expect(launchedHidden({ platform: 'win32', argv: ['x', '--hidden'], loginItem: {} })).toBe(true);
    expect(launchedHidden({ platform: 'win32', argv: ['x'], loginItem: { wasOpenedAtLogin: true } })).toBe(false);
    expect(launchedHidden({ platform: 'darwin', argv: [], loginItem: { wasOpenedAtLogin: true } })).toBe(true);
    expect(launchedHidden({ platform: 'linux', argv: ['--hidden'], loginItem: {} })).toBe(false);
  });
  it('secondInstanceAction', () => {
    expect(secondInstanceAction(['x.exe', '--hidden'])).toBe('ignore');
    expect(secondInstanceAction(['x.exe'])).toBe('show');
  });
});
