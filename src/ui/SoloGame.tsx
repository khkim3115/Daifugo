// 혼자 하기 화면: soloStore 를 TableView 로 바꿔 Table 에 넘김
import { titleOf } from '../core/session';
import { useSoloStore } from '../store/soloStore';
import { type ExchangeView, type SeatView, Table, type TableView } from './Table';

export function SoloGame() {
  const st = useSoloStore();
  const s = st.round!;
  const n = s.n;
  const done = s.phase === 'done';
  const finished = done && st.history[0].length >= st.rounds;
  const seats: SeatView[] = st.names.map((name, seat) => ({
    seat,
    name,
    count: s.hands[seat].length,
    title: s.prevPlaces ? titleOf(s.prevPlaces[seat], n) : null,
    passed: s.passed[seat],
    place: s.places[seat],
    isTurn: s.phase === 'play' && s.turn === seat,
    isMe: seat === 0,
    left: false,
    score: st.totals[seat],
    history: st.history[seat],
  }));
  const exchanges: ExchangeView[] = s.exchanges
    .filter((e) => e.rich === 0 || e.poor === 0)
    .map((e) => ({
      role: e.rich === 0 ? 'rich' : 'poor',
      count: e.count,
      given: e.given,
      returned: e.returned,
      partner: st.names[e.rich === 0 ? e.poor : e.rich],
    }));
  const view: TableView = {
    config: s.config,
    phase: s.phase === 'exchange' ? 'exchange' : s.phase === 'play' ? 'playing' : finished ? 'finished' : 'round_end',
    roundNo: s.roundNo,
    roundsTotal: st.rounds,
    turnSeconds: 0,
    seats,
    mySeat: 0,
    field: s,
    floorOwner: s.floorOwner < 0 ? null : s.floorOwner,
    turn: s.turn < 0 ? null : s.turn,
    hand: s.hands[0],
    secondsLeft: null,
    exchanges,
    sending: st.thinking && s.turn !== 0,
    error: st.error,
    log: st.log,
  };
  return (
    <Table
      view={view}
      onPlay={st.play}
      onPass={st.pass}
      onExchange={st.exchange}
      onLeave={st.quit}
      onNext={st.nextRound}
      leaveLabel="그만하기"
      leaveNote="그만두면 이번 세션 점수는 남지 않습니다."
    />
  );
}
