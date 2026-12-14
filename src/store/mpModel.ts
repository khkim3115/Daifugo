// 온라인 방 행을 규칙 엔진 모양으로 바꾸는 순수 함수(스토어와 화면이 같이 씀)
import { type Field, type Play, type PlayKind } from '../core/play';
import { exchangePairs } from '../core/round';
import { type RoomMode, type RuleConfig, makeConfig } from '../core/rules';
import type { Difficulty } from '../engine/ai';

export type RoomStatus = 'lobby' | 'exchange' | 'playing' | 'round_end' | 'finished' | 'abandoned';

/** df_rooms 행(클라이언트가 읽는 열) */
export interface RoomRow {
  id: string;
  code: string;
  status: RoomStatus;
  host_id: string;
  rule_mode: RoomMode;
  opt_suit_lock: boolean;
  opt_jback: boolean;
  opt_spade3: boolean;
  opt_fall: boolean;
  opt_foul: boolean;
  rounds_total: number;
  turn_seconds: number;
  round_no: number;
  n_seats: number;
  turn: number | null;
  floor_cards: number[] | null;
  floor_kind: PlayKind | null;
  floor_rank: number | null;
  floor_suits: number | null;
  floor_owner: number | null;
  passed: boolean[];
  places: number[];
  revolution: boolean;
  jback: boolean;
  lock_suits: number | null;
  prev_places: number[] | null;
  hand_counts: number[];
  deadline: string | null;
  last_events: { type: string; [k: string]: unknown }[];
  event_seq: number;
  version: number;
}

export interface PlayerRow {
  id: string;
  room_id: string;
  user_id: string;
  seat: number | null;
  nickname: string;
  is_host: boolean;
  left_at: string | null;
  score: number;
  history: number[];
  /** 봇 난이도. null 이면 사람 */
  bot_level: Difficulty | null;
}

export interface ExchangeRow {
  round_no: number;
  idx: number;
  rich_seat: number;
  poor_seat: number;
  cnt: number;
  given: number[];
  returned: number[] | null;
}

export const ROOM_COLUMNS =
  'id, code, status, host_id, rule_mode, opt_suit_lock, opt_jback, opt_spade3, opt_fall, opt_foul, rounds_total, ' +
  'turn_seconds, round_no, n_seats, turn, floor_cards, floor_kind, floor_rank, floor_suits, floor_owner, passed, places, ' +
  'revolution, jback, lock_suits, prev_places, hand_counts, deadline, last_events, event_seq, version';

export function configFromRoom(r: Pick<RoomRow, 'rule_mode' | 'opt_suit_lock' | 'opt_jback' | 'opt_spade3' | 'opt_fall' | 'opt_foul'>): RuleConfig {
  return makeConfig(r.rule_mode, {
    suitLock: r.opt_suit_lock,
    jBack: r.opt_jback,
    spade3: r.opt_spade3,
    fall: r.opt_fall,
    foulFinish: r.opt_foul,
  });
}

export function floorPlay(r: Pick<RoomRow, 'floor_cards' | 'floor_kind' | 'floor_rank' | 'floor_suits'>): Play | null {
  if (!r.floor_cards || !r.floor_kind || r.floor_rank === null) return null;
  return { kind: r.floor_kind, cards: r.floor_cards, rank: r.floor_rank, size: r.floor_cards.length, suits: r.floor_suits ?? 0 };
}

export function fieldFromRoom(r: RoomRow): Field {
  return { floor: floorPlay(r), revolution: r.revolution, jBack: r.jback, lock: r.lock_suits };
}

/** next 로 바꿔도 되는지. 같은 방의 더 낮은 version 은 늦게 온 옛 스냅샷 */
export function isNewerRoom(cur: RoomRow | null, next: RoomRow): boolean {
  return cur === null || cur.id !== next.id || next.version >= cur.version;
}

/** 대기실에서 누가 나갔는지. 서버(df_leave_room)가 이때 대기실 채팅을 지우므로 클라이언트도 비우고 다시 읽음 */
export function lobbyChatWiped(cur: RoomRow | null, next: RoomRow): boolean {
  return (
    cur !== null &&
    cur.id === next.id &&
    next.status === 'lobby' &&
    next.event_seq !== cur.event_seq &&
    (next.last_events ?? []).some((e) => e.type === 'leave')
  );
}

