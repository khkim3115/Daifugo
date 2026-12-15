# 트레이 앱 배포 (#10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 트레이 앱을 옆자리에서 게임으로 보이지 않는 작은 무채색 화면으로 바꾸고(앞 6단계), Windows 설치 파일, 자동 업데이트, 호환 신호, macOS dmg, 릴리스 워크플로, 웹 받기 링크를 갖춰 첫 릴리스 `tray-v0.1.0` 을 낼 수 있게 함(뒤 8단계).

**Architecture:** 화면은 웹과 같은 컴포넌트에 트레이 빌드에만 들어가는 CSS(`src/tray/stealth.css`)를 입힘. 테마, 투명도, 업데이트 상태는 main 이 갖고 브리지 `onState` 한 키로 렌더러에 보냄(키 다섯 유지). 판정은 모두 `desktop/lib/*.cjs` 순수 모듈과 vitest 에 두고 `main.js` 는 잇기만 함. 패키징은 electron-builder 26(NSIS 원클릭 사용자 단위, dmg), 업데이트는 electron-updater 6(설치본 Windows 만), 업로드는 워크플로의 `gh` 가 함.

**Tech Stack:** Electron 45, electron-builder `^26.18.0`, electron-updater `^6.8.11`, @electron/fuses `^2.1.3`, @electron/asar `^4.3.4`, React 19, Vite 6, TypeScript, vitest 2, GitHub Actions(Node 24, actions v7)

**Spec:** `docs/superpowers/specs/2026-12-15-tray-stealth-design.md`(눈에 안 띄는 화면, 승인), `docs/superpowers/specs/2026-12-14-tray-app-design.md` 7절(배포)

**참고(읽기만):** 요트다이스 `khkim3115/YachtDice_Helper` 의 `desktop/package.json` build, `.github/workflows/desktop-release.yml`, `desktop/main.js` 업데이트 부분(이 PC 에 없음, `gh api repos/khkim3115/YachtDice_Helper/contents/<경로>` 로 읽음). 그대로 베끼지 않고 형제 레포는 고치지 않음.

**진행 기록:** 각 Task 검토가 끝나면 컨트롤러가 `docs/progress/LEDGER.md` 오늘 절에 한 줄, 필요하면 `docs/progress/PLAN.md` ⑩ 줄을 고쳐 커밋함(구현 에이전트 몫 아님).

## Global Constraints

- 동결 계약: 출처 `app://daifugo`, 진입 `tray.html`, appId `com.khkim.daifugo`. 이번에 더해 동결: productName `Daifugo`(설정 폴더 `%APPDATA%/Daifugo`), 설치 파일 `Daifugo-Tray-Setup.exe`, dmg `Daifugo-Tray.dmg`, 태그 `tray-vX.Y.Z`
- 보안 기본선(CLAUDE.md '트레이 앱')은 풀지 않음: webPreferences 정확히 네 키, `app.enableSandbox()`, 스킴 특권 셋, app:// 처리기 규칙, CSP, 얼린 `window.dfDesktop` 다섯 키, `createGuardedIpc`, 탐색과 권한 처리기, 스모크 필수 검사 16개(`REQUIRED_CHECKS` 그대로)
- `window.dfDesktop` 키는 Task 3 뒤 `getAppInfo, hide, onState, setInGame, setPinned`. 새 키를 더하지 않음
- `desktop/lib/*.cjs` 는 `electron`, `electron-updater`, `@electron/*` 를 require 하지 않음. 루트 `npm test`, `npm run typecheck` 는 `desktop/node_modules` 없이 통과
- 웹 화면은 바꾸지 않음(Task 13 의 받기 링크만 예외, ⑨ 설계 7절). 트레이 전용 코드는 `src/tray/` 에, 웹 전용 새 모듈은 `scripts/trayBuild.ts` 의 `WEB_ONLY_MODULES` 에 더함
- 트레이 창과 OS 에 보이는 글자에 '대부호' 를 쓰지 않음(제목 줄, 창 제목, 툴팁, 트레이 메뉴). 이름 표시는 `DF`, 메뉴 첫 줄과 툴팁은 `DF <버전>`
- 무채색 값(설계 2절): 어두움 바탕 `#0b0b0d`, 밝음 바탕 `#f4f4f5`. 창 기본 280x400, 최소 260x340. 투명도 단계 100, 80, 60, 40
- 설치: `npm --prefix desktop ci`, 의존성 추가는 `desktop/` 안에서 `npm install <pkg>@<범위>`. `npm --prefix desktop install`(인자 없음)은 쓰지 않음
- 트레이 앱 끄기는 PID 로만(`taskkill //PID <pid> //T //F`). 이 PC 에 설치 파일을 실행하지 않음(최종 확인점에서 사용자 승인 뒤에만)
- 다른 상용 카드 게임 이름을 쓰지 않음(`src/naming.test.ts`)
- 코드 주석과 문서는 한국어 음슴체, 주석은 짧은 명사구나 '~함'. 가운뎃점(U+00B7), 꺾쇠따옴표, 엠대시와 엔대시를 쓰지 않음. 화면 문구는 웹과 같은 합니다체
- 커밋: `<type>(<scope>): <대상 + 내용 + 추가/수정> (#10)`, scope 는 desktop, tray, ui, ci, docs. 끝에 빈 줄 뒤 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Task 마다 push
- 비밀값(서명 인증서, 토큰)은 쓰지 않고 적지 않음. 릴리스 빌드의 Supabase 값은 repo Variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- 검증 플랫폼은 Windows. macOS 갈래는 CI 의 dmg 잡으로만 봄(손 확인 안 함)

## Review Focus

1. **업데이트 설치를 눌렀는데 창이 안 닫혀 설치가 멈춤**: `quitAndInstall` 은 창을 먼저 닫는데 `close` 처리기가 `isQuitting` 이 false 면 막음. 설치 전에 `isQuitting = true` 여야 함 → Task 10 `mainSource.test.ts` '업데이트 설치는 isQuitting 을 먼저 켬'
2. **호환 신호 응답이 이상함**(GitHub Pages 404 HTML, 10MB 파일, 응답 없음, JSON 아님): 앱이 멈추거나 '업데이트 필요' 가 잘못 켜지면 안 되고 1시간 뒤 다시 봄 → Task 7 `compat.test.ts` 의 `readRemoteText`, `parseCompat` 사례
3. **280x400 에서 가로 스크롤**(닉네임 16자, 6명 판, 손패 18장, 결과 표): 가로 스크롤 없음 → Task 5 스모크 screenshot 검사에 `.tapp-body` 의 `scrollWidth <= clientWidth` 를 더하고, 나머지 화면은 캡처로 봄
4. **손으로 고친 settings.json**(`theme: 'blue'`, `opacity: 5`): 창이 거의 투명해져 못 찾게 되면 안 됨. 단계 밖 값은 기본(dark, 100) → Task 1 `settings.test.ts`
5. **개발 실행과 스모크에서 업데이트나 원격 확인이 돎**: 개발 PC 에서 설치를 시도하거나 noNetwork 검사가 깨지면 안 됨 → Task 8 `update.test.ts` 의 `shouldStartUpdater`, `shouldCheckRemote`, Task 10 `mainSource.test.ts` 'electron-updater 는 startUpdater 안에서 판정 뒤에만 require'

