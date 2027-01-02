import { describeChanges, readLogs, writeLog } from "./admin-log.js";
import { aiUsage, take } from "./budget.js";
import { HttpError, json, limit, readBody } from "./http.js";
import { adminIrons, publicIrons } from "./irons.js";
import { indexItems, search } from "./search.js";
import { cloudflareUsage } from "./cloudflare-analytics.js";
import { adminMail, mailReady, sendReceivedMail } from "./mail.js";
import { adminSiteInfo, readSiteInfo } from "./site-info.js";
import { adminSponsors, publicSponsors } from "./sponsors.js";
import { isRecruiting, ROLE_NAMES, setRecruiting, undoLog } from "./undo.js";

const SESSION_SECONDS = 60 * 60 * 12;
const JOIN_SESSION_SECONDS = 60 * 60 * 8;
const LOG_VIEW_SECONDS = 60 * 10;
// Cloudflare Workers는 PBKDF2 반복을 100,000회까지만 허용합니다. 넘기면 로그인이 500 오류로 실패합니다.
const JOIN_PASSWORD_ITERATIONS = 100_000;
const MIN_PASSWORD = 8;
const MAX_LOGS_A_DAY = 500;
const FIELDS = { location: 40, slot: 40, type: 40, name: 120, size: 60, value: 60, tags: 200, note: 300, keeper: 60 };
const COLUMNS = "id, location, slot, type, name, size, value, qty, tags, note, keeper, version, updated_at";
const APPLICATION_TRACKS = new Set(["avionics", "airframe", "mission"]);
const TRACK_NAMES = { avionics: "에비오닉스", airframe: "동체", mission: "미션" };
const APPLICATION_GENDERS = new Set(["male", "female", "undisclosed"]);
const MILITARY_STATUSES = new Set(["completed", "not_served", "serving", "exempt", "prefer_not_to_say"]);
const APPLICATION_STATUSES = new Set(["received", "reviewing", "interview", "accepted", "declined"]);

const encoder = new TextEncoder();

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

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (size) => toHex(crypto.getRandomValues(new Uint8Array(size)));
const randomSalt = () => randomHex(16);

async function hashJoinPassword(password, salt) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: JOIN_PASSWORD_ITERATIONS }, material, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ensureInitialJoinAdmin(env) {
  const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM join_admins").first("count");
  if (Number(count) > 0) return;
  const username = joinUsername(env.JOIN_ADMIN_USERNAME);
  const password = String(env.JOIN_ADMIN_PASSWORD || "");
  if (!username || password.length < 12) throw new HttpError(503, "초기 관리자 계정을 Cloudflare 비밀값에 설정해 주세요.");
  const salt = randomSalt();
  const passwordHash = await hashJoinPassword(password, salt);
  await env.DB.prepare("INSERT OR IGNORE INTO join_admins (username, password_salt, password_hash, role) VALUES (?, ?, ?, 'owner')").bind(username, salt, passwordHash).run();
}

async function joinAdminFromRequest(request, env) {
  const match = /^Bearer (\d+)\.(\d+)\.([0-9a-f]{64})$/.exec(request.headers.get("Authorization") || "");
  if (!match || Number(match[2]) * 1000 < Date.now()) return null;
  const admin = await env.DB.prepare("SELECT id, username, role, password_hash, welcomed_at FROM join_admins WHERE id = ?").bind(Number(match[1])).first();
  if (!admin) return null;
  const expected = await sign(admin.password_hash, `join:${admin.id}:${match[2]}`);
  return await sameText(match[3], expected) ? admin : null;
}

async function requireJoinAdmin(request, env) {
  const admin = await joinAdminFromRequest(request, env);
  if (!admin) throw new HttpError(401, "관리자 로그인이 필요해요.");
  return admin;
}

