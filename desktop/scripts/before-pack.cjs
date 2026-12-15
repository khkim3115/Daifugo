'use strict';
// electron-builder beforePack 훅. 패키지에 담을 트레이 빌드(../dist-tray)를 확인하고 틀리면 패키징을 멈춤
// 확인 규칙은 lib/packConfig.cjs 의 checkRendererDir(tray.html, tray-build.json 검증)

const path = require('node:path');
const { checkRendererDir } = require('../lib/packConfig.cjs');

const RENDERER_DIR = path.resolve(__dirname, '..', '..', 'dist-tray');

/** @param {unknown} _context */
module.exports = async function beforePack(_context) {
  const errors = checkRendererDir(RENDERER_DIR);
  if (errors.length > 0) {
    throw new Error(`트레이 빌드 확인 실패. 저장소 루트에서 npm run build:tray 를 먼저 실행함\n- ${errors.join('\n- ')}`);
  }
};
