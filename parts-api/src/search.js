// 뜻이 비슷한 물품을 찾습니다. 물품마다 뜻을 나타내는 숫자(벡터)를 저장해 두고 검색어와 비교합니다.
const EMBED_MODEL = "@cf/baai/bge-m3";
const LLM = "@cf/google/gemma-4-26b-a4b-it";
const BATCH = 50;
const CANDIDATES = 15;
// 언어 모델이 답하지 못할 때만 쓰는 기준입니다. 실제 물품으로 재 보니 없는 물품은 대부분 이보다 낮았습니다.
const MIN_SCORE = 0.55;

export const itemText = (i) => [i.name, i.value, i.size, i.type, i.tags, i.note].filter(Boolean).join(", ");

// 길이를 1로 맞춘 뒤 -127~127 정수로 줄여 저장합니다. 물품이 많아져도 무료 CPU 한도(10ms) 안에서 비교하기 위해서입니다.
export function pack(vector) {
  const max = Math.max(...vector.map(Math.abs)) || 1;
  return btoa(String.fromCharCode(...vector.map((x) => Math.round((x / max) * 127) & 255)));
}
export function unpack(text) {
  const raw = atob(text);
  const out = new Int8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
export function cosine(a, b) {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return dot / (Math.sqrt(aa * bb) || 1);
}

async function embed(ai, texts) {
  const { data } = await ai.run(EMBED_MODEL, { text: texts });
  return data.map(pack);
}

async function suggestTags(ai, item) {
  const out = await ai.run(LLM, {
    messages: [
      { role: "system", content: "전자 부품 창고의 검색용 키워드를 만든다. 부품이 무엇이고 어디에 쓰는지 한국어 키워드 3~6개를 쉼표로만 이어서 한 줄로 답한다. 무엇인지 확실하지 않으면 빈 줄로 답한다." },
      { role: "user", content: [item.type, item.name, item.size, item.value, item.note].filter(Boolean).join(" / ") },
    ],
    max_tokens: 400,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  return answer(out).split("\n")[0].slice(0, 200);
}

const answer = (out) => String(out.response ?? out.choices?.[0]?.message?.content ?? "").trim();

// 벡터로 추린 후보 중에서 찾는 물건이 정말 맞는 것만 언어 모델이 고릅니다.
async function choose(ai, query, candidates) {
  const out = await ai.run(LLM, {
    messages: [
      { role: "system", content: "너는 전자 부품 창고의 검색 도우미다. 찾는 말과 물품 목록을 보고, 찾는 물건이 맞는 번호만 가장 알맞은 순서로 최대 4개 고른다. 용도나 별명으로 물어도 알아듣는다. 저항값, 용량, 전압처럼 숫자가 있으면 값이 정확히 같아야 한다. 비슷하기만 하고 찾는 물건이 아니면 고르지 않는다. 맞는 것이 없으면 []로 답한다. 설명 없이 [3,1] 같은 배열만 답한다." },
      { role: "user", content: `물품 목록:\n${candidates.map((c, n) => `${n + 1}. ${itemText(c.item)}`).join("\n")}\n\n찾는 말: ${query}` },
    ],
    max_tokens: 60,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  const list = /\[[\d,\s]*\]/.exec(answer(out));
  if (!list) throw new Error("알 수 없는 답: " + answer(out).slice(0, 100));
  return [...new Set(JSON.parse(list[0]))].map((n) => candidates[n - 1]).filter(Boolean).slice(0, 4);
}

// 새로 추가되거나 바뀐 물품의 벡터를 채웁니다. 실패하면 비워 두고 다음 검색 때 다시 시도합니다.
export async function indexItems(env) {
  const { results } = await env.DB
    .prepare("SELECT id, version, type, name, size, value, tags, note FROM items WHERE vector IS NULL AND deleted_at IS NULL LIMIT ?")
    .bind(BATCH)
    .all();
  if (!results.length) return 0;
  // 키워드는 한 번에 최대 5개만 만들어 무료 AI 사용량을 아낍니다.
  await Promise.all(results.filter((i) => !i.tags).slice(0, 5).map(async (i) => {
    i.tags = await suggestTags(env.AI, i).catch((e) => (console.error("키워드 생성 실패", e), ""));
  }));
  const vectors = await embed(env.AI, results.map(itemText));
  await env.DB.batch(results.map((i, n) =>
    env.DB.prepare("UPDATE items SET vector = ?, tags = ? WHERE id = ? AND version = ?").bind(vectors[n], i.tags, i.id, i.version)));
  return results.length;
}

// "기압 센서 어디 있어?"에서 찾는 물건만 남깁니다.
export function cleanQuery(text) {
  return text
    .replace(/[?!.~]+(?=\s|$)/g, " ")
    .replace(/(^|\s)(어디\S*|어딨\S*|있\S*|찾\S*|위치\S*|알려\S*|줘|좀|몇|개|혹시|우리)(?=\s|$)/g, " ")
    .replace(/(^|\s)(어디\S*|어딨\S*|있\S*|찾\S*|위치\S*|알려\S*|줘|좀|몇|개|혹시|우리)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim() || text.trim();
}

export async function search(env, text, columns) {
  const query = cleanQuery(text);
  let wanted = null;
  try {
    for (let n = 0; n < 5 && (await indexItems(env)) === BATCH; n++);
    wanted = unpack((await embed(env.AI, [query]))[0]);
  } catch (e) {
    // 하루 무료 AI 사용량을 다 쓴 날에는 글자가 같은지로만 찾습니다.
    console.error("AI 검색 실패", e);
  }
  const { results } = await env.DB.prepare(`SELECT ${columns}, vector FROM items WHERE deleted_at IS NULL`).all();
  const words = query.toLowerCase().split(" ");
  const ranked = results.map(({ vector, ...item }) => {
    const target = itemText(item).toLowerCase();
    const matched = words.filter((w) => target.includes(w)).length / words.length;
    const exact = item.name.toLowerCase() === query.toLowerCase() ? 1 : 0;
    const meaning = wanted && vector ? cosine(wanted, unpack(vector)) : 0;
    return { item, score: meaning + matched * 0.4 + exact, matched, exact };
  }).sort((a, b) => b.score - a.score);

  let best = ranked.filter((r) => (wanted ? r.score >= MIN_SCORE : r.matched > 0)).slice(0, 4);
  // 이름을 정확히 쳤다면 언어 모델에 물어볼 필요가 없습니다.
  if (wanted && ranked.length && !ranked[0].exact) {
    best = await choose(env.AI, query, ranked.slice(0, CANDIDATES)).catch((e) => (console.error("AI 고르기 실패", e), best));
  }
  return { ai: !!wanted, results: best.map((r) => r.item) };
}
