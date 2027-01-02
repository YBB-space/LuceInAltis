// 지원자에게 보내는 접수 확인 메일입니다. 메일 앱마다 지원하는 CSS가 달라서 표와 인라인 스타일만 씁니다.
// 사진은 메일 앱과 상관없이 배경으로 이어지도록 배경색(#0b0d0d)으로 흐려지는 그라데이션을 미리 입혀 두었습니다.
// 남의 주소로 지원서를 내는 장난에 쓰이지 않도록, 지원자가 직접 쓴 글은 메일에 넣지 않습니다.
const IMAGES = "https://luceinaltis.kro.kr/assets/images/email";
const TRACK_NAMES = { avionics: "에비오닉스", airframe: "동체", mission: "미션" };
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;";

function step(number, title, text, active) {
  return `<tr>
<td width="44" valign="top" style="padding:20px 0;border-top:1px solid #242828;${FONT}font-size:15px;line-height:26px;font-weight:600;color:${active ? "#e98a63" : "#7d837e"};">${number}</td>
<td valign="top" style="padding:20px 0;border-top:1px solid #242828;${FONT}font-size:15px;line-height:26px;color:#a9ada7;"><strong style="font-size:17px;color:#f0efea;font-weight:600;">${title}</strong><br>${text}</td>
</tr>`;
}

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// 한 줄에 세 개까지 놓고, 마지막 줄에 하나만 남지 않도록 나눕니다. 로고 그림은 모두 368×168이라 줄이 맞습니다.
function sponsorRows(sponsors) {
  const columns = sponsors.length === 4 ? 2 : Math.min(3, sponsors.length);
  const rows = [];
  for (let i = 0; i < sponsors.length; i += columns) rows.push(sponsors.slice(i, i + columns));
  return rows.map((row) => `<table role="presentation" width="${Math.round((row.length / 3) * 100)}%" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr>
${row.map(({ name, url, mail_logo: logo }) => {
    const image = `<img src="${escapeHtml(logo)}" width="184" alt="${escapeHtml(name)}" style="display:block;width:100%;height:auto;border:0;${FONT}font-size:14px;color:#c1c3bd;">`;
    return `<td align="center" width="${Math.round(100 / row.length)}%">${url ? `<a href="${escapeHtml(url)}" style="color:#c1c3bd;text-decoration:none;">${image}</a>` : image}</td>`;
  }).join("\n")}
</tr></table>`).join("\n");
}

export function receivedMail(track, sponsors, info) {
  const contact = escapeHtml(info.email);
  const name = TRACK_NAMES[track];
  return {
    subject: "[ALTIS] 지원서가 접수되었습니다",
    text: `안녕하세요, ALTIS입니다.

${name} 분야 지원서가 정상적으로 접수되었습니다.
지원해 주셔서 감사합니다.
알티스와 함께 높은 곳에서 밝게 빛날 여정을 만들어 가길 바랍니다.

다음 순서
1. 지원서 검토: 지금 이 단계입니다.
2. 면접: 문자나 카카오톡으로 일정을 안내드리겠습니다.
3. 팀 합류: 팀원들과 제작과 시험을 함께합니다.

궁금한 점은 ${info.email}로 문의해 주세요.
본인이 지원하지 않았다면 이 메일은 무시하셔도 됩니다.

개인정보처리방침: https://luceinaltis.kro.kr/privacy.html`,
    html: `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>지원서가 접수되었습니다</title>
<style>:root{color-scheme:dark;supported-color-schemes:dark}</style>
</head>
<body style="margin:0;padding:0;background-color:#0b0d0d;" bgcolor="#0b0d0d">
<div style="display:none;max-height:0;overflow:hidden;">${name} 분야 지원서가 정상적으로 접수되었습니다. 다음 순서를 안내드립니다.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b0d0d" style="background-color:#0b0d0d;word-break:keep-all;">
<tr><td align="center" style="padding:0 0 32px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td align="center" style="padding:36px 24px 0;"><img src="${IMAGES}/logo.png" width="52" height="52" alt="ALTIS" style="display:block;border:0;color:#f0efea;"></td></tr>
<tr><td><img src="${IMAGES}/launch.jpg" width="600" alt="활주로에서 로켓이 발사되는 모습" style="display:block;width:100%;height:auto;border:0;color:#7d837e;"></td></tr>
<tr><td align="center" style="padding:0 24px 20px;${FONT}">
<h1 style="margin:0 0 18px;font-size:30px;line-height:42px;font-weight:600;letter-spacing:-0.5px;color:#f0efea;">지원해 주셔서 감사합니다</h1>
<p style="margin:0 0 18px;font-size:18px;line-height:30px;color:#f0efea;">알티스와 함께 높은 곳에서<br>밝게 빛날 여정을 만들어 가길 바랍니다.</p>
<p style="margin:0;font-size:16px;line-height:28px;color:#c1c3bd;"><strong style="color:#f0efea;font-weight:600;">${name}</strong> 분야 지원서가 정상적으로 접수되었습니다.</p>
</td></tr>
<tr><td style="padding:36px 24px 0;${FONT}">
<h2 style="margin:0 0 18px;font-size:20px;line-height:30px;font-weight:600;color:#f0efea;">앞으로의 순서</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${step(1, "지원서 검토", "지금 이 단계입니다.", true)}
${step(2, "면접", "문자나 카카오톡으로 일정을 안내드리겠습니다.")}
${step(3, "팀 합류", "팀원들과 제작과 시험을 함께합니다.")}
</table>
</td></tr>
<tr><td style="padding:24px 24px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#e5e2da" style="background-color:#e5e2da;border-radius:3px;"><a href="https://luceinaltis.kro.kr/history.html" style="display:block;padding:15px 22px;${FONT}font-size:15px;line-height:22px;font-weight:600;color:#111111;text-decoration:none;">ALTIS가 해 온 일 보기</a></td>
</tr></table></td></tr>
${sponsors.length ? `<tr><td align="center" style="padding:60px 24px 0;${FONT}">
<h2 style="margin:0 0 12px;font-size:16px;line-height:26px;font-weight:600;color:#f0efea;">함께하는 스폰서</h2>
${sponsorRows(sponsors)}
</td></tr>` : ""}
<tr><td align="center" style="padding:36px 24px 24px;${FONT}font-size:13px;line-height:23px;color:#8b918c;">
궁금한 점은 <a href="mailto:${contact}" style="color:#c1c3bd;">${contact}</a>로 문의해 주세요.<br>
본인이 지원하지 않았다면 이 메일은 무시하셔도 됩니다.<br><br>
<a href="https://www.instagram.com/${info.instagram}/" style="color:#c1c3bd;">Instagram</a> &nbsp;&nbsp; <a href="${escapeHtml(info.youtube)}" style="color:#c1c3bd;">YouTube</a> &nbsp;&nbsp; <a href="https://luceinaltis.kro.kr/privacy.html" style="color:#c1c3bd;">개인정보처리방침</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
