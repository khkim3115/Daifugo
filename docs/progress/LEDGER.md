# 장부

세션마다 한 절. 무엇을 했고, 어디서 멈췄고, 다음에 무엇을 할지 적음. 최신이 위.

## 2026-12-15 업무 PC (⑩ 트레이 앱 배포, 이어서)

- 이 PC 의 로컬 브랜치가 ⑨ 끝(c4bfaf3)이라 fetch 뒤 `feat/10-tray-release`(d9d530f)를 받아 옮김
- 설계 점검: 새 에이전트가 구현자 입장에서 초안을 읽고 질문 넷을 냄. 이름 숨김은 사용자에게 물음. 화면 기준(기본 크기에서 내기, 패스 단추가 스크롤 없이 보임)과 `updateRequired` 범위(화면 단계는 자리만)는 내가 정해 설계에 적음. 채팅 줄은 코드와 달라 고침(게임 화면에서 이미 접힌 채 시작)
- 사용자 승인: 내 판단 일곱 가지 그대로, 이름은 보이는 글자만 숨김(설계 7절. 창 제목 `DF`, 툴팁과 메뉴 첫 줄 `DF 버전`, productName `Daifugo` 는 그대로). 요트다이스는 이름을 그대로 보이게 둠('Yacht', 'Yacht Dice v버전')
- 이슈 #10 본문에 눈에 안 띄는 화면 범위 한 줄과 새 설계 경로를 더함(사용자 확인 뒤)
- ⑩ 계획 `docs/superpowers/plans/2026-12-15-tray-release.md`: A 화면 6단계(설정, 메뉴, 브리지, main 배선, CSS, 아이콘), B 배포 8단계(호환 신호, 업데이트 판정, 화면 안내, main 배선, 패키징, 워크플로, 받기 링크, 문서), 최종 확인점. 내 판단: 바탕화면 바로가기 없음, 패키지에 스모크 실행기 포함(패키지 앱 스모크용), 업데이트 설치 전에 isQuitting 을 켬(close 처리기가 막지 않게), main 머지 뒤 릴리스(받기 링크 약 10분 404), 자동 업데이트 실제 동작은 0.1.1 때 봄
- 계획 승인(사용자). subagent-driven-development 로 Task 1~14 를 단계마다 새 에이전트가 구현하고 다른 에이전트가 검토함(커밋 6efa91b~fe87301, 단계마다 push, CI 모두 통과)
  - A 화면: 설정 테마와 투명도, 창 280x400(최소 260x340), 메뉴 `DF 버전`과 라이트 모드, 투명도, 브리지 onState(다섯 키 유지), main 배선, `src/tray/stealth.css`(캡처 21장 `docs/superpowers/specs/2026-12-15-tray-stealth/final/`), 무채색 아이콘 생성기
  - B 배포: `desktop/lib/compat.cjs`, `update.cjs`, 홈 업데이트 안내와 온라인 막기, electron-updater 배선, electron-builder 패키징(NSIS, dmg, fuses, 제거 때 로그인 항목 정리), 패키지 앱 스모크(`--exe`), `.github/workflows/desktop-release.yml`, 웹 받기 링크, 문서
  - 최종 전체 검토(Opus): 머지 전 필수 하나(업데이트 시작이 던지면 매 실행 종료) 와 작은 것들을 한 번에 고침(2e17682), 재검토 통과
- 진행 중 판단(내가 정함, 틀리면 되돌림)
  - 다른 자리는 두 열의 한 줄 칸(시험 캡처와 같음). 두 줄 칸이면 단추가 400px 아래로 밀림. 설계 문장을 고침
  - 게임 안의 '대부호 규칙' 배지와 계급 이름 '대부호' 는 그대로 둠(이름 숨김 범위는 제목 줄, 홈 제목, 창 제목, 툴팁, 메뉴)
  - 업데이트 설치는 조용히 설치 뒤 다시 실행(`quitAndInstall(true, true)`). NSIS 진행 창이 화면에 뜨지 않게 함
  - 첫 Windows 업데이트 확인은 시작 10초 뒤(로그인 직후 네트워크 없음 대비)
  - 패키지 스모크 클립보드 검사 1회 실패는 다시 6회 모두 통과, 다른 프로그램(Orca)이 클립보드에 쓴 것이 가장 그럴듯함. 검사 동작은 바꾸지 않음
