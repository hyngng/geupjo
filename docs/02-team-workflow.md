# 02. 팀 작업 규칙과 환경 문제 해결

> PR을 올리기 전에 확인할 것과, 개발 환경에서 막혔을 때 볼 것.

## 1. git 규칙

- `main`에 **직접 push하지 않는다.** `feature/기능`, `fix/버그`, `docs/문서` 브랜치에서 작업하고 PR로 합친다.
- PR은 **base가 `main`인지 확인**한다. 다른 브랜치로 합치면 `main`에 들어가지 않는다.
- 커밋 메시지는 `[ext]`, `[model]`, `[docs]` 중 하나로 시작한다.
- 실제 개인정보, 토큰·API 키, 모델 파일, `.venv`, `node_modules`는 **올리지 않는다.** 모델은 드라이브로 공유한다.
- 패키지는 **`pnpm`으로만** 설치한다.

## 2. PR 체크리스트

- [ ] base 브랜치가 `main`이다
- [ ] 커밋 메시지가 `[ext]` / `[model]` / `[docs]`로 시작한다
- [ ] 테스트에 쓴 값은 모두 가짜 값이다 (실제 번호·이름 없음)
- [ ] 토큰·API 키·모델 파일·`.venv`·`node_modules`가 포함되지 않았다
- [ ] `pnpm test`가 통과한다
- [ ] 같은 파일을 건드리는 다른 PR이 없는지 확인했다 (예: `src/engine/transform.ts`)
- [ ] 영향받는 문서(`01`의 상태 표 등)를 함께 고쳤다

## 3. 환경·git 문제 해결

| 문제 | 원인 | 해결 |
| --- | --- | --- |
| `pnpm.ps1을 로드할 수 없습니다` | Windows 스크립트 실행 정책 | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `ERR_PNPM_IGNORED_BUILDS` | pnpm이 설치 후 스크립트 실행 허락을 요구 | `pnpm approve-builds`로 허용. 기록이 `pnpm-workspace.yaml`에 남아 다른 팀원은 다시 묻지 않는다 |
| `'extension/' does not have a commit checked out` | `wxt init`이 안쪽에 별도 git 저장소를 만듦 | `extension/.git` 삭제 |
| push할 때 브라우저 로그인이 404 | 로그인 연동 문제 | GitHub Personal access token (classic, `repo` 권한)으로 로그인 |
