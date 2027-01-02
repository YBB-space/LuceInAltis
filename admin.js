(() => {
  const API_URL = location.hostname === "localhost"
    ? "http://localhost:8787"
    : "https://altis-parts.flash7-mission-relay.workers.dev";
  const TOKEN_KEY = "altis-join-admin-token";
  const loginPanel = document.getElementById("login-panel");
  const loginForm = document.getElementById("admin-login");
  const loginMessage = document.getElementById("login-message");
  const adminPanel = document.getElementById("admin-panel");
  const adminMessage = document.getElementById("admin-message");
  const records = document.getElementById("application-records");
  const accounts = document.getElementById("admin-accounts");
  const accountsMessage = document.getElementById("accounts-message");
  const state = document.getElementById("recruitment-state");
  const aiUsageValue = document.getElementById("ai-usage-value");
  const aiUsageBar = document.getElementById("ai-usage-bar");
  const aiUsageTrack = aiUsageBar?.parentElement;
  const applicationUsageValue = document.getElementById("application-usage-value");
  const statusLabels = { received: "접수", reviewing: "검토 중", interview: "면접", accepted: "합격", declined: "불합격" };
  const genderLabels = { male: "남성", female: "여성", undisclosed: "응답하지 않음" };
  const militaryLabels = { completed: "복무 완료", not_served: "미복무 / 입영 예정", serving: "복무 중", exempt: "면제", prefer_not_to_say: "응답하지 않음" };
  const trackLabels = { avionics: "에비오닉스", airframe: "동체", mission: "미션" };
  let recruitmentOpen = false;

  function showMessage(target, message, error = false) {
    target.textContent = message;
    target.dataset.state = error ? "error" : "";
  }

  async function api(path, options = {}) {
    const token = sessionStorage.getItem(TOKEN_KEY) || "";
    const response = await fetch(`${API_URL}/api/${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && path !== "join/login") {
        sessionStorage.removeItem(TOKEN_KEY);
        adminPanel.hidden = true;
        loginPanel.hidden = false;
      }
      throw new Error(result.error || "요청을 처리하지 못했어요. 다시 시도해 주세요.");
    }
    return result;
  }

  function recordField(label, value) {
    const p = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = `${label} · `;
    p.append(strong, document.createTextNode(value || "-"));
    return p;
  }

  function renderRecord(application) {
    const article = document.createElement("article");
    article.className = "record";
    const content = document.createElement("div");
    const date = application.submitted_at ? new Date(`${application.submitted_at.replace(" ", "T")}Z`).toLocaleString("ko-KR") : "";
    const meta = document.createElement("p");
    meta.className = "meta";
    meta.textContent = `접수 ${date}`;
    const title = document.createElement("h2");
    title.textContent = `${application.name} · ${trackLabels[application.track] || application.track}`;
    content.append(meta, title,
      recordField("성별", genderLabels[application.gender] || application.gender),
      ...(application.gender === "male" ? [recordField("군 복무", militaryLabels[application.military_status] || application.military_status)] : []),
      recordField("학번", application.student_id),
      recordField("전화번호", application.phone),
      recordField("메일", application.email),
      recordField("자기소개", application.introduction),
      recordField("지원동기", application.motivation),
      recordField("희망 활동", application.desired_activities));
    const email = document.createElement("a");
    email.href = `mailto:${application.email}`;
    email.textContent = "이메일 보내기 ↗";
    content.append(email);

    const actions = document.createElement("div");
    actions.className = "record-actions";
    const select = document.createElement("select");
    select.setAttribute("aria-label", `${application.name} 지원 상태`);
    for (const [value, label] of Object.entries(statusLabels)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = application.status === value;
      select.append(option);
    }
    select.addEventListener("change", async () => {
      select.disabled = true;
      try {
        await api(`applications/${application.id}/status`, { method: "PUT", body: JSON.stringify({ status: select.value }) });
        showMessage(adminMessage, "지원 상태를 저장했어요.");
      } catch (error) {
        showMessage(adminMessage, error.message, true);
        select.value = application.status;
      } finally {
        select.disabled = false;
      }
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "지원서 삭제";
    remove.addEventListener("click", async () => {
      if (!confirm(`${application.name}님의 지원서를 삭제할까요? 삭제 후에는 복구할 수 없어요.`)) return;
      remove.disabled = true;
      try {
        await api(`applications/${application.id}`, { method: "DELETE" });
        article.remove();
        showMessage(adminMessage, "지원서를 삭제했어요.");
        if (!records.children.length) showEmpty();
      } catch (error) {
        showMessage(adminMessage, error.message, true);
        remove.disabled = false;
      }
    });
    actions.append(select, remove);
    article.append(content, actions);
    return article;
  }

  function showEmpty(message = "아직 접수된 지원서가 없습니다.") {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = message;
    records.replaceChildren(empty);
  }

  async function loadApplications() {
    records.setAttribute("aria-busy", "true");
    try {
      const [applications, recruitment, admins, usage] = await Promise.all([api("applications"), api("recruitment"), api("join/admins"), api("join/usage")]);
      recruitmentOpen = recruitment.open;
      state.replaceChildren(document.createTextNode("모집 상태 · "));
      const strong = document.createElement("strong");
      strong.textContent = recruitmentOpen ? "모집 중" : "모집 마감";
      state.append(strong);
      document.getElementById("toggle-recruitment").textContent = recruitmentOpen ? "모집 닫기" : "모집 열기";
      if (!applications.length) showEmpty();
      else records.replaceChildren(...applications.map(renderRecord));
      renderAdmins(admins);
      const percent = usage.ai.max ? Math.min(100, Math.round((usage.ai.used / usage.ai.max) * 100)) : 0;
      aiUsageValue.textContent = `${Math.round(usage.ai.used).toLocaleString("ko-KR")} / ${usage.ai.max.toLocaleString("ko-KR")} 뉴런 (${percent}%)`;
      aiUsageBar.style.width = `${percent}%`;
      aiUsageTrack.setAttribute("aria-valuenow", String(Math.round(usage.ai.used)));
      applicationUsageValue.textContent = `${usage.applications_today.toLocaleString("ko-KR")}건 · 오늘 접수`;
    } catch (error) {
      showMessage(adminMessage, error.message, true);
    } finally {
      records.removeAttribute("aria-busy");
    }
  }

  function renderAdmins(adminList) {
    if (!adminList.length) {
      accounts.replaceChildren();
      return;
    }
    accounts.replaceChildren(...adminList.map((item) => {
      const row = document.createElement("div");
      row.className = "account-row";
      const info = document.createElement("span");
      info.textContent = item.username;
      const created = document.createElement("small");
      created.textContent = `${item.current ? "현재 계정 · " : "추가 계정 · "}${item.created_at || ""}`;
      info.append(document.createTextNode("  "), created);
      row.append(info);
      if (!item.current && adminList.length > 1) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "계정 삭제";
        remove.addEventListener("click", async () => {
          if (!confirm(`${item.username} 관리자 계정을 삭제할까요?`)) return;
          remove.disabled = true;
          try {
            await api(`join/admins/${item.id}`, { method: "DELETE" });
            showMessage(accountsMessage, "관리자 계정을 삭제했어요.");
            renderAdmins(await api("join/admins"));
          } catch (error) {
            showMessage(accountsMessage, error.message, true);
            remove.disabled = false;
          }
        });
        row.append(remove);
      }
      return row;
    }));
  }

  function showAdmin() {
    loginPanel.hidden = true;
    adminPanel.hidden = false;
    loadApplications();
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = loginForm.querySelector("button");
    button.disabled = true;
    showMessage(loginMessage, "확인 중이에요.");
    try {
      const result = await api("join/login", { method: "POST", body: JSON.stringify({ username: loginForm.elements.username.value, password: loginForm.elements.password.value }) });
      sessionStorage.setItem(TOKEN_KEY, result.token);
      loginForm.reset();
      showAdmin();
    } catch (error) {
      showMessage(loginMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("admin-create-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    showMessage(accountsMessage, "계정을 추가하고 있어요.");
    try {
      const created = await api("join/admins", { method: "POST", body: JSON.stringify({ username: form.elements.username.value, password: form.elements.password.value }) });
      form.reset();
      showMessage(accountsMessage, `${created.username} 계정을 추가했어요.`);
      renderAdmins(await api("join/admins"));
    } catch (error) {
      showMessage(accountsMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("toggle-recruitment").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await api("recruitment", { method: "PUT", body: JSON.stringify({ open: !recruitmentOpen }) });
      recruitmentOpen = result.open;
      showMessage(adminMessage, recruitmentOpen ? "모집을 열었어요. 지원을 받을 수 있습니다." : "모집을 닫았어요. 새 지원은 차단됩니다.");
      await loadApplications();
    } catch (error) {
      showMessage(adminMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("refresh-applications").addEventListener("click", loadApplications);
  document.getElementById("admin-logout").addEventListener("click", () => {
    sessionStorage.removeItem(TOKEN_KEY);
    adminPanel.hidden = true;
    loginPanel.hidden = false;
    showMessage(loginMessage, "로그아웃했어요.");
  });

  if (sessionStorage.getItem(TOKEN_KEY)) showAdmin();
})();
