// 대기실: 초대코드, 참가자, AI 자리(방장만 넣고 뺌), 방 규칙(방장만 바꿈), 시작
import { useEffect, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../core/rules';
import { DIFFICULTY_LABELS, type Difficulty } from '../engine/ai';
import { configFromRoom } from '../store/mpModel';
import { type RoomRules, useMultiplayerStore } from '../store/multiplayerStore';
import { ChatPanel } from './ChatPanel';
import { RuleBadges } from './RuleBadges';
import { RulesForm } from './RulesForm';

export function Lobby() {
  const room = useMultiplayerStore((s) => s.room)!;
  const players = useMultiplayerStore((s) => s.players);
  const myUserId = useMultiplayerStore((s) => s.myUserId);
  const sending = useMultiplayerStore((s) => s.sending);
  const error = useMultiplayerStore((s) => s.error);
  const live = useMultiplayerStore((s) => s.live);
  const { updateRules, startGame, leave, addBot, removeBot } = useMultiplayerStore.getState();
  const [botLevel, setBotLevel] = useState<Difficulty>('normal');
  const isHost = room.host_id === myUserId;
  const seated = players.filter((p) => p.seat !== null && !p.left_at);
  const [copied, setCopied] = useState(false);

  const current: RoomRules = {
    mode: room.rule_mode,
    options: {
      suitLock: room.opt_suit_lock,
      jBack: room.opt_jback,
      spade3: room.opt_spade3,
      fall: room.opt_fall,
      foulFinish: room.opt_foul,
    },
    rounds: room.rounds_total,
    turnSeconds: room.turn_seconds,
  };
  const [draft, setDraft] = useState<RoomRules>(current);
  useEffect(() => setDraft(current), [room.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 복사 못 하는 환경
    }
  };

  return (
    <main className="page lobby">
      <header className="room-head">
        <div>
          <h1>대기실</h1>
          <RuleBadges config={configFromRoom(room)} rounds={{ now: 0, total: room.rounds_total }} turnSeconds={room.turn_seconds} />
        </div>
        <button type="button" className="ghost" onClick={() => void leave()}>
          나가기
        </button>
      </header>

      <section className="panel code-panel">
        <span>초대코드</span>
        <strong className="code">{room.code}</strong>
        <button type="button" onClick={() => void copy()}>
          {copied ? '복사됨' : '복사'}
        </button>
        {!live && <small className="dim">연결 중</small>}
      </section>

      <section className="panel">
        <h2>
          참가자 {seated.length}/{MAX_PLAYERS}
        </h2>
        <ol className="lobby-players">
          {seated.map((p) => (
            <li key={p.id} className={p.user_id === myUserId ? 'me' : ''}>
              {p.nickname}
              {p.bot_level && <span className="tag bot">AI {DIFFICULTY_LABELS[p.bot_level]}</span>}
              {p.is_host && <span className="tag">방장</span>}
              {p.user_id === myUserId && <span className="tag">나</span>}
              {isHost && p.bot_level && p.seat !== null && (
                <button type="button" className="ghost small" disabled={sending} onClick={() => void removeBot(p.seat as number)}>
                  빼기
                </button>
              )}
            </li>
          ))}
        </ol>
        {isHost && seated.length < MAX_PLAYERS && (
          <div className="bot-add">
            <select value={botLevel} disabled={sending} aria-label="AI 난이도" onChange={(e) => setBotLevel(e.target.value as Difficulty)}>
              {(['easy', 'normal', 'hard'] as const).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
            <button type="button" disabled={sending} onClick={() => void addBot(botLevel)}>
              AI 추가
            </button>
          </div>
        )}
        {seated.length < MIN_PLAYERS && <p className="note">{MIN_PLAYERS}명 이상 모이면 시작할 수 있습니다.</p>}
      </section>

      {isHost ? (
        <section className="panel">
          <RulesForm value={draft} onChange={setDraft} disabled={sending} />
          <div className="button-row">
            <button type="button" disabled={sending || JSON.stringify(draft) === JSON.stringify(current)} onClick={() => void updateRules(draft)}>
              규칙 저장
            </button>
            <button type="button" className="primary" disabled={sending || seated.length < MIN_PLAYERS} onClick={() => void startGame()}>
              시작
            </button>
          </div>
        </section>
      ) : (
        <p className="note">방장이 규칙을 고르고 시작합니다.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <ChatPanel defaultOpen />
    </main>
  );
}
