# Supabase 방명록 연결 안내

기존 Vite·TypeScript 메인 화면을 유지하고 우상단에 **방명록** 버튼을 추가했습니다. 방명록 주소는 `#/guestbook`입니다. GitHub Pages의 정적 호스팅에서 직접 열거나 새로고침해도 별도 서버의 경로 처리가 필요하지 않습니다.

이름(최대 30자)과 메시지(최대 500자)를 Supabase에 저장하고, 저장 성공 직후 색상과 기울기가 다른 포스트잇으로 표시합니다. 다른 방문자의 새 글도 Supabase Realtime으로 받습니다. 최신순 24개씩 표시하며 **이전 메모 더 보기**로 추가 조회합니다. 입력 내용을 HTML로 해석하지 않아 메시지에 태그를 넣어도 텍스트로 표시합니다.

현재 구현은 완료되었지만 실제 프로젝트의 URL·공개 키 입력, 데이터베이스 SQL 실행, GitHub에 업로드·배포하는 작업은 아래 순서대로 진행해야 합니다. 이 폴더에는 `.git`이나 실제 Supabase 연결 정보가 없습니다.

## 1. Supabase에 방명록 테이블 만들기

1. [Supabase Dashboard](https://supabase.com/dashboard)에서 이미 만든 프로젝트를 엽니다.
2. 왼쪽 **SQL Editor → New query**를 엽니다.
3. 이 프로젝트의 [`supabase/guestbook.sql`](supabase/guestbook.sql) 파일 전체를 복사하여 붙여 넣습니다.
4. **Run**을 누르고 성공 여부를 확인합니다.
5. **Table Editor**에 `public.guestbook_entries` 테이블이 생겼는지 확인합니다.

SQL 하나로 다음을 설정합니다.

- `id`, `name`, `message`, `created_at` 컬럼과 길이·공백 입력 제한
- 최신순 정렬용 인덱스
- RLS 활성화와 방문자의 읽기·작성 정책
- 방문자는 수정·삭제하거나 작성 시간을 직접 지정할 수 없도록 권한 제한
- `supabase_realtime` publication에 테이블 등록

이 파일은 이 기능 전용 테이블을 새로 만드는 것을 전제로 합니다. 이 파일로 만든 테이블에는 다시 실행해도 됩니다. **같은 이름의 테이블을 이미 별도로 만들었다면** 먼저 스키마와 정책을 비교하세요. `create table if not exists`는 기존 컬럼을 변경하지 않습니다.

## 2. 프로젝트 URL과 공개 키 확인하기

프로젝트의 **Connect** 화면 또는 **Project Settings → Data API / API Keys**에서 다음 두 값을 확인합니다. 대시보드 버전에 따라 메뉴 이름이 조금 다를 수 있습니다.

| 필요한 값 | 어디에 입력하는가 |
| --- | --- |
| Project URL (`https://프로젝트ID.supabase.co`) | `VITE_SUPABASE_URL` |
| Publishable key (`sb_publishable_...`) | `VITE_SUPABASE_PUBLISHABLE_KEY` |

구형 프로젝트의 `anon` 공개 키도 사용할 수 있습니다. **Secret key(`sb_secret_...`)와 `service_role` 키는 사용하면 안 됩니다.** 브라우저에 들어가는 환경변수는 빌드된 JavaScript에 포함되어 누구나 볼 수 있습니다. 공개 키의 데이터 접근 범위는 위 SQL의 권한과 RLS로 제한합니다. 빌드 설정에서도 비공개 키를 거부합니다.

이 기능은 로그인을 사용하지 않으므로 Supabase Auth의 Site URL, 로그인 Redirect URL, OAuth 설정은 필요하지 않습니다. Project URL에는 대시보드 주소나 PostgreSQL 연결 문자열을 넣지 마세요.

공식 참고: [API 키](https://supabase.com/docs/guides/getting-started/api-keys), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Realtime Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes).

## 3. 내 컴퓨터에서 연결 확인하기

터미널에서 이 프로젝트 폴더로 이동한 뒤 실행합니다. Node.js 24를 권장합니다.

```sh
npm install
cp .env.example .env.local
```

`.env.local`의 예시 값을 실제 값으로 바꿉니다.

```dotenv
VITE_SUPABASE_URL=https://본인프로젝트ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_본인의공개키
```

```sh
npm run dev
```

터미널에 표시된 Local 주소를 열고 다음을 확인합니다.

1. 메인 화면 우상단의 **방명록** 버튼으로 이동합니다.
2. 이름과 메시지를 입력하고 **작성하기**를 누릅니다.
3. 포스트잇이 바로 생기는지 확인합니다.
4. 페이지를 새로고침해도 글이 남아 있는지 확인합니다.
5. Supabase Table Editor에서도 같은 행을 확인합니다.
6. 같은 방명록을 다른 탭에서도 열어 두고 한쪽에서 작성합니다. 다른 쪽에 새로고침 없이 포스트잇이 생기면 Realtime도 연결된 상태입니다.

`.env.local`을 바꿨다면 개발 서버를 종료한 뒤 다시 시작하세요. `.env`와 `.env.local`은 Git에서 제외되어 있습니다. 연결 값이 없을 때는 준비 중 화면을 표시하며, 저장되지 않은 가짜 메모를 보여주지 않습니다.

## 4. GitHub에 배포용 변수 등록하기

`.env.local`은 GitHub에 올라가지 않으므로 배포용 값을 따로 넣어야 합니다.

1. **현재 웹사이트를 배포하는 GitHub 저장소**를 엽니다.
2. **Settings → Secrets and variables → Actions → Variables** 탭을 선택합니다.
3. **New repository variable**로 아래 두 변수를 각각 만듭니다.

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | 위에서 확인한 Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 위에서 확인한 Publishable key 또는 anon key |

제공된 워크플로는 **Repository Variables**를 읽습니다. Secrets 탭에만 등록하면 읽지 못하므로 반드시 Variables 탭을 사용하세요. 두 값은 브라우저 공개용입니다. 비공개 키를 등록하지 마세요.

## 5. 기존 GitHub Pages에 변경 내용 배포하기

1. 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
2. 수정한 소스 전체를 기존 저장소에 반영합니다. `.env.local`, `node_modules`, `dist`는 올리지 않아도 됩니다. 새로 추가한 `.github/workflows/deploy.yml`, `vite.config.ts`, `src`, `tests`, `supabase` 폴더와 `package.json`, `package-lock.json`은 꼭 포함하세요.
3. `main` 또는 `master` 브랜치에 커밋을 올립니다. 다른 브랜치를 배포한다면 `deploy.yml`의 `branches`를 실제 브랜치명으로 수정하세요.
4. GitHub **Actions → Deploy to GitHub Pages**에서 `build`, `deploy`가 모두 성공했는지 확인합니다. **Run workflow**로 수동 실행할 수도 있습니다.
5. **Settings → Pages**에 표시되는 기존 사이트 주소를 엽니다. 방명록 버튼과 작성·새로고침·두 탭 동기화를 다시 확인합니다.

이 폴더는 Git 저장소의 복사본이어서 원격 저장소를 알 수 없습니다. 기존 저장소를 clone한 작업 폴더에 변경 파일을 복사하여 커밋하거나 GitHub 웹에서 업로드하세요. 이미 배포 워크플로가 있는 원본 저장소라면 중복 배포가 되지 않도록 제공된 워크플로와 통합하세요. 기존 사이트에 커스텀 도메인이 있다면 원본 저장소의 `public/CNAME`도 유지하세요.

워크플로가 `npm ci` → 테스트 → `npm run build`를 실행해 만든 `dist`만 GitHub Pages에 배포합니다. 별도의 애플리케이션 서버는 만들지 않습니다. 빌드 시점에 환경변수가 들어가므로 GitHub 변수 값을 바꾸면 워크플로를 다시 실행해야 합니다.

Vite의 `base: './'`와 상대경로 에셋으로 저장소 하위 경로에서도 이미지와 아이콘이 표시됩니다. 공식 참고: [Vite의 GitHub Pages 배포 안내](https://vite.dev/guide/static-deploy.html#github-pages).

## 문제 해결

| 증상 | 확인할 항목 |
| --- | --- |
| “방명록을 준비 중이에요” 표시 | 로컬 `.env.local` 또는 GitHub Variables 두 값 확인, 서버 재시작 또는 재배포 |
| 빌드가 공개 키 오류로 실패 | Publishable 또는 anon 키인지, 값 앞뒤의 불필요한 따옴표·공백이 없는지 확인 |
| 읽기·저장 실패 | Project URL과 키가 같은 프로젝트인지, 프로젝트가 일시중지 상태가 아닌지, SQL 전체가 성공했는지 확인 |
| 저장은 되지만 다른 탭에 즉시 안 나타남 | SQL 마지막 publication 등록 부분을 확인. Supabase의 Database → Publications에서 `supabase_realtime`에 `guestbook_entries` 포함 여부와 네트워크의 WebSocket 차단 여부 확인 |
| 연결이 끊기거나 절전 후 새 글이 누락됨 | 재연결·탭 복귀 시 최신 글을 다시 조회하고, 페이지가 보이는 동안 30초마다 보완 조회합니다. 연결이 불안정하면 새로고침으로 다시 확인 |
| 배포 시 환경변수 없음 오류 | 저장소 Actions의 **Variables** 탭에 정확한 이름으로 등록했는지 확인 |
| 배포 워크플로가 실행되지 않음 | 브랜치명이 `main` 또는 `master`인지, Actions 사용이 허용되어 있는지 확인 |

로그인 없이 누구나 작성 가능한 공개 방명록입니다. 악성 글은 Supabase Table Editor에서 관리자가 삭제할 수 있으며, 삭제 후 페이지를 새로고침하면 반영됩니다. 공개 작성 정책 자체에는 스팸 방지나 요청 횟수 제한이 포함되어 있지 않습니다. 많은 사람이 사용하는 서비스로 확장한다면 별도 Supabase 내 검증·제한 설계를 추가하세요.

## 개발 확인 명령

```sh
npm test
npm run build
npm run preview
```

자동 테스트는 브라우저 DOM을 모사하여 조회·작성·실시간 이벤트·오류 복구 동작을 검증합니다. 실제 Supabase의 SQL 실행, RLS, Realtime 수신과 실제 브라우저의 시각적 레이아웃 검증은 연결 설정 후 위 체크리스트로 확인해야 합니다.
