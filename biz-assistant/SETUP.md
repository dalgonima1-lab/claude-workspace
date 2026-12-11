# 사업 비서 설치 안내 (개발자용)

통화 녹음을 자동으로 사업 기록(거래처, 일정, 할 일, 금전, 장애)으로 정리하고, 쌓인 기록을 자연어로 물어볼 수 있는 개인용 안드로이드 앱 + 웹 + 중계 서버다.
이 문서는 **자기 서버와 자기 API 키로 따로 운영**하려는 개발자를 위한 설치 절차다. 한 번 세팅하면 폰 앱, 웹, 자동 업데이트까지 모두 자기 것으로 돈다.

소요 시간은 서버 30분, 앱 설정 10분 정도다. 사업 맥락(회사 이름, 거래처)을 바꾸는 작업이 추가로 30분쯤 든다.

## 1. 구성

```
갤럭시 폰 (통화 녹음)                     컴퓨터 브라우저
   │ 안드로이드 앱  ──────────┐              │ 웹 (relay-server/public)
   │ 녹음 → WAV 조각 → 업로드 │              │
   ▼                        ▼              ▼
중계 서버  Vercel 서버리스 함수 (biz-assistant/relay-server)
   ├─ /api/transcribe  → OpenAI 음성 인식 (gpt-4o-mini-transcribe)
   ├─ /api/analyze, /api/refine, /api/ask, /api/draft-reply → Claude API
   └─ /api/data        → Neon Postgres (폰·웹이 같은 기록을 봄)
```

- 폰 앱이 통화 녹음 파일을 감지해 16kHz WAV 조각으로 바꾸고 서버에 올린다. 서버가 글자로 바꾸고 Claude가 구조화한다. 결과는 폰의 "확인 대기"에 알림으로 들어온다.
- 모든 요청은 `x-app-token` 헤더의 공유 토큰으로 인증한다. API 키는 서버 환경 변수에만 있고 폰에는 들어가지 않는다.
- 데이터는 서버 DB가 원본이고 폰(Room)과 웹(메모리)이 동기화한다. 충돌은 마지막 수정이 이긴다.

## 2. 준비물

| 항목 | 용도 | 비용 |
|---|---|---|
| GitHub 계정 | 저장소 포크, 앱 릴리스 빌드(Actions) | 무료 |
| Vercel 계정 | 중계 서버 + 웹 호스팅 | Hobby 무료로 충분 |
| Neon Postgres | 기록 저장. Vercel Storage에서 바로 만들 수 있음 | 무료 티어로 충분 |
| Claude API 키 | 분석, 질문 답변. platform.claude.com → API Keys | 사용량 과금 (선불 크레딧) |
| OpenAI API 키 | 통화 녹음 → 글자. platform.openai.com → API keys | 사용량 과금. 없으면 공유 버튼으로 텍스트만 넣는 방식으로 쓸 수 있음 |
| 갤럭시 폰 (Android 10 이상) | 통화 자동 녹음이 되는 기종. 폴드 8에서 개발·검증 | |
| JDK 17, Android SDK 35 | 앱 코드를 고쳐서 직접 빌드할 때만 | |

Claude API 키는 Claude 구독(Pro/Max)과 별개다. 콘솔에서 크레딧을 충전해야 한다.

## 3. 저장소 가져오기

1. `https://github.com/dalgonima1-lab/claude-workspace` 를 **Fork** 한다. 공개 저장소라 그대로 포크된다.
2. 필요한 폴더는 `biz-assistant/` 아래 둘이다.
   - `relay-server/` 서버 + 웹
   - `android/` 폰 앱
3. 포크를 자기 계정에 두면 뒤에서 GitHub Actions로 APK를 빌드하고 앱이 거기서 업데이트를 받는다.

## 4. 서버 배포 (Vercel)

1. Vercel → **Add New → Project** → 포크한 저장소 Import.
2. **Root Directory** 를 `biz-assistant/relay-server` 로 지정한다. Framework Preset은 **Other**. 빌드 명령은 비워 둔다. Deploy.
3. 프로젝트 → **Storage** → **Create Database** → **Neon** → 만든 뒤 프로젝트에 **Connect**. `DATABASE_URL` 환경 변수가 자동으로 들어간다. 테이블은 첫 요청 때 서버가 만든다.
4. 프로젝트 → **Settings → Environment Variables** 에 아래를 넣는다 (Production, Preview 모두).

