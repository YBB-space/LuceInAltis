(() => {
  const API_URL = location.hostname === "localhost"
    ? "http://localhost:8787"
    : "https://altis-parts.flash7-mission-relay.workers.dev";
  const $ = (id) => document.getElementById(id);
  const form = $("application-form");
  const body = $("apply-body");
  const notice = $("apply-notice");
  const militaryField = $("military-field");
  const status = $("application-status");
  const submit = form.querySelector('[type="submit"]');
  const FIELDS = ["name", "student_id", "phone", "email", "gender", "military_status", "track", "introduction", "motivation", "desired_activities", "consent"];

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(`${API_URL}/api/${path}`, { ...options, headers: { "Content-Type": "application/json" } });
    } catch {
      throw new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.");
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요."), { status: response.status });
    return result;
  }

  function showNotice(title, text, { retry = false, news = false, focus = false } = {}) {
    $("notice-title").textContent = title;
    $("notice-text").textContent = text;
    $("notice-retry").hidden = !retry;
    $("notice-news").hidden = !news;
    notice.hidden = false;
    body.hidden = true;
    if (focus) {
      scrollTo(0, 0);
      $("notice-title").focus({ preventScroll: true });
    }
  }

  const showClosed = (options) => showNotice("지금은 모집 기간이 아니에요", "다음 모집이 열리면 이 페이지에서 지원할 수 있어요.", { news: true, ...options });

  // 확인 메일을 보낼 수 없는 상태였다면 메일을 보냈다고 말하지 않습니다.
  function showDone(email, mail) {
    $("done-email").textContent = email;
    $("done-mail").hidden = !mail;
    $("done-mail-help").hidden = !mail;
    $("done-plain-help").hidden = mail;
    document.querySelector(".apply-page").hidden = true;
    $("apply-done").hidden = false;
    altisStars($("apply-done").querySelector(".stars"));
    altisRocket.fly($("apply-done").querySelector(".flight"));
    scrollTo(0, 0);
    $("done-title").focus({ preventScroll: true });
  }

  async function checkRecruitment() {
    showNotice("모집 상태를 확인하고 있어요", "");
    try {
      const { open } = await request("recruitment");
      if (!open) return showClosed();
      notice.hidden = true;
      body.hidden = false;
      altisRocket.load();
    } catch (error) {
      showNotice("모집 상태를 불러오지 못했어요", error.message, { retry: true });
    }
  }

  // 서버(parts-api/src/index.js의 createApplication)와 같은 기준으로 확인합니다.
  function problem(name) {
    if (name === "consent") return form.elements.consent.checked ? "" : "개인정보 수집·이용에 동의해 주세요.";
    if (name === "military_status" && militaryField.hidden) return "";
    const value = form.elements[name].value.trim();
    if (["gender", "military_status", "track"].includes(name)) return value ? "" : "하나를 선택해 주세요.";
    if (!value) return "내용을 입력해 주세요.";
    if (name === "student_id" && !/^[A-Za-z0-9-]{3,24}$/.test(value)) return "학번은 숫자나 영문자로 입력해 주세요.";
    if (name === "phone" && !/^[+0-9()\-\s]{8,24}$/.test(value)) return "전화번호를 숫자로 입력해 주세요. 예: 010-1234-5678";
    if (name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "이메일 주소를 확인해 주세요. 예: name@example.com";
    return "";
  }

  function controls(name) {
    return [...form.querySelectorAll(`[name="${name}"]`)];
  }

  function showProblem(name) {
    const message = problem(name);
    $(`e-${name}`).textContent = message;
    for (const control of controls(name)) {
      if (message) control.setAttribute("aria-invalid", "true");
      else control.removeAttribute("aria-invalid");
    }
    return !message;
  }

  function syncMilitary() {
    militaryField.hidden = form.elements.gender.value !== "male";
    if (!militaryField.hidden) return;
    for (const control of controls("military_status")) control.checked = false;
    showProblem("military_status");
  }

  form.addEventListener("input", (event) => {
    const { name, value, maxLength } = event.target;
    if (name === "gender") syncMilitary();
    const count = form.querySelector(`[data-count="${name}"]`);
    if (count) count.textContent = `${value.length.toLocaleString("ko-KR")} / ${maxLength.toLocaleString("ko-KR")}자`;
    // 이미 오류가 보이는 칸은 고치는 즉시 다시 확인합니다.
    if (FIELDS.includes(name) && $(`e-${name}`).textContent) showProblem(name);
    status.textContent = "";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.textContent = "";
    const wrong = FIELDS.filter((name) => !showProblem(name));
    if (wrong.length) {
      status.textContent = `확인이 필요한 항목이 ${wrong.length}개 있어요.`;
      controls(wrong[0])[0].focus();
      return;
    }
    const data = Object.fromEntries(new FormData(form));
    data.consent = true;
    data.military_status ??= "";
    submit.disabled = true;
    submit.textContent = "보내는 중이에요";
    try {
      const result = await request("applications", { method: "POST", body: JSON.stringify(data) });
      form.reset();
      showDone(data.email.trim(), result.mail === true);
    } catch (error) {
      if (error.status === 403) showClosed({ focus: true });
      else status.textContent = error.message;
    } finally {
      submit.disabled = false;
      submit.textContent = "지원서 제출";
    }
  });

  $("notice-retry").addEventListener("click", checkRecruitment);
  checkRecruitment();
})();
