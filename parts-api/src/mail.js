import { take } from "./budget.js";
import { HttpError, json, limit, readBody } from "./http.js";
import { receivedMail } from "./mail-template.js";
import { MailLoginError, isPlainAddress, sendGmail } from "./smtp.js";
import { describeChanges } from "./admin-log.js";
import { DEFAULT_SITE_INFO, readSiteInfo } from "./site-info.js";
import { listSponsors } from "./sponsors.js";

// 개인 Gmail은 하루 500통까지 보낼 수 있어서 여유를 두고 300통에서 멈춥니다.
const MAX_MAILS_A_DAY = 300;
const encoder = new TextEncoder();

// 앱 비밀번호는 메일을 보낼 때 원래 값이 필요해서 해시 대신 암호화해 둡니다. 열쇠는 DB가 아니라 Worker secret에 있습니다.
async function cipherKey(env) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(env.MAIL_ENCRYPTION_KEY));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encrypt(env, address, password) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(address) }, await cipherKey(env), encoder.encode(password));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)));
}

async function decrypt(env, address, text) {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: encoder.encode(address) }, await cipherKey(env), bytes.slice(12));
  return new TextDecoder().decode(data);
}

async function readSender(env) {
  const { results } = await env.DB.prepare("SELECT name, value FROM settings WHERE name IN ('mail_address', 'mail_password')").all();
  const values = Object.fromEntries(results.map((row) => [row.name, row.value]));
  return values.mail_address && values.mail_password ? values : null;
}

// 확인 메일을 보낼 수 있는 상태인지 알려 줍니다. 지원 완료 화면의 안내 문구에 씁니다.
export async function mailReady(env) {
  return !!env.MAIL_ENCRYPTION_KEY && !!(await readSender(env));
}

// 스폰서나 연락처를 읽지 못해도 메일은 보냅니다. 그때는 스폰서 부분이 빠지고 기본 연락처가 들어갑니다.
async function writeMail(env, origin, track) {
  const otherwise = (value) => (error) => {
    console.error("메일에 넣을 정보를 읽지 못했습니다.", error);
    return value;
  };
  const [sponsors, info] = await Promise.all([
    listSponsors(env, origin).catch(otherwise([])),
    readSiteInfo(env).catch(otherwise(DEFAULT_SITE_INFO)),
  ]);
  return receivedMail(track, sponsors, info);
}

// 메일이 실패해도 지원서 접수에는 영향을 주지 않습니다. 결과는 지원서에 남겨 운영자 페이지에 보여 줍니다.
export async function sendReceivedMail(env, origin, id, to, track) {
  let status = "failed";
  try {
    const sender = env.MAIL_ENCRYPTION_KEY ? await readSender(env) : null;
    if (!sender) return;
    if (!(await take(env.DB, "mail", 1, MAX_MAILS_A_DAY))) throw new Error("오늘 보낼 수 있는 메일을 다 보냈습니다.");
    const password = await decrypt(env, sender.mail_address, sender.mail_password);
    await sendGmail(env, { user: sender.mail_address, password, to, ...(await writeMail(env, origin, track)) });
    status = "sent";
  } catch (error) {
    console.error("접수 확인 메일 실패", error);
  }
  await env.DB.prepare("UPDATE applications SET mail_status = ? WHERE id = ?").bind(status, id).run();
}

// 운영자 페이지의 "확인 메일" 메뉴. 비밀번호는 저장만 하고 다시 돌려주지 않습니다.
export async function adminMail(request, env, log) {
  const before = (await readSender(env))?.mail_address || "";
  if (request.method === "GET") return json({ address: before });
  if (request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM settings WHERE name IN ('mail_address', 'mail_password')").run();
    if (before) await log("확인 메일", `${before} 연결을 해제함`);
    return json({ address: "" });
  }
  if (request.method !== "PUT") throw new HttpError(405, "할 수 없는 요청이에요.");
  if (!env.MAIL_ENCRYPTION_KEY) throw new HttpError(503, "서버에 MAIL_ENCRYPTION_KEY 비밀값이 없어서 저장할 수 없어요.");
  await limit(env.LOGIN_LIMIT, request);
  const body = await readBody(request);
  const address = String(body.address ?? "").trim().toLowerCase();
  const password = String(body.app_password ?? "").replace(/\s/g, "");
  if (!isPlainAddress(address)) throw new HttpError(400, "Gmail 주소를 확인해 주세요.");
  if (!/^[A-Za-z]{16}$/.test(password)) throw new HttpError(400, "앱 비밀번호는 영문 16자예요. Gmail 로그인 비밀번호가 아니라 앱 비밀번호를 넣어 주세요.");
  // 저장하기 전에 그 주소로 지원자가 받을 메일을 그대로 보내 봅니다. 안 되는 설정은 저장하지 않습니다.
  try {
    const sample = await writeMail(env, new URL(request.url).origin, "avionics");
    await sendGmail(env, { user: address, password, to: address, ...sample, subject: `[시험] ${sample.subject}` });
  } catch (error) {
    console.error("시험 메일 실패", error);
    throw error instanceof MailLoginError
      ? new HttpError(400, "Gmail에 로그인하지 못했어요. 주소와 앱 비밀번호를 확인해 주세요.")
      : new HttpError(502, "시험 메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요.");
  }
  const save = env.DB.prepare("INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value");
  await env.DB.batch([save.bind("mail_address", address), save.bind("mail_password", await encrypt(env, address, password))]);
  await log("확인 메일", describeChanges([["보내는 Gmail", before, address]]) || `${address}의 앱 비밀번호를 바꿈`);
  return json({ address });
}
