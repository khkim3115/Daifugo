// 외부 주소 허용 목록 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { externalHref, WEB_URL, FEEDBACK_URL } = require('./links.cjs');
const { RELEASES_URL } = require('./update.cjs');

describe('externalHref', () => {
  it('허용 주소는 그대로', () => {
    expect(externalHref('https://khkim3115.github.io/Daifugo/')).toBe('https://khkim3115.github.io/Daifugo/');
    expect(externalHref('https://github.com/khkim3115/Daifugo/issues/new')).toBe('https://github.com/khkim3115/Daifugo/issues/new');
    expect(externalHref('https://github.com/khkim3115/Daifugo')).toBe('https://github.com/khkim3115/Daifugo');
  });
  it('상수가 허용 목록을 통과', () => {
    expect(externalHref(WEB_URL)).toBe(WEB_URL);
    expect(externalHref(FEEDBACK_URL)).toBe(FEEDBACK_URL);
    expect(externalHref(RELEASES_URL)).toBe(RELEASES_URL);
  });
  it.each([
    'http://khkim3115.github.io/',
    'https://khkim3115.github.io:444/',
    'https://u@khkim3115.github.io/',
    'https://u:p@github.com/khkim3115/Daifugo',
    'https://github.com/khkim3115/Other',
    'https://github.com/khkim3115/DaifugoX',
    'https://github.com/khkim3115/Daifugo/../Other',
    'https://example.com/',
    'javascript:alert(1)',
    'file:///C:/x',
    '/relative',
    '',
  ])('거부 %s', (url) => {
    expect(externalHref(url)).toBeNull();
  });
  it('문자열이 아니면 null', () => {
    expect(externalHref(undefined as unknown as string)).toBeNull();
  });
});