---

## A. 눈에 안 띄는 트레이 화면

### Task 1: 설정의 테마와 투명도, 창 크기

**Files:**
- Modify: `desktop/lib/settings.cjs`, `desktop/lib/position.cjs`
- Test: `desktop/lib/settings.test.ts`, `desktop/lib/position.test.ts`

**Interfaces:**
- Produces(`settings.cjs`): `Settings` 에 `theme: 'dark' | 'light'`, `opacity: 100 | 80 | 60 | 40`. `DEFAULT_SETTINGS.theme = 'dark'`, `DEFAULT_SETTINGS.opacity = 100`. 새 export `THEMES = Object.freeze(['dark', 'light'])`, `OPACITY_STEPS = Object.freeze([100, 80, 60, 40])`, `THEME_BACKGROUND = Object.freeze({ dark: '#0b0b0d', light: '#f4f4f5' })`
- Produces(`position.cjs`): `DEFAULT_SIZE = { width: 280, height: 400 }`, `MIN_SIZE = { width: 260, height: 340 }`

- [ ] **Step 1: 실패하는 시험**

`settings.test.ts` 에 더함:
- `'theme 은 light 만 그대로, 나머지는 dark'`: `'light'` → `'light'`, `'dark'`, `'LIGHT'`, `'blue'`, `1`, 없음 → `'dark'`
- `'opacity 는 네 단계만 그대로, 나머지는 100'`: `80`, `60`, `40` 은 그대로. `5`, `0`, `81`, `'80'`, `null`, `NaN`, 없음 → `100`
- `'깨진 파일이면 theme dark, opacity 100'`: 기존 깨진 파일 사례에 두 키 기대를 더함
- `'THEME_BACKGROUND 는 설계 값'`: `{ dark: '#0b0b0d', light: '#f4f4f5' }`

`position.test.ts`: 440, 760, 380, 520 을 쓰는 기대를 새 값으로 바꾸고 `'fitSize 는 260x340 아래로 줄이지 않음'`(작업영역 200x300 이면 260x340) 을 더함

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/settings.test.ts desktop/lib/position.test.ts`
Expected: FAIL (theme, opacity 없음, 크기 다름)

- [ ] **Step 3: 구현**

`normalizeSettings` 에 두 키를 더함(`src.theme === 'light' ? 'light' : 'dark'`, `OPACITY_STEPS.includes(src.opacity) ? src.opacity : 100`). JSDoc `Settings` typedef 갱신

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run desktop/lib && npm run typecheck`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/settings.cjs desktop/lib/settings.test.ts desktop/lib/position.cjs desktop/lib/position.test.ts
git commit -m "feat(desktop): 설정 테마와 투명도 정규화, 창 기본 280x400 최소 260x340 수정 (#10)"
```

---

### Task 2: 트레이 메뉴의 이름, 라이트 모드, 투명도

**Files:**
- Modify: `desktop/lib/trayMenu.cjs`, `desktop/smoke/run.cjs`(`expectedMenuLabels` 만)
- Test: `desktop/lib/trayMenu.test.ts`

**Interfaces:**
- Consumes: Task 1 `OPACITY_STEPS`
- Produces: `APP_LABEL = 'DF'`, `titleLabel(version) => 'DF ' + version`, `TRAY_LABELS.light = '라이트 모드'`, `TRAY_LABELS.opacity = '투명도'`, `opacityLabel(step: number): string`(`'80%'`). `TrayMenuState` 에 `theme`, `opacity`, `TrayMenuActions` 에 `setTheme(theme: 'dark' | 'light')`, `setOpacity(step: number)`
- 메뉴 순서(Windows): 첫 줄(비활성), `-`, 자동 실행, 창 고정, 라이트 모드, 투명도(하위 메뉴), 위치 초기화, `-`, 웹에서 열기, 의견 보내기, `-`, 종료. Windows 밖은 첫 줄 뒤에 '열기'

- [ ] **Step 1: 실패하는 시험**

- `'첫 줄은 DF 와 버전'`: `titleLabel('0.1.0') === 'DF 0.1.0'`, 템플릿 `[0].enabled === false`
- `'라벨 순서(win32, darwin)'`: `menuLabels` 가 위 순서와 같음
- `'라이트 모드 체크는 theme 을 따르고 누르면 setTheme'`: theme light 면 `checked: true`. `click({ checked: true })` 는 `setTheme('light')`, `click({ checked: false })` 는 `setTheme('dark')`
- `'투명도 하위 메뉴는 네 라디오, 지금 값 하나만 체크'`: 라벨 `['100%', '80%', '60%', '40%']`, `type: 'radio'`, opacity 60 이면 60% 만 checked. 60% 의 click 은 `setOpacity(60)`
- `'어느 라벨에도 대부호가 없음'`: 하위 메뉴까지 훑음

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/trayMenu.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

투명도 항목은 `{ label: TRAY_LABELS.opacity, submenu: [...] }`. `menuLabels` 는 하위 메뉴 부모 라벨만 냄(그대로). 스모크 `expectedMenuLabels` 를 새 순서로 고침(라벨은 상태와 무관하므로 main 배선 전에도 맞음. 라이트 모드와 투명도 click 은 Task 4 전까지 누르지 않음)

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run desktop/lib/trayMenu.test.ts && npm run build:tray && npm --prefix desktop run smoke`
Expected: PASS, 필수 검사 16개 ok(tray 검사의 첫 줄이 `DF 0.1.0`)

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/trayMenu.cjs desktop/lib/trayMenu.test.ts desktop/smoke/run.cjs
git commit -m "feat(desktop): 트레이 메뉴 이름 DF, 라이트 모드, 투명도 하위 메뉴 추가 (#10)"
```

---

### Task 3: 화면 상태 브리지 onState

**Files:**
- Modify: `desktop/lib/channels.cjs`, `desktop/preload.js`, `desktop/main.js`(상태 보내기와 appInfo 만), `src/tray/desktop.ts`, `src/tray/TitleBar.tsx`, `src/tray/TrayApp.tsx`, `CLAUDE.md`('트레이 앱' 보안 기본선의 키 목록 한 줄)
- Create: `src/tray/trayState.ts`, `src/tray/useTrayState.ts`
- Test: `desktop/lib/channels.test.ts`, `src/tray/trayState.test.ts`, `desktop/lib/mainSource.test.ts`

**Interfaces:**
- Produces(`channels.cjs`): `DF_DESKTOP_KEYS = ['getAppInfo', 'hide', 'onState', 'setInGame', 'setPinned']`, `CHANNELS.state = 'df-state'`(`CHANNELS.pinned` 은 없앰)
- Produces(`desktop.ts`): `type TrayTheme = 'dark' | 'light'`, `interface TrayViewState { pinned: boolean; theme: TrayTheme; updateRequired: boolean }`, `interface AppInfo extends TrayViewState { version: string; electron: string; chrome: string; platform: string }`, `DfDesktop.onState(cb: (state: unknown) => void): () => void`
- Produces(`trayState.ts`): `DEFAULT_TRAY_STATE: TrayViewState`(false, 'dark', false), `normalizeTrayState(raw: unknown): TrayViewState`(`=== true`, `=== 'light'` 만 인정), `applyTheme(theme: TrayTheme, root: { dataset: Record<string, string | undefined> }): void`
- Produces(`useTrayState.ts`): `useTrayState(): { state: TrayViewState; version: string | null }`. getAppInfo 한 번과 onState 구독, 테마는 `document.documentElement` 에 적용
- Produces(`main.js`): `viewState(): TrayViewState`(지금은 `updateRequired: false`, Task 10 이 채움), `sendState()` 가 `sendToTray(CHANNELS.state, viewState())`. `appInfo()` 는 `{ version, electron, chrome, platform, ...viewState() }`. `setPinned` 은 `sendState()` 를 부름

- [ ] **Step 1: 실패하는 시험**

- `channels.test.ts`: 키 목록이 위 다섯, preload 글자에 `'df-state'` 가 있고 `'df-pinned'`, `onPinned` 이 없음(기존 대조 시험의 기대만 바꿈)
- `trayState.test.ts`: `normalizeTrayState(undefined)` 는 기본값. `{ pinned: true, theme: 'light', updateRequired: true }` 는 그대로. `{ pinned: 1, theme: 'LIGHT', updateRequired: 'yes' }` 는 기본값. `applyTheme('light', root)` 뒤 `root.dataset.theme === 'light'`
- `mainSource.test.ts`: `'렌더러로 상태 전체를 df-state 로 보냄'`: 소스에 `sendToTray(CHANNELS.state, viewState())` 가 있고 `CHANNELS.pinned` 가 없음

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/channels.test.ts desktop/lib/mainSource.test.ts src/tray/trayState.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

preload `onState` 는 `onPinned` 와 같은 모양(이벤트 객체를 버리고 값을 고치지 않고 넘김, 해제 함수 반환). `TitleBar` 는 props `{ pinned: boolean; version: string | null }` 로 받고 자체 구독을 없앰. `TrayApp` 이 `useTrayState()` 를 한 번 부름. CLAUDE.md 보안 기본선 줄의 `onPinned` 를 `onState` 로 고침

- [ ] **Step 4: 통과 확인**

Run: `npm test && npm run typecheck && npm run build:tray && npm --prefix desktop run smoke`
Expected: 모두 통과, 필수 검사 16개 ok(bridge 검사가 새 키 다섯으로 통과)

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/channels.cjs desktop/lib/channels.test.ts desktop/preload.js desktop/main.js desktop/lib/mainSource.test.ts src/tray CLAUDE.md
git commit -m "feat(tray): 브리지 onPinned 를 화면 상태 onState 로 바꾸고 테마 적용 추가 (#10)"
```

