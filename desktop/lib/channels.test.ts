// preload 계약 시험. preload.js 를 글자로 읽어 규칙을 보고, Electron 의 감싸기와 같은
// new Function('require', 'process', 'exports', 'module', 'global', 본문) 으로 가짜 electron 위에서 돌려 봄
// - sandbox preload 는 다른 파일을 require 하지 못해 채널을 글자로 적으므로 channels.cjs 와 여기서 대조함
// - 진짜 electron 은 불러오지 않음(desktop/node_modules 없이 돌아야 함)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { CHANNELS, DF_DESKTOP_KEYS } = require('./channels.cjs') as {
  CHANNELS: Record<string, string>;
  DF_DESKTOP_KEYS: readonly string[];
};

const PRELOAD = readFileSync(new URL('../preload.js', import.meta.url), 'utf8');
const DESKTOP_TS = readFileSync(new URL('../../src/tray/desktop.ts', import.meta.url), 'utf8');

// 주석을 지운 소스. 문자열 안의 '//', '/*' 는 그대로 둠(정규식 리터럴은 다루지 않음)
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

const CODE = stripComments(PRELOAD);

type Fn = (...args: unknown[]) => unknown;
type Listener = (...args: unknown[]) => void;

// 가짜 electron 위에서 preload 를 한 번 돌림
function runPreload(search: string, state = { sandboxed: true, contextIsolated: true }) {
  const exposeInMainWorld = vi.fn();
  const invoke = vi.fn((..._args: unknown[]) => Promise.resolve('invoke 결과'));
  const send = vi.fn();
  const on = vi.fn();
  const removeListener = vi.fn();
  const addEventListener = vi.fn();
  const required: string[] = [];
  const fakeRequire = (name: string) => {
    required.push(name);
    if (name === 'electron') return { contextBridge: { exposeInMainWorld }, ipcRenderer: { invoke, send, on, removeListener } };
    throw new Error(`sandbox preload 는 ${name} 을 require 할 수 없음`);
  };
  vi.stubGlobal('location', { search });
  vi.stubGlobal('document', { addEventListener });
  const module = { exports: {} };
  const wrapped = new Function('require', 'process', 'exports', 'module', 'global', PRELOAD);
  wrapped(fakeRequire, { ...state, type: 'renderer', platform: 'win32' }, module.exports, module, globalThis);
  const bridge = exposeInMainWorld.mock.calls[0]?.[1] as Record<string, Fn>;
  return { exposeInMainWorld, invoke, send, on, removeListener, addEventListener, required, bridge };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('channels.cjs', () => {
  it('브리지 키와 채널 값', () => {
    expect([...DF_DESKTOP_KEYS]).toEqual(['getAppInfo', 'hide', 'onState', 'setInGame', 'setPinned']);
    expect(CHANNELS).toEqual({
      appInfo: 'df-app-info',
      setInGame: 'df-set-in-game',
      setPinned: 'df-set-pinned',
      hide: 'df-hide',
      state: 'df-state',
      smokePreload: 'df-smoke-preload',
      smokeCsp: 'df-smoke-csp',
    });
    expect(Object.isFrozen(CHANNELS)).toBe(true);
    expect(Object.isFrozen(DF_DESKTOP_KEYS)).toBe(true);
  });

  it('브리지 키가 src/tray/desktop.ts 의 DfDesktop 멤버와 같음', () => {
    const body = /export interface DfDesktop \{([^}]*)\}/.exec(DESKTOP_TS)?.[1] ?? '';
    const members = [...body.matchAll(/^\s*(\w+)\(/gm)].map((m) => m[1]).sort();
    expect(members).toEqual([...DF_DESKTOP_KEYS].sort());
  });
});

describe('preload.js 글자', () => {
  it("require( 는 require('electron') 하나뿐임", () => {
    const calls = [...CODE.matchAll(/\brequire\s*\(([^)]*)\)/g)].map((m) => m[1].trim());
    expect(calls).toEqual(["'electron'"]);
  });

  it("exposeInMainWorld 는 'dfDesktop' 로 한 번만 부름", () => {
    expect(CODE.match(/exposeInMainWorld\s*\(/g) ?? []).toHaveLength(1);
    expect(CODE).toMatch(/exposeInMainWorld\(\s*'dfDesktop'\s*,\s*Object\.freeze\(/);
  });

  it('쓰는 채널 글자가 모두 CHANNELS 값 안에 있고, 브리지 채널은 모두 쓰임', () => {
    const used = new Set([...CODE.matchAll(/'(df-[a-z-]+)'/g)].map((m) => m[1]));
    const known = new Set(Object.values(CHANNELS));
    for (const channel of used) expect(known.has(channel), channel).toBe(true);
    for (const channel of Object.values(CHANNELS)) expect(used.has(channel), channel).toBe(true);
  });

  it("preload 에 'df-state' 가 있고 'df-pinned', onPinned 는 없음", () => {
    expect(CODE).toContain("'df-state'");
    expect(CODE).not.toContain("'df-pinned'");
    expect(CODE).not.toContain('onPinned');
  });

  it('ipcRenderer 를 그대로 노출하지 않음', () => {
    expect(CODE).not.toMatch(/exposeInMainWorld\(\s*'[^']*'\s*,\s*ipcRenderer\b/);
    expect(CODE).not.toMatch(/:\s*ipcRenderer\s*[,}]/);
  });
});

describe.each(['', '?smoke'])('브리지 동작, location.search %j', (search) => {
  it('얼린 객체 하나를 노출하고 키가 DF_DESKTOP_KEYS 와 같음', () => {
    const { exposeInMainWorld, bridge, required } = runPreload(search);
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
    expect(exposeInMainWorld.mock.calls[0]?.[0]).toBe('dfDesktop');
    expect(Object.isFrozen(bridge)).toBe(true);
    expect(Object.keys(bridge)).toEqual([...DF_DESKTOP_KEYS]);
    expect(required).toEqual(['electron']);
  });

  it('getAppInfo 는 invoke(appInfo) 의 약속을 그대로 돌려줌', async () => {
    const { bridge, invoke } = runPreload(search);
    await expect(bridge.getAppInfo('무시되는 인자')).resolves.toBe('invoke 결과');
    expect(invoke.mock.calls).toEqual([[CHANNELS.appInfo]]);
  });

  it('setInGame, setPinned, hide 는 각 채널로 보냄', () => {
    const { bridge, send } = runPreload(search);
    send.mockClear();
    bridge.setInGame(true);
    bridge.setPinned(false);
    bridge.hide();
    expect(send.mock.calls).toEqual([[CHANNELS.setInGame, true], [CHANNELS.setPinned, false], [CHANNELS.hide]]);
  });

  it('onState 는 받은 값을 고치지 않고 넘기고 해제 함수가 같은 리스너를 뗌', () => {
    const { bridge, on, removeListener } = runPreload(search);
    const cb = vi.fn();
    const off = bridge.onState(cb) as () => void;
    expect(on).toHaveBeenCalledTimes(1);
    const [channel, listener] = on.mock.calls[0] as [string, Listener];
    expect(channel).toBe(CHANNELS.state);
    const first = { pinned: true, theme: 'light', updateRequired: false };
    listener({ sender: '이벤트 객체' }, first);
    listener({ sender: '이벤트 객체' }, 'x');
    expect(cb.mock.calls).toEqual([[first], ['x']]);
    expect(cb.mock.calls[0]?.[0]).toBe(first);
    expect(typeof off).toBe('function');
    off();
    expect(removeListener.mock.calls).toEqual([[CHANNELS.state, listener]]);
  });

  it('onState 에 함수가 아닌 값이면 걸지 않음', () => {
    const { bridge, on } = runPreload(search);
    const off = bridge.onState('함수 아님') as () => void;
    expect(on).not.toHaveBeenCalled();
    expect(() => off()).not.toThrow();
  });
});

describe('로드 때 보내는 것', () => {
  it('스모크가 아니면 아무것도 보내거나 듣지 않음', () => {
    const { send, invoke, on, addEventListener } = runPreload('');
    expect(send).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    expect(on).not.toHaveBeenCalled();
    expect(addEventListener).not.toHaveBeenCalled();
  });

  it("'?smoke' 가 아닌 비슷한 값도 스모크가 아님", () => {
    for (const search of ['?smoke=1', '?x&smoke', '?Smoke']) {
      const { send, addEventListener } = runPreload(search);
      expect(send, search).not.toHaveBeenCalled();
      expect(addEventListener, search).not.toHaveBeenCalled();
    }
  });

  it.each([
    { sandboxed: true, contextIsolated: false },
    { sandboxed: false, contextIsolated: true },
  ])('스모크는 process 의 실효 상태를 한 번 보냄 %j', (state) => {
    const { send } = runPreload('?smoke', state);
    expect(send.mock.calls).toEqual([[CHANNELS.smokePreload, state]]);
  });

  it('스모크는 CSP 위반의 세 필드만 보냄', () => {
    const { send, addEventListener } = runPreload('?smoke');
    expect(addEventListener).toHaveBeenCalledTimes(1);
    const [type, handler] = addEventListener.mock.calls[0] as [string, Listener];
    expect(type).toBe('securitypolicyviolation');
    send.mockClear();
    handler({
      violatedDirective: 'connect-src',
      blockedURI: 'https://example.invalid/x',
      disposition: 'enforce',
      originalPolicy: "default-src 'none'",
      sourceFile: 'app://daifugo/assets/x.js',
      target: { nodeName: '#document' },
    });
    expect(send.mock.calls).toEqual([
      [CHANNELS.smokeCsp, { violatedDirective: 'connect-src', blockedURI: 'https://example.invalid/x', disposition: 'enforce' }],
    ]);
  });
});
