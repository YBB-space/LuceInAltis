import { HttpError, json, readBody } from "./http.js";

export const PRESS_SECONDS = 120; // 신청하고 이 안에 버튼을 눌러야 켜집니다.
export const MAX_ON_SECONDS = 2 * 60 * 60; // 켜진 지 이만큼 지나면 저절로 꺼집니다.
export const ONLINE_SECONDS = 60;

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
const hashKey = async (key) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));

// 새 연결 키를 만듭니다. 원래 키는 이때 한 번만 보여 주고 해시만 저장합니다.
export async function newDeviceKey(env, id) {
  const key = hex(crypto.getRandomValues(new Uint8Array(20)));
  const row = await env.DB
    .prepare("UPDATE irons SET device_hash = ?, seen_at = NULL, relay_on = 0 WHERE id = ? AND deleted_at IS NULL RETURNING id")
    .bind(await hashKey(key), id)
    .first();
  if (!row) throw new HttpError(404, "이미 삭제된 인두기예요.");
  return json({ key });
}

export async function removeDevice(env, id) {
  await env.DB.prepare("UPDATE irons SET device_hash = '', seen_at = NULL, relay_on = 0 WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

// 전원 장치가 몇 초마다 부릅니다. on: 지금 릴레이가 켜져 있는지, session: 켤 때 받은 번호, off: 사람이 버튼으로 껐는지.
// 켜도 되면 그 사용 등록의 번호를, 안 되면 0을 돌려줍니다.
export async function devicePoll(request, env) {
  const key = /^Bearer ([0-9a-f]{40})$/.exec(request.headers.get("Authorization") || "");
  if (!key) throw new HttpError(401, "연결 키가 맞지 않아요.");
  const iron = await env.DB
    .prepare(`SELECT irons.id, irons.relay_on, unixepoch() - unixepoch(irons.seen_at) AS quiet, l.id AS session, l.powered_at,
                     unixepoch() - unixepoch(l.started_at) AS waited, unixepoch() - unixepoch(l.powered_at) AS used
              FROM irons LEFT JOIN iron_logs l ON l.iron_id = irons.id AND l.ended_at IS NULL
              WHERE irons.device_hash = ? AND irons.deleted_at IS NULL`)
    .bind(await hashKey(key[1]))
    .first();
  if (!iron) throw new HttpError(401, "연결 키가 맞지 않아요.");
  const body = await readBody(request);
  const on = body.on === true;
  const mine = !!iron.session && Number(body.session) === iron.session;

  let reason = "";
  if (iron.session) {
    if (mine && body.off === true) reason = "button";
    else if (!iron.powered_at && !(mine && on) && iron.waited > PRESS_SECONDS) reason = "no_button";
    else if (iron.powered_at && iron.used > MAX_ON_SECONDS) reason = "timeout";
  }
  const changes = [];
  if (reason) {
    changes.push(env.DB.prepare("UPDATE iron_logs SET ended_at = CURRENT_TIMESTAMP, ended_by = ? WHERE id = ? AND ended_at IS NULL").bind(reason, iron.session));
  } else if (mine && on && !iron.powered_at) {
    changes.push(env.DB.prepare("UPDATE iron_logs SET powered_at = CURRENT_TIMESTAMP WHERE id = ? AND ended_at IS NULL").bind(iron.session));
  }
  // 무료 쓰기 한도를 아끼려고, 달라졌거나 20초가 지났을 때만 적습니다.
  if (iron.quiet === null || iron.quiet >= 20 || !!iron.relay_on !== on) {
    changes.push(env.DB.prepare("UPDATE irons SET seen_at = CURRENT_TIMESTAMP, relay_on = ? WHERE id = ?").bind(on ? 1 : 0, iron.id));
  }
  if (changes.length) await env.DB.batch(changes);
  return json({ session: reason ? 0 : iron.session || 0 });
}