- 확인 결과: vitest 46 파일 514개, typecheck, 개발 스모크 16 ok, 패키지 앱 스모크 16 ok, 릴리스 워크플로 드라이런(49450041345) windows, mac 성공. 이 PC 에서 설치 파일은 실행하지 않음
- 남긴 작은 것: README 282줄 문장 끊김, CLAUDE.md 제거 절에 업데이트 캐시 한 줄 없음, 웹 링크 macOS aria-label, `desktop/package.json` author 없음(설치 파일 Publisher 빈칸), 패키지에 빌드 전용 lib 포함
- 최종 확인점(사용자 확인 뒤)
  - main squash 머지 92d063e(`Refs #10`), Pages 배포 성공, `/Daifugo/tray-compat.json` 200
  - 릴리스 `tray-v0.1.0`(main 92d063e). 워크플로 49461697857 windows, mac, publish 성공(약 2분 30초). 자산 넷(exe, blockmap, latest.yml 0.1.0, dmg), `releases/latest/download/` 의 exe, dmg, latest.yml 받아짐
  - 허브: 이슈 khkim3115.github.io#15, PR #16 squash 머지(de50f00), 배포 성공, 대부호 카드 tags 에 '트레이 앱'
  - 손 확인(실제 트레이 앱 한 판, 작업 표시줄 아이콘)과 설치 파일 설치, 제거는 이 세션에서 하지 않음(사용자가 직접 볼 몫)
- 다음: 자동 업데이트 실제 동작(0.1.0 설치본이 다음 릴리스를 받음)은 0.1.1 릴리스 때 봄. 남긴 작은 것(위 목록)은 다음 이슈에서

## 2026-12-15 집 PC (⑩ 트레이 앱 배포, 시작)

- 이슈 #10 은 이미 있었음(2026-12-14 업무 PC 에서 만듦, 본문은 설계 7절과 같음). 새로 만들지 않고 브랜치 `feat/10-tray-release` 를 main(96ead13)에서 땀
- 사용자 요청(2026-12-15): 트레이 앱은 옆 사람이 게임 중인 걸 모를 정도로 눈에 띄지 않아야 함. 지금 화면(440x760, 초록)은 크고 색이 튐. 요트다이스 트레이 앱 참고
  - 정한 것(사용자): 창 크기는 요트다이스 수준(약 280x400), 라이트 테마와 투명도 조절을 넣음, 방식은 트레이 전용 CSS(웹과 같은 화면 컴포넌트)
  - 설계 초안 `docs/superpowers/specs/2026-12-15-tray-stealth-design.md`. **사용자 승인 대기**. 내 판단(최소 260x340, 브리지 onPinned 를 onState 로 묶어 다섯 키 유지, 진행 기록 숨김과 채팅 3줄, 투명도는 메뉴 네 단계, 트레이와 앱 아이콘 무채색)을 아직 확인받지 않음
  - 시험: 시험 CSS 를 실제 트레이 화면에 입혀 280x400 으로 찍음(참고 자료 `docs/superpowers/specs/2026-12-15-tray-stealth/`). 6명 판(다른 자리 5개 두 줄)과 3명 판 손패 18장(세 줄)이 들어감. 앱 코드는 바꾸지 않음
  - 지금 트레이 아이콘(`desktop/assets/tray.png`)은 초록 바탕에 금색 카드라 작업 표시줄에서 눈에 띔
- ⑩ 계획 준비(계획 문서는 아직 안 씀). 계획에 쓸 조사 결과
  - 요트다이스 릴리스가 가장 가까운 본보기(`YachtDice_Helper` 의 `desktop/package.json` build, `.github/workflows/desktop-release.yml`, `desktop/update-info.cjs`, `desktop/main.js` 업데이트 부분. 형제 레포는 이 PC 에 없어 `gh api` 로 읽음). electron-builder 25, electron-updater 6.8, NSIS 원클릭 사용자 단위, `--publish never` 뒤 `gh release upload --clobber`, `CSC_IDENTITY_AUTO_DISCOVERY=false`, macOS 는 afterPack 에서 `codesign --deep --force -s -`. 업데이트는 `autoDownload` true, `autoInstallOnAppQuit` false, `allowPrerelease` false(태그 `tray-v` 가 semver 가 아니라 true 면 모든 릴리스를 건너뜀), 1시간마다 확인
  - 버전(2026-12-15 npm): electron-builder 26.18.0, electron-updater 6.8.11, @electron/fuses 2.1.3, @electron/asar 4.3.4
  - electron-builder 26: fuses 는 설정 `electronFuses` 또는 afterPack 의 `context.packager.addElectronFuses(context, fuseConfig)`. afterPack 에서 fuses 뒤 ad-hoc 서명을 하면 순서가 보장됨. NSIS 는 `build/installer.nsh` 의 `customUnInstall` 에서 `${ifNot} ${isUpdated}` 일 때만 로그인 항목(Run, StartupApproved\Run 의 `com.khkim.daifugo`)을 지움. 이 매크로는 그것을 담은 판이 설치된 뒤의 제거부터 돎
  - electron-updater 는 자기 세션으로 요청하므로 스모크의 기본 세션 webRequest 가드에 안 잡힘. 스모크와 개발 실행에서는 아예 시작하지 않게 판정 함수와 main 소스 시험으로 지킴
  - `workflow_dispatch` 는 워크플로 파일이 기본 브랜치(main)에 있어야 손으로 돌릴 수 있음. 머지 전 드라이런은 작업 브랜치 push 트리거로 함. 이 레포는 PR 없이 로컬 squash 머지라 패키징 검사를 PR 트리거만 두면 이 이슈 중에 돌지 않음(작업 브랜치 push 와 경로 필터를 더함)
  - 렌더러가 호환 신호를 알아야 홈 안내 띠와 온라인 막기가 됨. 위 설계의 `onState` 에 `updateRequired` 를 실어 브리지 키를 늘리지 않음
  - 허브 카드는 `khkim3115.github.io` 의 `src/data/games.ts` 에서 `id: 'daifugo'` 의 tags 한 줄에 '트레이 앱' 을 더하면 됨. 허브 레포는 이 PC 에 clone 안 돼 있음
