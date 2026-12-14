# 장부

세션마다 한 절. 무엇을 했고, 어디서 멈췄고, 다음에 무엇을 할지 적음. 최신이 위.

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
