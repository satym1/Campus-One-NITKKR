let currentUser = null;
let activeTab = "notices";
let noticeFilter = "All";
let noticeSearch = "";
let marketFilter = "All";
let marketSearch = "";
let communityFilter = "All";
let communitySearch = "";
let adminSubTab = "notices";

let cache = {
  notices: [],
  marketplace: [],
  community: [],
  collegeInfo: null,
  adminOverview: null
};

const TOKEN_KEY = "campus_one_token";
const API_BASE = window.location.protocol === "file:" ? "http://127.0.0.1:8080" : "";
let googleClientId = "";

async function api(url, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const res = await fetch(API_BASE + url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(msg) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function openModal(title, html) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = html;
  document.getElementById("modal-backdrop").hidden = false;
}

function closeModal() {
  document.getElementById("modal-backdrop").hidden = true;
}

function setHero(eyebrow, title, desc, actionsHtml = "") {
  document.getElementById("hero-eyebrow").textContent = eyebrow;
  document.getElementById("hero-title").textContent = title;
  document.getElementById("hero-desc").textContent = desc;
  document.getElementById("hero-actions").innerHTML = actionsHtml;
}

let eventSource = null;
let notifications = [];
let unreadNotifs = 0;

function updateNotifUI() {
  const btn = document.getElementById("btn-notifications");
  const badge = document.getElementById("notif-badge");
  if (!btn || !badge) return;
  btn.hidden = !currentUser;
  if (unreadNotifs > 0) {
    badge.hidden = false;
    badge.textContent = unreadNotifs > 9 ? "9+" : String(unreadNotifs);
  } else {
    badge.hidden = true;
  }
}

function disconnectNotifications() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  notifications = [];
  unreadNotifs = 0;
  updateNotifUI();
}

