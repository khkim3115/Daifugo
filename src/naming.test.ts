// 표기 가드. 이 게임은 트럼프로 하는 '대부호'로만 소개함. 같은 계열 상용 카드 게임 이름(한, 영, 일)이
// 코드, 문서, 화면 문구에 들어가지 않게 막음. 금칙어는 조각을 이어 만들어 이 파일 자체에는 원문이 없음
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// 한글, 일본어 조각은 포함 여부로, 영문은 단어 경계로 찾음
const BANNED_TEXT = ['달' + '무티', 'ダル' + 'ムティ', '티' + '츄', 'ティ' + 'チュー', '해' + '기스', '갱 오브' + ' 포'];
const BANNED_WORDS = [
  new RegExp('\\b' + 'dal' + 'muti' + '\\b', 'i'),
  new RegExp('\\b' + 'ti' + 'chu' + '\\b', 'i'),
  new RegExp('\\b' + 'hag' + 'gis' + '\\b', 'i'),
  new RegExp('\\b' + 'gang of' + ' four' + '\\b', 'i'),
];

// 소스가 아닌 폴더(빌드 산출물, 에이전트 작업 기록 등)는 건너뜀
const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-tray', 'release', 'smoke-out', '.git', '.tmp', '.claude', '.superpowers']);
const TEXT = /\.(ts|tsx|js|mjs|cjs|css|html|md|json|sql|yml|yaml|svg|nsh)$/;

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name === 'package-lock.json') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (TEXT.test(name)) out.push(p);
  }
  return out;
}

describe('표기 가드', () => {
  it('저장소 어디에도 다른 상용 카드 게임 이름이 없음', () => {
    const hits: string[] = [];
    for (const file of walk(ROOT, [])) {
      const text = readFileSync(file, 'utf8');
      for (const w of BANNED_TEXT) if (text.includes(w)) hits.push(`${relative(ROOT, file)}: ${w}`);
      for (const r of BANNED_WORDS) if (r.test(text)) hits.push(`${relative(ROOT, file)}: ${r.source}`);
    }
    expect(hits).toEqual([]);
  });

  it('가드가 실제로 걸림', () => {
    expect(BANNED_WORDS[0].test('The ' + 'Dal' + 'muti')).toBe(true);
    expect(BANNED_WORDS[0].test('dalmutian')).toBe(false);
  });
});
