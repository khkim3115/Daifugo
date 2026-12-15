# DF 트레이 앱 (desktop/)

웹과 같은 화면을 작업 표시줄 트레이에서 여는 Electron 셸. 렌더러는 저장소 루트의 트레이 빌드(`dist-tray/`)이고 `app://daifugo/tray.html` 로 엶.
혼자 하기와 온라인 대전을 웹과 같은 화면으로 함. 설계는 `docs/superpowers/specs/2026-12-14-tray-app-design.md`(⑨), 눈에 안 띄는 화면은 `2026-12-15-tray-stealth-design.md`(⑩). 설치 파일, 자동 업데이트, 릴리스는 아래 '패키징과 릴리스'.
보이는 이름을 줄인 범위: 제목 줄, 홈 제목, 창 제목(Alt+Tab), 트레이 툴팁, 트레이 메뉴 첫 줄에는 `DF`(와 버전)만 나오고 '대부호' 가 없음. 이름이 남는 곳: 시작 실패 오류 창('대부호를 시작하지 못해 종료함'), 설치 파일과 시작 메뉴 바로가기와 설정 폴더의 `Daifugo`.

- 확인한 범위: Windows 11 에서만 실행해 봄(Electron 45.7.0, Chrome 156). macOS, Linux 갈래는 코드만 있음(아래 '확인 안 함, 알려진 한계')
- 출처 `app://daifugo` 와 appId `com.khkim.daifugo` 는 동결 계약임(루트 CLAUDE.md)

## 구조

```
desktop/
  main.js            main 프로세스. Electron 에 잇기만 하고 판정은 lib 순수 모듈에 맡김
  preload.js         window.dfDesktop 브리지(얼린 객체). sandbox preload 라 require('electron') 만 씀
  lib/*.cjs          순수 모듈(electron 을 require 하지 않음)
  lib/*.test.ts      그 시험. 루트 npm test 가 돌림(desktop/node_modules 없이)
  smoke/run.cjs      앱 안 스모크 실행기. 스모크 실행일 때만 main 이 require 함
  scripts/smoke.cjs  스모크 런처(임시 프로필, 실행, 판정, 표)
  assets/tray.png    트레이 아이콘(무채색, node desktop/scripts/make-icons.cjs 가 만듦)
  build/             패키징 자원(icon.png 도 make-icons.cjs 가 만듦, installer.nsh 는 제거 때 로그인 항목 정리)
  scripts/           smoke.cjs(스모크 런처), before-pack.cjs, after-pack.cjs(패키징 훅), make-icons.cjs
  release/           패키징 산출물(git 제외)
  smoke-out/         스모크 산출물(git 제외)
```

| lib 모듈 | 하는 일 |
|---|---|
| `appProtocol.cjs` | 출처 상수(APP_ORIGIN, ENTRY_URL), 스킴 특권, 파일 색인, app:// 요청 판정 |
| `trayBuildInfo.cjs` | `tray-build.json` 검증(틀리면 앱이 뜨지 않음) |
| `windowPrefs.cjs` | 트레이 창 webPreferences 공장(이 한 곳에서만 만듦) |
| `channels.cjs` | 브리지 키와 IPC 채널 이름(preload 는 같은 글자를 직접 적고 `channels.test.ts` 가 대조함) |
| `ipcGuard.cjs` | IPC 발신자 검증 |
| `navigation.cjs`, `links.cjs` | 탐색, 새 창, webview 가드와 외부 주소 허용 목록 |
| `permissions.cjs` | 권한, 다운로드, 클라이언트 인증서 |
| `windowPolicy.cjs` | blur 숨김 규칙, 트레이 클릭 경합, 렌더러 복구 판정 |
| `position.cjs` | 창 배치와 크기 맞춤 |
| `settings.cjs` | `settings.json` 정규화, 읽기, 원자적 쓰기, 저장 예약 |
| `autostart.cjs` | 로그인 항목 인자와 판정, AUMID 값 |
| `trayMenu.cjs` | 트레이 메뉴 템플릿과 라벨 |
| `update.cjs`, `compat.cjs` | 업데이트 시작 판정과 메뉴 항목, latest.yml 버전 읽기 / 호환 신호 해석, 버전 비교, 원격 글 읽기 |
| `packConfig.cjs` | 패키징 설정 값(fuses), 트레이 빌드 확인 |
| `iconArt.cjs` | 무채색 아이콘 그림과 PNG 부호화 |
| `smokeArgs.cjs`, `smokeLaunch.cjs`, `smokeResult.cjs`, `clipboardRestore.cjs` | 스모크 인자, 런처 인자와 앱 env, 판정(REQUIRED_CHECKS), 클립보드 되돌리기 |
| `mainSource.test.ts` | main.js 배선을 소스 글자로 지킴(최상위 순서, webPreferences 공장만 씀 등) |

