// 설정 저장 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { SETTINGS_FILE, DEFAULT_SETTINGS, THEMES, OPACITY_STEPS, THEME_BACKGROUND, normalizeSettings, readSettings, writeSettings, createSaver } = require('./settings.cjs');

/** 가짜 fs: 파일 맵과 호출 기록 */
function fakeFs(initial: Record<string, string> = {}) {
  const files = new Map<string, string>(Object.entries(initial));
  const calls: string[] = [];
  return {
    files,
    calls,
    mkdirSync: (p: string) => void calls.push(`mkdir ${p}`),
    writeFileSync: (p: string, d: string) => {
      calls.push(`write ${p}`);
      files.set(p, d);
    },
    renameSync: (a: string, b: string) => {
      calls.push(`rename ${a} ${b}`);
      files.set(b, files.get(a) as string);
      files.delete(a);
    },
    unlinkSync: (p: string) => {
      calls.push(`unlink ${p}`);
      files.delete(p);
    },
    readFileSync: (p: string) => {
      if (!files.has(p)) throw Object.assign(new Error('no file'), { code: 'ENOENT' });
      return files.get(p) as string;
    },
  };
}

describe('readSettings', () => {
  it('SETTINGS_FILE', () => {
    expect(SETTINGS_FILE).toBe('settings.json');
  });
  it('파일 없음은 첫 실행', () => {
    const r = readSettings('/x/settings.json', fakeFs());
    expect(r.settings).toEqual(DEFAULT_SETTINGS);
    expect(r.error).toBeNull();
    expect(r.settings.autostartDefaultApplied).toBe(false);
  });
  it('깨진 파일은 기본값, 첫 실행 아님', () => {
    const r = readSettings('/x/settings.json', fakeFs({ '/x/settings.json': '{"pinned":tr' }));
    expect(r.settings.pinned).toBe(false);
    expect(r.settings.bounds).toBeNull();
    expect(r.settings.theme).toBe('dark');
    expect(r.settings.opacity).toBe(100);
    expect(r.settings.autostartDefaultApplied).toBe(true);
    expect(typeof r.error).toBe('string');
  });
  it('객체가 아닌 JSON 도 깨진 파일로 봄', () => {
    const r = readSettings('/x/settings.json', fakeFs({ '/x/settings.json': '[1]' }));
    expect(r.settings.autostartDefaultApplied).toBe(true);
    expect(typeof r.error).toBe('string');
  });
});

describe('normalizeSettings', () => {
  it('정규화', () => {
    expect(normalizeSettings({ pinned: 'yes', bounds: { x: 1, y: 2, width: -5, height: 10 }, extra: 1 })).toEqual({
      pinned: false,
      bounds: null,
      autostartDefaultApplied: false,
      macAutostart: false,
      theme: 'dark',
      opacity: 100,
    });
    expect(normalizeSettings({ bounds: { x: 1, y: 2, width: 10.5, height: 10 } }).bounds).toBeNull();
    expect(normalizeSettings({ pinned: true, bounds: { x: -3, y: 2, width: 440, height: 760 }, macAutostart: true }).bounds).toEqual({
      x: -3,
      y: 2,
      width: 440,
      height: 760,
    });
    expect(Object.keys(normalizeSettings(null)).sort()).toEqual(['autostartDefaultApplied', 'bounds', 'macAutostart', 'opacity', 'pinned', 'theme']);
  });
});

