# CLAUDE.md

이 파일은 이 저장소에서 일하는 Claude Code 를 위한 안내임.

대부호(트럼프 52장과 조커 2장으로 3~6명이 하는 계급 카드놀이) 웹 게임. 점심시간에 4~6명이 각자 화면으로 15~20분 안에 하는 것이 목표.
React 19, Vite 6, TypeScript, Zustand 프런트엔드, Supabase(Postgres, Realtime) 서버 권위 온라인, GitHub Pages 배포.
코드 주석과 문서는 한국어로 씀(음슴체, 주석은 짧은 명사구나 '~함').

- 규칙 정본: `docs/RULES.md`. 0절 방 규칙 표와 [구현 결정] 항목이 코드의 기준임. 규칙을 바꾸면 RULES.md 를 먼저 고침
- 진행 기록: `docs/progress/PLAN.md`(이슈별 범위와 상태), `docs/progress/LEDGER.md`(세션별 장부). 두 PC(업무, 집)에서 이어 가므로 계획과 장부는 git 에서 빠지는 폴더(.superpowers 등)에 두지 않음
- 같은 계열 레포: 요트다이스(YachtDice_Helper), 십이장기(TwelveJanggi), 스플렌더(splendor). 집 PC 에는 이 레포들이 없으므로 필요한 규칙과 절차는 이 파일과 docs 에 적어 둠

## Commands

```bash
npm ci                       # 의존성 설치(lock 그대로)
npm run dev                  # vite dev server, http://localhost:5173
npm test                     # vitest run: 규칙 엔진, 스토어 계약, 표기 가드
npm run test:watch
npm run test:sql             # 서버 plpgsql 과 TS 엔진의 결과 대조(로컬 PGlite). `-- --deep` 은 깊은 모드
npm run sql:defs             # 마이그레이션을 올린 로컬 PGlite 의 df_ 정의 해시(서버 적용본 비교용)
npm run build:ai             # Edge Function df-ai 를 한 파일로 묶음(supabase/functions/df-ai/dist/index.js, git 제외)
npm run typecheck            # tsc --noEmit
npm run build                # tsc --noEmit + vite build, dist/
npm run preview              # 빌드 결과 서빙
npm run build:tray           # 트레이 앱 렌더러 번들(vite.tray.config.ts). dist-tray/ 와 tray-build.json(git 제외)
npm --prefix desktop ci      # 트레이 앱 셸 의존성(Electron). 바이너리는 따로 node desktop/node_modules/electron/install.js
npm --prefix desktop start   # 트레이 앱 개발 실행(build:tray 먼저). userData 는 %APPDATA%/Daifugo-dev
npm --prefix desktop run smoke  # 트레이 앱 스모크(필수 검사 16개, 임시 프로필). 시간 제한은 -- --timeout=<10~90>
```

단일 시험: `npx vitest run src/core/play.test.ts` (`-t "<이름>"` 으로 한 케이스만).

## 절대 깨뜨리면 안 되는 것 (동결 계약)

- **카드 번호는 동결 계약임**: `id = rank * 4 + suit` (0~51), 조커 52, 53 (`src/core/cards.ts`).
  rank 0~12 = 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K, A, 2 (보통 세기 순서). suit 0~3 = ♣ ♦ ♥ ♠.
  ♦3 = 1, ♠3 = 3, 8 = 20~23 (rank 5), J = 32~35 (rank 8), 2 = 48~51 (rank 12).
  TS 엔진, 화면, 서버 plpgsql, DB 의 smallint[] 가 모두 이 번호를 씀. 바꾸면 오류 없이 다른 게임이 됨
- **자리 번호는 0부터, 화면의 자리 순서 = 차례 순서**. 서버 `df_room_players.seat` 와 엔진의 `seat` 가 같은 값
- **패 하나는 한 모양** `Play { cards, kind, rank, size, suits }` (`src/core/play.ts`). kind 는 `single | group | stair`.
  rank 는 낱장과 묶음이면 그 숫자, 계단이면 가장 낮은 칸, 조커만이면 `JOKER_RANK`(13). 클라이언트가 서버에 보내는 값은
  `cards` 와 `kind`, 계단의 조커 위치가 여러 가지일 때만 `low` 임 (서버가 같은 함수로 다시 판정)
