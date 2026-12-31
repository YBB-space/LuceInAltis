import { aiUsage, take } from "./budget.js";
import { indexItems, search } from "./search.js";

const SESSION_SECONDS = 60 * 60 * 12;
const MIN_PASSWORD = 8;
const MAX_LOGS_A_DAY = 500;
const FIELDS = { location: 40, slot: 40, type: 40, name: 120, size: 60, value: 60, tags: 200, note: 300 };
const COLUMNS = "id, location, slot, type, name, size, value, qty, tags, note, version, updated_at";

const encoder = new TextEncoder();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function sign(password, text) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 두 값을 같은 길이의 해시로 바꿔 비교하므로 걸린 시간으로 내용을 추측할 수 없습니다.
async function sameText(a, b) {
  const [x, y] = await Promise.all([a, b].map((t) => crypto.subtle.digest("SHA-256", encoder.encode(t))));
  return crypto.subtle.timingSafeEqual(x, y);
}

async function isLoggedIn(request, password) {
  const match = /^Bearer (\d+)\.([0-9a-f]{64})$/.exec(request.headers.get("Authorization") || "");
  if (!match || Number(match[1]) * 1000 < Date.now()) return false;
  return sameText(match[2], await sign(password, `session:${match[1]}`));
}

async function readBody(request) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) {
    throw new HttpError(415, "잘못된 요청이에요.");
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "잘못된 요청이에요.");
  return body;
}

function parseItem(body) {
  const item = {};
  for (const [field, max] of Object.entries(FIELDS)) {
    const text = String(body[field] ?? "").trim();
    if (text.length > max) throw new HttpError(400, `${max}자를 넘는 칸이 있어요. 짧게 줄여 주세요.`);
    item[field] = text;
  }
  if (!item.location) throw new HttpError(400, "보관 위치를 입력해 주세요.");
  if (!item.type) throw new HttpError(400, "종류를 입력해 주세요.");
  if (!item.name && !item.value) throw new HttpError(400, "이름이나 값 중 하나는 입력해 주세요.");
  item.qty = body.qty === null || body.qty === undefined || body.qty === "" ? null : Number(body.qty);
  if (item.qty !== null && (!Number.isInteger(item.qty) || item.qty < 0 || item.qty > 1e7)) {
    throw new HttpError(400, "수량은 0 이상의 정수로 입력해 주세요.");
  }
  return item;
}

const itemValues = (i) => [i.location, i.slot, i.type, i.name, i.size, i.value, i.qty, i.tags, i.note];

async function handleItems(request, env, ctx, path) {
  const db = env.DB;
  const reindex = () => ctx.waitUntil(indexItems(env).catch((e) => console.error("색인 실패", e)));
  const method = request.method;
  if (path === "/api/items") {
    if (method === "GET") {
      const { results } = await db.prepare(`SELECT ${COLUMNS} FROM items WHERE deleted_at IS NULL ORDER BY id`).all();
      return json(results);
    }
    if (method === "POST") {
      const item = parseItem(await readBody(request));
      const row = await db
        .prepare(`INSERT INTO items (location, slot, type, name, size, value, qty, tags, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`)
        .bind(...itemValues(item))
        .first();
      reindex();
      return json(row, 201);
    }
  }

  const match = /^\/api\/items\/(\d+)(?:\/(qty|restore))?$/.exec(path);
  if (!match) throw new HttpError(404, "없는 주소예요.");
  const id = Number(match[1]);
  const touch = "version = version + 1, updated_at = CURRENT_TIMESTAMP";
  let row;

  if (method === "PUT" && !match[2]) {
    const body = await readBody(request);
    row = await db
      .prepare(`UPDATE items SET location = ?, slot = ?, type = ?, name = ?, size = ?, value = ?, qty = ?, tags = ?, note = ?, vector = NULL, ${touch}
                WHERE id = ? AND version = ? AND deleted_at IS NULL RETURNING ${COLUMNS}`)
      .bind(...itemValues(parseItem(body)), id, Number(body.version) || 0)
      .first();
    if (!row) throw new HttpError(409, "그사이 다른 사람이 이 물품을 바꿨어요. 최신 내용을 확인하고 다시 저장해 주세요.");
    reindex();
  } else if (method === "DELETE" && !match[2]) {
    row = await db.prepare(`UPDATE items SET deleted_at = CURRENT_TIMESTAMP, ${touch} WHERE id = ? AND deleted_at IS NULL RETURNING ${COLUMNS}`).bind(id).first();
  } else if (method === "POST" && match[2] === "restore") {
    row = await db.prepare(`UPDATE items SET deleted_at = NULL, ${touch} WHERE id = ? RETURNING ${COLUMNS}`).bind(id).first();
  } else if (method === "POST" && match[2] === "qty") {
    const { delta } = await readBody(request);
    if (!Number.isInteger(delta) || Math.abs(delta) > 1e6) throw new HttpError(400, "잘못된 수량이에요.");
    // 여러 명이 동시에 눌러도 어긋나지 않도록 DB 안에서 더하고 뺍니다.
    row = await db
      .prepare(`UPDATE items SET qty = MAX(0, qty + ?), ${touch} WHERE id = ? AND qty IS NOT NULL AND deleted_at IS NULL RETURNING ${COLUMNS}`)
      .bind(delta, id)
      .first();
  } else {
    throw new HttpError(405, "할 수 없는 요청이에요.");
  }
  if (!row) throw new HttpError(404, "이미 삭제된 물품이에요.");
  return json(row);
}

