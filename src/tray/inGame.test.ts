import { describe, expect, it } from 'vitest';
import { inGameOf } from './inGame';

describe('inGameOf', () => {
  it('판도 방도 없으면 false', () => {
    expect(inGameOf({ soloActive: false, roomStatus: undefined })).toBe(false);
  });
  it('혼자 하기 판이 있으면 true', () => {
    expect(inGameOf({ soloActive: true, roomStatus: undefined })).toBe(true);
  });
  it('방이 있으면 true', () => {
    expect(inGameOf({ soloActive: false, roomStatus: 'lobby' })).toBe(true);
    expect(inGameOf({ soloActive: false, roomStatus: 'playing' })).toBe(true);
  });
});
