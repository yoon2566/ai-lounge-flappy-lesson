# 플래피 게임 만들기

반 코드로 입장해서 날갯짓 게임을 체험하고, 퀴즈를 풀고, AI로 게임 그림을 만들어 게시판에 함께 올리는 수업 사이트예요.
누구나 가져가서 자기 Cloudflare 계정에 올려 쓸 수 있어요.

- 운영 예시: https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev

## 들어 있는 것

- `src/worker.mjs`와 `src/`: 서버·화면 원본 코드
- `dist/`: 배포용 화면 파일 (빌드 결과가 이미 들어 있어요)
- `build-lesson.mjs`: 화면 파일을 다시 만드는 빌드 스크립트
- `migrations/`, `src/*.sql`, `src/classroom/*.sql`: 데이터베이스 표 만드는 파일
- `wrangler.json`: Cloudflare 설정
- `prepare-*`, `fix-*`, `*-REPORT-*.md`, `tests/`: 개발 기록과 검사 스크립트

## 내 계정에 올리기 (Cloudflare)

준비물: Node.js 22 이상, Cloudflare 계정, OpenRouter 키

1. 로그인
   ```
   npx wrangler@4 login
   ```
2. 저장소 만들기 (데이터베이스 3개, KV 1개, R2 버킷 1개)
   ```
   npx wrangler@4 d1 create my-flappy-rankings
   npx wrangler@4 d1 create my-flappy-artworks
   npx wrangler@4 d1 create my-flappy-classrooms
   npx wrangler@4 kv namespace create LESSON_IMAGES
   npx wrangler@4 r2 bucket create my-flappy-lesson-images
   ```
3. `wrangler.json` 고치기
   - `name`을 원하는 주소 이름으로, `account_id`를 내 계정 ID로 바꿔요.
   - `FLAPPY_RANKINGS`, `ARTWORK_DB`, `CLASSROOM_DB`에 새 `database_id`를, `LESSON_IMAGES`에 새 KV `id`를, `LESSON_IMAGE_BUCKET`에 새 버킷 이름을 넣어요.
4. 표 만들기
   ```
   npx wrangler@4 d1 migrations apply FLAPPY_RANKINGS --remote
   npx wrangler@4 d1 execute ARTWORK_DB --remote --file src/board-schema.sql
   npx wrangler@4 d1 execute CLASSROOM_DB --remote --file src/classroom/classroom-schema.sql
   ```
   `src/classroom/` 안의 나머지 `*-schema.sql`과 `src/error-report-schema.sql`도 `CLASSROOM_DB`에 같은 방법으로 넣어요.
5. 비밀값 넣기
   ```
   npx wrangler@4 secret put SHERPA_OPENROUTER_KEY
   npx wrangler@4 secret put TEACHER_PASSWORD_HASH
   ```
   `SHERPA_OPENROUTER_KEY`는 그림 만들기 같은 AI 기능에 쓰는 OpenRouter 키예요.
   `TEACHER_PASSWORD_HASH`는 선생님 비밀번호를 바꾼 값이에요. 아래 명령의 `내비밀번호`를 바꿔 실행하고, 나온 한 줄을 그대로 넣어요.
   ```
   node -e "const c=require('crypto'),p=process.argv[1],s=c.randomBytes(16).toString('hex'),i=100000;console.log(JSON.stringify({salt:s,iterations:i,hash:c.pbkdf2Sync(p,Buffer.from(s,'hex'),i,32,'sha256').toString('hex')}))" 내비밀번호
   ```
6. 배포 (화면을 고쳤다면 먼저 `node build-lesson.mjs`)
   ```
   npx wrangler@4 deploy
   ```

## 쓰는 법

- 선생님: 첫 화면 오른쪽 아래 "선생님" → 비밀번호 → 수업 만들기 → 6자리 수업 코드를 학생에게 알려 줘요.
- 학생: 수업 코드로 들어가서 활동해요. 만든 작품은 게시판에 올려 반 친구들과 볼 수 있어요.

## 알아 둘 것

- 이 저장소는 운영 중인 사이트의 코드를 그대로 올린 것이라, 개발 중에 쓴 검사 스크립트와 작업 기록도 함께 들어 있어요. 배포에는 필요 없어요.
- 설정 파일의 `account_id`, `database_id`, 이름은 원래 운영 사이트 값이에요. 꼭 내 값으로 바꾼 뒤 배포하세요.
- 새 계정에 처음부터 배포하는 과정은 따로 시험해 보지 않았어요. 막히는 곳이 있으면 이슈로 알려 주세요.
- AI 사용료는 넣은 키의 계정에서 나가요.
- 운영 키, 비밀번호, 학생 작품, 데이터베이스 내용은 들어 있지 않아요.

## 라이선스

MIT 라이선스예요. 학교 수업은 물론 상업적 용도까지 누구나 자유롭게 쓰고, 고치고, 다시 배포할 수 있어요. 저작권 표시와 라이선스 문구만 함께 남겨 주세요. 자세한 내용은 [LICENSE](LICENSE)를 보세요.

함께 들어 있는 외부 코드는 각자의 라이선스를 따라요.
- `assets/original-source/`, `backup-inputs/nebez-floppybird-*.tar`: [nebez/floppybird](https://github.com/nebez/floppybird), Apache License 2.0 (`assets/original-source/LICENSE`). 수업 4쪽 소개 화면의 참고 자료로 보관한 것이고, 수업 게임은 따로 새로 만든 코드예요.
- "Flappy Bird"는 원작자의 게임 이름이에요. 이 저장소의 라이선스가 원작 게임의 이름이나 그림을 쓸 권리를 주는 것은 아니에요.
