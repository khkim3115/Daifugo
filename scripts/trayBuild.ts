// 트레이 앱 빌드 도구. 웹 설정(vite.config.ts)과 트레이 설정(vite.tray.config.ts)이 함께 씀
// - CSP 는 한 원본임: buildTrayCsp 가 만든 문자열을 tray.html 의 meta 와 tray-build.json(앱의 응답 헤더)에 그대로 씀
// - 빌드 분리 가드는 양방향임: 트레이 빌드에 웹 전용 모듈(앱 셸, PWA)이, 웹 빌드에 트레이 모듈이 들어오면 빌드가 실패함.
//   판정은 문자열만 보는 순수 함수라 Windows 경로도 리눅스 CI 에서 같은 답을 냄
// 최상위 부작용 없음(desktop 쪽 시험이 buildTrayCsp 를 import 해도 안전)

import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, Rollup } from 'vite';

const TRAY_HTML = 'tray.html';
const TRAY_BUILD_JSON = 'tray-build.json';
const CHARSET_META = '<meta charset="UTF-8" />';
// AI 모듈 워커의 진입 청크(Vite 워커 하위 빌드 산출물)
const AI_WORKER_RE = /^assets\/ai\.worker-[\w-]+\.js$/;
// vite-plugin-pwa 가상 모듈 id 두 형태: 'virtual:pwa-*' 와 '/@vite-plugin-pwa/*'
const PWA_VIRTUAL_RE = /^(?:virtual:pwa-|\/@vite-plugin-pwa\/)/i;
// 트레이 출력에 있으면 안 되는 웹(PWA) 산출물. 이름이 workbox- 로 시작하는 파일도 같음
const WEB_OUTPUT_FILES = new Set(['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);

/** import.meta.url 이 가리키는 파일의 폴더. 두 Vite 설정이 가드 루트로 씀 */
export function repoRoot(importMetaUrl: string): string {
  return fileURLToPath(new URL('.', importMetaUrl));
}

// CSP

export interface TrayCsp {
  /** 문서 meta 판 */
  meta: string;
  /** 응답 헤더 판. meta + frame-ancestors (meta 안의 frame-ancestors 는 무시됨) */
  header: string;
  /** connect-src 에 넣은 Supabase 출처. 값이 없으면 null */
  supabaseOrigin: string | null;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);
const HOSTNAME_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/;

// VITE_SUPABASE_URL 에서 connect-src 에 넣을 두 출처를 만듦. 정책 문자열에 그대로 들어가므로 좁게 받음
// - https 만 받음. http 는 localhost, 127.0.0.1 만
// - 사용자 정보는 받지 않고 호스트는 [a-z0-9.-] 만 받음(; 나 , 로 지시문을 끼우는 것을 막음)
// - 출처는 프로토콜과 URL.host 로 새로 만듦. 경로, 쿼리는 버림
// 값 자체는 오류 문구에 넣지 않음(사용자 정보가 빌드 로그에 남지 않게)
function supabaseOrigins(value: string): { http: string; ws: string } {
  const fail = (why: string): never => {
    throw new Error(`VITE_SUPABASE_URL 이 잘못됨: ${why}`);
  };
  if (/[^\x21-\x7e]/.test(value)) fail('공백, 제어 문자, ASCII 밖 글자가 있음');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail('URL 이 아님');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') fail(`https 여야 함(${url.protocol})`);
  if (url.username || url.password) fail('사용자 정보를 넣을 수 없음');
  if (!HOSTNAME_RE.test(url.hostname)) fail('호스트는 영문 소문자, 숫자, 점, 하이픈만 가능');
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) fail('http 는 localhost, 127.0.0.1 만 가능');
  const ws = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return { http: `${url.protocol}//${url.host}`, ws: `${ws}//${url.host}` };
}

/** 트레이 CSP. 지시문 순서와 구분자는 고정(설계 2절). Supabase 값이 있으면 connect-src 에 https, wss 출처를 둘 다 적음 */
export function buildTrayCsp(supabaseUrl: string | undefined): TrayCsp {
  const origins = supabaseUrl ? supabaseOrigins(supabaseUrl) : null;
  const connect = origins ? `'self' ${origins.http} ${origins.ws}` : "'self'";
  const meta = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "worker-src 'self'",
    "manifest-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  return { meta, header: `${meta}; frame-ancestors 'none'`, supabaseOrigin: origins ? origins.http : null };
}

/** dist-tray/tray-build.json. 앱 main 이 읽어 검증함 */
export interface TrayBuildInfo {
  csp: { meta: string; header: string };
  supabaseOrigin: string | null;
  /** AI 워커 스크립트의 출력 경로(assets/ai.worker-*.js) */
  workerScript: string | null;
  builtAt: string;
}

function cspMetaTag(meta: string): string {
  return `<meta http-equiv="Content-Security-Policy" content="${meta}" />`;
}

/** `<meta charset="UTF-8" />` 바로 뒤에 CSP meta 를 넣음. 문자열 치환이라 속성 escape 가 없으므로 글자를 먼저 봄 */
export function injectCspMeta(html: string, meta: string): string {
  if (/["&<>\r\n\0]/.test(meta)) throw new Error('CSP 정책에 속성 값을 깨는 글자가 있음');
  const at = html.indexOf(CHARSET_META);
  if (at === -1) throw new Error(`트레이 HTML 에 ${CHARSET_META} 가 없음`);
  const end = at + CHARSET_META.length;
  const lineStart = html.lastIndexOf('\n', at) + 1;
  const indent = /^[ \t]*$/.test(html.slice(lineStart, at)) ? html.slice(lineStart, at) : '';
  return `${html.slice(0, end)}\n${indent}${cspMetaTag(meta)}${html.slice(end)}`;
}

function cspMetaFollowsCharset(html: string, meta: string): boolean {
  const at = html.indexOf(CHARSET_META);
  return at !== -1 && html.slice(at + CHARSET_META.length).trimStart().startsWith(cspMetaTag(meta));
}

// 빌드 분리 가드

/** 트레이 빌드에 들어오면 안 되는 모듈(앱 셸, PWA 의존). PWA 가상 모듈은 따로 봄 */
export const WEB_ONLY_MODULES: readonly string[] = Object.freeze([
  'src/main.tsx',
  'src/ui/App.tsx',
  'src/ui/PwaStatus.tsx',
  'src/ui/InstallButton.tsx',
  'src/ui/TrayDownload.tsx',
]);
const WEB_ONLY_LOWER = new Set(WEB_ONLY_MODULES.map((file) => file.toLowerCase()));

// '\0' 접두와 쿼리(?worker, ?url 등)를 뗀 id
function cleanId(id: string): string {
  const bare = id.startsWith('\0') ? id.slice(1) : id;
  const query = bare.indexOf('?');
  return query === -1 ? bare : bare.slice(0, query);
}

// 모듈 id 를 저장소 상대 POSIX 경로로 바꿈. 루트 밖이면 null. 문자열만 봄(파일 시스템에 묻지 않음).
// '\' 를 '/' 로 바꾸고 대소문자를 가리지 않음(win32 와 같은 판정을 리눅스 CI 에서도 냄).
// 접두 다음 글자가 '/' 여야 함. 상대 부분의 '#...' 는 뗌(Vite 가 id 에 남김)
function toRepoPath(id: string, root: string): string | null {
  const file = cleanId(id).replace(/\\/g, '/');
  const base = root.replace(/\\/g, '/').replace(/\/+$/, '');
  if (file.length <= base.length + 1 || file[base.length] !== '/') return null;
  if (file.slice(0, base.length).toLowerCase() !== base.toLowerCase()) return null;
  const path = file.slice(base.length + 1).replace(/#.*$/, '');
  return path === '' ? null : path;
}

export function isWebOnlyModule(id: string, root: string): boolean {
  if (PWA_VIRTUAL_RE.test(cleanId(id))) return true;
  const path = toRepoPath(id, root);
  return path !== null && WEB_ONLY_LOWER.has(path.toLowerCase());
}

/** tray.html, src/tray/**. 'tray' 부분 문자열이 아니라 경로로 봄(HandTray 는 트레이 모듈이 아님) */
export function isTrayModule(id: string, root: string): boolean {
  const path = toRepoPath(id, root)?.toLowerCase();
  return path !== undefined && (path === TRAY_HTML || path.startsWith('src/tray/'));
}

function shownId(id: string, root: string): string {
  return toRepoPath(id, root) ?? cleanId(id);
}

// 두 가드는 load 훅에서 봄. load 는 리졸브가 끝난 최종 id 를 받아 import 를 어떻게 적었든 실제 파일로 판정함.
// enforce 'pre' 라 Vite 핵심 로더(vite:worker, asset)보다 먼저 돎. 검사 뒤에는 null 을 돌려 로딩을 Vite 에 맡김

/** 트레이 빌드 가드. plugins 와 worker.plugins(함수형) 둘 다에 넣음(plugins 는 워커 하위 빌드를 못 봄) */
export function trayGuard(root: string): Plugin {
  return {
    name: 'df-tray-guard',
    enforce: 'pre',
    load(id) {
      if (isWebOnlyModule(id, root)) {
        this.error(`트레이 빌드에 웹 전용 모듈이 들어옴: ${shownId(id, root)}`);
      }
      return null;
    },
  };
}

/** 웹 빌드 가드. 빌드에서만 켬(dev 에서 켜면 /tray.html 개발 흐름이 깨짐). plugins 와 worker.plugins 에 넣음 */
export function webGuard(root: string): Plugin {
  return {
    name: 'df-web-guard',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      if (isTrayModule(id, root)) this.error(`웹 빌드에 트레이 모듈이 들어옴: ${shownId(id, root)}`);
      return null;
    },
    writeBundle(_options, bundle) {
      if (Object.keys(bundle).some((fileName) => fileName.toLowerCase() === TRAY_HTML)) {
        this.error(`웹 빌드 출력에 ${TRAY_HTML} 이 있음. 트레이는 트레이 설정으로 따로 빌드함`);
      }
    },
  };
}

// 트레이 CSP, 빌드 정보, 출력 검사

// 출력 검사: 문제마다 한 줄을 돌려줌
function trayOutputProblems(bundle: Rollup.OutputBundle, meta: string): string[] {
  const problems: string[] = [];
  let workers = 0;
  for (const fileName of Object.keys(bundle)) {
    const name = fileName.slice(fileName.lastIndexOf('/') + 1);
    if (WEB_OUTPUT_FILES.has(name) || name.startsWith('workbox-')) problems.push(`웹(PWA) 산출물 ${fileName} 이 있음`);
    if (AI_WORKER_RE.test(fileName)) workers += 1;
  }
  if (workers !== 1) problems.push(`AI 워커 스크립트가 ${workers}개임(하나여야 함)`);
  const entry = bundle[TRAY_HTML];
  if (entry?.type !== 'asset') return [...problems, `${TRAY_HTML} 이 없음`];
  const html = typeof entry.source === 'string' ? entry.source : new TextDecoder().decode(entry.source);
  if (!cspMetaFollowsCharset(html, meta)) problems.push(`${TRAY_HTML} 의 ${CHARSET_META} 바로 뒤에 CSP meta 가 없음`);
  if (/<link\b[^>]*\brel\s*=\s*["']?[^"'>]*\bmanifest\b/i.test(html)) problems.push(`${TRAY_HTML} 에 manifest 링크가 있음`);
  if (/<script\b(?![^>]*\bsrc\s*=)/i.test(html)) problems.push(`${TRAY_HTML} 에 인라인 script 가 있음`);
  if (/<style\b/i.test(html)) problems.push(`${TRAY_HTML} 에 인라인 style 이 있음`);
  return problems;
}

// 출력 폴더(Vite 와 같은 규칙): rollupOptions.output 에 dir 이 있으면 그것, 없으면 build.outDir
function outputDirs(root: string, build: { outDir: string; rollupOptions: Rollup.RollupOptions }): string[] {
  const output = build.rollupOptions.output;
  if (!output) return [resolve(root, build.outDir)];
  return (Array.isArray(output) ? output : [output]).map(({ dir }) => resolve(root, dir ?? build.outDir));
}

// <dir>/tray-build.json 만 지움(없으면 그만). 못 지우면 이유 한 줄을 돌려줌
function removeBuildInfo(dir: string): string | null {
  const file = join(dir, TRAY_BUILD_JSON);
  try {
    rmSync(file, { force: true });
    return null;
  } catch (error) {
    return `${file} 를 지우지 못함(${error instanceof Error ? error.message : String(error)}). 남으면 앱이 그 빌드를 엶`;
  }
}

/**
 * 트레이 CSP 플러그인(빌드에서만). 트레이 설정의 plugins 에만 넣음(워커 하위 빌드마다 돌면 안 됨)
 * 실패한 build:tray 는 실행할 수 있는 빌드를 남기지 않음(앱이 보는 tray-build.json 이 outDir 에 없음)
 * - configResolved: 값만 읽음(루트, 출력 폴더, VITE_SUPABASE_URL)
 * - buildStart: 지난 tray-build.json 을 지우고 정책을 만듦. 잘못된 값은 번들링 전에 여기서 멈춤
 * - transformIndexHtml: charset 바로 뒤에 meta
 * - generateBundle: tray-build.json 을 내보냄(AI 워커 청크는 이때 이미 bundle 에 있음)
 * - writeBundle: 출력 검사. 걸리면 방금 쓴 tray-build.json 을 지우고 실패시킴
 */
export function trayCsp(): Plugin {
  let csp: TrayCsp | null = null;
  let supabaseUrl: string | undefined;
  let outDirs: string[] = [];
  const policy = (): TrayCsp => {
    if (!csp) throw new Error('df-tray-csp: buildStart 전에 불림');
    return csp;
  };
  return {
    name: 'df-tray-csp',
    apply: 'build',
    configResolved(config) {
      supabaseUrl = config.env.VITE_SUPABASE_URL as string | undefined;
      outDirs = outputDirs(config.root, config.build);
    },
    buildStart() {
      const failed = outDirs.map(removeBuildInfo).filter((problem) => problem !== null);
      if (failed.length > 0) this.error(`지난 빌드를 치우지 못함\n${failed.map((problem) => `- ${problem}`).join('\n')}`);
      csp = buildTrayCsp(supabaseUrl);
    },
    transformIndexHtml(html) {
      return injectCspMeta(html, policy().meta);
    },
    generateBundle(_options, bundle) {
      const workers = Object.keys(bundle).filter((fileName) => AI_WORKER_RE.test(fileName));
      const { meta, header, supabaseOrigin } = policy();
      const info: TrayBuildInfo = {
        csp: { meta, header },
        supabaseOrigin,
        workerScript: workers.length === 1 ? workers[0] : null,
        builtAt: new Date().toISOString(),
      };
      this.emitFile({ type: 'asset', fileName: TRAY_BUILD_JSON, source: `${JSON.stringify(info, null, 2)}\n` });
    },
    writeBundle(options, bundle) {
      const problems = trayOutputProblems(bundle, policy().meta);
      if (problems.length === 0) return;
      // 걸린 빌드는 이미 디스크에 있음. 그 tray-build.json 을 지워 앱이 열지 않게 함
      for (const dir of options.dir ? [options.dir] : outDirs) {
        const failed = removeBuildInfo(dir);
        if (failed !== null) problems.push(failed);
      }
      this.error(`트레이 출력 검사 실패\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
    },
  };
}