function connectNotifications() {
  if (!currentUser) return disconnectNotifications();
  if (eventSource) eventSource.close();
  const token = localStorage.getItem(TOKEN_KEY) || "";
  const url = `${API_BASE}/api/events${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  eventSource = new EventSource(url, { withCredentials: true });
  eventSource.onmessage = (e) => {
    try {
      const ev = JSON.parse(e.data);
      if (ev.type === "profile" && ev.userId !== currentUser?.id) return;
      const labelMap = {
        notice: "📢 New Notice",
        marketplace: "🛍️ Marketplace",
        community: "💬 Community",
        comment: "💬 New Comment",
        profile: "🎓 Profile Updated"
      };
      const label = labelMap[ev.type] || "🔔 Update";
      notifications.unshift({ ...ev, label });
      if (notifications.length > 25) notifications.pop();
      unreadNotifs++;
      updateNotifUI();
      showToast(`${label}: ${ev.title}`);

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`Campus One · ${label}`, { body: ev.title });
      }

      if (ev.tab && activeTab === ev.tab) {
        render();
      }
    } catch {}
  };
}

function openNotificationsModal() {
  unreadNotifs = 0;
  updateNotifUI();
  const canDesktop = "Notification" in window && Notification.permission !== "granted";
  openModal(
    "Live Campus Notifications",
    `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:1rem;flex-wrap:wrap;">
        <span style="font-size:0.8rem;color:var(--text-subtle);">Real-time stream connected</span>
        <div style="display:flex;gap:0.5rem;">
          ${canDesktop ? `<button class="btn btn-outline btn-sm" id="btn-enable-desktop-notif">Enable Desktop Alerts</button>` : ""}
          ${notifications.length ? `<button class="btn btn-ghost btn-sm" id="btn-clear-notifs">Clear All</button>` : ""}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:0.6rem;">
        ${
          notifications.length === 0
            ? `<div class="empty-state" style="padding:2rem 1rem;">No new notifications yet. Live updates for notices, community posts, and profile changes will appear here instantly.</div>`
            : notifications
                .map(
                  (n, idx) => `
                    <div class="card card-interactive" style="padding:0.85rem 1rem;" data-notif-idx="${idx}">
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;">
                        <span class="badge badge-accent">${escapeHtml(n.label)}</span>
                        <span style="font-size:0.74rem;color:var(--text-subtle);">${escapeHtml(n.time || "")}</span>
                      </div>
                      <div style="font-size:0.88rem;font-weight:600;color:#fff;">${escapeHtml(n.title)}</div>
                    </div>
                  `
                )
                .join("")
        }
      </div>
    `
  );

  document.getElementById("btn-enable-desktop-notif")?.addEventListener("click", async () => {
    const perm = await Notification.requestPermission();
    showToast(perm === "granted" ? "Desktop notifications enabled!" : "Desktop notifications blocked.");
    openNotificationsModal();
  });

  document.getElementById("btn-clear-notifs")?.addEventListener("click", () => {
    notifications = [];
    openNotificationsModal();
  });

  document.querySelectorAll("[data-notif-idx]").forEach((el) => {
    el.addEventListener("click", () => {
      const n = notifications[Number(el.dataset.notifIdx)];
      closeModal();
      if (n?.tab) switchTab(n.tab);
    });
  });
}

function syncRoleUI() {
  const navProfile = document.getElementById("nav-profile");
  const navAdmin = document.getElementById("nav-admin");
  if (!currentUser) {
    if (navProfile) navProfile.hidden = true;
    if (navAdmin) navAdmin.hidden = true;
    if (activeTab === "admin" || activeTab === "profile") activeTab = "notices";
  } else if (currentUser.role === "admin") {
    if (navProfile) navProfile.hidden = true;
    if (navAdmin) navAdmin.hidden = false;
    if (activeTab === "profile") activeTab = "admin";
  } else {
    if (navProfile) navProfile.hidden = false;
    if (navAdmin) navAdmin.hidden = true;
    if (activeTab === "admin") activeTab = "notices";
  }
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === activeTab);
  });
}

function renderAuthSlot() {
  syncRoleUI();
  updateNotifUI();
  if (currentUser && !eventSource) connectNotifications();
  if (!currentUser && eventSource) disconnectNotifications();
  const slot = document.getElementById("auth-slot");
  if (!slot) return;
  if (!currentUser) {
    slot.innerHTML = `<button class="btn btn-primary btn-sm" id="btn-open-auth">Sign In / Register</button>`;
    document.getElementById("btn-open-auth")?.addEventListener("click", () => openAuthModal("login"));
    return;
  }
  const isAdmin = currentUser.role === "admin";
  const initials = currentUser.name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  slot.innerHTML = `
    <div style="display:flex;align-items:center;gap:0.5rem;">
      <div class="user-chip" id="btn-user-profile" role="button" tabindex="0" style="cursor:pointer;" title="${isAdmin ? "Open Admin Panel" : "View Profile"} · ${escapeHtml(currentUser.email)}">
        <div class="avatar">${escapeHtml(initials)}</div>
        <div class="user-meta">
          <span class="user-name">${escapeHtml(currentUser.name)}</span>
          <span class="user-roll">${isAdmin ? "Administrator · All Rights" : `${escapeHtml(currentUser.roll_no)} · ${escapeHtml(currentUser.branch)}`}</span>
        </div>
      </div>
      <button class="btn btn-outline btn-sm" id="btn-logout">Logout</button>
    </div>
  `;
  document.getElementById("btn-user-profile")?.addEventListener("click", () => switchTab(isAdmin ? "admin" : "profile"));
  document.getElementById("btn-logout")?.addEventListener("click", async () => {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    localStorage.removeItem(TOKEN_KEY);
    currentUser = null;
    cache.adminOverview = null;
    showToast("Signed out.");
    renderAuthSlot();
    render();
  });
}

function updateBadges() {
  const noticeBadge = document.getElementById("badge-notices");
  noticeBadge.textContent = cache.notices.length;

  const adminBadge = document.getElementById("badge-admin");
  if (cache.adminOverview) {
    const pendingCount = cache.adminOverview.marketplace.filter((m) => !m.approved).length;
    if (pendingCount > 0) {
      adminBadge.hidden = false;
      adminBadge.textContent = pendingCount;
    } else {
      adminBadge.hidden = true;
    }
  } else {
    adminBadge.hidden = true;
  }
}

/* ==================== AUTH MODAL ==================== */
function openAuthModal(mode = "login", prefillEmail = "", infoMsg = "") {
  const isRegister = mode === "register";
  openModal(
    isRegister ? "Create NIT KKR Account" : "Sign In to Campus One",
    `
      <div style="display:flex;gap:0.5rem;margin-bottom:1rem;">
        <button class="pill ${!isRegister ? "active" : ""}" id="auth-tab-login" type="button">Sign In</button>
        <button class="pill ${isRegister ? "active" : ""}" id="auth-tab-register" type="button">Create Account</button>
      </div>
      ${
        infoMsg
          ? `<div style="background:var(--accent-soft);color:var(--accent-hover);padding:0.65rem 0.85rem;border-radius:8px;font-size:0.83rem;font-weight:600;margin-bottom:0.9rem;">${escapeHtml(infoMsg)}</div>`
          : `<p style="font-size:0.82rem;color:var(--text-subtle);margin-bottom:0.9rem;">Only <strong>@nitkkr.ac.in</strong> institutional email addresses are permitted.</p>`
      }
      <div id="auth-error" style="display:none;background:var(--danger-soft);color:#991b1b;padding:0.6rem 0.8rem;border-radius:8px;font-size:0.82rem;font-weight:600;margin-bottom:0.85rem;"></div>

      <div id="google-auth-wrap" style="margin-bottom:1rem;">
        <div id="google-btn-container" style="display:flex;justify-content:center;"></div>
        ${
          !googleClientId
            ? `<button type="button" class="btn btn-outline" id="btn-google-unconfigured" style="width:100%;">
                <svg width="16" height="16" viewBox="0 0 24 24"><path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.2 8.9 5 12 5z"/><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"/><path fill="#FBBC05" d="M5.3 14.7c-.2-.8-.4-1.7-.4-2.7s.2-1.9.4-2.7L1.6 6.4C.6 8.4 0 10.6 0 12s.6 3.6 1.6 5.6l3.7-2.9z"/><path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.9C3.5 20.4 7.4 23 12 23z"/></svg>
                Continue with Google (@nitkkr.ac.in)
              </button>`
            : ""
        }
        <div style="display:flex;align-items:center;gap:0.75rem;margin-top:0.85rem;color:var(--text-subtle);font-size:0.74rem;">
          <span style="flex:1;height:1px;background:var(--border);"></span>
          <span>OR WITH EMAIL</span>
          <span style="flex:1;height:1px;background:var(--border);"></span>
        </div>
      </div>

      ${
        isRegister
          ? `
            <form id="register-form">
              <div class="form-group">
                <label>Full Name</label>
                <input class="form-control" name="name" required placeholder="e.g., Satyam Kumar" />
              </div>
              <div class="form-group">
                <label>NIT KKR Email (@nitkkr.ac.in)</label>
                <input class="form-control" type="email" name="email" required value="${escapeHtml(prefillEmail)}" placeholder="12310204@nitkkr.ac.in" />
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>Roll Number</label>
                  <input class="form-control" name="roll_no" required placeholder="12310204" />
                </div>
                <div class="form-group">
                  <label>Branch</label>
                  <select class="form-control" name="branch">
                    <option>CSE</option><option>IT</option><option>ECE</option>
                    <option>EE</option><option>ME</option><option>CE</option>
                    <option>PIE</option><option>AIML</option><option>MCA</option><option>MBA</option>
                  </select>
                </div>
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>Hostel / Bhawan</label>
                  <input class="form-control" name="hostel" required placeholder="H-10 (Vishwakarma)" />
                </div>
                <div class="form-group">
                  <label>Strong Password</label>
                  <input class="form-control" type="password" name="password" id="reg-password" minlength="8" required placeholder="Min 8 chars, A-Z, a-z, 0-9, !@#$" />
                </div>
              </div>
              <div id="pw-rules" style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.9rem;font-size:0.74rem;">
                <span class="badge badge-muted" data-pw-rule="len">8+ chars</span>
                <span class="badge badge-muted" data-pw-rule="upper">1 Uppercase</span>
                <span class="badge badge-muted" data-pw-rule="lower">1 Lowercase</span>
                <span class="badge badge-muted" data-pw-rule="num">1 Number</span>
                <span class="badge badge-muted" data-pw-rule="spec">1 Special (!@#$)</span>
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;">Create NIT KKR Account</button>
            </form>
          `
          : `
            <form id="login-form">
              <div style="background:var(--navy-soft);padding:0.65rem 0.85rem;border-radius:8px;font-size:0.78rem;color:var(--text-muted);margin-bottom:0.85rem;line-height:1.5;">
                <div><strong style="color:#fff;">Student:</strong> 12310204@nitkkr.ac.in · <strong style="color:#fff;">Pass:</strong> Student@2026</div>
                <div><strong style="color:#fff;">Admin:</strong> admin@nitkkr.ac.in · <strong style="color:#fff;">Pass:</strong> Nitkkr@2026</div>
              </div>
              <div class="form-group">
                <label>NIT KKR Email (@nitkkr.ac.in)</label>
                <input class="form-control" type="email" name="email" required value="${escapeHtml(prefillEmail)}" placeholder="rollno@nitkkr.ac.in" />
              </div>
              <div class="form-group">
                <label>Password</label>
                <input class="form-control" type="password" name="password" required placeholder="••••••" />
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;">Sign In</button>
            </form>
          `
      }
    `
  );

  document.getElementById("auth-tab-login")?.addEventListener("click", () => openAuthModal("login"));
  document.getElementById("auth-tab-register")?.addEventListener("click", () => openAuthModal("register"));

  const showErr = (msg) => {
    const el = document.getElementById("auth-error");
    if (el) {
      el.style.display = "block";
      el.textContent = msg;
    }
  };

  if (googleClientId && window.google?.accounts?.id) {
    google.accounts.id.initialize({
      client_id: googleClientId,
      hd: "nitkkr.ac.in",
      callback: async (response) => {
        try {
          const res = await api("/api/auth/google", {
            method: "POST",
            body: JSON.stringify({ credential: response.credential })
          });
          if (res.token) localStorage.setItem(TOKEN_KEY, res.token);
          currentUser = res.user;
          closeModal();
          renderAuthSlot();
          showToast(`Signed in with Google as ${currentUser.name}!`);
          render();
        } catch (err) {
          showErr(err.message);
        }
      }
    });
    const container = document.getElementById("google-btn-container");
    if (container) {
      google.accounts.id.renderButton(container, { theme: "filled_black", size: "large", width: 340, shape: "pill" });
    }
  } else {
    document.getElementById("btn-google-unconfigured")?.addEventListener("click", () => {
      showErr("Google OAuth Client ID is not configured yet. Sign in as Admin and set your Google Client ID under Marketplace & Settings (or set GOOGLE_CLIENT_ID env var).");
    });
  }

  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    if (!email.toLowerCase().endsWith("@nitkkr.ac.in")) {
      return showErr("Only @nitkkr.ac.in email addresses are allowed.");
    }
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      if (res.token) localStorage.setItem(TOKEN_KEY, res.token);
      currentUser = res.user;
      closeModal();
      renderAuthSlot();
      showToast(`Welcome back, ${currentUser.name}!`);
      render();
    } catch (err) {
      if (err.status === 401 && err.message.includes("Account not found")) {
        openAuthModal("register", email, "No account found for this @nitkkr.ac.in email. Please create your account first.");
      } else {
        showErr(err.message);
      }
    }
  });

  document.getElementById("reg-password")?.addEventListener("input", (e) => {
    const pw = e.target.value;
    const checks = {
      len: pw.length >= 8,
      upper: /[A-Z]/.test(pw),
      lower: /[a-z]/.test(pw),
      num: /[0-9]/.test(pw),
      spec: /[^A-Za-z0-9]/.test(pw)
    };
    Object.entries(checks).forEach(([k, ok]) => {
      const el = document.querySelector(`[data-pw-rule="${k}"]`);
      if (!el) return;
      el.className = `badge ${ok ? "badge-success" : "badge-muted"}`;
    });
  });

  document.getElementById("register-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (!String(payload.email || "").toLowerCase().endsWith("@nitkkr.ac.in")) {
      return showErr("Only @nitkkr.ac.in email addresses are allowed.");
    }
    const pw = String(payload.password || "");
    if (pw.length < 8 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
      return showErr("Password must be at least 8 characters with 1 uppercase, 1 lowercase, 1 number, and 1 special character.");
    }
    try {
      const res = await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      if (res.token) localStorage.setItem(TOKEN_KEY, res.token);
      currentUser = res.user;
      closeModal();
      renderAuthSlot();
      showToast(`Account created! Welcome, ${currentUser.name}.`);
      render();
    } catch (err) {
      showErr(err.message);
    }
  });
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  render();
}

function renderAuthGate(sectionName) {
  setHero(
    "NIT KKR Verified Access",
    `${sectionName} — Sign In Required`,
    "Only verified NIT Kurukshetra students and staff (@nitkkr.ac.in) can view Notices, Marketplace, and Community. College Info is open to everyone.",
    `<button class="btn btn-accent" id="gate-view-info">View College Info</button>`
  );
  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="card" style="max-width:480px;margin:1.5rem auto;text-align:center;padding:2rem 1.5rem;">
      <div style="font-size:2.4rem;margin-bottom:0.5rem;">🔐</div>
      <h3 style="color:var(--navy);margin-bottom:0.4rem;">Sign in with your @nitkkr.ac.in account</h3>
      <p style="font-size:0.88rem;color:var(--text-muted);margin-bottom:1.25rem;">
        Please sign in or create an account with your official <strong>@nitkkr.ac.in</strong> email to access <strong>${escapeHtml(sectionName)}</strong>.
      </p>
      <div style="display:flex;gap:0.65rem;justify-content:center;flex-wrap:wrap;">
        <button class="btn btn-primary" id="gate-signin">Sign In</button>
        <button class="btn btn-outline" id="gate-register">Create Account</button>
      </div>
    </div>
  `;
  document.getElementById("gate-signin")?.addEventListener("click", () => openAuthModal("login"));
  document.getElementById("gate-register")?.addEventListener("click", () => openAuthModal("register"));
  document.getElementById("gate-view-info")?.addEventListener("click", () => switchTab("college-info"));
}

