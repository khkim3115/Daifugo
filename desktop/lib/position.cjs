'use strict';
// 트레이 창 배치 계산. 창은 크기 조절이 되므로 크기도 저장하고 맞춤. electron 을 require 하지 않음

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/** @typedef {{ width: number, height: number }} Size */

/** 창과 작업영역 가장자리 사이 여백, 아이콘과의 간격 */
const MARGIN = 8;
/** 이동으로 치지 않는 오차(px) */
const MOVE_TOLERANCE = 2;
const DEFAULT_SIZE = Object.freeze({ width: 280, height: 400 });
const MIN_SIZE = Object.freeze({ width: 260, height: 340 });

/**
 * 폭이나 높이가 0 이하이거나 유한수가 아니면 빈 사각형(아이콘 위치를 모름)
 * @param {Rect | null | undefined} r
 * @returns {boolean}
 */
function isEmptyRect(r) {
  if (!r) return true;
  const { x, y, width, height } = r;
  if (![x, y, width, height].every(Number.isFinite)) return true;
  return width <= 0 || height <= 0;
}

/**
 * 작업영역에서 여백 두 배를 뺀 크기를 넘지 않게 줄이되 MIN_SIZE 보다 작게 하지 않음.
 * 창의 minWidth, minHeight 와 같은 값이라 Electron 이 배치 뒤에 창을 키우지 않음(작은 화면에서는 작업영역보다 클 수 있음)
 * @param {Size} size
 * @param {Rect} workArea
 * @returns {Size}
 */
function fitSize(size, workArea) {
  return {
    width: Math.max(MIN_SIZE.width, Math.min(size.width, workArea.width - MARGIN * 2)),
    height: Math.max(MIN_SIZE.height, Math.min(size.height, workArea.height - MARGIN * 2)),
  };
}

/**
 * 한 축을 [시작 + 여백, 끝 - 길이 - 여백] 안으로 넣음. 여백까지는 안 들어가면(구간이 뒤집힘) 끝쪽 여백부터 줄이고,
 * 작업영역보다 길면 시작에 붙임(위쪽, 왼쪽 가장자리는 늘 작업영역 안)
 * @param {number} value
 * @param {number} origin
 * @param {number} extent
 * @param {number} length
 * @returns {number}
 */
function clampAxis(value, origin, extent, length) {
  const min = origin + MARGIN;
  const max = origin + extent - length - MARGIN;
  if (max < min) return Math.max(origin, Math.min(min, origin + extent - length));
  return Math.max(min, Math.min(value, max));
}

/**
 * 창을 작업영역 안으로 넣음. 크기가 더 크면 먼저 줄임
 * @param {Rect} bounds
 * @param {Rect} workArea
 * @returns {Rect}
 */
function clampBounds(bounds, workArea) {
  const size = fitSize(bounds, workArea);
  return {
    x: clampAxis(bounds.x, workArea.x, workArea.width, size.width),
    y: clampAxis(bounds.y, workArea.y, workArea.height, size.height),
    width: size.width,
    height: size.height,
  };
}

/**
 * 아이콘 쪽에 붙인 위치. 아이콘 가운데가 작업영역 위쪽 절반이면 아이콘 아래, 아니면 위. 아이콘을 모르면 오른쪽 아래
 * @param {{ size: Size, trayBounds: Rect | null, workArea: Rect }} input
 * @returns {Rect}
 */
function anchorBounds({ size, trayBounds, workArea }) {
  const fitted = fitSize(size, workArea);
  if (isEmptyRect(trayBounds)) {
    return clampBounds(
      {
        x: workArea.x + workArea.width - fitted.width - MARGIN,
        y: workArea.y + workArea.height - fitted.height - MARGIN,
        ...fitted,
      },
      workArea,
    );
  }
  const t = /** @type {Rect} */ (trayBounds);
  const x = Math.round(t.x + t.width / 2 - fitted.width / 2);
  const upper = t.y + t.height / 2 < workArea.y + workArea.height / 2;
  const y = upper ? t.y + t.height + MARGIN : t.y - fitted.height - MARGIN;
  return clampBounds({ x, y, ...fitted }, workArea);
}

/**
 * 창을 놓을 사각형. 저장값이 있으면 그 크기와 위치를 저장 당시 작업영역 안으로, 없으면 기본 크기로 아이콘 쪽에 붙임
 * @param {{ saved: Rect | null, savedWorkArea: Rect | null, trayBounds: Rect | null, trayWorkArea: Rect }} input
 * @returns {Rect}
 */
function placeWindow({ saved, savedWorkArea, trayBounds, trayWorkArea }) {
  if (saved) return clampBounds(saved, savedWorkArea ?? trayWorkArea);
  return anchorBounds({ size: fitSize(DEFAULT_SIZE, trayWorkArea), trayBounds, workArea: trayWorkArea });
}

/**
 * 기준에서 사용자가 옮긴 만큼 벗어났는가. 기준이 없으면 true
 * @param {Rect} current
 * @param {Rect | null} baseline
 * @param {number} [tol]
 * @returns {boolean}
 */
function isUserMove(current, baseline, tol = MOVE_TOLERANCE) {
  if (baseline === null || baseline === undefined) return true;
  return Math.abs(current.x - baseline.x) > tol || Math.abs(current.y - baseline.y) > tol;
}

module.exports = { MARGIN, MOVE_TOLERANCE, DEFAULT_SIZE, MIN_SIZE, fitSize, clampBounds, anchorBounds, placeWindow, isUserMove };
