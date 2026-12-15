'use strict';
// 패키징 값과 확인. electron-builder 훅(scripts/before-pack.cjs, after-pack.cjs)이 씀
// electron, @electron/* 를 require 하지 않음

const path = require('node:path');
const { parseTrayBuild } = require('./trayBuildInfo.cjs');

const ENTRY_FILE = 'tray.html';
const TRAY_BUILD_FILE = 'tray-build.json';

// afterPack 이 실행 파일에 굽는 fuse 값. Node 로 돌기, NODE_OPTIONS, inspect 인자는 끄고 앱은 asar 에서만 읽음
const FUSE_FLAGS = Object.freeze({
  runAsNode: false,
  enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false,
  onlyLoadAppFromAsar: true,
});

/**
 * 패키지에 담을 렌더러 폴더(dist-tray) 확인. tray.html 과 검증을 통과하는 tray-build.json 이 있어야 함
 * @param {string} dir
 * @param {{ existsSync: (p: string) => boolean, readFileSync: (p: string, enc: 'utf8') => string }} [fs]
 * @returns {string[]} 오류 목록. 비었으면 정상
 */
function checkRendererDir(dir, fs = require('node:fs')) {
  /** @type {string[]} */
  const errors = [];
  if (!fs.existsSync(path.join(dir, ENTRY_FILE))) errors.push(`${ENTRY_FILE} 없음 (${dir})`);
  const buildFile = path.join(dir, TRAY_BUILD_FILE);
  let text = null;
  try {
    text = fs.readFileSync(buildFile, 'utf8');
  } catch {
    errors.push(`${TRAY_BUILD_FILE} 없음 (${buildFile})`);
  }
  if (text !== null) {
    const parsed = parseTrayBuild(text);
    if (!parsed.ok) errors.push(`${TRAY_BUILD_FILE}: ${parsed.error} (${buildFile})`);
  }
  return errors;
}

module.exports = { FUSE_FLAGS, checkRendererDir };