/* ==================== NOTICES ==================== */
async function renderNotices() {
  if (!currentUser) return renderAuthGate("Notices");
  setHero(
    "Official NIT KKR Circulars",
    "Notices & Announcements",
    "Verified circulars from Dean (Academic), Chief Warden, Examination Cell, T&P Cell, and Student Societies.",
    currentUser.role === "admin" ? `<button class="btn btn-accent" id="btn-go-admin-notice">+ Publish via Admin</button>` : ""
  );

  const data = await api("/api/notices");
  cache.notices = data.notices;
  updateBadges();

  const categories = ["All", "Exams", "Placements", "Hostel", "Academic", "Clubs & Events"];
  const filtered = cache.notices
    .filter((n) => noticeFilter === "All" || n.category === noticeFilter)
    .filter((n) => {
      if (!noticeSearch.trim()) return true;
      const q = noticeSearch.toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.issuer.toLowerCase().includes(q)
      );
    });

  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="toolbar">
      <div class="filter-pills">
        ${categories
          .map(
            (cat) =>
              `<button class="pill ${noticeFilter === cat ? "active" : ""}" data-notice-cat="${cat}">${cat}</button>`
          )
          .join("")}
      </div>
      <div class="search-box">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="notice-search" placeholder="Search notices, issuers..." value="${escapeHtml(noticeSearch)}" />
      </div>
    </div>
    <div class="notice-list">
      ${
        filtered.length === 0
          ? `<div class="empty-state">No notices match your current filter.</div>`
          : filtered
              .map((n) => {
                const prioBadge =
                  n.priority === "Urgent"
                    ? `<span class="badge badge-danger">Urgent</span>`
                    : n.priority === "Important"
                    ? `<span class="badge badge-accent">Important</span>`
                    : `<span class="badge badge-info">Info</span>`;
                return `
                  <article class="card card-interactive ${n.pinned ? "card-pinned" : ""}" data-notice-id="${n.id}">
                    <div class="notice-header">
                      <div class="notice-badges">
                        ${n.pinned ? `<span class="badge badge-accent">📌 Pinned</span>` : ""}
                        ${prioBadge}
                        <span class="badge badge-navy">${escapeHtml(n.category)}</span>
                      </div>
                      <span class="notice-date">${escapeHtml(n.date)}</span>
                    </div>
                    <h3 class="notice-title">${escapeHtml(n.title)}</h3>
                    <p class="notice-summary">${escapeHtml(n.summary)}</p>
                    <div class="notice-footer">
                      <span>Issued by: <strong>${escapeHtml(n.issuer)}</strong></span>
                      <span>Ref: ${escapeHtml(n.refNo)}</span>
                    </div>
                  </article>
                `;
              })
              .join("")
      }
    </div>
  `;

  document.getElementById("btn-go-admin-notice")?.addEventListener("click", () => {
    adminSubTab = "notices";
    switchTab("admin");
  });

  root.querySelectorAll("[data-notice-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      noticeFilter = btn.dataset.noticeCat;
      renderNotices();
    });
  });

  document.getElementById("notice-search")?.addEventListener("input", (e) => {
    noticeSearch = e.target.value;
    renderNotices();
    const input = document.getElementById("notice-search");
    input.focus();
    input.setSelectionRange(noticeSearch.length, noticeSearch.length);
  });

  root.querySelectorAll("[data-notice-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const notice = cache.notices.find((x) => x.id === card.dataset.noticeId);
      if (!notice) return;
      openModal(
        notice.title,
        `
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.85rem;">
            <span class="badge badge-navy">${escapeHtml(notice.category)}</span>
            <span class="badge badge-muted">${escapeHtml(notice.date)}</span>
            <span class="badge badge-info">${escapeHtml(notice.refNo)}</span>
          </div>
          <p style="font-size:0.85rem;color:var(--text-subtle);margin-bottom:1rem;">
            Issued by <strong>${escapeHtml(notice.issuer)}</strong>
          </p>
          <div style="white-space:pre-line;font-size:0.93rem;color:var(--text);line-height:1.65;background:var(--surface-muted);padding:1rem;border-radius:10px;border:1px solid var(--border);">
            ${escapeHtml(notice.body)}
          </div>
          ${
            notice.attachmentData
              ? notice.attachmentData.startsWith("data:image/")
                ? `<div style="margin-top:1rem;"><div style="font-size:0.8rem;font-weight:600;color:var(--text-subtle);margin-bottom:0.4rem;">Attached Notice Image (${escapeHtml(notice.attachmentName || "image")})</div><img src="${escapeHtml(notice.attachmentData)}" alt="Notice attachment" style="width:100%;border-radius:10px;border:1px solid var(--border);" /></div>`
                : `<div style="margin-top:1rem;"><a class="btn btn-outline btn-sm" href="${escapeHtml(notice.attachmentData)}" download="${escapeHtml(notice.attachmentName || "notice.pdf")}">Download Attached PDF (${escapeHtml(notice.attachmentName || "notice.pdf")})</a></div>`
              : ""
          }
        `
      );
    });
  });
}

/* ==================== MARKETPLACE ==================== */
async function renderMarketplace() {
  if (!currentUser) return renderAuthGate("Marketplace");
  setHero(
    "NIT KKR Student Exchange",
    "Campus Marketplace",
    "Buy, sell, or pass on cycles, textbooks, electronics, and hostel essentials safely within NIT Kurukshetra.",
    `<button class="btn btn-accent" id="btn-new-listing">+ List an Item</button>`
  );

  const data = await api("/api/marketplace");
  cache.marketplace = data.items;

  const categories = ["All", "Cycles", "Books & Notes", "Electronics", "Hostel Essentials", "Lab Gear"];
  const filtered = cache.marketplace
    .filter((m) => marketFilter === "All" || m.category === marketFilter)
    .filter((m) => {
      if (!marketSearch.trim()) return true;
      const q = marketSearch.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.hostel.toLowerCase().includes(q)
      );
    });

  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="toolbar">
      <div class="filter-pills">
        ${categories
          .map(
            (cat) =>
              `<button class="pill ${marketFilter === cat ? "active" : ""}" data-market-cat="${cat}">${cat}</button>`
          )
          .join("")}
      </div>
      <div class="search-box">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="market-search" placeholder="Search cycles, books, hostel..." value="${escapeHtml(marketSearch)}" />
      </div>
    </div>
    <div class="grid-cards">
      ${
        filtered.length === 0
          ? `<div class="empty-state" style="grid-column:1/-1;">No approved items found in this category.</div>`
          : filtered
              .map(
                (m) => `
                  <article class="card card-interactive" data-market-id="${m.id}">
                    <div class="market-thumb">
                      ${
                        m.imageData
                          ? `<img src="${escapeHtml(m.imageData)}" alt="${escapeHtml(m.title)}" />`
                          : `<span>${escapeHtml(m.emoji || "📦")}</span>`
                      }
                      <span class="market-price-tag">₹${Number(m.price).toLocaleString("en-IN")}</span>
                    </div>
                    <div style="display:flex;gap:0.4rem;margin-bottom:0.5rem;flex-wrap:wrap;">
                      <span class="badge badge-navy">${escapeHtml(m.category)}</span>
                      <span class="badge badge-success">${escapeHtml(m.condition)}</span>
                    </div>
                    <h3 class="market-title">${escapeHtml(m.title)}</h3>
                    <p class="market-meta">${escapeHtml(m.seller)} · ${escapeHtml(m.hostel)}</p>
                    <div class="market-footer">
                      <span>${escapeHtml(m.postedAt)}</span>
                      <span style="color:var(--navy);font-weight:600;">View details →</span>
                    </div>
                  </article>
                `
              )
              .join("")
      }
    </div>
  `;

  document.getElementById("btn-new-listing")?.addEventListener("click", () => {
    if (!currentUser) {
      return openAuthModal("login", "", "Sign in with your @nitkkr.ac.in account to list an item.");
    }
    openNewListingModal();
  });

  root.querySelectorAll("[data-market-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      marketFilter = btn.dataset.marketCat;
      renderMarketplace();
    });
  });

  document.getElementById("market-search")?.addEventListener("input", (e) => {
    marketSearch = e.target.value;
    renderMarketplace();
    const input = document.getElementById("market-search");
    input.focus();
    input.setSelectionRange(marketSearch.length, marketSearch.length);
  });

  root.querySelectorAll("[data-market-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const item = cache.marketplace.find((x) => x.id === card.dataset.marketId);
      if (!item) return;
      openModal(
        item.title,
        `
          ${
            item.imageData
              ? `<div style="margin-bottom:1rem;border-radius:10px;overflow:hidden;max-height:240px;background:var(--surface-muted);"><img src="${escapeHtml(item.imageData)}" alt="${escapeHtml(item.title)}" style="width:100%;max-height:240px;object-fit:cover;display:block;" /></div>`
              : ""
          }
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;">
            <div style="display:flex;gap:0.4rem;">
              <span class="badge badge-navy">${escapeHtml(item.category)}</span>
              <span class="badge badge-success">${escapeHtml(item.condition)}</span>
            </div>
            <strong style="font-size:1.3rem;color:var(--navy);">₹${Number(item.price).toLocaleString("en-IN")}</strong>
          </div>
          <p style="font-size:0.92rem;color:var(--text-muted);margin-bottom:1rem;">${escapeHtml(item.description)}</p>
          <div style="background:var(--surface-muted);padding:0.9rem;border-radius:10px;border:1px solid var(--border);margin-bottom:1rem;">
            <div style="font-size:0.84rem;"><strong>Seller:</strong> ${escapeHtml(item.seller)}</div>
            <div style="font-size:0.84rem;"><strong>Pickup Hostel:</strong> ${escapeHtml(item.hostel)}</div>
            <div style="font-size:0.84rem;"><strong>Contact:</strong> ${escapeHtml(item.contact)}</div>
          </div>
          <button class="btn btn-primary" style="width:100%;" id="btn-express-interest">Send Interest to Seller</button>
        `
      );
      document.getElementById("btn-express-interest")?.addEventListener("click", () => {
        showToast(`Interest sent to ${item.seller} (${item.hostel})!`);
        closeModal();
      });
    });
  });
}