| 변수 | 값 | 필수 |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude API 키 | 필수 |
| `APP_SHARED_TOKEN` | `openssl rand -hex 32` 로 만든 긴 무작위 문자열. 폰과 웹에 넣을 비밀번호 역할 | 필수 |
| `OPENAI_API_KEY` | OpenAI 키. 통화 녹음 자동 처리용 | 자동 처리 쓰면 필수 |
| `DATABASE_URL` | Neon 연결(3번에서 자동) | 폰·웹 동기화 쓰면 필수 |
| `CLAUDE_MODEL` | 기본 `claude-opus-5-5`. 비용을 줄이려면 `claude-sonnet-5-5` 또는 `claude-haiku-5-5` | 선택 |
| `CLAUDE_EFFORT` | `low` ~ `max`. 기본 `high` | 선택 |
| `OPENAI_TRANSCRIBE_MODEL` | 기본 `gpt-4o-mini-transcribe`. 더 정확하게는 `gpt-4o-transcribe` | 선택 |
| `BUSINESS_PROFILE` | 사업 맥락(5장 참고). 여러 줄 | 선택이지만 바꿔야 함 |
| `OWNER_TITLE` | 물어보기에서 사용자를 부르는 말. 예 `OO전기 대표` | 선택 |

5. 환경 변수를 넣은 뒤 **Deployments → 최신 배포 → Redeploy** 한다. 환경 변수는 재배포해야 반영된다.
6. 확인:

```bash
curl https://<프로젝트>.vercel.app/api/health
# {"ok":true,"model":"claude-opus-5-5","transcribe":true}
# ok:false 면 problem 에 빠진 변수 이름이 나온다.

curl -X POST https://<프로젝트>.vercel.app/api/analyze \
  -H "content-type: application/json" -H "x-app-token: <APP_SHARED_TOKEN>" \
  -d '{"text":"내일 오후 2시에 군자역 전기실 점검 들어가겠습니다. 잔금 350만원은 검수 끝나면 드릴게요.","source":"call","received_at":"2026-12-11T10:00:00+09:00","known_orgs":[],"known_projects":[]}'
```

응답에 `analysis.events`(점검 일정)와 `analysis.money`(잔금 3500000)가 들어 있으면 끝이다.

### 로컬 개발

```bash
cd biz-assistant/relay-server
npm install
npm run typecheck
npm test            # Claude 호출 없이 스키마·DB·코퍼스 테스트 (내장 Postgres 사용)
ANTHROPIC_API_KEY=... npm run try   # 실제 분석 한 번
```

## 5. 사업 맥락 바꾸기

프롬프트와 앱에 원작자의 회사(제이피앤텍, 서일이앤씨), 주요 발주처(서울교통공사), 협력업체(알트에이)가 들어 있다. 두 단계로 바꾼다.

### 5-1. 서버 프롬프트: 환경 변수만

`BUSINESS_PROFILE` 에 줄마다 `- `로 시작하는 글로 사업 맥락을 적는다. 기본값과 작성 요령은 `relay-server/lib/profile.ts` 에 있다. 예:

```
- 사용자는 OO전기 대표다. 모든 기록의 소속은 "OO전기"다.
- 주요 발주처는 한국철도공사다. 역, 사업소 단위로 담당자가 다르므로 조직명은 구체적으로 적는다.
- 납품 품목은 역사 조명 설비다.
- △△테크는 협력업체(partner)다. △△테크가 하기로 한 일은 owner="partner"로 둔다.
- 자재·외주 업체는 vendor, 그 밖의 조직은 other.
- 사용자(OO전기 대표)는 전사본의 화자 중 한 명이다. "우리", "저희"는 사용자 측을 가리킨다.
```

`OWNER_TITLE` 에는 `OO전기 대표` 처럼 호칭을 넣는다.

### 5-2. 소속(entity) 이름: 코드 세 곳

기록마다 "어느 회사 일인지"를 고르는 소속 목록은 모델 출력 스키마에 고정값으로 들어가 있어 코드를 고쳐야 한다. 회사가 하나면 하나만 남기고 `"불명"`은 그대로 둔다.