## 실행

저장소 루트에서 함.

```bash
npm ci
npm --prefix desktop ci                        # Electron 패키지. 바이너리는 받지 않음
node desktop/node_modules/electron/install.js  # Electron 바이너리(약 100MB). 처음 한 번
npm run build:tray                             # dist-tray/ 와 tray-build.json
npm --prefix desktop start                     # 개발 실행
```

- 개발 실행의 userData 는 `%APPDATA%/Daifugo-dev` 임. 설치본과 저장소, 단일 인스턴스 잠금이 나뉨
- 렌더러 콘솔은 개발 실행의 stderr 로 중계함(`[renderer <level>] ...`). main 의 오류는 `[df] ...` 한 줄
- `DF_DEVTOOLS=1` 이면 개발 실행에서만 DevTools 를 분리 창으로 엶
- 화면은 빌드 결과를 읽으므로 웹 화면을 고친 뒤에는 `npm run build:tray` 를 다시 함
- Supabase 값은 빌드 때 루트 `.env.local`(CLAUDE.md '.env.local 만들기')에서 읽음. 없으면 온라인이 꺼진 번들(혼자 하기만 됨, CSP `connect-src 'self'`)
- `dist-tray/` 나 `tray-build.json` 이 없거나 틀리면 오류 상자 "트레이 화면 파일을 읽지 못해 종료함" 뒤 끝남(창, 트레이를 만들지 않음)

## 조작법

### 트레이 아이콘

- Windows: 좌클릭은 팝업 열기와 닫기, 우클릭은 메뉴. blur 로 숨은 지 250ms 안의 좌클릭은 무시함(아이콘을 누르며 생긴 blur 와 겹치지 않게)
- Windows 더블클릭: 팝업을 열고 그대로 둠(닫지 않음). 트레이로 연 지 500ms 안의 좌클릭은 더블클릭의 둘째 클릭으로 보고 무시함.
  Electron 이 둘째 클릭을 click 으로 주든 double-click 으로 주든, 어느 차례로 주든 창이 보인 채 남음
- macOS, Linux: 클릭하면 메뉴(메뉴에 '열기' 가 있음). 확인 안 함
- 툴팁은 `DF <버전>`

### 메뉴

위에서부터 이 순서. 구분선은 표의 빈 줄 자리에 있음.

| 항목 | 동작 |
|---|---|
| `DF <버전>` | 누를 수 없음(버전 표시) |
| 열기 | macOS, Linux 에만 있음. 팝업을 보임 |
| 업데이트 항목 | 아래 '업데이트 항목' 표. 해당할 때만 한 줄 나옴 |
| (구분선) | |
| 자동 실행 | 체크. 로그인 때 창 없이 트레이로 뜸. 패키지 실행(설치본)에서만 누를 수 있고 개발 실행과 스모크는 꺼진 채 흐림 |
| 창 고정 | 체크. 켜면 바깥을 눌러도 숨지 않음. 제목 줄의 고정 단추와 같은 값 |
| 라이트 모드 | 체크. 밝은 무채색 테마. 설정 `theme`(`dark`, `light`) |
| 투명도 | 하위 메뉴 100%, 80%, 60%, 40%(하나만 체크). 창 전체의 투명도. 설정 `opacity` |
| 위치 초기화 | 저장한 위치와 크기를 지우고 보이는 중이면 아이콘 쪽에 기본 크기로 다시 놓음. 저장 위치가 있을 때만 누를 수 있음 |
| (구분선) | |
| 웹에서 열기 | 배포 주소(`https://khkim3115.github.io/Daifugo/`)를 시스템 브라우저로 엶 |
| 의견 보내기 | 이 저장소의 새 이슈 화면을 시스템 브라우저로 엶 |
| (구분선) | |
| 종료 | 앱을 끝냄. 앱을 끝내는 길은 이것 하나 |

Windows 는 우클릭마다 메뉴를 새로 만들어 자동 실행 체크가 그 순간의 OS 상태를 따름.

#### 업데이트 항목

| 항목 | 언제 | 동작 |
|---|---|---|
| `업데이트 설치 (v<버전>)` | Windows 설치본이 새 버전을 받아 둠 | 누르면 조용히 설치함(설치 창 없음). 앱이 잠깐 사라졌다가 설치가 끝나면 다시 뜸. 누르기 전에는 강제 재시작이 없음 |
| `새 버전 받기 (v<버전>)` | macOS 에서 최신 릴리스 `latest.yml` 의 버전이 더 높음 | 릴리스 화면을 시스템 브라우저로 엶. macOS 는 자동 업데이트 없음 |
| `업데이트 필요` | 호환 신호 `minTrayVersion` 이 설치 버전보다 높음(누를 수 없음) | 홈에 안내 띠가 뜨고 온라인 방 만들기와 참가가 막힘. 혼자 하기는 그대로 |

