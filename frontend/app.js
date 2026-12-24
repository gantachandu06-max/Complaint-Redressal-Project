const DEFAULT_API_BASE = "http://localhost:5000/api";
const storageKeys = {
  token: "civicdesk_token",
  user: "civicdesk_user",
  apiBase: "civicdesk_api_base"
};

const state = {
  token: localStorage.getItem(storageKeys.token),
  user: readStoredUser(),
  complaints: [],
  filter: "all",
  search: "",
  currentComplaint: null,
  authMode: "login",
  toastTimer: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(storageKeys.user) || "null");
  } catch {
    localStorage.removeItem(storageKeys.user);
    return null;
  }
}

function getApiBase() {
  const value = $("#apiBase").value.trim() || DEFAULT_API_BASE;
  return value.replace(/\/+$/, "");
}

function saveAuth(data) {
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem(storageKeys.token, data.token);
  localStorage.setItem(storageKeys.user, JSON.stringify(data.user));
}

function clearAuth() {
  state.token = null;
  state.user = null;
  state.complaints = [];
  localStorage.removeItem(storageKeys.token);
  localStorage.removeItem(storageKeys.user);
  showAuth();
}

async function api(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  let response;
  try {
    response = await fetch(`${getApiBase()}${path}`, {
      ...options,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
  } catch {
    throw new Error("Could not reach the API. Check that the backend is running and the API address is correct.");
  }

  let result = {};
  const responseText = await response.text();
  if (responseText) {
    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(`The API returned an unreadable response (${response.status}).`);
    }
  }

  if (!response.ok) {
    if (response.status === 401 && state.token) {
      clearAuth();
      throw new Error("Your session has expired. Please sign in again.");
    }
    throw new Error(result.message || `The request failed (${response.status}).`);
  }
  return result;
}

function showAuth() {
  $("#appView").hidden = true;
  $("#authView").hidden = false;
  $("#apiBase").value = localStorage.getItem(storageKeys.apiBase) || DEFAULT_API_BASE;
  $("#authPassword").value = "";
  $("#authError").hidden = true;
  setAuthMode("login");
}

function showApp() {
  $("#authView").hidden = true;
  $("#appView").hidden = false;
  const name = state.user?.name || "Community member";
  $("#userName").textContent = name;
  $("#userRole").textContent = state.user?.role === "officer" ? "Community officer" : "Resident";
  $("#userAvatar").textContent = name.trim().charAt(0).toUpperCase() || "U";
  $("#welcomeTitle").textContent = `${greeting()}, ${name.split(/\s+/)[0]}.`;
  $("#welcomeEyebrow").textContent = state.user?.role === "officer" ? "OFFICER WORKSPACE" : "YOUR COMMUNITY, IN VIEW";
  $("#welcomeSubtitle").textContent = state.user?.role === "officer"
    ? "Here’s what’s being reported across your community."
    : "Here’s the latest on the issues you’ve raised.";
  $("#listTitle").textContent = state.user?.role === "officer" ? "Community complaints" : "Recent complaints";
  $("#todayDate").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
  $("#sidebar").classList.remove("is-open");
  loadComplaints();
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function setAuthMode(mode) {
  state.authMode = mode;
  const registering = mode === "register";
  $("#nameField").hidden = !registering;
  $("#authName").required = registering;
  $("#authPassword").autocomplete = registering ? "new-password" : "current-password";
  $("#authTitle").textContent = registering ? "Let’s get you started." : "Good to have you back.";
  $("#authDescription").textContent = registering
    ? "Create an account to report issues and follow their progress."
    : "Sign in to see what’s happening in your community.";
  $("#authSubmit").innerHTML = `${registering ? "Create account" : "Sign in"} <span aria-hidden="true">→</span>`;
  $("#loginTab").classList.toggle("is-active", !registering);
  $("#registerTab").classList.toggle("is-active", registering);
  $("#loginTab").setAttribute("aria-selected", String(!registering));
  $("#registerTab").setAttribute("aria-selected", String(registering));
  $("#authError").hidden = true;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function statusLabel(status) {
  if (status === "in-progress") return "In progress";
  if (status === "resolved") return "Resolved";
  return "Open";
}

function categoryClass(category = "") {
  const value = category.toLowerCase();
  if (value.includes("water") || value.includes("sanitation")) return "mark-water";
  if (value.includes("road") || value.includes("transport")) return "mark-road";
  if (value.includes("electric")) return "mark-electric";
  if (value.includes("safety")) return "mark-safety";
  return "";
}

function categoryIcon(category = "") {
  const value = category.toLowerCase();
  if (value.includes("water") || value.includes("sanitation")) return "≈";
  if (value.includes("road") || value.includes("transport")) return "⌁";
  if (value.includes("electric")) return "ϟ";
  if (value.includes("waste")) return "♲";
  if (value.includes("safety")) return "⌂";
  return "✳";
}

function ownerId(complaint) {
  const submittedBy = complaint.submittedBy;
  return typeof submittedBy === "string" ? submittedBy : submittedBy?._id || submittedBy?.id;
}

function canEdit(complaint) {
  return state.user?.role !== "officer" &&
    String(ownerId(complaint)) === String(state.user?.id || state.user?._id) &&
    complaint.status !== "resolved";
}

function canDelete(complaint) {
  return state.user?.role === "officer" ||
    String(ownerId(complaint)) === String(state.user?.id || state.user?._id);
}

async function loadComplaints() {
  $("#listError").hidden = true;
  $("#complaintList").innerHTML = '<div class="loading-row">Loading your complaints…</div>';
  try {
    const data = await api("/complaints");
    state.complaints = Array.isArray(data.complaints) ? data.complaints : [];
    renderComplaints();
    $("#lastUpdated").textContent = "just now";
  } catch (error) {
    if (!$("#appView").hidden) {
      $("#complaintList").innerHTML = "";
      $("#emptyState").hidden = true;
      $("#listError").textContent = error.message;
      $("#listError").hidden = false;
    } else {
      showToast(error.message, true);
    }
  }
}

function renderComplaints() {
  const all = state.complaints;
  $("#statTotal").textContent = all.length;
  $("#statOpen").textContent = all.filter(item => item.status === "open").length;
  $("#statProgress").textContent = all.filter(item => item.status === "in-progress").length;
  $("#statResolved").textContent = all.filter(item => item.status === "resolved").length;
  $("#navCount").textContent = all.length;
  $("#listCount").textContent = all.length;
  $("#filterAllCount").textContent = all.length;

  const search = state.search.toLowerCase();
  const visible = all.filter(item => {
    const matchesStatus = state.filter === "all" || item.status === state.filter;
    const matchesSearch = !search || [item.title, item.description, item.category, item.status]
      .some(value => String(value || "").toLowerCase().includes(search));
    return matchesStatus && matchesSearch;
  });

  $("#complaintList").innerHTML = visible.map(complaint => {
    const title = escapeHTML(complaint.title || "Untitled complaint");
    const category = escapeHTML(complaint.category || "Uncategorized");
    const status = complaint.status === "resolved" ? "resolved" : complaint.status === "in-progress" ? "in-progress" : "open";
    const reporter = typeof complaint.submittedBy === "object" ? complaint.submittedBy?.name : "";
    const menuItems = [
      `<button type="button" data-action="view" data-id="${escapeHTML(complaint._id)}">View details</button>`,
      canEdit(complaint) ? `<button type="button" data-action="edit" data-id="${escapeHTML(complaint._id)}">Edit report</button>` : "",
      state.user?.role === "officer" && status !== "resolved" ? `<button class="resolve-action" type="button" data-action="resolve" data-id="${escapeHTML(complaint._id)}">Resolve report</button>` : "",
      canDelete(complaint) ? `<button class="danger-action" type="button" data-action="delete" data-id="${escapeHTML(complaint._id)}">Delete report</button>` : ""
    ].filter(Boolean).join("");
    return `<article class="complaint-row">
      <div class="complaint-main">
        <span class="category-mark ${categoryClass(complaint.category)}" aria-hidden="true">${categoryIcon(complaint.category)}</span>
        <div class="complaint-copy">
          <button class="complaint-title" type="button" data-action="view" data-id="${escapeHTML(complaint._id)}">${title}</button>
          <div class="complaint-subline"><span class="complaint-category">${category}</span><span class="meta-dot">·</span><span>${formatDate(complaint.createdAt)}</span>${reporter ? `<span class="meta-dot">·</span><span>${escapeHTML(reporter)}</span>` : ""}${complaint.isEscalated ? '<span class="meta-dot">·</span><span class="escalated-label">Escalated</span>' : ""}</div>
        </div>
      </div>
      <div class="complaint-side">
        <span class="status-pill status-${status}">${statusLabel(status)}</span>
        <details class="row-menu"><summary aria-label="Report actions">···</summary><div class="row-actions">${menuItems}</div></details>
      </div>
    </article>`;
  }).join("");

  const noComplaints = all.length === 0;
  const noMatches = !noComplaints && visible.length === 0;
  $("#emptyState").hidden = !noComplaints && !noMatches;
  $("#emptyTitle").textContent = noMatches ? "No matching reports." : "Nothing here yet.";
  $("#emptyDescription").textContent = noMatches
    ? "Try another search or choose a different status filter."
    : "When you submit a complaint, it’ll show up here.";
  $("#emptyCreateButton").hidden = noMatches || state.user?.role === "officer";
}

function showToast(message, isError = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.add("is-visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3600);
}

function openComplaintForm(complaint = null) {
  state.currentComplaint = complaint;
  $("#complaintForm").reset();
  $("#dialogError").hidden = true;
  $("#complaintId").value = complaint?._id || "";
  $("#dialogEyebrow").textContent = complaint ? "UPDATE YOUR REPORT" : "COMMUNITY REPORT";
  $("#dialogTitle").textContent = complaint ? "Edit complaint" : "New complaint";
  $("#dialogDescription").textContent = complaint
    ? "Update the details so the team has the clearest picture."
    : "Tell us what’s going on. We’ll make sure it reaches the right people.";
  $("#complaintSubmit").innerHTML = `${complaint ? "Save changes" : "Submit report"} <span aria-hidden="true">→</span>`;
  if (complaint) {
    $("#complaintTitle").value = complaint.title || "";
    $("#complaintCategory").value = complaint.category || "";
    $("#complaintDescription").value = complaint.description || "";
  }
  $("#complaintDialog").showModal();
  $("#complaintTitle").focus();
}

function openDetails(complaint) {
  state.currentComplaint = complaint;
  $("#detailTitle").textContent = complaint.title || "Untitled complaint";
  const reporter = typeof complaint.submittedBy === "object" ? complaint.submittedBy?.name : "";
  const category = document.createElement("span");
  category.textContent = complaint.category || "Uncategorized";
  const status = document.createElement("span");
  status.className = `status-pill status-${complaint.status === "resolved" ? "resolved" : complaint.status === "in-progress" ? "in-progress" : "open"}`;
  status.textContent = statusLabel(complaint.status);
  const date = document.createElement("span");
  date.textContent = formatDate(complaint.createdAt);
  const meta = $("#detailMeta");
  meta.replaceChildren(category, status, date);
  if (reporter) {
    const reporterName = document.createElement("span");
    reporterName.textContent = `Reported by ${reporter}`;
    meta.append(reporterName);
  }
  $("#detailDescription").textContent = complaint.description || "No description provided.";
  $("#resolutionText").textContent = complaint.resolutionNote || "";
  const resolvedBy = typeof complaint.resolvedBy === "object" ? complaint.resolvedBy?.name : "";
  $("#resolutionBy").textContent = resolvedBy ? `Resolved by ${resolvedBy}${complaint.resolvedAt ? ` · ${formatDate(complaint.resolvedAt)}` : ""}` : "";
  $("#resolutionPanel").hidden = complaint.status !== "resolved";

  const actions = $("#detailActions");
  actions.replaceChildren();
  const addAction = (label, className, handler) => {
    const button = document.createElement("button");
    button.className = `button ${className}`;
    button.textContent = label;
    button.addEventListener("click", handler);
    actions.append(button);
  };
  if (canEdit(complaint)) {
    addAction("Edit report", "button-outline", () => {
      $("#detailDialog").close();
      openComplaintForm(complaint);
    });
  }
  if (state.user?.role === "officer" && complaint.status !== "resolved") {
    addAction("Resolve report", "button-primary", () => {
      $("#detailDialog").close();
      openResolveForm(complaint);
    });
  }
  if (canDelete(complaint)) {
    addAction("Delete", "button-quiet danger-action", async () => {
      $("#detailDialog").close();
      await deleteComplaint(complaint);
    });
  }
  $("#detailDialog").showModal();
}

function openResolveForm(complaint) {
  $("#resolveForm").reset();
  $("#resolveError").hidden = true;
  $("#resolveComplaintId").value = complaint._id;
  $("#resolveDialog").showModal();
  $("#resolutionNote").focus();
}

async function deleteComplaint(complaint) {
  if (!window.confirm(`Delete “${complaint.title || "this complaint"}”? This action cannot be undone.`)) return;
  try {
    await api(`/complaints/${encodeURIComponent(complaint._id)}`, { method: "DELETE" });
    $("#detailDialog").close();
    showToast("Report deleted.");
    await loadComplaints();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function submitAuth(event) {
  event.preventDefault();
  const errorBox = $("#authError");
  const button = $("#authSubmit");
  errorBox.hidden = true;
  const apiBase = getApiBase();
  if (!/^https?:\/\/.+/i.test(apiBase)) {
    errorBox.textContent = "Enter a valid API address, such as http://localhost:5000/api.";
    errorBox.hidden = false;
    return;
  }
  localStorage.setItem(storageKeys.apiBase, apiBase);
  const body = {
    email: $("#authEmail").value.trim(),
    password: $("#authPassword").value
  };
  if (state.authMode === "register") body.name = $("#authName").value.trim();
  button.disabled = true;
  button.textContent = state.authMode === "register" ? "Creating account…" : "Signing in…";
  try {
    const endpoint = state.authMode === "register" ? "/auth/register" : "/auth/login";
    const result = await api(endpoint, { method: "POST", body });
    if (state.authMode === "register") {
      setAuthMode("login");
      $("#authEmail").value = body.email;
      showToast(result.message || "Account created. You can sign in now.");
    } else {
      if (!result.token || !result.user) throw new Error("The API login response did not include a token and user.");
      saveAuth(result);
      showApp();
      showToast(`Welcome${result.user.name ? `, ${result.user.name.split(/\s+/)[0]}` : ""}.`);
    }
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.innerHTML = `${state.authMode === "register" ? "Create account" : "Sign in"} <span aria-hidden="true">→</span>`;
  }
}

async function submitComplaint(event) {
  event.preventDefault();
  const button = $("#complaintSubmit");
  const errorBox = $("#dialogError");
  errorBox.hidden = true;
  const id = $("#complaintId").value;
  const body = {
    title: $("#complaintTitle").value.trim(),
    category: $("#complaintCategory").value,
    description: $("#complaintDescription").value.trim()
  };
  if (!body.title || !body.category || !body.description) {
    errorBox.textContent = "Please complete all fields before submitting.";
    errorBox.hidden = false;
    return;
  }
  button.disabled = true;
  button.textContent = id ? "Saving…" : "Submitting…";
  try {
    await api(id ? `/complaints/${encodeURIComponent(id)}` : "/complaints", {
      method: id ? "PUT" : "POST",
      body
    });
    $("#complaintDialog").close();
    showToast(id ? "Your report was updated." : "Your report has been submitted.");
    await loadComplaints();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.innerHTML = `${id ? "Save changes" : "Submit report"} <span aria-hidden="true">→</span>`;
  }
}

async function submitResolution(event) {
  event.preventDefault();
  const button = $("#resolveSubmit");
  const errorBox = $("#resolveError");
  const resolutionNote = $("#resolutionNote").value.trim();
  errorBox.hidden = true;
  if (!resolutionNote) {
    errorBox.textContent = "A resolution note is required.";
    errorBox.hidden = false;
    return;
  }
  button.disabled = true;
  button.textContent = "Saving resolution…";
  try {
    await api(`/complaints/${encodeURIComponent($("#resolveComplaintId").value)}/resolve`, {
      method: "PATCH",
      body: { resolutionNote }
    });
    $("#resolveDialog").close();
    showToast("Report marked as resolved.");
    await loadComplaints();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.innerHTML = 'Mark resolved <span aria-hidden="true">✓</span>';
  }
}

$("#loginTab").addEventListener("click", () => setAuthMode("login"));
$("#registerTab").addEventListener("click", () => setAuthMode("register"));
$("#authForm").addEventListener("submit", submitAuth);
$("#complaintForm").addEventListener("submit", submitComplaint);
$("#resolveForm").addEventListener("submit", submitResolution);
$("#createButton").addEventListener("click", () => openComplaintForm());
$("#emptyCreateButton").addEventListener("click", () => openComplaintForm());
$("#refreshButton").addEventListener("click", loadComplaints);
$("#footerRefresh").addEventListener("click", loadComplaints);
$("#profileButton").addEventListener("click", () => {
  if (window.confirm("Sign out of CivicDesk?")) clearAuth();
});
$("#mobileMenu").addEventListener("click", () => $("#sidebar").classList.toggle("is-open"));
$("#dashboardNav").addEventListener("click", () => {
  state.filter = "all";
  $$(".filter-tab").forEach(button => button.classList.toggle("is-selected", button.dataset.filter === "all"));
  renderComplaints();
  $("#sidebar").classList.remove("is-open");
});
$("#complaintsNav").addEventListener("click", () => {
  $("#complaintSection").scrollIntoView({ behavior: "smooth" });
  $("#sidebar").classList.remove("is-open");
});
$("#searchInput").addEventListener("input", event => {
  state.search = event.target.value.trim();
  renderComplaints();
});
$$(".filter-tab").forEach(button => button.addEventListener("click", () => {
  state.filter = button.dataset.filter;
  $$(".filter-tab").forEach(tab => tab.classList.toggle("is-selected", tab === button));
  renderComplaints();
}));

$("#complaintList").addEventListener("click", async event => {
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;
  const { action, id } = actionButton.dataset;
  const complaint = state.complaints.find(item => String(item._id) === String(id));
  actionButton.closest("details")?.removeAttribute("open");
  if (!complaint) return;
  if (action === "view") openDetails(complaint);
  if (action === "edit") openComplaintForm(complaint);
  if (action === "resolve") openResolveForm(complaint);
  if (action === "delete") await deleteComplaint(complaint);
});

$$("[data-close-dialog]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
$$("dialog").forEach(dialog => dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
}));
document.addEventListener("keydown", event => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) && !$(".app-shell").hidden) {
    event.preventDefault();
    $("#searchInput").focus();
  }
  if (event.key === "Escape") $("#sidebar").classList.remove("is-open");
});

$("#apiBase").value = localStorage.getItem(storageKeys.apiBase) || DEFAULT_API_BASE;
if (state.token && state.user) showApp();
else showAuth();
