// 탐색, 새 창, webview 가드 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createNavigationGuards } = require('./navigation.cjs');

function setup() {
  const open = vi.fn();
  const record = vi.fn();
  return { open, record, guards: createNavigationGuards({ open, record }) };
}

describe('willNavigate', () => {
  it('앱 URL 은 막지 않음', () => {
    const { open, record, guards } = setup();
    const event = { preventDefault: vi.fn() };
    guards.willNavigate(event, 'app://daifugo/tray.html');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith({ kind: 'navigate', url: 'app://daifugo/tray.html', opened: false });
  });
  it('바깥 URL 은 막고 열지 않음', () => {
    const { open, record, guards } = setup();
    const event = { preventDefault: vi.fn() };
    guards.willNavigate(event, 'https://example.com/');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(0);
    expect(record).toHaveBeenCalledWith({ kind: 'navigate', url: 'https://example.com/', opened: false });
  });
  it('허용 주소는 막고 한 번 엶', () => {
    const { open, record, guards } = setup();
    const event = { preventDefault: vi.fn() };
    guards.willNavigate(event, 'https://khkim3115.github.io/');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://khkim3115.github.io/');
    expect(record).toHaveBeenCalledWith({ kind: 'navigate', url: 'https://khkim3115.github.io/', opened: true });
  });
  it('위치 인자 없이 event.url 만 와도 앱 URL 은 막지 않음', () => {
    const { open, guards } = setup();
    const preventDefault = vi.fn();
    guards.willNavigate({ url: 'app://daifugo/tray.html', preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
  it('위치 인자 없이 event.url 만 와도 허용 주소는 막고 한 번 엶', () => {
    const { open, guards } = setup();
    const preventDefault = vi.fn();
    guards.willNavigate({ url: 'https://khkim3115.github.io/', preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('record 없이도 동작', () => {
    const open = vi.fn();
    const g = createNavigationGuards({ open });
    const event = { preventDefault: vi.fn() };
    g.willNavigate(event, 'https://khkim3115.github.io/');
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('open 이 던져도 차단은 걸림', () => {
    vi.useFakeTimers();
    const g = createNavigationGuards({
      open: () => {
        throw new Error('x');
      },
    });
    const event = { preventDefault: vi.fn() };
    expect(() => g.willNavigate(event, 'https://khkim3115.github.io/')).not.toThrow();
    expect(event.preventDefault).toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('windowOpen', () => {
  it('늘 deny', () => {
    const { guards } = setup();
    expect(guards.windowOpen({ url: 'app://daifugo/tray.html' })).toEqual({ action: 'deny' });
    expect(guards.windowOpen({ url: 'https://example.com/' })).toEqual({ action: 'deny' });
    expect(guards.windowOpen(undefined)).toEqual({ action: 'deny' });
  });
  it('허용 주소만 open 하고 opened 기록', () => {
    const { open, record, guards } = setup();
    guards.windowOpen({ url: 'https://example.com/' });
    expect(open).not.toHaveBeenCalled();
    expect(record).toHaveBeenLastCalledWith({ kind: 'window-open', url: 'https://example.com/', opened: false });
    guards.windowOpen({ url: 'https://github.com/khkim3115/Daifugo/issues/new' });
    expect(open).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenLastCalledWith({ kind: 'window-open', url: 'https://github.com/khkim3115/Daifugo/issues/new', opened: true });
  });
});

describe('willAttachWebview', () => {
  it('늘 막음', () => {
    const { open, guards } = setup();
    const event = { preventDefault: vi.fn() };
    guards.willAttachWebview(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});
