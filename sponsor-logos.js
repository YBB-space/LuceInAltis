// 운영자 페이지에서 정한 스폰서를 순서대로 배치합니다. 목록을 못 받으면 HTML에 적어 둔 기본 로고를 그대로 둡니다.
window.altisSponsors = (() => {
  // 가로로 긴 로고와 정사각형 로고가 비슷한 크기로 보이도록 넓이를 맞추고, 너무 길거나 높으면 줄입니다.
  function logoWidth(width, height) {
    const ratio = width / height;
    return Math.round(Math.min(Math.sqrt(8000 * ratio), 220, 84 * ratio));
  }

  // 마지막 줄의 빈자리가 가장 적은 열 수를 고릅니다. 같으면 앞에 적은 값을 씁니다.
  function columns(count, choices) {
    if (count <= Math.min(...choices)) return Math.max(count, 1);
    const empty = (n) => Math.ceil(count / n) * n - count;
    return choices.reduce((best, n) => (empty(n) < empty(best) ? n : best));
  }

  function layout(container, count) {
    container.style.setProperty("--columns-wide", columns(count, [4, 5, 3]));
    container.style.setProperty("--columns-medium", columns(count, [3, 4]));
    container.style.setProperty("--columns-narrow", columns(count, [2]));
  }

  function render(container, sponsors) {
    container.replaceChildren(...sponsors.map(({ name, url, logo, width, height }) => {
      const image = Object.assign(new Image(width, height), { alt: name, decoding: "async", src: logo });
      image.style.setProperty("--logo-width", logoWidth(width, height));
      const item = document.createElement(url ? "a" : "div");
      item.className = "partner-logo";
      if (url) Object.assign(item, { href: url, target: "_blank", rel: "noopener noreferrer" });
      item.append(image);
      return item;
    }));
    layout(container, sponsors.length);
  }

  return { render };
})();

(async () => {
  const container = document.querySelector("#partner .partner-logos");
  if (!container) return;
  const api = location.hostname === "localhost" ? "http://localhost:8787" : "https://altis-parts.flash7-mission-relay.workers.dev";
  try {
    const response = await fetch(`${api}/api/sponsors`);
    if (!response.ok) return;
    const sponsors = await response.json();
    document.getElementById("partner").style.display = sponsors.length ? "" : "none";
    altisSponsors.render(container, sponsors);
  } catch {
    // 기본 로고를 그대로 둡니다.
  }
})();
