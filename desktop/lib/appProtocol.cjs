'use strict';
// app://daifugo 요청 판정(순수 부분). electron 을 require 하지 않음
// - 요청은 문자열로만 봄. WHATWG URL 은 '..' 를 접으므로 쿼리, 해시만 뗀 원래 경로를 한 번 디코딩해 세그먼트를 직접 검사함
// - 마지막 판정은 색인 조회뿐임(색인에 없으면 모두 404)

const fs = require('node:fs');
const path = require('node:path');

const APP_SCHEME = 'app';
const APP_HOST = 'daifugo';
// 앱 출처(동결 계약)
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const ENTRY_FILE = 'tray.html';
const ENTRY_URL = `${APP_ORIGIN}/${ENTRY_FILE}`;
// 빌드 정보 파일(main 만 읽고 렌더러에는 내주지 않음)
const TRAY_BUILD_FILE = 'tray-build.json';

// 스킴 특권(corsEnabled, stream, bypassCSP 는 넣지 않음)
const SCHEME_PRIVILEGES = Object.freeze({ standard: true, secure: true, supportFetchAPI: true });

// 확장자별 Content-Type. 표 밖 확장자는 색인에 넣지 않음
const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
});

const NOT_FOUND = Object.freeze({ status: 404 });
const METHOD_NOT_ALLOWED = Object.freeze({ status: 405 });
const METHODS = new Set(['GET', 'HEAD']);
const APP_URL_RE = new RegExp(`^${APP_SCHEME}://${APP_HOST}(?:[/?#]|$)`);

/** 출처가 정확히 app://daifugo 이고 뒤가 끝, '/', '?', '#' 인지 */
function isAppUrl(url) {
  return typeof url === 'string' && APP_URL_RE.test(url);
}

// 색인 키의 Content-Type. 확장자 없음, 점으로 시작하는 이름, 표 밖 확장자는 null
function contentTypeOf(key) {
  const name = key.slice(key.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  const ext = name.slice(dot).toLowerCase();
  return Object.hasOwn(MIME, ext) ? MIME[ext] : null;
}

/** 루트를 훑어 색인을 만듦. 일반 파일만 넣고(링크, 정션 제외) tray-build.json 과 표 밖 확장자는 뺌 */
function buildFileIndex(root) {
  const base = path.resolve(root);
  const index = new Map();
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const key = path.relative(base, full).split(path.sep).join('/');
        const contentType = contentTypeOf(key);
        if (key === TRAY_BUILD_FILE || contentType === null) continue;
        index.set(key, { filePath: full, contentType });
      }
    }
  };
  walk(base);
  return index;
}

// 빈 칸, '.', '..', '\', ':', NUL 이 든 세그먼트 거부
function isRejectedSegment(segment) {
  return segment === '' || segment === '.' || segment === '..' || /[\\:\0]/.test(segment);
}

/** 요청 판정. 200(파일), 404, 405 중 하나를 돌려주며 throw 하지 않음 */
function resolveAppRequest(req, index) {
  const { url, method } = req;
  if (!isAppUrl(url)) return NOT_FOUND;
  if (!METHODS.has(method)) return METHOD_NOT_ALLOWED;
  const rest = url.slice(APP_ORIGIN.length);
  const cut = rest.search(/[?#]/);
  const rawPath = cut === -1 ? rest : rest.slice(0, cut);
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return NOT_FOUND;
  }
  const rel = decoded.slice(1);
  // 루트('/')는 진입으로 바꾸지 않고 404(진입은 /tray.html 로만)
  if (rel.split('/').some(isRejectedSegment)) return NOT_FOUND;
  const hit = index.get(rel);
  if (hit === undefined) return NOT_FOUND;
  return { status: 200, filePath: hit.filePath, contentType: hit.contentType };
}

module.exports = {
  APP_SCHEME,
  APP_HOST,
  APP_ORIGIN,
  ENTRY_FILE,
  ENTRY_URL,
  TRAY_BUILD_FILE,
  SCHEME_PRIVILEGES,
  MIME,
  isAppUrl,
  buildFileIndex,
  resolveAppRequest,
};