---

### Task 4: main 배선(창, 이름, 테마, 투명도)과 스모크

**Files:**
- Modify: `desktop/main.js`, `tray.html`, `src/tray/TitleBar.tsx`, `desktop/smoke/run.cjs`
- Test: `desktop/lib/mainSource.test.ts`

**Interfaces:**
- Consumes: Task 1 `THEMES`, `OPACITY_STEPS`, `THEME_BACKGROUND`, Task 2 `APP_LABEL`, `titleLabel`, 메뉴 상태와 동작, Task 3 `sendState()`
- Produces(`main.js`): `WINDOW_TITLE = APP_LABEL`, `setTheme(theme: unknown): void`, `setOpacity(step: unknown): void`(둘 다 단계 밖 값은 무시)

- [ ] **Step 1: 실패하는 시험(`mainSource.test.ts`)**

- `'창 제목과 툴팁은 DF'`: `WINDOW_TITLE = APP_LABEL`, `tray.setToolTip(titleLabel(app.getVersion()))`, 소스에 `'대부호'` 는 시작 실패 오류 창 문구 한 곳뿐
- `'창 배경은 테마 바탕색, 만든 뒤 저장 투명도'`: `new BrowserWindow(` 인자에 `backgroundColor: THEME_BACKGROUND[settings.theme]`, 소스에 `setOpacity(settings.opacity / 100)`
- `'테마를 바꾸면 배경색, 상태, 메뉴를 갱신'`: `function setTheme` 본문에 `setBackgroundColor(`, `sendState()`, `refreshTrayMenu()`
- `'투명도는 단계 값만'`: `function setOpacity` 본문에 `OPACITY_STEPS.includes(`

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/mainSource.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

- `main.js`: 위 기대대로 잇고 `WINDOW_BACKGROUND` 상수를 없앰. 메뉴 상태에 `theme`, `opacity`, 동작에 `setTheme`, `setOpacity`
- `tray.html`: `<title>DF</title>`(창 제목은 페이지 제목을 따라가므로 둘을 같게 둠)
- `TitleBar.tsx`: `.tapp-title` 을 없애고 `v{version}` 만
- `smoke/run.cjs`
  - boot: `page.title.includes('대부호')` 대신 `document.title === 'DF'`, `win().getTitle() === 'DF'`, 제목 줄 글자(`.tapp-bar` textContent)에 '대부호' 없음
  - tray: 단계 `themeLight`(라이트 모드 click `{ checked: true }` 뒤 페이지 `document.documentElement.dataset.theme === 'light'`), `themeDark`(되돌림), `opacity60`(하위 메뉴 '60%' click 뒤 `Math.round(w.getOpacity() * 100) === 60`), `opacity100`(되돌림)을 더함. 매 확인마다 `ctx.getMenuTemplate()` 을 새로 받음. 검사 이름과 개수는 그대로

- [ ] **Step 4: 통과 확인**

Run: `npm test && npm run typecheck && npm run build:tray && npm --prefix desktop run smoke`
Expected: 필수 검사 16개 모두 ok

- [ ] **Step 5: 커밋**

```bash
git add desktop/main.js desktop/lib/mainSource.test.ts tray.html src/tray/TitleBar.tsx desktop/smoke/run.cjs
git commit -m "feat(desktop): 창 280x400, 이름 DF, 라이트 모드와 투명도 배선, 스모크 기대 수정 (#10)"
```

