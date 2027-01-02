// 운영자 페이지에서 정한 연락처로 바꿉니다. 못 받으면 HTML에 적어 둔 기본값을 그대로 둡니다.
(async () => {
  const api = location.hostname === "localhost" ? "http://localhost:8787" : "https://altis-parts.flash7-mission-relay.workers.dev";
  let info;
  try {
    const response = await fetch(`${api}/api/site-info`);
    if (!response.ok) return;
    info = await response.json();
  } catch {
    return;
  }
  const each = (name, change) => document.querySelectorAll(`[data-site="${name}"]`).forEach(change);
  each("email", (link) => { link.href = `mailto:${info.email}`; link.textContent = info.email; });
  each("instagram", (link) => { link.href = `https://www.instagram.com/${info.instagram}/`; });
  each("instagram-id", (node) => { node.textContent = info.instagram; });
  each("youtube", (link) => { link.href = info.youtube; });

  // 언어를 바꾸면 번역 스크립트가 주소 줄을 기본값으로 되돌리므로, 바뀔 때마다 다시 맞춥니다.
  each("address", (line) => {
    const update = () => {
      const text = document.documentElement.lang === "en"
        ? `Address: ${info.address_en} | Founded: 2019`
        : `Address: ${info.address} | Founded Date: 2019`;
      if (line.textContent !== text) line.textContent = text;
    };
    update();
    new MutationObserver(update).observe(line, { childList: true, characterData: true, subtree: true });
    new MutationObserver(update).observe(document.documentElement, { attributeFilter: ["lang"] });
  });
})();
