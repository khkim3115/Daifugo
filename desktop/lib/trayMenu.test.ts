// 트레이 메뉴 템플릿 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { TRAY_LABELS, titleLabel, buildTrayMenuTemplate, menuLabels } = require('./trayMenu.cjs');

const state = { platform: 'win32', version: '0.1.0', autostart: true, canAutostart: true, pinned: false, hasSavedBounds: true };
function actions() {
  return {
    open: vi.fn(),
    toggleAutostart: vi.fn(),
    togglePin: vi.fn(),
    resetPosition: vi.fn(),
    openWeb: vi.fn(),
    openFeedback: vi.fn(),
    quit: vi.fn(),
  };
}
const find = (t: any[], label: string) => t.find((i) => i.label === label);

describe('trayMenu', () => {
  it('라벨 표와 제목', () => {
    expect(TRAY_LABELS.quit).toBe('종료');
    expect(titleLabel('0.1.0')).toBe('대부호 0.1.0');
  });
  it('win32 라벨 순서', () => {
    expect(menuLabels(buildTrayMenuTemplate(state, actions()))).toEqual([
      '대부호 0.1.0', '-', '자동 실행', '창 고정', '위치 초기화', '-', '웹에서 열기', '의견 보내기', '-', '종료',
    ]);
  });
  it('darwin 은 둘째에 열기', () => {
    const labels = menuLabels(buildTrayMenuTemplate({ ...state, platform: 'darwin' }, actions()));
    expect(labels[1]).toBe('열기');
    expect(labels).toHaveLength(11);
  });
  it('제목 줄은 enabled false', () => {
    expect(buildTrayMenuTemplate(state, actions())[0].enabled).toBe(false);
  });
  it('자동 실행은 canAutostart 로 enabled, autostart 로 checked', () => {
    const on = find(buildTrayMenuTemplate(state, actions()), '자동 실행');
    expect(on.type).toBe('checkbox');
    expect(on.checked).toBe(true);
    expect(on.enabled).toBe(true);
    const off = find(buildTrayMenuTemplate({ ...state, canAutostart: false, autostart: false }, actions()), '자동 실행');
    expect(off.enabled).toBe(false);
    expect(off.checked).toBe(false);
  });
  it('위치 초기화는 저장 위치가 있을 때만 enabled', () => {
    expect(find(buildTrayMenuTemplate(state, actions()), '위치 초기화').enabled).toBe(true);
    expect(find(buildTrayMenuTemplate({ ...state, hasSavedBounds: false }, actions()), '위치 초기화').enabled).toBe(false);
  });
  it('항목 click 이 대응 action 을 부름', () => {
    const a = actions();
    const t = buildTrayMenuTemplate({ ...state, platform: 'darwin' }, a);
    find(t, '열기').click();
    find(t, '자동 실행').click({ checked: false });
    find(t, '창 고정').click({ checked: true });
    find(t, '위치 초기화').click();
    find(t, '웹에서 열기').click();
    find(t, '의견 보내기').click();
    find(t, '종료').click();
    expect(a.open).toHaveBeenCalledTimes(1);
    expect(a.toggleAutostart).toHaveBeenCalledWith(false);
    expect(a.togglePin).toHaveBeenCalledWith(true);
    expect(a.resetPosition).toHaveBeenCalledTimes(1);
    expect(a.openWeb).toHaveBeenCalledTimes(1);
    expect(a.openFeedback).toHaveBeenCalledTimes(1);
    expect(a.quit).toHaveBeenCalledTimes(1);
  });
});