| 위치 | 바꿀 것 |
|---|---|
| `relay-server/lib/schema.ts` | `EntitySchema = z.enum([...])` |
| `relay-server/public/labels.js` | `ENTITIES`. `app.js` 의 `"제이피앤텍"` 기본값 3곳과 `EntityPill` 색 조건도 |
| `android/.../data/settings/Settings.kt` | `ENTITIES`. `ui/common/Components.kt` 의 `EntityPill` 색 조건도 |

```bash
grep -rn "제이피앤텍\|서일이앤씨" biz-assistant --include=*.ts --include=*.js --include=*.kt
```

로 남은 곳을 확인한다. `relay-server/test` 의 테스트 입력에도 이름이 있지만 동작과는 무관하다.

## 6. 앱 설치

### 6-1. 빠른 길: 원본 릴리스 APK 사용

소속 이름을 바꾸지 않았다면 앱 코드를 건드릴 필요가 없다.

1. `https://github.com/dalgonima1-lab/claude-workspace/releases/latest` 에서 `biz-assistant-<버전>.apk` 를 폰에 받는다.
2. 설치할 때 "출처를 알 수 없는 앱" 허용을 켠다. Play Protect가 경고하면 "무시하고 설치"를 누른다. 스토어에 올리지 않은 앱이라 늘 나오는 경고다.
3. 앱 → **설정** 탭:
   - **서버 주소**를 자기 Vercel 주소(`https://<프로젝트>.vercel.app`)로 바꾼다.
   - **서버 토큰**에 `APP_SHARED_TOKEN` 값을 넣고 **연결 테스트** → "연결 정상" → **저장**.
   - **캘린더 권한 허용** 뒤 일정을 넣을 캘린더(삼성 캘린더 등)를 고른다.
   - **통화 녹음 자동 처리**를 켠다. 요청하는 권한(오디오 파일 읽기, 전화 상태, 알림)을 모두 허용하고, 배터리 최적화 제외도 허용한다.
4. 폰 전화 앱 → 설정 → **통화 녹음 → 자동 녹음** 을 켠다. 앱은 `Recordings/Call` 폴더 또는 이름이 "통화 녹음"으로 시작하는 오디오 파일을 감지한다.

이 길의 단점은 **앱 업데이트가 원본 저장소 릴리스를 따라간다**는 점이다. 원작자가 새 버전을 올리면 앱이 그것을 받는다. 서버 API는 하위 호환을 지키지만, 완전히 독립하려면 6-2로 간다.

### 6-2. 독립 운영: 직접 빌드와 자기 릴리스

1. 코드에서 두 곳을 자기 것으로 바꾼다.
   - `android/.../data/settings/Settings.kt` 의 `DEFAULT_SERVER_URL` → 자기 Vercel 주소
   - `android/.../update/UpdateChecker.kt` 의 `LATEST` → `https://api.github.com/repos/<내계정>/<저장소>/releases/latest`
2. 서명키를 새로 만든다. 원본 암호화 키 파일(`android/keystore/biz-assistant.keystore.enc`)은 비밀번호가 없으면 못 쓴다.

```bash
cd biz-assistant/android
keytool -genkeypair -v -keystore my.jks -alias bizassistant -keyalg RSA -keysize 2048 -validity 10000
# 저장소에는 암호화해서만 올린다
openssl enc -aes-256-cbc -pbkdf2 -salt -in my.jks -out keystore/biz-assistant.keystore.enc -pass pass:"<긴 암호>"
rm my.jks   # 원본은 안전한 곳에 따로 백업
```

3. GitHub 포크 → **Settings → Secrets and variables → Actions** 에 `KEYSTORE_PASSPHRASE` = 위 `<긴 암호>` 를 넣는다.
4. `.github/workflows/android-release.yml` 의 `APK 빌드` 단계 `env` 를 자기 키에 맞게 고친다 (`KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`). 비밀번호도 Secrets로 빼는 편이 좋다.
5. `app/build.gradle.kts` 의 `versionCode`, `versionName` 을 올리고 커밋·푸시한 뒤 **Actions → 사업 비서 앱 릴리스 → Run workflow** 를 누른다. 몇 분 뒤 Releases에 `app-v<버전>-<코드>` 가 생기고 APK와 `version.json` 이 붙는다.
6. 그 APK를 폰에 설치한다. 이후에는 앱이 하루 한 번 자기 저장소 릴리스를 확인하고, 새 버전이 있으면 "업데이트" 배너로 받는다.

