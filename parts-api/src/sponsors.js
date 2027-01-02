import { describeChanges } from "./admin-log.js";
import { HttpError, json, readBody } from "./http.js";

const MAX_SPONSORS = 40;
// D1은 한 행에 2MB까지 담을 수 있습니다. 브라우저가 로고를 줄여서 보내므로 보통 이보다 훨씬 작습니다.
const MAX_IMAGE = 800_000;

// 기본 로고는 사이트의 파일을, 올린 로고는 이 Worker를 가리킵니다. 로고가 바뀌면 version이 올라 새 주소가 됩니다.
const imageUrl = (env, origin, row, kind) => row[kind].startsWith("assets/")
  ? `${env.SITE_ORIGIN}/${row[kind]}`
  : `${origin}/api/sponsors/${row.id}/${kind}?v=${row.version}`;

// 그림 내용은 읽지 않고 경로인지 아닌지만 가져옵니다.
export async function listSponsors(env, origin) {
  const { results } = await env.DB.prepare(`SELECT id, name, url, width, height, version, substr(logo, 1, 100) AS logo, substr(mail_logo, 1, 100) AS mail_logo
    FROM sponsors ORDER BY position, id`).all();
  return results.map((row) => ({
    id: row.id, name: row.name, url: row.url, width: row.width, height: row.height,
    logo: imageUrl(env, origin, row, "logo"), mail_logo: imageUrl(env, origin, row, "mail_logo"),
  }));
}

export async function publicSponsors(request, env, url) {
  if (request.method !== "GET") return null;
  if (url.pathname === "/api/sponsors") return json(await listSponsors(env, url.origin));
  const match = /^\/api\/sponsors\/(\d+)\/(logo|mail_logo)$/.exec(url.pathname);
  if (!match) return null;
  const data = await env.DB.prepare(`SELECT ${match[2]} AS data FROM sponsors WHERE id = ?`).bind(Number(match[1])).first("data");
  if (!data || data.startsWith("assets/")) throw new HttpError(404, "로고를 찾을 수 없어요.");
  return new Response(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

// 확장자나 보낸 쪽의 말을 믿지 않고 PNG 머리말과 크기를 직접 읽습니다.
function parsePng(value) {
  const text = String(value ?? "");
  if (text.length > MAX_IMAGE) throw new HttpError(413, "로고 파일이 너무 커요. 더 작은 그림을 올려 주세요.");
  let bytes;
  try {
    bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    bytes = new Uint8Array();
  }
  if (bytes.length < 33 || ![137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)) throw new HttpError(400, "로고 이미지를 읽지 못했어요.");
  const view = new DataView(bytes.buffer);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  if (!width || !height || width > 4000 || height > 4000) throw new HttpError(400, "로고 이미지 크기를 확인해 주세요.");
  return { text, width, height };
}

function parseSponsor(body) {
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 60) throw new HttpError(400, "회사 이름을 60자 안으로 입력해 주세요.");
  let url = String(body.url ?? "").trim();
  if (url) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
    const parsed = URL.parse(url);
    if (!parsed || !/^https?:$/.test(parsed.protocol) || !parsed.hostname.includes(".") || parsed.username || parsed.href.length > 300) {
      throw new HttpError(400, "웹사이트 주소를 확인해 주세요.");
    }
    url = parsed.href;
  }
  const position = Number(body.position);
  if (!Number.isInteger(position) || position < 1) throw new HttpError(400, "우선순위는 1 이상의 숫자로 입력해 주세요.");
  return { name, url, position };
}

// 원하는 자리에 끼워 넣고 1번부터 다시 매깁니다. 같은 순위가 두 개 생기지 않습니다.
async function reorder(env, id, position) {
  const { results } = await env.DB.prepare("SELECT id FROM sponsors ORDER BY position, id").all();
  const ids = results.map((row) => row.id).filter((other) => other !== id);
  if (id) ids.splice(position - 1, 0, id);
  if (ids.length) await env.DB.batch(ids.map((each, index) => env.DB.prepare("UPDATE sponsors SET position = ? WHERE id = ?").bind(index + 1, each)));
}

// 운영자 페이지의 "스폰서" 메뉴. 바꾼 뒤의 전체 목록을 돌려줍니다.
export async function adminSponsors(request, env, url, log) {
  const match = /^\/api\/join\/sponsors(?:\/(\d+))?$/.exec(url.pathname);
  if (!match) return null;
  const id = Number(match[1]) || 0;
  if (request.method === "POST" && !id) {
    const body = await readBody(request);
    const { name, url: link, position } = parseSponsor(body);
    const logo = parsePng(body.logo);
    const mail = parsePng(body.mail_logo);
    const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM sponsors").first("count");
    if (Number(count) >= MAX_SPONSORS) throw new HttpError(400, `스폰서는 ${MAX_SPONSORS}곳까지 등록할 수 있어요.`);
    const created = await env.DB.prepare("INSERT INTO sponsors (name, url, logo, mail_logo, width, height, position) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(name, link, logo.text, mail.text, logo.width, logo.height, MAX_SPONSORS + 1).first("id");
    await reorder(env, created, position);
    await log("스폰서", `${name} 추가`);
    return json(await listSponsors(env, url.origin), 201);
  }
  if (request.method === "PUT" && id) {
    const body = await readBody(request);
    const { name, url: link, position } = parseSponsor(body);
    const before = await env.DB.prepare("SELECT name, url, position, (SELECT COUNT(*) FROM sponsors) AS count FROM sponsors WHERE id = ?").bind(id).first();
    const update = [env.DB.prepare("UPDATE sponsors SET name = ?, url = ? WHERE id = ? RETURNING id").bind(name, link, id)];
    if (body.logo) {
      const logo = parsePng(body.logo);
      const mail = parsePng(body.mail_logo);
      update.push(env.DB.prepare("UPDATE sponsors SET logo = ?, mail_logo = ?, width = ?, height = ?, version = version + 1 WHERE id = ?")
        .bind(logo.text, mail.text, logo.width, logo.height, id));
    }
    const [updated] = await env.DB.batch(update);
    if (!updated.results.length) throw new HttpError(404, "이미 삭제된 스폰서예요.");
    await reorder(env, id, position);
    const changes = describeChanges([["이름", before.name, name], ["웹사이트", before.url, link], ["우선순위", before.position, Math.min(position, before.count)]]);
    if (changes || body.logo) await log("스폰서", [`${before.name} 수정`, changes, body.logo && "로고를 바꿈"].filter(Boolean).join("\n"));
    return json(await listSponsors(env, url.origin));
  }
  if (request.method === "DELETE" && id) {
    const removed = await env.DB.prepare("DELETE FROM sponsors WHERE id = ? RETURNING name").bind(id).first();
    if (!removed) throw new HttpError(404, "이미 삭제된 스폰서예요.");
    await reorder(env);
    await log("스폰서", `${removed.name} 삭제`);
    return json(await listSponsors(env, url.origin));
  }
  throw new HttpError(405, "할 수 없는 요청이에요.");
}
