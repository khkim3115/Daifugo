// 홈: 닉네임, 방 만들기(방 규칙), 초대코드 참가, 혼자 하기
import { type ReactNode, useState } from 'react';
import { DEFAULT_ROUNDS, DEFAULT_TURN_SECONDS } from '../core/rules';
import { HUB_URL } from '../lib/display';
import { isSupabaseConfigured } from '../lib/env';
import { type RoomRules, storedNickname, storedRoomCode, useMultiplayerStore } from '../store/multiplayerStore';
import { RulesForm } from './RulesForm';
import { useStandalone } from './useStandalone';

const DEFAULT_RULES: RoomRules = { mode: 'easy', options: {}, rounds: DEFAULT_ROUNDS, turnSeconds: DEFAULT_TURN_SECONDS };

export function Home({
  onSolo,
  hubLink = true,
  installSlot,
  onlineBlock,
}: {
  onSolo?: () => void;
  hubLink?: boolean;
  installSlot?: ReactNode;
  onlineBlock?: string | null;
}) {
  const busy = useMultiplayerStore((s) => s.busy);
  const error = useMultiplayerStore((s) => s.error);
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const [nickname, setNickname] = useState(storedNickname);
  const [code, setCode] = useState('');
  const [rules, setRules] = useState<RoomRules>(DEFAULT_RULES);
  const lastCode = storedRoomCode();
  const name = nickname.trim();
  const online = isSupabaseConfigured;
  const canOnline = online && !onlineBlock; // 업데이트 필요 시 온라인 막음
  // 설치한 앱에서는 허브(/)가 앱 범위 밖이라 숨김
  const standalone = useStandalone();

  return (
    <main className="page home">
      {/* 홈에만 둠. 판 도중에 누르면 확인 없이 방을 떠나게 되므로 대기실, 게임 화면에는 두지 않음 */}
      {hubLink && !standalone && (
        // 방 만들기, 참가 요청 중에는 막음(떠난 뒤 서버에 빈 자리가 남지 않게)
        <a
          className="hub-link"
          href={HUB_URL}
          aria-disabled={busy || undefined}
          onClick={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <span aria-hidden="true">← </span>보드게임 모음
        </a>
      )}
      <header className="home-head">
        <h1>대부호</h1>
        <p className="lead">트럼프 54장으로 3~6명이 각자 화면에서 하는 계급 카드놀이. 손패를 가장 먼저 다 내면 이김.</p>
        {installSlot}
      </header>

      <section className="panel">
        <label className="field">
          닉네임
          <input value={nickname} maxLength={16} placeholder="예: 김대리" onChange={(e) => setNickname(e.target.value)} />
        </label>
        {onlineBlock && <p className="note" role="status">{onlineBlock}</p>}
        {!online && <p className="note">온라인 서버 설정이 없어 온라인 방을 열 수 없습니다(.env.local 확인).</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="panel">
        <h2>초대코드로 참가</h2>
        <div className="join-row">
          <input
            value={code}
            maxLength={6}
            placeholder="코드 6자리"
            aria-label="초대코드"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button type="button" disabled={!canOnline || busy || !name || code.trim().length < 6} onClick={() => void joinRoom(code, name)}>
            참가
          </button>
        </div>
        {lastCode && (
          <button type="button" className="link" disabled={!canOnline || busy || !name} onClick={() => void joinRoom(lastCode, name)}>
            지난 방({lastCode})으로 다시 들어가기
          </button>
        )}
      </section>

      <section className="panel">
        <h2>방 만들기</h2>
        <RulesForm value={rules} onChange={setRules} disabled={busy} />
        <button type="button" className="primary" disabled={!canOnline || busy || !name} onClick={() => void createRoom(name, rules)}>
          방 만들기
        </button>
      </section>

      {onSolo && (
        <section className="panel">
          <h2>혼자 하기</h2>
          <p className="note">컴퓨터 2~5명과 연습합니다. 인터넷이 없어도 됩니다.</p>
          <button type="button" onClick={onSolo}>
            혼자 하기
          </button>
        </section>
      )}
    </main>
  );
}
