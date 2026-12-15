import { describe, expect, it } from 'vitest';
import { buildTrayCsp, injectCspMeta, isTrayModule, isWebOnlyModule } from './trayBuild';

const ROOT = 'D:/project/Daifugo';

const NO_SUPABASE_META =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

describe('트레이 CSP', () => {
  it('값 없는 빌드의 CSP', () => {
    const csp = buildTrayCsp(undefined);
    expect(csp.meta).toBe(NO_SUPABASE_META);
    expect(csp.supabaseOrigin).toBeNull();
  });

  it('Supabase 값이 있으면 https 와 wss 출처', () => {
    const csp = buildTrayCsp('https://abc.supabase.co/');
    expect(csp.meta).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co; worker-src");
    expect(csp.supabaseOrigin).toBe('https://abc.supabase.co');
    expect(csp.header.endsWith("; frame-ancestors 'none'")).toBe(true);
    expect(csp.header.startsWith(csp.meta)).toBe(true);
  });

  it('로컬 http 는 localhost, 127.0.0.1 만 받고 ws 로 적음', () => {
    expect(buildTrayCsp('http://localhost:54321').meta).toContain("'self' http://localhost:54321 ws://localhost:54321");
    expect(() => buildTrayCsp('http://192.168.0.2')).toThrow();
  });

  it('잘못된 Supabase 값은 throw', () => {
    expect(() => buildTrayCsp('http://evil.com')).toThrow();
    expect(() => buildTrayCsp('https://u:p@abc.supabase.co')).toThrow();
    expect(() => buildTrayCsp('ftp://x')).toThrow();
    expect(() => buildTrayCsp('https://a.co;script-src *')).toThrow();
  });
});

describe('CSP meta 넣기', () => {
  it('charset 바로 뒤에 meta', () => {
    const out = injectCspMeta('<head>\n    <meta charset="UTF-8" />\n', 'x');
    expect(out).toBe(
      '<head>\n    <meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="x" />\n',
    );
  });

  it('charset 이 없거나 정책에 따옴표가 있으면 throw', () => {
    expect(() => injectCspMeta('<head></head>', 'x')).toThrow();
    expect(() => injectCspMeta('<meta charset="UTF-8" />', 'a"b')).toThrow();
  });
});

describe('빌드 분리 가드 판정', () => {
  it('웹 전용 모듈 판정', () => {
    expect(isWebOnlyModule(`${ROOT}/src/ui/PwaStatus.tsx`, ROOT)).toBe(true);
    expect(isWebOnlyModule('virtual:pwa-register/react', ROOT)).toBe(true);
    expect(isWebOnlyModule('\0virtual:pwa-register', ROOT)).toBe(true);
    expect(isWebOnlyModule(`${ROOT}/src/ui/TrayDownload.tsx`, ROOT)).toBe(true);
    expect(isWebOnlyModule(`${ROOT}/src/ui/Home.tsx`, ROOT)).toBe(false);
    expect(isWebOnlyModule(`${ROOT}/src/engine/ai.worker.ts?worker_file&type=module`, ROOT)).toBe(false);
  });

  it('윈도 경로와 대소문자도 같은 답', () => {
    expect(isWebOnlyModule('d:\\project\\daifugo\\src\\ui\\App.tsx', ROOT)).toBe(true);
    expect(isWebOnlyModule(`${ROOT}/src/main.tsx?x`, ROOT)).toBe(true);
  });

  it('트레이 모듈 판정', () => {
    expect(isTrayModule(`${ROOT}/src/tray/TrayApp.tsx`, ROOT)).toBe(true);
    expect(isTrayModule(`${ROOT}/tray.html`, ROOT)).toBe(true);
    expect(isTrayModule(`${ROOT}/src/ui/Screens.tsx`, ROOT)).toBe(false);
    expect(isTrayModule(`${ROOT}/src/ui/HandTray.tsx`, ROOT)).toBe(false);
  });
});
