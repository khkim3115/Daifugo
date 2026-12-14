'use strict';
// 권한, 다운로드, 클라이언트 인증서. Electron 은 처리기가 없으면 권한을 모두 허락하고 다운로드를 받으므로
// 허용은 목록으로, 나머지는 거부로 둠. 허용은 app://daifugo 의 clipboard-sanitized-write 뿐임
// - request 처리기는 details.requestingUrl(전체 URL), check 처리기는 requestingOrigin(끝에 '/' 가 붙을 수 있음)을 줌
// - app 은 비표준 스킴이라 URL.origin 이 'null' 일 수 있으므로 문자열로 비교함(isAppUrl)
// electron 을 require 하지 않음

const { isAppUrl } = require('./appProtocol.cjs');

// 앱이 쓸 수 있는 권한. 알림은 쓰지 않음
const ALLOWED_PERMISSIONS = Object.freeze(['clipboard-sanitized-write']);

/** 허용 목록의 권한이고 요청자가 app://daifugo 일 때만 true. 요청자 값이 없거나 하나라도 앱이 아니면 false */
function isPermissionAllowed({ permission, requestingUrl, requestingOrigin }) {
  if (typeof permission !== 'string' || !ALLOWED_PERMISSIONS.includes(permission)) return false;
  const claims = [];
  if (requestingUrl !== undefined) claims.push(requestingUrl);
  if (requestingOrigin !== undefined) claims.push(requestingOrigin);
  return claims.length > 0 && claims.every((claim) => typeof claim === 'string' && isAppUrl(claim));
}

/** session 'will-download' 처리기. 트레이는 내려받지 않음 */
function denyDownload(event) {
  event.preventDefault();
}

/** app 'select-client-certificate' 처리기. 인증서 없이 진행(결정이 callback 보다 먼저) */
function selectNoCertificate(event, webContents, url, list, callback) {
  event.preventDefault();
  if (typeof callback === 'function') callback();
}

module.exports = { ALLOWED_PERMISSIONS, isPermissionAllowed, denyDownload, selectNoCertificate };
