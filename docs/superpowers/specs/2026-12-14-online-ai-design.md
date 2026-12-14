# 온라인 빈자리 AI 설계 (#6)

> 2026-12-14 사용자 승인. PLAN.md 결정 기록(2026-12-14 온라인 AI 자리)을 구체화함

## 목적

점심시간에 사람이 3명이 안 되거나 자리가 비어도 온라인 방을 열 수 있게 함. 방장이 대기실에서 AI 자리를 넣고, AI 는 혼자 하기와 같은 TS AI(`src/engine/ai.ts`)로 둠. AI 손패는 사람 누구에게도 보이지 않아야 함.

- 목표: 방장이 대기실에서 AI 자리와 난이도(쉬움, 보통, 어려움)를 넣고 뺌. 게임 중 AI 차례가 사람처럼 1초 안팎으로 진행됨
- 하지 않음: 게임 중 나간 사람의 자리를 AI 로 바꾸기, AI 만 남은 방을 계속 돌리기
- 실패로 보는 것: AI 손패가 클라이언트에 노출됨, 비밀 키가 레포나 브라우저에 들어감, AI 가 멈춰 게임이 멈춤

## 제약

- pg_net, pg_cron 이 서버에 없고 확장 추가는 금지. DB 가 함수를 직접 부를 수 없음
- Edge Function 은 요청당 CPU 2초, 실행 시간 150초. 게임 내내 도는 함수는 불가
- 어려움 AI 한 수는 이 PC 에서 중앙값 0.4ms, 최대 189ms(2107수 측정). CPU 한도 안
- 이 프로젝트는 새 키 체계(publishable, secret)를 씀. 옛 service_role 키는 2026년 말 종료 예정이라 쓰지 않음. Edge Function 에는 플랫폼이 `SUPABASE_SECRET_KEYS` 를 넣어 줌(등록할 비밀값 없음)
- 공유 프로젝트라 권한은 df_ 객체 이름을 하나씩 적어서만 바꿈

## 방식

| 방식 | 판단 |
|---|---|
| 브라우저가 봇 차례를 보고 df-ai 를 부름 | 채택. 지금의 시간 초과 처리(df_timeout)와 같은 구조 |
| DB 트리거가 pg_net 으로 df-ai 를 부름 | 불가. pg_net 이 없고 확장 추가 금지 |
| df-ai 하나가 게임 내내 돌며 둠 | 불가. 실행 시간 150초 한도 |

## 설계

### 1. df_room_players

- `bot_level text` 열 추가. null 이면 사람, 'easy', 'normal', 'hard' 이면 봇
- 봇 user_id 는 `gen_random_uuid()`(로그인 사용자가 아님). 손패 RLS(`user_id = auth.uid()`)에 맞는 사람이 없어 봇 손패는 아무도 못 읽음
- 닉네임은 'AI 1'~'AI 5' 중 빈 가장 작은 번호

### 2. 공개 RPC (authenticated)

- `df_add_bot(p_room uuid, p_level text default 'normal') returns void`: 방장, 대기실, 빈자리(최대 6) 중 가장 낮은 자리
- `df_remove_bot(p_room uuid, p_seat int) returns void`: 방장, 대기실, 그 자리가 봇일 때만
- 난이도 바꾸기는 빼고 다시 넣음

### 3. 기존 함수 변경

- `df_leave_room`: 방장 승계는 사람 중에서. '남은 회원 없음'은 사람만 셈. 사람이 다 나가면 대기실은 방을 지우고, 진행 중이면 abandoned
- `df_send_chat`: 사용자별 advisory lock(`pg_advisory_xact_lock(hashtext('df_chat'), hashtext(방||사용자))`)을 잡은 뒤 개수를 셈. 지금은 FOR KEY SHARE 끼리 서로 막지 않아 동시 요청이 10개 제한을 넘김
- df__deal, df__settle, df_timeout, df_start_game 은 그대로. 시작 조건은 봇 포함 3자리 이상

### 4. 서비스 전용 RPC (service_role 만 실행, SECURITY DEFINER)

- `df_bot_view(p_room uuid) returns jsonb`: 봇이 지금 할 일이 있으면 방 상태(version 포함), 봇 자리, 난이도, 봇 손패, 나간 카드(어느 손패에도 없는 카드), 교환이면 장수. 없으면 null
  - 할 일: status 가 playing 이고 차례 자리가 봇, 또는 exchange 이고 아직 안 돌려준 봇 부자(idx 순 첫째)
