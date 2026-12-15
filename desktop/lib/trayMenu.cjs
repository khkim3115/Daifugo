'use strict';
// 트레이 우클릭 메뉴 템플릿. Electron MenuItemConstructorOptions 모양의 객체 배열만 만듦(Menu 는 main 이 만듦). electron 을 require 하지 않음
// 체크박스 click 은 Electron 이 이미 뒤집어 둔 item.checked 를 원하는 값으로 씀

const { OPACITY_STEPS } = require('./settings.cjs');
const { EMPTY_UPDATE_VIEW, updateMenuItems } = require('./update.cjs');

const APP_LABEL = 'DF';

const TRAY_LABELS = Object.freeze({
  open: '열기',
  autostart: '자동 실행',
  pin: '창 고정',
  light: '라이트 모드',
  opacity: '투명도',
  resetPosition: '위치 초기화',
  web: '웹에서 열기',
  feedback: '의견 보내기',
  quit: '종료',
});

/**
 * 맨 위 버전 줄
 * @param {string} version
 * @returns {string}
 */
function titleLabel(version) {
  return `${APP_LABEL} ${version}`;
}

/**
 * 투명도 단계 라벨
 * @param {number} step
 * @returns {string}
 */
function opacityLabel(step) {
  return `${step}%`;
}

/**
 * @typedef {object} TrayMenuState
 * @property {string} platform
 * @property {string} version
 * @property {boolean} autostart
 * @property {boolean} canAutostart
 * @property {boolean} pinned
 * @property {boolean} hasSavedBounds
 * @property {'dark' | 'light'} [theme]
 * @property {number} [opacity]
 * @property {import('./update.cjs').UpdateView} [update]
 *
 * @typedef {object} TrayMenuActions
 * @property {() => void} open
 * @property {(on: boolean) => void} toggleAutostart
 * @property {(on: boolean) => void} togglePin
 * @property {(theme: 'dark' | 'light') => void} setTheme
 * @property {(step: number) => void} setOpacity
 * @property {() => void} resetPosition
 * @property {() => void} openWeb
 * @property {() => void} openFeedback
 * @property {() => void} quit
 * @property {() => void} [installUpdate]
 * @property {() => void} [openReleases]
 */

/**
 * 메뉴 템플릿. Windows 는 아이콘 클릭이 열기라 '열기' 가 없음
 * @param {TrayMenuState} state
 * @param {TrayMenuActions} actions
 * @returns {Array<Record<string, unknown>>}
 */
function buildTrayMenuTemplate(state, actions) {
  /** @type {Array<Record<string, unknown>>} */
  const template = [{ label: titleLabel(state.version), enabled: false }];
  if (state.platform !== 'win32') template.push({ label: TRAY_LABELS.open, click: () => actions.open() });
  template.push(
    ...updateMenuItems(state.update || EMPTY_UPDATE_VIEW, {
      installUpdate: () => actions.installUpdate && actions.installUpdate(),
      openReleases: () => actions.openReleases && actions.openReleases(),
    }),
    { type: 'separator' },
    {
      label: TRAY_LABELS.autostart,
      type: 'checkbox',
      checked: state.autostart,
      enabled: state.canAutostart,
      click: (/** @type {{ checked: boolean }} */ item) => actions.toggleAutostart(item.checked),
    },
    {
      label: TRAY_LABELS.pin,
      type: 'checkbox',
      checked: state.pinned,
      click: (/** @type {{ checked: boolean }} */ item) => actions.togglePin(item.checked),
    },
    {
      label: TRAY_LABELS.light,
      type: 'checkbox',
      checked: state.theme === 'light',
      click: (/** @type {{ checked: boolean }} */ item) => actions.setTheme(item.checked ? 'light' : 'dark'),
    },
    {
      label: TRAY_LABELS.opacity,
      submenu: OPACITY_STEPS.map((/** @type {number} */ step) => ({
        label: opacityLabel(step),
        type: 'radio',
        checked: state.opacity === step,
        click: () => actions.setOpacity(step),
      })),
    },
    { label: TRAY_LABELS.resetPosition, enabled: state.hasSavedBounds, click: () => actions.resetPosition() },
    { type: 'separator' },
    { label: TRAY_LABELS.web, click: () => actions.openWeb() },
    { label: TRAY_LABELS.feedback, click: () => actions.openFeedback() },
    { type: 'separator' },
    { label: TRAY_LABELS.quit, click: () => actions.quit() },
  );
  return template;
}

/**
 * 템플릿의 라벨 목록. 구분선은 '-'
 * @param {Array<Record<string, unknown>>} template
 * @returns {string[]}
 */
function menuLabels(template) {
  return template.map((item) => (item.type === 'separator' ? '-' : String(item.label)));
}

module.exports = { APP_LABEL, TRAY_LABELS, titleLabel, opacityLabel, buildTrayMenuTemplate, menuLabels };
