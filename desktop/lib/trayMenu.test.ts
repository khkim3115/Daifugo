// 트레이 메뉴 템플릿 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { TRAY_LABELS, APP_LABEL, titleLabel, opacityLabel, buildTrayMenuTemplate, menuLabels } = require('./trayMenu.cjs');

const state = { platform: 'win32', version: '0.1.0', autostart: true, canAutostart: true, pinned: false, hasSavedBounds: true, theme: 'dark', opacity: 100 };
function actions() {
  return {
    open: vi.fn(),
    toggleAutostart: vi.fn(),
    togglePin: vi.fn(),
    setTheme: vi.fn(),
    setOpacity: vi.fn(),
    resetPosition: vi.fn(),
    openWeb: vi.fn(),
    openFeedback: vi.fn(),
    quit: vi.fn(),
    installUpdate: vi.fn(),
    openReleases: vi.fn(),
  };
}
const find = (t: any[], label: string) => t.find((i) => i.label === label);

describe('trayMenu', () => {
  it('라벨 표와 제목', () => {
    expect(TRAY_LABELS.quit).toBe('종료');
    expect(titleLabel('0.1.0')).toBe('DF 0.1.0');
    expect(APP_LABEL).toBe('DF');
  });
  it('첫 줄은 DF 와 버전', () => {
    expect(titleLabel('0.1.0')).toBe('DF 0.1.0');
    expect(buildTrayMenuTemplate(state, actions())[0].enabled).toBe(false);
  });
  it('라벨 순서(win32, darwin)', () => {
    const rest = ['-', '자동 실행', '창 고정', '라이트 모드', '투명도', '위치 초기화', '-', '웹에서 열기', '의견 보내기', '-', '종료'];
    expect(menuLabels(buildTrayMenuTemplate(state, actions()))).toEqual(['DF 0.1.0', ...rest]);
    expect(menuLabels(buildTrayMenuTemplate({ ...state, platform: 'darwin' }, actions()))).toEqual(['DF 0.1.0', '열기', ...rest]);
  });
  it('라이트 모드 체크는 theme 을 따르고 누르면 setTheme', () => {
    const a = actions();
    expect(find(buildTrayMenuTemplate(state, a), '라이트 모드').checked).toBe(false);
    const item = find(buildTrayMenuTemplate({ ...state, theme: 'light' }, a), '라이트 모드');
    expect(item.type).toBe('checkbox');
    expect(item.checked).toBe(true);
    item.click({ checked: true });
    expect(a.setTheme).toHaveBeenLastCalledWith('light');
    item.click({ checked: false });
    expect(a.setTheme).toHaveBeenLastCalledWith('dark');
  });
  it('투명도 하위 메뉴는 네 라디오, 지금 값 하나만 체크', () => {
    const a = actions();
    const sub = find(buildTrayMenuTemplate({ ...state, opacity: 60 }, a), '투명도').submenu;
    expect(sub.map((i: any) => i.label)).toEqual(['100%', '80%', '60%', '40%']);
    expect(sub.every((i: any) => i.type === 'radio')).toBe(true);
    expect(sub.filter((i: any) => i.checked).map((i: any) => i.label)).toEqual(['60%']);
    sub[2].click();
    expect(a.setOpacity).toHaveBeenCalledWith(60);
    expect(opacityLabel(80)).toBe('80%');
  });
  it('main 이 theme, opacity 를 아직 안 줘도 만들어짐', () => {
    const { theme, opacity, ...old } = state;
    expect(() => buildTrayMenuTemplate(old, actions())).not.toThrow();
  });
  it('어느 라벨에도 대부호가 없음', () => {
    const walk = (t: any[]): string[] => t.flatMap((i) => [String(i.label ?? ''), ...(i.submenu ? walk(i.submenu) : [])]);
    expect(walk(buildTrayMenuTemplate({ ...state, platform: 'darwin' }, actions())).some((l) => l.includes('대부호'))).toBe(false);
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

  it('업데이트 항목: 빈 상태면 같은 목록, downloaded 면 첫 줄 바로 뒤', () => {
    const base = menuLabels(buildTrayMenuTemplate(state, actions()));
    const empty = { required: false, downloaded: null, macNewer: null };
    expect(menuLabels(buildTrayMenuTemplate({ ...state, update: empty }, actions()))).toEqual(base);
    const a = actions();
    const t = buildTrayMenuTemplate({ ...state, update: { ...empty, downloaded: '0.1.1' } }, a);
    expect(menuLabels(t).slice(0, 3)).toEqual(['DF 0.1.0', '업데이트 설치 (v0.1.1)', '-']);
    t[1].click();
    expect(a.installUpdate).toHaveBeenCalledTimes(1);
    const mac = buildTrayMenuTemplate({ ...state, platform: 'darwin', update: { ...empty, macNewer: '0.1.2' } }, a);
    expect(menuLabels(mac).slice(0, 4)).toEqual(['DF 0.1.0', '열기', '새 버전 받기 (v0.1.2)', '-']);
  });
});