- **규칙 코드는 `src/core` 한 곳에만 있음**. 화면, 스토어, AI 는 `legalPlays`, `applyPlay`, `applyPass` 등 core 함수만 부름.
  서버 plpgsql(`supabase/schema.sql` 의 `df__` 내부 함수)은 같은 판정을 옮긴 것이고 `npm run test:sql` 이 둘을 대조함
- **무작위는 규칙 함수 밖에서 정함**. 섞기(덱 순서)와 1장 더 받는 자리는 입력으로 받음. 교환에서 세기가 같은 카드 중 고르기는
  손패 배열의 앞쪽(나눈 순서가 무작위)을 씀. 그래서 같은 덱과 같은 행동이면 TS 와 서버가 같은 결과를 냄
- **`src/core` 에는 React, DOM import 가 없음**. `node` 환경 vitest 로 시험함
- **표기**: 다른 상용 카드 게임 이름을 코드, 문서, 화면 어디에도 쓰지 않음 (`src/naming.test.ts` 가 막음)
- **트레이 앱 출처 `app://daifugo`(진입 `tray.html`)와 appId `com.khkim.daifugo` 는 동결 계약임**. localStorage(닉네임, 지난 방 코드)와
  Supabase 익명 세션이 이 출처에 묶여 바꾸면 설치한 사람의 저장값과 세션이 사라짐. appId 는 Windows AUMID 이고 로그인 항목, 업데이트, 알림 묶음이 씀.
  값은 `desktop/lib/appProtocol.cjs` 의 APP_ORIGIN, `desktop/lib/autostart.cjs` 의 AUTOSTART_NAME 한 곳씩이고 df-ai `ALLOWED_ORIGINS` 에도 출처가 있음.
  트레이 앱은 화면 번들을 앱 안에 담아 웹 배포가 닿지 않으므로 공개 RPC 시그니처 계약('멀티플레이')이 설치본에도 적용됨

## Layering

```
src/core/      순수 규칙(UI, 네트워크 무관). 시험 1급 대상
src/engine/    혼자 하기 AI (Web Worker), 온라인 봇 한 수(botTurn, botHandler: df-ai 가 씀)
src/store/     Zustand 스토어. appStore(화면), soloStore(혼자 하기), multiplayerStore(온라인)
src/ui/        React 컴포넌트(표현만, 상태는 스토어)
src/lib/       supabase.ts(동적 import 전용), env.ts(설정 여부만), loadSupabase.ts
src/tray/      트레이 앱 화면(TrayApp, 제목 줄, Esc 숨김, 판 진행 중 신호, 스모크 AI 훅). 진입은 루트 tray.html
supabase/      schema.sql(진실원본, 누적본), migrations/(적용본), functions/df-ai(Edge Function 진입점)
scripts/       sql-parity.ts(로컬 PGlite 대조), trayBuild.ts(트레이 CSP, tray-build.json, 웹과 트레이 빌드 가드)
desktop/       트레이 앱 Electron 셸. main.js, preload.js, lib/(순수 모듈과 시험, electron 금지),
               smoke/(앱 안 스모크 실행기), scripts/(스모크 런처). 자세한 것은 desktop/README.md
docs/          RULES.md(규칙 정본), progress/(계획, 장부)
```

## 멀티플레이 (Supabase, 서버 권위)

정적 프런트엔드는 게임 권위가 없음. 모든 변경은 `df_*` `SECURITY DEFINER` RPC 를 거치고, 클라이언트 직접 쓰기는 권한 회수와 RLS 로 막음.
`supabase/schema.sql` 이 백엔드의 진실원본임.

- **⚠️ 요트다이스, 십이장기, 나인 멘스 모리스와 Supabase 프로젝트를 공유함.** 이 프로젝트의 기본 ACL 은 새 테이블과 함수에
  anon, authenticated 전 권한(TRUNCATE 포함)을 줌. 그래서 **`df_` 객체 이름을 하나씩 적어** revoke 한 뒤 필요한 것만 grant 함.
  `on all ... in schema`, `alter default privileges`, `create extension`, 다른 게임 객체(`rooms`, `room_players`, `leaderboard`,
  `feedback`, `room_status`, `nmm_*`, `tj_*`) 변경은 금지
