import { describeChanges } from "./admin-log.js";
import { HttpError, json, readBody } from "./http.js";
import { isPlainAddress } from "./smtp.js";

// 사이트 맨 아래와 메뉴, 지원 확인 메일에 나오는 연락처입니다. 운영자가 저장하기 전에는 이 값을 씁니다.
export const DEFAULT_SITE_INFO = {
  email: "ahnsh5315@gnu.ac.kr",
  instagram: "altis_official",
  youtube: "https://www.youtube.com/@Luce_1n_ALTIS",
  address: "진주대로 501",
  address_en: "501 Jinju-daero, Jinju",
};

const LABELS = { email: "이메일", instagram: "인스타그램", youtube: "유튜브", address: "주소 (한국어)", address_en: "주소 (영어)" };

export async function readSiteInfo(env) {
  const saved = await env.DB.prepare("SELECT value FROM settings WHERE name = 'site_info'").first("value");
  return { ...DEFAULT_SITE_INFO, ...(saved && JSON.parse(saved)) };
}

function youtubeUrl(value) {
  const text = String(value ?? "").trim();
  const url = URL.parse(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  const known = url && /^(www\.|m\.)?youtube\.com$/.test(url.hostname) && url.pathname.length > 1;
  if (!known || url.username || url.port || url.href.length > 200) throw new HttpError(400, "유튜브 채널 주소를 확인해 주세요. 예: https://www.youtube.com/@채널이름");
  url.protocol = "https:";
  return url.href;
}

function addressText(value) {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!text || text.length > 100) throw new HttpError(400, "주소는 한국어와 영어 모두 1~100자로 입력해 주세요.");
  return text;
}

const pick = (info, keys) => Object.fromEntries(keys.map((key) => [key, info[key]]));
const changesOf = (from, to, keys) => describeChanges(keys.map((key) => [LABELS[key], from[key], to[key]]));

function saveSiteInfo(env, info) {
  return env.DB.prepare("INSERT INTO settings (name, value) VALUES ('site_info', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(JSON.stringify(info)).run();
}

export async function adminSiteInfo(request, env, log) {
  if (request.method !== "PUT") throw new HttpError(405, "할 수 없는 요청이에요.");
  // 바꿀 항목만 보내면 나머지는 그대로 둡니다.
  const before = await readSiteInfo(env);
  const body = { ...before, ...(await readBody(request)) };
  const email = String(body.email ?? "").trim();
  if (!isPlainAddress(email)) throw new HttpError(400, "이메일 주소를 확인해 주세요.");
  // 아이디 대신 @아이디나 프로필 주소를 붙여 넣어도 아이디만 남깁니다.
  const instagram = String(body.instagram ?? "").trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/^@\s*/, "").replace(/[/?].*$/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(instagram)) throw new HttpError(400, "인스타그램 아이디는 영문, 숫자, ., _로 30자까지예요.");
  const info = { email, instagram, youtube: youtubeUrl(body.youtube), address: addressText(body.address), address_en: addressText(body.address_en) };
  await saveSiteInfo(env, info);
  const changed = Object.keys(info).filter((key) => before[key] !== info[key]);
  if (changed.length) await log("사이트 정보", changesOf(before, info, changed), { before: pick(before, changed), after: pick(info, changed) });
  return json(info);
}

// 그 기록에서 바꾼 항목만 되돌리고, 다른 항목은 지금 값을 그대로 둡니다.
export async function planSiteInfoUndo(env, { before, after }) {
  const now = await readSiteInfo(env);
  const keys = Object.keys(before);
  return {
    text: changesOf(now, before, keys),
    stale: keys.some((key) => now[key] !== after[key]),
    undo: { before: pick(now, keys), after: before },
    apply: () => saveSiteInfo(env, { ...now, ...before }),
  };
}
