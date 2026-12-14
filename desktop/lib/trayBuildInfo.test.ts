// tray-build.json 검증 시험. 정상 값은 scripts/trayBuild.ts 가 만드는 모양 그대로 씀
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { buildTrayCsp } from '../../scripts/trayBuild';

const require = createRequire(import.meta.url);
const { parseTrayBuild } = require('./trayBuildInfo.cjs');

const csp = buildTrayCsp('https://abc.supabase.co');
const valid = () => ({
  csp: { meta: csp.meta, header: csp.header },
  supabaseOrigin: csp.supabaseOrigin,
  workerScript: 'assets/ai.worker-x.js',
  builtAt: '2026-12-14T00:00:00.000Z',
});
const parse = (v: unknown) => parseTrayBuild(JSON.stringify(v));

describe('parseTrayBuild', () => {
  it('Task 4 형식 통과', () => {
    const r = parse(valid());
    expect(r.ok).toBe(true);
    expect(r.info).toEqual(valid());
    expect(parse({ ...valid(), supabaseOrigin: null, workerScript: null }).ok).toBe(true);
  });

  it('거부', () => {
    const v = valid();
    const bad: unknown[] = [
      'not json{',
      { ...v, csp: { ...v.csp, header: v.csp.meta } },
      { ...v, csp: { meta: "script-src 'self'", header: "script-src 'self'; frame-ancestors 'none'" } },
      { ...v, csp: { meta: `${v.csp.meta}\n`, header: `${v.csp.meta}\n; frame-ancestors 'none'` } },
      { ...v, csp: { meta: `${v.csp.meta}; 한`, header: `${v.csp.meta}; 한; frame-ancestors 'none'` } },
      { ...v, supabaseOrigin: 'http://abc.supabase.co' },
      { ...v, supabaseOrigin: 'https://abc.supabase.co/x' },
      { ...v, workerScript: 'assets/sub/a.js' },
      { ...v, workerScript: '../assets/a.js' },
      { ...v, workerScript: 'assets/a.css' },
      { ...v, builtAt: 1 },
    ];
    for (const item of bad) {
      const r = typeof item === 'string' ? parseTrayBuild(item) : parse(item);
      expect(r.ok, JSON.stringify(item)).toBe(false);
    }
  });
});
