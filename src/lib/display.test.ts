import { describe, expect, it } from 'vitest';
import { HUB_URL, isStandalone } from './display';

describe('보드게임 모음(허브) 주소', () => {
  it('https 로 유저 사이트 루트를 가리킴', () => {
    const url = new URL(HUB_URL);
    expect(url.protocol).toBe('https:');
    expect(url.host).toBe('khkim3115.github.io');
    expect(url.pathname).toBe('/');
  });
});

describe('설치한 앱(독립 창) 판단', () => {
  const media = (matches: boolean) => (query: string) => ({ matches: matches && query === '(display-mode: standalone)' });

  it('display-mode standalone 이면 앱으로 봄', () => {
    expect(isStandalone({ matchMedia: media(true) })).toBe(true);
  });

  it('iOS 홈 화면 앱(navigator.standalone)도 앱으로 봄', () => {
    expect(isStandalone({ matchMedia: media(false), navigator: { standalone: true } })).toBe(true);
  });

  it('브라우저 탭이면 앱이 아님', () => {
    expect(isStandalone({ matchMedia: media(false), navigator: {} })).toBe(false);
  });

  it('window 가 없으면(node) 앱이 아님', () => {
    expect(isStandalone(undefined)).toBe(false);
    expect(isStandalone()).toBe(false);
  });
});
