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
  const cloudflareAnalyticsStatus = document.getElementById("cloudflare-analytics-status");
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
      applicationUsageValue.textContent = `${usage.applications_today.toLocaleString("ko-KR")}건 · 오늘 접수`;
      const accountUsage = usage.cloudflare;
      if (accountUsage?.available) {
        const workerRequests = accountUsage.workers.requests;
        const aiNeurons = accountUsage.workers_ai.neurons;
        const d1Read = accountUsage.d1.rows_read;
        const d1Write = accountUsage.d1.rows_written;
        const format = (value) => Number(value || 0).toLocaleString("ko-KR");
        document.getElementById("cf-workers-requests").textContent = `${format(workerRequests)}회 요청`;
        document.getElementById("cf-workers-errors").textContent = `${format(accountUsage.workers.errors)}회 오류 · 하위 요청 ${format(accountUsage.workers.subrequests)}회`;
        document.getElementById("cf-workers-detail").textContent = `구간별 CPU P99 최대 ${format(accountUsage.workers.cpu_time_p99_ms)} ms · ${format(accountUsage.workers.scripts_reported)}개 Worker · 무료 기준 100,000 요청/일`;
        aiUsageValue.textContent = `${format(aiNeurons)} 뉴런`;
        const aiPercent = Math.min(100, Math.round((aiNeurons / 10000) * 100));
        aiUsageBar.style.width = `${aiPercent}%`;
        aiUsageTrack.setAttribute("aria-valuenow", String(Math.round(aiNeurons)));
        document.getElementById("ai-usage-detail").textContent = `${format(accountUsage.workers_ai.requests)}회 추론 요청 · 무료 기준 10,000 뉴런/일 · 사이트 내부 예산 ${format(usage.ai.used)} / ${format(usage.ai.max)}`;
        document.getElementById("cf-d1-read").textContent = `${format(d1Read)}행 읽기`;
        document.getElementById("cf-d1-write").textContent = `${format(d1Write)}행 쓰기 · 무료 기준 500만 읽기 / 10만 쓰기 행/일`;
        document.getElementById("cf-d1-detail").textContent = `쿼리 ${format(accountUsage.d1.read_queries)}회 읽기 / ${format(accountUsage.d1.write_queries)}회 쓰기 · 응답 ${(accountUsage.d1.response_bytes / 1024 ** 2).toFixed(2)} MB · 쿼리 시간 ${format(accountUsage.d1.query_time_ms)} ms · 이번 달 ${format(accountUsage.d1.month_rows_read)}행 읽기 / ${format(accountUsage.d1.month_rows_written)}행 쓰기`;
        document.getElementById("cf-d1-storage").textContent = accountUsage.d1.storage_bytes === null ? "분석 미수신" : `${(accountUsage.d1.storage_bytes / 1024 ** 3).toFixed(3)} GB`;
        document.getElementById("cf-d1-databases").textContent = accountUsage.d1.databases_reported === null ? "저장 공간 Analytics 미수신" : `${format(accountUsage.d1.databases_reported)}개 데이터베이스 · 무료 기준 5 GB · ${accountUsage.d1.storage_latest_at ? new Date(accountUsage.d1.storage_latest_at).toLocaleString("ko-KR") : "표본 없음"} 표본`;
        cloudflareAnalyticsStatus.textContent = `Cloudflare 계정 분석 연결됨 · ${new Date(accountUsage.fetched_at).toLocaleString("ko-KR")} 집계 · 분석 반영은 지연될 수 있어요.`;
        cloudflareAnalyticsStatus.dataset.state = "";
      } else {
        document.getElementById("cf-workers-requests").textContent = "분석 연결 필요";
        document.getElementById("cf-workers-errors").textContent = "Cloudflare 계정 실제 요청량을 불러오지 못했어요.";
        document.getElementById("cf-workers-detail").textContent = "실제 요청량과 제한 대비 사용률은 Analytics 연결 후 표시됩니다.";
        aiUsageValue.textContent = "분석 연결 필요";
        aiUsageBar.style.width = "0%";
        aiUsageTrack.setAttribute("aria-valuenow", "0");
        document.getElementById("ai-usage-detail").textContent = `사이트 내부 예산 사용량 ${Math.round(usage.ai.used).toLocaleString("ko-KR")} / ${usage.ai.max.toLocaleString("ko-KR")} 뉴런`;
        document.getElementById("cf-d1-read").textContent = "분석 연결 필요";
        document.getElementById("cf-d1-write").textContent = "실제 누적 사용량을 불러오지 못했어요.";
        document.getElementById("cf-d1-detail").textContent = "쿼리 수와 월 누적 행 수도 함께 불러옵니다.";
        document.getElementById("cf-d1-storage").textContent = "분석 연결 필요";
        document.getElementById("cf-d1-databases").textContent = "Cloudflare 계정 분석 연결 후 표시돼요.";
        cloudflareAnalyticsStatus.textContent = accountUsage?.reason === "analytics_token_missing"
          ? "읽기 전용 Analytics API token을 Worker secret CF_ANALYTICS_TOKEN에 등록하면 실제 계정 사용량이 표시됩니다."
          : "Cloudflare Analytics API 연결을 확인해 주세요. 계정 전체 청구 금액은 Cloudflare 대시보드에서 확인할 수 있어요.";
        cloudflareAnalyticsStatus.dataset.state = "error";
      }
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
