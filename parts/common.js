const $ = (s, root = document) => root.querySelector(s);
const sort = (list) => list.sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
const uniq = (list) => sort([...new Set(list.filter(Boolean))]);
// 노션 같은 다른 사이트 안에서는 브라우저가 저장을 막을 수 있습니다. 그때는 화면이 열려 있는 동안만 기억합니다.
const memory = {};
const keep = (store, key) => ({
  get: () => { try { return window[store].getItem(key) || ""; } catch { return memory[key] || ""; } },
  set: (v) => { memory[key] = v; try { v ? window[store].setItem(key, v) : window[store].removeItem(key); } catch {} },
});
const tokenStore = keep("sessionStorage", "altis-parts-token"), personStore = keep("localStorage", "altis-parts-person");
const saved = { get token() { return tokenStore.get(); }, set token(t) { tokenStore.set(t); } };
let toastTimer;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(path, method = "GET", body) {
  let res;
  try {
    res = await fetch(`${window.API_URL}/api/${path}`, { method, headers: { ...(body && { "Content-Type": "application/json" }), ...(saved.token && { Authorization: `Bearer ${saved.token}` }) }, body: body && JSON.stringify(body) });
  } catch {
    throw new Error("인터넷 연결을 확인하고 다시 해 주세요.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "login") { saved.token = ""; render(); askPassword(data.error); }
    throw Object.assign(new Error(data.error || "문제가 생겼어요. 다시 해 주세요."), { status: res.status });
  }
  return data;
}

function toast(text, undo) {
  clearTimeout(toastTimer);
  $("#toast span").textContent = text;
  const button = $("#toast button");
  button.hidden = !undo;
  button.onclick = () => { $("#toast").hidden = true; undo(); };
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => { $("#toast").hidden = true; }, undo ? 8000 : 3500);
}
// 휴대폰에서는 창을 열자마자 키보드가 올라와 화면이 흔들리지 않도록, 손으로 누를 때만 입력을 시작합니다.
const touch = matchMedia("(pointer: coarse)").matches;
function show(dialog, input) {
  const heading = $("h2", dialog);
  heading.tabIndex = -1;
  heading.autofocus = true;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  (touch || !input ? heading : input).focus({ preventScroll: true });
}
function showError(form, message) {
  const p = $(".error", form);
  p.textContent = message;
  p.hidden = !message;
}

function askPassword(message = "") {
  showError($("#login"), message);
  if (!$("#login").open) show($("#login"), $("#login input"));
}
const localTime = (text) => new Date(text.replace(" ", "T") + "Z").toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

function download(name, lines) {
  // =, +, -, @로 시작하는 글은 엑셀이 수식으로 실행하지 못하게 막습니다.
  const cell = (v) => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replaceAll('"', '""')}"`; };
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  el("a", { href: url, download: `${name} ${new Date().toLocaleDateString("sv")}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 여기부터는 관리자 모드를 켜고 끄는 부분입니다. 바뀌면 각 페이지의 adminChanged()를 부릅니다.
function renderAdmin() {
  const admin = !!saved.token;
  document.body.classList.toggle("admin", admin);
  $("#admin").hidden = admin;
  $("#logs").hidden = $("#leave").hidden = $("#add").hidden = !admin;
}
$("#admin").onclick = () => askPassword();
$("#leave").onclick = () => { saved.token = ""; adminChanged(); toast("관리자 모드에서 나왔어요."); };
$("#login-cancel").onclick = () => $("#login").close();
$("#login form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const f = event.target;
  try {
    saved.token = (await api("login", "POST", { password: f.elements.password.value })).token;
    f.reset();
    $("#login").close();
    adminChanged();
    toast("관리자 모드를 켰어요.");
  } catch (e) { showError(f, e.message); }
});
$("#log-close").onclick = () => $("#log").close();
// 노션에서 열었을 때 옮겨 간 페이지도 같은 배경을 쓰게 합니다.
if (location.search.includes("notion")) document.querySelectorAll("a[data-page]").forEach((a) => { a.href += "?notion"; });