function openNewListingModal() {
  openModal(
    "List an Item on NIT KKR Marketplace",
    `
      <form id="new-listing-form">
        <div class="form-group">
          <label>Item Title</label>
          <input class="form-control" name="title" required placeholder="e.g., Firefox Cycle / Operating Systems Book" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Category</label>
            <select class="form-control" name="category">
              <option>Cycles</option>
              <option>Books & Notes</option>
              <option>Electronics</option>
              <option>Hostel Essentials</option>
              <option>Lab Gear</option>
            </select>
          </div>
          <div class="form-group">
            <label>Price (₹)</label>
            <input class="form-control" type="number" name="price" min="0" required placeholder="500" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Condition</label>
            <select class="form-control" name="condition">
              <option>Like New</option>
              <option>Good</option>
              <option>Fair</option>
            </select>
          </div>
          <div class="form-group">
            <label>Hostel / Bhawan</label>
            <input class="form-control" name="hostel" required value="${escapeHtml(currentUser.hostel)}" />
          </div>
        </div>
        <div class="form-group">
          <label>Phone / Contact</label>
          <input class="form-control" name="contact" required placeholder="98765-XXXXX" />
        </div>
        <div class="form-group">
          <label>Item Photo (Required)</label>
          <input class="form-control" type="file" id="listing-image-input" accept="image/*" required />
          <div id="listing-image-preview" class="image-preview-box" style="display:none;"></div>
        </div>
        <div class="form-group">
          <label>Description</label>
          <textarea class="form-control" name="description" required placeholder="Share condition, age, and pickup details..."></textarea>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Submit Listing</button>
      </form>
    `
  );

  let compressedImageData = null;
  document.getElementById("listing-image-input")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    const previewBox = document.getElementById("listing-image-preview");
    if (!file) {
      compressedImageData = null;
      if (previewBox) previewBox.style.display = "none";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        compressedImageData = canvas.toDataURL("image/jpeg", 0.8);
        if (previewBox) {
          previewBox.style.display = "flex";
          previewBox.innerHTML = `<img src="${compressedImageData}" alt="Preview" /><div style="font-size:0.8rem;color:var(--text-muted);"><strong>${escapeHtml(file.name)}</strong><br>Ready to upload</div>`;
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("new-listing-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!compressedImageData) {
      return showToast("Please upload a photo of the item.");
    }
    const payload = Object.fromEntries(new FormData(e.target).entries());
    payload.imageData = compressedImageData;
    try {
      const res = await api("/api/marketplace", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      closeModal();
      if (res.approved) {
        showToast("Listing published to Marketplace!");
        renderMarketplace();
      } else {
        showToast("Listing submitted! Waiting for Admin approval.");
      }
    } catch (err) {
      showToast(err.message);
    }
  });
}

/* ==================== COMMUNITY ==================== */
async function renderCommunity() {
  if (!currentUser) return renderAuthGate("Community");
  setHero(
    "NIT KKR Student Square",
    "Campus Community",
    "Ask questions, share ride-shares to Delhi/Chandigarh, report lost & found items, and vote in campus polls.",
    `<button class="btn btn-accent" id="btn-new-post">+ Create Post</button>`
  );

  const data = await api("/api/community");
  cache.community = data.posts;

  const types = ["All", "Discussion", "Lost & Found", "Ride Share", "Poll"];
  const filtered = cache.community
    .filter((p) => communityFilter === "All" || p.type === communityFilter)
    .filter((p) => {
      if (!communitySearch.trim()) return true;
      const q = communitySearch.toLowerCase();
      return p.title.toLowerCase().includes(q) || p.body.toLowerCase().includes(q);
    });

  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="toolbar">
      <div class="filter-pills">
        ${types
          .map(
            (t) =>
              `<button class="pill ${communityFilter === t ? "active" : ""}" data-comm-cat="${t}">${t}</button>`
          )
          .join("")}
      </div>
      <div class="search-box">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="community-search" placeholder="Search discussions, rides..." value="${escapeHtml(communitySearch)}" />
      </div>
    </div>

    <div class="community-layout">
      <div class="feed-list">
        ${
          filtered.length === 0
            ? `<div class="empty-state">No community posts match your filter.</div>`
            : filtered
                .map((p) => {
                  const initials = p.author
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase();
                  let pollHtml = "";
                  if (p.poll) {
                    const totalVotes = p.poll.options.reduce((acc, o) => acc + o.votes, 0) || 1;
                    pollHtml = `
                      <div class="poll-box">
                        ${p.poll.options
                          .map((opt, idx) => {
                            const pct = Math.round((opt.votes / totalVotes) * 100);
                            const isVoted = p.poll.votedIndex === idx;
                            return `
                              <div class="poll-option" data-poll-post="${p.id}" data-poll-idx="${idx}">
                                <div class="poll-fill" style="width:${p.poll.votedIndex !== null ? pct : 0}%;${isVoted ? "background:var(--accent-soft);" : ""}"></div>
                                <span>${isVoted ? "✓ " : ""}${escapeHtml(opt.label)}</span>
                                <span>${p.poll.votedIndex !== null ? pct + "%" : ""}</span>
                              </div>
                            `;
                          })
                          .join("")}
                      </div>
                    `;
                  }
                  return `
                    <article class="card">
                      <div class="post-author-row">
                        <div class="post-author">
                          <div class="post-avatar">${escapeHtml(initials)}</div>
                          <div>
                            <div style="font-size:0.86rem;font-weight:700;">${escapeHtml(p.author)}</div>
                            <div style="font-size:0.74rem;color:var(--text-subtle);">${escapeHtml(p.authorMeta)} · ${escapeHtml(p.time)}</div>
                          </div>
                        </div>
                        <span class="badge badge-navy">${escapeHtml(p.type)}</span>
                      </div>
                      <h3 style="font-size:1.02rem;font-weight:700;color:var(--navy);margin-bottom:0.35rem;">${escapeHtml(p.title)}</h3>
                      <p style="font-size:0.89rem;color:var(--text-muted);">${escapeHtml(p.body)}</p>
                      ${pollHtml}
                      <div class="post-actions">
                        <button class="action-chip ${p.liked ? "liked" : ""}" data-like-post="${p.id}">
                          ▲ ${p.likes}
                        </button>
                        <button class="action-chip" data-comment-post="${p.id}">
                          💬 ${p.comments.length} Comments
                        </button>
                      </div>
                    </article>
                  `;
                })
                .join("")
        }
      </div>

      <aside style="display:flex;flex-direction:column;gap:1rem;">
        <div class="card">
          <h3 style="font-size:0.95rem;font-weight:700;color:var(--navy);margin-bottom:0.5rem;">Active Campus Clubs</h3>
          <ul class="info-list">
            <li><span>Technobyte (CSE/IT)</span><span class="badge badge-navy">Tech</span></li>
            <li><span>Microbus (ECE)</span><span class="badge badge-navy">Tech</span></li>
            <li><span>Electroreck (EE)</span><span class="badge badge-navy">Tech</span></li>
            <li><span>MAD / Photography</span><span class="badge badge-accent">Cultural</span></li>
            <li><span>Anamika / Dramatics</span><span class="badge badge-accent">Cultural</span></li>
          </ul>
        </div>
        <div class="card">
          <h3 style="font-size:0.95rem;font-weight:700;color:var(--navy);margin-bottom:0.35rem;">Community Guidelines</h3>
          <p style="font-size:0.82rem;color:var(--text-muted);">Sign in with your @nitkkr.ac.in ID to post, vote, or comment. Keep discussions respectful.</p>
        </div>
      </aside>
    </div>
  `;

  document.getElementById("btn-new-post")?.addEventListener("click", () => {
    if (!currentUser) {
      return openAuthModal("login", "", "Sign in with your @nitkkr.ac.in account to create a post.");
    }
    openNewPostModal();
  });

  root.querySelectorAll("[data-comm-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      communityFilter = btn.dataset.commCat;
      renderCommunity();
    });
  });

  document.getElementById("community-search")?.addEventListener("input", (e) => {
    communitySearch = e.target.value;
    renderCommunity();
    const input = document.getElementById("community-search");
    input.focus();
    input.setSelectionRange(communitySearch.length, communitySearch.length);
  });

  root.querySelectorAll("[data-like-post]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!currentUser) {
        return openAuthModal("login", "", "Sign in with your @nitkkr.ac.in account to upvote.");
      }
      await api(`/api/community/${btn.dataset.likePost}/like`, { method: "POST", body: "{}" });
      renderCommunity();
    });
  });

  root.querySelectorAll("[data-poll-post]").forEach((optEl) => {
    optEl.addEventListener("click", async () => {
      if (!currentUser) {
        return openAuthModal("login", "", "Sign in with your @nitkkr.ac.in account to vote in polls.");
      }
      await api(`/api/community/${optEl.dataset.pollPost}/vote`, {
        method: "POST",
        body: JSON.stringify({ optionIdx: Number(optEl.dataset.pollIdx) })
      });
      renderCommunity();
    });
  });

  root.querySelectorAll("[data-comment-post]").forEach((btn) => {
    btn.addEventListener("click", () => openCommentsModal(btn.dataset.commentPost));
  });
}

function openCommentsModal(postId) {
  const post = cache.community.find((x) => x.id === postId);
  if (!post) return;
  openModal(
    "Comments · " + post.title,
    `
      <div style="display:flex;flex-direction:column;gap:0.65rem;margin-bottom:1rem;">
        ${
          post.comments.length === 0
            ? `<p style="font-size:0.86rem;color:var(--text-subtle);">No comments yet. Start the conversation!</p>`
            : post.comments
                .map(
                  (c) => `
                    <div style="background:var(--surface-muted);padding:0.7rem 0.85rem;border-radius:8px;border:1px solid var(--border);">
                      <div style="font-size:0.78rem;font-weight:700;color:var(--navy);">${escapeHtml(c.author)}</div>
                      <div style="font-size:0.86rem;color:var(--text);">${escapeHtml(c.text)}</div>
                    </div>
                  `
                )
                .join("")
        }
      </div>
      <form id="add-comment-form" style="display:flex;gap:0.5rem;">
        <input class="form-control" name="text" required placeholder="${currentUser ? "Write a comment..." : "Sign in with @nitkkr.ac.in to comment"}" />
        <button type="submit" class="btn btn-primary">Post</button>
      </form>
    `
  );

  document.getElementById("add-comment-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUser) {
      return openAuthModal("login", "", "Sign in with your @nitkkr.ac.in account to comment.");
    }
    const text = new FormData(e.target).get("text");
    const res = await api(`/api/community/${postId}/comment`, {
      method: "POST",
      body: JSON.stringify({ text })
    });
    post.comments = res.comments;
    openCommentsModal(postId);
    renderCommunity();
  });
}

function openNewPostModal() {
  openModal(
    "Create Community Post",
    `
      <form id="new-post-form">
        <div class="form-group">
          <label>Post Type</label>
          <select class="form-control" name="type">
            <option>Discussion</option>
            <option>Lost & Found</option>
            <option>Ride Share</option>
          </select>
        </div>
        <div class="form-group">
          <label>Title</label>
          <input class="form-control" name="title" required placeholder="Headline of your post..." />
        </div>
        <div class="form-group">
          <label>Details</label>
          <textarea class="form-control" name="body" required placeholder="Write your message for NIT KKR students..."></textarea>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Publish Post</button>
      </form>
    `
  );

  document.getElementById("new-post-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    await api("/api/community", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    closeModal();
    showToast("Post published to Community!");
    renderCommunity();
  });
}

/* ==================== COLLEGE INFO ==================== */
async function renderCollegeInfo() {
  setHero(
    "Institute of National Importance",
    "NIT Kurukshetra — College Info",
    "Key academic departments, hostel bhawans, campus facilities, and 24x7 emergency & administrative contacts.",
    `<a class="btn btn-accent" href="https://nitkkr.ac.in/" target="_blank" rel="noopener noreferrer">Official NIT KKR Site ↗</a>`
  );

  const info = cache.collegeInfo || (await api("/api/college-info"));
  cache.collegeInfo = info;

  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="eng-showcase">
      <a class="eng-card eng-ai" href="https://nitkkr.ac.in/computer-engineering/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#818cf8" stroke-width="1.6">
          <circle cx="16" cy="20" r="4"/><circle cx="48" cy="16" r="4"/><circle cx="32" cy="34" r="5"/><circle cx="18" cy="48" r="4"/><circle cx="48" cy="46" r="4"/>
          <path d="M20 22l8 9M44 19l-8 11M28 37l-7 8M36 37l9 6" stroke-dasharray="2 2"/>
        </svg>
        <span class="eng-card-tag">Computing &amp; AI ↗</span>
        <div class="eng-card-title">CSE, IT &amp; Machine Learning</div>
      </a>
      <a class="eng-card eng-vlsi" href="https://nitkkr.ac.in/electronics-communication-engineering/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#22d3ee" stroke-width="1.6">
          <rect x="20" y="20" width="24" height="24" rx="4"/>
          <rect x="27" y="27" width="10" height="10" rx="2"/>
          <path d="M26 12v8M32 12v8M38 12v8M26 44v8M32 44v8M38 44v8M12 26h8M12 32h8M12 38h8M44 26h8M44 32h8M44 38h8"/>
        </svg>
        <span class="eng-card-tag">VLSI &amp; Embedded ↗</span>
        <div class="eng-card-title">Electronics &amp; Electrical</div>
      </a>
      <a class="eng-card eng-mech" href="https://nitkkr.ac.in/mechanical-engineering/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#fbbf24" stroke-width="1.6">
          <circle cx="32" cy="32" r="10"/><circle cx="32" cy="32" r="18" stroke-dasharray="5 4"/>
          <path d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4 4M45 45l4 4M49 15l-4 4M19 45l-4 4"/>
        </svg>
        <span class="eng-card-tag">Robotics &amp; CAD ↗</span>
        <div class="eng-card-title">Mechanical &amp; Production</div>
      </a>
      <a class="eng-card eng-civil" href="https://nitkkr.ac.in/civil-engineering/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#fb7185" stroke-width="1.6">
          <path d="M12 50h40M16 50V26l16-12 16 12v24"/>
          <path d="M16 34h32M24 50V34M40 50V34M24 34l8-10 8 10" stroke-dasharray="2 2"/>
        </svg>
        <span class="eng-card-tag">Infrastructure ↗</span>
        <div class="eng-card-title">Civil &amp; Structural Design</div>
      </a>
    </div>

    <div class="stats-row">
      ${info.stats
        .map(
          (s) => `
            <div class="stat-card">
              <div class="stat-value">${escapeHtml(s.value)}</div>
              <div class="stat-label">${escapeHtml(s.label)}</div>
            </div>
          `
        )
        .join("")}
    </div>

    <div class="grid-2">
      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="font-size:1.05rem;color:var(--navy);margin-bottom:0.25rem;">Academic Departments</h3>
          <a href="https://nitkkr.ac.in/departments/" target="_blank" rel="noopener noreferrer" style="font-size:0.78rem;color:var(--info);text-decoration:none;">All Depts ↗</a>
        </div>
        <p style="font-size:0.82rem;color:var(--text-subtle);">Major engineering &amp; technology departments on campus</p>
        <ul class="info-list">
          ${info.departments
            .map(
              (d) => `<li><a href="${escapeHtml(d.url || "https://nitkkr.ac.in/departments/")}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;"><strong>${escapeHtml(d.name)} ↗</strong></a><span class="badge badge-muted">${escapeHtml(d.block)}</span></li>`
            )
            .join("")}
        </ul>
      </section>

      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="font-size:1.05rem;color:var(--navy);margin-bottom:0.25rem;">Important Campus Contacts</h3>
          <a href="https://nitkkr.ac.in/contact-us/" target="_blank" rel="noopener noreferrer" style="font-size:0.78rem;color:var(--info);text-decoration:none;">Directory ↗</a>
        </div>
        <p style="font-size:0.82rem;color:var(--text-subtle);">Emergency, medical, and administrative helplines</p>
        <ul class="info-list">
          ${info.contacts
            .map(
              (c) => `<li><a href="${escapeHtml(c.url || "https://nitkkr.ac.in/")}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">${escapeHtml(c.role)} ↗</a><strong style="color:var(--navy);">${escapeHtml(c.value)}</strong></li>`
            )
            .join("")}
        </ul>
      </section>

      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="font-size:1.05rem;color:var(--navy);margin-bottom:0.25rem;">Hostels &amp; Bhawans</h3>
          <a href="https://nitkkr.ac.in/hostels/" target="_blank" rel="noopener noreferrer" style="font-size:0.78rem;color:var(--info);text-decoration:none;">Hostel Portal ↗</a>
        </div>
        <p style="font-size:0.82rem;color:var(--text-subtle);">Residential blocks for UG, PG, and PhD scholars</p>
        <ul class="info-list">
          ${info.hostels
            .map(
              (h) => `<li style="flex-direction:column;align-items:flex-start;gap:0.2rem;"><a href="${escapeHtml(h.url || "https://nitkkr.ac.in/hostels/")}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;"><strong>${escapeHtml(h.name)} ↗</strong></a><span style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(h.detail)}</span></li>`
            )
            .join("")}
        </ul>
      </section>

      <section class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="font-size:1.05rem;color:var(--navy);margin-bottom:0.25rem;">Campus Facilities &amp; Landmarks</h3>
          <a href="https://nitkkr.ac.in/campus-life/" target="_blank" rel="noopener noreferrer" style="font-size:0.78rem;color:var(--info);text-decoration:none;">Campus Life ↗</a>
        </div>
        <p style="font-size:0.82rem;color:var(--text-subtle);">Thanesar, Kurukshetra · Haryana 136119</p>
        <ul class="info-list">
          ${info.facilities
            .map((f) => {
              const name = typeof f === "string" ? f : f.name;
              const url = typeof f === "string" ? "https://nitkkr.ac.in/" : f.url;
              return `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">${escapeHtml(name)} ↗</a><span class="badge badge-success">Open</span></li>`;
            })
            .join("")}
        </ul>
      </section>
    </div>
  `;
}

/* ==================== PROFILE ==================== */
let selectedProfileSem = "All";

async function renderProfile() {
  if (!currentUser) return renderAuthGate("Profile");
  const data = await api("/api/profile");
  const u = data.user;
  const p = data.profile;
  const a = data.academics;

  setHero(
    "NIT KKR Student Record · Read-Only",
    `${u.name} — Academic Profile`,
    "Official academic credentials, semester-wise SGPA, subject-wise grades, and personal details. Only Administrators can modify these records.",
    u.role === "admin"
      ? `<button class="btn btn-accent" id="btn-edit-in-admin">Manage Profiles in Admin</button>`
      : `<span class="badge badge-accent">🔒 Admin-Managed Record</span>`
  );

  const semNames = ["All", ...a.semesters.map((s) => s.semester)];
  if (selectedProfileSem !== "All" && !semNames.includes(selectedProfileSem)) {
    selectedProfileSem = "All";
  }
  const visibleSems =
    selectedProfileSem === "All"
      ? a.semesters
      : a.semesters.filter((s) => s.semester === selectedProfileSem);

  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="stats-row">
      <div class="stat-card">
        <div class="stat-value" style="color:#67e8f9;">${escapeHtml(a.cgpa)}</div>
        <div class="stat-label">Overall CGPA</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${escapeHtml(a.totalCredits)}</div>
        <div class="stat-label">Credits Earned</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${escapeHtml(a.currentSemester)}</div>
        <div class="stat-label">Current Semester</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color:${Number(a.backlogs) === 0 ? "var(--success)" : "var(--danger)"};">${escapeHtml(a.backlogs)}</div>
        <div class="stat-label">Active Backlogs · ${escapeHtml(a.standing)}</div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:1.5rem;">
      <section class="card">
        <h3 style="font-size:1.05rem;color:#fff;margin-bottom:0.25rem;">Academic Credentials</h3>
        <p style="font-size:0.8rem;color:var(--text-subtle);">Verified NIT Kurukshetra enrollment details</p>
        <ul class="info-list">
          <li><span>Roll Number</span><strong>${escapeHtml(u.roll_no)}</strong></li>
          <li><span>Branch / Department</span><strong>${escapeHtml(u.branch)}</strong></li>
          <li><span>Program &amp; Batch</span><strong>${escapeHtml(a.program)} · ${escapeHtml(a.batch)}</strong></li>
          <li><span>Institute Email</span><strong>${escapeHtml(u.email)}</strong></li>
          <li><span>Hostel &amp; Room</span><strong>${escapeHtml(u.hostel)} · Room ${escapeHtml(p.roomNo)}</strong></li>
        </ul>
      </section>

      <section class="card">
        <h3 style="font-size:1.05rem;color:#fff;margin-bottom:0.25rem;">Personal Details</h3>
        <p style="font-size:0.8rem;color:var(--text-subtle);">Contact &amp; emergency information (Admin-editable only)</p>
        <ul class="info-list">
          <li><span>Full Name</span><strong>${escapeHtml(u.name)}</strong></li>
          <li><span>Phone Number</span><strong>${escapeHtml(p.phone)}</strong></li>
          <li><span>Date of Birth</span><strong>${escapeHtml(p.dob)}</strong></li>
          <li><span>Blood Group</span><strong>${escapeHtml(p.bloodGroup)}</strong></li>
          <li><span>Guardian</span><strong>${escapeHtml(p.guardianName)} (${escapeHtml(p.guardianPhone)})</strong></li>
          <li><span>Address</span><strong>${escapeHtml(p.address)}</strong></li>
        </ul>
      </section>
    </div>

    <div class="toolbar">
      <div>
        <h3 style="font-size:1.12rem;color:#fff;">Semester-Wise &amp; Subject-Wise Performance</h3>
      </div>
      <div class="filter-pills">
        ${semNames
          .map(
            (s) =>
              `<button class="pill ${selectedProfileSem === s ? "active" : ""}" data-profile-sem="${escapeHtml(s)}">${escapeHtml(s)}</button>`
          )
          .join("")}
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:1.25rem;">
      ${
        visibleSems.length === 0
          ? `<div class="empty-state">No semester records uploaded yet.</div>`
          : visibleSems
              .map(
                (sem) => `
                  <section class="card">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.9rem;">
                      <div>
                        <h4 style="font-size:1.02rem;color:#fff;">${escapeHtml(sem.semester)}</h4>
                        <span style="font-size:0.78rem;color:var(--text-subtle);">Credits: ${escapeHtml(sem.credits)}</span>
                      </div>
                      <span class="badge badge-success" style="font-size:0.8rem;padding:0.3rem 0.75rem;">SGPA: ${escapeHtml(sem.sgpa)}</span>
                    </div>
                    <div class="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Code</th>
                            <th>Subject Name</th>
                            <th>Credits</th>
                            <th>Grade</th>
                            <th>Points</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${(sem.subjects || [])
                            .map(
                              (sub) => `
                                <tr>
                                  <td><span class="badge badge-navy">${escapeHtml(sub.code)}</span></td>
                                  <td><strong>${escapeHtml(sub.name)}</strong></td>
                                  <td>${escapeHtml(sub.credits)}</td>
                                  <td><span class="badge badge-accent">${escapeHtml(sub.grade)}</span></td>
                                  <td>${escapeHtml(sub.points)}</td>
                                </tr>
                              `
                            )
                            .join("")}
                        </tbody>
                      </table>
                    </div>
                  </section>
                `
              )
              .join("")
      }
    </div>
  `;

  document.getElementById("btn-edit-in-admin")?.addEventListener("click", () => {
    adminSubTab = "profiles";
    switchTab("admin");
  });

  root.querySelectorAll("[data-profile-sem]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedProfileSem = btn.dataset.profileSem;
      renderProfile();
    });
  });
}

