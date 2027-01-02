// 지원자에게 보내는 접수 확인 메일입니다. 메일 앱마다 지원하는 CSS가 달라서 표와 인라인 스타일만 씁니다.
// 남의 주소로 지원서를 내는 장난에 쓰이지 않도록, 지원자가 직접 쓴 글은 메일에 넣지 않습니다.
const IMAGES = "https://luceinaltis.kro.kr/assets/images/email";
const CONTACT = "ahnsh5315@gnu.ac.kr";
const TRACKS = {
  avionics: { name: "에비오닉스", alt: "ALTIS가 만든 비행 컴퓨터 보드" },
  airframe: { name: "동체", alt: "로켓 동체를 조립하는 ALTIS 부원들" },
  mission: { name: "미션", alt: "활주로에서 로켓을 점검하는 ALTIS 부원들" },
};
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;";

function step(number, title, text, active) {
  return `<tr>
<td width="36" valign="top" style="padding:0 0 20px;${FONT}font-size:15px;line-height:24px;font-weight:600;color:${active ? "#e98a63" : "#969b96"};">${number}</td>
<td valign="top" style="padding:0 0 20px;${FONT}font-size:15px;line-height:24px;color:#c1c3bd;"><strong style="color:#f0efea;font-weight:600;">${title}</strong><br>${text}</td>
</tr>`;
}

export function receivedMail(track) {
  const { name, alt } = TRACKS[track];
  return {
    subject: "[ALTIS] 지원서가 접수되었습니다",
    text: `안녕하세요, ALTIS입니다.

${name} 분야 지원서가 정상적으로 접수되었습니다.
지원해 주셔서 감사합니다.

다음 순서
1. 지원서 검토: 지금 이 단계입니다.
2. 면접: 이 이메일 주소로 일정을 안내드리겠습니다.
3. 팀 합류: 안전 교육을 받고 제작과 시험에 참여합니다.

궁금한 점은 ${CONTACT}로 문의해 주세요.
본인이 지원하지 않았다면 이 메일은 무시하셔도 됩니다.`,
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
<tr><td align="center" style="padding:28px 12px 40px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#131617" style="width:100%;max-width:600px;background-color:#131617;">
<tr><td style="padding:22px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td><img src="${IMAGES}/logo.png" width="36" height="36" alt="" style="display:block;border:0;"></td>
<td style="padding-left:12px;${FONT}font-size:16px;font-weight:600;letter-spacing:1px;color:#f0efea;">ALTIS</td>
</tr></table></td></tr>
<tr><td><img src="${IMAGES}/launch.jpg" width="600" alt="활주로에서 로켓이 발사되는 모습" style="display:block;width:100%;height:auto;border:0;color:#969b96;"></td></tr>
<tr><td style="padding:36px 28px 8px;${FONT}">
<h1 style="margin:0 0 16px;font-size:26px;line-height:36px;font-weight:600;color:#f0efea;">지원서가 접수되었습니다</h1>
<p style="margin:0 0 28px;font-size:16px;line-height:28px;color:#c1c3bd;">ALTIS에 지원해 주셔서 감사합니다.<br><strong style="color:#f0efea;font-weight:600;">${name}</strong> 분야 지원서를 잘 받았습니다.</p>
</td></tr>
<tr><td style="padding:0 28px;"><img src="${IMAGES}/${track}.jpg" width="544" alt="${alt}" style="display:block;width:100%;height:auto;border:0;color:#969b96;"></td></tr>
<tr><td style="padding:32px 28px 8px;${FONT}">
<h2 style="margin:0 0 18px;font-size:18px;line-height:28px;font-weight:600;color:#f0efea;">다음 순서</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${step(1, "지원서 검토", "지금 이 단계입니다.", true)}
${step(2, "면접", "이 이메일 주소로 일정을 안내드리겠습니다.")}
${step(3, "팀 합류", "안전 교육을 받고 제작과 시험에 참여합니다.")}
</table>
</td></tr>
<tr><td style="padding:8px 28px 36px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td bgcolor="#e5e2da" style="background-color:#e5e2da;border-radius:3px;"><a href="https://luceinaltis.kro.kr/history.html" style="display:inline-block;padding:13px 22px;${FONT}font-size:15px;line-height:22px;font-weight:600;color:#111111;text-decoration:none;">ALTIS가 해 온 일 보기</a></td>
</tr></table></td></tr>
<tr><td style="padding:24px 28px 30px;border-top:1px solid #2a2e2e;${FONT}font-size:13px;line-height:22px;color:#969b96;">
궁금한 점은 <a href="mailto:${CONTACT}" style="color:#c1c3bd;">${CONTACT}</a>로 문의해 주세요.<br>
<a href="https://www.instagram.com/altis_official/" style="color:#c1c3bd;">Instagram</a> &nbsp;·&nbsp; <a href="https://www.youtube.com/@Luce_1n_ALTIS" style="color:#c1c3bd;">YouTube</a><br><br>
본인이 지원하지 않았다면 이 메일은 무시하셔도 됩니다.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
