// 스모크 인자 시험. 경로 판정은 pathImpl 로 플랫폼을 정해 봄(CI 는 Linux)
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { parseSmokeArgs, formatSmokeArgs } = require('./smokeArgs.cjs');

const W = path.win32;
const P = path.posix;
const NONCE = '0123456789abcdef0123456789abcdef';
const OUT = 'C:\\repo\\desktop\\smoke-out';
const PROFILE = 'C:\\Users\\a b\\AppData\\Local\\Temp\\df-smoke-x\\profile';
const HEAD = ['C:\\repo\\desktop\\node_modules\\electron\\dist\\electron.exe', 'C:\\repo\\desktop'];
const FULL = [...HEAD, '--df-smoke', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`];

const failed = { enabled: false, error: expect.any(String) };

describe('parseSmokeArgs', () => {
  it('스모크 인자가 없으면 꺼짐', () => {
    expect(parseSmokeArgs(['electron', '.'], W)).toEqual({ enabled: false, error: null });
    expect(parseSmokeArgs([...HEAD, '--hidden', '--inspect=0'], W)).toEqual({ enabled: false, error: null });
  });

  it('네 인자 모두 있으면 값 그대로', () => {
    expect(parseSmokeArgs(FULL, W)).toEqual({ enabled: true, error: null, outDir: OUT, profile: PROFILE, nonce: NONCE });
    const reordered = [HEAD[0], `--df-smoke-nonce=${NONCE}`, `--df-profile=${PROFILE}`, HEAD[1], `--df-smoke-out=${OUT}`, '--df-smoke'];
    expect(parseSmokeArgs(reordered, W)).toMatchObject({ enabled: true, outDir: OUT, profile: PROFILE });
  });

  it('posix 절대 경로', () => {
    const argv = ['electron', '.', '--df-smoke', '--df-smoke-out=/repo/desktop/smoke-out', '--df-profile=/tmp/df-smoke-x/profile', `--df-smoke-nonce=${NONCE}`];
    expect(parseSmokeArgs(argv, P)).toMatchObject({ enabled: true, outDir: '/repo/desktop/smoke-out', profile: '/tmp/df-smoke-x/profile' });
  });

  it('상대 경로는 오류', () => {
    expect(parseSmokeArgs([...HEAD, '--df-smoke', '--df-smoke-out=smoke-out', `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
    expect(parseSmokeArgs([...HEAD, '--df-smoke', `--df-smoke-out=${OUT}`, '--df-profile=.\\profile', `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
    // 드라이브 상대(C:foo)도 절대가 아님
    expect(parseSmokeArgs([...HEAD, '--df-smoke', '--df-smoke-out=C:smoke-out', `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
  });

  it('nonce 는 16~64자 소문자 hex', () => {
    const withNonce = (nonce: string) => parseSmokeArgs([...HEAD, '--df-smoke', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`, `--df-smoke-nonce=${nonce}`], W);
    expect(withNonce('a'.repeat(16))).toMatchObject({ enabled: true });
    expect(withNonce('f'.repeat(64))).toMatchObject({ enabled: true });
    expect(withNonce('a'.repeat(15))).toEqual(failed);
    expect(withNonce('a'.repeat(65))).toEqual(failed);
    expect(withNonce('ABCDEF0123456789')).toEqual(failed);
    expect(withNonce('0123456789abcdeg')).toEqual(failed);
  });

  it('중복은 오류', () => {
    expect(parseSmokeArgs([...FULL, '--df-smoke'], W)).toEqual(failed);
    expect(parseSmokeArgs([...FULL, `--df-smoke-out=${OUT}`], W)).toEqual(failed);
  });

  it('모르는 --df- 인자는 오류', () => {
    expect(parseSmokeArgs([...HEAD, '--df-unknown'], W)).toEqual(failed);
    expect(parseSmokeArgs([...FULL, '--df-unknown'], W)).toEqual(failed);
    expect(parseSmokeArgs([...FULL, '--df-smoke-outx=C:\\x'], W)).toEqual(failed);
  });

  it('빠진 값, 값이 붙은 깃발은 오류', () => {
    expect(parseSmokeArgs([...HEAD, '--df-smoke', '--df-smoke-out', `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
    expect(parseSmokeArgs([...HEAD, '--df-smoke', '--df-smoke-out=', `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
    expect(parseSmokeArgs([...HEAD, '--df-smoke', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`], W)).toEqual(failed);
    expect(parseSmokeArgs([...HEAD, '--df-smoke=1', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
  });

  it('--df-smoke 없이 값 인자만 있으면 오류', () => {
    expect(parseSmokeArgs([...HEAD, `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`], W)).toEqual(failed);
  });

  it('오류 문구에 걸린 인자 이름이 있음', () => {
    expect(parseSmokeArgs([...HEAD, '--df-unknown'], W).error).toContain('--df-unknown');
    expect(parseSmokeArgs([...HEAD, '--df-smoke', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`], W).error).toContain('--df-smoke-nonce');
  });
});

describe('formatSmokeArgs', () => {
  it('네 인자를 만들고 다시 파싱하면 같은 값', () => {
    const values = { outDir: OUT, profile: PROFILE, nonce: NONCE };
    const args = formatSmokeArgs(values);
    expect(args).toEqual(['--df-smoke', `--df-smoke-out=${OUT}`, `--df-profile=${PROFILE}`, `--df-smoke-nonce=${NONCE}`]);
    expect(parseSmokeArgs([...HEAD, ...args], W)).toEqual({ enabled: true, error: null, ...values });
  });
});
