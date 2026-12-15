// 화면 고르기: 혼자 하기 중이면 그 판, 온라인 방에 있으면 대기실이나 게임, 아니면 홈. 웹 App 과 트레이가 함께 씀
import { type ReactNode, useState } from 'react';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useSoloStore } from '../store/soloStore';
import { Home } from './Home';
import { Lobby } from './Lobby';
import { OnlineGame } from './OnlineGame';
import { SoloGame } from './SoloGame';
import { SoloSetup } from './SoloSetup';
import { Toasts } from './Toasts';

export function Screens({
  hubLink,
  installSlot,
  onlineBlock,
}: {
  hubLink: boolean;
  installSlot?: ReactNode;
  onlineBlock?: string | null;
}) {
  const status = useMultiplayerStore((s) => s.room?.status);
  const soloActive = useSoloStore((s) => s.active);
  const [soloSetup, setSoloSetup] = useState(false);
  let screen;
  if (soloActive) screen = <SoloGame />;
  else if (status !== undefined) screen = status === 'lobby' ? <Lobby /> : <OnlineGame />;
  else if (soloSetup) screen = <SoloSetup onBack={() => setSoloSetup(false)} />;
  else screen = <Home onSolo={() => setSoloSetup(true)} hubLink={hubLink} installSlot={installSlot} onlineBlock={onlineBlock} />;
  return (
    <>
      {screen}
      <Toasts />
    </>
  );
}
