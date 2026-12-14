import { describe, expect, it } from 'vitest';
import { canBeat, legalPlays } from '../core/play';
import { cards } from '../core/testkit';
import { type RoomRow, configFromRoom, errorText, fieldFromRoom, isNewerRoom, lobbyChatWiped, secondsLeft } from './mpModel';

const base: RoomRow = {
  id: 'r1',
  code: 'ABCDEF',
  status: 'playing',
  host_id: 'u0',
  rule_mode: 'daifugo',
  opt_suit_lock: true,
  opt_jback: false,
  opt_spade3: true,
  opt_fall: false,
  opt_foul: false,
  rounds_total: 4,
  turn_seconds: 20,
  round_no: 1,
  n_seats: 3,
  turn: 0,
  floor_cards: cards('H5 S5'),
  floor_kind: 'group',
  floor_rank: 2,
  floor_suits: 0b1100,
  floor_owner: 1,
  passed: [false, false, false],
  places: [0, 0, 0],
  revolution: false,
  jback: false,
  lock_suits: null,
  prev_places: null,
  hand_counts: [10, 9, 9],
  deadline: null,
  last_events: [],
  event_seq: 1,
  version: 5,
};

describe('방 행 → 규칙 엔진', () => {
  it('방 규칙과 추가 룰', () => {
    const c = configFromRoom(base);
    expect(c.stairs && c.passLock && c.suitLock && c.spade3).toBe(true);
    expect(c.jBack || c.fall || c.foulFinish).toBe(false);
    expect(configFromRoom({ ...base, rule_mode: 'easy' }).stairs).toBe(false);
  });

  it('바닥 패를 엔진 모양으로 읽어 같은 판정을 함', () => {
    const f = fieldFromRoom(base);
    expect(f.floor).toMatchObject({ kind: 'group', rank: 2, size: 2, suits: 0b1100 });
    const ps = legalPlays(cards('C7 D7 C3'), f, configFromRoom(base));
    expect(ps.every((p) => canBeat(p, f, configFromRoom(base)))).toBe(true);
    expect(ps.map((p) => p.cards)).toEqual([cards('C7 D7')]);
    expect(fieldFromRoom({ ...base, floor_cards: null, floor_kind: null, floor_rank: null }).floor).toBe(null);
  });

  it('늦게 온 옛 스냅샷은 버림', () => {
    expect(isNewerRoom(base, { ...base, version: 4 })).toBe(false);
    expect(isNewerRoom(base, { ...base, version: 6 })).toBe(true);
    expect(isNewerRoom(base, { ...base, id: 'r2', version: 1 })).toBe(true);
    expect(isNewerRoom(null, base)).toBe(true);
  });

  it('대기실에서 누가 나가면 채팅을 다시 읽음 (서버가 대기실 채팅을 지움)', () => {
    const lobby = { ...base, status: 'lobby' as const, event_seq: 3, last_events: [] };
    const left = { ...lobby, event_seq: 4, last_events: [{ type: 'leave', seat: 1 }] };
    expect(lobbyChatWiped(lobby, left)).toBe(true);
    expect(lobbyChatWiped(lobby, { ...left, status: 'playing' as const })).toBe(false);
    expect(lobbyChatWiped(left, { ...left, version: left.version + 1 })).toBe(false);
    expect(lobbyChatWiped(null, left)).toBe(false);
    expect(lobbyChatWiped(lobby, { ...left, id: 'r2' })).toBe(false);
  });

  it('오류 문구', () => {
    expect(errorText('illegal play')).toBe('지금 낼 수 없는 패입니다.');
    expect(errorText('xyz')).toContain('xyz');
  });

  it('남은 시간은 서버 시계 기준', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now)).toBe(10);
    expect(secondsLeft('2026-12-14T00:00:10Z', 4000, now)).toBe(6);
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now + 20000)).toBe(0);
    expect(secondsLeft(null, 0, now)).toBe(null);
  });

  it('남은 시간은 제한 시간을 넘지 않음 (기기와 서버 시계가 조금 어긋날 때)', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(secondsLeft('2026-12-14T00:01:00.400Z', 0, now, 60)).toBe(60);
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now, 60)).toBe(10);
    expect(secondsLeft('2026-12-14T00:01:00.400Z', 0, now)).toBe(60.4);
  });
});
