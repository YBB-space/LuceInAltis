# 전자팀 물품 API

`https://luceinaltis.kro.kr/parts/` 화면(`parts/`)이 쓰는 저장과 검색 기능입니다. Cloudflare 무료 플랜의 Worker와 D1, Workers AI로 돌아갑니다.

`https://luceinaltis.kro.kr/join.html`의 부원 지원서는 `/api/applications`로 접수되고, 모집 상태와 지원자 관리는 `/admin.html`에서 처리합니다. 운영자 화면은 Cloudflare GraphQL Analytics에서 계정 전체 Workers 요청/오류/하위 요청/CPU, Workers AI 뉴런/추론 수, D1 오늘 및 이번 달 행 읽기/쓰기, 쿼리 수/응답 바이트/쿼리 시간, D1 저장 공간과 최근 14일의 날짜별 수치를 읽어 차트로 보여 줍니다. Analytics는 반영이 늦을 수 있고 요금제 청구액을 포함하지 않습니다. 지원 관리는 별도의 아이디별 관리자 계정을 사용합니다. 각 계정은 관리자 페이지에서 추가할 수 있고 비밀번호는 PBKDF2 해시로 저장됩니다.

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

운영자 기능의 첫 관리자 계정은 D1에 계정이 없을 때 `JOIN_ADMIN_USERNAME`과 `JOIN_ADMIN_PASSWORD` Worker secrets로 한 번 생성합니다. 둘 다 Cloudflare에 secret으로 등록한 다음 migration과 Worker를 배포하세요. 초기 비밀번호는 12자 이상이어야 하며 저장소에 적지 않습니다. 첫 로그인 뒤에는 `/admin.html` **사이트 관리** 메뉴의 관리자 계정에서 아이디와 12자 이상 비밀번호를 가진 추가 계정을 만들 수 있습니다. 현재 로그인한 계정이나 마지막 관리자 계정은 삭제할 수 없습니다.

권한은 세 단계입니다(`join_admins.role`). 최고 관리자(`owner`)는 모든 메뉴를 쓰고, 관리자(`manager`)는 지원서, 모집 상태, 스폰서, 사이트 정보를 관리하고 사용량과 확인 메일 연결 상태는 보기만 하며, 팀장(`lead`)은 지원서를 보기만 합니다. 확인 메일 설정과 계정 관리는 최고 관리자만 합니다. 권한은 서버의 `roleAllows`가 확인하고, 거기 적지 않은 기능은 최고 관리자만 쓸 수 있습니다. 아이디는 한글도 되고, 아이디와 비밀번호는 각자 마이페이지에서 바꿉니다.

최고 관리자는 **초대 링크 만들기**로 아이디와 권한만 정해 둘 수 있습니다. 받은 사람은 `admin.html#invite=…`에서 비밀번호를 정해 가입합니다. 링크는 7일 동안 한 번만 쓸 수 있고, `admin_invites`에는 해시만 저장합니다. 초대한 사람이 최고 관리자가 아니게 되면 그 초대는 쓸 수 없습니다.

운영자 페이지에서 바꾼 내용은 `admin_logs`에 남고, 최고 관리자만 **사이트 관리**의 변경 로그에서 비밀번호를 한 번 더 입력하고 봅니다. 새 변경 기능을 만들면 `writeLog`도 함께 부르세요. 지원자의 개인정보와 비밀번호는 적지 않습니다.

사이트 정보, 스폰서, 모집 상태, 계정 권한을 바꾼 기록은 **되돌리기**로 그 한 줄만 되돌릴 수 있습니다(`undo.js`). `writeLog`의 마지막 값에 바꾸기 전과 후를 넣고 `PLANS`에 되돌리는 방법을 적으면 다른 기능도 되돌릴 수 있습니다. 지원서, 계정 삭제, 비밀번호, 메일 연결은 개인정보나 비밀번호를 기록에 남겨야 해서 되돌릴 수 없습니다.

