'use strict';
// 시스템 브라우저로 여는 외부 주소 허용 목록과 트레이 앱이 쓰는 외부 주소 상수
// - https 만, 사용자 정보와 포트 없음. khkim3115.github.io 는 경로 무관, github.com 은 이 저장소(/khkim3115/Daifugo 와 그 아래)만
// - 여는 값은 입력 문자열이 아니라 파서가 만든 href 임
// electron 을 require 하지 않음

const HUB_HOST = 'khkim3115.github.io';
const GITHUB_HOST = 'github.com';
const REPO_PATH = '/khkim3115/Daifugo';

/** 시스템 브라우저로 열어도 되는 주소면 정규화한 href, 아니면 null */
function externalHref(url) {
  if (typeof url !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username !== '' || parsed.password !== '' || parsed.port !== '') return null;
  if (parsed.host === HUB_HOST) return parsed.href;
  // '/khkim3115/DaifugoX' 는 저장소가 아님. 점 세그먼트는 파서가 이미 접음
  if (parsed.host === GITHUB_HOST && (parsed.pathname === REPO_PATH || parsed.pathname.startsWith(`${REPO_PATH}/`))) {
    return parsed.href;
  }
  return null;
}

// 트레이 메뉴 '웹에서 열기'
const WEB_URL = 'https://khkim3115.github.io/Daifugo/';
// 트레이 메뉴 '의견 보내기'(이슈 양식 없음)
const FEEDBACK_URL = 'https://github.com/khkim3115/Daifugo/issues/new';

module.exports = { externalHref, WEB_URL, FEEDBACK_URL };
