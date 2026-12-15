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
    expect(DEFAULT_SIZE).toEqual({ width: 280, height: 400 });
    expect(MIN_SIZE).toEqual({ width: 260, height: 340 });
  });
});

describe('placeWindow 기본 위치', () => {
  it('아이콘이 아래쪽 절반이면 그 위', () => {
    // 1045 - 400 - 8 = 637 이지만 작업영역 아래 여백(1040 - 400 - 8 = 632)으로 클램프함
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: { x: 1700, y: 1045, width: 24, height: 24 }, trayWorkArea: wa });
    expect(r).toEqual({ x: 1572, y: 632, width: 280, height: 400 });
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
    const expected = { x: 1920 - 280 - 8, y: 1040 - 400 - 8, width: 280, height: 400 };
    expect(placeWindow({ saved: null, savedWorkArea: null, trayBounds: null, trayWorkArea: wa })).toEqual(expected);
    const zero = { x: 0, y: 0, width: 0, height: 0 };
    expect(placeWindow({ saved: null, savedWorkArea: null, trayBounds: zero, trayWorkArea: wa })).toEqual(expected);
  });
  it('작업영역보다 큰 창은 작업영역에 맞춰 줄임', () => {
    const small = { x: 0, y: 0, width: 1093, height: 400 };
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: { x: 1000, y: 405, width: 24, height: 24 }, trayWorkArea: small });
    expect(r.height).toBe(400 - 16);
    expect(r.x).toBeGreaterThanOrEqual(small.x + MARGIN);
    expect(r.y).toBeGreaterThanOrEqual(small.y + MARGIN);
    expect(r.x + r.width).toBeLessThanOrEqual(small.x + small.width - MARGIN);
    expect(r.y + r.height).toBeLessThanOrEqual(small.y + small.height - MARGIN);
  });
});

describe('placeWindow 작은 화면(최소 크기가 작업영역보다 큼)', () => {
  it('아이콘이 아래쪽이면 실제 크기(높이는 최소 크기)로 붙이고 위쪽 가장자리는 작업영역 안', () => {
    const short = { x: 0, y: 0, width: 1280, height: 330 };
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: { x: 1200, y: 335, width: 24, height: 24 }, trayWorkArea: short });
    expect(r.width).toBe(DEFAULT_SIZE.width);
    expect(r.height).toBe(MIN_SIZE.height);
    expect(r.y).toBe(short.y);
    expect(r.x + r.width).toBeLessThanOrEqual(short.x + short.width - MARGIN);
  });
  it('여백만 모자라면 아래쪽 여백부터 줄여 작업영역 안에 둠', () => {
    const tight = { x: 0, y: 40, width: 1280, height: 350 };
    const r = placeWindow({ saved: null, savedWorkArea: null, trayBounds: null, trayWorkArea: tight });
    expect(r.height).toBe(MIN_SIZE.height);
    expect(r.y).toBe(40 + MARGIN);
    expect(r.y + r.height).toBeLessThanOrEqual(tight.y + tight.height);
  });
  it('작업영역 시작이 0 이 아니어도 위쪽 가장자리는 작업영역 위', () => {
    const r = clampBounds({ x: 0, y: 900, width: 440, height: 760 }, { x: 100, y: 200, width: 1000, height: 300 });
    expect(r).toEqual({ x: 108, y: 200, width: 440, height: 340 });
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
    // 높이 300 작업영역은 여백을 빼면 284 라 최소 높이 340 이 이김. 위쪽 가장자리를 작업영역 위에 붙임
    const s = placeWindow({ saved: { x: 8, y: 8, width: 500, height: 900 }, savedWorkArea: { x: 0, y: 0, width: 600, height: 300 }, trayBounds: null, trayWorkArea: wa });
    expect(s).toEqual({ x: 8, y: 0, width: 500, height: 340 });
  });
  it('저장 작업영역이 없으면 트레이 작업영역으로', () => {
    const r = placeWindow({ saved: { x: -50, y: -50, width: 440, height: 760 }, savedWorkArea: null, trayBounds: null, trayWorkArea: wa });
    expect(r.x).toBe(8);
    expect(r.y).toBe(8);
  });
});

describe('fitSize, clampBounds, anchorBounds', () => {
  it('fitSize 는 작업영역에 맞춰 줄이되 최소 크기 아래로는 안 줄임', () => {
    expect(fitSize({ width: 400, height: 600 }, wa)).toEqual({ width: 400, height: 600 });
    expect(fitSize({ width: 100, height: 100 }, wa)).toEqual(MIN_SIZE);
    expect(fitSize({ width: 5000, height: 5000 }, wa)).toEqual({ width: 1904, height: 1024 });
    expect(fitSize({ width: 440, height: 760 }, { x: 0, y: 0, width: 200, height: 300 })).toEqual(MIN_SIZE);
  });
  it('fitSize 는 260x340 아래로 줄이지 않음', () => {
    expect(fitSize({ width: 280, height: 400 }, { x: 0, y: 0, width: 200, height: 300 })).toEqual({ width: 260, height: 340 });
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
