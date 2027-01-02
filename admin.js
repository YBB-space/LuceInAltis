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
  const sponsorsMessage = $("sponsors-message");
  const records = $("application-records");
  const accounts = $("admin-accounts");
  const toggleRecruitment = $("toggle-recruitment");
  const roleLabels = { owner: "최고 관리자", manager: "관리자", lead: "팀장" };
  const roleDetails = { owner: "모든 메뉴를 쓸 수 있어요.", manager: "지원서, 모집 상태, 스폰서, 사이트 정보를 관리하고 사이트 관리는 볼 수 있어요.", lead: "지원서를 볼 수 있어요." };
  const VIEWS = ["applications", "sponsors", "info", "site", "me"];
  const genderLabels = { male: "남성", female: "여성", undisclosed: "응답하지 않음" };
  const militaryLabels = { completed: "복무 완료", not_served: "미복무 / 입영 예정", serving: "복무 중", exempt: "면제", prefer_not_to_say: "응답하지 않음" };
  const trackLabels = { avionics: "에비오닉스", airframe: "동체", mission: "미션" };
  const mailLabels = { sent: "보냄", failed: "보내지 못함" };
  const opened = new Set();
  let applications = [];
  let filter = "all";
  let recruitmentOpen = false;
  let sponsorCount = 0;
  let owner = false;
  let manager = false; // 최고 관리자도 포함합니다.

  const format = (value) => Math.round(Number(value) || 0).toLocaleString("ko-KR");
  // D1은 "2027-01-02 15:04:39"처럼 시간대 표시 없이 UTC로 저장합니다.
  const utcDate = (text) => new Date(`${text.replace(" ", "T")}Z`);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function personIcon() {
    const icon = el("span", { className: "person-icon" });
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="17" cy="13" r="4.2"/><path d="M9.5 25.5c.6-4.2 3.6-6.3 7.5-6.3s6.9 2.1 7.5 6.3"/></svg>';
    return icon;
  }

  function showMessage(target, message, error = false) {
    target.textContent = message;
    target.dataset.state = error ? "error" : "";
  }

  function showLogin(message, error = false) {
    sessionStorage.removeItem(TOKEN_KEY);
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    applications = [];
    opened.clear();
    records.replaceChildren();
    adminPanel.hidden = true;
    loginPanel.hidden = false;
    showMessage(loginMessage, message, error);
  }

  function openDialog(dialog) {
    const message = dialog.querySelector(".message");
    dialog.querySelector("form").reset();
    if (message) showMessage(message, "");
    dialog.showModal();
  }

  // 저장이 끝나면 모달을 닫고, 안 되면 모달 안에 이유를 보여 줍니다.
  function onDialogSubmit(id, pending, save) {
    const dialog = $(id);
    const form = dialog.querySelector("form");
    const message = dialog.querySelector(".message");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const buttons = form.querySelectorAll("button");
      for (const button of buttons) button.disabled = true;
      showMessage(message, pending);
      try {
        await save(Object.fromEntries(new FormData(form)));
        form.reset();
        dialog.close();
      } catch (error) {
        showMessage(message, error.message, true);
      } finally {
        for (const button of buttons) button.disabled = false;
      }
    });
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
      throw Object.assign(new Error(result.error || "요청을 처리하지 못했어요. 다시 시도해 주세요."), { status: response.status });
    }
    return result;
  }

  /* 메뉴 */
  function showView(moveFocus = false) {
    const views = VIEWS.filter((view) => manager || !["sponsors", "info", "site"].includes(view));
    const hash = location.hash.slice(1);
    // #mail처럼 사이트 관리 안의 한 부분을 가리키는 주소면 그 자리로 내려갑니다.
    const part = (manager && ["usage", "mail"].includes(hash)) || (owner && ["accounts", "logs"].includes(hash)) ? hash : "";
    const target = part ? "site" : hash;
    const current = views.includes(target) ? target : VIEWS[0];
    for (const view of VIEWS) $(`view-${view}`).hidden = view !== current;
    for (const link of document.querySelectorAll(".menu a")) {
      if (link.hash === `#${current}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (moveFocus && !adminPanel.hidden) {
      scrollTo(0, 0);
      $(`${current}-heading`).focus({ preventScroll: true });
    }
    if (part && !adminPanel.hidden) $(part).scrollIntoView();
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
      ...(manager ? [remove] : []));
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
    $("mail-change").textContent = $("mail-dialog-title").textContent = address ? "메일 바꾸기" : "Gmail 연결";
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
    sponsorCount = sponsors.length;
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
    const actions = el("div", { className: `${sponsor ? "sponsor-actions" : "dialog-foot"} wide` }, save);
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
        $("sponsor-dialog").close();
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
        if (confirm(`${sponsor.name}을(를) 스폰서에서 삭제할까요?`)) send(`join/sponsors/${sponsor.id}`, { method: "DELETE" }, `${sponsor.name} 스폰서를 삭제했어요.`);
      });
      actions.append(remove);
    } else {
      const cancel = el("button", { type: "button", textContent: "취소" });
      cancel.dataset.close = "";
      actions.prepend(cancel);
    }
    return form;
  }

  /* 사이트 정보 */
  const INFO_FIELDS = {
    email: { label: "이메일", type: "email", maxLength: 254 },
    instagram: { label: "인스타그램 아이디", type: "text", maxLength: 100, show: (id) => infoLink(`https://www.instagram.com/${id}/`, `@${id}`) },
    youtube: { label: "유튜브 주소", type: "text", maxLength: 200, show: (url) => infoLink(url, url.replace(/^https:\/\/(www\.)?/, "")) },
    address: { label: "주소 (한국어)", type: "text", maxLength: 100 },
    address_en: { label: "주소 (영어)", type: "text", maxLength: 100 },
  };
  const infoLink = (href, textContent) => el("a", { href, textContent, target: "_blank", rel: "noopener noreferrer" });
  let infoField = "";

  function renderInfo(info) {
    $("info-list").replaceChildren(...Object.entries(INFO_FIELDS).map(([name, { label, type, maxLength, show }]) => {
      const edit = el("button", { type: "button", textContent: "수정" });
      edit.setAttribute("aria-label", `${label} 수정`);
      edit.addEventListener("click", () => {
        infoField = name;
        $("info-dialog-title").textContent = `${label} 바꾸기`;
        $("info-dialog-label").textContent = label;
        Object.assign($("info-dialog").querySelector("input"), { type, maxLength, defaultValue: info[name] });
        openDialog($("info-dialog"));
      });
      return el("div", {}, el("dt", { textContent: label }), el("dd", {}, show ? show(info[name]) : info[name]), edit);
    }));
  }

  /* 사용량 */
  const fileSize = (bytes) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${format(bytes / 1024)} KB`;
  // 하루 무료 한도와 견줘 보는 항목입니다. 저장 공간만 하루가 아니라 전체 한도입니다.
  const METRICS = [
    { key: "requests", label: "서버 요청", limit: 100000, limitText: "100,000회", text: (n) => `${format(n)}회`, now: (c) => c.workers.requests },
    { key: "rows_read", label: "데이터베이스 읽기", limit: 5000000, limitText: "5,000,000행", text: (n) => `${format(n)}행`, now: (c) => c.d1.rows_read },
    { key: "rows_written", label: "데이터베이스 쓰기", limit: 100000, limitText: "100,000행", text: (n) => `${format(n)}행`, now: (c) => c.d1.rows_written },
    { key: "neurons", label: "AI 검색", limit: 10000, limitText: "10,000뉴런", text: (n) => `${format(n)}뉴런`, now: (c) => c.workers_ai.neurons },
    { key: "storage_bytes", label: "데이터베이스 저장 공간", limit: 5 * 1024 ** 3, limitText: "5 GB", total: true, text: fileSize, now: (c) => c.d1.storage_bytes ?? 0 },
  ];
  const shortDay = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;

  // 눈금 맨 위 값을 1, 2, 5로 시작하는 깔끔한 수로 올립니다.
  function niceMax(value, bytes) {
    const unit = bytes ? 1024 ** Math.floor(Math.log(Math.max(value, 1024)) / Math.log(1024)) : 1;
    const scaled = Math.max(value / unit, bytes ? 1 : 4);
    const power = 10 ** Math.floor(Math.log10(scaled));
    return [1, 2, 4, 5, 10].find((step) => step * power >= scaled) * power * unit;
  }
  const tickText = (value, metric) => !value ? "0" : metric.key === "storage_bytes" ? fileSize(value).replace(/\.0+ /, " ") : value >= 10000 ? `${Number((value / 10000).toFixed(1))}만` : format(value);

  function plot(metric, daily) {
    const values = daily.map((item) => item[metric.key]);
    const top = niceMax(Math.max(...values), metric.key === "storage_bytes");
    const peak = values.indexOf(Math.max(...values));
    const node = el("div", { className: "plot", tabIndex: 0 });
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", `최근 14일 ${metric.label}. 가장 많은 날은 ${shortDay(daily[peak].day)}, ${metric.text(values[peak])}. 좌우 화살표로 하루씩 볼 수 있어요.`);
    for (const share of [1, 0.5, 0]) {
      const y = `${(1 - share) * 100}%`;
      const tick = el("span", { className: "tick", textContent: tickText(top * share, metric) });
      tick.style.top = y;
      node.append(tick);
      if (share) {
        const line = el("span", { className: "grid-line" });
        line.style.top = y;
        node.append(line);
      }
    }
    const tip = el("div", { className: "tip", hidden: true });
    const columns = daily.map((item, index) => {
      const bar = el("i");
      bar.style.height = values[index] ? `max(2px, ${(values[index] / top) * 100}%)` : "0";
      const column = el("div", { className: "column" }, bar);
      if (index === daily.length - 1) column.classList.add("today");
      if (index % 4 === 1 || index === daily.length - 1) column.append(el("span", { textContent: index === daily.length - 1 ? "오늘" : shortDay(item.day) }));
      column.addEventListener("pointerenter", () => show(index));
      return column;
    });
    let active = -1;
    function show(index) {
      active = index;
      columns.forEach((column, i) => column.classList.toggle("on", i === index));
      tip.hidden = index < 0;
      if (index < 0) return;
      tip.replaceChildren(el("strong", { textContent: metric.text(values[index]) }), shortDay(daily[index].day));
      tip.style.left = `${Math.min(92, Math.max(6, ((index + 0.5) / daily.length) * 100))}%`;
    }
    node.addEventListener("pointerleave", () => show(-1));
    node.addEventListener("focus", () => { if (active < 0) show(daily.length - 1); });
    node.addEventListener("blur", () => show(-1));
    node.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      show(Math.min(daily.length - 1, Math.max(0, active + step)));
    });
    node.append(...columns, tip);
    return node;
  }

  function usageCard(metric, account) {
    const used = metric.now(account);
    const percent = (used / metric.limit) * 100;
    const bar = el("i");
    bar.style.width = used ? `max(2px, ${Math.min(100, percent)}%)` : "0";
    const meter = el("div", { className: "meter" }, bar);
    meter.dataset.high = String(percent >= 80);
    meter.setAttribute("aria-hidden", "true");
    const share = percent > 0 && percent < 0.1 ? "0.1% 미만" : `${Number(percent.toFixed(1))}%`;
    return el("article", { className: `chart-card${metric.key === "requests" ? " main" : ""}` },
      el("h3", { textContent: metric.total ? metric.label : `오늘 ${metric.label}` }),
      el("p", { className: "value", textContent: metric.text(used) }),
      el("p", { className: "share", textContent: `무료 한도 ${metric.limitText}의 ${share}` }),
      meter,
      ...(account.daily ? [plot(metric, account.daily)] : []));
  }

  function renderUsage(usage) {
    const account = usage.cloudflare;
    const connected = !!account?.available;
    $("usage-notice").hidden = connected;
    for (const id of ["usage-charts", "usage-more", "usage-note"]) $(id).hidden = !connected;
    if (!connected) {
      $("usage-notice").replaceChildren(...(account?.reason === "analytics_token_missing"
        ? [el("h3", { textContent: "아직 연결되지 않았어요" }),
          el("p", {}, "Cloudflare에서 Account Analytics 읽기 권한만 있는 API 토큰을 만들고, altis-parts Worker에 ", el("code", { textContent: "CF_ANALYTICS_TOKEN" }), " Secret으로 등록하면 사용량이 여기에 표시돼요.")]
        : [el("h3", { textContent: "사용량을 불러오지 못했어요" }),
          el("p", { textContent: "잠시 뒤 새로고침해 주세요. 계속 안 되면 등록한 API 토큰의 권한과 만료일을 확인해 주세요." })]));
      return;
    }
    $("usage-charts").replaceChildren(...METRICS.map((metric) => usageCard(metric, account)));

    const { workers, workers_ai: ai, d1, daily } = account;
    const cell = (tag, textContent, scope) => el(tag, { textContent, ...(scope && { scope }) });
    $("usage-table").replaceChildren(...(daily ? [
      el("thead", {}, el("tr", {}, cell("th", "날짜", "col"), ...METRICS.map((metric) => cell("th", metric.label, "col")))),
      el("tbody", {}, ...[...daily].reverse().map((item) => el("tr", {}, cell("th", shortDay(item.day), "row"), ...METRICS.map((metric) => cell("td", metric.text(item[metric.key])))))),
    ] : []));
    const fact = (label, value) => el("div", {}, el("dt", { textContent: label }), el("dd", { textContent: value }));
    $("usage-facts").replaceChildren(
      fact("오늘 서버 오류", `${format(workers.errors)}회`),
      fact("처리 시간(상위 1%)", `${format(workers.cpu_time_p99_ms)} ms`),
      fact("이번 달 읽기", `${format(d1.month_rows_read)}행`),
      fact("이번 달 쓰기", `${format(d1.month_rows_written)}행`),
      fact("오늘 AI 호출", `${format(ai.requests)}회`),
      fact("AI 검색을 멈추는 기준", `하루 ${format(usage.ai.max)}뉴런`));
    $("usage-note").textContent = `${daily ? "" : "최근 14일 기록은 불러오지 못했어요. "}Cloudflare 계정 전체 수치이고, 하루는 한국 시간 오전 9시에 시작해요. ${new Date(account.fetched_at).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })}에 모은 값이라 실제보다 조금 늦을 수 있어요.`;
  }

  /* 관리자 계정 */
  function renderAdmins(adminList) {
    accounts.replaceChildren(...adminList.map((item) => {
      const created = item.created_at ? `${utcDate(item.created_at).toLocaleDateString("ko-KR")} 추가` : "";
      const row = el("div", { className: "account-row" },
        el("div", { className: "person" }, personIcon(), el("div", {}, item.username, el("small", { textContent: [item.current ? `${roleLabels[item.role]} · 현재 로그인한 계정` : "", created].filter(Boolean).join(" · ") }))));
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

  /* 초대 */
  function showInviteLink({ username, token }) {
    $("link-title").textContent = `${username} 님 초대 링크`;
    $("invite-link").value = `${location.origin}${location.pathname}#invite=${token}`;
    showMessage($("link-message"), "");
    $("link-dialog").showModal();
  }

  function renderInvites(invites) {
    $("invites").hidden = !invites.length;
    $("admin-invites").replaceChildren(...invites.map((invite) => {
      const run = (button, work) => async () => {
        button.disabled = true;
        try {
          await work();
          renderInvites(await api("join/invites"));
        } catch (error) {
          showMessage(accountsMessage, error.message, true);
          button.disabled = false;
        }
      };
      const renew = el("button", { type: "button", textContent: "새 링크" });
      renew.setAttribute("aria-label", `${invite.username} 님 새 초대 링크 만들기`);
      renew.addEventListener("click", run(renew, async () => showInviteLink(await api(`join/invites/${invite.id}`, { method: "PUT" }))));
      const cancel = el("button", { type: "button", className: "danger", textContent: "초대 취소" });
      cancel.setAttribute("aria-label", `${invite.username} 님 초대 취소`);
      cancel.addEventListener("click", run(cancel, async () => {
        await api(`join/invites/${invite.id}`, { method: "DELETE" });
        showMessage(accountsMessage, `${invite.username} 님 초대를 취소했어요. 보낸 링크는 이제 쓸 수 없어요.`);
      }));
      const until = utcDate(invite.expires_at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
      return el("div", { className: "account-row" },
        el("div", { className: "person" }, personIcon(), el("div", {}, invite.username, el("small", { textContent: `${roleLabels[invite.role]} · ${invite.expired ? "링크 기한이 지났어요" : `${until}까지 가입 가능`}` }))),
        el("div", { className: "account-tools" }, renew, cancel));
    }));
  }

  // 초대 링크로 들어오면 로그인 화면 대신 환영 화면을 보여 줍니다. 토큰은 #뒤에 있어서 서버 접속 기록에 남지 않습니다.
  async function showInvite(token) {
    const form = $("invite-form");
    loginPanel.hidden = true;
    $("invite-panel").hidden = false;
    try {
      const invite = await api("invite", { method: "POST", body: JSON.stringify({ token }) });
      $("invite-title").textContent = `${invite.username} 님, 환영합니다!`;
      $("invite-from").textContent = `${invite.inviter} 님께서 ALTIS 운영자 페이지에 초대하셨습니다.`;
      $("invite-role").textContent = `${roleLabels[invite.role]} 권한으로 ${roleDetails[invite.role]}`;
      form.elements.username.value = invite.username;
      $("invite-start").hidden = false;
    } catch (error) {
      $("invite-title").textContent = "초대를 열 수 없어요";
      $("invite-from").textContent = error.message;
      return;
    }
    $("invite-start").addEventListener("click", () => {
      $("invite-start").hidden = true;
      form.hidden = false;
      form.elements.password.focus();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const message = $("invite-message");
      const button = form.querySelector("button");
      const password = form.elements.password.value;
      if (password !== form.elements.again.value) return showMessage(message, "비밀번호 두 칸이 서로 달라요.", true);
      button.disabled = true;
      showMessage(message, "가입하고 있어요.");
      try {
        const result = await api("invite/accept", { method: "POST", body: JSON.stringify({ token, password }) });
        sessionStorage.setItem(TOKEN_KEY, result.token);
        history.replaceState(null, "", location.pathname);
        form.reset();
        $("invite-panel").hidden = true;
        loginPanel.hidden = false;
        await showAdmin();
      } catch (error) {
        showMessage(message, error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  /* 변경 로그 */
  function logRow(log) {
    const date = utcDate(log.created_at);
    const time = el("time", { dateTime: date.toISOString(), textContent: date.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) });
    const row = el("li", {}, time,
      el("div", { className: "name" }, log.username, " ", el("small", { textContent: roleLabels[log.role] })),
      el("span", { className: "area", textContent: log.area }),
      el("p", { textContent: log.detail }));
    if (log.undone) row.append(el("small", { textContent: "되돌림" }));
    else if (log.undoable) {
      const button = el("button", { type: "button", className: "undo", textContent: "되돌리기" });
      button.addEventListener("click", () => previewUndo(log.id, button));
      row.append(button);
    }
    return row;
  }

  const postLogs = (path, body) => api(path, { method: "POST", body: JSON.stringify({ ticket: logTicket, ...body }) });

  // 비밀번호를 확인한 지 오래됐으면(403) 비밀번호 입력으로 돌아갑니다.
  function showLogError(error) {
    if (error.status !== 403) return showMessage($("logs-message"), error.message, true);
    $("undo-dialog").close();
    lockLogs();
    showMessage($("logs-form").querySelector(".message"), error.message, true);
    $("logs-form").elements.password.focus();
  }

  // 지금 값이 어떻게 바뀌는지 먼저 보여 주고, 그 내용 그대로일 때만 되돌립니다.
  async function previewUndo(id, button) {
    button.disabled = true;
    showMessage($("logs-message"), "");
    try {
      const { text, stale } = await postLogs("join/logs/undo", { id });
      const dialog = $("undo-dialog");
      dialog.dataset.log = id;
      $("undo-text").textContent = text;
      $("undo-stale").hidden = !stale;
      openDialog(dialog);
    } catch (error) {
      showLogError(error);
    }
    button.disabled = false;
  }

  function renderLogs({ logs, more }, older = false) {
    const rows = logs.map(logRow);
    if (older) $("log-list").append(...rows);
    else $("log-list").replaceChildren(...(rows.length ? rows : [el("li", { className: "empty", textContent: "아직 바꾼 내용이 없어요." })]));
    $("logs-more").hidden = !more;
    if (logs.length) $("logs-more").dataset.before = logs.at(-1).id;
  }

  // 비밀번호를 확인하면 모달이 커지면서 로그가 나옵니다. 닫으면 내용을 지우고 다음에 다시 묻습니다.
  let logTicket = "";
  function lockLogs() {
    logTicket = "";
    $("log-list").replaceChildren();
    $("logs-view").hidden = true;
    $("logs-form").hidden = false;
    $("logs-form").reset();
    $("logs-dialog").classList.remove("large");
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
    for (const target of [adminMessage, mailMessage, sponsorsMessage, $("info-message"), usageMessage, accountsMessage]) showMessage(target, "");
    for (const button of buttons) button.disabled = true;
    await Promise.all([
      load("applications", (list) => { applications = list; renderApplications(); }, adminMessage),
      load("recruitment", (result) => renderRecruitment(result.open), adminMessage),
      ...(manager ? [
        load("sponsors", renderSponsors, sponsorsMessage),
        load("site-info", renderInfo, $("info-message")),
        load("join/mail", renderMail, mailMessage),
        load("join/usage", renderUsage, usageMessage),
      ] : []),
      ...(owner ? [load("join/admins", renderAdmins, accountsMessage), load("join/invites", renderInvites, accountsMessage)] : []),
    ]);
    for (const button of buttons) button.disabled = false;
  }

  function renderMe(me) {
    $("current-admin").hidden = false;
    $("current-admin").replaceChildren(personIcon(), el("div", {}, me.username, el("small", { textContent: roleLabels[me.role] })));
    $("me-icon").replaceChildren(personIcon());
    $("me-name").textContent = me.username;
    $("me-role").textContent = `${roleLabels[me.role]} 권한으로 ${roleDetails[me.role]}`;
    $("username-dialog").querySelector("input").defaultValue = me.username;
  }

  // 계정마다 처음 로그인했을 때 한 번만 보여 줍니다.
  function showWelcome(me) {
    const guide = [
      ["지원서", manager ? "지원서를 팀별로 보고, 모집을 열거나 닫을 수 있어요." : "들어온 지원서를 팀별로 볼 수 있어요."],
      manager && ["스폰서", "로고와 회사 이름, 웹사이트, 순서를 바꿀 수 있어요."],
      manager && ["사이트 정보", "사이트에 나오는 이메일, 인스타그램, 유튜브, 주소를 바꿀 수 있어요."],
      manager && ["사이트 관리", owner ? "사용량을 보고, 확인 메일과 관리자 계정을 관리할 수 있어요." : "사용량과 확인 메일 연결 상태를 볼 수 있어요."],
      ["마이페이지", "내 아이디와 비밀번호를 바꿀 수 있어요."],
    ].filter(Boolean);
    $("welcome-title").textContent = `${me.username}님, 반가워요!`;
    $("welcome-intro").textContent = `ALTIS 운영자 페이지예요. ${roleLabels[me.role]} 권한으로 이런 일을 할 수 있어요.`;
    $("welcome-guide").replaceChildren(...guide.map(([name, text]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: text }))));
    $("welcome-log").textContent = `여럿이 함께 쓰는 곳이라, 누가 무엇을 바꿨는지는 모두 로그로 남아요. 혹시 실수하더라도 무엇이 바뀌었는지 찾을 수 있으니 편하게 써 주세요. ${owner ? "로그는 사이트 관리 맨 아래에 있어요." : "로그는 최고 관리자만 볼 수 있어요."}`;
    $("welcome-dialog").showModal();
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
    manager = owner || me.role === "manager";
    for (const node of document.querySelectorAll("[data-owner]")) node.hidden = !owner;
    for (const node of document.querySelectorAll("[data-manager]")) node.hidden = !manager;
    renderMe(me);
    showMessage($("me-message"), "");
    loginPanel.hidden = true;
    adminPanel.hidden = false;
    showView();
    if (me.first) showWelcome(me);
    // 차트가 그려지면 아래 내용이 밀리므로 주소가 가리키는 자리를 다시 맞춥니다.
    loadAll().then(() => showView());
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

  onDialogSubmit("account-dialog", "계정을 추가하고 있어요.", async (values) => {
    const created = await api("join/admins", { method: "POST", body: JSON.stringify(values) });
    await load("join/admins", renderAdmins, accountsMessage);
    showMessage(accountsMessage, `${created.username} 계정을 ${roleLabels[created.role]} 권한으로 추가했어요.`);
  });

  onDialogSubmit("invite-dialog", "링크를 만들고 있어요.", async (values) => {
    const invite = await api("join/invites", { method: "POST", body: JSON.stringify(values) });
    await load("join/invites", renderInvites, accountsMessage);
    showInviteLink(invite);
  });
  $("invite-link").addEventListener("focus", (event) => event.currentTarget.select());
  $("link-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("invite-link").value);
      showMessage($("link-message"), "복사했어요. 카카오톡이나 문자로 보내 주세요.");
    } catch {
      $("invite-link").focus();
      showMessage($("link-message"), "자동으로 복사하지 못했어요. 선택된 링크를 직접 복사해 주세요.", true);
    }
  });

  onDialogSubmit("username-dialog", "저장하고 있어요.", async (values) => {
    const me = await api("join/me", { method: "PUT", body: JSON.stringify(values) });
    renderMe(me);
    showMessage($("me-message"), `아이디를 바꿨어요. 다음 로그인부터 ${me.username} 아이디를 쓰면 돼요.`);
    if (owner) await load("join/admins", renderAdmins, accountsMessage);
  });

  onDialogSubmit("password-dialog", "저장하고 있어요.", async ({ current, password, again }) => {
    if (password !== again) throw new Error("새 비밀번호 두 칸이 서로 달라요.");
    const { token } = await api("join/me/password", { method: "PUT", body: JSON.stringify({ current, password }) });
    sessionStorage.setItem(TOKEN_KEY, token);
    showMessage($("me-message"), "비밀번호를 바꿨어요. 다음 로그인부터 새 비밀번호를 쓰면 돼요.");
  });

  onDialogSubmit("info-dialog", "저장하고 있어요.", async ({ value }) => {
    renderInfo(await api("join/site-info", { method: "PUT", body: JSON.stringify({ [infoField]: value }) }));
    showMessage($("info-message"), `${INFO_FIELDS[infoField].label} 항목을 저장했어요. 사이트에는 바로 나와요.`);
  });

  onDialogSubmit("mail-dialog", "시험 메일을 보내고 있어요.", async (values) => {
    const result = await api("join/mail", { method: "PUT", body: JSON.stringify(values) });
    renderMail(result);
    showMessage(mailMessage, `연결했어요. ${result.address} 받은편지함에서 시험 메일을 확인해 주세요.`);
  });

  // 저장하지 못해도 다음 로그인에 한 번 더 뜰 뿐이라 따로 알리지 않습니다.
  $("welcome-dialog").addEventListener("close", () => {
    if (!adminPanel.hidden) api("join/me/welcome", { method: "PUT" }).catch(() => {});
  });

  const describeRole = (select) => { select.form.querySelector("[data-role-note]").textContent = roleDetails[select.value]; };
  const roleSelects = [$("account-dialog"), $("invite-dialog")].map((dialog) => dialog.querySelector("select"));
  for (const select of roleSelects) select.addEventListener("change", () => describeRole(select));

  for (const button of document.querySelectorAll("[data-dialog]")) button.addEventListener("click", () => {
    openDialog($(button.dataset.dialog));
    roleSelects.forEach(describeRole);
  });
  $("logs-more").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    showMessage($("logs-message"), "");
    try {
      renderLogs(await postLogs("join/logs", { before: button.dataset.before }), true);
    } catch (error) {
      showLogError(error);
    }
    button.disabled = false;
  });
  $("logs-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".message");
    const buttons = form.querySelectorAll("button");
    for (const button of buttons) button.disabled = true;
    showMessage(message, "확인하고 있어요.");
    try {
      const page = await api("join/logs", { method: "POST", body: JSON.stringify({ password: form.elements.password.value }) });
      logTicket = page.ticket;
      renderLogs(page);
      form.reset();
      form.hidden = true;
      showMessage($("logs-message"), "");
      $("logs-view").hidden = false;
      $("logs-dialog").classList.add("large");
      $("logs-title").focus();
    } catch (error) {
      showMessage(message, error.message, true);
      form.elements.password.select();
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  });
  $("logs-dialog").addEventListener("close", lockLogs);
  $("undo-dialog").querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const dialog = $("undo-dialog");
    const message = dialog.querySelector(".message");
    const buttons = dialog.querySelectorAll("button");
    for (const button of buttons) button.disabled = true;
    showMessage(message, "되돌리고 있어요.");
    try {
      renderLogs(await postLogs("join/logs/undo", { id: dialog.dataset.log, seen: $("undo-text").textContent }));
      dialog.close();
      showMessage($("logs-message"), "되돌렸어요.");
      document.querySelector(".log-scroll").scrollTop = 0;
      loadAll();
    } catch (error) {
      if (error.status === 403) showLogError(error);
      else showMessage(message, error.message, true);
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  });
  $("sponsor-add").addEventListener("click", () => {
    $("sponsor-create").replaceChildren(sponsorForm(null, sponsorCount + 1, sponsorCount + 1));
    $("sponsor-dialog").showModal();
  });
  document.addEventListener("click", (event) => event.target.closest("[data-close]")?.closest("dialog").close());
  // 저장하는 동안에는 Esc로 닫히지 않게 해서 결과를 놓치지 않습니다.
  for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("cancel", (event) => {
    if (dialog.querySelector("[data-close]:disabled")) event.preventDefault();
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
  const inviteToken = () => /^#invite=([0-9a-f]{64})$/.exec(location.hash)?.[1];
  addEventListener("hashchange", () => inviteToken() ? location.reload() : showView(true));

  if (inviteToken()) showInvite(inviteToken());
  else if (sessionStorage.getItem(TOKEN_KEY)) showAdmin();
})();
