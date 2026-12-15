import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HUB_URL, isStandalone, TRAY_DOWNLOAD } from './display';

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

describe('트레이 앱 받기 주소', () => {
  const build = JSON.parse(readFileSync('desktop/package.json', 'utf8')).build as {
    nsis: { artifactName: string };
    dmg: { artifactName: string };
  };
  const fileName = (url: string) => new URL(url).pathname.split('/').pop();

  it('끝 파일 이름이 설치 파일 이름(electron-builder 설정)과 같음', () => {
    expect(fileName(TRAY_DOWNLOAD.windows)).toBe(build.nsis.artifactName);
    expect(fileName(TRAY_DOWNLOAD.mac)).toBe(build.dmg.artifactName);
  });

  it('GitHub 최신 릴리스 주소', () => {
    for (const url of [TRAY_DOWNLOAD.windows, TRAY_DOWNLOAD.mac]) {
      expect(url.startsWith('https://github.com/khkim3115/Daifugo/releases/latest/download/')).toBe(true);
    }
  });
});