- 다음
  1. 설계 초안을 사용자에게 다시 보이고 승인받음(내 판단 다섯 가지 포함)
  2. 이슈 #10 본문에 눈에 안 띄는 화면 범위를 더함(사용자 확인 뒤)
  3. ⑩ 계획(superpowers:writing-plans): 눈에 안 띄는 화면 단계가 먼저, 그 뒤 배포 단계(버전과 호환 신호 판정, 원격 글 읽기와 주기 확인, 업데이트 판정과 메뉴, 화면 상태 브리지와 홈 안내 띠, main 배선, 패키징과 패키지 exe 스모크, 릴리스 워크플로, 웹 받기 링크, 문서)
  4. 계획 승인 뒤 단계마다 구현과 검토(superpowers:subagent-driven-development), 끝에 사용자 확인 지점(릴리스 발행, 허브 수정, main 머지, #10 닫기)

## 2026-12-14 집 PC (⑨ 트레이 앱, 이어서)

- 집 PC 준비: clone, 로컬 git 설정(CLAUDE.md '브랜치와 커밋'), `npm ci`, `npm --prefix desktop ci`, `node desktop/node_modules/electron/install.js`. 시작 때 typecheck 통과, vitest 36 파일 329개 통과. 이 PC 에는 `.env.local` 이 없음
- 업무 PC 의 에이전트 장부(`.superpowers/sdd/`)는 git 밖이라 이 PC 에 없음. Task 9 구현 보고도 잃어 아래 업무 PC 절의 주장으로 대신함. 9~13단계의 판단과 남긴 것은 이 절에 옮겨 적음
- 끝난 단계(브랜치 feat/9-tray-app)
  - 9 검토(7de2f3c..ab35509): 넘기기로 한 4건(405 Allow, 설정 쓰기 실패 로그, 크기 변경 따로 저장, df-pinned 다시 보냄) 모두 있음. 고친 것: 렌더러가 죽으면 판 진행 중 값을 비우고 다시 읽음(10초 안의 반복은 막음), 메인 프레임 문서 전환 때 판 진행 중 값 비움(a29010c)
  - 10 스모크(8d90e6a): 필수 검사 16개, 런처 `desktop/scripts/smoke.cjs`, 판정 `desktop/lib/smokeResult.cjs`, 실행마다 새 임시 프로필. 값 없는 빌드와 `.invalid` 빌드 둘 다 16/16. 검토 지적으로 클립보드 되돌리기 추가(631165b)
  - 11 df-ai 허용 출처에 `app://daifugo` 추가(c54d480, 시험 390개). `npm run build:ai` 의 `dist/index.js`(22.5 KiB) sha256 5a8a880ef04988d15842d5c71c9485360e86d176d2cd7cc18f22f3e59badfd94. **배포 안 함**(사용자 승인 대기). 배포 전에는 트레이 앱의 봇 차례 df-ai 호출이 CORS 로 실패하고 시간 초과 처리로 이어 감
  - 12 CI(7730d26): check 잡에 build:tray, 새 tray-smoke 잡(windows-latest, `.invalid` 가짜 값 빌드, Electron 캐시, smoke-out 아티팩트). 첫 실행 run 49288404685: check 성공, tray-smoke 성공, 스모크 16/16, 앱 안 3072ms, 전체 4436ms, 클립보드 되돌림 true, Electron 캐시 저장
  - 13 문서: CLAUDE.md(Commands, Layering, 동결 계약에 출처와 appId, '트레이 앱' 절, CI 줄), `desktop/README.md` 새로 씀, 설계 6절 표 두 줄(webPreferences, protocol 의 잰 값), PLAN, 이 절
- 전체 확인(13단계, 이 PC, `.env.local` 이 없어 Supabase 값 없는 빌드): `npm run typecheck && npm test && npm run build && npm run build:tray && npm --prefix desktop run smoke` 모두 통과. vitest 40 파일 390개, 스모크 16/16 verdict ok(앱 안 1914ms, 전체 2358ms, Electron 45.7.0, Chrome 156). 실행 뒤 작업 트리에는 문서 변경만 남음
- 판단(계획과 다르게 정한 것, 잰 것)
  - Task 10 Step 6 음성 확인: 계획은 `sandbox: false` 하나로 webPreferences, sandboxEffective 가 둘 다 실패한다고 봤으나 `app.enableSandbox()` 가 webPreferences 와 관계없이 모든 렌더러를 sandbox 로 띄워 sandboxEffective 는 ok 로 나옴. 잰 결과: `sandbox: false` 만이면 webPreferences 만 실패, `app.enableSandbox()` 도 빼면 둘 다 실패. 검사는 그대로 둠(실효 상태를 재는 것이 맞음). 계획 글은 기록으로 두고 이 장부의 값이 맞음
  - Task 10 protocol 검사: `/assets/%2e%2e/tray.html` 은 Chromium 이 `/tray.html` 로 접어 처리기에 오므로 200 이 정상. 같은 뜻(루트 안 파일로 가는 점 세그먼트 거부)을 접히지 않는 `..%2ftray.html` 로 봄. `../package.json` 꼴도 처리기 전에 접히므로 처리기의 점 세그먼트 거부는 `appProtocol.test.ts` 가 지킴(설계 6절 표에 적음)
  - Task 10 webPreferences 검사: `getLastWebPreferences()` 가 preload 를 돌려주지 않아 격리 세 키와 기본값 키만 봄(설계 6절 표에 적음)
  - Task 10 네트워크 가드: app:// 처리기의 `net.fetch(file://...)` 도 webRequest 를 지나므로 렌더러 루트 안 `file:` 은 지나보냄(`isLocalRequest`, 시험 있음)
  - Task 10 클립보드: 계획대로 `writeText('x')` 를 하면 로컬 스모크마다 이 PC 의 클립보드를 덮음. 검사는 두고(clipboard-sanitized-write 허락을 보는 길) 쓰기 앞에서 읽어 두고 뒤에서 되돌림. 스모크가 이 PC 에 흔적(로그인 항목, 임시 폴더)을 남기지 않는다는 설계와 같은 종류로 봄
    - Electron 45 의 clipboard 는 readHTML, readRTF, readImage 가 없어 비동기 `read()`, `write()` 를 씀. 되돌리는 형식은 글, HTML, RTF, PNG 넷이고 파일 목록 같은 다른 형식은 사라짐
    - 페이지의 writeText 는 OS 클립보드에 닿기 전에 끝나므로 실행마다 다른 표지(`df-smoke-<nonce>`)를 쓰고 닿기를 기다린 뒤 되돌림. 되돌리고 300ms 뒤 다시 읽어 봄. 검사 도중 앱이 죽으면 되돌리지 못함
  - Task 10 스모크는 시작 표시를 기다린 뒤 검사함(늦은 첫 표시가 blur 유예 시각을 다시 정해 tray 검사가 실패했음). 포커스에 기대는 permissions, screenshot 은 한 번 다시 보이고 재시도함
- 교훈
  - Task 10 수정 시험 중 이 PC 의 원래 클립보드 글을 한 번 잃음. 손으로 클립보드 실험을 하기 전에는 원래 클립보드를 먼저 따로 저장해 둠(Windows 클립보드 기록 Win+V 가 켜져 있으면 거기서 되찾을 수 있음)
  - 로컬 스모크는 2~4초 동안 OS 포커스를 씀. 그동안 다른 창을 누르면 permissions, tray, screenshot 이 실패할 수 있음(로컬에서 25번에 1번쯤 봄)
- 남긴 작은 것(마지막 리뷰에서 볼 것. 업무 PC 절의 목록에 더함)
  - Task 9: 크기 변경 판정과 저장 크기 고르기, blur 유예 판단이 main.js 안에 있음(lib 순수 함수와 시험으로 옮길 만함), 응답 헤더 조립은 글자 시험만 받음, stripComments 가 `channels.test.ts`, `mainSource.test.ts` 에 중복, main.js 900줄
  - Task 10: `run.cjs` 709줄(대기 도우미를 따로 빼도 됨), tray 검사의 clickShows 는 재시도 없음, `isLocalRequest` 가 판정 모듈에 있어 일반 실행도 `smokeResult.cjs` 를 읽음, 런처에 SIGINT 처리 없음(Ctrl+C 면 임시 폴더가 남을 수 있음), 전체 시험 출력에 `scripts/df-ai-bundle.test.ts` 의 stderr 한 줄(전부터 있음)
    - 최종 리뷰 수정에서 해결: fetchApp 본문 읽기 시간 제한, 손으로 옮긴 목록(NOT_FOUND_URLS, expectedMenuLabels)의 사본 주석, noNetwork 를 맨 뒤로 옮겨 장벽과 로그인 항목 단계의 요청도 판정, 감시 타이머와 permissions 의 클립보드 되돌리기를 한 번으로 묶음
  - Task 11: CORS 거절 경우가 `app://other` 하나뿐. 시험 이름이 트레이 출처를 말하지 않던 것은 최종 리뷰 수정에서 해결
  - Task 12: `if-no-files-found: warn` 은 기본값(명시만 함), Electron 캐시는 잡이 성공할 때만 저장(첫 실패 뒤에는 다음 실행이 다시 받음). ci.yml 주석의 고정 개수는 최종 리뷰 수정에서 뺌
  - 확인 안 함(`desktop/README.md` '확인 안 함, 알려진 한계'): Windows 트레이 더블클릭 손 확인(코드는 최종 리뷰 수정에서 처리함), macOS 갈래(Edit 메뉴, dock, activate, 템플릿 아이콘, '열기'), 스모크 POSIX 갈래(TMPDIR, SIGKILL), 10초 안에 렌더러가 두 번 죽으면 빈 창
- 남은 일(사용자 확인 지점)
  1. ~~df-ai 재배포~~ 끝남(사용자 승인 뒤). d9fb825 에서 다시 만든 `dist/index.js` 의 sha256 이 위 값과 같음. MCP 로 배포해 df-ai version 2(ACTIVE, verify_jwt true), `get_edge_function` 으로 받은 내용이 로컬 파일과 바이트까지 같음(sha256 5a8a880e...)
  2. ~~손 확인~~ 끝남. 이 PC 에 `.env.local`(publishable 키, 커밋 안 함)을 만들고 `npm run build:tray` 뒤 개발 실행. 사용자가 혼자 하기 한 판, 온라인 AI 방 한 판(방장 1명과 AI). 서버 로그(23:06~23:16 KST): df-ai 호출 230건이 모두 Electron 에서 옴, POST 200 169건(평균 127ms, 최대 503ms), OPTIONS 204 61건, 함수 오류 로그 없음. API 요청도 200, 204 와 Realtime 101 뿐
  3. 트레이 아이콘 더블클릭: 온라인 한 판 때 함께 부탁했고 사용자가 따로 이상을 말하지 않음
  4. ~~브랜치 전체 리뷰~~ 끝남. 아래 '최종 리뷰 수정' 줄
  5. ~~main squash 머지~~ 끝남(사용자 승인 뒤). b84c464, 트리가 브랜치 끝(153704a)과 같음. 브랜치 마지막 CI(check, tray-smoke) 성공, Pages 배포 run 49312366050 성공. 배포본 홈 HTML, JS, CSS, sw.js, 매니페스트 200, 웹 번들에 트레이 코드 없음, `tray.html` 404. 이 PC 에서 다시 빌드한 웹 번들 이름이 배포본과 같음
  6. ~~#9 닫기~~ 끝남(사용자 승인 뒤, 커밋의 `Closes #9` 로 닫힘). SDD 작업 폴더(`.superpowers/sdd/2026-12-14-tray-app/`) 지움. 작업 브랜치는 원격에 남김
- 최종 리뷰 수정(한 커밋 `fix(desktop): 최종 리뷰 지적(...)`): 트레이 더블클릭이 창을 연 채 둠(`windowPolicy.cjs` trayClickAction 의 500ms, trayDoubleClickAction), 작은 화면에서 최소 크기로 배치하고 위쪽 가장자리를 작업영역 안에 둠(`position.cjs`), 탐색 가드를 will-frame-navigate 하나로(허용 탐색 중복 기록 없앰), `src/tray/main.tsx` 의 스모크 판정을 `?smoke` 정확 비교로, 런처의 taskkill 안내 글, 스모크 정리(위 해결 표시). typecheck, vitest 40 파일 402개, build, build:tray, 스모크 16/16 verdict ok
- 다음: ⑩ 트레이 앱 배포. 이슈 #10 은 사용자 확인 뒤 만듦. 트레이 앱을 공개하면 허브 카드 tags 에 '트레이 앱' 추가(허브 레포 수정은 사용자 확인 뒤)

## 2026-12-14 업무 PC (⑨ 트레이 앱, 진행 중)

- 형제 레포 desktop/ 비교(요트다이스, 나인 멘스 모리스는 popup.html, 스플렌더, 십이장기는 src/tray 전용 작은 화면을 app:// 로). 대부호는 손패 최대 18장, 자리 6개라 웹 화면을 재사용하는 쪽으로 정함
- 설계 `docs/superpowers/specs/2026-12-14-tray-app-design.md`, 계획 `docs/superpowers/plans/2026-12-14-tray-app.md`(13단계) 승인. 배포 이슈 #10 을 사용자 확인 뒤 만듦
- 진행 방식: 단계마다 새 에이전트가 구현하고 다른 에이전트가 검토. 에이전트 장부(`.superpowers/sdd/`)는 git 밖이라 판단과 넘길 것을 아래에 옮겨 적음
- 끝난 단계(브랜치 feat/9-tray-app, push 함)
  - 1 Electron 45.7.0 설치, Origin 측정 `app://daifugo`(1d02af1)
  - 2 `requestActionWithSource`(AI 워커가 답했는지)(eb1a18c)
  - 3 화면 고르기 `Screens` 분리, 홈 허브 링크와 설치 버튼을 밖에서 넣음(476fe20)
  - 4 트레이 빌드 `npm run build:tray`(CSP meta, `tray-build.json`, 웹과 트레이 양방향 빌드 가드)(bda7a35)
  - 5 트레이 화면(제목 줄, Esc 숨김, 판 진행 중 신호, 스모크 AI 훅)(4550932)
  - 6 app:// 요청 판정, `tray-build.json` 검증(54c21fb, 7f3b12f)
  - 7 보안 처리기 순수 모듈(10cba35, 8c51ce1)
  - 8 창 숨김 규칙, 배치, 설정, 자동 실행, 트레이 메뉴 순수 모듈(7de2f3c)
  - 9 main.js, preload.js 배선(ab35509). 구현만 끝남, **검토 전**. 시험 329개 통과, typecheck 통과. 개발 실행이 뜨고(렌더러 sandbox, stderr 비어 있음) 두 번째 실행은 바로 끝나고 `--hidden` 은 창 없이 뜸. 구현 에이전트가 감싼 실행으로 홈 화면, 브리지 다섯 키(얼림), 고정 상태 되돌려 보내기, 200/404/405/HEAD 헤더, 외부 탐색, window.open, 알림, 위치 거부를 확인함. 150% 배율에서 `getBounds()` 가 1~2px 커지는 현상이 있어 이동만 했을 때는 마지막으로 정한 크기를 저장하고 실제 크기 변경 때만 잰 크기를 저장하게 함
  - Task 9 구현 에이전트가 남긴 우려(검토 때 볼 것): Windows 트레이 더블클릭 처리 없음(열자마자 숨을 수 있음), 판 중 렌더러가 죽으면 판 진행 중 값이 남아 바깥 클릭으로 안 숨음, 시작 오류 상자가 스모크를 막을 수 있고 로그인 항목 판정의 `smoke: false` 가 고정값이라 Task 10 이 바꿔야 함, macOS 갈래 미확인
- 판단(계획과 다르게 정한 것)
  - Task 9 의 main.js 는 스모크 코드를 넣지 않고 연결점만 둠(showWindow(reason), hideWindow(reason), onTrayClick(), buildMenuTemplate(), 판 진행 중 값, 탐색 가드의 open/record 주입). Task 10 이 스모크 인자, 프로필, 기록 전용 대체, 실행기 연결을 main.js 에 더함
  - Task 11 은 1~5단계(코드, 시험, build:ai, 커밋, push)만 차례대로 하고, 6~7단계(df-ai 배포 승인, 사용자가 트레이 앱으로 한 판)는 Task 12, 13 문서 뒤 한 번의 사용자 확인 지점으로 미룸. 같은 지점에서 최종 리뷰(code-review)와 main 머지, 이슈 닫기를 물음
  - Task 9 는 개발 실행이 뜨는지만 확인(트레이 클릭, 끌기 같은 손 확인은 Task 10 스모크와 사용자 확인 지점이 대신함)
  - Task 6: `parseTrayBuild` 가 로컬 http Supabase 출처(localhost, 127.0.0.1)도 받음(`buildTrayCsp` 가 내는 값이라서)
  - Task 8: 계획의 위치 기대값 y 277 은 계산 실수. 작업영역 안으로 맞추면 272 가 맞음
- Task 10 에 넘길 것: 405 응답 `Allow: GET, HEAD`, 설정 쓰기 실패는 잡아서 한 줄 로그, 창 크기 변경은 크기 비교로 따로 저장(`isUserMove` 는 x, y 만 봄), 고정 상태는 바뀔 때마다 `df-pinned` 로 렌더러에 다시 보냄(Task 9 에서 넣기로 한 것들. 빠졌으면 Task 10 검토에서 확인)
- 마지막 리뷰에서 볼 작은 것: 빌드 가드가 루트 경로가 다르면(심볼릭 링크, 8.3 경로) 그냥 통과함, `virtual:pwa` 는 가드가 아니라 해석 실패로 막힘, 출력 검사에 style=, on*= 속성과 base 검사 없음, 고정 단추 aria-label 없음, Esc 가 defaultPrevented 를 안 봄, `?smoke` 판정이 includes, 저장 크기 하한 없음(1x1 복원), links 시험에 백슬래시, 끝 점, 대문자, %2F, IDN, :443 경우 없음, 열기 허용 주소에 사용자 동작 확인 없음
- 집 PC 준비: clone 뒤 git 설정(CLAUDE.md '브랜치와 커밋'), `git switch feat/9-tray-app`, `npm ci`, `npm --prefix desktop ci`, `node desktop/node_modules/electron/install.js`(약 100MB). 실서버 손 확인은 `.env.local`(CLAUDE.md '.env.local 만들기')이 있어야 함
- 다음: Task 9 검토(기준 7de2f3c..ab35509, 위 우려 포함)부터, 10 스모크, 11 df-ai 허용 출처, 12 CI 트레이 스모크 잡, 13 문서. 그 뒤 사용자 확인 지점(df-ai 배포 승인, 트레이 앱으로 AI 방 한 판, 최종 리뷰, main 머지, #9 닫기 여부)

## 2026-12-14 업무 PC (⑧ 보드게임 허브 등록)

- 허브 레포는 `khkim3115/khkim3115.github.io` 임을 확인(지시서의 `D:\project\khkim3115` 는 프로필 README 레포). `D:\project\khkim3115.github.io` 에 clone, 로컬 git 설정(noreply 작성자, gh 자격 증명)
- 허브 이슈 #13, PR #14(squash 머지 ac9b20f): `games.ts` 끝에 daifugo 카드(live, 태그 '솔로 AI', '온라인 멀티'), `public/games/daifugo.svg`(게임 레포 `public/icon.svg` 와 blob 동일 55a9857), README 와 `theme.ts` 주석 접두사 목록에 `df_`. 항목만 넣어 아이콘 시험 2개 실패를 본 뒤 아이콘 복사, typecheck, test 25개, build 통과
- 허브 preview 확인: 다크, 라이트, 2열(다섯 카드 236x456)과 1열(375px, 가로 넘침 없음). 배포(Pages run 성공) 뒤 https://khkim3115.github.io/ 에서 카드, 아이콘, 소개, 태그 확인, 플레이가 같은 탭으로 /Daifugo/ 로 감, 콘솔 오류 없음. 배포본 아이콘 blob 도 같음
- Daifugo feat/8-hub-link: 홈 제목 위 '← 보드게임 모음' 링크(`src/lib/display.ts` 의 HUB_URL, isStandalone 시험 5개, `useStandalone` 훅). 설치한 앱에서는 숨김. 홈에만 둠(판 도중 이탈 방지)
- 리뷰 1회(code-review medium, 브랜치 전체): 확정 버그 없음. 고친 것: 방 만들기와 참가 요청 중에는 링크를 막음(aria-disabled). 설치한 앱에서 숨는지는 시험으로만 확인함(이 브라우저에서 display-mode 를 바꿔 볼 수 없음)
- main squash 머지(Pages 배포), 사용자 확인 뒤 이슈 #8 닫음
- 다음: ⑨ 트레이 앱(Electron, desktop/). 트레이 앱을 내면 허브 카드 tags 에 '트레이 앱' 추가

## 2026-12-14 업무 PC (⑥ 온라인 AI 자리)

- 설계 승인 뒤 feat/6-online-ai 에서 구현: 봇 view 변환과 수 고르기(src/engine/botTurn.ts), df-ai 처리기와 진입점(botHandler.ts, supabase/functions/df-ai), 마이그레이션 3(`20261214150000_df_bots`: bot_level, df_add_bot, df_remove_bot, df_bot_view, df_bot_act, 사람만 세는 df_leave_room, df_send_chat advisory lock), 대기실 AI 추가와 빼기, 봇 차례 df-ai 호출, 자리 AI 표시
- 시험: vitest(봇 수가 실제 판에서 규칙에 맞음, df-ai 처리 분기, 묶음을 가짜 Deno 로 돌려 키 헤더와 CORS 확인, 호출 시점), test:sql(봇 넣고 빼기, 봇 손패 RLS, 사람과 봇이 섞인 세션 매 행동 대조, 늦은 version 무시, 나가기와 방장 승계, 권한 매트릭스)
- 어려움 AI 한 수 계산은 최대 약 0.2초(이 PC). Edge Function CPU 한도 2초 안. 그래도 첫 실행 대비로 굴리기 시간 예산 600ms 를 둠
- 리뷰 1회(code-review medium, 브랜치 전체): 확정 버그 없음. 고친 것: 어려움 AI 시간 예산, 실패한 df-ai 호출을 같은 version 에서 최대 3번 다시 부름. 남긴 작은 것 5건: bot_level 이 undefined 면 봇으로 봄(마이그레이션 뒤 머지라 안 걸림), 교환 중 봇이 이미 돌려줬어도 version 마다 df-ai 를 한 번 부름, df-ai 500 응답에 PostgREST 오류 문구가 그대로 감, 회원 확인 오류가 403 으로만 보여 로그가 안 남음, 봇 닉네임 'AI k' 가 같은 닉네임의 사람과 겹칠 수 있음
- 서버 적용: 마이그레이션 3 을 사용자가 대시보드로 실행함. df_ 밖 스냅샷 4종 그대로(rels 50, fns 68, policies 8, publication 7), `df-defs.sql` 해시 7종이 로컬 `sql:defs` 와 같음(fns 45, cols 67, cons 26), df_bot_view, df_bot_act 는 service_role 만 실행
- df-ai 배포(version 1, verify_jwt true): `dist/index.js` sha256 c9eb298a 를 올리고 get_edge_function 으로 받은 내용이 바이트까지 같음을 확인. 등록한 비밀값 없음
- 실서버 시험(로컬 dev 서버와 Chrome, 사람 1명과 AI 보통, 어려움): 대부호 규칙 10초 3판 끝까지. df-ai 31번 모두 200(첫 호출 1.7초, 뒤로 125~525ms), 봇끼리의 교환과 봇 부자의 돌려주기가 2초 안에 끝남, 자리와 결과표 AI 표시, 대기실 AI 빼기 반영, 봇만 남은 대기실은 방장이 나가면 삭제, 함수 로그에 오류 없음
- CI 참고: d5c0c69 의 test:sql 이 Node 24 V8 내부 오류(`jit_page_->allocations_.erase`, PGlite WASM 실행 중)로 한 번 죽음. 코드와 무관, 다음 실행은 통과. 다시 나면 Node 버전이나 재시도를 볼 것
- main squash 머지(2ae70ac, Pages 배포 성공), 사용자 확인 뒤 이슈 #6 닫음
- 다음: ⑧ 허브 등록, ⑨ 트레이 앱

## 2026-12-14 업무 PC

- ③ Supabase(#3, feat/3-supabase): df_ 테이블 5개, 손패 RLS, 서버 규칙 plpgsql, 공개 RPC, PGlite 대조(`npm run test:sql`, 깊은 모드 약 7.5분 통과). 마이그레이션 1, 2 를 사용자가 대시보드로 적용함. 스냅샷, 권한 매트릭스, 정의 해시(`npm run sql:defs`) 확인 끝
- ④ 온라인 화면(#4, feat/4-online-ui): 홈, 대기실, 게임 판, 교환, 판 결과, 세션 결과, multiplayerStore. 화면 확인용 봇 `scripts/bots.ts`(실서버에 익명 사용자와 방을 만드므로 쓰기 전에 사용자 확인). 실서버 시험 통과
- ⑥ 혼자 하기(#6, feat/6-solo): AI 2~5명, 난이도 3단계, Web Worker. 온라인 빈자리 AI 는 Edge Function `df-ai` 로 하기로 함(PLAN 결정 기록), 아직 안 함
- ⑧ PWA(#8, feat/8-pwa): 서비스 워커(업데이트 알림), 매니페스트, 아이콘, 설치 버튼. 허브 등록 남음
- ⑦ 채팅(#7, feat/7-chat): df_chat, df_send_chat(마이그레이션 2), 채팅 패널
- 실서버 시험(사용자 확인 뒤, 브라우저 1명과 봇 2명, 방 2개): 10초 방은 대부호 규칙과 추가 룰 5개로 3판 끝까지(시간 초과, 8 자르기, 무늬 묶기, 혁명, J 백, 몰락, 반칙 마무리, 판 결과, 자동 다음 판, 세션 결과). 60초 방은 손으로 낱장, 묶음, 패스, 조커 계단 위치 선택(`p_low` 반영 확인), 부호 쪽 교환(돌려줄 카드 고르기), 게임 중 채팅, 게임 중 나가기(남은 2명이면 세션 끝). 브라우저 세션으로 직접 쓰기와 내부 함수 호출이 모두 거절되고 손패, 교환은 본인 것만 보임
- 시험 중 고친 것: 봇이 version 이 그대로일 때 시간 초과를 안 부르던 것, 시계 오차로 남은 시간이 제한 시간보다 크게(61초) 보이던 것
- 게임 중 '나가기', 혼자 하기 '그만하기'는 화면 안에서 한 번 더 물음(브라우저 대화상자 안 씀)
- ⑤ Pages(#5): 사용자 승인 뒤 repo Variables 2개(`gh variable set`, 값은 .env.local 과 같음)와 Pages(소스 GitHub Actions) 설정. main 수동 배포 성공, https://khkim3115.github.io/Daifugo/ 응답 확인
- 리뷰 1회(③④⑥⑧⑦ 전체 diff, code-review medium): 혼자 하기 AI 워커 실패 때 멈춤(자동 행동과 메인 스레드 계산으로 이어 가게 수정), 채팅 엔터 두 번에 두 번 전송(보내는 중 막음), 내 메시지가 안 읽음에 셈(수정), 대기실 퇴장 때 서버만 채팅을 지워 화면이 어긋남(클라이언트도 비우고 다시 읽음)
- 남은 일(다음 SQL 변경 때): df_send_chat 의 10초 10개 제한이 동시 요청에는 새어 나감(FOR KEY SHARE 라 서로 안 막음). 사용자별 advisory lock 으로 바꿀 것
- ③④⑥⑧⑦ main squash 머지 끝(⑥ 은 온라인 AI 자리, ⑧ 은 허브 등록이 남아 이슈 열어 둠)
- 배포본(https://khkim3115.github.io/Daifugo/) 확인: 방 만들기, Realtime 연결, 나가면 방 삭제, 서비스 워커 동작, 콘솔 오류 없음
- 다음: ⑥ 온라인 AI 자리(df-ai), ⑧ 허브 등록, ⑨ 트레이 앱

- ① 레포 골격 완료(#1). git init, 커밋 작성자는 GitHub noreply 주소(레포 로컬 설정). 공개 레포 khkim3115/Daifugo, 이슈 #1~#9 생성
- ② core 규칙 엔진 완료(#2). src/core: cards(카드 번호 동결), rules(방 규칙 설정), play(패 모양, 이기기, 무늬 묶기, 스페이드 3), round(판 진행, 교환, 추가 룰, 시간 초과), session(계급, 점수), rng. 시험 94개(무작위 대국 불변식 포함). 리뷰 1회: 꾸민 Play 객체 거절, prevPlaces 검사, 바로 정리되는 패의 lock/J 백 이벤트 정리
