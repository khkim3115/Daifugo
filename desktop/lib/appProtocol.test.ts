// app:// 요청 판정 시험(색인은 임시 폴더, electron 없음)
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { APP_ORIGIN, ENTRY_URL, SCHEME_PRIVILEGES, buildFileIndex, isAppUrl, resolveAppRequest } = require('./appProtocol.cjs');

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'df-test-'));
  mkdirSync(join(root, 'assets'));
  for (const file of ['tray.html', 'assets/a.js', 'assets/ai.worker-x.js', 'tray-build.json', 'notes.txt']) {
    writeFileSync(join(root, file), 'x');
  }
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const get = (url: string, method = 'GET') => resolveAppRequest({ method, url }, buildFileIndex(root));

describe('appProtocol', () => {
  it('상수', () => {
    expect(APP_ORIGIN).toBe('app://daifugo');
    expect(ENTRY_URL).toBe('app://daifugo/tray.html');
    expect(Object.isFrozen(SCHEME_PRIVILEGES)).toBe(true);
  });

  it('색인', () => {
    expect([...buildFileIndex(root).keys()].sort()).toEqual(['assets/a.js', 'assets/ai.worker-x.js', 'tray.html']);
  });

  it('진입 200', () => {
    for (const url of ['app://daifugo/tray.html', 'app://daifugo/tray.html?smoke', 'app://daifugo/tray.html#x']) {
      const res = get(url);
      expect(res).toMatchObject({ status: 200, contentType: 'text/html; charset=utf-8' });
    }
    expect(get('app://daifugo/tray.html', 'HEAD').status).toBe(200);
    expect(get('app://daifugo/assets/a.js')).toMatchObject({ status: 200, contentType: 'text/javascript; charset=utf-8' });
  });

  it('다른 메서드 405', () => {
    expect(get('app://daifugo/tray.html', 'POST').status).toBe(405);
  });

  it('호스트 정확 일치', () => {
    for (const url of ['app://other/tray.html', 'app://daifugo.evil/tray.html', 'app://daifugo:8080/tray.html', 'app://u@daifugo/tray.html']) {
      expect(get(url).status).toBe(404);
    }
  });

  it('루트 밖 탈출 404', () => {
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/%5c..%5cpackage.json', '/assets/%2e%2e/tray.html']) {
      expect(get(`app://daifugo${p}`).status).toBe(404);
    }
  });

  it('없는 파일, 폴더, 빌드 정보 404', () => {
    for (const p of ['/nope.js', '/assets/', '/', '/tray-build.json', '/notes.txt']) {
      expect(get(`app://daifugo${p}`).status).toBe(404);
    }
  });

  it('isAppUrl', () => {
    expect(isAppUrl('app://daifugo/x')).toBe(true);
    expect(isAppUrl('app://daifugo')).toBe(true);
    expect(isAppUrl('app://daifugox/')).toBe(false);
    expect(isAppUrl('https://daifugo/')).toBe(false);
  });
});
