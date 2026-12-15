# 트레이 앱 설계 (#9, 배포는 #10)

> 2026-12-14 사용자 결정: 웹 화면 재사용, 혼자 하기와 온라인 둘 다, 이슈를 둘로 나눔(#9 앱 본체, #10 배포), Windows 설치 파일과 macOS dmg.
> 형제 레포(요트다이스, 나인 멘스 모리스, 스플렌더, 십이장기)의 `desktop/` 을 읽고 정함. 형제 레포는 읽기만 함.

## 목적

점심시간 대부호를 브라우저 탭을 찾지 않고 작업 표시줄 트레이에서 바로 엶. 같은 계열 게임처럼 트레이에 상주하고, 로그인 때 자동 실행되고, 스스로 업데이트함.

- 목표: 트레이 아이콘을 누르면 팝업이 뜨고 혼자 하기와 온라인 대전을 웹과 같은 화면으로 함. 혼자 하기는 인터넷 없이 됨. Windows 설치 파일과 자동 업데이트, macOS dmg
- 하지 않음: 트레이 전용 작은 화면, 라이트 테마(웹이 다크 하나뿐), 투명도 조절(⑩ 2026-12-15-tray-stealth-design.md 로 바뀜: 라이트 모드와 투명도를 넣음), 보스키(스플렌더), 내 차례 알림, 웹 탭과 트레이 사이의 세션 공유
- 실패로 보는 것
  - 렌더러가 Node, 파일, 앱 밖 주소에 닿음
  - 트레이 앱에 웹 전용 요소(PWA 알림, 설치 버튼, 허브 링크)가 보임
  - 혼자 하기가 오프라인에서 안 됨
  - 트레이 사용자가 방장인 온라인 방에서 봇 차례가 멈춤
  - 이미 설치된 트레이 앱에 '업데이트가 필요함'을 알릴 방법이 없음(요트다이스 #69 의 교훈)
  - 스모크나 개발 실행이 이 PC 의 로그인 항목이나 `%TEMP%` 를 바꿈

## 제약

- 규칙 코드는 `src/core` 그대로. 트레이는 화면, 스토어, AI 를 웹과 같은 모듈로 씀
- `desktop/lib` 는 electron 을 import, require 하지 않음. 루트 `npm test` 가 `desktop/node_modules` 없이 돌아야 함
- df-ai 재배포, GitHub 이슈 만들기, 릴리스 발행, 허브 레포 수정은 사용자 확인 뒤
- 화면, 코드, 문서에 다른 상용 카드 게임 이름을 쓰지 않음(`src/naming.test.ts`)
- 이 PC 는 Windows. macOS 는 CI 에서 dmg 가 만들어지는지만 봄(실행은 '확인 안 함'으로 적음)

## 방식

| 방식 | 판단 |
|---|---|
| A. 웹 화면 재사용, 레포 안 번들을 `app://daifugo` 로 엶 | 채택. 화면 코드가 하나라 웹을 고치면 트레이도 따라옴. 대부호는 손패 최대 18장, 자리 최대 6개라 작은 전용 화면이 맞지 않음. 대신 창이 형제 앱보다 큼(세로로 긴 팝업) |
| B. 트레이 전용 작은 화면(십이장기, 스플렌더 방식, 폭 250~340px) | 버림. 카드와 자리를 작은 창에 새로 그려야 하고 화면 코드가 둘이 됨 |
| C. 배포 주소(https://khkim3115.github.io/Daifugo/)를 띄우는 셸 | 버림. 원격 코드가 셸 창에서 돌고, 오프라인 혼자 하기가 서비스 워커에 기대고, app:// 출처 방식과 다름 |

## 설계

### 1. 동결 계약 (CLAUDE.md 에 적음)

- 출처 `app://daifugo`, 진입 `tray.html`. localStorage(닉네임, 지난 방 코드)와 Supabase 익명 세션이 이 출처에 묶임. 바꾸면 설치한 사람의 저장값과 세션이 사라짐
- appId(Windows AUMID) `com.khkim.daifugo`. 로그인 항목, 업데이트, 알림 묶음이 이 값을 씀
- 트레이 앱은 화면 번들을 앱 안에 담아 쓰므로 웹 배포가 닿지 않음. 공개 RPC 시그니처 계약(CLAUDE.md '멀티플레이')이 설치본에도 적용됨

### 2. 트레이 빌드 (저장소 루트)

- 진입: 루트 `tray.html` → `src/tray/main.tsx` → `TrayApp`
- 설정: `vite.tray.config.ts`(웹 `vite.config.ts` 와 따로). `base: './'`, VitePWA 없음, `publicDir: false`(PWA 아이콘, 매니페스트가 복사되지 않게), `worker: { format: 'es' }`, 출력 `dist-tray/`(이미 .gitignore 에 있음). 진입과 루트는 이 파일 위치에서 절대 경로로 풂(실행 위치와 무관)
- 스크립트: 루트 `npm run build:tray`
- 빌드 가드(양방향, 십이장기 `scripts/trayBuild.ts` 방식)
  - 트레이 빌드에 `virtual:pwa-register*`, `src/main.tsx`, `src/ui/PwaStatus.tsx`, `src/ui/InstallButton.tsx` 가 들어오면 빌드 실패. 워커 하위 빌드에도 같은 가드
  - 웹 빌드에 `src/tray/**` 가 들어오면 빌드 실패
- CSP: 빌드가 만들어 `tray.html` 의 meta 와 `dist-tray/tray-build.json` 에 같은 값을 넣음. 헤더 판은 meta 판에 `frame-ancestors 'none'` 을 더한 것
  ```
  default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
  connect-src 'self' https://<supabase 호스트> wss://<supabase 호스트>; worker-src 'self';
  manifest-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'
  ```
  Supabase 값이 없는 빌드는 `connect-src 'self'`. df-ai 는 같은 호스트의 `/functions/v1/` 이라 따로 적지 않음. React 의 style 속성은 CSSOM 으로 들어가 `style-src 'self'` 에 걸리지 않음(빌드 결과에 인라인 `<style>`, `<script>` 가 없는지 빌드가 검사)
- `tray-build.json`: CSP 두 판, Supabase 출처(없으면 null), 빌드 시각. main 이 읽어 검증하고 틀리면 창을 만들지 않고 안내 뒤 끝냄(fail-closed). 처리기는 이 파일을 내주지 않음
- Supabase 값: 로컬은 `.env.local`, CI 스모크는 `.invalid` 가짜 값(환경 변수로만), 릴리스는 repo Variables(deploy.yml 과 같은 값)

### 3. 화면 공유

- 화면 고르기(지금 `App.tsx` 의 혼자 하기, 대기실, 게임, 혼자 하기 설정, 홈 분기와 `Toasts`)를 웹과 트레이가 같이 쓰는 컴포넌트로 뺌. 웹 `App` 은 그것에 `PwaStatus` 를 더하고, `TrayApp` 은 제목 줄을 더함
- 홈의 허브 링크와 설치 버튼은 트레이에서 그리지 않음. 트레이 빌드가 `InstallButton` 을 아예 import 하지 않게 웹 쪽에서 넣어 주는 모양으로 바꿈(구체 모양은 구현 몫)
- 제목 줄(`TrayApp` 맨 위, 끌기 영역): '대부호' 와 앱 버전, 창 고정 토글, ✕(숨김). CSS 클래스는 `tapp-` 접두사 (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜): 제목 줄에 이름을 보이지 않고 버전만
- 렌더러는 `window.dfDesktop` 이 없으면(브라우저에서 `tray.html` 을 연 개발 화면) 제목 줄 버전과 단추가 아무것도 하지 않음. 따로 흐름을 만들지 않음
- Esc: 창을 숨김. IME 조합 중, 키 반복, Ctrl/Alt/Meta 와 함께 누른 경우는 숨기지 않음
- '판 진행 중' 신호: 혼자 하기 판이 있거나(`soloStore.active`) 온라인 방에 있으면(`multiplayerStore.room` 이 있음, 대기실 포함) 렌더러가 `setInGame(true)` 를 보냄. 바뀔 때만 보냄

### 4. 셸 (`desktop/`)

구성: `main.js`, `preload.js`, `lib/*.cjs`(순수 모듈)와 `lib/*.test.ts`, `smoke/`(앱 안 스모크 실행기), `scripts/smoke.cjs`(런처), `assets/tray.png`(`public/pwa-64x64.png` 사본), `package.json`, `README.md`.

- **패키지**: 이름 `daifugo-desktop`, productName `Daifugo`, version `0.1.0`, `main: main.js`, `type` 필드 없음(CJS), engines node `>=22.12`. 의존성은 `electron` ^45(dev, 패치는 lock 으로 고정)뿐. 배포 의존성은 #10 에서 더함
- **app:// 처리기**
  - 스킴 특권은 `{ standard, secure, supportFetchAPI }` 셋(십이장기에서 AI 모듈 워커가 이 셋으로 동작함을 확인함). 서비스 워커 특권은 주지 않음
  - 시작 때 `dist-tray/`(패키지 실행은 `resources/renderer`)를 훑어 파일 색인을 만들고 색인에 있는 파일만 내줌
  - 호스트는 `daifugo` 와 정확히 같아야 함. GET, HEAD 만(그 밖은 405). 없거나 루트 밖이거나 `tray-build.json` 이면 404
  - MIME 표 밖 확장자는 색인에 넣지 않음. 응답마다 `X-Content-Type-Options: nosniff`, 200 응답에 CSP 헤더
- **렌더러 격리**: webPreferences 는 정확히 `{ preload, contextIsolation: true, sandbox: true, nodeIntegration: false }` 이고 `lib/windowPrefs.cjs` 한 곳에서 만듦. `app.enableSandbox()` 를 단일 인스턴스 잠금보다 먼저 부름
- **preload 노출 면** `window.dfDesktop`(얼린 객체): `getAppInfo()`(앱 버전, electron, platform), `setInGame(bool)`, `setPinned(bool)`, `hide()`, `onPinned(cb)` (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜): `onState(cb)`. 채널은 `df-*`. 값은 main 이 검증하고 틀린 값은 무시함. IPC 는 트레이 창의 메인 프레임에서 온 것만 받음
- **탐색, 새 창, 권한**
  - 창 안 탐색은 `app://daifugo/` 안에서만. 새 창은 모두 거부. https 허용 목록(`khkim3115.github.io`, `github.com/khkim3115/Daifugo`)만 시스템 브라우저로 엶. webview 거부
  - 권한은 `clipboard-sanitized-write` 하나만 허락(대기실 초대코드 복사). 그 밖은 거부. 다운로드 막음. 클라이언트 인증서는 고르지 않음
- **창**
  - 프레임 없음, 처음엔 숨김, 크기 조절 가능, 최소 380x520, 기본 440x760(작업영역보다 크면 줄임), 작업 표시줄에 없음, 늘 위, 배경 `#0f1f17`, 최대화와 전체 화면 불가 (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜: 최소 260x340, 기본 280x400, 배경 `#0b0b0d`/`#f4f4f5`)
  - 위치: 저장 위치가 없으면 트레이 아이콘 쪽(아이콘이 화면 아래쪽 절반이면 그 위, 위쪽 절반이면 그 아래), 작업영역 안으로 맞춤. 사용자가 옮기거나 크기를 바꾸면 위치와 크기를 저장하고 다음에 그대로 엶(가장 많이 겹치는 디스플레이의 작업영역 안으로 맞춤)
  - 바깥 클릭(blur)으로 숨김. 숨기지 않는 때: 창 고정, DevTools 열림, 보인 뒤 300ms 안, 판 진행 중(`setInGame(true)`)
  - 판 진행 중에는 숨겨도 `webContents.setBackgroundThrottling(false)` 로 둠(숨긴 창의 타이머가 늦어져 봇 호출, 시간 초과, 재조회가 밀리지 않게). 판이 끝나면 되돌림
  - ✕, Esc, OS 닫기는 숨김. 앱을 끝내는 길은 트레이 메뉴 '종료' 하나
  - Windows: blur 로 숨은 지 250ms 안의 트레이 좌클릭은 무시(아이콘 클릭이 낳은 blur 와 경합)
- **트레이**
  - Windows: 좌클릭은 팝업 열기와 닫기, 우클릭은 메뉴. macOS, Linux: 클릭은 메뉴(메뉴에 '열기')
  - 메뉴: `대부호 <버전>` (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜): `DF <버전>` 에 라이트 모드, 투명도, 업데이트 항목이 더해짐 (누를 수 없음), 열기(macOS, Linux), 구분선, 자동 실행, 창 고정, 위치 초기화(저장 위치가 있을 때만), 구분선, 웹에서 열기, 의견 보내기(이 저장소 새 이슈 화면), 구분선, 종료. 업데이트 항목은 #10 에서 더함
  - 형제 앱의 '혼자 하기', '온라인 대전' 메뉴는 두지 않음(홈 화면에 둘 다 있음). '라이트 모드' 도 없음 (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜: 라이트 모드와 투명도 항목을 둠)
- **단일 인스턴스**: 두 번째 실행은 떠 있는 팝업을 보이고 끝남. `--hidden` 이 붙은 두 번째 실행은 아무것도 안 함
- **자동 실행**: 로그인 항목 인자 `--hidden`(창 없이 트레이만). 로그인 항목은 패키지 실행에서만 씀(개발 실행과 스모크는 이 PC 의 로그인 항목을 안 바꿈, 메뉴의 '자동 실행' 은 꺼진 채 보임). Windows 설치본은 첫 실행 때 켬(형제 앱과 같음). macOS 는 기본 끔
- **설정** `<userData>/settings.json`: 창 고정, 저장 위치와 크기, 자동 실행 기본값을 적용했는지, macOS 자동 실행 체크. 바뀌면 300ms 뒤 한 번 씀(임시 파일에 쓴 뒤 rename), 끝낼 때와 로그오프 때 남은 것을 씀. 못 읽으면 기본값으로 시작하고 첫 실행으로 보지 않음
- **개발 실행**: 루트에서 `npm run build:tray` 뒤 `npm --prefix desktop start`. userData 는 `%APPDATA%/Daifugo-dev`. `DF_DEVTOOLS=1` 이면 개발 실행에서만 DevTools. `dist-tray/` 나 `tray-build.json` 이 없으면 오류 상자로 `build:tray` 를 안내하고 끝냄
- **설치 명령**: `npm --prefix desktop ci`. `--prefix` 와 인자 없는 `install` 조합은 쓰지 않음(Windows npm 이 저장소 루트로 가는 링크를 만듦, 십이장기 README '실행')

### 5. 온라인 (df-ai 허용 출처)

- `src/engine/botHandler.ts` 의 `ALLOWED_ORIGINS` 에 `app://daifugo` 를 더하고 시험(`botHandler.test.ts`)으로 고정함
- 재배포: CLAUDE.md '배포 절차'대로(`npm run build:ai`, sha256, 사용자 승인, `deploy_edge_function`, 받은 내용 sha256 대조). 출처를 더하기만 하므로 웹 사용자에게는 영향 없음. #9 의 손 확인(트레이에서 온라인 판) 전에 함
- 확인할 것: app:// 페이지의 fetch 가 보내는 `Origin` 이 `app://daifugo` 인지. 구현 첫 단계에서 로컬 echo 서버로 실제 값을 잼(서버 변경 없음). 형제 앱 중 app:// 에서 Edge Function 을 부른 예가 없음
  - `null` 이 오면 허용 목록에 `'null'` 을 더하는 쪽으로 감(내 판단). df-ai 는 쿠키를 쓰지 않고 bearer JWT 와 `df_is_member` 로 막으므로 CORS 가 보호 경계가 아님. main 에서 헤더를 고치거나 봇 호출을 main 으로 돌리는 길은 보안 기본선과 브리지 계약을 넓혀서 버림. 이 판단은 df-ai 배포 승인 때 함께 보임
- 손 확인(내 판단): 실제 값으로 빌드한 트레이 앱을 방장으로, AI 만 넣은 방에서 한 판. 사용자가 트레이 앱에서 누르고, 함수 로그(df-ai 200)와 Supabase REST, Auth, Realtime 동작은 내가 봄
- 트레이와 웹 탭은 익명 세션, 닉네임이 따로임(출처가 다름). 같은 사람이 둘 다 띄워 같은 방에 들어가면 다른 사람 둘로 보임. 이번 범위에서는 그대로 둠

### 6. 스모크 (`npm --prefix desktop run smoke`)

실제 앱을 이번 실행만의 임시 프로필로 띄워 `tray.html?smoke` 로 검사하고, 결과를 `desktop/smoke-out/result.json` 에 쓴 뒤 트레이 메뉴의 '종료' 로 끝냄. 판정은 런처가 파일로 함. 십이장기 24개 검사 중 대부호에 필요한 것으로 줄임.

| 검사 | 확인하는 것 |
|---|---|
| `boot` | 진입 URL, `#root` 렌더, 제목 줄의 '대부호' 와 버전 (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜): 버전만, 홈 화면(허브 링크, 설치 버튼이 없음) |
| `webPreferences` | 실제 창의 값이 격리 세 키(contextIsolation, sandbox, nodeIntegration)와 같고 기본값 키가 안전한 값. preload 는 `getLastWebPreferences()` 가 돌려주지 않아 보지 않음(구현 때 잼) |
| `sandboxEffective` | preload 가 본 `process.sandboxed`, `contextIsolated`, 페이지에 `require`, `process` 없음 |
| `bridge` | `window.dfDesktop` 키가 계약 목록과 같음 |
| `cspMeta`, `cspHeader` | meta 가 하나이고 `tray-build.json` 과 같음. `tray.html` 과 AI 워커 응답의 CSP 헤더, nosniff |
| `protocol` | 루트 밖 탈출(인코딩 변형 포함), 없는 파일, `tray-build.json`, 다른 호스트 → 404, POST → 405. `..`, `%2e%2e` 세그먼트는 Chromium 이 처리기에 닿기 전에 접으므로(구현 때 잼) 처리기의 거부는 접히지 않는 `..%2f`, `%5c` 꼴로 보고 나머지는 `appProtocol.test.ts` 가 봄 |
| `ai` | AI 모듈 워커가 답했고(메인 스레드 폴백이 아님) 낸 행동이 그 판에서 합법 |
| `navigation` | 앱 밖 탐색, `window.open` 이 막히고 허용 목록 주소만 열기 기록 1번(스모크는 열지 않고 기록) |
| `permissions` | 클립보드 쓰기만 허락, 알림과 위치 거부 |
| `securityWarnings`, `consoleErrors` | Electron 보안 경고 0, 콘솔 error 0 |
| `noNetwork` | 앱과 페이지가 낸 원격 요청 0(가드가 기록하고 취소) |
| `tray` | 메뉴 라벨이 플랫폼별 목록과 같음, 숨김과 다시 열기, 판 진행 중이면 blur 로 숨지 않음 |
| `loginItem` | 로그인 항목 쓰기 0번 |
| `screenshot` | 보이는 창을 찍음(검은 화면 거부) → `screenshot.png` |

- 통과 조건: 시간 초과 없음, 앱 exit 0, 결과의 nonce 가 런처 것과 같음, 필수 검사가 다 있고 모두 ok, 실행 뒤 새 `df-smoke-*` 임시 폴더 없음
- 런처는 Electron 을 내려받지 않음(바이너리가 없으면 `node desktop/node_modules/electron/install.js` 안내). 앱 env 에서 `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS` 등을 뺌
- CI: `ci.yml` 에 `tray-smoke` 잡(windows-latest, `.invalid` 가짜 값 빌드, Electron 바이너리 캐시, `smoke-out` 을 아티팩트로 올림)

### 7. 배포 (#10, #9 뒤)

- **electron-builder 26**: appId `com.khkim.daifugo`, productName `Daifugo`, 표시 이름 '대부호'. (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜: 시작 메뉴 이름은 `Daifugo`) NSIS 원클릭 사용자 단위 설치 `Daifugo-Tray-Setup.exe`, dmg `Daifugo-Tray.dmg`(LSUIElement, ad-hoc 서명). `extraResources`: `../dist-tray` → `renderer`. publish: github(`khkim3115/Daifugo`), 업로드는 워크플로의 `gh` 가 함(`--publish never`)
- **패키징 훅**: beforePack 은 `dist-tray/` 와 `tray-build.json` 이 있는지 확인. afterPack 은 fuses(RunAsNode, NODE_OPTIONS, inspect 인자 끔, asar 에서만 앱 로드)와 macOS ad-hoc 서명
- **자동 업데이트**(Windows 설치본만): electron-updater, 자동으로 받고 설치는 메뉴 '업데이트 설치'로만(강제 재시작 없음), 1시간마다 확인. 상태는 순수 모듈과 시험. 제거할 때 로그인 항목을 지움(업데이트 때는 안 건드림)
- **호환 신호**: 웹 `public/tray-compat.json`(`{ "minTrayVersion": "0.1.0" }`, 배포 주소 `/Daifugo/tray-compat.json`). main 이 시작 10초 뒤, 그다음 하루마다(실패면 1시간 뒤) 읽음(시간 제한 30초, 64KB 상한). 설치 버전이 낮으면 메뉴에 '업데이트 필요', 홈에 안내 띠를 보이고 온라인 방 만들기와 참가를 막음(혼자 하기는 그대로). 서버 규칙이나 RPC 를 옛 설치본이 못 따라가게 바꿀 때 이 값을 올림(CLAUDE.md '설치본 호환' 에 적음)
- **macOS**: 자동 업데이트 없음. 최신 릴리스의 `latest.yml` 버전이 더 높으면 메뉴에 '새 버전 받기'(릴리스 화면을 엶)
- **릴리스 워크플로** `.github/workflows/desktop-release.yml`: PR(desktop, 트레이 빌드 파일이 바뀌면 패키징만 검사), workflow_dispatch(드라이런), release published(`tray-v*` 만 업로드). Node 24, actions v7. Windows 잡: 버전 일치(태그와 `desktop/package.json`), 패키지 내용(asar, renderer), 패키지된 앱으로 스모크, exe, latest.yml, blockmap 업로드. macOS 잡: dmg 와 codesign 검사, dmg 업로드
- **버전**: 트레이는 `desktop/package.json` 버전과 태그 `tray-vX.Y.Z`. 웹 버전과 따로
- **첫 릴리스 뒤**: 웹 홈에 트레이 앱 받기 링크(`releases/latest/download/Daifugo-Tray-Setup.exe`, dmg. 트레이와 설치한 PWA 에서는 숨김), 허브 카드 tags 에 '트레이 앱'(허브 이슈, PR, squash 머지). 릴리스 발행과 허브 수정은 사용자 확인 뒤

### 8. 시험 (vitest 먼저)

- `vitest.config.ts` include 에 `desktop/lib/**/*.test.ts` 를 더함
- 순수 모듈 시험: appProtocol(요청 판정, 호스트 정확 일치, 메서드, MIME, 탈출 변형), windowPrefs(정확히 네 키), navigation(허용 목록), permissions, windowPolicy(blur 숨김 규칙, 판 진행 중, 트레이 클릭 경합), position(아이콘 쪽 배치, 클램프, 저장 위치와 크기), settings(정규화, 원자적 쓰기), trayMenu(플랫폼별 라벨), autostart(인자, 패키지 실행에서만), 스모크 판정(필수 검사 목록)
- 트레이 빌드 도구 시험: CSP 문자열, 두 방향 가드, `tray-build.json` 형식
- main.js 배선은 소스 검사 시험으로 핵심만 지킴(windowPrefs 공장만 씀, `enableSandbox` 가 잠금보다 먼저)

### 9. 문서

- CLAUDE.md: Commands(`build:tray`, desktop start, smoke), Layering(`src/tray/`, `desktop/`), 동결 계약(출처, appId), '트레이 앱' 절(보안 기본선, 빌드 가드, 스모크), 배포 이슈에서 '설치본 호환'
- `desktop/README.md`: 구조, 실행, 조작법, 스모크 표, 보안 기본선, 문제 해결(Electron 바이너리, 단일 인스턴스, PID 로 끄기)
- PLAN.md 이슈 표와 결정 기록, LEDGER.md

## 이슈 나누기

- **#9 트레이 앱 본체**: 위 1~6, 8, 9. 브랜치 `feat/9-tray-app`. 끝나면 code-review 1회, main squash 머지
- **#10 트레이 앱 배포**: 위 7. #9 위에서 시작. 첫 릴리스 `tray-v0.1.0`, 웹 받기 링크, 허브 태그까지. 이슈는 2026-12-14 사용자 확인 뒤 만듦

## 사용자 결정 밖에서 내 판단으로 정한 것

- 판 진행 중(혼자 하기 판, 온라인 방 대기실 포함)에는 바깥 클릭으로 숨기지 않고, 숨겨도 타이머를 늦추지 않음
- 트레이 메뉴에 '혼자 하기', '온라인 대전', '라이트 모드' 를 두지 않음. 투명도 조절도 없음 (⑩ 2026-12-15-tray-stealth-design.md 로 바뀜: 라이트 모드와 투명도를 둠)
- Windows 설치본은 첫 실행 때 자동 실행을 켬(형제 앱과 같음)
- NSIS 는 원클릭 사용자 단위 설치(십이장기 #22 계획과 같음. 스플렌더, 나인 멘스 모리스는 설치 폴더를 고르는 방식)
- 호환 신호가 '업데이트 필요' 이면 온라인 방 만들기와 참가를 막음(혼자 하기는 그대로)
- 스모크는 필수 검사 16개로 줄임. `--net`(실서버 연결) 스모크는 두지 않고 손 확인으로 대신함
- Origin 이 `null` 일 때의 대응, 손 확인 방식(위 5절)

## 구현에 맡기는 것

- 화면 고르기 컴포넌트와 홈의 허브 링크, 설치 버튼을 웹 쪽에서 넣는 구체 모양
- 스모크 실행기의 내부 구조(십이장기를 줄여 옮기되 파일을 그대로 베끼지 않음)
- 트레이 아이콘을 16x16 으로 줄이는 방법, 오류 상자 문구