우선순위는 받은 업데이트, macOS 새 버전, 업데이트 필요 순이고 한 번에 한 줄만 나옴. 개발 실행과 스모크는 업데이트와 원격 확인을 하지 않음(패키지 실행만).

### 팝업 창

- 프레임 없음, 늘 위, 작업 표시줄에 없음. 최소화, 최대화, 전체 화면 없음. 크기 조절은 됨(기본 280x400, 최소 260x340, 작업영역보다 크면 줄임). 창 배경은 테마 바탕색(어두움 `#0b0b0d`, 밝음 `#f4f4f5`)이고 투명도는 메뉴에서 고름
  - 작업영역이 최소 크기보다 작은 화면에서는 최소 크기로 놓고 위쪽(왼쪽) 가장자리를 작업영역 안에 둠. 아래(오른쪽)가 작업영역 밖으로 나갈 수 있음
- 맨 위 제목 줄: 버전(`v0.1.0`), 고정 단추, ✕(숨김). 제목 줄을 끌어 창을 옮김. 화면은 웹과 같은 컴포넌트를 쓰고 트레이 빌드에만 들어가는 `src/tray/stealth.css` 가 무채색, 작은 글자, 작은 카드로 덮음
- 숨기는 길: ✕, Esc, OS 닫기(Alt+F4 등), 바깥 클릭(blur), 트레이 좌클릭
  - Esc 는 한글 조합 중, 키 반복, Ctrl, Alt, Meta 와 함께 누른 경우는 숨기지 않음
- 바깥 클릭으로 숨지 않는 때
  - 창 고정, DevTools 열림, 판 진행 중(혼자 하기 판이 있거나 온라인 방에 있음, 대기실 포함)
  - 보인 뒤 300ms 안. 이때 온 blur 는 300ms 가 지난 뒤 창이 여전히 포커스를 잃었으면 숨김(앱 시작 때 보인 창은 그대로 둠)
- 판 진행 중에는 숨겨도 타이머를 늦추지 않음(background throttling 끔). 봇 호출, 시간 초과, 재조회가 밀리지 않게 함. 판이 끝나면 되돌림
- 위치
  - 저장 위치가 없으면 트레이 아이콘 쪽에 놓음(아이콘이 작업영역 위쪽 절반이면 그 아래, 아니면 그 위. 아이콘 위치를 모르면 작업영역 오른쪽 아래). 작업영역 가장자리와 8px 띄움
  - 사용자가 옮기거나 크기를 바꾸면 사각형을 저장하고 다음 표시 때 그대로 놓음(그 사각형과 가장 많이 겹치는 디스플레이의 작업영역 안으로 맞춤)
  - 보이는 중에 디스플레이가 붙거나 빠지거나 배율이 바뀌면 다시 놓음
- 렌더러가 죽으면 판 진행 중 값을 비우고 화면을 다시 읽음. 다시 읽은 뒤 10초 안에 또 죽으면 다시 읽지 않음(아래 '알려진 한계')

### 자동 실행

- 로그인 항목 인자는 `--hidden`(창 없이 트레이만 뜸). Windows 는 등록 때와 같은 인자로 물어야 체크가 맞게 나옴
- 로그인 항목은 패키지 실행에서만 씀. 개발 실행과 스모크는 이 PC 의 로그인 항목을 바꾸지 않음
- Windows 설치본은 첫 실행 때 켬(`settings.json` 의 `autostartDefaultApplied` 로 한 번만). macOS 는 기본 끔이고 체크 상태를 설정에 적음(확인 안 함)
- 개발 실행과 스모크에서는 메뉴의 '자동 실행' 이 늘 꺼진 채 흐림(설치본에서만 켜짐)

### 두 번째 실행

- 단일 인스턴스임. 이미 떠 있으면 두 번째 실행은 떠 있는 팝업을 보이고 바로 끝남
- `--hidden` 이 붙은 두 번째 실행(로그인 자동 실행)은 아무것도 하지 않음
- 개발 실행(`Daifugo-dev`)과 설치본은 userData 가 달라 잠금도 따로임

### 설정 (`<userData>/settings.json`)