// 한글은 기기에 따라 자모가 나뉘어 올 수 있어, 만들 때와 로그인할 때 같은 글자가 되도록 맞춥니다.
const joinUsername = (value) => String(value ?? "").trim().normalize("NFC");

function parseJoinUsername(value) {
  const username = joinUsername(value);
  if (!/^[가-힣A-Za-z0-9._@-]{2,80}$/.test(username)) throw new HttpError(400, "아이디는 띄어쓰기 없이 한글, 영문, 숫자, ., _, @, -로 2~80자 입력해 주세요.");
  return username;
}

function parseJoinPassword(value) {
  const password = String(value ?? "");
  if (password.length < 12 || password.length > 200) throw new HttpError(400, "비밀번호는 12~200자로 입력해 주세요.");
  return password;
}

function parseJoinRole(value) {
  if (!["owner", "manager", "lead"].includes(value)) throw new HttpError(400, "권한을 선택해 주세요.");
  return value;
}

// 로그인 표는 비밀번호 해시로 서명하므로, 비밀번호가 바뀌면 전에 나간 표는 모두 쓸 수 없습니다.
async function joinToken(id, passwordHash) {
  const expires = Math.floor(Date.now() / 1000) + JOIN_SESSION_SECONDS;
  return `${id}.${expires}.${await sign(passwordHash, `join:${id}:${expires}`)}`;
}

// 로그인한 채 자리를 비운 사이 다른 사람이 쓰지 못하도록, 중요한 일은 비밀번호를 한 번 더 확인합니다.
async function confirmPassword(request, env, admin, value) {
  await limit(env.LOGIN_LIMIT, request);
  const salt = await env.DB.prepare("SELECT password_salt FROM join_admins WHERE id = ?").bind(admin.id).first("password_salt");
  if (!(await sameText(await hashJoinPassword(String(value ?? ""), salt), admin.password_hash))) throw new HttpError(400, "비밀번호가 맞지 않아요.");
}

// 비밀번호를 확인하면 10분 동안 쓰는 표를 함께 줘서, "더 보기"와 "되돌리기"를 누를 때는 다시 묻지 않습니다.
async function adminLogs(request, env, admin, undo) {
  const body = await readBody(request);
  const now = Math.floor(Date.now() / 1000);
  const ticketFor = async (expires) => `${expires}.${await sign(admin.password_hash, `logs:${admin.id}:${expires}`)}`;
  if (body.ticket || undo) {
    const expires = Number(String(body.ticket).split(".")[0]);
    if (!(expires > now) || !(await sameText(String(body.ticket), await ticketFor(expires)))) throw new HttpError(403, "시간이 지났어요. 비밀번호를 다시 입력해 주세요.");
    const preview = undo && await undoLog(env, admin, body);
    return preview || json({ ...(await readLogs(env, body.before)), ticket: body.ticket });
  }
  await confirmPassword(request, env, admin, body.password);
  return json({ ...(await readLogs(env)), ticket: await ticketFor(now + LOG_VIEW_SECONDS) });
}

// 이미 있는 아이디로 만들거나 바꾸려 하면 알기 쉬운 안내로 바꿉니다.
async function uniqueUsername(query) {
  try {
    return await query;
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) throw new HttpError(409, "이미 사용 중인 관리자 아이디예요.");
    throw error;
  }
}

// 팀장은 지원서를 보기만 하고, 관리자는 지원서, 모집 상태, 스폰서, 사이트 정보를 다루며 사용량과 확인 메일은 보기만 합니다.
// 여기 적지 않은 기능은 최고 관리자만 쓸 수 있습니다.
function roleAllows(role, method, path) {
  if (role === "owner") return true;
  if (method === "GET" && path === "/api/applications") return true;
  if (role !== "manager") return false;
  if (method === "GET" && (path === "/api/join/usage" || path === "/api/join/mail")) return true;
  return /^\/api\/(applications|recruitment|join\/sponsors|join\/site-info)(\/|$)/.test(path);
}

