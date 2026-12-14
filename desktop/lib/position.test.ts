// 창 배치 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { MARGIN, MOVE_TOLERANCE, DEFAULT_SIZE, MIN_SIZE, fitSize, clampBounds, anchorBounds, placeWindow, isUserMove } =
  require('./position.cjs');

const wa = { x: 0, y: 0, width: 1920, height: 1040 };

describe('상수', () => {
  it('값', () => {
    expect(MARGIN).toBe(8);
    expect(MOVE_TOLERANCE).toBe(2);
    expect(DEFAULT_SIZE).toEqual({ width: 440, height: 760 });
    expect(MIN_SIZE).toEqual({ width: 380, height: 520 });
  });
});

describe('placeWindow 기본 위치', () => {
  it('아이콘이 아래쪽 절반이면 그 위', () => {
    // 1045 - 760 - 8 = 277 이지만 작업영역 아래 여백(1040 - 760 - 8 = 272)으로 클램프함
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: { x: 1700, y: 1045, width: 24, height: 24 }, trayWorkArea: wa });
    expect(r).toEqual({ x: 1472, y: 272, width: 440, height: 760 });
  });
  it('아이콘이 위쪽 절반이면 그 아래', () => {
    const r = placeWindow({
      saved: null,
      savedWorkArea: null,
      trayBounds: { x: 1700, y: 3, width: 24, height: 24 },
      trayWorkArea: { x: 0, y: 30, width: 1920, height: 1050 },
    });
    expect(r.y).toBe(38);
  });
  it('아이콘 위치를 모르면 작업영역 오른쪽 아래', () => {
    const expected = { x: 1920 - 440 - 8, y: 1040 - 760 - 8, width: 440, height: 760 };
    expect(placeWindow({ saved: null, savedWorkArea: null, trayBounds: null, trayWorkArea: wa })).toEqual(expected);
    const zero = { x: 0, y: 0, width: 0, height: 0 };
    expect(placeWindow({ saved: null, savedWorkArea: null, trayBounds: zero, trayWorkArea: wa })).toEqual(expected);
  });
  it('작업영역보다 큰 창은 작업영역에 맞춰 줄임', () => {
    const small = { x: 0, y: 0, width: 1093, height: 582 };
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: { x: 1000, y: 590, width: 24, height: 24 }, trayWorkArea: small });
    expect(r.height).toBe(582 - 16);
    expect(r.x).toBeGreaterThanOrEqual(small.x + MARGIN);
    expect(r.y).toBeGreaterThanOrEqual(small.y + MARGIN);
    expect(r.x + r.width).toBeLessThanOrEqual(small.x + small.width - MARGIN);
    expect(r.y + r.height).toBeLessThanOrEqual(small.y + small.height - MARGIN);
  });
});

describe('placeWindow 저장 위치', () => {
  it('저장 위치는 그 작업영역 안으로', () => {
    const r = placeWindow({
      saved: { x: 3000, y: 200, width: 440, height: 760 },
      savedWorkArea: wa,
      trayBounds: null,
      trayWorkArea: { x: 0, y: 0, width: 800, height: 600 },
    });
    expect(r).toEqual({ x: 1920 - 440 - 8, y: 200, width: 440, height: 760 });
  });
  it('저장 크기는 유지하되 작업영역보다 크면 줄임', () => {
    const r = placeWindow({ saved: { x: 8, y: 8, width: 500, height: 900 }, savedWorkArea: wa, trayBounds: null, trayWorkArea: wa });
    expect(r).toEqual({ x: 8, y: 8, width: 500, height: 900 });
    const s = placeWindow({ saved: { x: 8, y: 8, width: 500, height: 900 }, savedWorkArea: { x: 0, y: 0, width: 600, height: 500 }, trayBounds: null, trayWorkArea: wa });
    expect(s).toEqual({ x: 8, y: 8, width: 500, height: 484 });
  });
  it('저장 작업영역이 없으면 트레이 작업영역으로', () => {
    const r = placeWindow({ saved: { x: -50, y: -50, width: 440, height: 760 }, savedWorkArea: null, trayBounds: null, trayWorkArea: wa });
    expect(r.x).toBe(8);
    expect(r.y).toBe(8);
  });
});

describe('fitSize, clampBounds, anchorBounds', () => {
  it('fitSize 는 늘리지 않음', () => {
    expect(fitSize({ width: 100, height: 100 }, wa)).toEqual({ width: 100, height: 100 });
    expect(fitSize({ width: 5000, height: 5000 }, wa)).toEqual({ width: 1904, height: 1024 });
  });
  it('clampBounds 는 네 변 여백 8', () => {
    expect(clampBounds({ x: -100, y: -100, width: 440, height: 760 }, wa)).toEqual({ x: 8, y: 8, width: 440, height: 760 });
  });
  it('anchorBounds 는 아이콘 가운데에 맞춤', () => {
    const r = anchorBounds({ size: { width: 440, height: 760 }, trayBounds: { x: 900, y: 1045, width: 24, height: 24 }, workArea: wa });
    expect(r.x).toBe(912 - 220);
  });
});

describe('isUserMove', () => {
  const b = { x: 100, y: 100, width: 440, height: 760 };
  it('2px 이내는 이동이 아님', () => {
    expect(isUserMove({ ...b, x: 102, y: 98 }, b)).toBe(false);
  });
  it('3px 는 이동', () => {
    expect(isUserMove({ ...b, x: 103 }, b)).toBe(true);
    expect(isUserMove({ ...b, y: 97 }, b)).toBe(true);
  });
  it('기준이 없으면 이동', () => {
    expect(isUserMove(b, null)).toBe(true);
  });
});
