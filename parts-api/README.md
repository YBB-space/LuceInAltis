# 전자팀 물품 API

`https://luceinaltis.kro.kr/parts/` 화면(`parts/`)이 쓰는 저장과 검색 기능입니다. Cloudflare 무료 플랜의 Worker와 D1, Workers AI로 돌아갑니다.

`https://luceinaltis.kro.kr/join.html`의 부원 지원서는 `/api/applications`로 접수되고, 모집 상태와 지원자 관리는 `/admin.html`에서 처리합니다. 운영자 화면에서는 Workers AI 내부 보호 한도 사용량과 오늘 지원서 수, API별 요청 제한을 볼 수 있습니다. 계정 전체 청구 금액이나 D1 계정 누적 사용량은 Cloudflare 대시보드에서 확인해야 합니다. 지원 관리는 별도의 아이디별 관리자 계정을 사용합니다. 각 계정은 관리자 페이지에서 추가할 수 있고 비밀번호는 PBKDF2 해시로 저장됩니다.

- 보기와 검색: 누구나 할 수 있습니다.
- 이용 등록: 누구나 이름과 수량을 남길 수 있습니다. 재고 수량은 바뀌지 않고, 기록은 관리자만 봅니다(최근 1,000개).
- 이용 문의: 관리자가 물품에 문의할 사람을 적으면(`keeper`) 이용 등록이 막히고 먼저 문의하라는 창이 뜹니다.
- 인두기(`/parts/iron/`): 누구나 사용 시작과 끝내기를 등록하고, 지금 누가 쓰는지 볼 수 있습니다. 지난 기록과 인두기 추가, 수정, 삭제는 관리자만 합니다(`src/irons.js`).
- 인두기 전원 장치([`parts-device/iron`](../parts-device/iron)): ESP32가 인두기별 연결 키로 `/api/device`를 불러 전원을 켜도 되는지 묻습니다(`src/device.js`). 연결 키는 관리자가 인두기 페이지에서 만들고, 서버에는 해시만 저장합니다.
- 추가, 수정, 삭제: 관리자 비밀번호를 넣고 관리자 모드를 켜야 합니다. 관리자 모드는 12시간 뒤나 탭을 닫으면 꺼집니다.
- 검색: `bge-m3`로 뜻이 비슷한 후보 15개를 추리고, `gemma-4`가 그중 맞는 것만 고릅니다. "가장 비싼 거"나 "S7에 있는 거"처럼 비교하거나 조건을 거는 말은 전체 목록(최대 200개)을 보고 고르며, 가격은 AI의 짐작입니다. 검색 키워드를 비워 두면 역시 `gemma-4`가 채웁니다. AI는 하루 9,000뉴런(무료 한도 10,000)까지만 쓰고, 그 뒤에는 글자가 같은지로만 찾습니다. 그래서 유료 요금제여도 이 사이트 때문에 AI 요금이 붙지 않습니다. 이용 등록도 하루 500개까지만 받습니다(`src/budget.js`).

## 고쳐서 다시 올리기

`npm install && npm run deploy`

`migrations/`에 새 파일이 있으면 먼저 `npx wrangler d1 migrations apply altis-parts --remote`를 실행합니다.

비밀번호는 `npx wrangler secret put TEAM_PASSWORD`(8자 이상)나 Cloudflare 대시보드에서 바꿉니다.

운영자 기능의 첫 관리자 계정은 D1에 계정이 없을 때 `JOIN_ADMIN_USERNAME`과 `JOIN_ADMIN_PASSWORD` Worker secrets로 한 번 생성합니다. 둘 다 Cloudflare에 secret으로 등록한 다음 migration과 Worker를 배포하세요. 초기 비밀번호는 12자 이상이어야 하며 저장소에 적지 않습니다. 첫 로그인 뒤에는 `/admin.html`의 **관리자 계정** 영역에서 아이디와 12자 이상 비밀번호를 가진 추가 계정을 만들 수 있습니다. 현재 로그인한 계정이나 마지막 관리자 계정은 삭제할 수 없습니다.

```sh
npx wrangler secret put JOIN_ADMIN_USERNAME
npx wrangler secret put JOIN_ADMIN_PASSWORD
npm run deploy
```

로컬 개발은 `test/.dev.vars`에 같은 두 키를 넣으면 됩니다. 이 파일은 저장소에 커밋하지 마세요.

## 로컬에서 실행

`test/.dev.vars`에 `TEAM_PASSWORD=...`를 넣고 `npm run dev:api`와 `npm run dev:site`를 각각 실행한 뒤 `http://localhost:8080/parts/`를 엽니다. 로컬에서는 진짜 AI 대신 간단한 대역을 씁니다.

두 화면이 같이 쓰는 `parts/style.css`나 `parts/common.js`를 고치면, 두 HTML에 적힌 `?v=` 숫자를 올려야 바로 반영됩니다.
