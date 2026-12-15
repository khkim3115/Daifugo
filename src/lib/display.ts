// 보드게임 모음(허브) 주소와 설치한 앱(독립 창) 판단

// 유저 사이트 루트(khkim3115/khkim3115.github.io). 이 게임은 그 아래 /Daifugo/ 라 '../' 로도 가지만 절대 주소로 씀
export const HUB_URL = 'https://khkim3115.github.io/';

// 트레이 앱 설치 파일(최신 릴리스). 끝 파일 이름은 desktop/package.json 의 artifactName 과 같아야 함
const RELEASE_LATEST = 'https://github.com/khkim3115/Daifugo/releases/latest/download/';
export const TRAY_DOWNLOAD = {
  windows: `${RELEASE_LATEST}Daifugo-Tray-Setup.exe`,
  mac: `${RELEASE_LATEST}Daifugo-Tray.dmg`,
} as const;

export interface DisplayEnv {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: object;
}

// 설치한 앱으로 열었는지 판단함. iOS 홈 화면 앱은 display-mode 대신 navigator.standalone 을 씀
export function isStandalone(env: DisplayEnv | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  if (!env) return false;
  if (env.matchMedia?.('(display-mode: standalone)').matches) return true;
  return (env.navigator as { standalone?: boolean } | undefined)?.standalone === true;
}
