// 웹 앱 진입: 화면 고르기(Screens)에 허브 링크, 설치 버튼, 트레이 앱 받기 링크, PWA 상태 표시를 더함
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useSoloStore } from '../store/soloStore';
import { InstallButton } from './InstallButton';
import { PwaStatus } from './PwaStatus';
import { Screens } from './Screens';
import { TrayDownload } from './TrayDownload';

export function App() {
  const status = useMultiplayerStore((s) => s.room?.status);
  const soloActive = useSoloStore((s) => s.active);
  return (
    <>
      <Screens hubLink installSlot={
          <>
            <InstallButton />
            <TrayDownload />
          </>
        } />
      <PwaStatus onHome={!soloActive && status === undefined} />
    </>
  );
}
