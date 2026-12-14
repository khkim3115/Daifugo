// 화면 고르기: 방에 있으면 대기실이나 게임, 아니면 홈
import { useMultiplayerStore } from '../store/multiplayerStore';
import { Home } from './Home';
import { Lobby } from './Lobby';
import { OnlineGame } from './OnlineGame';
import { Toasts } from './Toasts';

export function App() {
  const status = useMultiplayerStore((s) => s.room?.status);
  return (
    <>
      {status === undefined ? <Home /> : status === 'lobby' ? <Lobby /> : <OnlineGame />}
      <Toasts />
    </>
  );
}
