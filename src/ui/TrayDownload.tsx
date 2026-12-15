// 웹 홈의 트레이 앱 받기 링크. 설치한 PWA 에서는 숨김. 트레이 번들에는 넣지 않음(WEB_ONLY_MODULES)
import { TRAY_DOWNLOAD } from '../lib/display';
import { useStandalone } from './useStandalone';

export function TrayDownload() {
  const standalone = useStandalone();
  if (standalone) return null;
  return (
    <p className="tray-download">
      <a href={TRAY_DOWNLOAD.windows} rel="noopener">
        Windows 트레이 앱 받기
      </a>
      <a href={TRAY_DOWNLOAD.mac} rel="noopener">
        macOS
      </a>
    </p>
  );
}