- `df_bot_act(p_room uuid, p_version int, p_seat int, p_type text, p_cards smallint[], p_kind text, p_low int) returns boolean`: 방을 잠그고 version 이 같고 그 자리가 봇일 때만 df__play, df__pass, df__exchange 뒤 df__settle. version 이 다르면 false(늦게 온 중복 호출). 규칙 위반은 기존 오류 그대로

### 5. df-ai (Edge Function)

- 입력 `{ room_id }`. verify_jwt 켬(supabase.functions.invoke 가 사용자 JWT 를 보냄)
- 순서: 호출자 JWT 로 `rpc/df_is_member`(아니면 403), 비밀 키로 `rpc/df_bot_view`, chooseAction, 비밀 키로 `rpc/df_bot_act`. 한 번 호출에 행동 하나
- 판정 로직은 `src/engine/botTurn.ts`(순수, vitest). 진입점 `supabase/functions/df-ai/index.ts` 는 연결만
- esbuild 로 한 파일로 묶어 MCP deploy_edge_function 으로 배포. 묶은 파일은 git 에 안 넣고 배포 뒤 get_edge_function 으로 내용 대조
- CORS 는 Pages 주소와 localhost(5173, 4173)만

### 6. 누가 언제 부르는지

- 브라우저 스토어의 0.5초 ticker 가 판단: playing 이고 차례가 봇, 또는 exchange 이고 지난 판 순위로 정해지는 부자 자리에 봇이 있음. 남의 교환 기록은 RLS 로 안 보이므로 교환은 version 마다 한 번 부르고, 할 일이 없으면 함수가 바로 끝냄
- 방장 브라우저가 새 version 을 본 뒤 0.9초에 부름. 다른 회원은 3.4초와 흔들기 뒤에도 version 이 그대로면 부름(방장 탭이 백그라운드거나 끊긴 경우)
- 한 브라우저는 version 마다 한 번. 중복 호출은 df_bot_act 의 version 검사로 한 번만 반영
- 모두 실패하면 지금처럼 마감(차례 turn_seconds, 교환 30초)에 df_timeout 이 자동 처리

### 7. 권한과 비밀 키 범위

- 비밀 키는 df-ai 의 env(플랫폼이 넣음)에만 있음. 레포, 문서, 대화에 값 없음. 코드에서 쓰는 곳은 df_bot_view, df_bot_act 호출 두 곳이고 apikey 헤더로만 보냄
- df_bot_view, df_bot_act: PUBLIC, anon, authenticated 회수, service_role 만 grant
- df_add_bot, df_remove_bot: authenticated
- 테이블 권한, RLS, Realtime 대상은 그대로. sql-parity 허용 목록에 위 내용을 넣음

### 8. 화면

- 대기실(방장): 'AI 추가' 버튼과 난이도 고르기, 봇 줄에 'AI 보통' 표시와 '빼기'. 다른 사람은 표시만
- 게임 판과 결과표: 자리 이름 옆에 AI 표시

### 9. 시험 (먼저 씀)

- vitest: 봇 view 를 RoundState 로 바꾸고 고른 행동이 실제 판에서 합법인지(무작위 판, 세 난이도, 교환 포함). df-ai 처리 순서(비회원 403, 할 일 없음, version 전달). 브라우저 호출 계획(방장과 다른 회원의 지연, 사람 차례면 안 부름)
- test:sql: 봇 추가와 빼기 조건. 사람과 봇이 섞인 세션을 df_bot_view, TS AI, df_bot_act 로 끝까지 두며 단계마다 TS 엔진과 대조. 늦은 version 무시. 봇 손패를 아무도 못 읽음. 사람이 다 나가면 방 정리, 방장 승계는 사람에게. 새 권한 매트릭스. 채팅 제한 그대로(동시 요청은 PGlite 가 연결 하나라 시험 못 함)

## 정한 것 (사용자가 고칠 수 있음)

- 어려움의 '나간 카드'는 서버가 '어느 손패에도 없는 카드'로 셈. 대부호 몰락으로 버린 카드도 들어가 그 경우만 사람보다 조금 더 앎. 낸 카드를 따로 기록하려면 df__play 를 고쳐야 해서 하지 않음
- 봇 차례 마감은 사람과 같은 turn_seconds
- 게임 중 나간 자리를 봇으로 바꾸기는 이번에 안 함

## 적용 순서

시험과 구현, 마이그레이션 3 과 `npm run test:sql -- --deep`, SQL 전문 승인 뒤 적용(스냅샷, 정의 해시 확인), df-ai 배포 승인, 실서버 시험(사용자 확인 뒤), 리뷰 1회, main squash 머지.
