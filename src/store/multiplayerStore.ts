// 온라인 방 스토어. 쓰기는 df_* RPC 로만 하고, 읽기는 Realtime 구독과 회원 SELECT(RLS) 재조회, 끊긴 동안은 폴링
// - 방 행의 version 이 지금보다 낮은 스냅샷은 버림(재조회 응답이 실시간 사건보다 늦게 올 수 있음)
// - 손패(df_hands)와 교환(df_exchanges)은 Realtime 에 없음. 방 version 이 바뀔 때마다 다시 읽음
// - Realtime DELETE 는 필터가 걸리지 않으므로 payload.old.id 가 내 방(자리)일 때만 처리
// - Supabase 클라이언트는 lib/loadSupabase 의 약속 하나로만 불러옴(첫 화면 번들에서 뺌)
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import type { PlayKind } from '../core/play';
import type { RoomMode, RuleOptions } from '../core/rules';
import { describeEvent } from '../core/view';
import type { Difficulty } from '../engine/ai';
import { CHAT_COLUMNS, CHAT_KEEP, type ChatMessage, mergeMessages, toChatMessage } from '../lib/chat';
import { loadSupabase } from '../lib/loadSupabase';
import {
  EMPTY_BOT_TRACK,
  type ExchangeRow,
  type PlayerRow,
  ROOM_COLUMNS,
  type RoomRow,
  botCallDelay,
  botCallDone,
  botCallTick,
  errorText,
  isNewerRoom,
  lobbyChatWiped,
} from './mpModel';

const POLL_MS = 4000;
const NICK_KEY = 'df_nickname';
const CODE_KEY = 'df_room_code';

export interface RoomRules {
  mode: RoomMode;
  options: Partial<RuleOptions>;
  rounds: number;
  turnSeconds: number;
}

export interface Toast {
  id: number;
  text: string;
}

interface MpState {
  busy: boolean;
  sending: boolean;
  error: string | null;
  live: boolean;
  myUserId: string | null;
  room: RoomRow | null;
  players: PlayerRow[];
  hand: number[];
  exchanges: ExchangeRow[];
  /** 서버 시계 - 기기 시계(ms) */
  offsetMs: number;
  toasts: Toast[];
  messages: ChatMessage[];
  /** 받은 메시지 수와 읽은 수(안 읽음 표시) */
  chatCount: number;
  chatSeen: number;

  sendChat(body: string): Promise<boolean>;
  markChatSeen(): void;
  createRoom(nickname: string, rules: RoomRules): Promise<boolean>;
  joinRoom(code: string, nickname: string): Promise<boolean>;
  updateRules(rules: RoomRules): Promise<void>;
  startGame(): Promise<void>;
  addBot(level: Difficulty): Promise<void>;
  removeBot(seat: number): Promise<void>;
  play(cards: number[], kind: PlayKind, low: number | null): Promise<boolean>;
  pass(): Promise<boolean>;
  exchange(cards: number[]): Promise<boolean>;
  leave(): Promise<void>;
  clearError(): void;
  dismissToast(id: number): void;
}

export function readStored(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string | null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 저장소를 못 쓰는 환경(사생활 모드 등)은 무시
  }
}

export const storedNickname = () => readStored(NICK_KEY) ?? '';
export const storedRoomCode = () => readStored(CODE_KEY);

// 구독 자원은 화면 상태가 아니라 모듈에 둠
let channel: RealtimeChannel | null = null;
let channelClient: SupabaseClient | null = null;
let currentRoomId: string | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let onVisible: (() => void) | null = null;
let privateLoading = false;
let privateDirty = false;
let lastTimeoutFor: string | null = null;
/** df-ai 호출 기록(지금 보는 version 하나) */
let botTrack = EMPTY_BOT_TRACK;
let shown = { seq: -1, count: 0 };
let toastId = 0;
let chatLoadedFor: string | null = null;
const NO_CHAT = { messages: [] as ChatMessage[], chatCount: 0, chatSeen: 0 };

