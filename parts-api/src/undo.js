import { describeChanges, readUndo, writeLog } from "./admin-log.js";
import { HttpError, json } from "./http.js";
import { planSiteInfoUndo } from "./site-info.js";
import { planSponsorUndo } from "./sponsors.js";

export const ROLE_NAMES = { owner: "최고 관리자", manager: "관리자", lead: "팀장" };

const openName = (open) => open ? "모집 중" : "모집 마감";

export async function isRecruiting(env) {
  return await env.DB.prepare("SELECT value FROM settings WHERE name = 'recruitment_open'").first("value") === "1";
}

export function setRecruiting(env, open) {
  return env.DB.prepare(`INSERT INTO settings (name, value) VALUES ('recruitment_open', ?)
    ON CONFLICT(name) DO UPDATE SET value = excluded.value`).bind(open ? "1" : "0").run();
}

async function planRecruitmentUndo(env, { before, after }) {
  const open = await isRecruiting(env);
  return {
    text: describeChanges([["모집", openName(open), openName(before)]]),
    stale: open !== after,
    undo: { before: open, after: before },
    apply: () => setRecruiting(env, before),
  };
}

async function planRoleUndo(env, { id, before, after }, admin) {
  // 권한을 바꿀 때와 같은 규칙입니다. 내 권한은 못 바꾸게 해서 최고 관리자가 항상 한 명은 남습니다.
  if (id === admin.id) throw new HttpError(400, "현재 로그인한 계정의 권한은 바꿀 수 없어요.");
  const account = await env.DB.prepare("SELECT username, role FROM join_admins WHERE id = ?").bind(id).first();
  if (!account) throw new HttpError(409, "이미 삭제된 계정이라 되돌릴 수 없어요.");
  return {
    text: describeChanges([[`${account.username} 권한`, ROLE_NAMES[account.role], ROLE_NAMES[before]]]),
    stale: account.role !== after,
    undo: { id, before: account.role, after: before },
    apply: () => env.DB.prepare("UPDATE join_admins SET role = ? WHERE id = ?").bind(before, id).run(),
  };
}

const PLANS = { "사이트 정보": planSiteInfoUndo, "스폰서": planSponsorUndo, "모집": planRecruitmentUndo, "계정": planRoleUndo };

// 먼저 지금 값이 어떻게 바뀌는지 보여 주고(seen 없음), 운영자가 본 내용(seen) 그대로일 때만 되돌립니다.
export async function undoLog(env, admin, { id, seen }) {
  const log = await readUndo(env, id);
  if (!log) throw new HttpError(404, "되돌릴 수 없는 기록이에요.");
  if (log.undone_at) throw new HttpError(409, "이미 되돌린 기록이에요.");
  const plan = await PLANS[log.area](env, JSON.parse(log.undo), admin);
  if (!plan.text) throw new HttpError(409, "지금 값이 이 변경 전과 같아서 되돌릴 내용이 없어요.");
  if (seen === undefined) return json({ text: plan.text, stale: plan.stale });
  if (seen !== plan.text) throw new HttpError(409, "그사이 값이 또 바뀌었어요. 창을 닫고 다시 눌러 주세요.");
  // 두 사람이 함께 눌러도 한 번만 되돌립니다.
  const claimed = await env.DB.prepare("UPDATE admin_logs SET undone_at = CURRENT_TIMESTAMP WHERE id = ? AND undone_at IS NULL RETURNING id").bind(log.id).first();
  if (!claimed) throw new HttpError(409, "이미 되돌린 기록이에요.");
  try {
    await plan.apply();
  } catch (error) {
    await env.DB.prepare("UPDATE admin_logs SET undone_at = NULL WHERE id = ?").bind(log.id).run();
    throw error;
  }
  await writeLog(env, admin, log.area, `변경 되돌리기\n${plan.text}`, plan.undo);
  return null;
}
