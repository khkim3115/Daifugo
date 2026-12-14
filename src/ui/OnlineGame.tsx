// 온라인 게임 화면: 스토어 상태를 TableView 로 바꿔 Table 에 넘김
import { EXCHANGE_SECONDS } from '../core/rules';
import { titleOf } from '../core/session';
import { describeEvent } from '../core/view';
import { configFromRoom, fieldFromRoom, secondsLeft } from '../store/mpModel';
import { namesBySeat, useMultiplayerStore } from '../store/multiplayerStore';
import { ChatPanel } from './ChatPanel';
import { type ExchangeView, type SeatView, Table, type TableView } from './Table';
import { useNow } from './useNow';

export function OnlineGame() {
  const room = useMultiplayerStore((s) => s.room)!;
  const players = useMultiplayerStore((s) => s.players);
  const hand = useMultiplayerStore((s) => s.hand);
  const exchanges = useMultiplayerStore((s) => s.exchanges);
  const myUserId = useMultiplayerStore((s) => s.myUserId);
  const offsetMs = useMultiplayerStore((s) => s.offsetMs);
  const sending = useMultiplayerStore((s) => s.sending);
  const error = useMultiplayerStore((s) => s.error);
  const { play, pass, exchange, leave } = useMultiplayerStore.getState();
  const now = useNow();

  const names = namesBySeat(players);
  const me = players.find((p) => p.user_id === myUserId);
  const mySeat = me?.seat ?? -1;
  const n = room.n_seats;
  const seats: SeatView[] = players
    .filter((p) => p.seat !== null && p.seat < n)
    .sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0))
    .map((p) => {
      const seat = p.seat as number;
      const place = room.places[seat] || null;
      return {
        seat,
        name: p.nickname,
        count: room.hand_counts[seat] ?? 0,
        title: room.prev_places ? titleOf(room.prev_places[seat], n) : null,
        passed: Boolean(room.passed[seat]),
        place,
        isTurn: room.status === 'playing' && room.turn === seat,
        isMe: p.user_id === myUserId,
        left: Boolean(p.left_at),
        isBot: p.bot_level !== null,
        score: p.score,
        history: p.history,
      };
    });
  const exViews: ExchangeView[] = exchanges
    .filter((e) => e.round_no === room.round_no && (e.rich_seat === mySeat || e.poor_seat === mySeat))
    .map((e) => ({
      role: e.rich_seat === mySeat ? 'rich' : 'poor',
      count: e.cnt,
      given: e.given,
      returned: e.returned,
      partner: names[e.rich_seat === mySeat ? e.poor_seat : e.rich_seat] ?? '',
    }));
  const view: TableView = {
    config: configFromRoom(room),
    phase: room.status === 'lobby' ? 'playing' : room.status,
    roundNo: room.round_no,
    roundsTotal: room.rounds_total,
    turnSeconds: room.turn_seconds,
    seats,
    mySeat,
    field: fieldFromRoom(room),
    floorOwner: room.floor_owner,
    turn: room.turn,
    hand,
    secondsLeft: secondsLeft(
      room.deadline,
      offsetMs,
      now,
      room.status === 'playing' ? room.turn_seconds : room.status === 'exchange' ? EXCHANGE_SECONDS : undefined,
    ),
    exchanges: exViews,
    sending,
    error,
    log: (room.last_events ?? []).map((e) => describeEvent(e, names)).filter(Boolean),
  };
  return (
    <Table
      view={view}
      onPlay={(cards, kind, low) => void play(cards, kind, low)}
      onPass={() => void pass()}
      onExchange={(cards) => void exchange(cards)}
      onLeave={() => void leave()}
      extra={<ChatPanel />}
    />
  );
}