| 키 | 뜻 |
|---|---|
| `pinned` | 창 고정 |
| `bounds` | 사용자가 옮기거나 크기를 바꾼 창 사각형(x, y, width, height 정수). 없으면 null |
| `autostartDefaultApplied` | 자동 실행 기본값을 이미 적용함(첫 실행 아님) |
| `macAutostart` | macOS 자동 실행 체크(Windows 는 OS 가 원본이라 적지 않음) |
| `theme` | `dark`(기본) 또는 `light`. 그 밖 값은 `dark` |
| `opacity` | 창 투명도 100, 80, 60, 40 중 하나. 그 밖 값은 100(손으로 고친 값 때문에 창이 안 보이게 되지 않음) |

- 바뀌면 300ms 뒤 마지막 값을 한 번 씀(같은 폴더 임시 파일에 쓴 뒤 rename). 끝낼 때와 Windows 로그오프 때 남은 것을 바로 씀. 쓰기 실패는 stderr 한 줄만 남김
- 파일이 없으면 첫 실행. 못 읽거나 JSON 객체가 아니면 기본값으로 시작하되 첫 실행으로 보지 않음(자동 실행 기본값을 다시 켜지 않음). 모르는 키는 버리고 틀린 값은 그 키만 기본값

## 패키징과 릴리스

저장소 루트에서 함. 서명 인증서는 없음(Windows SmartScreen 경고가 뜰 수 있음).

```bash
npm ci
npm --prefix desktop ci
npm run build:tray                              # 패키지에 담을 dist-tray/ 와 tray-build.json
npm --prefix desktop run dist -- --win          # desktop/release/ 에 Daifugo-Tray-Setup.exe, .blockmap, latest.yml, win-unpacked/
npm --prefix desktop run dist -- --mac          # macOS 에서만. Daifugo-Tray.dmg (Apple Silicon 용)
```

- `dist` 는 `electron-builder --publish never` 임(업로드는 워크플로가 함). beforePack 훅이 `dist-tray/` 와 `tray-build.json` 을 확인하고, afterPack 훅이 fuses(RunAsNode, NODE_OPTIONS, inspect 인자 끔, asar 에서만 앱 로드)를 굽고 macOS 는 ad-hoc 서명을 함
- 설치 파일은 원클릭 사용자 단위 설치(NSIS). 이 PC 에서는 설치 파일을 실행하지 않고 `win-unpacked/` 로 검사함
- 아이콘은 `node desktop/scripts/make-icons.cjs` 로 `assets/tray.png`, `build/icon.png` 를 다시 만듦(무채색, 카드 그림 아님)

### 패키지 내용 확인

```bash
node desktop/node_modules/@electron/asar/bin/asar.mjs list desktop/release/win-unpacked/resources/app.asar
node desktop/node_modules/@electron/fuses/dist/bin.js read --app desktop/release/win-unpacked/Daifugo.exe
```

- asar 에는 `main.js`, `preload.js`, `lib/`, `smoke/run.cjs`, `node_modules/electron-updater` 가 있고 `scripts/`, `release/`, `smoke-out/`, `*.test.ts` 는 없어야 함. 화면은 asar 밖 `resources/renderer/`(`tray.html`, `tray-build.json`)
- fuses: RunAsNode 끔, EnableNodeOptionsEnvironmentVariable 끔, EnableNodeCliInspectArguments 끔, OnlyLoadAppFromAsar 켬
- 출력의 색 코드와 Windows 역슬래시는 워크플로가 지우고 봄

### 패키지 앱 스모크

```bash
npm --prefix desktop run smoke -- --exe=release/win-unpacked/Daifugo.exe
```

`--exe` 경로는 `desktop/` 기준임(npm 이 그 폴더에서 돌림). 앱이 패키지 모드로 떠서 `resources/renderer` 를 읽고, 필수 검사 16개는 개발 스모크와 같음. 로그인 항목은 건드리지 않음.

### 릴리스 절차

1. `desktop/package.json` 의 version 을 올려 main 에 머지
2. 사용자 확인 뒤 `gh release create tray-vX.Y.Z --target main`(태그는 `tray-v` + version 과 같아야 함. 다르면 워크플로가 멈춤)
3. `.github/workflows/desktop-release.yml` 이 돌아 자산 넷(`Daifugo-Tray-Setup.exe`, `.blockmap`, `latest.yml`, `Daifugo-Tray.dmg`)을 그 릴리스에 올림. 올라간 것 확인

릴리스 빌드는 repo Variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 로 번들을 만들고 비었으면 빌드 전에 멈춤. 푸시와 PR 은 가짜 값으로 패키징만 검사함(드라이런).

### 설정 폴더와 제거

