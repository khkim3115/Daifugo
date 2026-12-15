// 업데이트 판정과 메뉴 항목 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
  UPDATE_CHECK_MS,
  UPDATE_FIRST_DELAY_MS,
  RELEASES_URL,
  LATEST_YML_URL,
  UPDATE_LABELS,
  EMPTY_UPDATE_VIEW,
  shouldStartUpdater,
  shouldCheckRemote,
  parseLatestYmlVersion,
  updateMenuItems,
} = require('./update.cjs');

describe('shouldStartUpdater', () => {
  it('win32, 패키지, 스모크 아님만 true', () => {
    for (const platform of ['win32', 'darwin']) {
      for (const isPackaged of [true, false]) {
        for (const smoke of [true, false]) {
          expect(shouldStartUpdater({ platform, isPackaged, smoke })).toBe(platform === 'win32' && isPackaged && !smoke);
        }
      }
    }
  });
});

describe('shouldCheckRemote', () => {
  it('패키지, 스모크 아님만 true', () => {
    expect(shouldCheckRemote({ isPackaged: true, smoke: false })).toBe(true);
    expect(shouldCheckRemote({ isPackaged: true, smoke: true })).toBe(false);
    expect(shouldCheckRemote({ isPackaged: false, smoke: false })).toBe(false);
    expect(shouldCheckRemote({ isPackaged: false, smoke: true })).toBe(false);
  });
});

describe('상수', () => {
  it('값', () => {
    expect(UPDATE_CHECK_MS).toBe(3600000);
    expect(UPDATE_FIRST_DELAY_MS).toBe(10000);
    expect(RELEASES_URL).toBe('https://github.com/khkim3115/Daifugo/releases/latest');
    expect(LATEST_YML_URL).toBe(RELEASES_URL + '/download/latest.yml');
    expect(UPDATE_LABELS).toEqual({ install: '업데이트 설치', download: '새 버전 받기', required: '업데이트 필요' });
    expect(EMPTY_UPDATE_VIEW).toEqual({ required: false, downloaded: null, macNewer: null });
  });
});

describe('parseLatestYmlVersion', () => {
  it('version 줄', () => {
    expect(parseLatestYmlVersion('version: 0.1.1\nfiles:\n  - url: a.exe\n')).toBe('0.1.1');
    expect(parseLatestYmlVersion("version: '0.1.1'\n")).toBe('0.1.1');
    expect(parseLatestYmlVersion('version: "0.1.1"\r\npath: a.exe')).toBe('0.1.1');
  });
  it('줄 없음, 이상한 값은 null', () => {
    expect(parseLatestYmlVersion('path: a.exe\n')).toBeNull();
    expect(parseLatestYmlVersion('version: latest\n')).toBeNull();
    expect(parseLatestYmlVersion('files:\n  - version: 0.1.1\n')).toBeNull();
    expect(parseLatestYmlVersion('')).toBeNull();
    expect(parseLatestYmlVersion(null as any)).toBeNull();
  });
});

describe('updateMenuItems', () => {
  const view = (o: object) => ({ ...EMPTY_UPDATE_VIEW, ...o });
  it('downloaded 우선', () => {
    const a = { installUpdate: vi.fn(), openReleases: vi.fn() };
    const items = updateMenuItems(view({ downloaded: '0.1.1', macNewer: '0.1.2', required: true }), a);
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('업데이트 설치 (v0.1.1)');
    items[0].click();
    expect(a.installUpdate).toHaveBeenCalledTimes(1);
    expect(a.openReleases).not.toHaveBeenCalled();
  });
  it('macNewer 다음', () => {
    const a = { installUpdate: vi.fn(), openReleases: vi.fn() };
    const items = updateMenuItems(view({ macNewer: '0.1.2', required: true }), a);
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('새 버전 받기 (v0.1.2)');
    items[0].click();
    expect(a.openReleases).toHaveBeenCalledTimes(1);
  });
  it('required 는 비활성', () => {
    const a = { installUpdate: vi.fn(), openReleases: vi.fn() };
    expect(updateMenuItems(view({ required: true }), a)).toEqual([{ label: '업데이트 필요', enabled: false }]);
  });
  it('없으면 빈 배열', () => {
    expect(updateMenuItems(EMPTY_UPDATE_VIEW, { installUpdate: vi.fn(), openReleases: vi.fn() })).toEqual([]);
  });
});
