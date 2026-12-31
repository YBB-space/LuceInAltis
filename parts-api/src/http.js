export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readBody(request) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) {
    throw new HttpError(415, "잘못된 요청이에요.");
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "잘못된 요청이에요.");
  return body;
}

export async function limit(limiter, request) {
  const { success } = await limiter.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
  if (!success) throw new HttpError(429, "요청이 너무 많아요. 1분 뒤에 다시 해 주세요.");
}