export const useMultiplayerStore = create<MpState>((set, get) => {
  function noteServerTime(iso: string | undefined | null) {
    if (!iso) return;
    const t = Date.parse(iso);
    if (Number.isFinite(t)) set({ offsetMs: t - Date.now() });
  }

  function pushToasts(room: RoomRow) {
    const evs = room.last_events ?? [];
    let start = 0;
    if (room.event_seq === shown.seq) start = shown.count;
    else if (room.event_seq < shown.seq) return;
    if (start >= evs.length) return;
    shown = { seq: room.event_seq, count: evs.length };
    const names = namesBySeat(get().players);
    const fresh = evs
      .slice(start)
      .filter((e) => e.type !== 'play' && e.type !== 'pass' && e.type !== 'exchange')
      .map((e) => ({ id: ++toastId, text: describeEvent(e, names) }))
      .filter((t) => t.text);
    if (fresh.length) set((s) => ({ toasts: [...s.toasts, ...fresh].slice(-5) }));
  }

  function applyRoom(next: RoomRow) {
    const cur = get().room;
    if (!isNewerRoom(cur, next)) return;
    const changed = !cur || cur.version !== next.version || cur.id !== next.id;
    if (cur === null || cur.id !== next.id) shown = { seq: next.event_seq, count: next.last_events?.length ?? 0 };
    const wiped = lobbyChatWiped(cur, next);
    set(wiped ? { room: next, ...NO_CHAT } : { room: next });
    if (changed) {
      pushToasts(next);
      void loadPrivate(next.id);
    }
    if (wiped) {
      chatLoadedFor = null;
      void loadChat(next.id);
    }
  }

  function addChat(incoming: ChatMessage[], countAsNew: boolean) {
    set((s) => {
      const { messages, added, addedOthers } = mergeMessages(s.messages, incoming, s.myUserId);
      if (added === 0) return s;
      // 내가 쓴 메시지는 읽은 것으로 셈
      const unseen = countAsNew ? addedOthers : 0;
      return { messages, chatCount: s.chatCount + added, chatSeen: s.chatSeen + added - unseen };
    });
  }

  /** 최근 채팅을 읽어 합침. 처음 읽은 지난 메시지는 안 읽음에 세지 않음 */
  async function loadChat(roomId: string): Promise<void> {
    try {
      const { supabase } = await loadSupabase();
      const { data, error } = await supabase
        .from('df_chat')
        .select(CHAT_COLUMNS)
        .eq('room_id', roomId)
        .order('id', { ascending: false })
        .limit(CHAT_KEEP);
      if (currentRoomId !== roomId || error || !data) return;
      const msgs = (data as unknown[]).map(toChatMessage).filter((x): x is ChatMessage => x !== null);
      addChat(msgs, chatLoadedFor === roomId);
      chatLoadedFor = roomId;
    } catch {
      // 다음 재조회에서 다시 읽음
    }
  }

  function unsubscribe() {
    chatLoadedFor = null;
    botTrack = EMPTY_BOT_TRACK;
    currentRoomId = null;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
    if (onVisible && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    onVisible = null;
    if (channel && channelClient) void channelClient.removeChannel(channel);
    channel = null;
    channelClient = null;
  }

  function closeRoom(message: string | null) {
    unsubscribe();
    writeStored(CODE_KEY, null);
    set({ room: null, players: [], hand: [], exchanges: [], sending: false, live: false, toasts: [], ...NO_CHAT, error: message });
  }

  /** 내 손패와 교환 기록. 읽는 동안 또 바뀌면 끝난 뒤 한 번 더 읽음 */
  async function loadPrivate(roomId: string): Promise<void> {
    if (privateLoading) {
      privateDirty = true;
      return;
    }
    privateLoading = true;
    try {
      do {
        privateDirty = false;
        const { supabase } = await loadSupabase();
        const [handRes, exRes] = await Promise.all([
          supabase.from('df_hands').select('cards').eq('room_id', roomId).maybeSingle(),
          supabase.from('df_exchanges').select('round_no, idx, rich_seat, poor_seat, cnt, given, returned').eq('room_id', roomId),
        ]);
        if (currentRoomId !== roomId) return;
        if (!handRes.error) set({ hand: (handRes.data?.cards as number[] | undefined) ?? [] });
        if (!exRes.error) set({ exchanges: (exRes.data as ExchangeRow[]) ?? [] });
      } while (privateDirty);
    } catch {
      // 네트워크 오류: 다음 version 변경이나 폴링에서 다시 읽음
    } finally {
      privateLoading = false;
    }
  }

  async function refetch(roomId: string): Promise<void> {
    void loadChat(roomId);
    try {
      const { supabase } = await loadSupabase();
      const [roomRes, playersRes] = await Promise.all([
        supabase.from('df_rooms').select(ROOM_COLUMNS).eq('id', roomId).maybeSingle(),
        supabase.from('df_room_players').select('*').eq('room_id', roomId).order('seat'),
      ]);
      if (currentRoomId !== roomId || roomRes.error || playersRes.error) return;
      if (!roomRes.data) {
        closeRoom('방이 닫혔습니다.');
        return;
      }
      set({ players: playersRes.data as PlayerRow[] });
      applyRoom(roomRes.data as unknown as RoomRow);
      void loadPrivate(roomId);
    } catch {
      // 네트워크 오류: 다음 폴링에서 다시 읽음
    }
  }

  function setLive(roomId: string, live: boolean) {
    if (currentRoomId !== roomId) return;
    set({ live });
    if (live) {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      void refetch(roomId);
    } else if (!pollTimer) {
      pollTimer = setInterval(() => void refetch(roomId), POLL_MS);
    }
  }

  /**
   * 봇이 할 일이 있으면 df-ai(Edge Function)를 부름. 방장이 먼저, 다른 회원은 늦게(방장 탭이 쉬거나 끊겼을 때).
   * 한 브라우저는 version 마다 한 번(실패하면 몇 번 더). 여럿이 불러도 서버(df_bot_act)가 version 으로 한 번만 반영함.
   * 모두 실패하면 마감 처리가 이어 감
   */
  function driveBot(room: RoomRow) {
    const key = `${room.id}:${room.version}`;
    const delay = botCallDelay(room, get().players, get().myUserId);
    const { track, call } = botCallTick(botTrack, key, Date.now(), delay, Math.floor(Math.random() * 600));
    botTrack = track;
    if (!call) return;
    void (async () => {
      let ok = false;
      try {
        const { supabase } = await loadSupabase();
        // invoke 는 HTTP 오류를 던지지 않고 error 로 돌려줌
        const { error } = await supabase.functions.invoke('df-ai', { body: { room_id: room.id } });
        ok = !error;
      } catch {
        ok = false;
      }
      botTrack = botCallDone(botTrack, key, ok, Date.now());
    })();
  }

  /** 마감이 지나면 df_timeout 을 부름(아무 회원이나. 서버가 한 번만 처리함). 여럿이 동시에 부르지 않게 조금씩 늦춤 */
  function startTicker(roomId: string) {
    const jitter = 300 + Math.floor(Math.random() * 900);
    tickTimer = setInterval(() => {
      const { room, offsetMs } = get();
      if (!room || room.id !== roomId) return;
      driveBot(room);
      if (!room.deadline) return;
      if (!['exchange', 'playing', 'round_end'].includes(room.status)) return;
      if (Date.now() + offsetMs < Date.parse(room.deadline) + jitter) return;
      const key = `${room.deadline}:${room.version}`;
      if (lastTimeoutFor === key) return;
      lastTimeoutFor = key;
      void (async () => {
        try {
          const { supabase } = await loadSupabase();
          await supabase.rpc('df_timeout', { p_room: roomId });
        } catch {
          // 다른 회원이 처리했거나 네트워크 오류
        }
        void refetch(roomId);
      })();
    }, 500);
  }

  function subscribe(supabase: SupabaseClient, roomId: string) {
    unsubscribe();
    currentRoomId = roomId;
    channelClient = supabase;
    channel = supabase
      .channel(`df:${roomId}`)
      // 채팅은 df_chat INSERT 로 받음. 서버가 RLS 로 회원에게만 보냄(보낸 사람도 서버가 채운 값)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'df_chat', filter: `room_id=eq.${roomId}` }, (payload) => {
        if (currentRoomId !== roomId) return;
        const msg = toChatMessage(payload.new);
        if (msg && msg.room_id === roomId) addChat([msg], true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'df_rooms', filter: `id=eq.${roomId}` }, (payload) => {
        if (currentRoomId !== roomId) return;
        noteServerTime(payload.commit_timestamp);
        if (payload.eventType === 'DELETE') {
          if ((payload.old as { id?: string } | null)?.id === roomId) closeRoom('방이 닫혔습니다.');
          return;
        }
        const row = payload.new as RoomRow;
        if (row.id !== roomId) return;
        applyRoom(row);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'df_room_players', filter: `room_id=eq.${roomId}` },
        (payload) => {
          if (currentRoomId !== roomId) return;
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (!get().players.some((p) => p.id === oldId)) return;
            set((s) => ({ players: s.players.filter((p) => p.id !== oldId) }));
            return;
          }
          const row = payload.new as PlayerRow;
          if (row.room_id !== roomId) return;
          if (row.user_id === get().myUserId && row.left_at) return closeRoom(null);
          set((s) => ({
            players: [...s.players.filter((p) => p.id !== row.id), row].sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99)),
          }));
        },
      )
      .subscribe((status) => setLive(roomId, status === 'SUBSCRIBED'));
    if (typeof document !== 'undefined') {
      onVisible = () => {
        if (document.visibilityState === 'visible') void refetch(roomId);
      };
      document.addEventListener('visibilitychange', onVisible);
    }
    startTicker(roomId);
    // 구독이 붙기 전까지 폴링
    pollTimer = setInterval(() => void refetch(roomId), POLL_MS);
  }

  async function enter(fn: 'df_create_room' | 'df_join_room', args: Record<string, unknown>, nickname: string) {
    if (get().busy) return false;
    set({ busy: true, error: null });
    try {
      const { supabase, ensureAnonSession } = await loadSupabase();
      const userId = await ensureAnonSession();
      if (!userId) throw new Error('not authenticated');
      const { data, error } = await supabase.rpc(fn, args);
      if (error) throw new Error(error.message);
      const res = data as { room_id: string; code: string; server_now?: string };
      noteServerTime(res.server_now);
      writeStored(NICK_KEY, nickname);
      writeStored(CODE_KEY, res.code);
      set({ myUserId: userId, room: null, players: [], hand: [], exchanges: [], toasts: [], ...NO_CHAT });
      subscribe(supabase, res.room_id);
      await refetch(res.room_id);
      return true;
    } catch (e) {
      set({ error: errorText((e as Error).message) });
      return false;
    } finally {
      set({ busy: false });
    }
  }

  /** 행동 RPC 공통: 보내는 동안 잠그고, 끝나면 다시 읽음 */
  async function act(fn: string, args: Record<string, unknown>): Promise<boolean> {
    const room = get().room;
    if (!room || get().sending) return false;
    set({ sending: true, error: null });
    try {
      const { supabase } = await loadSupabase();
      const { error } = await supabase.rpc(fn, { p_room: room.id, ...args });
      if (error) throw new Error(error.message);
      return true;
    } catch (e) {
      set({ error: errorText((e as Error).message) });
      return false;
    } finally {
      set({ sending: false });
      if (currentRoomId === room.id) void refetch(room.id);
    }
  }

  return {
    busy: false,
    sending: false,
    error: null,
    live: false,
    myUserId: null,
    room: null,
    players: [],
    hand: [],
    exchanges: [],
    offsetMs: 0,
    toasts: [],
    ...NO_CHAT,

    sendChat: async (body) => {
      const room = get().room;
      const text = body.trim();
      if (!room || !text) return false;
      try {
        const { supabase } = await loadSupabase();
        const { error } = await supabase.rpc('df_send_chat', { p_room: room.id, p_body: text });
        if (error) throw new Error(error.message);
        void loadChat(room.id);
        return true;
      } catch (e) {
        const msg = (e as Error).message;
        set({ error: msg.includes('too many messages') ? '채팅을 너무 빨리 보내고 있습니다.' : errorText(msg) });
        return false;
      }
    },
    markChatSeen: () => set((s) => ({ chatSeen: s.chatCount })),

    createRoom: (nickname, rules) =>
      enter(
        'df_create_room',
        {
          p_nickname: nickname,
          p_mode: rules.mode,
          p_options: rules.options,
          p_rounds: rules.rounds,
          p_turn_seconds: rules.turnSeconds,
        },
        nickname,
      ),
    joinRoom: (code, nickname) => enter('df_join_room', { p_code: code, p_nickname: nickname }, nickname),
    updateRules: async (rules) => {
      await act('df_update_rules', {
        p_mode: rules.mode,
        p_options: rules.options,
        p_rounds: rules.rounds,
        p_turn_seconds: rules.turnSeconds,
      });
    },
    startGame: async () => {
      await act('df_start_game', {});
    },
    addBot: async (level) => {
      await act('df_add_bot', { p_level: level });
    },
    removeBot: async (seat) => {
      await act('df_remove_bot', { p_seat: seat });
    },
    play: (cards, kind, low) => act('df_play', { p_cards: cards, p_kind: kind, p_low: low }),
    pass: () => act('df_pass', {}),
    exchange: (cards) => act('df_exchange', { p_cards: cards }),
    leave: async () => {
      const room = get().room;
      closeRoom(null);
      if (!room) return;
      try {
        const { supabase } = await loadSupabase();
        await supabase.rpc('df_leave_room', { p_room: room.id });
      } catch {
        // 나가기 실패는 서버의 시간 초과 처리로 이어짐
      }
    },
    clearError: () => set({ error: null }),
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  };
});

/** 자리 순서의 닉네임 목록 */
export function namesBySeat(players: readonly PlayerRow[]): string[] {
  const out: string[] = [];
  for (const p of players) if (p.seat !== null) out[p.seat] = p.nickname;
  return out;
}
