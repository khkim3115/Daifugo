import { describe, expect, it } from 'vitest';
import { applyTheme, DEFAULT_TRAY_STATE, normalizeTrayState, onlineBlockOf, UPDATE_REQUIRED_TEXT } from './trayState';

describe('normalizeTrayState', () => {
  it('값이 없으면 기본값', () => {
    expect(normalizeTrayState(undefined)).toEqual({ pinned: false, theme: 'dark', updateRequired: false });
    expect(DEFAULT_TRAY_STATE).toEqual({ pinned: false, theme: 'dark', updateRequired: false });
  });

  it('올바른 값은 그대로', () => {
    expect(normalizeTrayState({ pinned: true, theme: 'light', updateRequired: true })).toEqual({
      pinned: true,
      theme: 'light',
      updateRequired: true,
    });
  });

  it('엄격히 맞지 않는 값은 기본값', () => {
    expect(normalizeTrayState({ pinned: 1, theme: 'LIGHT', updateRequired: 'yes' })).toEqual(DEFAULT_TRAY_STATE);
    expect(normalizeTrayState(null)).toEqual(DEFAULT_TRAY_STATE);
    expect(normalizeTrayState('light')).toEqual(DEFAULT_TRAY_STATE);
  });
});

describe('applyTheme', () => {
  it('root.dataset.theme 에 적음', () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    applyTheme('light', root);
    expect(root.dataset.theme).toBe('light');
    applyTheme('dark', root);
    expect(root.dataset.theme).toBe('dark');
  });
});

describe('onlineBlockOf', () => {
  it('업데이트 필요면 안내 문구, 기본 상태는 null', () => {
    expect(onlineBlockOf({ ...DEFAULT_TRAY_STATE, updateRequired: true })).toBe(UPDATE_REQUIRED_TEXT);
    expect(onlineBlockOf(DEFAULT_TRAY_STATE)).toBeNull();
  });
});
