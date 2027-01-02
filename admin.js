(() => {
  const API_URL = location.hostname === "localhost"
    ? "http://localhost:8787"
    : "https://altis-parts.flash7-mission-relay.workers.dev";
  const TOKEN_KEY = "altis-join-admin-token";
  const $ = (id) => document.getElementById(id);
  const loginPanel = $("login-panel");
  const loginForm = $("admin-login");
  const loginMessage = $("login-message");
  const adminPanel = $("admin-panel");
  const adminMessage = $("admin-message");
  const usageMessage = $("usage-message");
  const accountsMessage = $("accounts-message");
  const mailMessage = $("mail-message");
  const mailForm = $("mail-form");
  const sponsorsMessage = $("sponsors-message");
  const records = $("application-records");
  const accounts = $("admin-accounts");
  const toggleRecruitment = $("toggle-recruitment");
  const roleLabels = { owner: "최고 관리자", lead: "팀장" };
  const VIEWS = ["applications", "mail", "sponsors", "usage", "accounts"];
  const genderLabels = { male: "남성", female: "여성", undisclosed: "응답하지 않음" };
  const militaryLabels = { completed: "복무 완료", not_served: "미복무 / 입영 예정", serving: "복무 중", exempt: "면제", prefer_not_to_say: "응답하지 않음" };
  const trackLabels = { avionics: "에비오닉스", airframe: "동체", mission: "미션" };
  const mailLabels = { sent: "보냄", failed: "보내지 못함" };
  const opened = new Set();
  let applications = [];
  let filter = "all";
  let recruitmentOpen = false;
  let owner = false;

  const format = (value) => Math.round(Number(value) || 0).toLocaleString("ko-KR");
  // D1은 "2027-01-02 15:04:39"처럼 시간대 표시 없이 UTC로 저장합니다.
  const utcDate = (text) => new Date(`${text.replace(" ", "T")}Z`);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function showMessage(target, message, error = false) {
    target.textContent = message;
    target.dataset.state = error ? "error" : "";
  }

  function showLogin(message, error = false) {
    sessionStorage.removeItem(TOKEN_KEY);
    applications = [];
    opened.clear();
    records.replaceChildren();
    adminPanel.hidden = true;
    loginPanel.hidden = false;
    showMessage(loginMessage, message, error);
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
      if (response.status === 401 && path !== "join/login") showLogin("로그인이 만료됐어요. 다시 로그인해 주세요.", true);
      throw new Error(result.error || "요청을 처리하지 못했어요. 다시 시도해 주세요.");
    }
    return result;
  }

  /* 메뉴 */
  function showView(moveFocus = false) {
    const views = owner ? VIEWS : VIEWS.slice(0, 1);
    const current = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : VIEWS[0];
    for (const view of VIEWS) $(`view-${view}`).hidden = view !== current;
    for (const link of document.querySelectorAll(".menu a")) {
      if (link.hash === `#${current}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (moveFocus && !adminPanel.hidden) {
      scrollTo(0, 0);
      $(`${current}-heading`).focus({ preventScroll: true });
    }
  }

  /* 지원서 */
  function renderApplications() {
    const count = (track) => applications.filter((item) => item.track === track).length;
    $("application-count").hidden = !applications.length;
    $("application-count").textContent = applications.length;
    $("application-count").setAttribute("aria-label", `지원서 ${applications.length}건`);
    const options = [["all", "전체", applications.length], ...Object.entries(trackLabels).map(([value, label]) => [value, label, count(value)])];
    $("application-filters").replaceChildren(...options.map(([value, label, total]) => {
      const button = el("button", { type: "button" }, label, el("span", { textContent: total }));
      button.dataset.filter = value;
      button.setAttribute("aria-pressed", String(filter === value));
      return button;
    }));
    const shown = applications.filter((item) => filter === "all" || item.track === filter);
    if (shown.length) records.replaceChildren(...shown.map(renderRecord));
    else records.replaceChildren(el("p", { className: "empty", textContent: applications.length ? `${trackLabels[filter]} 팀 지원서가 없어요.` : "아직 접수된 지원서가 없어요." }));
  }

  function renderRecord(application) {
    const article = el("article", { className: "record" });
    const detailId = `application-${application.id}`;
    const toggle = el("button", { type: "button", className: "record-toggle" },
      el("strong", { textContent: application.name }),
      el("span", { textContent: trackLabels[application.track] || application.track }),
      el("time", { textContent: application.submitted_at ? utcDate(application.submitted_at).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "" }));
    toggle.setAttribute("aria-controls", detailId);
    toggle.setAttribute("aria-expanded", String(opened.has(application.id)));

    const fact = (label, value) => el("div", {}, el("dt", { textContent: label }), el("dd", {}, value || "-"));
    const essay = (label, value) => el("div", { className: "essay" }, el("h3", { textContent: label }), el("p", { textContent: value || "-" }));
    const remove = el("button", { type: "button", className: "danger", textContent: "지원서 삭제" });
    const detail = el("div", { className: "record-detail", id: detailId, hidden: !opened.has(application.id) },
      el("dl", { className: "facts" },
        fact("학번", application.student_id),
        fact("전화번호", application.phone),
        fact("메일", el("a", { href: `mailto:${application.email}`, textContent: application.email })),
        ...(mailLabels[application.mail_status] ? [fact("접수 확인 메일", mailLabels[application.mail_status])] : []),
        fact("성별", genderLabels[application.gender] || application.gender),
        ...(application.gender === "male" ? [fact("군 복무", militaryLabels[application.military_status] || application.military_status)] : [])),
      essay("자기소개", application.introduction),
      essay("지원동기", application.motivation),
      essay("희망 활동", application.desired_activities),
      ...(owner ? [remove] : []));
    toggle.addEventListener("click", () => {
      const open = detail.hidden;
      detail.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      if (open) opened.add(application.id);
      else opened.delete(application.id);
    });

    remove.addEventListener("click", async () => {
      if (!confirm(`${application.name}님의 지원서를 삭제할까요? 삭제 후에는 복구할 수 없어요.`)) return;
      remove.disabled = true;
      try {
        await api(`applications/${application.id}`, { method: "DELETE" });
        applications = applications.filter((item) => item.id !== application.id);
        showMessage(adminMessage, "지원서를 삭제했어요.");
        renderApplications();
      } catch (error) {
        showMessage(adminMessage, error.message, true);
        remove.disabled = false;
      }
    });
    article.append(toggle, detail);
    return article;
  }

  function renderRecruitment(open) {
    recruitmentOpen = open;
    $("recruitment").dataset.open = String(open);
    $("recruitment-state").textContent = open ? "모집 중" : "모집 마감";
    $("recruitment-detail").textContent = open ? "조인 페이지에서 지원서를 받고 있어요." : "지금은 새 지원서를 받지 않아요.";
    toggleRecruitment.textContent = open ? "모집 닫기" : "모집 열기";
    toggleRecruitment.disabled = false;
  }

  /* 확인 메일 */
  function renderMail({ address }) {
    $("mail-state").dataset.open = String(!!address);
    $("mail-address").textContent = address || "연결된 Gmail 없음";
    $("mail-detail").textContent = address ? "지원서가 접수되면 이 주소에서 지원자에게 확인 메일을 보내요." : "지원서는 접수되지만 확인 메일은 보내지 않아요.";
    $("mail-form-title").textContent = address ? "보내는 Gmail 바꾸기" : "Gmail 연결";
    $("mail-disconnect").hidden = !address;
  }

  /* 스폰서 */
  function renderSponsors(sponsors) {
    $("sponsor-records").replaceChildren(...(sponsors.length
      ? sponsors.map((sponsor, index) => {
        const detail = el("div", { className: "record-detail", id: `sponsor-${sponsor.id}`, hidden: true });
        const toggle = el("button", { type: "button", className: "record-toggle sponsor-toggle" },
          el("span", { className: "order", textContent: index + 1 }),
          el("img", { src: sponsor.logo, alt: "" }),
          el("strong", { textContent: sponsor.name }),
          el("span", { className: "link", textContent: sponsor.url.replace(/^https?:\/\/(www\.)?|\/$/g, "") }));
        toggle.setAttribute("aria-controls", detail.id);
        toggle.setAttribute("aria-expanded", "false");
        toggle.addEventListener("click", () => {
          detail.hidden = !detail.hidden;
          toggle.setAttribute("aria-expanded", String(!detail.hidden));
          if (!detail.hidden) detail.replaceChildren(sponsorForm(sponsor, index + 1, sponsors.length));
        });
        return el("article", { className: "record" }, toggle, detail);
      })
      : [el("p", { className: "empty", textContent: "등록된 스폰서가 없어요. 사이트와 메일에서 스폰서 영역을 숨기고 있어요." })]));
    $("sponsor-create").replaceChildren(sponsorForm(null, sponsors.length + 1, sponsors.length + 1));
  }

  // sponsor가 없으면 새로 추가하는 폼입니다.
  function sponsorForm(sponsor, position, last) {
    const fileId = `logo-${sponsor?.id || "new"}`;
    let images = null;
    const frame = el("div", { className: "logo-frame" }, sponsor ? el("img", { src: sponsor.logo, alt: "지금 로고" }) : "로고 미리보기");
    const file = el("input", { type: "file", id: fileId, accept: "image/png,image/jpeg,image/webp,image/svg+xml" });
    const name = el("input", { name: "name", type: "text", maxLength: 60, required: true, autocomplete: "off", value: sponsor?.name || "" });
    const url = el("input", { name: "url", type: "text", inputMode: "url", maxLength: 300, autocomplete: "off", placeholder: "example.com", value: sponsor?.url || "" });
    const order = el("input", { name: "position", type: "number", min: 1, max: last, step: 1, required: true, value: position });
    const message = el("p", { className: "message wide" });
    message.setAttribute("role", "status");
    const save = el("button", { type: "submit", className: "primary", textContent: sponsor ? "저장" : "추가" });
    const actions = el("div", { className: "sponsor-actions wide" }, save);
    const form = el("form", { className: "sponsor-form" },
      el("div", { className: "logo-field wide" }, frame, el("div", {}, file, el("label", { htmlFor: fileId, textContent: sponsor ? "로고 바꾸기" : "로고 고르기" }),
        el("p", { className: "note", textContent: "PNG, JPG, WebP, SVG. 배경은 자동으로 지워요." }))),
      el("label", {}, "회사 이름", name),
      el("label", { className: "link" }, "웹사이트 주소", url),
      el("label", {}, `우선순위 (1~${last})`, order),
      message, actions);

    // 저장이나 삭제가 끝나면 목록을 다시 그리므로 이 폼은 사라집니다. 결과는 목록 위에 알립니다.
    async function send(path, options, done) {
      const buttons = form.querySelectorAll("button");
      for (const button of buttons) button.disabled = true;
      showMessage(message, "처리하고 있어요.");
      try {
        renderSponsors(await api(path, options));
        showMessage(sponsorsMessage, done);
        $("sponsors-heading").focus();
      } catch (error) {
        showMessage(message, error.message, true);
        for (const button of buttons) button.disabled = false;
      }
    }

    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      save.disabled = true;
      showMessage(message, "로고를 다듬고 있어요.");
      try {
        images = await altisLogo(file.files[0]);
        frame.replaceChildren(el("img", { src: images.preview, alt: "고른 로고" }));
        showMessage(message, "");
      } catch (error) {
        showMessage(message, error.message, true);
      } finally {
        file.value = "";
        save.disabled = false;
      }
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!sponsor && !images) {
        showMessage(message, "로고를 골라 주세요.", true);
        file.focus();
        return;
      }
      const body = { name: name.value, url: url.value, position: Number(order.value), ...(images && { logo: images.logo, mail_logo: images.mail_logo }) };
      send(`join/sponsors${sponsor ? `/${sponsor.id}` : ""}`, { method: sponsor ? "PUT" : "POST", body: JSON.stringify(body) }, `${name.value.trim()} ${sponsor ? "정보를 저장했어요." : "스폰서를 추가했어요."}`);
    });

    if (sponsor) {
      const remove = el("button", { type: "button", className: "danger", textContent: "스폰서 삭제" });
      remove.addEventListener("click", () => {
        if (confirm(`${sponsor.name}을(를) 스폰서에서 삭제할까요? 삭제한 로고는 복구할 수 없어요.`)) send(`join/sponsors/${sponsor.id}`, { method: "DELETE" }, `${sponsor.name} 스폰서를 삭제했어요.`);
      });
      actions.append(remove);
    }
    return form;
  }

  /* 사용량 */
  function usageRow(label, value, { used, max, unit = "", details = [] } = {}) {
    const dd = el("dd", {}, el("strong", { textContent: value }));
    if (max) {
      const percent = (used / max) * 100;
      dd.append(el("small", { textContent: `무료 기준 ${max.toLocaleString("ko-KR")}${unit}의 ${percent > 0 && percent < 0.1 ? "0.1% 미만" : `${Number(percent.toFixed(1))}%`}` }));
      const bar = el("i");
      bar.style.width = `${Math.min(100, percent)}%`;
      const meter = el("div", { className: "meter" }, bar);
      meter.dataset.high = String(percent >= 80);
      meter.setAttribute("aria-hidden", "true");
      dd.append(meter);
    }
    dd.append(...details.map((text) => el("p", { textContent: text })));
    return el("div", {}, el("dt", { textContent: label }), dd);
  }

  function renderUsage(usage) {
    $("site-usage").replaceChildren(
      usageRow("오늘 접수된 지원서", `${format(usage.applications_today)}건`, { details: ["UTC 기준으로 세므로 한국 시간 오전 9시에 0건으로 돌아가요."] }),
      usageRow("AI 검색 하루 예산", `${format(usage.ai.used)} / ${format(usage.ai.max)} 뉴런`, { details: ["부품 검색에 쓰며, 예산을 넘으면 글자가 같은 것만 찾아요."] }),
      usageRow("분당 요청 제한", "로그인 10회 · 검색 30회", { details: ["같은 IP 기준이에요. 이용 기록 등록은 30회, 지원서 접수는 5회까지 받아요."] }));

    const account = usage.cloudflare;
    const connected = !!account?.available;
    $("cloudflare-notice").hidden = connected;
    $("cloudflare-usage").hidden = !connected;
    $("cloudflare-note").hidden = !connected;
    if (!connected) {
      $("cloudflare-notice").replaceChildren(...(account?.reason === "analytics_token_missing"
        ? [el("h2", { textContent: "아직 연결되지 않았어요" }),
          el("p", {}, "Cloudflare에서 Account Analytics 읽기 권한만 있는 API 토큰을 만들고, altis-parts Worker에 ", el("code", { textContent: "CF_ANALYTICS_TOKEN" }), " Secret으로 등록하면 요청 수와 저장 공간이 여기에 표시돼요.")]
        : [el("h2", { textContent: "사용량을 불러오지 못했어요" }),
          el("p", { textContent: "잠시 뒤 새로고침해 주세요. 계속 안 되면 등록한 API 토큰의 권한과 만료일을 확인해 주세요." })]));
      return;
    }
    const { workers, workers_ai: ai, d1 } = account;
    const gb = d1.storage_bytes === null ? null : d1.storage_bytes / 1024 ** 3;
    $("cloudflare-usage").replaceChildren(
      usageRow("Workers 요청", `${format(workers.requests)}회`, { used: workers.requests, max: 100000, unit: "회", details: [`오류 ${format(workers.errors)}회 · 하위 요청 ${format(workers.subrequests)}회 · CPU P99 최대 ${format(workers.cpu_time_p99_ms)} ms · Worker ${format(workers.scripts_reported)}개`] }),
      usageRow("Workers AI", `${format(ai.neurons)} 뉴런`, { used: ai.neurons, max: 10000, unit: " 뉴런", details: [`추론 요청 ${format(ai.requests)}회`] }),
      usageRow("D1 읽기", `${format(d1.rows_read)}행`, { used: d1.rows_read, max: 5000000, unit: "행", details: [`쿼리 ${format(d1.read_queries)}회 · 이번 달 ${format(d1.month_rows_read)}행`] }),
      usageRow("D1 쓰기", `${format(d1.rows_written)}행`, { used: d1.rows_written, max: 100000, unit: "행", details: [`쿼리 ${format(d1.write_queries)}회 · 이번 달 ${format(d1.month_rows_written)}행`, `응답 ${(d1.response_bytes / 1024 ** 2).toFixed(2)} MB · 쿼리 시간 ${format(d1.query_time_ms)} ms`] }),
      gb === null
        ? usageRow("D1 저장 공간", "집계 없음")
        : usageRow("D1 저장 공간", `${gb.toFixed(3)} GB`, { used: gb, max: 5, unit: " GB", details: [[d1.databases_reported === null ? "" : `데이터베이스 ${format(d1.databases_reported)}개`, d1.storage_latest_at ? `${new Date(d1.storage_latest_at).toLocaleString("ko-KR")} 측정` : ""].filter(Boolean).join(" · ")] }));
    $("cloudflare-note").textContent = `${new Date(account.fetched_at).toLocaleString("ko-KR")} 집계예요. 저장 공간과 이번 달 수치를 빼면 UTC 기준 오늘 사용량이고, 실제보다 늦게 반영될 수 있어요. 요금제와 청구 금액은 Cloudflare 대시보드에서 확인해 주세요.`;
  }

  /* 관리자 계정 */
  function renderAdmins(adminList) {
    accounts.replaceChildren(...adminList.map((item) => {
      const created = item.created_at ? `${utcDate(item.created_at).toLocaleDateString("ko-KR")} 추가` : "";
      const row = el("div", { className: "account-row" },
        el("div", {}, item.username, el("small", { textContent: [item.current ? `${roleLabels[item.role]} · 현재 로그인한 계정` : "", created].filter(Boolean).join(" · ") })));
      if (!item.current) {
        const remove = el("button", { type: "button", className: "danger", textContent: "삭제" });
        remove.setAttribute("aria-label", `${item.username} 계정 삭제`);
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
        const role = el("select", {}, ...Object.entries(roleLabels).map(([value, text]) => el("option", { value, textContent: text })));
        role.value = item.role;
        role.setAttribute("aria-label", `${item.username} 권한`);
        role.addEventListener("change", async () => {
          role.disabled = true;
          try {
            await api(`join/admins/${item.id}`, { method: "PUT", body: JSON.stringify({ role: role.value }) });
            item.role = role.value;
            showMessage(accountsMessage, `${item.username} 계정을 ${roleLabels[item.role]} 권한으로 바꿨어요.`);
          } catch (error) {
            role.value = item.role;
            showMessage(accountsMessage, error.message, true);
          }
          role.disabled = false;
        });
        row.append(el("div", { className: "account-tools" }, role, remove));
      }
      return row;
    }));
  }

  /* 섹션마다 따로 불러와서 한 곳이 실패해도 나머지는 보입니다. */
  async function load(path, render, message) {
    try {
      render(await api(path));
    } catch (error) {
      showMessage(message, error.message, true);
    }
  }

  async function loadAll() {
    const buttons = document.querySelectorAll("[data-refresh]");
    for (const target of [adminMessage, mailMessage, sponsorsMessage, usageMessage, accountsMessage]) showMessage(target, "");
    for (const button of buttons) button.disabled = true;
    await Promise.all([
      load("applications", (list) => { applications = list; renderApplications(); }, adminMessage),
      load("recruitment", (result) => renderRecruitment(result.open), adminMessage),
      ...(owner ? [
        load("join/mail", renderMail, mailMessage),
        load("sponsors", renderSponsors, sponsorsMessage),
        load("join/usage", renderUsage, usageMessage),
        load("join/admins", renderAdmins, accountsMessage),
      ] : []),
    ]);
    for (const button of buttons) button.disabled = false;
  }

  async function showAdmin() {
    let me;
    try {
      me = await api("join/me");
    } catch (error) {
      // 로그인이 만료됐으면 api()가 이미 안내를 띄웠습니다.
      if (sessionStorage.getItem(TOKEN_KEY)) showMessage(loginMessage, error.message, true);
      return;
    }
    owner = me.role === "owner";
    for (const node of document.querySelectorAll("[data-owner]")) node.hidden = !owner;
    $("current-admin").hidden = false;
    $("current-admin").replaceChildren(me.username, el("small", { textContent: roleLabels[me.role] }));
    loginPanel.hidden = true;
    adminPanel.hidden = false;
    showView();
    loadAll();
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
      showMessage(loginMessage, "");
      await showAdmin();
    } catch (error) {
      showMessage(loginMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  $("admin-create-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    showMessage(accountsMessage, "계정을 추가하고 있어요.");
    try {
      const created = await api("join/admins", { method: "POST", body: JSON.stringify({ username: form.elements.username.value, password: form.elements.password.value, role: form.elements.role.value }) });
      form.reset();
      showMessage(accountsMessage, `${created.username} 계정을 ${roleLabels[created.role]} 권한으로 추가했어요.`);
      renderAdmins(await api("join/admins"));
    } catch (error) {
      showMessage(accountsMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  mailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = mailForm.querySelector("button");
    button.disabled = true;
    showMessage(mailMessage, "시험 메일을 보내고 있어요.");
    try {
      const result = await api("join/mail", { method: "PUT", body: JSON.stringify({ address: mailForm.elements.address.value, app_password: mailForm.elements.app_password.value }) });
      mailForm.reset();
      renderMail(result);
      showMessage(mailMessage, `연결했어요. ${result.address} 받은편지함에서 시험 메일을 확인해 주세요.`);
    } catch (error) {
      showMessage(mailMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  $("mail-disconnect").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (!confirm("Gmail 연결을 해제할까요? 지원서가 접수돼도 확인 메일을 보내지 않아요.")) return;
    button.disabled = true;
    try {
      renderMail(await api("join/mail", { method: "DELETE" }));
      showMessage(mailMessage, "연결을 해제했어요.");
    } catch (error) {
      showMessage(mailMessage, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  toggleRecruitment.addEventListener("click", async () => {
    toggleRecruitment.disabled = true;
    try {
      const result = await api("recruitment", { method: "PUT", body: JSON.stringify({ open: !recruitmentOpen }) });
      renderRecruitment(result.open);
      showMessage(adminMessage, result.open ? "모집을 열었어요." : "모집을 닫았어요.");
    } catch (error) {
      showMessage(adminMessage, error.message, true);
      toggleRecruitment.disabled = false;
    }
  });

  $("application-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    filter = button.dataset.filter;
    renderApplications();
    $("application-filters").querySelector(`[data-filter="${filter}"]`).focus();
  });
  for (const button of document.querySelectorAll("[data-refresh]")) button.addEventListener("click", loadAll);
  $("admin-logout").addEventListener("click", () => showLogin("로그아웃했어요."));
  addEventListener("hashchange", () => showView(true));

  if (sessionStorage.getItem(TOKEN_KEY)) showAdmin();
})();