/* ==================== ADMIN ==================== */
async function renderAdmin() {
  if (!currentUser || currentUser.role !== "admin") {
    activeTab = "notices";
    syncRoleUI();
    return renderNotices();
  }

  setHero(
    "Campus One Moderation & Control",
    "Admin Dashboard",
    "Publish official notices, pin announcements, approve student marketplace listings, and moderate community posts.",
    `<button class="btn btn-outline" id="btn-reset-demo" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.3);">Reset Demo Data</button>`
  );

  const overview = await api("/api/admin/overview");
  cache.adminOverview = overview;
  cache.notices = overview.notices;
  updateBadges();

  const pendingMarket = overview.marketplace.filter((m) => !m.approved);
  const root = document.getElementById("view-root");
  root.innerHTML = `
    <div class="eng-showcase">
      <div class="eng-card eng-ai">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#818cf8" stroke-width="1.6">
          <circle cx="16" cy="20" r="4"/><circle cx="48" cy="16" r="4"/><circle cx="32" cy="34" r="5"/><circle cx="18" cy="48" r="4"/><circle cx="48" cy="46" r="4"/>
          <path d="M20 22l8 9M44 19l-8 11M28 37l-7 8M36 37l9 6" stroke-dasharray="2 2"/>
        </svg>
        <span class="eng-card-tag">Computing &amp; AI</span>
        <div class="eng-card-title">CSE, IT &amp; Machine Learning</div>
      </div>
      <div class="eng-card eng-vlsi">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#22d3ee" stroke-width="1.6">
          <rect x="20" y="20" width="24" height="24" rx="4"/>
          <rect x="27" y="27" width="10" height="10" rx="2"/>
          <path d="M26 12v8M32 12v8M38 12v8M26 44v8M32 44v8M38 44v8M12 26h8M12 32h8M12 38h8M44 26h8M44 32h8M44 38h8"/>
        </svg>
        <span class="eng-card-tag">VLSI &amp; Embedded</span>
        <div class="eng-card-title">Electronics &amp; Electrical</div>
      </div>
      <div class="eng-card eng-mech">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#fbbf24" stroke-width="1.6">
          <circle cx="32" cy="32" r="10"/><circle cx="32" cy="32" r="18" stroke-dasharray="5 4"/>
          <path d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4 4M45 45l4 4M49 15l-4 4M19 45l-4 4"/>
        </svg>
        <span class="eng-card-tag">Robotics &amp; CAD</span>
        <div class="eng-card-title">Mechanical &amp; Production</div>
      </div>
      <div class="eng-card eng-civil">
        <svg class="eng-card-graphic" width="76" height="76" viewBox="0 0 64 64" fill="none" stroke="#fb7185" stroke-width="1.6">
          <path d="M12 50h40M16 50V26l16-12 16 12v24"/>
          <path d="M16 34h32M24 50V34M40 50V34M24 34l8-10 8 10" stroke-dasharray="2 2"/>
        </svg>
        <span class="eng-card-tag">Infrastructure</span>
        <div class="eng-card-title">Civil &amp; Structural Design</div>
      </div>
    </div>

    <div class="stats-row">
      <div class="stat-card">
        <div class="stat-value">${overview.notices.length}</div>
        <div class="stat-label">Published Notices</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color:var(--accent-hover);">${pendingMarket.length}</div>
        <div class="stat-label">Pending Marketplace Approvals</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${overview.marketplace.filter((m) => m.approved).length}</div>
        <div class="stat-label">Live Marketplace Items</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${overview.community.length}</div>
        <div class="stat-label">Community Posts</div>
      </div>
    </div>

    <div class="admin-tabs">
      <button class="pill ${adminSubTab === "notices" ? "active" : ""}" data-admin-tab="notices">Manage Notices</button>
      <button class="pill ${adminSubTab === "marketplace" ? "active" : ""}" data-admin-tab="marketplace">Marketplace Queue (${pendingMarket.length})</button>
      <button class="pill ${adminSubTab === "community" ? "active" : ""}" data-admin-tab="community">Community Moderation</button>
      <button class="pill ${adminSubTab === "profiles" ? "active" : ""}" data-admin-tab="profiles">Student Profiles</button>
    </div>

    <div id="admin-panel-body"></div>
  `;

  document.getElementById("btn-reset-demo")?.addEventListener("click", async () => {
    await api("/api/admin/reset", { method: "POST", body: "{}" });
    showToast("Demo data restored in database.");
    renderAdmin();
  });

  root.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminSubTab = btn.dataset.adminTab;
      renderAdmin();
    });
  });

  const body = document.getElementById("admin-panel-body");
  if (adminSubTab === "notices") {
    body.innerHTML = `
      <div class="grid-2" style="align-items:start;">
        <div class="card">
          <h3 style="font-size:1rem;color:var(--navy);margin-bottom:0.85rem;">Publish New Notice</h3>

          <div style="background:rgba(239,68,68,0.08);border:1px dashed rgba(239,68,68,0.45);border-radius:10px;padding:0.85rem;margin-bottom:1rem;">
            <div style="font-size:0.85rem;font-weight:700;color:#ffffff;margin-bottom:0.25rem;">✨ AI Notice Extractor (Image or PDF)</div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0.55rem;">Upload a notice photo (PNG/JPG) or PDF circular — AI will extract key details and auto-fill below.</div>
            <input type="file" id="ai-notice-file" accept="image/*,application/pdf" class="form-control" />
            <div id="ai-extract-status" style="font-size:0.78rem;font-weight:600;color:#fca5a5;margin-top:0.45rem;display:none;"></div>
          </div>

          <form id="admin-notice-form">
            <div class="form-group">
              <label>Notice Title</label>
              <input class="form-control" name="title" id="notice-title-input" required placeholder="e.g., Mid-Sem Seating Plan Released" />
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Category</label>
                <select class="form-control" name="category" id="notice-category-input">
                  <option>Academic</option>
                  <option>Exams</option>
                  <option>Placements</option>
                  <option>Hostel</option>
                  <option>Clubs & Events</option>
                </select>
              </div>
              <div class="form-group">
                <label>Priority</label>
                <select class="form-control" name="priority" id="notice-priority-input">
                  <option>Info</option>
                  <option>Important</option>
                  <option>Urgent</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Issuing Authority</label>
                <input class="form-control" name="issuer" id="notice-issuer-input" required value="Dean (Academic)" />
              </div>
              <div class="form-group">
                <label>Reference No.</label>
                <input class="form-control" name="refNo" id="notice-ref-input" required value="NITKKR/2026/501" />
              </div>
            </div>
            <div class="form-group">
              <label>Summary</label>
              <input class="form-control" name="summary" id="notice-summary-input" required placeholder="Short one-line summary..." />
            </div>
            <div class="form-group">
              <label>Key Notice Details (AI-Extracted)</label>
              <textarea class="form-control" name="body" id="notice-body-input" style="min-height:145px;" required placeholder="Target audience, important dates, venue/portal, and key highlights..."></textarea>
            </div>
            <div class="form-group" style="display:flex;align-items:center;gap:0.5rem;">
              <input type="checkbox" id="pin-notice" name="pinned" />
              <label for="pin-notice" style="margin:0;">Pin notice to top</label>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Publish Notice</button>
          </form>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Notice</th>
                <th>Category</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${overview.notices
                .map(
                  (n) => `
                    <tr>
                      <td>
                        <div style="font-weight:600;color:var(--navy);">${escapeHtml(n.title)}</div>
                        <div style="font-size:0.75rem;color:var(--text-subtle);">${escapeHtml(n.date)} · ${escapeHtml(n.issuer)}</div>
                      </td>
                      <td><span class="badge badge-navy">${escapeHtml(n.category)}</span></td>
                      <td>
                        <div style="display:flex;gap:0.35rem;">
                          <button class="btn btn-outline btn-sm" data-toggle-pin="${n.id}" data-pinned="${n.pinned}">${n.pinned ? "Unpin" : "Pin"}</button>
                          <button class="btn btn-danger btn-sm" data-del-notice="${n.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    let noticeAttachmentName = null;
    let noticeAttachmentData = null;

    document.getElementById("ai-notice-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      const statusEl = document.getElementById("ai-extract-status");
      if (!file || !statusEl) return;

      statusEl.style.display = "block";
      statusEl.textContent = "Reading file...";
      noticeAttachmentName = file.name;

      try {
        // Read data URL for attachment storage
        noticeAttachmentData = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });

        let extractedText = "";

        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          statusEl.textContent = "Extracting text from PDF...";
          const buf = await file.arrayBuffer();
          if (window.pdfjsLib) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
            const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
            const maxPages = Math.min(pdf.numPages, 3);
            for (let p = 1; p <= maxPages; p++) {
              const page = await pdf.getPage(p);
              const tc = await page.getTextContent();
              extractedText += tc.items.map((it) => it.str).join(" ") + "\n";
            }
            // If scanned PDF with no text layer, render page 1 to canvas and run OCR
            if (extractedText.trim().length < 25 && window.Tesseract) {
              statusEl.textContent = "Scanned PDF detected — running AI OCR on page 1...";
              const page = await pdf.getPage(1);
              const vp = page.getViewport({ scale: 1.8 });
              const canvas = document.createElement("canvas");
              canvas.width = vp.width;
              canvas.height = vp.height;
              await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
              const ocrRes = await Tesseract.recognize(canvas, "eng");
              extractedText = ocrRes.data.text || "";
            }
          }
        } else {
          statusEl.textContent = "Enhancing image & running AI OCR...";
          if (window.Tesseract) {
            const enhancedCanvas = await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                const targetW = Math.max(img.width, 1600);
                const scale = targetW / img.width;
                const c = document.createElement("canvas");
                c.width = Math.round(img.width * scale);
                c.height = Math.round(img.height * scale);
                const ctx = c.getContext("2d");
                ctx.filter = "grayscale(100%) contrast(145%) brightness(105%)";
                ctx.drawImage(img, 0, 0, c.width, c.height);
                resolve(c);
              };
              img.src = noticeAttachmentData;
            });
            const ocrRes = await Tesseract.recognize(enhancedCanvas, "eng");
            extractedText = ocrRes.data.text || "";
          }
        }

        statusEl.textContent = "Structuring notice details...";
        const ai = await api("/api/notices/ai-extract", {
          method: "POST",
          body: JSON.stringify({
            text: extractedText,
            filename: file.name,
            attachmentData: noticeAttachmentData
          })
        });

        document.getElementById("notice-title-input").value = ai.title || "";
        document.getElementById("notice-category-input").value = ai.category || "Academic";
        document.getElementById("notice-priority-input").value = ai.priority || "Info";
        document.getElementById("notice-issuer-input").value = ai.issuer || "Dean (Academic)";
        document.getElementById("notice-ref-input").value = ai.refNo || "";
        document.getElementById("notice-summary-input").value = ai.summary || "";
        document.getElementById("notice-body-input").value = ai.body || "";

        statusEl.textContent = "✓ Extracted & auto-filled! Review fields and click Publish Notice.";
        showToast("AI extracted notice details!");
      } catch (err) {
        statusEl.textContent = "Could not auto-read file: " + err.message;
      }
    });

    document.getElementById("admin-notice-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api("/api/notices", {
        method: "POST",
        body: JSON.stringify({
          title: fd.get("title"),
          category: fd.get("category"),
          priority: fd.get("priority"),
          pinned: fd.get("pinned") === "on",
          issuer: fd.get("issuer"),
          refNo: fd.get("refNo"),
          summary: fd.get("summary"),
          body: fd.get("body"),
          attachmentName: noticeAttachmentName,
          attachmentData: noticeAttachmentData
        })
      });
      showToast("Notice published!");
      renderAdmin();
    });

    body.querySelectorAll("[data-toggle-pin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const isPinned = btn.dataset.pinned === "true";
        await api(`/api/notices/${btn.dataset.togglePin}`, {
          method: "PATCH",
          body: JSON.stringify({ pinned: !isPinned })
        });
        renderAdmin();
      });
    });

    body.querySelectorAll("[data-del-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/notices/${btn.dataset.delNotice}`, { method: "DELETE" });
        showToast("Notice deleted.");
        renderAdmin();
      });
    });
  } else if (adminSubTab === "marketplace") {
    const autoOn = overview.settings.autoApproveMarketplace;
    body.innerHTML = `
      <div class="card" style="margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
        <div>
          <strong>Auto-Approve New Student Listings</strong>
          <div style="font-size:0.8rem;color:var(--text-subtle);">When off, new items require Admin approval before appearing in Marketplace.</div>
        </div>
        <button class="btn ${autoOn ? "btn-success" : "btn-outline"}" id="btn-toggle-auto">
          ${autoOn ? "Auto-Approve: ON" : "Auto-Approve: OFF"}
        </button>
      </div>
      <div class="card" style="margin-bottom:1rem;">
        <form id="google-client-form" style="display:flex;gap:0.75rem;align-items:flex-end;flex-wrap:wrap;">
          <div style="flex:1;min-width:240px;">
            <label style="display:block;font-size:0.78rem;font-weight:600;color:var(--text-muted);margin-bottom:0.35rem;">Google OAuth Client ID (for @nitkkr.ac.in Google Login)</label>
            <input class="form-control" name="googleClientId" value="${escapeHtml(overview.settings.googleClientId || "")}" placeholder="1234567890-abc.apps.googleusercontent.com" />
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Save Client ID</button>
        </form>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Seller &amp; Hostel</th>
              <th>Price</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${overview.marketplace
              .map(
                (m) => `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.75rem;">
                        ${
                          m.imageData
                            ? `<img src="${escapeHtml(m.imageData)}" alt="${escapeHtml(m.title)}" style="width:52px;height:52px;object-fit:cover;border-radius:8px;border:1px solid var(--border);flex-shrink:0;" />`
                            : `<div style="width:52px;height:52px;border-radius:8px;background:rgba(255,255,255,0.05);display:grid;place-items:center;font-size:1.4rem;flex-shrink:0;">${escapeHtml(m.emoji)}</div>`
                        }
                        <div>
                          <div style="font-weight:600;color:#fff;">${escapeHtml(m.title)}</div>
                          <div style="font-size:0.74rem;color:var(--text-subtle);">${escapeHtml(m.category)} · ${escapeHtml(m.condition)}</div>
                          <div style="font-size:0.76rem;color:var(--text-muted);margin-top:0.2rem;max-width:300px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(m.description)}</div>
                        </div>
                      </div>
                    </td>
                    <td>${escapeHtml(m.seller)}<br><span style="font-size:0.75rem;color:var(--text-subtle);">${escapeHtml(m.hostel)}</span></td>
                    <td><strong>₹${Number(m.price).toLocaleString("en-IN")}</strong></td>
                    <td>${m.approved ? `<span class="badge badge-success">Approved</span>` : `<span class="badge badge-accent">Pending</span>`}</td>
                    <td>
                      <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                        <button class="btn btn-outline btn-sm" data-preview-item="${m.id}">Inspect</button>
                        ${!m.approved ? `<button class="btn btn-success btn-sm" data-approve-item="${m.id}">Approve</button>` : ""}
                        <button class="btn btn-danger btn-sm" data-del-item="${m.id}">Remove</button>
                      </div>
                    </td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("google-client-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const cid = String(new FormData(e.target).get("googleClientId") || "").trim();
      await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ googleClientId: cid })
      });
      googleClientId = cid;
      showToast("Google OAuth Client ID saved!");
    });

    document.getElementById("btn-toggle-auto")?.addEventListener("click", async () => {
      await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ autoApproveMarketplace: !autoOn })
      });
      renderAdmin();
    });

    body.querySelectorAll("[data-preview-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = overview.marketplace.find((x) => x.id === btn.dataset.previewItem);
        if (!item) return;
        openModal(
          `Review Listing · ${item.title}`,
          `
            ${
              item.imageData
                ? `<div style="margin-bottom:1rem;border-radius:10px;overflow:hidden;max-height:260px;background:rgba(255,255,255,0.04);"><img src="${escapeHtml(item.imageData)}" alt="${escapeHtml(item.title)}" style="width:100%;max-height:260px;object-fit:cover;display:block;" /></div>`
                : `<div style="padding:1.5rem;text-align:center;font-size:2.5rem;background:rgba(255,255,255,0.04);border-radius:10px;margin-bottom:1rem;">${escapeHtml(item.emoji || "📦")}</div>`
            }
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.85rem;flex-wrap:wrap;gap:0.5rem;">
              <div style="display:flex;gap:0.4rem;">
                <span class="badge badge-navy">${escapeHtml(item.category)}</span>
                <span class="badge badge-success">${escapeHtml(item.condition)}</span>
                ${item.approved ? `<span class="badge badge-success">Approved</span>` : `<span class="badge badge-accent">Pending</span>`}
              </div>
              <strong style="font-size:1.25rem;color:#fff;">₹${Number(item.price).toLocaleString("en-IN")}</strong>
            </div>
            <p style="font-size:0.9rem;color:var(--text-muted);line-height:1.6;margin-bottom:1rem;">${escapeHtml(item.description)}</p>
            <div style="background:rgba(255,255,255,0.04);padding:0.85rem;border-radius:10px;border:1px solid var(--border);margin-bottom:1rem;font-size:0.84rem;">
              <div><strong>Seller:</strong> ${escapeHtml(item.seller)}</div>
              <div><strong>Hostel:</strong> ${escapeHtml(item.hostel)}</div>
              <div><strong>Contact:</strong> ${escapeHtml(item.contact)}</div>
            </div>
            <div style="display:flex;gap:0.65rem;">
              ${!item.approved ? `<button class="btn btn-success" id="modal-approve-item" style="flex:1;">Approve Listing</button>` : ""}
              <button class="btn btn-danger" id="modal-del-item" style="flex:1;">Remove Listing</button>
            </div>
          `
        );
        document.getElementById("modal-approve-item")?.addEventListener("click", async () => {
          await api(`/api/marketplace/${item.id}`, {
            method: "PATCH",
            body: JSON.stringify({ approved: true })
          });
          closeModal();
          showToast("Marketplace item approved!");
          renderAdmin();
        });
        document.getElementById("modal-del-item")?.addEventListener("click", async () => {
          await api(`/api/marketplace/${item.id}`, { method: "DELETE" });
          closeModal();
          showToast("Listing removed.");
          renderAdmin();
        });
      });
    });

    body.querySelectorAll("[data-approve-item]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/marketplace/${btn.dataset.approveItem}`, {
          method: "PATCH",
          body: JSON.stringify({ approved: true })
        });
        showToast("Marketplace item approved!");
        renderAdmin();
      });
    });

    body.querySelectorAll("[data-del-item]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/marketplace/${btn.dataset.delItem}`, { method: "DELETE" });
        showToast("Listing removed.");
        renderAdmin();
      });
    });
  } else if (adminSubTab === "profiles") {
    const usersRes = await api("/api/admin/users");
    const users = usersRes.users || [];
    body.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Student / User</th>
              <th>Roll No. &amp; Branch</th>
              <th>CGPA &amp; Sem</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${users
              .map(
                (u) => `
                  <tr>
                    <td>
                      <div style="font-weight:600;color:#fff;">${escapeHtml(u.name)} <span class="badge ${u.role === "admin" ? "badge-accent" : "badge-navy"}">${escapeHtml(u.role)}</span></div>
                      <div style="font-size:0.75rem;color:var(--text-subtle);">${escapeHtml(u.email)}</div>
                    </td>
                    <td>${escapeHtml(u.roll_no)} · ${escapeHtml(u.branch)}<br><span style="font-size:0.74rem;color:var(--text-subtle);">${escapeHtml(u.hostel)}</span></td>
                    <td><strong>CGPA ${escapeHtml(u.academics.cgpa)}</strong><br><span style="font-size:0.74rem;color:var(--text-subtle);">${escapeHtml(u.academics.currentSemester)}</span></td>
                    <td><button class="btn btn-primary btn-sm" data-edit-profile="${u.id}">Edit Profile &amp; Grades</button></td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    body.querySelectorAll("[data-edit-profile]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetUser = users.find((x) => x.id === btn.dataset.editProfile);
        if (targetUser) openAdminProfileEditor(targetUser);
      });
    });
  } else {
    body.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Post</th>
              <th>Type</th>
              <th>Engagement</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${overview.community
              .map(
                (p) => `
                  <tr>
                    <td>
                      <div style="font-weight:600;">${escapeHtml(p.title)}</div>
                      <div style="font-size:0.75rem;color:var(--text-subtle);">By ${escapeHtml(p.author)} (${escapeHtml(p.authorMeta)})</div>
                    </td>
                    <td><span class="badge badge-navy">${escapeHtml(p.type)}</span></td>
                    <td>▲ ${p.likes} · 💬 ${p.commentsCount}</td>
                    <td><button class="btn btn-danger btn-sm" data-del-post="${p.id}">Delete</button></td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    body.querySelectorAll("[data-del-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/community/${btn.dataset.delPost}`, { method: "DELETE" });
        showToast("Community post removed.");
        renderAdmin();
      });
    });
  }
}