// 이용 등록은 기록만 남기고 재고 수량은 건드리지 않습니다.
async function addUseLog(request, env) {
  const body = await readBody(request);
  const person = String(body.person ?? "").trim();
  const note = String(body.note ?? "").trim();
  const qty = Number(body.qty);
  if (!person) throw new HttpError(400, "이름을 입력해 주세요.");
  if (person.length > 40 || note.length > 200) throw new HttpError(400, "이름은 40자, 용도는 200자까지 쓸 수 있어요.");
  if (!Number.isInteger(qty) || qty < 1 || qty > 1e6) throw new HttpError(400, "수량은 1 이상의 정수로 입력해 주세요.");
  if (!(await take(env.DB, "logs", 1, MAX_LOGS_A_DAY))) throw new HttpError(429, "오늘은 이용 등록이 너무 많아요. 관리자에게 알려 주세요.");
  const row = await env.DB
    .prepare(`INSERT INTO use_logs (item_id, item_name, location, person, qty, note)
              SELECT id, CASE WHEN name = '' THEN value ELSE name END, location, ?, ?, ? FROM items WHERE id = ? AND deleted_at IS NULL RETURNING id`)
    .bind(person, qty, note, Number(body.item_id) || 0)
    .first();
  if (!row) throw new HttpError(404, "이미 삭제된 물품이에요.");
  return json({ ok: true }, 201);
}

// 문의할 관리자. 누구나 볼 수 있고 관리자만 바꿉니다.
async function readContact(env) {
  const { results } = await env.DB.prepare("SELECT name, value FROM settings WHERE name IN ('admin_name', 'admin_contact')").all();
  const saved = Object.fromEntries(results.map((row) => [row.name, row.value]));
  return json({ name: saved.admin_name || "", contact: saved.admin_contact || "" });
}

async function saveContact(request, env) {
  const body = await readBody(request);
  const name = String(body.name ?? "").trim();
  const contact = String(body.contact ?? "").trim();
  if (!name) throw new HttpError(400, "관리자 이름을 적어 주세요.");
  if (name.length > 100 || contact.length > 200) throw new HttpError(400, "이름은 100자, 연락 방법은 200자까지 쓸 수 있어요.");
  await env.DB
    .prepare("INSERT INTO settings (name, value) VALUES ('admin_name', ?), ('admin_contact', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value")
    .bind(name, contact)
    .run();
  return json({ name, contact });
}

async function limit(limiter, request) {
  const { success } = await limiter.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
  if (!success) throw new HttpError(429, "요청이 너무 많아요. 1분 뒤에 다시 해 주세요.");
}

async function handleApi(request, env, ctx, url) {
  // 보기와 검색, 이용 등록은 누구나 할 수 있습니다.
  if (url.pathname === "/api/items" && request.method === "GET") return handleItems(request, env, ctx, url.pathname);
  if (url.pathname === "/api/search" && request.method === "POST") {
    await limit(env.SEARCH_LIMIT, request);
    const text = String((await readBody(request)).query ?? "").trim().slice(0, 200);
    if (!text) throw new HttpError(400, "찾는 물품을 입력해 주세요.");
    return json(await search(env, text, COLUMNS));
  }

  if (url.pathname === "/api/logs" && request.method === "POST") {
    await limit(env.LOG_LIMIT, request);
    return addUseLog(request, env);
  }

  if (url.pathname === "/api/contact" && request.method === "GET") return readContact(env);

  // 여기부터는 관리자만 할 수 있습니다. 비밀번호를 정하기 전에는 아무도 고칠 수 없습니다.
  const password = env.TEAM_PASSWORD || "";
  if (password.length < MIN_PASSWORD) {
    throw new HttpError(503, `아직 관리자 비밀번호가 없어요. Cloudflare에서 TEAM_PASSWORD를 ${MIN_PASSWORD}자 이상으로 설정해 주세요.`);
  }
  if (url.pathname === "/api/login" && request.method === "POST") {
    await limit(env.LOGIN_LIMIT, request);
    const body = await readBody(request);
    if (!(await sameText(String(body.password ?? ""), password))) throw new HttpError(401, "비밀번호가 맞지 않아요.");
    const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    return json({ token: `${expires}.${await sign(password, `session:${expires}`)}` });
  }
  if (!(await isLoggedIn(request, password))) throw new HttpError(401, "관리자 모드가 꺼졌어요. 비밀번호를 다시 입력해 주세요.");
  if (url.pathname === "/api/contact" && request.method === "PUT") return saveContact(request, env);
  if (url.pathname === "/api/usage" && request.method === "GET") return json(await aiUsage(env.DB));
  if (url.pathname === "/api/logs" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, item_name, location, person, qty, note, created_at FROM use_logs ORDER BY id DESC LIMIT 1000").all();
    return json(results);
  }
  return handleItems(request, env, ctx, url.pathname);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = {
      "Access-Control-Allow-Origin": env.SITE_ORIGIN,
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      const origin = request.headers.get("Origin");
      if (origin && origin !== env.SITE_ORIGIN) throw new HttpError(403, "허용되지 않은 사이트에서 온 요청이에요.");
      response = await handleApi(request, env, ctx, url);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      response = error instanceof HttpError
        ? json({ error: error.message }, error.status)
        : json({ error: "서버에서 문제가 생겼어요. 잠시 뒤 다시 해 주세요." }, 500);
    }
    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  },
};