---

### Task 5: 트레이 CSS

**Files:**
- Create: `src/tray/stealth.css`
- Modify: `src/tray/main.tsx`(`./tray.css` 뒤에 `./stealth.css` import), `src/tray/tray.css`(제목 줄의 금색 등 겹치는 값만 정리), `desktop/smoke/run.cjs`(screenshot 검사)
- Create(캡처): `docs/superpowers/specs/2026-12-15-tray-stealth/final/*.png`

**Interfaces:**
- Consumes: Task 3 의 `data-theme`, Task 4 의 제목 줄 마크업

- [ ] **Step 1: 스모크 기대 먼저(Review Focus 3)**

screenshot 검사 detail 에 `.tapp-body` 의 `scrollWidth`, `clientWidth` 를 더하고 `ok` 조건에 `scrollWidth <= clientWidth` 를 더함

- [ ] **Step 2: CSS 작성**

`docs/superpowers/specs/2026-12-15-tray-stealth/spike.css` 를 바탕으로 `stealth.css` 를 씀(시험 캡처로 280x400 에 들어감을 본 값). 더할 것:
- `.home-head h1 { display: none; }`(홈의 게임 이름)
- `.chat-list` 높이 3줄, 넘치면 스크롤
- 기본 280x400 에서 혼자 하기와 온라인 6명 판 모두, 채팅이 접힌 상태면 내기, 패스 단추가 세로 스크롤 없이 보임. 모자라면 간격과 글자를 더 줄임(화면 컴포넌트는 고치지 않음)
- 가로 스크롤 없음(닉네임 16자는 말줄임)

- [ ] **Step 3: 스모크**

Run: `npm run build:tray && npm --prefix desktop run smoke`
Expected: 16개 ok, screenshot 의 색 개수 8 이상, `scrollWidth <= clientWidth`

- [ ] **Step 4: 캡처**

280x400, 어두움과 밝음: 홈, 혼자 하기 6명 판, 손패 18장(3명 판), 교환, 결과, 온라인 대기실(6명), 온라인 게임(6명, 채팅 접힘과 펼침), 최소 크기 260x340 한 장. 온라인 화면은 커밋하지 않는 임시 진입(스크래치패드)에서 `useMultiplayerStore.setState` 로 가짜 방 상태를 넣어 그림(서버 연결 없음). 캡처 방법(트레이 개발 서버 `node node_modules/vite/bin/vite.js --config vite.tray.config.ts` 와 브라우저, 또는 트레이 앱)은 구현자가 고름. 각 캡처에서 가로 스크롤 없음, 기준 화면의 내기와 패스 단추가 보임을 보고에 적음

- [ ] **Step 5: 커밋**

```bash
git add src/tray desktop/smoke/run.cjs docs/superpowers/specs/2026-12-15-tray-stealth/final
git commit -m "feat(tray): 트레이 전용 무채색 CSS 와 280x400 캡처 추가 (#10)"
```

---

### Task 6: 무채색 아이콘

**Files:**
- Create: `desktop/lib/iconArt.cjs`, `desktop/scripts/make-icons.cjs`, `desktop/build/icon.png`
- Modify: `desktop/assets/tray.png`(새 그림으로 바꿈)
- Test: `desktop/lib/iconArt.test.ts`

**Interfaces:**
- Produces: `iconPixels(size: number): Uint8Array`(RGBA, 무채색 둥근 사각형에 밝은 점. 모양은 구현자), `encodePng(width: number, height: number, rgba: Uint8Array): Buffer`(node:zlib 만), `ICON_FILES = [{ file: 'assets/tray.png', size: 32 }, { file: 'build/icon.png', size: 512 }]`. 스크립트는 `ICON_FILES` 대로 씀

- [ ] **Step 1: 실패하는 시험**

- `'모든 화소가 무채색'`: 32 와 512 에서 모든 화소 `r === g === b`
- `'PNG 머리와 크기'`: `encodePng` 결과의 시그니처 8바이트, IHDR 폭과 높이
- `'커밋된 아이콘이 생성기 결과와 같음'`: `ICON_FILES` 마다 `fs.readFileSync(desktop/<file>)` 가 `encodePng(size, size, iconPixels(size))` 와 바이트 단위로 같음

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/iconArt.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현과 생성**

Run: `node desktop/scripts/make-icons.cjs`
Expected: 두 파일을 씀. 트레이 아이콘은 main 이 16x16 으로 줄임(그대로)

- [ ] **Step 4: 확인**

