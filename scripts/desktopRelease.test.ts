// .github/workflows/desktop-release.yml 글자 시험. 실제 동작은 작업 브랜치 push 때의 CI 드라이런이 봄
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FILE = new URL('../.github/workflows/desktop-release.yml', import.meta.url);
const TEXT = existsSync(FILE) ? readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n') : '';
const JOBS = TEXT.slice(TEXT.indexOf('\njobs:\n') + 1);

// 릴리스에 올리는 네 파일(electron-builder artifactName 과 업데이트 메타데이터)
const WIN_ASSETS = ['Daifugo-Tray-Setup.exe', 'Daifugo-Tray-Setup.exe.blockmap', 'latest.yml'];
const MAC_ASSET = 'Daifugo-Tray.dmg';
const TRAY_TAG_IF = "startsWith(github.event.release.tag_name, 'tray-v')";

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

// jobs 아래 잡 하나의 글자(다음 잡 앞까지)
function jobBlock(name: string): string {
  const start = JOBS.indexOf(`\n  ${name}:\n`);
  if (start === -1) return '';
  const rest = JOBS.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 2);
}

describe('트레이 앱 릴리스 워크플로', () => {
  it('파일이 있고 windows, mac, publish 잡이 있음', () => {
    expect(TEXT.length).toBeGreaterThan(0);
    for (const job of ['windows', 'mac', 'publish']) expect(jobBlock(job)).not.toBe('');
  });

  it('패키징은 dist 스크립트로만 하고 업로드 플래그를 직접 쓰지 않음', () => {
    expect(TEXT).toContain('CSC_IDENTITY_AUTO_DISCOVERY');
    expect(TEXT).not.toContain('--publish');
    expect(TEXT).not.toContain('electron-builder');
    expect(jobBlock('windows')).toContain('npm --prefix desktop run dist -- --win');
    expect(jobBlock('mac')).toContain('npm --prefix desktop run dist -- --mac');
  });

  it('릴리스 이벤트는 tray-v 태그만 받음', () => {
    for (const job of ['windows', 'mac', 'publish']) expect(jobBlock(job)).toContain(TRAY_TAG_IF);
    expect(jobBlock('publish')).toContain("if: github.event_name == 'release' && " + TRAY_TAG_IF);
  });

  it('windows 잡은 패키지 앱 스모크를 돌리고 올릴 파일 이름을 확인함', () => {
    const win = jobBlock('windows');
    expect(win).toContain('npm --prefix desktop run smoke -- --exe=release/win-unpacked/Daifugo.exe');
    for (const name of WIN_ASSETS) expect(win).toContain(`desktop/release/${name}`);
    expect(jobBlock('mac')).toContain(`desktop/release/${MAC_ASSET}`);
  });

  it('쓰기 권한은 publish 잡에만 한 번', () => {
    expect(TEXT).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(count(TEXT, 'contents: write')).toBe(1);
    expect(jobBlock('publish')).toContain('contents: write');
  });

  it('publish 잡은 네 파일을 --clobber 로 그 릴리스에 올림', () => {
    const pub = jobBlock('publish');
    expect(pub).toContain('gh release upload "$TAG"');
    expect(pub).toContain('--clobber');
    expect(pub).toContain('--repo ${{ github.repository }}');
    expect(pub).toContain('GH_TOKEN: ${{ github.token }}');
    expect(pub).toContain('needs: [windows, mac]');
    for (const name of [...WIN_ASSETS, MAC_ASSET]) expect(pub).toContain(name);
  });

  it('checkout, setup-node, upload-artifact, download-artifact 는 모두 @v7', () => {
    const uses = [...TEXT.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    for (const action of ['checkout', 'setup-node', 'upload-artifact', 'download-artifact']) {
      const refs = uses.filter((u) => u.startsWith(`actions/${action}@`));
      expect(refs.length, action).toBeGreaterThan(0);
      expect(refs, action).toEqual(refs.map(() => `actions/${action}@v7`));
    }
  });

  it('릴리스 Supabase 값은 repo Variables 에서 읽고 secrets 를 쓰지 않음', () => {
    expect(TEXT).toContain('vars.VITE_SUPABASE_URL');
    expect(TEXT).toContain('vars.VITE_SUPABASE_ANON_KEY');
    expect(TEXT).not.toContain('secrets.');
  });
});
