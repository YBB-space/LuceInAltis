# 전자팀 물품 API

`https://luceinaltis.kro.kr/parts/` 화면(`parts/`)이 쓰는 저장과 검색 기능입니다. Cloudflare 무료 플랜의 Worker와 D1, Workers AI로 돌아갑니다.

- 보기와 검색: 누구나 할 수 있습니다.
- 추가, 수정, 삭제: 관리자 비밀번호를 넣고 관리자 모드를 켜야 합니다. 관리자 모드는 12시간 뒤나 탭을 닫으면 꺼집니다.
- 검색: `bge-m3`로 뜻이 비슷한 후보 15개를 추리고, `gemma-4`가 그중 맞는 것만 고릅니다. 검색 키워드를 비워 두면 역시 `gemma-4`가 채웁니다. 하루 무료 사용량을 넘기면 글자가 같은지로만 찾습니다.

## 고쳐서 다시 올리기

`npm install && npm run deploy`

비밀번호는 `npx wrangler secret put TEAM_PASSWORD`(8자 이상)나 Cloudflare 대시보드에서 바꿉니다.

## 로컬에서 실행

`test/.dev.vars`에 `TEAM_PASSWORD=...`를 넣고 `npm run dev:api`와 `npm run dev:site`를 각각 실행한 뒤 `http://localhost:8080/parts/`를 엽니다. 로컬에서는 진짜 AI 대신 간단한 대역을 씁니다.
