# 플래피 작품 게시 별명 수정 — 로컬 준비본

대상: `nickname-only-20261120`, 기준 `c8fa85b2a4facd0c04e51e47c752193a3c5399ae`. 배포·push·운영 데이터 쓰기 없음. 원래 저장소 작업 파일은 수정하지 않음.

**선생님 사용 방식 / 변경 전 확인**

- 카드·상세에 작성자 문자열을 표시하고, 로그인한 선생님은 `정보 수정`에서 제목·작성자를 수정한다. 학생 계정·출석부와 작성자를 연결하거나 실명으로 권한을 판단하는 기능은 확인되지 않았다. 원래 별명도 허용하던 흐름이므로 기능상 수업 운영을 유지한다.
- 공개·반별 모두 빈칸은 화면/API에서 거절함을 기준 준비본의 로컬 워커로 먼저 확인했다. 반별 API에서 `author` 항목을 생략한 경우에만 기존대로 `익명`을 사용한다.
- 교사 일반 관리 API는 기존 1~40자 검사였고, 반별 제목 전용 API는 작성자를 바꾸지 않는다. 변경 후 일반 관리에서는 **기존 작성자와 같으면 길이를 재검사하지 않고**, 새 작성자로 바꿀 때 2~12자를 검사한다. 욕설 검사는 유지한다.

**바꾼 파일 / 줄**

| 파일 | 변경 위치·내용 |
|---|---|
| `src/enhanced-flow.js:120` | 별명 라벨·예시·muted 안내·기존 문단 변경, maxlength 12. 안내 추가에 따른 버튼 가림을 막기 위해 이 폼 행 간격만 8px |
| `src/enhanced-flow.js:122` | 빈칸 거절 유지, 1/13자 안내 |
| `src/board-text-policy.mjs:10` | 공통 2~12자 검사·오류 문구 |
| `src/board-api.mjs:39` | 공개 POST 게시/업데이트 길이 검사 |
| `src/classroom/classroom-board-api.mjs:31,220` | 반별 POST/PATCH, 교사 변경 시 검사·기존값 예외 |
| `src/board.html:11,34`, `src/board.js:69` | HTML 파일 게시 별명 표시·안내·길이 검사 |
| `src/classroom/classroom-board.html:40` | 교사 입력 라벨·maxlength |
| `src/classroom/classroom-board.js:247,286,296` | 교사 표시 문구·변경값 검사 |
| `prepare-nickname-release.mjs:1` | 기준 준비본 보존·변경 파일 검증·새 준비본 생성 |
| `tests/nickname.test.mjs:1`, `tests/run-nickname-regressions.mjs:1` | 로컬 워커·Chrome 검증, 운영 검사 제외한 명시적 실행 목록 |

기존 테스트 6개(`classroom-flow`, `classroom-qr`, `save-fix`, `search-repost-qr`, `single-post`, `storage-cleanup`)는 바뀐 입력 라벨 선택자만 갱신했다. `src/worker.mjs`는 경로를 해당 API에 넘기는 역할이므로 수정하지 않았다. `dist`도 수정하지 않았다.

**길이 규칙**

- `src/rankings.mjs:2`의 최종 별명은 2~12자. 작품 게시 화면 maxlength와 공개·반별 서버 검사를 12자로 일치시켰다. 앞뒤 공백 제거 후 JavaScript `length` 기준 2~12자이며, 짧으면 `별명은 2~12자로 적어 주세요.`를 표시한다.
- 순위의 AI 검사·자동 별명 대체·문자 종류 제한은 이번 변경에 옮기지 않았다. 읽기 API와 기존 데이터는 변경하지 않는다. 기존 긴 작성자는 학생이 다시 게시/업데이트할 때 새 규칙을 따르며, 선생님은 그대로 두고 제목만 고칠 수 있다.

**로컬 확인**