주의: 서명키가 다른 APK는 기존 앱 위에 덮어 설치되지 않는다. 6-1 APK를 먼저 쓰다가 6-2로 바꾸면 앱을 지우고 다시 설치해야 한다. 기록은 서버에 있으니 다시 로그인하면 돌아온다.

로컬 빌드:

```bash
cd biz-assistant/android
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew :app:assembleRelease     # 서명키 env 없으면 디버그 키로 서명
# app/build/outputs/apk/release/app-release.apk
```

## 7. 웹

브라우저에서 `https://<프로젝트>.vercel.app` 을 열고 `APP_SHARED_TOKEN` 을 넣는다. 토큰은 그 브라우저의 localStorage에만 저장된다. 45초마다 서버에서 새 기록을 받아오고, 수정은 즉시 서버로 올라간다. 빌드 과정이 없는 정적 파일이라 Vercel 재배포만 하면 반영된다.

## 8. 비용 감

- Vercel Hobby, Neon 무료 티어는 개인 사용량에서 한도에 닿지 않는다.
- Claude: 통화 한 건 분석에 입력 수천 토큰, 출력 1~2천 토큰 정도. `CLAUDE_MODEL` 을 Sonnet이나 Haiku로 내리면 비용이 크게 준다.
- 물어보기(`/api/ask`)는 질문마다 **저장된 기록 전체**를 모델에 보낸다. 기록이 많아질수록 한 질문의 비용이 커진다. 오래된 기록은 요약만 보내도록 서버가 자르지만(`lib/ask.ts` 의 `MAX_CORPUS_CHARS`), 자주 쓸 거면 모델을 낮추거나 이 값을 줄인다.
- OpenAI 전사는 통화 분(分) 단위 과금이다. 가격은 platform.openai.com/pricing 에서 확인한다.

## 9. 문제가 날 때

| 증상 | 원인과 처치 |
|---|---|
| `/api/health` 가 `ok:false` | `problem` 에 빠진 환경 변수 이름이 나온다. 넣고 Redeploy |
| 앱 연결 테스트 401 | 토큰 불일치. 앞뒤 공백 확인 |
| 통화가 끝났는데 "확인 대기"에 안 뜸 | 전화 앱 자동 녹음이 꺼져 있거나 앱의 오디오 파일 권한이 없음. 설정 탭 하단 "최근 녹음" 목록에 파일이 보이는지 본다 |
| "분석 실패" 상태 | 설정의 녹음 목록에서 사유를 본다. `OPENAI_API_KEY` 가 없으면 전사가 안 된다 |
| 모델 오류 400 "compiled grammar is too large" | 스키마를 키운 경우. `lib/refine.ts` 처럼 모델용 스키마를 단순하게 두고 서버에서 변환한다 |
| Play Protect 차단 | 스토어 밖 APK라 뜨는 경고. "무시하고 설치". 앱은 설치 권한(`REQUEST_INSTALL_PACKAGES`)을 요구하지 않는다 |

## 10. 코드 안내

| 경로 | 내용 |
|---|---|
| `relay-server/api/*.ts` | Vercel 함수 진입점. 인증과 입력 검증만 하고 `lib/` 를 부른다 |
| `relay-server/lib/schema.ts` | 분석 결과 스키마(zod). 모델 구조화 출력에 그대로 쓴다 |
| `relay-server/lib/prompt.ts`, `lib/profile.ts` | 분석 규칙과 사업 맥락 |
| `relay-server/lib/ask.ts` | 물어보기. 기록을 코퍼스로 묶어 질문에 답한다 |
| `relay-server/lib/data.ts` | 기록 저장. `items(kind, uid, updated_at, data jsonb)` 한 테이블, 마지막 수정 우선 |
| `relay-server/public/` | 웹. Preact + htm, 빌드 없음 |
| `android/app/src/main/java/com/jpntech/bizassistant/recordings/` | 녹음 감지(WorkManager), WAV 변환, 조각 업로드 |
| `.../data/sync/` | 서버와 양방향 동기화 |
| `.../ui/` | Compose 화면. 오늘, 거래처, 장애, 물어보기, 설정, 확인, 기록 상세 |
| `.github/workflows/android-release.yml` | APK 빌드와 GitHub 릴리스 |

더 자세한 API 설명은 `relay-server/README.md`, 앱 화면 설명은 `android/README.md`, 설계 배경은 `../notes/사업비서-앱-설계.md` 에 있다.
