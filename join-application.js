(() => {
  const API_URL = location.hostname === "localhost"
    ? "http://localhost:8787"
    : "https://altis-parts.flash7-mission-relay.workers.dev";
  const form = document.getElementById("application-form");
  const status = document.getElementById("application-status");
  const gate = document.getElementById("recruiting-gate");
  const gender = document.getElementById("application-gender");
  const militaryField = document.getElementById("military-field");
  const military = document.getElementById("application-military");

  async function request(path, options = {}) {
    const response = await fetch(`${API_URL}/api/${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.");
    return result;
  }

  function showRecruiting(open, message) {
    document.body.classList.toggle("recruiting-closed", !open);
    if (gate) {
      gate.hidden = open;
      gate.setAttribute("aria-hidden", String(open));
      if (message) gate.querySelector(".recruiting-gate-panel p").textContent = message;
    }
  }

  function syncMilitaryField() {
    const show = gender?.value === "male";
    if (!militaryField || !military) return;
    militaryField.hidden = !show;
    military.required = show;
    if (!show) military.value = "";
  }

  function setStatus(message, state = "") {
    if (!status) return;
    status.textContent = message;
    status.dataset.state = state;
  }

  gender?.addEventListener("change", syncMilitaryField);
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    setStatus("지원서를 보내고 있어요.");
    const body = Object.fromEntries(new FormData(form));
    body.consent = form.elements.consent.checked;
    try {
      await request("applications", { method: "POST", body: JSON.stringify(body) });
      form.reset();
      syncMilitaryField();
      setStatus("지원서가 접수됐어요. 입력한 이메일로 연락드릴게요.", "success");
    } catch (error) {
      setStatus(error.message, "error");
      if (/현재는 지원서를 받지 않고/.test(error.message)) showRecruiting(false, error.message);
    } finally {
      submit.disabled = false;
    }
  });

  request("recruitment")
    .then(({ open }) => showRecruiting(open, open ? "" : "현재는 지원서를 받지 않고 있어요. 다음 모집 일정을 기다려 주세요."))
    .catch(() => showRecruiting(false, "모집 상태를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요."));
})();