Run: `npx vitest run desktop/lib/iconArt.test.ts && npm run build:tray && npm --prefix desktop run smoke`
Expected: PASS, 16개 ok. 개발 실행(`npm --prefix desktop start`)으로 작업 표시줄 트레이에서 아이콘이 보이는지 한 번 캡처(끄기는 PID 로)

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/iconArt.cjs desktop/lib/iconArt.test.ts desktop/scripts/make-icons.cjs desktop/assets/tray.png desktop/build/icon.png
git commit -m "feat(desktop): 무채색 트레이 및 앱 아이콘과 생성 스크립트 추가 (#10)"
```

---

## B. 배포

### Task 7: 버전과 호환 신호 판정

**Files:**
- Create: `desktop/lib/compat.cjs`, `public/tray-compat.json`
- Test: `desktop/lib/compat.test.ts`

**Interfaces:**
- Produces:
  - `parseVersion(v: unknown): [number, number, number] | null`(`/^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/` 만)
  - `compareVersions(a: string, b: string): -1 | 0 | 1 | null`(하나라도 틀리면 null)
  - `parseCompat(text: string): { ok: true, minTrayVersion: string } | { ok: false, error: string }`
  - `isUpdateRequired(current: string, min: string): boolean`(비교 불가면 false)
  - `readRemoteText(fetchFn, url: string, opts: { timeoutMs: number, maxBytes: number }): Promise<{ ok: true, text: string } | { ok: false, error: string }>`(throw 하지 않음, AbortController 로 시간 제한, 200 대만, 본문을 읽으며 maxBytes 를 넘으면 중단)
  - 상수 `COMPAT_URL = 'https://khkim3115.github.io/Daifugo/tray-compat.json'`, `COMPAT_TIMEOUT_MS = 30000`, `COMPAT_MAX_BYTES = 65536`, `COMPAT_FIRST_DELAY_MS = 10000`, `COMPAT_OK_DELAY_MS = 86400000`, `COMPAT_RETRY_DELAY_MS = 3600000`
  - `nextCompatDelay(ok: boolean): number`
- `public/tray-compat.json`: `{ "minTrayVersion": "0.1.0" }`(웹 빌드만 복사함. 트레이 빌드는 `publicDir: false`)

- [ ] **Step 1: 실패하는 시험(Review Focus 2)**

- 버전: `'0.1.0'` 은 `[0, 1, 0]`, `'v0.1.0'`, `'0.1'`, `'0.1.0-beta'`, `' 0.1.0'`, `1` 은 null. `compareVersions('0.10.0', '0.9.9') === 1`
- `parseCompat`: 정상, 키 없음, 버전 틀림, 배열, HTML 글(`<!DOCTYPE html>`)은 `ok: false`. 모르는 키는 무시
- `readRemoteText`(가짜 fetch): 200 정상, 404 는 실패, maxBytes + 1 바이트는 실패(본문 조각 여러 개로 줌), 응답이 안 오면 `vi.useFakeTimers()` 로 timeoutMs 뒤 실패, fetch 가 throw 하면 실패. 어느 경우도 reject 하지 않음
- `nextCompatDelay(true) === 86400000`, `nextCompatDelay(false) === 3600000`
- `'웹의 tray-compat.json 은 같은 커밋의 트레이 버전보다 높지 않음'`: `public/tray-compat.json` 을 `parseCompat` 하고 `compareVersions(min, desktop/package.json version) <= 0`

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/compat.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run desktop/lib/compat.test.ts && npm run build && test -f dist/tray-compat.json`
Expected: PASS, 웹 빌드에 파일 있음. `npm run build:tray` 뒤 `dist-tray/` 에는 없음

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/compat.cjs desktop/lib/compat.test.ts public/tray-compat.json
git commit -m "feat(desktop): 버전 비교와 호환 신호 읽기 판정, 웹 tray-compat.json 추가 (#10)"
```

---

### Task 8: 업데이트 판정과 메뉴 항목

**Files:**
- Create: `desktop/lib/update.cjs`
- Modify: `desktop/lib/trayMenu.cjs`
- Test: `desktop/lib/update.test.ts`, `desktop/lib/trayMenu.test.ts`, `desktop/lib/links.test.ts`

**Interfaces:**
- Consumes: Task 7 `compareVersions`, `parseVersion`
- Produces(`update.cjs`):
  - `shouldStartUpdater({ platform, isPackaged, smoke }): boolean`(win32, 패키지, 스모크 아님)
  - `shouldCheckRemote({ isPackaged, smoke }): boolean`(패키지, 스모크 아님)
  - `UPDATE_CHECK_MS = 3600000`, `RELEASES_URL = 'https://github.com/khkim3115/Daifugo/releases/latest'`, `LATEST_YML_URL = RELEASES_URL + '/download/latest.yml'`
  - `parseLatestYmlVersion(text: string): string | null`(`version:` 줄, 따옴표 허용, `parseVersion` 이 통과하는 값만)
  - `type UpdateView = { required: boolean, downloaded: string | null, macNewer: string | null }`, `EMPTY_UPDATE_VIEW`
  - `UPDATE_LABELS = { install: '업데이트 설치', download: '새 버전 받기', required: '업데이트 필요' }`
  - `updateMenuItems(view, actions: { installUpdate(): void, openReleases(): void })`: downloaded 면 `[{ label: '업데이트 설치 (v<버전>)', click: installUpdate }]`, 아니고 macNewer 면 `[{ label: '새 버전 받기 (v<버전>)', click: openReleases }]`, 아니고 required 면 `[{ label: '업데이트 필요', enabled: false }]`, 아니면 `[]`
- Produces(`trayMenu.cjs`): `TrayMenuState.update: UpdateView`, `TrayMenuActions.installUpdate()`, `TrayMenuActions.openReleases()`. 항목은 첫 줄(과 '열기') 바로 뒤에 들어감. 항목이 없으면 템플릿은 Task 2 와 같음

- [ ] **Step 1: 실패하는 시험(Review Focus 5)**

- `shouldStartUpdater`: 8가지 조합 중 `{ win32, true, false }` 만 true. `shouldCheckRemote`: `{ true, false }` 만 true
- `parseLatestYmlVersion`: `version: 0.1.1`, `version: '0.1.1'` 은 `'0.1.1'`. 줄 없음, `version: latest` 는 null
- `updateMenuItems`: 네 경우의 라벨과 enabled, click 이 부르는 동작
- `trayMenu.test.ts`: update 가 빈 상태면 라벨이 Task 2 와 같음. downloaded 면 둘째 줄이 '업데이트 설치 (v0.1.1)'
- `links.test.ts`: `externalHref(RELEASES_URL) === RELEASES_URL`

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run desktop/lib/update.test.ts desktop/lib/trayMenu.test.ts desktop/lib/links.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run desktop/lib`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add desktop/lib/update.cjs desktop/lib/update.test.ts desktop/lib/trayMenu.cjs desktop/lib/trayMenu.test.ts desktop/lib/links.test.ts
git commit -m "feat(desktop): 업데이트 시작 판정, latest.yml 버전 읽기, 업데이트 메뉴 항목 추가 (#10)"
```

---

### Task 9: 화면의 업데이트 필요 안내와 온라인 막기

**Files:**
- Modify: `src/ui/Home.tsx`, `src/ui/Screens.tsx`, `src/tray/TrayApp.tsx`, `src/tray/trayState.ts`
- Test: `src/tray/trayState.test.ts`

**Interfaces:**
- Consumes: Task 3 `TrayViewState.updateRequired`
- Produces: `Home`, `Screens` props 에 `onlineBlock?: string | null`(웹은 넘기지 않음). 값이 있으면 홈 첫 패널에 `<p className="note" role="status">` 로 보이고 참가, 지난 방 다시 들어가기, 방 만들기 단추를 막음(혼자 하기는 그대로). `trayState.ts` 에 `UPDATE_REQUIRED_TEXT = '새 버전이 나와 온라인 방은 업데이트 뒤에 쓸 수 있습니다. 트레이 메뉴에서 업데이트를 설치하세요. 혼자 하기는 그대로 됩니다.'`, `onlineBlockOf(state: TrayViewState): string | null`

- [ ] **Step 1: 실패하는 시험**

`trayState.test.ts`: `onlineBlockOf({ ...DEFAULT_TRAY_STATE, updateRequired: true }) === UPDATE_REQUIRED_TEXT`, 기본 상태는 null

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/tray/trayState.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

`Home` 안에서 `const canOnline = online && !onlineBlock` 로 기존 `online` 조건 자리를 바꿈. 대기실과 게임 중에는 막지 않음(판을 끊지 않음)

- [ ] **Step 4: 통과 확인**

Run: `npm test && npm run typecheck && npm run build && npm run build:tray`
Expected: 통과. 웹 홈의 마크업은 `onlineBlock` 이 없을 때 그대로(`git diff` 로 조건 자리만 바뀐 것을 확인)

- [ ] **Step 5: 커밋**

```bash
git add src/ui/Home.tsx src/ui/Screens.tsx src/tray/TrayApp.tsx src/tray/trayState.ts src/tray/trayState.test.ts
git commit -m "feat(tray): 업데이트가 필요할 때 홈 안내와 온라인 방 막기 추가 (#10)"
```

---

### Task 10: main 배선(호환 신호, 자동 업데이트, macOS 새 버전)

**Files:**
- Modify: `desktop/main.js`, `desktop/package.json`, `desktop/package-lock.json`
- Test: `desktop/lib/mainSource.test.ts`

**Interfaces:**
- Consumes: Task 7 상수와 `readRemoteText`, `parseCompat`, `isUpdateRequired`, `nextCompatDelay`, Task 8 전부, Task 3 `sendState()`
- Produces(`main.js`): `updateView`(EMPTY_UPDATE_VIEW 로 시작), `startRemoteChecks()`, `startUpdater()`, `installUpdate()`. `viewState().updateRequired = updateView.required`

- [ ] **Step 1: 의존성**

Run: `cd desktop && npm install electron-updater@^6.8.11 && cd ..`
Expected: `dependencies` 에 `electron-updater`(devDependencies 아님, 패키지에 들어가야 함). `npm --prefix desktop ci` 가 그대로 됨

- [ ] **Step 2: 실패하는 시험(`mainSource.test.ts`, Review Focus 1, 5)**

- `'electron-updater 는 startUpdater 안에서 판정 뒤에만 require'`: `require('electron-updater')` 가 한 번, `function startUpdater` 본문 안, 그 앞에 `shouldStartUpdater(`
- `'업데이트 설정'`: `autoDownload = true`, `autoInstallOnAppQuit = false`, `allowPrerelease = false`. `checkForUpdatesAndNotify` 없음
- `'업데이트 설치는 isQuitting 을 먼저 켬'`: `function installUpdate` 본문에서 `isQuitting = true` 가 `quitAndInstall(false, true)` 보다 앞
- `'원격 확인은 shouldCheckRemote 뒤 readRemoteText(net.fetch'`: `startRemoteChecks` 본문에 둘이 이 순서로 있음
- `'onReady 는 창을 만든 뒤 startRemoteChecks, startUpdater 를 부름'`

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run desktop/lib/mainSource.test.ts`
Expected: FAIL

- [ ] **Step 4: 구현**

- 호환 신호: `COMPAT_FIRST_DELAY_MS` 뒤 첫 확인, 그 뒤 `nextCompatDelay(ok)`. 실패면 지난 값 유지. `required` 가 바뀌면 `sendState()`, `refreshTrayMenu()`
- macOS(`process.platform === 'darwin'`): 같은 판정 뒤 시작 10초 뒤와 `UPDATE_CHECK_MS` 마다 `LATEST_YML_URL` 을 읽어 지금 버전보다 높으면 `macNewer`. 메뉴의 '새 버전 받기' 는 `openExternal(RELEASES_URL)`
- Windows 업데이트: `update-downloaded` 에서 `downloaded = info.version`, 메뉴 갱신, 그 뒤 확인 중단. `error` 는 `logError` 만. 시작 때 한 번과 `UPDATE_CHECK_MS` 마다 `checkForUpdates().catch(...)`
- 타이머는 `before-quit` 에서 지움

- [ ] **Step 5: 통과 확인**

Run: `npm test && npm run typecheck && npm run build:tray && npm --prefix desktop run smoke`
Expected: 통과, 16개 ok(스모크는 패키지가 아니라 원격 확인, 업데이트가 돌지 않음). 개발 실행에서도 돌지 않음(판정이 패키지만)

- [ ] **Step 6: 커밋**

```bash
git add desktop/main.js desktop/lib/mainSource.test.ts desktop/package.json desktop/package-lock.json
git commit -m "feat(desktop): 호환 신호 확인, Windows 자동 업데이트, macOS 새 버전 알림 배선 (#10)"
```

---

### Task 11: 패키징과 패키지 앱 스모크

**Files:**
- Modify: `desktop/package.json`(build 설정, scripts `dist`, devDependencies), `desktop/package-lock.json`, `desktop/lib/smokeLaunch.cjs`, `desktop/scripts/smoke.cjs`, `.gitignore`(`desktop/release`)
- Create: `desktop/build/installer.nsh`, `desktop/scripts/before-pack.cjs`, `desktop/scripts/after-pack.cjs`, `desktop/lib/packConfig.cjs`
- Test: `desktop/lib/packConfig.test.ts`, `desktop/lib/smokeLaunch.test.ts`

**Interfaces:**
- Produces(`packConfig.cjs`): `FUSE_FLAGS = Object.freeze({ runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true })`, `checkRendererDir(dir: string, fs?): string[]`(오류 목록. `tray.html` 없음, `tray-build.json` 없음 또는 `parseTrayBuild` 실패)
- Produces(`smokeLaunch.cjs`): `parseLaunchArgs` 가 `--exe=<경로>` 를 받아 `{ timeoutSec, exe: string | null }`(빈 값, 두 번은 오류). 런처는 exe 가 있으면 그 exe 를 스모크 인자만으로 띄우고 트레이 빌드 확인 경로를 `<exe 폴더>/resources/renderer/tray-build.json` 으로 바꿈
- build 설정(`desktop/package.json`):

```json
"build": {
  "appId": "com.khkim.daifugo",
  "productName": "Daifugo",
  "directories": { "output": "release", "buildResources": "build" },
  "files": ["main.js", "preload.js", "lib/**/*.cjs", "smoke/**/*.cjs", "assets/**", "package.json"],
  "extraResources": [{ "from": "../dist-tray", "to": "renderer" }],
  "beforePack": "scripts/before-pack.cjs",
  "afterPack": "scripts/after-pack.cjs",
  "win": { "target": "nsis", "icon": "build/icon.png" },
  "nsis": {
    "artifactName": "Daifugo-Tray-Setup.exe",
    "oneClick": true,
    "perMachine": false,
    "createDesktopShortcut": false,
    "createStartMenuShortcut": true,
    "runAfterFinish": true,
    "shortcutName": "Daifugo",
    "include": "build/installer.nsh"
  },
  "mac": { "target": "dmg", "icon": "build/icon.png", "category": "public.app-category.games", "extendInfo": { "LSUIElement": true } },
  "dmg": { "artifactName": "Daifugo-Tray.dmg", "title": "Daifugo" },
  "publish": { "provider": "github", "owner": "khkim3115", "repo": "Daifugo" }
}
```

  `smoke/**` 는 패키지 앱 스모크를 위해 넣음(`--df-smoke` 인자일 때만 require 됨). 바탕화면 바로가기는 눈에 띄므로 만들지 않음
- `installer.nsh`: `customUnInstall` 에서 `${ifNot} ${isUpdated}` 일 때만 `HKCU` 의 `Software\Microsoft\Windows\CurrentVersion\Run` 과 `...\Explorer\StartupApproved\Run` 의 값 `com.khkim.daifugo` 를 지움
- `after-pack.cjs`: `context.packager.addElectronFuses(context, { version: FuseVersion.V1, [FuseV1Options.RunAsNode]: false, ... })`(값은 `FUSE_FLAGS` 에서 옮김) 뒤, darwin 이면 `codesign --deep --force -s - "<appOutDir>/<productFilename>.app"`

- [ ] **Step 1: 의존성**

Run: `cd desktop && npm install -D electron-builder@^26.18.0 @electron/fuses@^2.1.3 @electron/asar@^4.3.4 && cd ..`
Expected: devDependencies 에 셋. scripts 에 `"dist": "electron-builder --publish never"`

- [ ] **Step 2: 실패하는 시험**

- `packConfig.test.ts`: build 설정이 위 값과 같음(appId, productName, 두 artifactName, extraResources, files 에 `smoke/**/*.cjs` 있고 `*.test.ts` 와 `scripts` 없음, nsis 다섯 값, publish). `dependencies` 는 `electron-updater` 하나. `installer.nsh` 글자에 `${ifNot} ${isUpdated}` 안에 두 `DeleteRegValue` 와 `com.khkim.daifugo`. `FUSE_FLAGS` 값. `checkRendererDir` 가 빈 폴더, `tray-build.json` 이 틀린 폴더, 정상 폴더(임시 폴더에 만듦)를 맞게 판정
- `smokeLaunch.test.ts`: `--exe=release/win-unpacked/Daifugo.exe` 와 `--timeout=30` 함께, `--exe=` 빈 값 오류, 두 번 오류

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run desktop/lib/packConfig.test.ts desktop/lib/smokeLaunch.test.ts`
Expected: FAIL

- [ ] **Step 4: 구현**

- [ ] **Step 5: 패키징과 확인(이 PC, 설치 파일은 실행하지 않음)**

Run:
```bash
npm run build:tray
npm --prefix desktop run dist -- --win
ls desktop/release
node desktop/node_modules/@electron/asar/bin/asar.mjs list desktop/release/win-unpacked/resources/app.asar
npx --prefix desktop @electron/fuses read --app desktop/release/win-unpacked/Daifugo.exe
npm --prefix desktop run smoke -- --exe=release/win-unpacked/Daifugo.exe
```
Expected: `Daifugo-Tray-Setup.exe`, `Daifugo-Tray-Setup.exe.blockmap`, `latest.yml`(version 0.1.0), `win-unpacked/`. asar 목록에 `main.js`, `preload.js`, `lib/channels.cjs`, `smoke/run.cjs`, `assets/tray.png` 가 있고 `.test.ts` 가 없음. `win-unpacked/resources/renderer/tray.html`, `tray-build.json` 있음. fuses 네 값이 `FUSE_FLAGS` 대로. 패키지 앱 스모크 16개 ok. asar 와 fuses 명령의 정확한 경로가 다르면 맞는 경로로 고쳐 보고에 적음(Task 12 가 같은 명령을 씀)

- [ ] **Step 6: 커밋**

```bash
git add desktop/package.json desktop/package-lock.json desktop/build/installer.nsh desktop/scripts/before-pack.cjs desktop/scripts/after-pack.cjs desktop/lib/packConfig.cjs desktop/lib/packConfig.test.ts desktop/lib/smokeLaunch.cjs desktop/lib/smokeLaunch.test.ts desktop/scripts/smoke.cjs .gitignore
git commit -m "feat(desktop): electron-builder 패키징(NSIS, dmg, fuses, 제거 때 로그인 항목 정리)과 패키지 앱 스모크 추가 (#10)"
```

---

### Task 12: 릴리스 워크플로

**Files:**
- Create: `.github/workflows/desktop-release.yml`
- Test: `scripts/desktopRelease.test.ts`

**Interfaces:**
- Consumes: Task 11 의 `dist`, `--exe`, asar 와 fuses 확인 명령
- 트리거: `push`(main 밖 브랜치), `pull_request`(main), 둘 다 경로 `desktop/**`, `src/tray/**`, `tray.html`, `vite.tray.config.ts`, `scripts/trayBuild.ts`, `.github/workflows/desktop-release.yml`. `workflow_dispatch`. `release: types [published]`
- 잡
  - 공통 조건 `if: github.event_name != 'release' || startsWith(github.event.release.tag_name, 'tray-v')`. 최상위 `permissions: contents: read`, `concurrency` 는 ref 별(릴리스는 취소하지 않음)
  - `windows`(windows-latest, 30분): checkout, setup-node 24(캐시: 두 lock), `npm ci`, release 면 Variables 두 값이 비었을 때 실패, release 면 태그가 `tray-v` + `desktop/package.json` version 과 같은지, `npm run build:tray`(release 는 `vars.VITE_SUPABASE_URL`, `vars.VITE_SUPABASE_ANON_KEY`, 그 밖은 ci.yml 과 같은 가짜 값), `npm --prefix desktop ci`, `node desktop/node_modules/electron/install.js`, `npm --prefix desktop run dist -- --win`(env `CSC_IDENTITY_AUTO_DISCOVERY: false`), 산출물 셋과 asar, renderer, fuses 확인, 패키지 앱 스모크, `actions/upload-artifact@v7`(exe, blockmap, latest.yml 과 smoke-out 따로)
  - `mac`(macos-latest, 30분): 같은 준비 뒤 `dist -- --mac`, dmg 있음, `codesign --verify --deep --strict` 통과, fuses 확인, dmg 아티팩트
  - `publish`: `needs: [windows, mac]`, `if: github.event_name == 'release' && startsWith(github.event.release.tag_name, 'tray-v')`, 이 잡만 `permissions: contents: write`. 아티팩트를 받아 `gh release upload "$TAG" <exe> <blockmap> latest.yml <dmg> --clobber`(`GH_TOKEN: ${{ github.token }}`, `--repo ${{ github.repository }}`)

- [ ] **Step 1: 실패하는 시험(`scripts/desktopRelease.test.ts`, 글자 대조)**

- 파일이 있고 `CSC_IDENTITY_AUTO_DISCOVERY`, `--publish never` 를 직접 쓰지 않고 `run dist`, `startsWith(github.event.release.tag_name, 'tray-v')`, `--clobber`, `--exe=release/win-unpacked/Daifugo.exe` 가 있음
- `contents: write` 가 한 번이고 `publish:` 잡 뒤에 있음
- `uses:` 줄의 actions 가 checkout, setup-node, upload-artifact, download-artifact 모두 `@v7`
- `vars.VITE_SUPABASE_URL` 이 있고 `secrets.` 가 없음

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run scripts/desktopRelease.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

- [ ] **Step 4: 통과와 드라이런**

Run: `npx vitest run scripts/desktopRelease.test.ts`, 커밋과 push 뒤 `gh run list --workflow desktop-release.yml --branch feat/10-tray-release -L 1` 로 run id 를 얻고 `gh run watch <id> --exit-status`
Expected: windows, mac 잡 성공, publish 잡 건너뜀. 실패하면 로그(`gh run view <id> --log-failed`)로 고치고 다시 push

- [ ] **Step 5: 커밋(Step 4 의 push 전)**

```bash
git add .github/workflows/desktop-release.yml scripts/desktopRelease.test.ts
git commit -m "feat(ci): 트레이 앱 릴리스 워크플로(패키징 검사, tray-v 릴리스 업로드) 추가 (#10)"
```

---

### Task 13: 웹 홈의 트레이 앱 받기 링크

**Files:**
- Create: `src/ui/TrayDownload.tsx`
- Modify: `src/ui/App.tsx`, `src/lib/display.ts`, `scripts/trayBuild.ts`(`WEB_ONLY_MODULES`), `src/index.css`(링크 모양, 웹 홈에만 보임)
- Test: `src/lib/display.test.ts`(없으면 만듦), `scripts/trayBuild.test.ts`

**Interfaces:**
- Produces: `TRAY_DOWNLOAD = { windows: 'https://github.com/khkim3115/Daifugo/releases/latest/download/Daifugo-Tray-Setup.exe', mac: 'https://github.com/khkim3115/Daifugo/releases/latest/download/Daifugo-Tray.dmg' }`(`display.ts`). `TrayDownload` 는 설치한 PWA(`useStandalone()`)에서 숨기고, 웹 `App` 이 `installSlot` 에 `InstallButton` 과 함께 넘김. 트레이는 import 하지 않음

- [ ] **Step 1: 실패하는 시험**

- `display.test.ts`: 두 주소의 끝 파일 이름이 `desktop/package.json` 의 `build.nsis.artifactName`, `build.dmg.artifactName` 과 같음
- `trayBuild.test.ts`: `WEB_ONLY_MODULES` 에 `src/ui/TrayDownload.tsx`

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/display.test.ts scripts/trayBuild.test.ts`
Expected: FAIL

- [ ] **Step 3: 구현**

링크 글은 'Windows 트레이 앱 받기', 'macOS'. 작은 글씨로 설치 버튼 옆

- [ ] **Step 4: 통과 확인**

Run: `npm test && npm run typecheck && npm run build && npm run build:tray`
Expected: 통과(트레이 빌드 가드가 TrayDownload 를 막지 않고 트레이 번들에 없음). 웹 개발 서버로 홈을 한 번 캡처

- [ ] **Step 5: 커밋**

```bash
git add src/ui/TrayDownload.tsx src/ui/App.tsx src/lib/display.ts src/lib/display.test.ts scripts/trayBuild.ts scripts/trayBuild.test.ts src/index.css
git commit -m "feat(ui): 웹 홈에 트레이 앱 받기 링크 추가 (#10)"
```

---

### Task 14: 문서

**Files:**
- Modify: `CLAUDE.md`, `desktop/README.md`, `docs/superpowers/specs/2026-12-14-tray-app-design.md`

- [ ] **Step 1: CLAUDE.md**

- '트레이 앱' 절: 창 280x400, 이름 `DF`, 라이트 모드와 투명도(설정 `theme`, `opacity`), 트레이 전용 CSS `src/tray/stealth.css`, 무채색 아이콘 생성(`node desktop/scripts/make-icons.cjs`)
- 새 절 '설치본 호환': `public/tray-compat.json` 의 `minTrayVersion` 은 서버 규칙이나 공개 RPC 를 옛 설치본이 못 따라가게 바꿀 때만 올림. 올리기 전에 그 버전 이상의 릴리스가 먼저 나와 있어야 함
- 새 절 '트레이 릴리스': `desktop/package.json` version 을 올려 main 에 머지, `gh release create tray-vX.Y.Z --target main`(사용자 확인 뒤), 워크플로가 올린 자산 넷 확인. `allowPrerelease` 는 false 유지(태그가 semver 가 아님), 이 레포에 `tray-v` 밖 릴리스를 만들지 않음(`releases/latest` 가 가리킴), 서명 인증서 없음

- [ ] **Step 2: desktop/README.md**

메뉴 표(라이트 모드, 투명도, 업데이트 항목), 패키징 명령(Task 11 Step 5), 패키지 앱 스모크, 업데이트와 호환 신호 문제 해결, 설치본의 설정 폴더(`%APPDATA%/Daifugo`)와 제거 때 남는 것

- [ ] **Step 3: ⑨ 설계 문서 표시**

창 크기, 배경색, '하지 않음' 의 라이트 테마와 투명도 줄 끝에 `(⑩ 2026-12-15-tray-stealth-design.md 로 바뀜)`

- [ ] **Step 4: 확인과 커밋**

Run: `npm test`(naming 시험 포함)
Expected: PASS

```bash
git add CLAUDE.md desktop/README.md docs/superpowers/specs/2026-12-14-tray-app-design.md
git commit -m "docs: 트레이 앱 화면, 설치본 호환, 릴리스 절차 문서 수정 (#10)"
```

---

### 최종 확인점(사용자 확인 뒤, 컨트롤러가 함)

1. 브랜치 전체 검토(새 검토 에이전트), 지적 반영
2. 사용자에게 보임: Task 5 캡처, 개발 실행 트레이 앱(혼자 하기 한 판, 라이트 모드와 투명도, 아이콘, Alt+Tab 과 툴팁). 설치 파일을 이 PC 에서 설치, 제거해 볼지 물음(설치하면 시작 메뉴와 로그인 항목이 생김)
3. 승인 뒤 main squash 머지(`git merge --squash`, 커밋 끝 `Closes #10` 은 릴리스와 허브까지 끝난 뒤의 마지막 커밋에 두므로 여기서는 `Refs #10`), push. Pages 배포 확인(`/Daifugo/tray-compat.json` 200)
4. `gh release create tray-v0.1.0 --target main --title "트레이 앱 0.1.0" --notes <요약>`. 워크플로 성공, 자산 넷(exe, blockmap, latest.yml, dmg), `releases/latest/download/Daifugo-Tray-Setup.exe` 가 302 로 받아짐. 머지부터 자산 업로드까지 약 10분은 웹 받기 링크가 404 임
5. 허브 레포(`D:\project\khkim3115.github.io`) `src/data/games.ts` 의 `id: 'daifugo'` tags 에 '트레이 앱'(허브 이슈, 브랜치, PR, squash 머지)
6. #10 닫기, PLAN.md, LEDGER.md, vault 앵커와 `99_Meta/log.md` 1줄
7. 자동 업데이트의 실제 동작(0.1.0 설치본이 0.1.1 을 받음)은 다음 릴리스 때 봄. LEDGER 에 '확인 안 함' 으로 남김