function openAdminProfileEditor(u) {
  const p = u.profile || {};
  const a = u.academics || {};
  openModal(
    `Edit Profile · ${u.name}`,
    `
      <form id="admin-edit-profile-form">
        <div class="form-row">
          <div class="form-group">
            <label>Full Name</label>
            <input class="form-control" name="name" required value="${escapeHtml(u.name)}" />
          </div>
          <div class="form-group">
            <label>Roll Number</label>
            <input class="form-control" name="roll_no" required value="${escapeHtml(u.roll_no)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Branch</label>
            <input class="form-control" name="branch" required value="${escapeHtml(u.branch)}" />
          </div>
          <div class="form-group">
            <label>Hostel / Bhawan</label>
            <input class="form-control" name="hostel" required value="${escapeHtml(u.hostel)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Room No.</label>
            <input class="form-control" name="roomNo" value="${escapeHtml(p.roomNo || "")}" />
          </div>
          <div class="form-group">
            <label>Phone</label>
            <input class="form-control" name="phone" value="${escapeHtml(p.phone || "")}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Date of Birth</label>
            <input class="form-control" name="dob" value="${escapeHtml(p.dob || "")}" placeholder="DD MMM YYYY" />
          </div>
          <div class="form-group">
            <label>Blood Group</label>
            <input class="form-control" name="bloodGroup" value="${escapeHtml(p.bloodGroup || "")}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Guardian Name</label>
            <input class="form-control" name="guardianName" value="${escapeHtml(p.guardianName || "")}" />
          </div>
          <div class="form-group">
            <label>Guardian Phone</label>
            <input class="form-control" name="guardianPhone" value="${escapeHtml(p.guardianPhone || "")}" />
          </div>
        </div>
        <div class="form-group">
          <label>Address</label>
          <input class="form-control" name="address" value="${escapeHtml(p.address || "")}" />
        </div>
        <hr style="border:none;border-top:1px solid var(--border);margin:1rem 0;" />
        <div class="form-row">
          <div class="form-group">
            <label>Program &amp; Batch</label>
            <input class="form-control" name="program" value="${escapeHtml(a.program || "B.Tech")}" />
          </div>
          <div class="form-group">
            <label>Batch</label>
            <input class="form-control" name="batch" value="${escapeHtml(a.batch || "2024–2028")}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Current Semester</label>
            <input class="form-control" name="currentSemester" value="${escapeHtml(a.currentSemester || "Semester 3")}" />
          </div>
          <div class="form-group">
            <label>Overall CGPA</label>
            <input class="form-control" type="number" step="0.01" name="cgpa" value="${escapeHtml(a.cgpa ?? 8.5)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Total Credits</label>
            <input class="form-control" type="number" name="totalCredits" value="${escapeHtml(a.totalCredits ?? 44)}" />
          </div>
          <div class="form-group">
            <label>Active Backlogs</label>
            <input class="form-control" type="number" name="backlogs" value="${escapeHtml(a.backlogs ?? 0)}" />
          </div>
        </div>
        <div class="form-group">
          <label>Academic Standing</label>
          <input class="form-control" name="standing" value="${escapeHtml(a.standing || "Good Standing")}" />
        </div>
        <div class="form-group">
          <label>Semester-Wise &amp; Subject-Wise Grades (JSON)</label>
          <textarea class="form-control" name="semestersJson" style="min-height:150px;font-family:monospace;font-size:0.76rem;">${escapeHtml(JSON.stringify(a.semesters || [], null, 2))}</textarea>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Save Student Profile</button>
      </form>
    `
  );

  document.getElementById("admin-edit-profile-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    let semesters;
    try {
      semesters = JSON.parse(fd.get("semestersJson") || "[]");
    } catch {
      return showToast("Invalid JSON in Semester-Wise Grades.");
    }
    await api(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: fd.get("name"),
        roll_no: fd.get("roll_no"),
        branch: fd.get("branch"),
        hostel: fd.get("hostel"),
        profile: {
          roomNo: fd.get("roomNo"),
          phone: fd.get("phone"),
          dob: fd.get("dob"),
          bloodGroup: fd.get("bloodGroup"),
          guardianName: fd.get("guardianName"),
          guardianPhone: fd.get("guardianPhone"),
          address: fd.get("address")
        },
        academics: {
          program: fd.get("program"),
          batch: fd.get("batch"),
          currentSemester: fd.get("currentSemester"),
          cgpa: Number(fd.get("cgpa")),
          totalCredits: Number(fd.get("totalCredits")),
          backlogs: Number(fd.get("backlogs")),
          standing: fd.get("standing"),
          semesters
        }
      })
    });
    closeModal();
    showToast(`Updated profile for ${fd.get("name")}!`);
    renderAdmin();
  });
}