사이트 맨 아래와 메뉴, 확인 메일에 나오는 연락처는 **사이트 정보** 메뉴에서 바꿉니다(`settings.site_info`). 각 페이지의 `site-info.js`가 `GET /api/site-info`로 받아 `data-site` 표시가 있는 곳에 넣고, 못 받으면 HTML에 적힌 기본값이 그대로 보입니다. 자기 권한은 바꿀 수 없어서 최고 관리자가 항상 한 명은 남습니다.

```sh
npx wrangler secret put JOIN_ADMIN_USERNAME
npx wrangler secret put JOIN_ADMIN_PASSWORD
npm run deploy
```

### 스폰서

스폰서 로고, 회사 이름, 웹사이트 주소, 우선순위는 `/admin.html`의 **스폰서** 메뉴에서 바꿉니다(`src/sponsors.js`, D1 `sponsors`). 공개 목록은 `/api/sponsors`이고, 홈과 스폰서 페이지는 `sponsor-logos.js`가 개수에 맞춰 줄과 로고 크기를 정합니다. 목록을 받지 못하면 HTML에 적힌 기본 로고가 그대로 보입니다. 로고는 올릴 때 브라우저가 배경을 지우고 PNG로 줄여(`admin-logo.js`) 사이트용과 메일용 두 장을 D1에 저장합니다. 삭제한 스폰서의 로고는 이미 보낸 메일에서도 보이지 않습니다.

### 접수 확인 메일

지원서가 저장되면 `src/mail.js`가 Gmail SMTP(`src/smtp.js`)로 지원자에게 확인 메일을 보냅니다. 보내는 Gmail 주소와 앱 비밀번호는 `/admin.html`의 **사이트 관리** 메뉴에서 바꿉니다. 메일 디자인은 `src/mail-template.js`, 사진과 로고는 사이트의 `assets/images/email/`에 있고, 스폰서 로고는 스폰서 메뉴를 따릅니다. 저장하기 전에 그 주소로 같은 메일을 시험 발송해 확인하고, 앱 비밀번호는 암호화해서 D1 `settings`에 둡니다. 연결하지 않으면 메일 없이 접수만 합니다. 하루 300통까지 보내며, 결과는 지원서 상세에 표시됩니다.

암호화 열쇠는 `npx wrangler secret put MAIL_ENCRYPTION_KEY`로 등록합니다(무작위로 만든 긴 값). 이 값을 바꾸면 저장된 앱 비밀번호를 읽을 수 없으므로 Gmail을 다시 연결해야 합니다.

로컬 개발은 `test/.dev.vars`에 같은 두 키를 넣으면 됩니다. 이 파일은 저장소에 커밋하지 마세요.

실제 Cloudflare 계정 사용량을 연결하려면 Cloudflare API token에 **Account Analytics:Read**만 허용하고 `CF_ANALYTICS_TOKEN` Worker secret으로 등록합니다. Account ID는 `wrangler.jsonc`의 `CF_ACCOUNT_ID` 변수에 있습니다. Token은 Worker에서만 사용하고 브라우저에는 보내지 않습니다. 이 연결은 Analytics 조회만 가능하며 요금제·청구액은 가져오지 않습니다. 대시보드에 표시된 Workers Free 기준치는 참고값이고 계정 요금제에 따라 실제 제한은 다를 수 있습니다.

## 로컬에서 실행

`test/.dev.vars`에 `TEAM_PASSWORD=...`를 넣고 `npm run dev:api`와 `npm run dev:site`를 각각 실행한 뒤 `http://localhost:8080/parts/`를 엽니다. 로컬에서는 진짜 AI 대신 간단한 대역을 씁니다.

두 화면이 같이 쓰는 `parts/style.css`나 `parts/common.js`를 고치면, 두 HTML에 적힌 `?v=` 숫자를 올려야 바로 반영됩니다.
