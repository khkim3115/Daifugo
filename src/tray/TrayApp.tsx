import { useEffect } from 'react';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useSoloStore } from '../store/soloStore';
import { Screens } from '../ui/Screens';
import { getDesktop } from './desktop';
import { inGameOf } from './inGame';
import { shouldHideOnEsc } from './keys';
import { TitleBar } from './TitleBar';
import { onlineBlockOf } from './trayState';
import { useTrayState } from './useTrayState';

export function TrayApp() {
  const soloActive = useSoloStore((s) => s.active);
  const roomStatus = useMultiplayerStore((s) => s.room?.status);
  const inGame = inGameOf({ soloActive, roomStatus });
  const { state, version } = useTrayState();

  // 판 진행 중 신호는 값이 바뀔 때만 보냄
  useEffect(() => {
    getDesktop()?.setInGame(inGame);
  }, [inGame]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shouldHideOnEsc(e)) getDesktop()?.hide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="tapp-root">
      <TitleBar pinned={state.pinned} version={version} />
      <div className="tapp-body">
        <Screens hubLink={false} onlineBlock={onlineBlockOf(state)} />
      </div>
    </div>
  );
}