/* ==================== ROUTER & INIT ==================== */
async function render() {
  if (activeTab === "notices") await renderNotices();
  else if (activeTab === "marketplace") await renderMarketplace();
  else if (activeTab === "community") await renderCommunity();
  else if (activeTab === "college-info") await renderCollegeInfo();
  else if (activeTab === "profile") await renderProfile();
  else if (activeTab === "admin") await renderAdmin();
  applyStagger();
}

document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.getElementById("brand-home")?.addEventListener("click", () => switchTab("notices"));
document.getElementById("btn-notifications")?.addEventListener("click", openNotificationsModal);
document.getElementById("modal-close")?.addEventListener("click", closeModal);
document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
  if (e.target.id === "modal-backdrop") closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

// Microdose-style cursor spotlight & staggered reveal
document.addEventListener("pointermove", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
  card.style.setProperty("--my", `${e.clientY - rect.top}px`);
});

function applyStagger() {
  document.querySelectorAll("#view-root .card, #view-root .eng-card, #view-root .stat-card").forEach((el, idx) => {
    el.style.animationDelay = `${Math.min(idx * 45, 360)}ms`;
  });
}

(async function init() {
  try {
    const [me, cfg] = await Promise.all([api("/api/auth/me"), api("/api/auth/config")]);
    currentUser = me.user;
    googleClientId = cfg.googleClientId || "";
  } catch {
    currentUser = null;
  }
  renderAuthSlot();
  await render();
  applyStagger();
})();
