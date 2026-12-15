'use strict';
// electron-builder afterPack 훅. 실행 파일에 fuse 를 굽고(값은 lib/packConfig.cjs 의 FUSE_FLAGS), macOS 는 ad-hoc 서명을 다시 함
// fuse 를 바꾸면 macOS 서명이 깨지므로 서명은 fuse 뒤에 함

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { FUSE_FLAGS } = require('../lib/packConfig.cjs');

/** @param {import('app-builder-lib').AfterPackContext} context */
module.exports = async function afterPack(context) {
  // @electron/fuses 는 ESM 이라 import 로 읽음
  const { FuseVersion, FuseV1Options } = await import('@electron/fuses');
  await context.packager.addElectronFuses(context, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: FUSE_FLAGS.runAsNode,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: FUSE_FLAGS.enableNodeOptionsEnvironmentVariable,
    [FuseV1Options.EnableNodeCliInspectArguments]: FUSE_FLAGS.enableNodeCliInspectArguments,
    [FuseV1Options.OnlyLoadAppFromAsar]: FUSE_FLAGS.onlyLoadAppFromAsar,
  });
  if (context.electronPlatformName === 'darwin') {
    const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
    execFileSync('codesign', ['--deep', '--force', '-s', '-', app], { stdio: 'inherit' });
  }
};
