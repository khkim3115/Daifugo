'use strict';
// 탐색, 새 창, webview 가드. main.js 가 모든 webContents 에 검
// 규칙: app://daifugo 밖으로 가는 탐색은 막고, 허용 목록(links.cjs) 주소만 시스템 브라우저로 엶. 새 창과 webview 는 늘 막음
// - 막는 결정(preventDefault, deny)을 먼저 내고 그 뒤에 record, open 을 부름. 콜백이 던져도 차단은 이미 걸려 있고
//   던진 오류는 다음 tick 에 다시 던져 묻히지 않게 함
// electron 을 require 하지 않음

const { isAppUrl } = require('./appProtocol.cjs');
const { externalHref } = require('./links.cjs');

// 콜백 호출. 던지면 다음 tick 에 다시 던짐
function settle(callback, arg) {
  try {
    callback(arg);
  } catch (err) {
    setImmediate(() => {
      throw err;
    });
  }
}

/** 탐색 가드 한 벌. 처리기는 this 를 쓰지 않음 */
function createNavigationGuards({ open, record }) {
  const note = (entry) => {
    if (typeof record === 'function') settle(record, entry);
  };

  // will-frame-navigate, will-redirect 처리기. url 은 위치 인자(옛 will-navigate 꼴)가 있으면 그것, 없으면 details 이벤트의 event.url
  function willNavigate(event, url) {
    let target = '';
    if (typeof url === 'string') target = url;
    else if (event && typeof event.url === 'string') target = event.url;
    if (isAppUrl(target)) {
      note({ kind: 'navigate', url: target, opened: false });
      return;
    }
    event.preventDefault();
    const href = externalHref(target);
    note({ kind: 'navigate', url: target, opened: href !== null });
    if (href !== null) settle(open, href);
  }

  // setWindowOpenHandler 처리기. 새 창은 늘 deny(앱 주소도)
  function windowOpen(details) {
    const target = details && typeof details.url === 'string' ? details.url : '';
    const href = externalHref(target);
    note({ kind: 'window-open', url: target, opened: href !== null });
    if (href !== null) settle(open, href);
    return { action: 'deny' };
  }

  // will-attach-webview 처리기. webview 는 쓰지 않으므로 늘 막음
  function willAttachWebview(event) {
    event.preventDefault();
  }

  return { willNavigate, windowOpen, willAttachWebview };
}

module.exports = { createNavigationGuards };