// 초대한 사람이 지금도 최고 관리자이고 기한이 남은 초대만 쓸 수 있습니다.
const VALID_INVITE = `FROM admin_invites AS invite JOIN join_admins AS inviter ON inviter.id = invite.inviter_id AND inviter.role = 'owner'
  WHERE invite.token_hash = ? AND invite.expires_at > CURRENT_TIMESTAMP`;
const INVITE_EXPIRES = "datetime('now', '+7 days')";
const inviteHash = async (token) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(String(token ?? "")))));

async function handleInvite(request, env, url) {
  await limit(env.LOGIN_LIMIT, request);
  const body = await readBody(request);
  const tokenHash = await inviteHash(body.token);
  const invite = await env.DB.prepare(`SELECT invite.username, invite.role, inviter.username AS inviter ${VALID_INVITE}`).bind(tokenHash).first();
  if (!invite) throw new HttpError(410, "이 초대 링크는 쓸 수 없어요. 이미 가입했거나, 7일이 지났거나, 취소된 링크예요.");
  if (url.pathname === "/api/invite") return json(invite);

  const password = parseJoinPassword(body.password);
  const salt = randomSalt();
  const hash = await hashJoinPassword(password, salt);
  // 가입과 초대 삭제를 한 번에 처리해서 같은 링크로 두 번 가입할 수 없습니다.
  const [created] = await uniqueUsername(env.DB.batch([
    env.DB.prepare(`INSERT INTO join_admins (username, password_salt, password_hash, role)
      SELECT invite.username, ?, ?, invite.role ${VALID_INVITE} RETURNING id, username, role`).bind(salt, hash, tokenHash),
    env.DB.prepare("DELETE FROM admin_invites WHERE token_hash = ?").bind(tokenHash),
  ]));
  const admin = created.results[0];
  if (!admin) throw new HttpError(410, "이 초대 링크는 이미 쓰였어요.");
  await writeLog(env, admin, "계정", `초대 링크로 가입 (초대한 사람: ${invite.inviter})`);
  return json({ token: await joinToken(admin.id, hash) }, 201);
}

// 링크는 만들 때 한 번만 알려 줍니다. 잃어버리면 새로 만들고, 그러면 전 링크는 쓸 수 없습니다.
async function adminInvites(request, env, id, admin, log) {
  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare("SELECT id, username, role, expires_at, expires_at <= CURRENT_TIMESTAMP AS expired FROM admin_invites ORDER BY id").all();
    return json(results);
  }
  if (request.method === "POST" && !id) {
    const body = await readBody(request);
    const username = parseJoinUsername(body.username);
    const role = parseJoinRole(body.role);
    if (await env.DB.prepare("SELECT 1 FROM join_admins WHERE username = ?").bind(username).first()) throw new HttpError(409, "이미 사용 중인 관리자 아이디예요.");
    if (await env.DB.prepare("SELECT 1 FROM admin_invites WHERE username = ?").bind(username).first()) throw new HttpError(409, "이미 초대한 아이디예요. 목록에서 새 링크를 만들어 주세요.");
    const token = randomHex(32);
    await uniqueUsername(env.DB.prepare(`INSERT INTO admin_invites (username, role, inviter_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ${INVITE_EXPIRES})`)
      .bind(username, role, admin.id, await inviteHash(token)).run());
    await log("계정", `${username} 초대 (${ROLE_NAMES[role]})`);
    return json({ username, token }, 201);
  }
  if (request.method === "PUT" && id) {
    const token = randomHex(32);
    const invite = await env.DB.prepare(`UPDATE admin_invites SET token_hash = ?, inviter_id = ?, expires_at = ${INVITE_EXPIRES} WHERE id = ? RETURNING username`)
      .bind(await inviteHash(token), admin.id, id).first();
    if (!invite) throw new HttpError(404, "이미 가입했거나 취소한 초대예요.");
    await log("계정", `${invite.username} 초대 링크를 새로 만듦`);
    return json({ username: invite.username, token });
  }
  if (request.method === "DELETE" && id) {
    const invite = await env.DB.prepare("DELETE FROM admin_invites WHERE id = ? RETURNING username").bind(id).first();
    if (!invite) throw new HttpError(404, "이미 가입했거나 취소한 초대예요.");
    await log("계정", `${invite.username} 초대 취소`);
    return json({ ok: true });
  }
  throw new HttpError(405, "할 수 없는 요청이에요.");
}

