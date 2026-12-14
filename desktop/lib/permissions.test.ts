// 권한, 다운로드, 클라이언트 인증서 시험
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { ALLOWED_PERMISSIONS, isPermissionAllowed, denyDownload, selectNoCertificate } = require('./permissions.cjs');

describe('isPermissionAllowed', () => {
  it('허용 목록은 클립보드 쓰기 하나', () => {
    expect([...ALLOWED_PERMISSIONS]).toEqual(['clipboard-sanitized-write']);
  });
  it('앱 출처의 클립보드 쓰기는 true', () => {
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingOrigin: 'app://daifugo' })).toBe(true);
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingOrigin: 'app://daifugo/' })).toBe(true);
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingUrl: 'app://daifugo/tray.html' })).toBe(true);
  });
  it('다른 출처는 false', () => {
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingOrigin: 'https://example.com' })).toBe(false);
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingOrigin: 'app://daifugo.evil' })).toBe(false);
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write', requestingUrl: 'app://daifugo/x', requestingOrigin: 'https://example.com' })).toBe(false);
  });
  it('출처가 없으면 false', () => {
    expect(isPermissionAllowed({ permission: 'clipboard-sanitized-write' })).toBe(false);
  });
  it.each(['notifications', 'geolocation', 'media', 'clipboard-read'])('%s 는 false', (permission) => {
    expect(isPermissionAllowed({ permission, requestingOrigin: 'app://daifugo' })).toBe(false);
  });
});

describe('denyDownload', () => {
  it('preventDefault', () => {
    const event = { preventDefault: vi.fn() };
    denyDownload(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe('selectNoCertificate', () => {
  it('preventDefault 뒤 callback 을 인자 없이 부름', () => {
    const order: string[] = [];
    const event = { preventDefault: vi.fn(() => order.push('prevent')) };
    const callback = vi.fn(() => order.push('callback'));
    selectNoCertificate(event, {}, 'https://x/', [], callback);
    expect(order).toEqual(['prevent', 'callback']);
    expect(callback).toHaveBeenCalledWith();
  });
});
