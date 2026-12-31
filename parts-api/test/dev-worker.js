// 로컬 테스트용: 실제 AI 대신 글자 조각으로 만든 간단한 벡터를 씁니다.
import worker from "../src/index.js";
const AI = {
  async run(model, input) {
    if (typeof model !== "string") throw new Error("model");
    if (input.messages) {
      const text = input.messages[1].content;
      if (!text.startsWith("물품 목록")) return { response: "테스트 키워드" };
      const words = text.split("찾는 말: ")[1].toLowerCase().split(" ");
      const lines = text.toLowerCase().split("\n").slice(1, -2);
      return { response: JSON.stringify(lines.flatMap((l, n) => (words.every((w) => l.includes(w)) ? [n + 1] : []))) };
    }
    return { data: input.text.map((t) => {
      const v = new Array(256).fill(0.001);
      const s = t.toLowerCase().replace(/[\s,]/g, "");
      for (let i = 0; i < s.length - 1; i++) v[(s.charCodeAt(i) * 31 + s.charCodeAt(i + 1)) % 256]++;
      return v;
    }) };
  },
};
export default { fetch: (request, env, ctx) => worker.fetch(request, { ...env, AI: env.NO_AI ? { run() { throw new Error("quota"); } } : AI }, ctx) };
