'use strict';
// 업데이트 시작 판정, latest.yml 버전 읽기, 업데이트 메뉴 항목. electron 과 electron-updater 를 require 하지 않음

const { parseVersion } = require('./compat.cjs');

const UPDATE_CHECK_MS = 3600000;
// 시작 직후 부하와 릴리스 직후 latest.yml 부재를 피해 첫 확인을 늦춤
const UPDATE_FIRST_DELAY_MS = 10000;
const RELEASES_URL = 'https://github.com/khkim3115/Daifugo/releases/latest';
const LATEST_YML_URL = RELEASES_URL + '/download/latest.yml';

const UPDATE_LABELS = Object.freeze({
  install: '업데이트 설치',
  download: '새 버전 받기',
  required: '업데이트 필요',
});

/**
 * @typedef {{ required: boolean, downloaded: string | null, macNewer: string | null }} UpdateView
 */

/** @type {UpdateView} */
const EMPTY_UPDATE_VIEW = Object.freeze({ required: false, downloaded: null, macNewer: null });

/**
 * 자동 업데이트 시작 여부(Windows 패키지, 스모크 아님)
 * @param {{ platform: string, isPackaged: boolean, smoke: boolean }} p
 * @returns {boolean}
 */
function shouldStartUpdater({ platform, isPackaged, smoke }) {
  return platform === 'win32' && isPackaged === true && smoke === false;
}

/**
 * 원격 확인 여부(패키지, 스모크 아님)
 * @param {{ isPackaged: boolean, smoke: boolean }} p
 * @returns {boolean}
 */
function shouldCheckRemote({ isPackaged, smoke }) {
  return isPackaged === true && smoke === false;
}

/**
 * latest.yml 맨 앞 칸 version 줄의 값. 따옴표 허용, x.y.z 만 통과
 * @param {string} text
 * @returns {string | null}
 */
function parseLatestYmlVersion(text) {
  if (typeof text !== 'string') return null;
  const m = /^version:[ \t]*(?:'([^'\r\n]*)'|"([^"\r\n]*)"|([^\s#]*))[ \t]*(?:#.*)?\r?$/m.exec(text);
  if (!m) return null;
  const v = m[1] ?? m[2] ?? m[3] ?? '';
  return parseVersion(v) ? v : null;
}

/**
 * 메뉴 항목(우선순위: 받은 업데이트, 맥 새 버전, 업데이트 필요)
 * @param {UpdateView} view
 * @param {{ installUpdate: () => void, openReleases: () => void }} actions
 * @returns {Array<Record<string, unknown>>}
 */
function updateMenuItems(view, actions) {
  if (view.downloaded) return [{ label: `${UPDATE_LABELS.install} (v${view.downloaded})`, click: () => actions.installUpdate() }];
  if (view.macNewer) return [{ label: `${UPDATE_LABELS.download} (v${view.macNewer})`, click: () => actions.openReleases() }];
  if (view.required) return [{ label: UPDATE_LABELS.required, enabled: false }];
  return [];
}

module.exports = {
  UPDATE_CHECK_MS,
  UPDATE_FIRST_DELAY_MS,
  RELEASES_URL,
  LATEST_YML_URL,
  UPDATE_LABELS,
  EMPTY_UPDATE_VIEW,
  shouldStartUpdater,
  shouldCheckRemote,
  parseLatestYmlVersion,
  updateMenuItems,
};