- 설치본의 설정 폴더는 `%APPDATA%/Daifugo`(`settings.json`). 개발 실행은 `%APPDATA%/Daifugo-dev` 로 따로임
- 제거하면 로그인 항목(`HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 과 `...\Explorer\StartupApproved\Run` 의 `com.khkim.daifugo` 값)을 지움. 업데이트 설치 때는 지우지 않음(`build/installer.nsh`, 업데이트 여부 `isUpdated` 로 가름)
- 설정 폴더는 제거해도 남음(다시 설치하면 설정을 이어 씀). 지우려면 손으로 지움
- 제거해도 `%LOCALAPPDATA%\daifugo-desktop-updater`(받아 둔 설치 파일 캐시, 약 120MB)가 남음. 손으로 지워도 됨

## 스모크

```bash
npm run build:tray                 # 저장소 루트
npm --prefix desktop run smoke     # 시간 제한은 -- --timeout=<10~90>(초, 기본 60)
```

- 런처(`scripts/smoke.cjs`)가 `%TEMP%/df-smoke-<nonce>/` 를 만들고(`profile` 은 앱 userData, `tmp` 는 앱의 TMP, TEMP) `--df-smoke` 인자로 실제 앱을 띄움.
  앱은 `tray.html?smoke` 로 열어 검사를 차례로 돌린 뒤 `smoke-out/result.json`(과 `screenshot.png`)을 쓰고 트레이 메뉴 '종료' 로 끝남
- 런처 판정(`lib/smokeResult.cjs` 의 judgeSmoke): 시간 초과 없음, 앱 exit 0, result.json 의 nonce 가 런처 것과 같음, 필수 검사가 다 있고 모든 검사가 ok,
  실행 뒤 새 `df-smoke-*` 임시 폴더 없음. 통과면 exit 0. 판정과 사유는 `smoke-out/summary.json` 과 콘솔 표
- 런처는 Electron 을 내려받지 않음. 앱 env 에서 `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, `ELECTRON_DISABLE_SECURITY_WARNINGS`, `DF_DEVTOOLS`,
  `ELECTRON_FORCE_IS_PACKAGED` 를 빼고 Electron 보안 경고를 켬
- 스모크 실행에서 앱은
  - 원격 요청을 모두 기록하고 취소함(`app:`, `devtools:`, `data:` 와 렌더러 루트 안 `file:` 만 지나감)
  - 허용 목록 주소도 열지 않고 기록만 함
  - 로그인 항목 쓰기를 기록 전용 대체 함수로 바꿈
  - 오류 상자를 띄우지 않음(stderr 한 줄과 exit 1)
- 앱 안 45초 감시 타이머가 먼저 울리면 그때까지의 결과에 `runner` 실패를 더해 끝냄. 런처 시간 제한을 넘기면 앱을 PID 로 끔
- 시간: 이 PC 에서 앱 안 약 2초, 런처 전체 약 2.5초. CI(windows-latest)는 앱 안 약 3초, 전체 약 4.5초

### 필수 검사 (REQUIRED_CHECKS 순서)

result.json 과 콘솔 표는 이 순서로 정렬함. 실제로 도는 순서는 다름(클립보드 쓰기에 포커스가 필요해 permissions 를 트레이 단계보다 먼저 돌림).

| 검사 | 확인하는 것 |
|---|---|
| `boot` | 진입 URL `app://daifugo/tray.html?smoke`, 창이 보임, `#root` 렌더, 제목 줄 `v<버전>`(getAppInfo 버전이 앱 버전과 같음), 홈 화면, 허브 링크와 PWA 띠 없음 |
| `webPreferences` | 실제 창의 contextIsolation, sandbox 가 true, nodeIntegration 이 false. webSecurity, allowRunningInsecureContent, webviewTag, nodeIntegrationInWorker, nodeIntegrationInSubFrames, experimentalFeatures 가 안전한 값 |
| `sandboxEffective` | preload 가 본 `process.sandboxed`, `contextIsolated` 가 true, 페이지에 `require`, `process` 없음 |
| `bridge` | `window.dfDesktop` 키가 계약 목록(`lib/channels.cjs` 의 DF_DESKTOP_KEYS)과 같음 |
| `cspMeta` | CSP meta 가 head 에 하나이고 `tray-build.json` 의 csp.meta 와 같음 |
| `cspHeader` | `tray.html` 과 AI 워커 스크립트 응답이 200, CSP 헤더가 csp.header 와 같음, nosniff |
| `protocol` | 루트 밖 탈출(인코딩 변형 포함), 루트 안 파일로 가는 `..%2f`, 없는 파일, 루트 `/`, `tray-build.json`, 다른 호스트 9건이 404 와 nosniff. POST 가 405 와 `Allow: GET, HEAD` |
| `ai` | AI 모듈 워커가 답했고(메인 스레드 폴백이 아님) 낸 행동이 그 판에서 합법 |
| `navigation` | 앱 밖 탐색이 막히고 창 URL 이 그대로, `window.open` 이 null, 허용 목록 주소만 열기 기록 1건 |
| `permissions` | 클립보드 쓰기 허락, 알림과 위치 거부, 그 밖 허락 0, 원래 클립보드 되돌리기 성공 |
| `securityWarnings` | 콘솔에 Electron 보안 경고 0 |
| `consoleErrors` | 콘솔 error 0, CSP 위반 보고 0 |
| `noNetwork` | 가드 탐침(`https://probe.invalid/`)이 막히고 원격 요청 기록이 그 하나뿐. 다른 검사가 다 끝난 뒤(결과를 쓰기 직전) 판정함 |
| `tray` | 메뉴 라벨이 플랫폼별 목록과 같음, 버전 줄, '자동 실행', '위치 초기화' 가 비활성, 트레이 클릭으로 숨김과 보임, 유예 뒤 blur 로 숨김, 판 진행 중이면 blur 로 안 숨고 스로틀 끔, 판이 끝나면 되돌림 |
| `loginItem` | 로그인 항목 쓰기 0번(대체 함수가 끝까지 그대로) |
| `screenshot` | 보이는 창을 찍어 색이 8개 이상(검은 화면 거부). `smoke-out/screenshot.png` |

`tray` 검사는 main 의 트레이 클릭 처리 함수를 직접 부르고 blur 는 이벤트로 냄. 실제 아이콘 클릭과 더블클릭은 손으로 확인함.

### 스모크 주의

- **OS 포커스**: 클립보드 쓰기와 트레이 클릭 단계는 창에 포커스가 있어야 함. 실행 중 약 2~4초 동안 다른 창을 누르면 트레이 창이 정상 동작으로 숨어
  permissions, tray, screenshot 이 실패할 수 있음. 손대지 않고 다시 돌리면 됨(permissions, screenshot 은 한 번 다시 보이고 재시도함)
- **클립보드**: permissions 검사는 실행마다 다른 표지(`df-smoke-<nonce>`)를 `navigator.clipboard.writeText` 로 쓰고, 그 표지가 OS 클립보드에 닿기를
  기다린 뒤 읽어 둔 원래 내용을 되돌림
  - 되돌리는 형식은 글(text/plain), HTML, RTF, PNG 넷뿐임. 파일 목록(탐색기에서 복사) 같은 다른 형식은 사라짐
  - 검사 도중 앱이 죽으면(런처가 시간 초과로 끄는 경우 등) 되돌리지 못함. 감시 타이머로 끝날 때는 되돌린 뒤 끝냄(검사의 되돌리기와 겹쳐도 한 번만 돎)
  - 손으로 클립보드 실험을 할 때는 원래 클립보드를 먼저 따로 저장해 둠
- **Ctrl+C**: 런처를 Ctrl+C 로 멈추면 `%TEMP%/df-smoke-<nonce>` 가 남을 수 있음. 손으로 지움(다음 실행 판정은 실행 앞뒤 목록을 견주므로 남은 폴더 때문에 실패하지는 않음)
- **CI**: `.github/workflows/ci.yml` 의 `tray-smoke` 잡(windows-latest)이 `.invalid` 가짜 Supabase 값으로 빌드해 돌리고 `smoke-out` 을 아티팩트 `tray-smoke` 로 올림.
  Electron 바이너리는 캐시함

## 보안 기본선

| 항목 | 값 | 지키는 곳 |
|---|---|---|
| 렌더러 격리 | webPreferences 는 정확히 `{ preload, contextIsolation: true, sandbox: true, nodeIntegration: false }`. `app.enableSandbox()` 를 단일 인스턴스 잠금보다 먼저 부름 | `windowPrefs.cjs`, `mainSource.test.ts`, 스모크 webPreferences, sandboxEffective |
| 스킴 특권 | `{ standard, secure, supportFetchAPI }` 셋. 서비스 워커, CORS, bypassCSP 특권 없음 | `appProtocol.cjs`, `mainSource.test.ts` |
| app:// 처리기 | 시작 때 만든 색인의 파일만 내줌(일반 파일만, MIME 표 밖 확장자 제외). 호스트 `daifugo` 만, GET, HEAD 만(그 밖 405), 없거나 루트 밖이거나 `tray-build.json` 이면 404 | `appProtocol.cjs`, 스모크 protocol |
| 응답 헤더 | 모든 응답에 nosniff, 200 에 CSP 헤더(meta 판에 `frame-ancestors 'none'` 을 더함) | `main.js` serveApp, 스모크 cspHeader |
| CSP | `default-src 'none'`, script, style, font 는 `'self'`, img 는 `'self' data:`, connect-src `'self'`(Supabase 값이 있으면 그 https, wss 출처를 더함), worker-src `'self'`, manifest-src, base-uri, form-action, object-src `'none'`. 빌드가 meta 와 `tray-build.json` 에 같은 값을 넣고 인라인 script, style 이 없는지 봄 | `scripts/trayBuild.ts`, 스모크 cspMeta |
| fail-closed | `tray-build.json` 이 없거나 틀리거나 `tray.html` 이 없으면 처리기, 창, 트레이를 만들지 않고 끝냄 | `trayBuildInfo.cjs`, `main.js` loadRenderer |
| 브리지 | 얼린 `window.dfDesktop` 다섯 키(getAppInfo, hide, onState, setInGame, setPinned). ipcRenderer 노출 없음. 값은 main 이 검증하고 틀리면 무시함 | `preload.js`, `channels.cjs`, 스모크 bridge |
| IPC | `createGuardedIpc` 로만 등록. 트레이 창 메인 프레임(`app://daifugo/`)에서 온 메시지만 받음 | `ipcGuard.cjs`, `mainSource.test.ts` |
| 탐색 | 창 안 탐색은 `app://daifugo/` 안만. 새 창과 webview 거부. https `khkim3115.github.io` 와 `github.com/khkim3115/Daifugo` 아래만 시스템 브라우저로 엶 | `navigation.cjs`, `links.cjs`, 스모크 navigation |
| 권한 | app:// 의 `clipboard-sanitized-write` 만 허락. 장치(HID, USB, 시리얼) 권한 거부, 다운로드 막음, 클라이언트 인증서 안 고름 | `permissions.cjs`, 스모크 permissions |
| 메뉴, DevTools | 애플리케이션 메뉴 없음. DevTools 는 개발 실행에서 `DF_DEVTOOLS=1` 일 때만 | `main.js`, `mainSource.test.ts` |

## 문제 해결

- **Electron 바이너리 없음**: 스모크가 "Electron 바이너리 없음" 으로 끝나거나 `npm --prefix desktop start` 가 electron 을 찾지 못하면 `npm --prefix desktop ci` 뒤
  `node desktop/node_modules/electron/install.js` 를 함. `--prefix` 와 인자 없는 `install` 조합은 쓰지 않음(Windows npm 이 저장소 루트로 가는 링크를 만듦)
- **업데이트가 안 옴**: 업데이트는 패키지 실행(설치본)과 Windows 에서만 돎. 오류는 stderr 에 `[df] updater: ...` 한 줄만 남기는데, 설치본은 GUI 앱이라 터미널에서 띄우지 않으면 stderr 가 보이지 않음(PowerShell 에서 `Daifugo.exe` 를 직접 실행하면 보임. 먼저 떠 있는 트레이 앱을 메뉴 '종료' 로 끔. 두 번째 실행은 기존 창만 보이고 끝남). 새 릴리스 직후 몇 분에서 수십 분은(publish 잡이 windows 와 mac 잡을 둘 다 기다리고 mac 러너는 10분 넘게 대기할 수 있음) 릴리스에 `latest.yml` 이 아직 없어 오류가 나고 1시간 뒤 다시 확인함. 첫 확인은 시작 10초 뒤임. 릴리스 잡이 실패하면 `gh run rerun <run-id> --failed`, 고치는 동안 `gh release edit <tag> --draft` 로 숨김, 태그와 version 이 다르면 릴리스와 태그를 지우고 version 을 고쳐 다시 만듦(모두 사용자 확인 뒤) 받은 뒤에는 메뉴의 '업데이트 설치' 를 누름
- **'업데이트 필요' 가 뜸**: 호환 신호 `https://khkim3115.github.io/Daifugo/tray-compat.json` 의 `minTrayVersion` 이 설치 버전보다 높음. 새 설치 파일을 받아 설치함(자동 업데이트가 받아 둔 것이 있으면 '업데이트 설치'). 신호 응답이 이상하면(404, 너무 큼, JSON 아님, 응답 없음) 값을 바꾸지 않고 1시간 뒤 다시 읽음
- **macOS 에서 새 버전 안내만 나옴**: 자동 업데이트가 없어 메뉴 '새 버전 받기' 로 릴리스에서 dmg 를 받아 바꿈. dmg 는 Apple Silicon 용뿐임
- **패키징이 "트레이 빌드 확인 실패" 로 멈춤**: 루트에서 `npm run build:tray` 를 먼저 함
- **오류 상자 "트레이 화면 파일을 읽지 못해 종료함"**: 루트에서 `npm run build:tray`. 이유는 stderr 의 `[df] ...` 줄에 있음
- **실행해도 창이 안 뜸(단일 인스턴스)**: 이미 떠 있는 앱이 있으면 새 실행은 그 창을 보이고 끝남. 작업 표시줄의 숨은 아이콘 영역까지 트레이 아이콘을 찾아봄.
  로그인 자동 실행(`--hidden`)으로 뜬 앱은 창 없이 트레이에만 있음
- **끄기**: 메뉴 '종료' 가 정상 길. 멈춘 앱은 PID 로 끔
  - PID 찾기(PowerShell): `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Select-Object ProcessId, ParentProcessId, ExecutablePath`.
    실행 파일이 이 저장소의 `desktop\node_modules\electron\dist\electron.exe` 이고 부모가 electron 이 아닌 것이 main 프로세스임
  - 끄기: `taskkill /PID <pid> /T /F`(Git Bash 에서는 `taskkill //PID <pid> //T //F`)
  - 이미지 이름(`taskkill /IM electron.exe`)으로 끄지 않음. 같은 이름의 다른 Electron 실행까지 꺼짐
- **온라인 화면이 꺼져 있음**: 빌드 때 `.env.local` 이 없었음. 값을 넣고 `npm run build:tray` 를 다시 함
- **온라인 방에서 봇 차례가 늦음**: 트레이 앱의 봇 호출은 df-ai 허용 출처(`src/engine/botHandler.ts` 의 ALLOWED_ORIGINS)에 `app://daifugo` 가 든 판이
  배포돼 있어야 CORS 를 지남. 아니면 호출이 실패하고 시간 초과 처리로 이어 감
- **스모크가 permissions, tray, screenshot 에서 가끔 실패**: 위 '스모크 주의' 의 포커스. 실행 중 다른 창을 누르지 않고 다시 돌림

## 확인 안 함, 알려진 한계

- **자동 업데이트의 실제 동작**(0.1.0 설치본이 다음 버전을 받아 설치함)은 다음 릴리스 때 봄. 설치 파일 설치와 제거도 이 PC 에서 하지 않음
- **macOS, Linux 실행 전체**. dmg 는 Apple Silicon 뿐(macos-latest 가 arm64)이고 CI 에서 만들어지는지만 봄. macOS 갈래는 코드만 있고 다음이 빠졌거나 모름
  - 애플리케이션 메뉴를 없애서 Edit 메뉴가 없음(복사, 붙여넣기 단축키가 안 될 수 있음)
  - `app.dock.hide()`, `activate` 처리 없음
  - 트레이 아이콘이 템플릿 이미지가 아님(메뉴 막대 색에 맞춰 바뀌지 않음)
  - 메뉴 '열기' 가 앱을 앞으로 가져오는지 모름
- **Windows 트레이 아이콘 더블클릭**은 손으로 확인 안 함. click 과 double-click 이 어느 차례로 와도 보인 채 남도록 처리하고 `lib/windowPolicy.test.ts` 가 차례를 흉내 내어 봄
- **렌더러가 10초 안에 두 번 죽으면** 두 번째는 다시 읽지 않아 빈 창이 남음(stderr 로그만). 메뉴 '종료' 뒤 다시 실행함
- **스모크 POSIX 갈래 미확인**: 런처가 TMPDIR 을 설정하지 않아 Chromium 임시 파일이 시스템 임시 폴더로 갈 수 있음. 시간 초과 때 SIGKILL 을 main PID 에만 보내 자식 프로세스가 남을 수 있음
- **스모크 클립보드**: 되돌리는 형식이 넷뿐이고 검사 도중 앱이 죽으면 되돌리지 못함(위 '스모크 주의')
- **Ctrl+C 로 멈춘 스모크**는 `%TEMP%/df-smoke-<nonce>` 를 남길 수 있음(손으로 지움)
- **protocol 검사의 점 세그먼트**: `../package.json`, `%2e%2e/package.json` 꼴 주소는 Chromium 이 처리기에 닿기 전에 `/package.json` 으로 접음.
  그래서 스모크에서는 색인에 없는 파일의 404 로만 보이고, 처리기의 점 세그먼트 거부는 접히지 않는 `..%2f`, `%5c` 꼴과 `lib/appProtocol.test.ts` 가 봄
- **트레이와 웹 탭은 출처가 달라** 닉네임, 익명 세션이 따로임. 같은 사람이 둘 다 띄워 한 방에 들어가면 다른 사람 둘로 보임
