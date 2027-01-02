const PAGE = 30;

// 이미 바뀐 뒤에 부르므로, 기록에 실패해도 요청은 성공으로 끝냅니다.
// 지원자의 이름이나 연락처, 비밀번호는 넣지 않습니다. 지원서를 지운 뒤에도 기록은 남기 때문입니다.
export async function writeLog(env, admin, area, detail) {
  try {
    await env.DB.prepare("INSERT INTO admin_logs (username, role, area, detail) VALUES (?, ?, ?, ?)")
      .bind(admin.username, admin.role, area, detail.slice(0, 1000)).run();
  } catch (error) {
    console.error("변경 기록 실패", error);
  }
}

// [이름, 전, 후] 가운데 달라진 것만 "이름: 전 → 후"로 적습니다.
export function describeChanges(rows) {
  return rows.filter(([, from, to]) => from !== to).map(([label, from, to]) => `${label}: ${from || "없음"} → ${to || "없음"}`).join("\n");
}

export async function readLogs(env, url) {
  const before = Number(url.searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare("SELECT id, username, role, area, detail, created_at FROM admin_logs WHERE id < ? ORDER BY id DESC LIMIT ?")
    .bind(before, PAGE + 1).all();
  return { logs: results.slice(0, PAGE), more: results.length > PAGE };
}
