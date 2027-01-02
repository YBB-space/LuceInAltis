import { connect } from "cloudflare:sockets";

const TIMEOUT_MS = 15_000;
const encoder = new TextEncoder();

// 아이디나 비밀번호를 Gmail이 거절했을 때만 던집니다.
export class MailLoginError extends Error {}

function base64(text) {
  return btoa(Array.from(encoder.encode(text), (byte) => String.fromCharCode(byte)).join(""));
}

// 한글 제목은 75자 이하 조각으로 나눠 적어야 합니다(RFC 2047).
function encodeHeader(text) {
  const words = [];
  let part = "";
  for (const char of text) {
    if (encoder.encode(part + char).length > 42) {
      words.push(part);
      part = "";
    }
    part += char;
  }
  return [...words, part].map((word) => `=?UTF-8?B?${base64(word)}?=`).join("\r\n ");
}

// 줄바꿈이나 꺾쇠가 섞인 주소로 메일 명령을 끼워 넣지 못하게 막습니다.
export function isPlainAddress(text) {
  return text.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(text);
}

function bodyPart(type, content) {
  return [
    `Content-Type: ${type}; charset=UTF-8`,
    "Content-Transfer-Encoding: base64",
    "",
    ...base64(content.replace(/\r?\n/g, "\r\n")).match(/.{1,76}/g),
  ];
}

// HTML을 못 보여 주는 메일 앱을 위해 글만 있는 본문도 같이 보냅니다.
function buildMessage({ from, to, subject, text, html }) {
  const boundary = `altis-${crypto.randomUUID()}`;
  return [
    `From: ALTIS <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`,
    "Auto-Submitted: auto-generated",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    ...bodyPart("text/plain", text),
    `--${boundary}`,
    ...bodyPart("text/html", html),
    `--${boundary}--`,
  ].join("\r\n");
}

async function talk(socket, { user, password, to, subject, text, html }) {
  const writer = socket.writable.getWriter();
  const reader = socket.readable.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  // 답이 여러 줄이면 "250-"로 이어지다가 "250 "으로 끝납니다.
  async function reply() {
    for (;;) {
      const end = /^(\d{3})(?: .*)?\r\n/m.exec(buffer);
      if (end) {
        const line = end[0].trim();
        buffer = buffer.slice(end.index + end[0].length);
        return { code: Number(end[1]), line };
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("메일 서버가 연결을 끊었습니다.");
      buffer += value;
    }
  }
  async function command(line, expected) {
    if (line !== null) await writer.write(encoder.encode(`${line}\r\n`));
    const answer = await reply();
    if (answer.code === expected) return;
    if (answer.code === 534 || answer.code === 535) throw new MailLoginError(answer.line);
    throw new Error(`메일 서버 응답: ${answer.line}`);
  }
  await command(null, 220);
  await command("EHLO luceinaltis.kro.kr", 250);
  await command(`AUTH PLAIN ${base64(`\0${user}\0${password}`)}`, 235);
  await command(`MAIL FROM:<${user}>`, 250);
  await command(`RCPT TO:<${to}>`, 250);
  await command("DATA", 354);
  await command(`${buildMessage({ from: user, to, subject, text, html })}\r\n.`, 250);
  // 여기까지 오면 발송은 끝났습니다. 인사말이 실패해도 상관없습니다.
  await writer.write(encoder.encode("QUIT\r\n")).catch(() => {});
}

export async function sendGmail(env, mail) {
  if (!isPlainAddress(mail.user) || !isPlainAddress(mail.to)) throw new Error("메일 주소 형식이 맞지 않습니다.");
  // DEV_SMTP는 로컬 시험용 가짜 메일 서버입니다.
  const socket = env.DEV_SMTP
    ? connect(env.DEV_SMTP)
    : connect({ hostname: "smtp.gmail.com", port: 465 }, { secureTransport: "on" });
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("메일 서버가 응답하지 않습니다.")), TIMEOUT_MS); });
  try {
    await Promise.race([talk(socket, mail), timeout]);
  } finally {
    clearTimeout(timer);
    socket.close().catch(() => {});
  }
}