- Miniflare/workerd 임시 D1·R2·KV와 별도 Chrome으로 실제 버튼 조작. 외부 요청 차단, 운영 연결 없음.
- 별명 검사 12개 항목: 공개·반별 2/12자 게시와 업데이트, 1/13자·빈칸 거절, HTML 파일 게시, 작성자 생략 기본값, 기존 50자 작성자의 카드·상세 표시, 교사 제목만 수정 및 별명 변경, 공개 사본 동기화.
- 최종 준비본으로 기존 로컬 회귀 검사 **16개 모두 통과**: `evidence/nickname-20261120/regressions/results.json`. 수업 생성·입장·게시·교사 수정/삭제 검사는 **임시 로컬 데이터로만** 실행했다. `classroom-production.test.cjs` 및 운영용 검사는 실행하지 않았다.
- 스크린샷 15개와 JSON 증거: `evidence/nickname-20261120/`. 주 화면·HTML 업로드·교사 화면을 이미지로 확인했다.
- 기준 준비본 파일 해시 보존. 준비본은 정적 파일 6개와 워커/소스맵 2개 변경, 수업 JS 해시 파일 1개 추가. 배포 설정·바인딩 변경 없음.

**확인하지 않은 것 / 범위 밖 발견**

- 운영 접속·배포·실제 학생 기기·Drive 동기화는 검증하지 않았다. 운영 버전 `0f209bb5`와 기준 커밋의 대응은 사용자 제공 정보이며, 전체 버전 UUID는 재조회하지 않았다.
- 모든 과거 로컬 테스트를 실행한 것은 아니다. 실행 목록과 로그는 위 결과 JSON에 있다. 과거 준비본을 요구하는 레이아웃/전체 저장 검사 등은 이번 16개 목록에 포함하지 않았다.
- 2~12자 실명 자체를 자동 식별·차단하지는 않는다. 안내와 길이 제한만 적용했으며, 실명 판별·자동 별명 생성은 범위 밖이다.
- 기존의 학생 실명 식별표가 있다면 별명과 학생의 연결은 선생님이 별도로 확인해야 한다. 코드에는 해당 식별표가 없다.

**배포 준비 — 아래 명령은 실행하지 않음**

준비본: `output/nickname-20261120/` (기준: `output/no-autolock-20261114/`). 이후 별도로 배포를 승인받은 경우에만 이 작업 폴더에서 실행한다.

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable('1_CLOUDFLARE_API_TOKEN','User')
wrangler.cmd deploy --config output/nickname-20261120/wrangler.json --keep-vars
```

되돌릴 때는 버전 목록에서 **`0f209bb5`로 시작하는 전체 UUID**를 확인하고 아래 자리표시자를 바꾼다. 잘린 ID만으로 실행하지 않는다.

```powershell
wrangler.cmd versions list --config output/nickname-20261120/wrangler.json
wrangler.cmd rollback <0f209bb5로_시작하는_전체_UUID> --config output/nickname-20261120/wrangler.json --message "Restore pre-nickname production version"
```

롤백은 Worker 코드·정적 자산을 되돌리며 D1/KV/R2 데이터를 되돌리지 않는다. 이 변경에는 데이터 마이그레이션이 없다.

**커밋 미완료 — 환경 권한 제한**

`git add`에서 원래 저장소 아래 worktree 메타데이터의 `index.lock` 생성이 `Permission denied`로 거부됐다. 스테이징/커밋/push는 이루어지지 않았고 HEAD는 `c8fa85b2a4facd0c04e51e47c752193a3c5399ae`다. 현재 환경은 해당 Git 메타데이터에 쓰기 권한이 없고 권한 상승도 허용하지 않는다.

커밋 메시지는 `evidence/nickname-20261120/commit-message.txt`에 UTF-8 BOM 없이 준비했으며 요청한 Co-Authored-By 꼬리말을 포함한다. 이 작업 폴더에서 Git 쓰기가 가능한 환경으로 아래 명령을 실행하면 브랜치·기준 HEAD를 확인하고 지정한 18개 파일만 1회 커밋한다. **아래 명령도 실행하지 않았다.**

```powershell
& ./evidence/nickname-20261120/complete-commit.ps1
```

커밋 상태 기록: `evidence/nickname-20261120/commit.json`.
