// 스모크 판정 시험(런처가 result.json 과 실행 결과로 내리는 판정, 스모크 네트워크 가드의 로컬 요청 판정)
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { REQUIRED_CHECKS, judgeSmoke, isLocalRequest } = require('./smokeResult.cjs');

const NONCE = '0123456789abcdef0123456789abcdef';
type Check = { name: string; ok: boolean; detail: string };

function allOk(): Check[] {
  return (REQUIRED_CHECKS as string[]).map((name) => ({ name, ok: true, detail: 'ok' }));
}
function input(over: Record<string, unknown> = {}) {
  return {
    result: { nonce: NONCE, checks: allOk(), versions: { app: '0.1.0', electron: '45.7.0', chrome: '1' }, ms: 1000 },
    nonce: NONCE,
    exitCode: 0,
    signal: null,
    timedOut: false,
    tempNew: [],
    ...over,
  };
}
function withChecks(checks: Check[]) {
  return input({ result: { ...input().result, checks } });
}
const reasonsOf = (over: Record<string, unknown>) => judgeSmoke(input(over));

describe('REQUIRED_CHECKS', () => {
  it('필수 검사 16개, 설계 6절 표 순서', () => {
    expect(REQUIRED_CHECKS).toEqual([
      'boot', 'webPreferences', 'sandboxEffective', 'bridge', 'cspMeta', 'cspHeader', 'protocol', 'ai',
      'navigation', 'permissions', 'securityWarnings', 'consoleErrors', 'noNetwork', 'tray', 'loginItem', 'screenshot',
    ]);
    expect(Object.isFrozen(REQUIRED_CHECKS)).toBe(true);
  });
});

describe('judgeSmoke', () => {
  it('16개 모두 ok, nonce 같음, exit 0 이면 ok', () => {
    expect(judgeSmoke(input())).toEqual({ verdict: 'ok', reasons: [] });
  });

  it('시간 초과', () => {
    const r = reasonsOf({ timedOut: true });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('시간 초과');
  });

  it('신호 종료', () => {
    const r = reasonsOf({ exitCode: null, signal: 'SIGKILL' });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('SIGKILL');
  });

  it('exit 1', () => {
    const r = reasonsOf({ exitCode: 1 });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('exit 1');
  });

  it('result null', () => {
    const r = reasonsOf({ result: null });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('result.json');
  });

  it('nonce 다름', () => {
    const r = reasonsOf({ nonce: 'f'.repeat(32) });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('nonce');
  });

  it('검사 하나 빠짐은 이름이 사유에 들어감', () => {
    const r = judgeSmoke(withChecks(allOk().filter((c) => c.name !== 'protocol')));
    expect(r.verdict).toBe('fail');
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]).toContain('protocol');
  });

  it('검사 하나 ok false 는 이름과 detail 이 사유에 들어감', () => {
    const checks = allOk().map((c) => (c.name === 'tray' ? { ...c, ok: false, detail: '숨지 않음' } : c));
    const r = judgeSmoke(withChecks(checks));
    expect(r.verdict).toBe('fail');
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]).toContain('tray');
    expect(r.reasons[0]).toContain('숨지 않음');
  });

  it('ok 가 true 가 아닌 값이면 실패', () => {
    const checks = allOk().map((c) => (c.name === 'ai' ? { ...c, ok: 'true' as unknown as boolean } : c));
    expect(judgeSmoke(withChecks(checks)).verdict).toBe('fail');
  });

  it('같은 이름이 두 번이고 하나가 실패면 실패', () => {
    expect(judgeSmoke(withChecks([...allOk(), { name: 'boot', ok: false, detail: 'x' }])).verdict).toBe('fail');
  });

  it('tempNew 가 비지 않으면 실패', () => {
    const r = reasonsOf({ tempNew: ['df-smoke-aaaa'] });
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join('\n')).toContain('df-smoke-aaaa');
  });

  it('필수 밖 검사가 ok 면 통과, 아니면 실패', () => {
    expect(judgeSmoke(withChecks([...allOk(), { name: 'extra', ok: true, detail: '' }])).verdict).toBe('ok');
    const r = judgeSmoke(withChecks([...allOk(), { name: 'extra', ok: false, detail: '왜' }]));
    expect(r.verdict).toBe('fail');
    expect(r.reasons[0]).toContain('extra');
  });

  it('checks 가 배열이 아니거나 항목 모양이 틀리면 실패', () => {
    expect(judgeSmoke(input({ result: { nonce: NONCE, checks: {} } })).verdict).toBe('fail');
    expect(judgeSmoke(withChecks([...allOk(), null as unknown as Check])).verdict).toBe('fail');
  });

  it('사유는 쌓임', () => {
    const r = reasonsOf({ timedOut: true, exitCode: 1, result: null, tempNew: ['df-smoke-b'] });
    expect(r.reasons.length).toBeGreaterThanOrEqual(4);
  });
});

describe('isLocalRequest', () => {
  const root = join(tmpdir(), 'df-root');

  it('app:, devtools:, data: 는 로컬', () => {
    expect(isLocalRequest('app://daifugo/tray.html?smoke', root)).toBe(true);
    expect(isLocalRequest('app://other/tray.html', root)).toBe(true);
    expect(isLocalRequest('devtools://devtools/bundled/inspector.html', root)).toBe(true);
    expect(isLocalRequest('data:image/png;base64,AAAA', root)).toBe(true);
  });

  it('file: 는 렌더러 루트 안만 로컬(app:// 처리기가 읽는 파일)', () => {
    expect(isLocalRequest(pathToFileURL(join(root, 'tray.html')).href, root)).toBe(true);
    expect(isLocalRequest(pathToFileURL(join(root, 'assets', 'a.js')).href, root)).toBe(true);
    expect(isLocalRequest(pathToFileURL(join(root, '..', 'package.json')).href, root)).toBe(false);
    expect(isLocalRequest(pathToFileURL(`${root}-other${'/'}x.js`).href, root)).toBe(false);
    expect(isLocalRequest(pathToFileURL(root).href, root)).toBe(false);
  });

  it('원격과 그 밖은 로컬이 아님', () => {
    for (const url of ['https://probe.invalid/', 'http://localhost/', 'wss://x.supabase.co/', 'blob:app://daifugo/1', 'chrome://gpu', 'file:bad', '']) {
      expect(isLocalRequest(url, root), url).toBe(false);
    }
    expect(isLocalRequest(undefined, root)).toBe(false);
  });
});
