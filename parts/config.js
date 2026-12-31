// 물품을 저장하는 Cloudflare Worker 주소. 코드는 parts-api/에 있습니다.
window.API_URL = location.hostname === "localhost"
  ? "http://localhost:8787"
  : "https://altis-parts.flash7-mission-relay.workers.dev";