/** 서버 오류를 화면 문구로 */
export function errorText(raw: string): string {
  const table: [string, string][] = [
    ['room not found', '방을 찾을 수 없습니다. 코드를 확인해 주세요.'],
    ['room is full', '방이 가득 찼습니다(최대 6명).'],
    ['game already started', '이미 시작한 방입니다.'],
    ['room closed', '닫힌 방입니다.'],
    ['need 3 players', '3명 이상 모여야 시작할 수 있습니다.'],
    ['only host', '방장만 할 수 있습니다.'],
    ['not in lobby', '대기실에서만 할 수 있습니다.'],
    ['nickname required', '닉네임을 입력해 주세요.'],
    ['too many rooms', '방을 너무 자주 만들었습니다. 잠시 뒤에 다시 해 주세요.'],
    ['bad rules', '방 규칙 값이 올바르지 않습니다.'],
    ['not your turn', '내 차례가 아닙니다.'],
    ['illegal play', '지금 낼 수 없는 패입니다.'],
    ['not in hand', '손패에 없는 카드입니다.'],
    ['cannot pass', '빈 바닥에서 시작할 때는 패스할 수 없습니다.'],
    ['bad exchange', '돌려줄 카드 장수가 맞지 않습니다.'],
    ['bad phase', '지금은 할 수 없는 행동입니다.'],
    ['not a member', '이 방의 회원이 아닙니다.'],
    ['bad level', '난이도 값이 올바르지 않습니다.'],
    ['not a bot', 'AI 자리가 아닙니다.'],
    ['not authenticated', '서버에 연결하지 못했습니다.'],
    ['Anonymous sign-ins are disabled', '서버의 익명 로그인이 꺼져 있습니다.'],
    ['client load failed', '온라인 모듈을 불러오지 못했습니다. 새로고침해 주세요.'],
    ['Failed to fetch', '네트워크에 연결하지 못했습니다.'],
  ];
  for (const [needle, text] of table) if (raw.includes(needle)) return text;
  return '문제가 생겼습니다: ' + raw;
}

/** 남은 시간(초). offsetMs = 서버 시계 - 기기 시계. cap 은 그 단계의 제한 시간(시계 오차로 넘치지 않게 자름) */
export function secondsLeft(deadline: string | null, offsetMs: number, now = Date.now(), cap?: number): number | null {
  if (!deadline) return null;
  const left = Math.max(0, (Date.parse(deadline) - (now + offsetMs)) / 1000);
  return cap === undefined ? left : Math.min(cap, left);
}

/** 방장 브라우저가 봇 차례를 보고 df-ai 를 부르기까지(ms) */
export const BOT_DELAY_HOST_MS = 900;
/** 다른 회원이 대신 부르기까지(ms). 방장 탭이 백그라운드거나 끊겼을 때 */
export const BOT_DELAY_BACKUP_MS = 3400;

/**
 * 이 version 에서 df-ai 를 부를지와 언제 부를지(ms). 봇이 할 일이 없으면 null.
 * 교환은 남의 교환 기록이 RLS 로 안 보이므로 지난 판 부자 자리에 봇이 있으면 부르고, 할 일이 있는지는 서버가 판단함
 */
export function botCallDelay(room: RoomRow, players: readonly PlayerRow[], myUserId: string | null): number | null {
  const isBot = (seat: number | null) => seat !== null && players.some((p) => p.seat === seat && p.bot_level !== null);
  let pending = false;
  if (room.status === 'playing') pending = isBot(room.turn);
  else if (room.status === 'exchange' && room.prev_places) pending = exchangePairs(room.prev_places).some((e) => isBot(e.rich));
  if (!pending) return null;
  return room.host_id === myUserId ? BOT_DELAY_HOST_MS : BOT_DELAY_BACKUP_MS;
}

/** 한 브라우저의 df-ai 호출 기록(지금 보는 version 하나) */
export interface BotCallTrack {
  /** 방 id 와 version */
  key: string;
  /** 이 key 를 처음 본 시각, 실패 뒤면 다시 기다리기 시작한 시각(ms) */
  since: number;
  jitter: number;
  tries: number;
  busy: boolean;
  /** 성공했거나 그만 부름 */
  done: boolean;
}

export const EMPTY_BOT_TRACK: BotCallTrack = { key: '', since: 0, jitter: 0, tries: 0, busy: false, done: false };
/** 같은 version 에서 df-ai 를 부르는 최대 횟수(실패하면 다시 부름) */
export const BOT_MAX_TRIES = 3;

/** tick 마다 부를지 정함. key 가 바뀌면 새로 기다림. 부르면 busy */
export function botCallTick(
  t: BotCallTrack,
  key: string,
  now: number,
  delay: number | null,
  jitter: number,
): { track: BotCallTrack; call: boolean } {
  const track = t.key === key ? t : { key, since: now, jitter, tries: 0, busy: false, done: false };
  if (delay === null || track.busy || track.done || now - track.since < delay + track.jitter) return { track, call: false };
  return { track: { ...track, busy: true, tries: track.tries + 1 }, call: true };
}

/** 호출 결과. 성공이면 이 key 는 끝, 실패면 처음부터 다시 기다렸다가 부름(BOT_MAX_TRIES 까지). 옛 key 의 결과는 무시 */
export function botCallDone(t: BotCallTrack, key: string, ok: boolean, now: number): BotCallTrack {
  if (t.key !== key) return t;
  if (ok || t.tries >= BOT_MAX_TRIES) return { ...t, busy: false, done: true };
  return { ...t, busy: false, since: now };
}
