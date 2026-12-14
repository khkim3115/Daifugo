// IPC 발신자 검증 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { isTrustedSender, createGuardedIpc } = require('./ipcGuard.cjs');

function makeWin() {
  const mainFrame = { url: 'app://daifugo/tray.html' };
  return { mainFrame };
}

describe('isTrustedSender', () => {
  it('같은 sender, mainFrame, 앱 URL 이면 true', () => {
    const win = makeWin();
    expect(isTrustedSender({ sender: win, senderFrame: win.mainFrame }, win)).toBe(true);
  });
  it('다른 sender 는 false', () => {
    const win = makeWin();
    expect(isTrustedSender({ sender: makeWin(), senderFrame: win.mainFrame }, win)).toBe(false);
  });
  it('하위 프레임은 false', () => {
    const win = makeWin();
    expect(isTrustedSender({ sender: win, senderFrame: { url: 'app://daifugo/tray.html' } }, win)).toBe(false);
  });
  it('senderFrame null 은 false', () => {
    const win = makeWin();
    expect(isTrustedSender({ sender: win, senderFrame: null }, win)).toBe(false);
  });
  it('https URL 은 false', () => {
    const win = { mainFrame: { url: 'https://example.com/' } };
    expect(isTrustedSender({ sender: win, senderFrame: win.mainFrame }, win)).toBe(false);
  });
  it('app://daifugo.evil 은 false', () => {
    const win = { mainFrame: { url: 'app://daifugo.evil/' } };
    expect(isTrustedSender({ sender: win, senderFrame: win.mainFrame }, win)).toBe(false);
  });
  it('trusted null 은 false', () => {
    const win = makeWin();
    expect(isTrustedSender({ sender: win, senderFrame: win.mainFrame }, null)).toBe(false);
  });
  it('읽다가 던져도 false', () => {
    const win = makeWin();
    const frame = {
      get url() {
        throw new Error('destroyed');
      },
    };
    expect(isTrustedSender({ sender: { mainFrame: frame }, senderFrame: frame }, win)).toBe(false);
  });
});

describe('createGuardedIpc', () => {
  function setup(trusted: unknown) {
    const reg: Record<string, (...a: unknown[]) => unknown> = {};
    const ipcMain = {
      on: (c: string, h: (...a: unknown[]) => unknown) => void (reg['on:' + c] = h),
      handle: (c: string, h: (...a: unknown[]) => unknown) => void (reg['handle:' + c] = h),
    };
    return { reg, guarded: createGuardedIpc(ipcMain, () => trusted) };
  }
  it('믿는 발신이면 on, handle 을 부름', async () => {
    const win = makeWin();
    const { reg, guarded } = setup(win);
    const onFn = vi.fn();
    guarded.on('a', onFn);
    guarded.handle('b', () => 7);
    const ev = { sender: win, senderFrame: win.mainFrame };
    reg['on:a'](ev, 1);
    expect(onFn).toHaveBeenCalledWith(ev, 1);
    expect(await reg['handle:b'](ev)).toBe(7);
  });
  it('믿을 수 없는 on 은 부르지 않고 handle 은 reject', async () => {
    const win = makeWin();
    const { reg, guarded } = setup(win);
    const onFn = vi.fn();
    const handleFn = vi.fn();
    guarded.on('a', onFn);
    guarded.handle('b', handleFn);
    const ev = { sender: makeWin(), senderFrame: null };
    reg['on:a'](ev);
    expect(onFn).not.toHaveBeenCalled();
    await expect(Promise.resolve().then(() => reg['handle:b'](ev))).rejects.toThrow();
    expect(handleFn).not.toHaveBeenCalled();
  });
  it('getTrusted 가 던져도 거부', () => {
    const reg: Record<string, (...a: unknown[]) => unknown> = {};
    const guarded = createGuardedIpc(
      { on: (c: string, h: (...a: unknown[]) => unknown) => void (reg[c] = h), handle: () => undefined },
      () => {
        throw new Error('x');
      },
    );
    const fn = vi.fn();
    guarded.on('a', fn);
    reg['a']({ sender: {}, senderFrame: null });
    expect(fn).not.toHaveBeenCalled();
  });
});
