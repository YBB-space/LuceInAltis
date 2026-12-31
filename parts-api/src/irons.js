import { take } from "./budget.js";
import { devicePoll, MAX_ON_SECONDS, newDeviceKey, ONLINE_SECONDS, PRESS_SECONDS, removeDevice } from "./device.js";
import { HttpError, json, limit, readBody } from "./http.js";

const MAX_IRON_LOGS_A_DAY = 200;
const ONLINE = `(irons.seen_at IS NOT NULL AND unixepoch() - unixepoch(irons.seen_at) <= ${ONLINE_SECONDS})`;
// 전원 장치가 끊긴 채로 시간이 다 되면 장치 대신 여기서 끝냅니다. 장치는 연결이 끊기면 스스로 전원을 끕니다.
const EXPIRE = `UPDATE iron_logs SET ended_at = CURRENT_TIMESTAMP, ended_by = CASE WHEN powered_at IS NULL THEN 'no_button' ELSE 'timeout' END
  WHERE ended_at IS NULL AND iron_id IN (SELECT id FROM irons WHERE device_hash <> '')
    AND CASE WHEN powered_at IS NULL THEN unixepoch() - unixepoch(started_at) > ${PRESS_SECONDS + 30} ELSE unixepoch() - unixepoch(powered_at) > ${MAX_ON_SECONDS + 30} END`;
const IRON_LIST = `SELECT irons.id, irons.name, irons.note, l.person, l.note AS purpose, l.started_at,
    irons.device_hash <> '' AS device, ${ONLINE} AS online, irons.relay_on AND ${ONLINE} AS power, l.powered_at IS NOT NULL AS pressed
  FROM irons LEFT JOIN iron_logs l ON l.iron_id = irons.id AND l.ended_at IS NULL WHERE irons.deleted_at IS NULL ORDER BY irons.id`;

// 인두기 보기, 사용 시작, 사용 끝내기는 누구나 할 수 있습니다. 해당하는 요청이 아니면 null을 돌려줍니다.
export async function publicIrons(request, env, path) {
  if (path === "/api/irons" && request.method === "GET") {
    await env.DB.prepare(EXPIRE).run();
    return json((await env.DB.prepare(IRON_LIST).all()).results);
  }
  if (path === "/api/device" && request.method === "POST") return devicePoll(request, env);
  const match = /^\/api\/irons\/(\d+)\/(start|end)$/.exec(path);
  if (!match || request.method !== "POST") return null;
  await limit(env.LOG_LIMIT, request);
  const id = Number(match[1]);
  if (match[2] === "end") {
    const row = await env.DB.prepare("UPDATE iron_logs SET ended_at = CURRENT_TIMESTAMP WHERE iron_id = ? AND ended_at IS NULL RETURNING id").bind(id).first();
    if (!row) throw new HttpError(409, "이미 사용이 끝난 인두기예요.");
    return json({ ok: true });
  }
  const body = await readBody(request);
  const person = String(body.person ?? "").trim();
  const note = String(body.note ?? "").trim();
  if (!person) throw new HttpError(400, "이름을 입력해 주세요.");
  if (person.length > 40 || note.length > 200) throw new HttpError(400, "이름은 40자, 용도는 200자까지 쓸 수 있어요.");
  if (!(await take(env.DB, "iron_logs", 1, MAX_IRON_LOGS_A_DAY))) throw new HttpError(429, "오늘은 사용 등록이 너무 많아요. 관리자에게 알려 주세요.");
  const row = await env.DB
    .prepare(`INSERT INTO iron_logs (iron_id, iron_name, person, note) SELECT id, name, ?, ? FROM irons
              WHERE id = ? AND deleted_at IS NULL AND (device_hash = '' OR ${ONLINE}) ON CONFLICT DO NOTHING RETURNING id`)
    .bind(person, note, id)
    .first();
  if (!row) throw new HttpError(409, "방금 다른 사람이 쓰기 시작했거나 전원 장치가 꺼져 있어요. 새로고침해 주세요.");
  return json({ ok: true }, 201);
}

// 인두기 추가, 수정, 삭제와 사용 기록은 관리자만 할 수 있습니다.
export async function adminIrons(request, env, path) {
  if (path === "/api/iron-logs" && request.method === "GET") {
    return json((await env.DB.prepare("SELECT iron_name, person, note, started_at, ended_at, ended_by FROM iron_logs ORDER BY id DESC LIMIT 1000").all()).results);
  }
  const device = /^\/api\/irons\/(\d+)\/device$/.exec(path);
  if (device && request.method === "POST") return newDeviceKey(env, Number(device[1]));
  if (device && request.method === "DELETE") return removeDevice(env, Number(device[1]));
  const match = /^\/api\/irons(?:\/(\d+))?$/.exec(path);
  if (!match) return null;
  const id = Number(match[1]) || 0;
  let row;
  if (id && request.method === "DELETE") {
    row = await env.DB
      .prepare("UPDATE irons SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?1 AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM iron_logs WHERE iron_id = ?1 AND ended_at IS NULL) RETURNING id")
      .bind(id)
      .first();
    if (!row) throw new HttpError(409, "사용 중이거나 이미 삭제된 인두기예요.");
    return json({ ok: true });
  }
  if (request.method !== (id ? "PUT" : "POST")) throw new HttpError(405, "할 수 없는 요청이에요.");
  const body = await readBody(request);
  const name = String(body.name ?? "").trim();
  const note = String(body.note ?? "").trim();
  if (!name) throw new HttpError(400, "인두기 이름을 적어 주세요.");
  if (name.length > 60 || note.length > 200) throw new HttpError(400, "이름은 60자, 설명은 200자까지 쓸 수 있어요.");
  row = id
    ? await env.DB.prepare("UPDATE irons SET name = ?, note = ? WHERE id = ? AND deleted_at IS NULL RETURNING id").bind(name, note, id).first()
    : await env.DB.prepare("INSERT INTO irons (name, note) VALUES (?, ?) RETURNING id").bind(name, note).first();
  if (!row) throw new HttpError(404, "이미 삭제된 인두기예요.");
  return json({ ok: true });
}
