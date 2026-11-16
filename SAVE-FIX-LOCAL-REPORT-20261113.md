# 플래피 저장 수정 — 로컬 검증 결과

**로컬 수정·릴리스 준비 완료. 배포·커밋·운영 데이터 변경 없음.**

준비본: `output/save-fix-20261113/wrangler.json`

## 실제 원인

기존 `src/lesson.js`의 `save()`는 그림, 게임 HTML, 현재 쪽, 이름·제목을 한 JSON으로 localStorage에 저장했다. 용량을 넘으면 전체 쓰기가 실패하고 이전 JSON이 남는다. 그래서 배경 이후 입력한 이름·제목과 쪽 번호까지 함께 사라졌다. 예외는 잡았지만 일반 다운로드 안내만 보여 줬다. 게시판 저장은 별도 서버 경로라 성공할 수 있었다.

운영 당시 예외 이름은 채집되지 않았지만, 운영 준비본을 로컬에서 실행해 **실제 `QuotaExceededError`와 12쪽·배경 없음·새 이름·제목 없음**을 재현했다. 이번 원인은 선생님 탭 덮어쓰기로 재현한 것이 아니다.

## 바꾼 파일

- `src/course-storage.js`: 그림 data URL·게임 HTML·긴 문자열은 IndexedDB, 작은 값은 기존 localStorage 키에 즉시 저장. 저장본 번호를 맞춰 합쳐 복원한다. 글자 입력마다 같은 그림을 다시 저장하지 않는다.
- `src/lesson.js`: 복원 후 화면 시작, 새 저장 함수 연결. 실패하면 기존 `save-state` 자리에 요청받은 문구를 표시한다.
- `build-lesson.mjs`: 저장 모듈 포함. 기존 변경은 보존했다.
- `prepare-save-fix-release.mjs`: 현재 운영 준비본을 기준으로 별도 작업 폴더에서 빌드한다. 루트의 옛 `dist`는 사용·수정하지 않았다.
- `tests/save-fix.test.mjs`, `tests/run-save-fix-regressions.mjs`: 새 저장 검증 및 기존 검사 실행 도구.
- `output/save-fix-20261113`: 수업 HTML 2개와 새 수업 JS만 변경·추가. Worker·바인딩·변수 등 `wrangler.json`과 서버 파일은 운영 준비본과 동일하다. 기존 output 파일 1,162개 보존 검사 통과.

옛 JSON은 먼저 그대로 읽고, IndexedDB 저장 완료 후에만 줄인다. IndexedDB를 못 쓰면 옛 방식으로 저장을 시도하며, 큰 값 저장이 실패해도 작은 값은 별도로 남긴다. 최근 3개 수업 정리·방문 기록·게시 주인 정보와 저장 실패 중 게시 동작은 유지했다. 정리된 수업의 IndexedDB 자료도 함께 정리한다. 선생님·학생 탭의 공용 키 문제는 변경하지 않았다.

## 검증 결과

로컬 Chrome + 임시 Miniflare DB/R2에서 실행했다. AI 응답은 고정 시험 응답으로 대체했고 실제 유료 API는 호출하지 않았다.

| 확인 | 결과 |
| --- | --- |
| 기본 게임 생성 → 12쪽 배경 생성 → 19쪽 적용 → 25쪽 이름·제목 입력·게시 → 새로고침 | 현재 쪽·배경·게임·이름·제목 모두 복원 |
| 실제 1536×864 WebP data URL, 1,673,871자 | 그림 디코딩·화면 표시·복원 확인 |
| localStorage 약 523만 자로 채운 뒤 큰 배경 저장·입력·새로고침 | 모두 복원, 해당 반의 작은 저장값은 약 2,759자 |
| 기존 localStorage JSON으로 첫 입장·이전·재입장 | 자료 유지, IndexedDB로 이전 후 재복원 |
| IndexedDB 차단, localStorage 공간 있음 | 옛 방식 저장·복원 성공, 오류로 멈추지 않음 |
| IndexedDB 차단 + 큰 자료 용량 초과 / 실제 IDB 쓰기 트랜잭션 중단 | 쪽·이름·제목 즉시 저장. 기존 자리에 정확한 실패 문구 표시 |
| 옛 자료 + IndexedDB 차단 | 기존 그림·게임·입력값 유지 |
| 최근 3개 수업 정리·방문 기록·게시 정보 | 기존 동작 유지, IDB 정리도 확인 |
| 저장 실패 중 게시·수정·교사 삭제 후 재등록 | 기존 검사 통과 |

새 저장 검사 9항목 통과. 기존 검사 16개 중 13개 통과. 아래 3개는 **수정 전 운영 준비본에서도 같은 위치에서 실패**했다. 기존 검사 파일은 고치지 않았다.

- `image-runtime.test.cjs`: 앞의 14항목 통과 후 예전 미리보기 프레임 검색에서 실패.
- `png8-runtime.test.mjs`가 실행하는 `classroom-flow.test.cjs`: 교사 삭제까지 통과 후, 삭제된 작품에 예전 ‘내 작품 업데이트’ 버튼이 있다고 가정해 실패. 현재 재등록 흐름 검사는 통과했다.
- `classroom-board-button.test.mjs`: 현재 화면에 없는 옛 `#classroom-board-open` 버튼을 찾아 실패. 현행 게시판·설문 QR 검사는 통과했다.

증거: `.build/save-fix-check/save-fix-results.json`, `regressions/results.json`, `baseline-regressions/results.json` 및 같은 폴더의 로그·화면 이미지.

## 하지 않은 것

운영에 쓰는 `classroom-production.test.cjs`는 실행하지 않았다. 실제 유료 AI 생성, 운영 저장소 재시험, 실물 태블릿·다른 브라우저 검증은 하지 않았다. 로컬 필수 검증을 막은 네트워크·브라우저 제한은 없었다. 위의 기존 검사 3개는 전체 통과로 보고하지 않는다.

## 재실행·배포 명령

저장소 루트에서 로컬 준비·검증:

```powershell
node prepare-save-fix-release.mjs
node tests/save-fix.test.mjs
node tests/run-save-fix-regressions.mjs
```

배포가 별도로 승인됐을 때 사용할 명령이며, **이번에는 실행하지 않았다**:

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable('1_CLOUDFLARE_API_TOKEN','User')
wrangler deploy --config .\output\save-fix-20261113\wrangler.json
```