async function handleJoinAdmin(request, env, url) {
  if (url.pathname === "/api/join/login" && request.method === "POST") {
    await limit(env.LOGIN_LIMIT, request);
    await ensureInitialJoinAdmin(env);
    const body = await readBody(request);
    const username = joinUsername(body.username);
    const admin = await env.DB.prepare("SELECT id, username, password_salt, password_hash FROM join_admins WHERE username = ?").bind(username).first();
    const providedHash = admin ? await hashJoinPassword(String(body.password ?? ""), admin.password_salt) : "0".repeat(64);
    if (!admin || !(await sameText(providedHash, admin.password_hash))) throw new HttpError(401, "아이디 또는 비밀번호가 맞지 않아요.");
    return json({ token: await joinToken(admin.id, admin.password_hash), username: admin.username });
  }

  const admin = await requireJoinAdmin(request, env);
  const log = (area, detail, undo) => writeLog(env, admin, area, detail, undo);
  if (url.pathname === "/api/join/me" && request.method === "GET") return json({ username: admin.username, role: admin.role, first: !admin.welcomed_at });
  if (url.pathname === "/api/join/me/welcome" && request.method === "PUT") {
    await env.DB.prepare("UPDATE join_admins SET welcomed_at = CURRENT_TIMESTAMP WHERE id = ? AND welcomed_at IS NULL").bind(admin.id).run();
    return json({ ok: true });
  }
  if (url.pathname === "/api/join/me" && request.method === "PUT") {
    const username = parseJoinUsername((await readBody(request)).username);
    await uniqueUsername(env.DB.prepare("UPDATE join_admins SET username = ? WHERE id = ?").bind(username, admin.id).run());
    if (username !== admin.username) await log("계정", describeChanges([["자기 아이디", admin.username, username]]));
    return json({ username, role: admin.role });
  }
  if (url.pathname === "/api/join/me/password" && request.method === "PUT") {
    const body = await readBody(request);
    const password = parseJoinPassword(body.password);
    await confirmPassword(request, env, admin, body.current);
    const salt = randomSalt();
    const hash = await hashJoinPassword(password, salt);
    await env.DB.prepare("UPDATE join_admins SET password_salt = ?, password_hash = ? WHERE id = ?").bind(salt, hash, admin.id).run();
    await log("계정", "자기 비밀번호를 바꿈");
    return json({ token: await joinToken(admin.id, hash) });
  }
  if (!roleAllows(admin.role, request.method, url.pathname)) throw new HttpError(403, "이 계정의 권한으로는 할 수 없어요.");
  if (url.pathname === "/api/join/usage" && request.method === "GET") {
    return json({ ai: await aiUsage(env.DB), cloudflare: await cloudflareUsage(env) });
  }
  if (url.pathname === "/api/join/logs" && request.method === "POST") return adminLogs(request, env, admin, false);
  if (url.pathname === "/api/join/logs/undo" && request.method === "POST") return adminLogs(request, env, admin, true);
  if (url.pathname === "/api/join/mail") return adminMail(request, env, log);
  if (url.pathname === "/api/join/site-info") return adminSiteInfo(request, env, log);
  const sponsors = await adminSponsors(request, env, url, log);
  if (sponsors) return sponsors;
  if (url.pathname === "/api/join/admins" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, username, role, created_at FROM join_admins ORDER BY id").all();
    return json(results.map((row) => ({ ...row, current: row.id === admin.id })));
  }
  if (url.pathname === "/api/join/admins" && request.method === "POST") {
    const body = await readBody(request);
    const username = parseJoinUsername(body.username);
    const password = parseJoinPassword(body.password);
    const role = parseJoinRole(body.role);
    const salt = randomSalt();
    const hash = await hashJoinPassword(password, salt);
    const created = await uniqueUsername(env.DB.prepare("INSERT INTO join_admins (username, password_salt, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id, username, role, created_at")
      .bind(username, salt, hash, role).first());
    await log("계정", `${username} 추가 (${ROLE_NAMES[role]})`);
    return json(created, 201);
  }
  const invites = /^\/api\/join\/invites(?:\/(\d+))?$/.exec(url.pathname);
  if (invites) return adminInvites(request, env, Number(invites[1]) || 0, admin, log);
  const account = /^\/api\/join\/admins\/(\d+)$/.exec(url.pathname);
  if (account && request.method === "PUT") {
    const id = Number(account[1]);
    // 내 권한은 못 내리게 해서 최고 관리자가 항상 한 명은 남습니다.
    if (id === admin.id) throw new HttpError(400, "현재 로그인한 계정의 권한은 바꿀 수 없어요.");
    const role = parseJoinRole((await readBody(request)).role);
    const before = await env.DB.prepare("SELECT username, role FROM join_admins WHERE id = ?").bind(id).first();
    if (!before) throw new HttpError(404, "관리자 계정을 찾을 수 없어요.");
    await env.DB.prepare("UPDATE join_admins SET role = ? WHERE id = ?").bind(role, id).run();
    if (before.role !== role) await log("계정", describeChanges([[`${before.username} 권한`, ROLE_NAMES[before.role], ROLE_NAMES[role]]]), { id, before: before.role, after: role });
    return json({ ok: true });
  }
  if (account && request.method === "DELETE") {
    const id = Number(account[1]);
    if (id === admin.id) throw new HttpError(400, "현재 로그인한 계정은 여기서 삭제할 수 없어요.");
    const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM join_admins").first("count");
    if (Number(count) <= 1) throw new HttpError(400, "관리자 계정은 최소 한 개가 필요해요.");
    const result = await env.DB.prepare("DELETE FROM join_admins WHERE id = ? RETURNING username, role").bind(id).first();
    if (!result) throw new HttpError(404, "관리자 계정을 찾을 수 없어요.");
    await log("계정", `${result.username} 삭제 (${ROLE_NAMES[result.role]})`);
    return json({ ok: true });
  }
  return null;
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

function applicationField(body, field, max) {
  const value = String(body[field] ?? "").trim();
  if (!value) throw new HttpError(400, "필수 항목을 모두 입력해 주세요.");
  if (value.length > max) throw new HttpError(400, `${field} 항목이 너무 길어요.`);
  return value;
}

async function createApplication(request, env, ctx) {
  if (!await isRecruiting(env)) throw new HttpError(403, "현재는 지원서를 받지 않고 있어요.");
  await limit(env.APPLICATION_LIMIT, request);
  const body = await readBody(request);
  // 봇이 채우는 숨은 입력은 저장하지 않고 제출 완료처럼 응답합니다.
  if (String(body.website ?? "").trim()) return json({ ok: true }, 201);

  const name = applicationField(body, "name", 40);
  const gender = applicationField(body, "gender", 20);
  const studentId = applicationField(body, "student_id", 24);
  const phone = applicationField(body, "phone", 24);
  const email = applicationField(body, "email", 254).toLowerCase();
  const militaryStatus = String(body.military_status ?? "");
  const track = applicationField(body, "track", 20);
  const introduction = applicationField(body, "introduction", 1000);
  const motivation = applicationField(body, "motivation", 1200);
  const desiredActivities = applicationField(body, "desired_activities", 1000);
  if (!APPLICATION_GENDERS.has(gender)) throw new HttpError(400, "성별 항목을 선택해 주세요.");
  if (gender === "male" && !MILITARY_STATUSES.has(militaryStatus)) throw new HttpError(400, "군 복무 상태를 선택해 주세요.");
  if (gender !== "male" && militaryStatus) throw new HttpError(400, "군 복무 상태를 확인해 주세요.");
  if (!/^[A-Za-z0-9-]{3,24}$/.test(studentId)) throw new HttpError(400, "학번은 숫자 또는 영문자로 입력해 주세요.");
  if (!/^[+0-9()\-\s]{8,24}$/.test(phone)) throw new HttpError(400, "전화번호를 확인해 주세요.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "이메일 주소를 확인해 주세요.");
  if (!APPLICATION_TRACKS.has(track)) throw new HttpError(400, "모집 분야를 선택해 주세요.");
  if (body.consent !== true) throw new HttpError(400, "개인정보 수집·이용에 동의해 주세요.");

  const row = await env.DB.prepare(`INSERT INTO applications (name, gender, military_status, student_id, phone, email, track, introduction, motivation, desired_activities)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, submitted_at`)
    .bind(name, gender, gender === "male" ? militaryStatus : "", studentId, phone, email, track, introduction, motivation, desiredActivities)
    .first();
  const mail = await mailReady(env).catch(() => false);
  if (mail) ctx.waitUntil(sendReceivedMail(env, new URL(request.url).origin, row.id, email, track));
  return json({ ok: true, id: row.id, submitted_at: row.submitted_at, mail }, 201);
}

const itemValues = (i) => [i.location, i.slot, i.type, i.name, i.size, i.value, i.qty, i.tags, i.note, i.keeper];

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
        .prepare(`INSERT INTO items (location, slot, type, name, size, value, qty, tags, note, keeper) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`)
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
      .prepare(`UPDATE items SET location = ?, slot = ?, type = ?, name = ?, size = ?, value = ?, qty = ?, tags = ?, note = ?, keeper = ?, vector = NULL, ${touch}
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
              SELECT id, CASE WHEN name = '' THEN value ELSE name END, location, ?, ?, ? FROM items WHERE id = ? AND keeper = '' AND deleted_at IS NULL RETURNING id`)
    .bind(person, qty, note, Number(body.item_id) || 0)
    .first();
  if (!row) throw new HttpError(409, "관리자에게 먼저 문의해야 하거나 삭제된 물품이에요. 새로고침해 주세요.");
  return json({ ok: true }, 201);
}

async function handleApi(request, env, ctx, url) {
  // 보기와 검색, 이용 등록은 누구나 할 수 있습니다.
  if (url.pathname === "/api/recruitment" && request.method === "GET") {
    return json({ open: await isRecruiting(env) });
  }
  if (url.pathname === "/api/applications" && request.method === "POST") return createApplication(request, env, ctx);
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

  if (/^\/api\/invite(\/accept)?$/.test(url.pathname) && request.method === "POST") return handleInvite(request, env, url);
  if (url.pathname === "/api/site-info" && request.method === "GET") return json(await readSiteInfo(env));
  const sponsors = await publicSponsors(request, env, url);
  if (sponsors) return sponsors;

  const iron = await publicIrons(request, env, url.pathname);
  if (iron) return iron;

  const joinAdminRoute = url.pathname.startsWith("/api/join/")
    || (url.pathname === "/api/recruitment" && request.method === "PUT")
    || (url.pathname === "/api/applications" && request.method === "GET")
    || /^\/api\/applications\/\d+(?:\/status)?$/.test(url.pathname);
  if (joinAdminRoute) {
    const handled = await handleJoinAdmin(request, env, url);
    if (handled) return handled;
    const admin = await requireJoinAdmin(request, env);
    if (url.pathname === "/api/recruitment" && request.method === "PUT") {
      const body = await readBody(request);
      if (typeof body.open !== "boolean") throw new HttpError(400, "모집 상태를 확인해 주세요.");
      const before = await isRecruiting(env);
      await setRecruiting(env, body.open);
      await writeLog(env, admin, "모집", body.open ? "모집을 엶" : "모집을 닫음", before !== body.open && { before, after: body.open });
      return json({ open: body.open });
    }
    if (url.pathname === "/api/applications" && request.method === "GET") {
      const { results } = await env.DB.prepare(`SELECT id, name, gender, military_status, student_id, phone, email, track, introduction, motivation, desired_activities, status, mail_status, submitted_at
        FROM applications ORDER BY id DESC LIMIT 250`).all();
      return json(results);
    }
    const application = /^\/api\/applications\/(\d+)(?:\/(status))?$/.exec(url.pathname);
    if (application) {
      const id = Number(application[1]);
      if (request.method === "DELETE" && !application[2]) {
        const result = await env.DB.prepare("DELETE FROM applications WHERE id = ? RETURNING track").bind(id).first();
        if (!result) throw new HttpError(404, "지원서를 찾을 수 없어요.");
        await writeLog(env, admin, "지원서", `${id}번 지원서 삭제 (${TRACK_NAMES[result.track]})`);
        return json({ ok: true });
      }
      if (request.method === "PUT" && application[2] === "status") {
        const body = await readBody(request);
        const status = String(body.status ?? "");
        if (!APPLICATION_STATUSES.has(status)) throw new HttpError(400, "지원 상태를 확인해 주세요.");
        const result = await env.DB.prepare("UPDATE applications SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING id")
          .bind(status, id).first();
        if (!result) throw new HttpError(404, "지원서를 찾을 수 없어요.");
        await writeLog(env, admin, "지원서", `${id}번 지원서 상태를 ${status}로 바꿈`);
        return json({ ok: true });
      }
    }
    throw new HttpError(404, "없는 주소예요.");
  }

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
  if (url.pathname === "/api/recruitment" && request.method === "PUT") {
    const body = await readBody(request);
    if (typeof body.open !== "boolean") throw new HttpError(400, "모집 상태를 확인해 주세요.");
    await setRecruiting(env, body.open);
    return json({ open: body.open });
  }
  if (url.pathname === "/api/applications" && request.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT id, name, gender, military_status, student_id, phone, email, track, introduction, motivation, desired_activities, status, submitted_at
      FROM applications ORDER BY id DESC LIMIT 250`).all();
    return json(results);
  }
  const application = /^\/api\/applications\/(\d+)(?:\/status)?$/.exec(url.pathname);
  if (application) {
    const id = Number(application[1]);
    if (request.method === "DELETE" && !url.pathname.endsWith("/status")) {
      const result = await env.DB.prepare("DELETE FROM applications WHERE id = ? RETURNING id").bind(id).first();
      if (!result) throw new HttpError(404, "지원서를 찾을 수 없어요.");
      return json({ ok: true });
    }
    if (request.method === "PUT" && url.pathname.endsWith("/status")) {
      const body = await readBody(request);
      const status = String(body.status ?? "");
      if (!APPLICATION_STATUSES.has(status)) throw new HttpError(400, "지원 상태를 확인해 주세요.");
      const result = await env.DB.prepare("UPDATE applications SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING id")
        .bind(status, id).first();
      if (!result) throw new HttpError(404, "지원서를 찾을 수 없어요.");
      return json({ ok: true });
    }
  }
  if (url.pathname === "/api/usage" && request.method === "GET") return json(await aiUsage(env.DB));
  if (url.pathname === "/api/logs" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, item_name, location, person, qty, note, created_at FROM use_logs ORDER BY id DESC LIMIT 1000").all();
    return json(results);
  }
  return (await adminIrons(request, env, url.pathname)) || handleItems(request, env, ctx, url.pathname);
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
