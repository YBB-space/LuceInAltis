# 전자팀 물품 API

`https://luceinaltis.kro.kr/parts/` 화면(`parts/`)이 쓰는 저장과 검색 기능입니다. Cloudflare 무료 플랜의 Worker와 D1, Workers AI로 돌아갑니다.

- 로그인: 팀 비밀번호 하나를 같이 씁니다. 비밀번호를 바꾸면 모두 다시 로그인해야 합니다.
- 검색: `bge-m3`로 뜻이 비슷한 물품을 찾습니다. 검색 키워드를 비워 두면 `gemma-4`가 채웁니다. 하루 무료 사용량을 넘기면 글자가 같은지로만 찾습니다.

## 고쳐서 다시 올리기

`npm install && npm run deploy`

비밀번호는 `npx wrangler secret put TEAM_PASSWORD`(8자 이상)나 Cloudflare 대시보드에서 바꿉니다.

## 로컬에서 실행

`test/.dev.vars`에 `TEAM_PASSWORD=...`를 넣고 `npm run dev:api`와 `npm run dev:site`를 각각 실행한 뒤 `http://localhost:8080/parts/`를 엽니다. 로컬에서는 진짜 AI 대신 간단한 대역을 씁니다.
