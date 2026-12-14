import { describe, expect, it } from 'vitest';
import { shouldHideOnEsc } from './keys';

describe('shouldHideOnEsc', () => {
  it('맨 Esc 는 숨김', () => {
    expect(shouldHideOnEsc({ key: 'Escape' })).toBe(true);
  });
  it('한글 조합 중 Esc 는 안 숨김', () => {
    expect(shouldHideOnEsc({ key: 'Escape', isComposing: true })).toBe(false);
    expect(shouldHideOnEsc({ key: 'Escape', keyCode: 229 })).toBe(false);
  });
  it('반복, 조합키 Esc 는 안 숨김', () => {
    expect(shouldHideOnEsc({ key: 'Escape', repeat: true })).toBe(false);
    expect(shouldHideOnEsc({ key: 'Escape', ctrlKey: true })).toBe(false);
    expect(shouldHideOnEsc({ key: 'Escape', altKey: true })).toBe(false);
    expect(shouldHideOnEsc({ key: 'Escape', metaKey: true })).toBe(false);
  });
  it('다른 키는 안 숨김', () => {
    expect(shouldHideOnEsc({ key: 'Enter' })).toBe(false);
  });
});
