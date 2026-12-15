'use strict';
// 저장 설정(settings.json)의 정규화, 읽기, 원자적 쓰기, 저장 예약. fs 와 타이머는 인자로 받음. electron 을 require 하지 않음

const nodeFs = require('node:fs');
const nodePath = require('node:path');

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/**
 * @typedef {object} Settings
 * @property {boolean} pinned
 * @property {Rect | null} bounds 사용자가 옮기거나 키운 창 사각형
 * @property {boolean} autostartDefaultApplied 자동 실행 기본값을 이미 적용함(첫 실행 아님)
 * @property {boolean} macAutostart macOS 체크 상태(Windows 는 OS 가 원본)
 * @property {'dark' | 'light'} theme 화면 테마
 * @property {100 | 80 | 60 | 40} opacity 창 투명도(%)
 */

const SETTINGS_FILE = 'settings.json';

const THEMES = Object.freeze(['dark', 'light']);
/** 투명도 단계(%). 단계 밖 값은 100 */
const OPACITY_STEPS = Object.freeze([100, 80, 60, 40]);
/** 테마별 창 바탕색(무채색) */
const THEME_BACKGROUND = Object.freeze({ dark: '#0b0b0d', light: '#f4f4f5' });

/** @type {Readonly<Settings>} */
const DEFAULT_SETTINGS = Object.freeze({
  pinned: false,
  bounds: null,
  autostartDefaultApplied: false,
  macAutostart: false,
  theme: 'dark',
  opacity: 100,
});

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 네 값이 모두 정수이고 폭과 높이가 양수일 때만 사각형, 아니면 null
 * @param {unknown} v
 * @returns {Rect | null}
 */
function normalizeBounds(v) {
  if (!isRecord(v)) return null;
  const { x, y, width, height } = v;
  if (![x, y, width, height].every((n) => Number.isInteger(n))) return null;
  const w = /** @type {number} */ (width);
  const h = /** @type {number} */ (height);
  if (w <= 0 || h <= 0) return null;
  return { x: /** @type {number} */ (x) + 0, y: /** @type {number} */ (y) + 0, width: w, height: h };
}

/**
 * 단계(100, 80, 60, 40)에 있는 숫자만 그대로, 아니면 100
 * @param {unknown} v
 * @returns {100 | 80 | 60 | 40}
 */
function normalizeOpacity(v) {
  const step = OPACITY_STEPS.find((n) => n === v);
  return /** @type {100 | 80 | 60 | 40} */ (step ?? 100);
}

/**
 * 믿을 수 없는 값을 설정으로 만듦. 아는 키만 담고 틀린 키는 그 키만 기본값
 * @param {unknown} raw
 * @returns {Settings}
 */
function normalizeSettings(raw) {
  const src = isRecord(raw) ? raw : {};
  return {
    pinned: src.pinned === true,
    bounds: normalizeBounds(src.bounds),
    autostartDefaultApplied: src.autostartDefaultApplied === true,
    macAutostart: src.macAutostart === true,
    theme: src.theme === 'light' ? 'light' : 'dark',
    opacity: normalizeOpacity(src.opacity),
  };
}

/**
 * 설정 파일 읽기. 없으면 첫 실행(기본값, error null). 못 읽거나 JSON 이 아니면 기본값이되 첫 실행이 아님
 * (깨진 파일 때문에 자동 실행 기본값이 다시 적용되지 않게)
 * @param {string} file
 * @param {Pick<typeof import('node:fs'), 'readFileSync'>} [fs]
 * @returns {{ settings: Settings, error: string | null }}
 */
function readSettings(file, fs = nodeFs) {
  const broken = (/** @type {string} */ error) => ({
    settings: { ...normalizeSettings({}), autostartDefaultApplied: true },
    error,
  });
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && /** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') {
      return { settings: normalizeSettings({}), error: null };
    }
    return broken(err instanceof Error ? err.message : String(err));
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return broken(err instanceof Error ? err.message : String(err));
  }
  if (!isRecord(parsed)) return broken('설정 파일이 객체가 아님');
  return { settings: normalizeSettings(parsed), error: null };
}

/**
 * 같은 폴더 임시 파일에 쓴 뒤 rename 으로 바꿈. 실패하면 임시 파일을 지우고 던짐
 * @param {string} file
 * @param {Settings} settings
 * @param {Pick<typeof import('node:fs'), 'mkdirSync' | 'writeFileSync' | 'renameSync' | 'unlinkSync'>} [fs]
 * @returns {void}
 */
function writeSettings(file, settings, fs = nodeFs) {
  const dir = nodePath.dirname(file);
  const temp = nodePath.join(dir, `.${nodePath.basename(file)}.${process.pid}.tmp`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`);
    fs.renameSync(temp, file);
  } catch (err) {
    try {
      fs.unlinkSync(temp);
    } catch {
      // 임시 파일을 못 지워도 원래 오류를 던짐
    }
    throw err;
  }
}

/**
 * 저장 예약. schedule 은 마지막 값만 delayMs 뒤 한 번 쓰고, flush 는 예약이 있을 때만 바로 씀
 * @param {{ write: (s: Settings) => void, delayMs?: number, timers?: { setTimeout: Function, clearTimeout: Function } }} opts
 * @returns {{ schedule: (s: Settings) => void, flush: () => void }}
 */
function createSaver({ write, delayMs = 300, timers = { setTimeout, clearTimeout } }) {
  /** @type {unknown} */
  let handle = null;
  /** @type {Settings | null} */
  let pending = null;
  function flush() {
    if (handle !== null) {
      timers.clearTimeout(handle);
      handle = null;
    }
    if (pending === null) return;
    const s = pending;
    pending = null;
    write(s);
  }
  function schedule(/** @type {Settings} */ s) {
    pending = s;
    if (handle !== null) timers.clearTimeout(handle);
    handle = timers.setTimeout(flush, delayMs);
  }
  return { schedule, flush };
}

module.exports = { SETTINGS_FILE, DEFAULT_SETTINGS, THEMES, OPACITY_STEPS, THEME_BACKGROUND, normalizeSettings, readSettings, writeSettings, createSaver };