describe('테마와 투명도', () => {
  it('theme 은 light 만 그대로, 나머지는 dark', () => {
    expect(normalizeSettings({ theme: 'light' }).theme).toBe('light');
    for (const v of ['dark', 'LIGHT', 'blue', 1, undefined]) expect(normalizeSettings({ theme: v }).theme).toBe('dark');
    expect(normalizeSettings({}).theme).toBe('dark');
  });
  it('opacity 는 네 단계만 그대로, 나머지는 100', () => {
    for (const v of [100, 80, 60, 40]) expect(normalizeSettings({ opacity: v }).opacity).toBe(v);
    for (const v of [5, 0, 81, '80', null, NaN, undefined]) expect(normalizeSettings({ opacity: v }).opacity).toBe(100);
    expect(normalizeSettings({}).opacity).toBe(100);
  });
  it('기본값과 목록', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('dark');
    expect(DEFAULT_SETTINGS.opacity).toBe(100);
    expect(THEMES).toEqual(['dark', 'light']);
    expect(OPACITY_STEPS).toEqual([100, 80, 60, 40]);
  });
  it('THEME_BACKGROUND 는 설계 값', () => {
    expect(THEME_BACKGROUND).toEqual({ dark: '#0b0b0d', light: '#f4f4f5' });
  });
});

describe('writeSettings', () => {
  it('원자적 쓰기: 임시 파일 쓰기 뒤 rename, 다시 읽으면 같은 값', () => {
    const fs = fakeFs();
    const s = { pinned: true, bounds: { x: 10, y: 20, width: 440, height: 760 }, autostartDefaultApplied: true, macAutostart: false, theme: 'light', opacity: 60 };
    writeSettings('/x/settings.json', s, fs);
    const w = fs.calls.findIndex((c) => c.startsWith('write '));
    const r = fs.calls.findIndex((c) => c.startsWith('rename '));
    expect(w).toBeGreaterThanOrEqual(0);
    expect(r).toBeGreaterThan(w);
    expect(fs.calls[w].slice(6)).not.toBe('/x/settings.json');
    expect(fs.calls[r].endsWith(' /x/settings.json')).toBe(true);
    expect(fs.files.size).toBe(1);
    expect(readSettings('/x/settings.json', fs).settings).toEqual(s);
  });
  it('쓰기 실패 시 임시 파일을 지우고 던짐', () => {
    const fs = fakeFs();
    fs.renameSync = () => {
      throw new Error('boom');
    };
    expect(() => writeSettings('/x/settings.json', DEFAULT_SETTINGS, fs)).toThrow('boom');
    expect(fs.files.size).toBe(0);
  });
});

describe('createSaver', () => {
  function fakeTimers() {
    let next = 1;
    const active = new Map<number, { fn: () => void; ms: number }>();
    return {
      active,
      setTimeout: (fn: () => void, ms: number) => {
        const id = next++;
        active.set(id, { fn, ms });
        return id;
      },
      clearTimeout: (id: number) => void active.delete(id),
      fireAll() {
        for (const [id, t] of [...active]) {
          active.delete(id);
          t.fn();
        }
      },
    };
  }
  const a = { ...DEFAULT_SETTINGS, pinned: true };
  const b = { ...DEFAULT_SETTINGS, pinned: false, macAutostart: true };

  it('저장 예약: 두 번 schedule 해도 300ms 뒤 마지막 값으로 한 번', () => {
    const timers = fakeTimers();
    const written: unknown[] = [];
    const saver = createSaver({ write: (s: unknown) => written.push(s), timers });
    saver.schedule(a);
    saver.schedule(b);
    expect(timers.active.size).toBe(1);
    expect([...timers.active.values()][0].ms).toBe(300);
    expect(written).toHaveLength(0);
    timers.fireAll();
    expect(written).toEqual([b]);
  });
  it('flush 는 바로 한 번 쓰고 예약을 지움', () => {
    const timers = fakeTimers();
    const written: unknown[] = [];
    const saver = createSaver({ write: (s: unknown) => written.push(s), timers });
    saver.schedule(a);
    saver.flush();
    expect(written).toEqual([a]);
    expect(timers.active.size).toBe(0);
    timers.fireAll();
    expect(written).toHaveLength(1);
  });
  it('예약이 없을 때 flush 는 안 씀', () => {
    const timers = fakeTimers();
    const written: unknown[] = [];
    const saver = createSaver({ write: (s: unknown) => written.push(s), timers });
    saver.flush();
    expect(written).toHaveLength(0);
  });
});
