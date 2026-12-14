'use strict';
// IPC 발신자 검증. 트레이 창의 메인 프레임에서 온 메시지만 믿음
// - 읽다가 던져도 거부 쪽으로 감. isTrustedSender 는 던지지 않음
// - 모든 IPC 처리기는 createGuardedIpc 의 on, handle 로만 등록함
// electron 을 require 하지 않음

const { APP_ORIGIN } = require('./appProtocol.cjs');

const APP_PREFIX = `${APP_ORIGIN}/`;

/** 이 메시지의 보낸 이를 믿는지. senderFrame 은 한 번만 읽음 */
function isTrustedSender(event, trusted) {
  try {
    const frame = event.senderFrame;
    if (!frame || !trusted) return false;
    if (event.sender !== trusted) return false;
    if (frame !== trusted.mainFrame) return false;
    return typeof frame.url === 'string' && frame.url.startsWith(APP_PREFIX);
  } catch {
    return false;
  }
}

/** ipcMain 위에 발신자 검증을 얹은 등록 창구. 신뢰 창은 메시지마다 getTrusted() 로 다시 물음 */
function createGuardedIpc(ipcMain, getTrusted) {
  const isTrusted = (event) => {
    try {
      return isTrustedSender(event, getTrusted());
    } catch {
      return false;
    }
  };
  return {
    handle(channel, handler) {
      ipcMain.handle(channel, (event, ...args) => {
        // 던지면 렌더러의 invoke 가 거부됨
        if (!isTrusted(event)) throw new Error('허용되지 않은 IPC 발신자');
        return handler(event, ...args);
      });
    },
    on(channel, handler) {
      ipcMain.on(channel, (event, ...args) => {
        // 조용히 버림(던지면 메인 프로세스 예외가 됨)
        if (!isTrusted(event)) return;
        handler(event, ...args);
      });
    },
  };
}

module.exports = { isTrustedSender, createGuardedIpc };
