// 과금과 도배를 막는 하루 한도입니다. 한도를 넘으면 false를 돌려주고 아무것도 더하지 않습니다.
export async function take(db, name, amount, max) {
  const row = await db
    .prepare(`INSERT INTO daily (day, name, used) VALUES (date('now'), ?1, ?2)
              ON CONFLICT (day, name) DO UPDATE SET used = used + ?2 WHERE used + ?2 <= ?3 RETURNING used`)
    .bind(name, amount, max)
    .first();
  return !!row;
}

// Cloudflare가 하루에 무료로 주는 AI 사용량은 10,000뉴런입니다. 여유를 두고 9,000에서 멈춥니다.
const MAX_NEURONS = 9000;

export async function aiUsage(db) {
  const used = await db.prepare("SELECT used FROM daily WHERE day = date('now') AND name = 'ai'").first("used");
  return { used: used ?? 0, max: MAX_NEURONS };
}

// AI를 부르기 전에 가장 많이 들 때의 양을 먼저 잡아 두고, 끝나면 실제로 쓴 양으로 고칩니다.
export async function runAI(env, model, input) {
  const chars = input.messages ? input.messages.reduce((n, m) => n + m.content.length + 10, 0) : [input.text].flat().join("").length;
  const cost = (tokensIn, tokensOut) => (tokensIn * model.in + tokensOut * model.out) / 1e6;
  const reserved = cost(chars, input.max_tokens || 0);
  if (!(await take(env.DB, "ai", reserved, MAX_NEURONS))) throw new Error("오늘 쓸 AI 사용량을 다 썼습니다.");
  const out = await env.AI.run(model.id, input);
  if (out.usage?.prompt_tokens) {
    const actual = cost(out.usage.prompt_tokens, out.usage.completion_tokens || 0);
    await env.DB.prepare("UPDATE daily SET used = used + ? WHERE day = date('now') AND name = 'ai'").bind(actual - reserved).run();
  }
  return out;
}
