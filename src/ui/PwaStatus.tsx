// 서비스 워커 등록(앱 전체에서 여기 한 곳)과 알림. 알림은 홈에서만 띄움
// (업데이트는 새로고침이라 진행 중인 판을 날리고 온라인 방에서 빼냄)
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PwaStatus({ onHome }: { onHome: boolean }) {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (!offlineReady || !onHome) return;
    const t = window.setTimeout(() => setOfflineReady(false), 6000);
    return () => window.clearTimeout(t);
  }, [offlineReady, onHome, setOfflineReady]);

  if (!onHome || (!offlineReady && !needRefresh)) return null;
  return (
    <div className="pwa-toast" role="status">
      {needRefresh ? (
        <>
          <span>새 버전이 준비됐습니다.</span>
          <button type="button" className="primary" onClick={() => void updateServiceWorker(true)}>
            업데이트
          </button>
          <button type="button" className="ghost" onClick={() => setNeedRefresh(false)} aria-label="알림 닫기">
            ✕
          </button>
        </>
      ) : (
        <>
          <span>오프라인 준비 완료. 이제 인터넷 없이도 혼자 하기를 할 수 있습니다.</span>
          <button type="button" className="ghost" onClick={() => setOfflineReady(false)} aria-label="알림 닫기">
            ✕
          </button>
        </>
      )}
    </div>
  );
}