- **SQL 을 바꿀 때의 적용 절차** (십이장기 #4 에서 정한 절차를 그대로 따름)
  1. 새 마이그레이션 `supabase/migrations/<version>_<name>.sql` 을 쓰고 `schema.sql` 누적본을 함께 고침
  2. `npm run test:sql -- --deep` 로 로컬 대조(TS 엔진과 같은 결과인지, 마이그레이션 누적 = schema.sql 인지)
  3. **적용 전에 SQL 전문을 사용자에게 보이고 승인받음** (MCP `apply_migration`, `execute_sql` 의 DDL 포함)
  4. 적용 전에 df_ 밖 객체의 권한과 정의 스냅샷을 뜸 (아래 '스냅샷 쿼리')
  5. 적용. MCP `apply_migration` 이 확인 창 없이 거절되면 사용자가 대시보드 SQL Editor 에 마이그레이션 전문을 붙여 넣어 실행함
  6. 스냅샷이 그대로인지, df_ 권한 매트릭스가 허용 목록과 같은지 확인(`scripts/sql-parity.ts` 의 권한 쿼리를 서버에서 읽기 전용으로 돌림).
     정의는 `scripts/df-defs.sql` 을 서버에서 돌린 결과와 `npm run sql:defs`(마이그레이션을 차례로 올린 로컬 PGlite) 결과가 줄마다 같은지 봄.
     대시보드로 붙여 넣으면 함수 본문 줄 끝이 CRLF 가 되므로 이 쿼리는 CR 을 빼고 비교함. PGlite 는 Postgres 18, 서버는 17 이라
     `pg_get_functiondef` 문자열과 NOT NULL 제약 개수는 원래 다름
- 손패는 `df_hands` 에 따로 두고 본인만 select 하는 RLS 로 막음. 다른 사람은 방 행의 장수(`hand_counts`)만 봄
- `multiplayerStore.ts` 는 쓰기를 RPC 로만 함. 읽기는 Realtime 구독과 회원 SELECT(RLS) 재조회, 끊긴 동안은 폴링
- Supabase 클라이언트는 `lib/supabase` 를 **동적 import** 로만 불러옴(`lib/loadSupabase.ts` 의 약속 하나를 나눠 씀)
- 동기화: 방 행 `version`(UPDATE 마다 +1)보다 낮은 스냅샷은 버림. Realtime DELETE 는 필터가 걸리지 않으므로 `payload.old.id` 가 내 방일 때만 처리
- **공개 RPC 시그니처**(이름, 인자, 반환)는 옛 클라이언트와의 계약임. 인자는 기본값을 붙여 뒤에만 더함. 인자 목록을 바꿀 때는
  마이그레이션에서 옛 시그니처를 `drop function` 한 뒤 새로 만들고 revoke, grant 를 다시 함(create or replace 는 오버로드를 하나 더 만듦)
- 단위 시험(vitest)은 `.env*` 를 읽지 않음(`vitest.config.ts` 의 `envDir`, `src/lib/env.test.ts`)
- 비밀(service_role) 키는 Edge Function df-ai 안에서만 씀. 클라이언트와 스크립트는 쓰지 않음

### 온라인 AI 자리 (⑥, df-ai)

- 봇은 `df_room_players.bot_level`(null 이면 사람)이 있는 행. user_id 는 무작위 uuid 라 손패 RLS 로 아무도 못 읽음. 방장이 대기실에서 `df_add_bot`, `df_remove_bot` 으로 넣고 뺌
- 봇 차례는 브라우저 ticker 가 Edge Function `df-ai` 를 부름(`mpModel.botCallDelay`: 방장 0.9초, 다른 회원 3.4초 뒤, version 마다 한 번).
  df-ai 는 호출자 JWT 로 `df_is_member` 를 확인한 뒤 service_role 전용 `df_bot_view`(봇 손패와 공개 정보), `df_bot_act`(version 이 그대로일 때만 반영)를 부름. 모두 실패하면 마감 처리(df_timeout)가 이어 감
- 판정은 `src/engine/botTurn.ts`, `botHandler.ts`(vitest), 진입점은 `supabase/functions/df-ai/index.ts`. `npm run test:sql` 이 df_bot_view 결과를 TS 와 견줌
- 키는 플랫폼이 넣어 주는 `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS` 의 default(등록할 비밀값 없음). 비밀 키는 df_bot_view, df_bot_act 호출에만 apikey 헤더로 씀. 값은 레포, 문서, 대화에 두지 않음
- 배포 절차: `npm run build:ai`(sha256 을 찍음), 사용자 승인, MCP `deploy_edge_function`(name `df-ai`, entrypoint `index.js`, verify_jwt true, 파일은 `dist/index.js` 하나), `get_edge_function` 으로 받은 내용의 sha256 이 같은지 확인. CORS 허용 주소는 `botHandler.ts` 의 ALLOWED_ORIGINS

### .env.local 만들기 (커밋하지 않음)

```
VITE_SUPABASE_URL=<프로젝트 URL>
VITE_SUPABASE_ANON_KEY=<publishable(anon) 키>
```

값은 Supabase MCP 의 `get_project_url`, `get_publishable_keys`(공유 프로젝트) 또는 Supabase 대시보드 Settings > API 에서 가져옴.
문서와 커밋에는 값을 적지 않음. 배포용 값은 GitHub repo Variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 에 있음.

### 스냅샷 쿼리 (df_ 밖 객체)

적용 전후로 같은 결과인지 비교함. 결과는 개수와 md5 만 대화에서 비교하고 파일로 남기지 않음(공유 프로젝트의 다른 게임 구조가 레포에 남지 않게).

```sql
with rels as (
  select c.relname::text || ':' || c.relkind::text || ':' || coalesce(c.relacl::text, '-') || ':' || c.relrowsecurity::text || ':' || c.relreplident::text as x
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname not like 'df\_%'
), fns as (
  select p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || '):' || coalesce(p.proacl::text, '-') || ':' || md5(pg_get_functiondef(p.oid)) as x
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not like 'df\_%'
), pols as (
  select tablename::text || ':' || policyname::text || ':' || coalesce(qual, '-') || ':' || coalesce(with_check, '-') || ':' || array_to_string(roles, ',') as x
  from pg_policies where schemaname = 'public' and tablename not like 'df\_%'
), pub as (
  select tablename::text as x from pg_publication_tables where pubname = 'supabase_realtime' and tablename not like 'df\_%'
)
select 'rels' k, count(*) n, md5(string_agg(x, '|' order by x)) h from rels
union all select 'fns', count(*), md5(string_agg(x, '|' order by x)) from fns
union all select 'policies', count(*), md5(string_agg(x, '|' order by x)) from pols
union all select 'publication', count(*), md5(string_agg(x, '|' order by x)) from pub;
```

- Supabase 프로젝트: 공유 프로젝트 이름은 `yacht-dice` (MCP `list_projects` 로 id 확인). 값은 문서에 적지 않음

## 트레이 앱 (Electron, ⑨, ⑩)

웹과 같은 화면을 트레이 빌드(`dist-tray/`)로 묶고 Electron 셸(`desktop/`)이 `app://daifugo/tray.html` 로 엶. 설계는
`docs/superpowers/specs/2026-12-14-tray-app-design.md`(⑨), `2026-12-15-tray-stealth-design.md`(⑩ 눈에 안 띄는 화면),
조작법, 스모크 표, 패키징, 문제 해결은 `desktop/README.md`. Windows 에서만 실행해 봄.

- **눈에 안 띄는 화면**(⑩): 옆 사람이 게임인 줄 모르게 하는 것이 트레이 앱의 목표임
  - 창 기본 280x400, 최소 260x340. 제목 줄, 홈 제목, 창 제목(Alt+Tab), 트레이 툴팁, 트레이 메뉴 첫 줄에는 `DF`(`DF <버전>`)만 보임. 이름이 남는 곳: 시작 실패 오류 창('대부호를 시작하지 못해 종료함', 설계 7절), 설치 파일과 시작 메뉴와 설정 폴더의 `Daifugo`
  - 트레이 전용 CSS `src/tray/stealth.css`(트레이 빌드에만 들어감, 웹 화면은 그대로)가 색 변수, 글자, 카드, 간격을 무채색 작은 화면으로 덮음.
    웹과 같은 컴포넌트를 씀. 6명 판과 손패 18장에서도 가로 스크롤이 없어야 함(스모크 screenshot 검사가 `.tapp-body` 를 봄)
  - 메뉴 '라이트 모드', '투명도' 100, 80, 60, 40%(설정 `theme` `dark`/`light`, `opacity`). 단계 밖 값은 기본(dark, 100)
  - 아이콘은 카드 그림이 아닌 무채색: `node desktop/scripts/make-icons.cjs` 가 `desktop/assets/tray.png`, `desktop/build/icon.png` 를 만듦(`desktop/lib/iconArt.cjs`)

- **보안 기본선**(풀지 않음. 스모크와 `desktop/lib` 시험이 지킴)
  - webPreferences 는 정확히 `{ preload, contextIsolation: true, sandbox: true, nodeIntegration: false }` 이고 `desktop/lib/windowPrefs.cjs` 한 곳에서만 만듦
  - `app.enableSandbox()` 를 단일 인스턴스 잠금보다 먼저 부름(모든 렌더러가 sandbox 로 뜸)
  - app:// 스킴 특권은 `{ standard, secure, supportFetchAPI }` 셋뿐(서비스 워커 특권 없음)
  - app:// 처리기는 시작 때 만든 파일 색인에 있는 파일만 내줌. 호스트 `daifugo` 만, GET, HEAD 만(그 밖 405), 루트 밖과 `tray-build.json` 은 404
  - 응답마다 `X-Content-Type-Options: nosniff`, 200 에 CSP 헤더(meta 판에 `frame-ancestors 'none'` 을 더한 값)
  - CSP 는 빌드가 만들어 `tray.html` meta 와 `tray-build.json` 에 같은 값으로 넣음. main 은 `tray-build.json` 이 없거나 틀리면 창을 만들지 않고 끝냄(fail-closed)
  - preload 노출은 얼린 `window.dfDesktop` 다섯 키(getAppInfo, hide, onState, setInGame, setPinned)뿐. ipcRenderer 는 노출하지 않음
  - IPC 는 `createGuardedIpc` 로만 받고 트레이 창 메인 프레임(`app://daifugo/`)에서 온 것만 믿음. 값은 main 이 검증함
  - 창 안 탐색은 `app://daifugo/` 안만, 새 창과 webview 거부, 허용 목록(https `khkim3115.github.io`, `github.com/khkim3115/Daifugo`)만 시스템 브라우저로 엶
  - 권한은 app:// 의 `clipboard-sanitized-write` 하나만 허락(대기실 초대코드 복사). 장치 권한 거부, 다운로드 막음, 클라이언트 인증서 안 고름
- **빌드 가드 두 방향**(`scripts/trayBuild.ts`, 워커 하위 빌드에도 걺)
  - 트레이 빌드에 웹 전용 모듈(`src/main.tsx`, `src/ui/App.tsx`, `src/ui/PwaStatus.tsx`, `src/ui/InstallButton.tsx`, PWA 가상 모듈)이 들어오면 실패
  - 웹 빌드에 `tray.html`, `src/tray/**` 가 들어오면 실패
  - 웹에만 있는 것은 웹 `App` 이 더함(공용 `Screens` 에 허브 링크와 설치 버튼 자리를 넘기고 옆에 `PwaStatus` 를 둠). 트레이 쪽은 import 하지 않음
- **`desktop/lib/*.cjs` 는 electron 을 import, require 하지 않음**. Electron 값은 main.js 가 인자로 넘김. 루트 `npm test` 가 `desktop/node_modules` 없이
  돌아야 함(CI check 잡이 desktop 의존성 없이 돌림). 판정은 lib 순수 함수와 시험에 두고 main.js 는 잇기만 함. main.js 배선은 `desktop/lib/mainSource.test.ts` 가 소스 글자로 지킴
- **스모크**: 루트에서 `npm run build:tray` 뒤 `npm --prefix desktop run smoke`. 실행마다 새 임시 프로필(`%TEMP%/df-smoke-<nonce>`)로 실제 앱을 띄워
  필수 검사 16개(`desktop/lib/smokeResult.cjs` 의 REQUIRED_CHECKS)를 봄. 이 PC 의 로그인 항목을 바꾸지 않고 임시 폴더를 남기지 않음
  - 검사 중 2~4초는 OS 포커스를 씀(클립보드 쓰기, 트레이 클릭). 그동안 다른 창을 누르면 실패할 수 있음
  - permissions 검사는 클립보드에 표지를 쓴 뒤 원래 내용을 되돌림. 되돌리는 형식은 글, HTML, RTF, PNG 뿐이고 검사 도중 앱이 죽으면 되돌리지 못함.
    손으로 클립보드 실험을 할 때는 원래 클립보드를 먼저 따로 저장해 둠
- **설치**는 `npm --prefix desktop ci` 만 씀. `--prefix` 와 인자 없는 `install` 조합은 쓰지 않음(Windows npm 이 저장소 루트로 가는 링크를 만듦)
- **끄기는 PID 로만 함**: `taskkill /PID <pid> /T /F`(Git Bash 에서는 `//PID <pid> //T //F`). 이미지 이름(`electron.exe`)으로 끄면 같은 이름의 다른 Electron 실행까지 꺼짐.
  PID 찾는 법은 `desktop/README.md` '문제 해결'
- df-ai `ALLOWED_ORIGINS`(`src/engine/botHandler.ts`)에 `app://daifugo` 가 있음. 이 값이 든 판이 배포돼 있어야 트레이 앱의 봇 차례 호출이 CORS 를 지남

## 설치본 호환

트레이 앱은 화면 번들을 앱 안에 담아 쓰므로 웹 배포가 설치본에 닿지 않음. 서버 규칙이나 공개 RPC 가 바뀌어도 옛 설치본은 옛 화면 그대로임.

- 설치본은 시작 10초 뒤, 그다음 하루마다(실패면 1시간 뒤) `https://khkim3115.github.io/Daifugo/tray-compat.json` 을 읽음. 설치 버전이 `minTrayVersion` 보다 낮으면 메뉴에 '업데이트 필요',
  홈에 안내 띠가 뜨고 온라인 방 만들기와 참가가 막힘(혼자 하기는 그대로)
- `public/tray-compat.json` 의 `minTrayVersion` 은 서버 규칙이나 공개 RPC 를 옛 설치본이 못 따라가게 바꿀 때만 올림. 올리기 전에 그 버전 이상의 릴리스가 먼저 나와 있어야 함
  (없으면 설치본이 받을 새 버전이 없는데 막히기만 함). 순서: 트레이 릴리스, 그 뒤 값을 올려 웹 배포
- 호환 신호 응답이 이상해도(404, 너무 큼, JSON 아님) 앱은 멈추지 않고 값을 안 바꾼 채 1시간 뒤 다시 읽음

## 트레이 릴리스

버전은 `desktop/package.json` 의 version 과 태그 `tray-vX.Y.Z` 로 세고 웹 버전과 따로임.

1. `desktop/package.json` version 을 올려 main 에 머지
2. 사용자 확인 뒤 `gh release create tray-vX.Y.Z --target main`. 태그가 `tray-v` + version 과 다르면 워크플로가 멈춤
3. 워크플로가 올린 자산 넷(`Daifugo-Tray-Setup.exe`, `Daifugo-Tray-Setup.exe.blockmap`, `latest.yml`, `Daifugo-Tray.dmg`)을 확인함.
   웹 홈의 받기 링크는 `releases/latest/download/Daifugo-Tray-Setup.exe`

주의
- 발행 직후 몇 분에서 수십 분은 릴리스에 `latest.yml` 이 아직 없음(publish 잡이 windows 와 mac 잡을 둘 다 기다린 뒤 올림, mac 러너는 10분 넘게 대기할 수 있음). 그동안 설치본은 업데이트 오류를 한 줄 남기고 1시간 뒤 다시 확인함. 웹 받기 링크도 그동안 404 임
- 잡이 실패하면 `gh run rerun <run-id> --failed`. 고치는 동안 `gh release edit <tag> --draft` 로 깨진 릴리스를 숨김. 태그와 version 이 다르면 릴리스와 태그를 지우고 version 을 고친 뒤 다시 만듦(모두 사용자 확인 뒤)
- 업데이트 설치는 조용히 진행하고 끝나면 앱이 다시 뜸(메뉴 '업데이트 설치' 를 누르면 잠깐 사라졌다 돌아옴). 첫 확인은 시작 10초 뒤, 그 뒤 1시간마다임
- `allowPrerelease` 는 false 로 둠(태그 `tray-vX.Y.Z` 가 semver 가 아니라 켜면 릴리스를 건너뜀)
- 이 레포에 `tray-v` 밖 릴리스를 만들지 않음. `releases/latest` 가 트레이 릴리스를 가리켜야 `latest.yml` 과 받기 링크가 풀림
- GitHub immutable releases 를 켜지 않음(워크플로가 이미 발행된 릴리스에 자산을 올림)
- macOS dmg 는 Apple Silicon 용뿐임(macos-latest 가 arm64). 자동 업데이트 없이 메뉴 '새 버전 받기' 로 릴리스를 엶
- 서명 인증서가 없음. Windows SmartScreen 경고가 뜰 수 있고 macOS 는 ad-hoc 서명임
- 제거하면 로그인 항목 값만 지우고 설정 폴더(`%APPDATA%/Daifugo`)는 남음

## 배포, CI

- `main` push 마다 `.github/workflows/deploy.yml` 이 GitHub Pages 로 배포함(Node 24). repo Variables 가 비어 있으면 빌드가 멈춤
- 작업 브랜치 push 와 PR 마다 `.github/workflows/ci.yml` 이 돎. check 잡(ubuntu)은 typecheck, test, test:sql, build, build:ai, build:tray,
  tray-smoke 잡(windows-latest)은 `.invalid` 가짜 Supabase 값(그 단계 env 에만 둠)으로 트레이 빌드 뒤 스모크를 돌리고 `smoke-out` 을 아티팩트로 올림
- `.github/workflows/desktop-release.yml`(트레이 앱 패키징과 릴리스 업로드)
  - 작업 브랜치 push 와 main 대상 PR 은 `desktop/**`, `src/tray/**`, `tray.html`, `vite.tray.config.ts`, `scripts/trayBuild.ts`, 이 워크플로가 바뀔 때만 돎. 가짜 값으로 Windows 설치 파일과 macOS dmg 를 만들어 검사함. Windows 잡은 asar, renderer, fuses, 패키지 앱 스모크, mac 잡은 dmg, codesign 검증, fuses. 업로드는 안 함
  - `workflow_dispatch` 는 같은 검사를 손으로 돌림(드라이런)
  - 릴리스 `published` 이고 태그가 `tray-v*` 일 때만 publish 잡이 exe, blockmap, latest.yml, dmg 를 그 릴리스에 올림(`--clobber`). 릴리스 빌드는 repo Variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 로 만들고 태그와 `desktop/package.json` version 이 다르면 멈춤
  - 절차와 주의는 위 '트레이 릴리스'

## 브랜치와 커밋

- 이슈 1개 = 브랜치 1개 `<type>/<이슈>-<슬러그>` (예: `feat/2-core-engine`). 단계마다 커밋하고 push
- 커밋: `<type>(<scope>): <대상 + 내용 + 추가/수정> (#이슈)` 예: `feat(core): 패 모양 판정 추가 (#2)`. scope 예: core, mp, ui, sql, ci, docs
- 이슈가 끝나면 main 으로 squash 머지(`git merge --squash`), 커밋 끝에 `Closes #n`(남은 일이 있으면 `Refs #n`). 작업 브랜치는 원격에 남겨 단계 커밋을 보존함
- 앞 브랜치 위에 쌓은 브랜치를 차례로 squash 할 때 충돌이 나면 `git reset --merge` 뒤 `git read-tree -u --reset <브랜치>` 로 그 브랜치 끝 트리를 그대로 커밋함(앞 단계가 이미 들어가 있으므로 squash 결과와 같음). 커밋 뒤 `git diff --quiet HEAD <브랜치>` 로 확인
- 커밋 작성자는 이 레포 로컬 설정의 GitHub noreply 주소. 새 PC 에서 clone 하면 `git config user.name khkim3115`,
  `git config user.email 111841405+khkim3115@users.noreply.github.com` 을 먼저 함 (전역 설정은 회사 메일이라 그대로 두지 않음)
- push 인증: 업무 PC 의 Windows 자격 증명에는 다른 GitHub 계정이 저장돼 있어 그대로 push 하면 403 이 남. 이 레포만
  `git config credential.https://github.com.helper ''` 뒤 `git config --add credential.https://github.com.helper '!gh auth git-credential'`
  로 gh 의 개인 계정(khkim3115) 토큰을 씀. 새 PC 에서도 `gh auth status` 가 khkim3115 인지 먼저 확인함
