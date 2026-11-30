// ================== 0. WHO IS LOGGED IN? ==================
// login.js saves the user in localStorage ("remember me") or sessionStorage (until the tab closes).
// If nobody is saved, go back to the login page.
const savedUser = localStorage.getItem("wasteless_user") || sessionStorage.getItem("wasteless_user");
if (!savedUser) {
  window.location.href = "login.html";
}
const currentUser = savedUser ? JSON.parse(savedUser) : null;

// Managers pick which clinic they're looking at (remembered until the tab closes)
function viewingClinicId() {
  if (!currentUser || currentUser.role !== "manager") return null;
  return Number(sessionStorage.getItem("wasteless_view_clinic")) || currentUser.clinic_id || null;
}

function showUser(user) {
  if (!user) return;
  // "Amina Bello" -> "AB"
  const initials = user.name.split(" ").map(word => word[0]).join("").slice(0, 2).toUpperCase();
  document.querySelector("#user-initials").textContent = initials;
  document.querySelector("#user-name").textContent = user.name;
  document.querySelector("#clinic-name").textContent = user.clinic;
}
showUser(currentUser);

document.querySelector("#logout").addEventListener("click", () => {
  localStorage.removeItem("wasteless_user");
  sessionStorage.removeItem("wasteless_user");
    sessionStorage.removeItem("wasteless_view_clinic");
  window.location.href = "login.html";
});


// ================== ICONS ==================
// Small "mini" icons from Heroicons (20 solid, MIT licence), used inside messages.
const ICONS = {
  warning: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clip-rule="evenodd"/></svg>`,
  danger: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M4.214 3.227a.75.75 0 0 0-1.156-.955 8.97 8.97 0 0 0-1.856 3.825.75.75 0 0 0 1.466.316 7.47 7.47 0 0 1 1.546-3.186ZM16.942 2.272a.75.75 0 0 0-1.157.955 7.47 7.47 0 0 1 1.547 3.186.75.75 0 0 0 1.466-.316 8.971 8.971 0 0 0-1.856-3.825Z"/><path fill-rule="evenodd" d="M10 2a6 6 0 0 0-6 6c0 1.887-.454 3.665-1.257 5.234a.75.75 0 0 0 .515 1.076 32.91 32.91 0 0 0 3.256.508 3.5 3.5 0 0 0 6.972 0 32.903 32.903 0 0 0 3.256-.508.75.75 0 0 0 .515-1.076A11.448 11.448 0 0 1 16 8a6 6 0 0 0-6-6Zm0 14.5a2 2 0 0 1-1.95-1.557 33.54 33.54 0 0 0 3.9 0A2 2 0 0 1 10 16.5Z" clip-rule="evenodd"/></svg>`,
  done: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z" clip-rule="evenodd"/></svg>`,
  expired: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22Z" clip-rule="evenodd"/></svg>`
};


// ================== SETTINGS ==================
// While the backend isn't ready, USE_MOCK = true uses mockSimulate() from mock-data.js.
// When the API works, change USE_MOCK to false and put the backend address in API_BASE.
const USE_MOCK = false;
// Where the backend runs: set in config.js (falls back to your laptop)
const API_BASE = (typeof BACKEND_URL !== "undefined" ? BACKEND_URL : "http://localhost:8000").replace(/\/+$/, "");
const API_URL = API_BASE + "/api/simulate";
const VIAL_REFRESH_SECONDS = 30;                 // reload vials from the backend this often
const CURRENCY = "$";                            // shown before prices and costs; change to "₦", "KSh", ...

// 1234.5 -> "$1,234.50"
function money(amount) {
  return CURRENCY + Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// A vial turns orange below this many hours, and red below DANGER_HOURS.
const WARNING_HOURS = 2;
const DANGER_HOURS = 1;

// Variables shared by several functions
let vials = [];             // the open vials we are counting down
let timerId = null;         // id from setInterval, so we can stop the old timer


// ================== 1. TALK TO THE BACKEND ==================
// api("/api/vials", { method: "POST", body: {...} }) -> the JSON the backend sent back.
// Sends our login token, turns errors into messages people can read.
async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (currentUser && currentUser.token) headers["Authorization"] = "Bearer " + currentUser.token;
  // Managers can look at any clinic; the backend ignores this for staff
  const viewing = viewingClinicId();
  if (viewing) headers["X-Clinic-Id"] = String(viewing);

  let response;
  try {
    response = await fetch(API_BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (networkError) {
    // fetch() only throws when it can't reach the server at all
    throw new Error(`The backend isn't reachable at ${API_BASE}. Check that it is running.`);
  }

  // 401 = not logged in or the token expired: clear it and go back to the login page
  if (response.status === 401) {
    localStorage.removeItem("wasteless_user");
    sessionStorage.removeItem("wasteless_user");
    sessionStorage.removeItem("wasteless_view_clinic");
    window.location.href = "login.html";
    throw new Error("Your session has expired. Please log in again.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // FastAPI puts its message in "detail" (a list when a field is invalid)
    let detail = data.detail;
    if (Array.isArray(detail)) detail = detail.map(d => d.msg).join("; ");
    throw new Error(typeof detail === "string" ? detail : `The server answered with error ${response.status}.`);
  }
  return data;
}

async function getSimulation(inputs) {
  if (USE_MOCK) {
    return mockSimulate(inputs);
  }
  return api("/api/simulate", { method: "POST", body: inputs });
}


// ================== 2. READ THE FORM ==================
function readForm() {
  const vaccine = document.querySelector("#vaccine_type").value;
  return {
    vaccine_type: vaccine,
    doses_per_vial: vaccine === "BCG" ? 20 : 10,
    num_clinics: Number(document.querySelector("#num_clinics").value),
    daily_expected_patients: Number(document.querySelector("#daily_expected_patients").value),
    expiry_hours: Number(document.querySelector("#expiry_hours").value),
    cost_per_vial_usd: Number(document.querySelector("#cost_per_vial_usd").value)
  };
}


// ================== 3. SHOW THE STAT CARDS ==================
function showSummary(data) {
  // Spotify-style: each result as a short sentence with the key number in big type
  const m = data.summary_metrics;
  const clinics = data.input.num_clinics.toLocaleString();
  const oneInEvery = pct => (pct > 0 ? `about 1 in every ${Math.max(1, Math.round(100 / pct))}` : "none");
  document.querySelector("#im-heading").textContent =
    `Estimate: what WasteLess could change across ${clinics} clinic${data.input.num_clinics === 1 ? "" : "s"}, every month`;

  document.querySelector("#impact-stories").innerHTML = [
    storyCard(`${m.doses_saved.toLocaleString()} doses saved`,
      "every month, compared with clinics where children just walk in whenever they come.", "navy", true),
    storyCard(`${m.baseline_wastage_pct}% → ${m.optimized_wastage_pct}%`,
      `of opened vaccine thrown away. Today that's ${oneInEvery(m.baseline_wastage_pct)} doses; ` +
      `with WasteLess, ${oneInEvery(m.optimized_wastage_pct)}.`, "teal"),
    storyCard(`${m.additional_children_immunized.toLocaleString()} more children`,
      "could be vaccinated every month with the doses that would have been thrown away.", "green"),
    storyCard("$" + Math.round(m.procurement_savings_usd).toLocaleString(),
      "saved on vaccine purchases every month.", "light"),
    storyCard(`${m.vials_spared.toLocaleString()} vials`,
      `that don't need to be bought, shipped or kept cold, and ${m.estimated_waste_kg_avoided} kg less medical waste.`, "light")
  ].join("");
}


// ================== 5. HOW TO BOOK CHILDREN (plain sentences) ==================
function showCohorts(cohorts) {
  const box = document.querySelector("#cohort-list");
  if (!cohorts.length) {
    box.innerHTML = `<p class="empty-note">No booking suggestion for these settings.</p>`;
    return;
  }
  const doses = Number(document.querySelector("#vaccine_type").value === "BCG" ? 20 : 10);
  box.innerHTML = cohorts.map(c => {
    const capacity = c.vials_needed * doses;
    const left = Math.max(0, capacity - c.predicted_arrivals);
    return `
      <div class="im-slot">
        <div class="im-time">${escapeHtml(c.window_label)}</div>
        <p>Book <strong>${c.booked_patients} ${c.booked_patients === 1 ? "child" : "children"}</strong>. About <strong>${c.predicted_arrivals}</strong> will come,
           so open <strong>${plural(c.vials_needed, "vial")}</strong>${left ? ` (${plural(left, "dose")} would be left over)` : " (every dose used)"}.</p>
      </div>`;
  }).join("");
}


// ================== 6. OPEN-VIAL COUNTDOWN ==================
// Sample-data vials (USE_MOCK = true): turn "hours_left" into an exact end time.
function startVials(openVials) {
  const now = Date.now();
  setVials(openVials.map(v => ({
    ...v,
    expiresAt: now + v.hours_left * 60 * 60 * 1000 // hours -> milliseconds
  })));
}

// Show these vials and redraw the countdown every second
function setVials(list) {
  vials = list;
  clearInterval(timerId);
  renderVials();
  timerId = setInterval(renderVials, 1000);
}

// A vial from the backend (GET /api/vials) -> the shape renderVials() draws.
// We use seconds_left (not expires_at) so a wrong clock on this computer can't break the countdown.
function fromApi(v) {
  return {
    id: v.id,
    vial_id: `${v.vaccine_name} · ${v.lot_number}`,
    vaccine: v.vaccine_name,
    doses_remaining: v.doses_left,
    doses_total: v.doses_total,
    status: "active",
    expiresAt: Date.now() + v.seconds_left * 1000,
    opened_at: v.opened_at,
    opened_by: v.opened_by,
    limit_hours: (Date.parse(v.expires_at) - Date.parse(v.opened_at)) / 3600000   // this vial's time limit
  };
}

// 6 -> "6 hours", 672 -> "28 days"
function limitText(hours) {
  if (hours >= 24 && hours % 24 === 0) return plural(hours / 24, "day");
  return plural(hours, "hour");
}

// Real vials (USE_MOCK = false): open ones and expired ones that still need discarding
async function loadVials() {
  try {
    const all = await api("/api/vials?status=all");
    const current = all.filter(v => v.status === "open" || v.status === "expired");
    setVials(current.map(fromApi));
    showError(null);
    if (typeof loadPlan === "function") loadPlan();   // today's plan uses the same numbers
  } catch (error) {
    showError(error.message, "Couldn't load the vials.");
  }
}

// Make typed text safe to put inside HTML: "<b>" shows as text, not bold
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// "2026-11-29T08:15:00+00:00" -> "09:15" in this computer's time
function clockTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// plural(1, "dose") -> "1 dose", plural(3, "dose") -> "3 doses"
function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// 5400000 ms -> "01:30:00"
function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  // Vials that last days (e.g. 28-day liquid vaccines): "27 d 04 h"
  if (totalSeconds >= 86400) {
    const d = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    return `${d} d ${String(hours).padStart(2, "0")} h`;
  }
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map(n => String(n).padStart(2, "0")).join(":");
}

function renderVials() {
  const list = document.querySelector("#vial-list");
  list.innerHTML = "";
  const alerts = [];

  if (vials.length === 0) {
    list.innerHTML = `<p class="empty-note">No open vials. Register one above when you open it.</p>`;
  }

  vials.forEach((v, index) => {
    const msLeft = v.expiresAt - Date.now();
    const hoursLeft = msLeft / 3600000;
    const usedUp = v.doses_remaining === 0;
    const expired = msLeft <= 0;

    // Decide the card colour and message
    let cls = "";
    let message = "";   // text under the card
    let icon = "";      // which icon goes in front of it
    if (usedUp) {
      cls = "done used";
      message = "All doses used";
      icon = ICONS.done;
    } else if (expired) {
      cls = "done";
      message = `Time limit passed · ${plural(v.doses_remaining, "dose")} left. Discard this vial.`;
      icon = ICONS.expired;
    } else if (hoursLeft < DANGER_HOURS) {
      cls = "danger";
      message = "Under 1 hour left. Call standby patients.";
      icon = ICONS.danger;
      alerts.push(v);
    } else if (hoursLeft < WARNING_HOURS || v.status === "expiring_soon_fill_queue") {
      cls = "warning";
      message = "Expiring soon. Fill the queue.";
      icon = ICONS.warning;
      alerts.push(v);
    }

    const percentLeft = (v.doses_remaining / v.doses_total) * 100;

    const card = document.createElement("div");
    card.className = "vial " + cls;
    card.innerHTML = `
      <div class="vial-top">
        <span class="vial-id">${escapeHtml(v.vial_id)}</span>
        <span class="timer">${usedUp ? "--:--:--" : formatTime(msLeft)}</span>
      </div>
      ${v.opened_at ? `<p class="vial-meta">Opened ${clockTime(v.opened_at)} by ${escapeHtml(v.opened_by)}</p>` : ""}
      ${v.limit_hours > 24 ? `<p class="vial-meta vial-keep">Can be used for ${limitText(Math.round(v.limit_hours))}: keep at 2–8 °C, discard sooner if the VVM changes or contamination is suspected.${usedUp || expired ? "" : nextSessionNote(v)}</p>` : ""}
      <div class="progress"><div class="progress-fill" style="width:${percentLeft}%"></div></div>
      <div class="vial-bottom">
        <span>${v.doses_remaining} of ${v.doses_total} doses left</span>
        <span class="vial-actions">
          ${usedUp ? "" : `<button class="btn btn-small btn-discard" data-discard="${index}">Discard</button>`}
          <button class="btn btn-small" data-index="${index}" ${usedUp || expired || v.busy ? "disabled" : ""}>+1 dose given</button>
          ${usedUp || expired || USE_MOCK ? "" : `<button class="btn btn-small btn-ghost" data-several="${index}" title="Record several doses at once">+ several</button>`}
        </span>
      </div>
      ${message ? `<p class="vial-msg">${icon}<span>${message}</span></p>` : ""}`;
    list.appendChild(card);
  });

  showAlerts(alerts);
}

// One click listener on the whole list handles every "+1 dose given" button
document.querySelector("#vial-list").addEventListener("click", async event => {
  const button = event.target.closest("button[data-index]");
  if (!button) return; // the click wasn't on a button
  const vial = vials[button.dataset.index];

  if (USE_MOCK) {
    vial.doses_remaining -= 1;
    renderVials();
    return;
  }

  // Save the dose in the backend, then show what the backend says is left
  vial.busy = true;   // keeps the button disabled so a double-click doesn't count twice
  renderVials();
  try {
    const updated = await api(`/api/vials/${vial.id}/doses`, { method: "POST", body: { count: 1 } });
    Object.assign(vial, fromApi(updated));
    if (typeof loadPlan === "function") loadPlan();
    showError(null);
  } catch (error) {
    showError(error.message, "Couldn't save that dose.");
  }
  vial.busy = false;
  renderVials();
});


// ================== 7. NOTIFICATION CENTER (bell) + SUMMARY STRIP ==================
// Everything that needs attention, in one place: open vials running out, vials past their limit,
// and stock warnings from GET /api/stock (filled in by section 15). The bell shows how many are new
// and opens the full list, most urgent first, with a button to deal with each item.
let stockAlerts = [];
let vialAlertCount = 0;
let npFilter = "all";
let npSignature = "";        // re-draw the list only when the alerts themselves change
let npSeen = loadSeen();     // alerts already looked at, so the badge only counts new ones

function loadSeen() {
  try { return new Set(JSON.parse(sessionStorage.getItem("wasteless_seen_alerts") || "[]")); }
  catch (e) { return new Set(); }
}
function saveSeen() {
  try { sessionStorage.setItem("wasteless_seen_alerts", JSON.stringify([...npSeen])); } catch (e) { /* fine */ }
}

// How each kind of alert looks and what its button does
const ALERT_KINDS = {
  vial_expired:  { group: "vials", level: "red",    title: "Past its time limit",   action: "Go to vial",          page: "vials" },
  vial_danger:   { group: "vials", level: "red",    title: "Under 1 hour left",     action: "Go to vial",          page: "vials" },
  vial_warning:  { group: "vials", level: "orange", title: "Running out of time",   action: "Go to vial",          page: "vials" },
  expired:       { group: "stock", level: "red",    title: "Expired stock",         action: "Remove on Stock page", page: "stock" },
  expiry_risk:   { group: "stock", level: "orange", title: "Will expire unused",    action: "Open Stock",          page: "stock" },
  expiring_soon: { group: "stock", level: "amber",  title: "Expiring soon",         action: "Open Stock",          page: "stock" },
  low_stock:     { group: "stock", level: "blue",   title: "Low stock",             action: "Record a delivery",   page: "stock" },
};
const LEVEL_ORDER = { red: 0, orange: 1, amber: 2, blue: 3 };

// One list of everything, most urgent first
function collectAlerts(alertVials) {
  const items = [];
  const expiredVials = vials.filter(v => v.doses_remaining > 0 && v.expiresAt <= Date.now());
  expiredVials.forEach(v => items.push({
    key: "vx-" + v.id, kind: "vial_expired", vialId: v.id,
    html: `<strong>${escapeHtml(v.vial_id)}</strong> still has ${plural(v.doses_remaining, "dose")} but its time limit has passed. Discard it and record the reason.`,
  }));
  alertVials.forEach(v => {
    const danger = v.expiresAt - Date.now() < DANGER_HOURS * 3600000;
    items.push({
      key: "v-" + v.id + (danger ? "-d" : "-w"), kind: danger ? "vial_danger" : "vial_warning", vialId: v.id, expiresAt: v.expiresAt,
      html: `<strong>${escapeHtml(v.vial_id)}</strong>: <span class="np-timer" data-expires="${v.expiresAt}">${formatTime(v.expiresAt - Date.now())}</span> left with ${plural(v.doses_remaining, "dose")}. ${danger ? "Call standby patients now." : "Call walk-ins or standby patients."}`,
    });
  });
  stockAlerts.forEach(a => items.push({ key: "s-" + a.kind + "-" + a.message, kind: a.kind, html: escapeHtml(a.message) }));
  items.forEach(i => (i.meta = ALERT_KINDS[i.kind] || ALERT_KINDS.expiring_soon));
  items.sort((a, b) => LEVEL_ORDER[a.meta.level] - LEVEL_ORDER[b.meta.level]);
  return items;
}

let npItems = [];

function showAlerts(alertVials) {
  const banner = document.querySelector("#alert-banner");
  const bellCount = document.querySelector("#bell-count");
  vialAlertCount = alertVials.length;
  npItems = collectAlerts(alertVials);
  const unseen = npItems.filter(i => !npSeen.has(i.key)).length;

  bellCount.textContent = unseen;
  bellCount.classList.toggle("hidden", unseen === 0);
  document.querySelector("#bell").setAttribute("aria-label",
    npItems.length ? `Notifications: ${npItems.length}, ${unseen} new` : "Notifications: none");

  // Red number on the mobile "Vials" tab (open vials only)
  const tabBadge = document.querySelector("#tab-badge");
  const vialCount = npItems.filter(i => i.meta.group === "vials").length;
  tabBadge.textContent = vialCount;
  tabBadge.classList.toggle("hidden", vialCount === 0);

  // No banner at the top any more: the bell (with its red number) is the one place for alerts
  banner.classList.add("hidden");

  // The panel: redraw when the list changes, otherwise just tick the countdowns
  const signature = npItems.map(i => i.key).join("|") + "#" + npFilter;
  if (signature !== npSignature) {
    npSignature = signature;
    renderPanel();
  } else {
    document.querySelectorAll("#np-list .np-timer").forEach(t => {
      t.textContent = formatTime(Number(t.dataset.expires) - Date.now());
    });
  }
}

function renderPanel() {
  const list = document.querySelector("#np-list");
  const summary = document.querySelector("#np-summary");
  const counts = { all: npItems.length, vials: 0, stock: 0 };
  npItems.forEach(i => counts[i.meta.group]++);
  document.querySelectorAll(".np-filter").forEach(b => {
    const name = { all: "All", vials: "Open vials", stock: "Stock" }[b.dataset.filter];
    b.textContent = counts[b.dataset.filter] ? `${name} (${counts[b.dataset.filter]})` : name;
    b.classList.toggle("on", b.dataset.filter === npFilter);
  });
  summary.textContent = npItems.length === 0 ? "Nothing needs attention right now."
    : `${plural(npItems.length, "thing")} to check, most urgent first.`;

  const shown = npItems.filter(i => npFilter === "all" || i.meta.group === npFilter);
  if (shown.length === 0) {
    list.innerHTML = `<div class="np-empty">${ICONS.done}<p>${npItems.length ? "Nothing here." : "All clear. Alerts about vials running out and stock problems will show up here."}</p></div>`;
    return;
  }
  list.innerHTML = shown.map((i, n) => `
    <div class="np-item np-${i.meta.level}">
      <span class="np-dot" aria-hidden="true"></span>
      <div class="np-body">
        <p class="np-title">${i.meta.title}${npSeen.has(i.key) ? "" : ' <span class="np-new">New</span>'}</p>
        <p class="np-text">${i.html}</p>
        <button type="button" class="np-action" data-n="${npItems.indexOf(i)}">${i.meta.action} →</button>
      </div>
    </div>`).join("");
}

function openPanel() {
  const panel = document.querySelector("#notif-panel");
  panel.classList.remove("hidden");
  document.querySelector("#np-backdrop").classList.remove("hidden");
  document.querySelector("#bell").setAttribute("aria-expanded", "true");
  npSignature = "";      // draw fresh, with "New" tags
  showAlerts(vials.filter(v => {
    const left = v.expiresAt - Date.now();
    return v.doses_remaining > 0 && left > 0 && (left < WARNING_HOURS * 3600000 || v.status === "expiring_soon_fill_queue");
  }));
  // Opening the panel counts as having seen everything in it (the "New" tags stay until it closes)
  npItems.forEach(i => npSeen.add(i.key));
  saveSeen();
  document.querySelector("#bell-count").classList.add("hidden");
  document.querySelector("#np-close").focus();
}

function closePanel() {
  document.querySelector("#notif-panel").classList.add("hidden");
  document.querySelector("#np-backdrop").classList.add("hidden");
  document.querySelector("#bell").setAttribute("aria-expanded", "false");
  npSignature = "";
}

document.querySelector("#bell").addEventListener("click", event => {
  event.stopPropagation();
  document.querySelector("#notif-panel").classList.contains("hidden") ? openPanel() : closePanel();
});
document.querySelector("#np-close").addEventListener("click", closePanel);
document.querySelector("#np-backdrop").addEventListener("click", closePanel);
document.addEventListener("keydown", event => { if (event.key === "Escape") closePanel(); });
document.addEventListener("click", event => {
  const panel = document.querySelector("#notif-panel");
  if (!panel.classList.contains("hidden") && !panel.contains(event.target) && !event.target.closest("#strip-view")) closePanel();
});
document.querySelector("#alert-banner").addEventListener("click", event => {
  if (event.target.closest("#strip-view")) { event.stopPropagation(); openPanel(); }
});
document.querySelector(".np-filters").addEventListener("click", event => {
  const button = event.target.closest(".np-filter");
  if (!button) return;
  event.stopPropagation();
  npFilter = button.dataset.filter;
  npSignature = "";
  renderPanel();
});
document.querySelector("#np-list").addEventListener("click", event => {
  const button = event.target.closest(".np-action");
  if (!button) return;
  const item = npItems[Number(button.dataset.n)];
  closePanel();
  if (!item) return;
  const page = item.meta.page === "stock" && !PAGES.stock ? "vials" : item.meta.page;
  showPage(page);
  // Bring the right thing into view
  let target = null;
  if (item.vialId != null) {
    const index = vials.findIndex(v => v.id === item.vialId);
    target = index >= 0 ? document.querySelectorAll("#vial-list .vial")[index] : null;
  } else if (item.kind === "low_stock") {
    target = document.querySelector("#stock-form");
  } else {
    target = document.querySelector("#st-list");
  }
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("flash");
    setTimeout(() => target.classList.remove("flash"), 1600);
  }
});


// ================== 8. PAGES ==================
// Every section has data-page="home" / "vials" / "cohorts" / "settings".
// showPage() adds the class "off-page" to sections that don't belong to the chosen page,
// and the CSS hides "off-page" sections.
// Title and subtitle shown in the header for each page
const PAGES = {
  home:     { title: "Home",       subtitle: "What needs doing today" },
  vials:    { title: "Open Vials", subtitle: "Opened multi-dose vials and time left before discard" },
  cohorts:  { title: "Impact",     subtitle: "Your clinic's real results, and an estimate for many clinics" },
  settings: { title: "Settings",   subtitle: "Simulation inputs sent to the optimizer" }
};

function showPage(pageName) {
  document.querySelectorAll("[data-page]").forEach(section => {
    section.classList.toggle("off-page", section.dataset.page !== pageName);
  });
  // Highlight the chosen link in BOTH the sidebar and the bottom tab bar
  document.querySelectorAll("[data-tab]").forEach(link => {
    link.classList.toggle("active", link.dataset.tab === pageName);
  });
  document.querySelector("#page-title").textContent = PAGES[pageName].title;
  document.querySelector("#page-subtitle").textContent = PAGES[pageName].subtitle;
  window.scrollTo(0, 0);
}

// The same click code works for the sidebar (computers) and the tab bar (phones)
document.querySelectorAll(".nav, #tabbar").forEach(menu => {
  menu.addEventListener("click", event => {
    // closest() finds the link even if you clicked the icon inside it
    const link = event.target.closest("[data-tab]");
    if (!link) return;
    event.preventDefault(); // stop href="#" from jumping the page
    showPage(link.dataset.tab);
  });
});

showPage("home"); // start on the Home tab


// ================== 9. PUT IT ALL TOGETHER ==================
function showError(message, title = "Couldn't run the simulation.") {
  const banner = document.querySelector("#error-banner");
  if (!message) {
    banner.classList.add("hidden");
    return;
  }
  banner.innerHTML = ICONS.expired + `<span><strong>${title}</strong> ${escapeHtml(message)}</span>`;
  banner.classList.remove("hidden");
}

async function runSimulation() {
  const button = document.querySelector("#run-btn");
  button.disabled = true;
  button.textContent = "Running…";

  try {
    const data = await getSimulation(readForm());
    showError(null);
    showSummary(data);
    showCohorts(data.cohorts);
    if (USE_MOCK) startVials(data.open_vials);   // real vials come from loadVials()
  } catch (error) {
    showError(error.message);
    console.error(error);
  } finally {
    button.disabled = false;
    button.textContent = "Run simulation";
  }
}

// Show a "Sample data" label while we're not using the real API
document.querySelector("#sample-badge").classList.toggle("hidden", !USE_MOCK);

// When the form is submitted, stop the page reloading and run the simulation
document.querySelector("#sim-form").addEventListener("submit", event => {
  event.preventDefault();
  runSimulation();
  showPage("cohorts"); // jump to the simulation results
});

// Run once when the page first opens
runSimulation();


// ================== 10. OPEN A NEW VIAL ==================
// Staff type the vaccine name. If it's not in the list yet, two extra boxes appear
// (doses per vial, hours usable) and the vaccine is saved for next time.
const openVialForm = document.querySelector("#open-vial-form");
const openVialMsg = document.querySelector("#ov-msg");
const ovVaccine = document.querySelector("#ov-vaccine");
const ovPrice = document.querySelector("#ov-price");
const ovNew = document.querySelector("#ov-new");
let vaccineList = [];

function formMessage(text, kind) {
  openVialMsg.textContent = text;
  openVialMsg.className = "form-msg " + (kind || "");
}

// A new vaccine needs its doses per vial and hours usable. Returns a message, or "" if fine.
function newVaccineProblem(name, doses, hours) {
  if (findVaccine(name)) return "";
  if (!(doses >= 1)) return `How many doses are in one ${name} vial?`;
  if (!(hours > 0)) return `How long can an opened ${name} vial be used?`;
  return "";
}

// The vaccine with this name, saved first if it's new
async function ensureVaccine(name, doses, hours) {
  const found = findVaccine(name);
  if (found) return found;
  const created = await api("/api/vaccines", {
    method: "POST",
    body: { name, doses_per_vial: doses, open_limit_hours: hours }
  });
  vaccineList.push(created);
  return created;
}

// "bcg" finds "BCG"
function findVaccine(name) {
  const wanted = name.trim().toLowerCase();
  return vaccineList.find(v => v.name.toLowerCase() === wanted);
}

// Fill the suggestions under the vaccine box from GET /api/vaccines
async function loadVaccines() {
  try {
    vaccineList = await api("/api/vaccines");   // the pickers read this list when tapped
  } catch (error) {
    formMessage(error.message, "error");
  }
}

// ---- "Can be used for": the vaccine's normal limit by default, or what the vial / manufacturer says ----
const ovLimit = document.querySelector("#ov-limit");
const ovLimitUnit = document.querySelector("#ov-limit-unit");
const ovLimitHint = document.querySelector("#ov-limit-hint");

function limitHours() {
  const value = Number(ovLimit.value);
  return ovLimitUnit.value === "days" ? value * 24 : value;
}

function showLimit(hours) {
  const inDays = hours >= 24 && hours % 24 === 0;
  ovLimit.value = inDays ? hours / 24 : hours;
  ovLimitUnit.value = inDays ? "days" : "hours";
}

function refreshLimit() {
  const match = findVaccine(ovVaccine.value);
  if (match) {
    if (ovLimit.dataset.edited !== "1") showLimit(match.open_limit_hours);
    ovLimitHint.textContent = `Normal for ${match.name}: ${limitText(match.open_limit_hours)} after opening. ` +
      "Change it only if the vial or manufacturer says something different.";
  } else if (ovVaccine.value.trim()) {
    ovLimitHint.textContent = "New vaccine: set how long an opened vial can be used (check the vial or leaflet). It's saved for next time.";
  } else {
    ovLimitHint.textContent = "Pick a vaccine to see its normal time limit.";
  }
}
ovLimit.addEventListener("input", () => { ovLimit.dataset.edited = "1"; });
ovLimitUnit.addEventListener("change", () => { ovLimit.dataset.edited = "1"; });

// Fill the price box for them (typing a price yourself always wins)
function autoPrice(value) {
  if (value == null) return;
  if (ovPrice.value === "" || ovPrice.dataset.auto === "1") {
    ovPrice.value = value;
    ovPrice.dataset.auto = "1";
  }
}

// As they type: known vaccine -> show its stock batches / last price; new vaccine -> ask for its details
ovVaccine.addEventListener("input", () => {
  const match = findVaccine(ovVaccine.value);
  ovNew.classList.toggle("hidden", !ovVaccine.value.trim() || Boolean(match));
  ovLimit.dataset.edited = "";      // a different vaccine: show its normal limit again
  refreshLimit();
  refreshBatchPicker();
  if (match && !selectedBatch()) autoPrice(match.last_price);
});
ovPrice.addEventListener("input", () => { ovPrice.dataset.auto = ""; });

// ---- Batch picker: vials come out of stock, soonest expiry first ----
const ovBatch = document.querySelector("#ov-batch");
const ovLot = document.querySelector("#ov-lot");

function selectedBatch() {
  if (document.querySelector("#ov-batch-wrap").classList.contains("hidden") || !ovBatch.value) return null;
  return stockBatches().find(b => String(b.id) === ovBatch.value) || null;
}

// Usable batches (not expired, vials left) for the vaccine typed in the box
function stockBatches() {
  const match = findVaccine(ovVaccine.value);
  if (!match || !stockData) return [];
  const entry = stockData.vaccines.find(v => v.vaccine_id === match.id);
  return entry ? entry.batches.filter(b => b.status !== "expired" && b.vials_left > 0) : [];
}

function refreshBatchPicker() {
  const batches = stockBatches();
  const wrap = document.querySelector("#ov-batch-wrap");
  wrap.classList.toggle("hidden", batches.length === 0);
  const keep = ovBatch.value;
  ovBatch.innerHTML = batches.map(b =>
    `<option value="${b.id}">${escapeHtml(b.lot_number)} · expires ${escapeHtml(b.expiry_date)} · ${plural(b.vials_left, "vial")} left</option>`
  ).join("") + `<option value="">Not from stock (type the lot number)</option>`;
  if (batches.some(b => String(b.id) === keep)) ovBatch.value = keep;   // otherwise the first = soonest expiry
  if (batches.length === 0) ovBatch.value = "";
  applyBatchChoice();
}

function applyBatchChoice() {
  const batch = selectedBatch();
  document.querySelector("#ov-lot-wrap").classList.toggle("hidden", Boolean(batch));
  if (batch) {
    ovLot.value = batch.lot_number;
    autoPrice(batch.price_per_vial);
  } else if (ovLot.dataset.fromBatch) {
    ovLot.value = "";
  }
  ovLot.dataset.fromBatch = batch ? "1" : "";
}
ovBatch.addEventListener("change", applyBatchChoice);

openVialForm.addEventListener("submit", async event => {
  event.preventDefault(); // stop the page reloading
  const name = ovVaccine.value.trim();
  const lot = ovLot.value.trim();
  const batch = selectedBatch();
  const openedInput = document.querySelector("#ov-opened").value; // "2026-11-29T09:15" or ""
  if (!name) return formMessage("Please type the vaccine name.", "error");
  if (!batch && !lot) return formMessage("Please enter the batch / lot number from the vial.", "error");

  const doses = Number(document.querySelector("#ov-doses").value);
  const hours = limitHours();
  if (!(hours > 0)) return formMessage("How long can this opened vial be used? Check the vial or leaflet.", "error");
  if (hours > 30 * 24) return formMessage("The time limit can't be more than 30 days.", "error");
  const problem = newVaccineProblem(name, doses, hours);
  if (problem) return formMessage(problem, "error");

  const button = document.querySelector("#ov-btn");
  button.disabled = true;
  try {
    const vaccine = await ensureVaccine(name, doses, hours);   // saves it first if it's new
    const body = batch
      ? { batch_id: batch.id, clinic: currentUser ? currentUser.clinic : null }   // one vial out of stock
      : { vaccine_id: vaccine.id, lot_number: lot, clinic: currentUser ? currentUser.clinic : null };
    if (ovPrice.value !== "") body.price_per_vial = Number(ovPrice.value);
    // Only send a time limit when it differs from the vaccine's normal one (e.g. the manufacturer says so)
    if (hours !== vaccine.open_limit_hours) body.open_limit_hours = hours;
    // The time box has no timezone; new Date() reads it as this computer's time,
    // and toISOString() sends it with one. Empty = the backend uses "now".
    if (openedInput) body.opened_at = new Date(openedInput).toISOString();

    const vial = await api("/api/vials", { method: "POST", body });
    formMessage(`Registered ${vial.vaccine_name} · ${vial.lot_number}. Countdown started.` +
                (batch ? " One vial taken from stock." : ""), "ok");
    openVialForm.reset();
    ovPrice.dataset.auto = "";
    ovLimit.dataset.edited = "";
    showLimit(6);
    refreshLimit();
    ovNew.classList.add("hidden");
    await Promise.all([loadVials(), loadVaccines(), loadStock()]);
    refreshBatchPicker();
  } catch (error) {
    formMessage(error.message, "error");
  } finally {
    button.disabled = false;
  }
});

if (USE_MOCK) {
  // Sample-data mode has no database to save vials in
  document.querySelector("#open-vial-card").classList.add("hidden");
} else {
  loadVaccines();
  loadVials();
  setInterval(loadVials, VIAL_REFRESH_SECONDS * 1000);
}


// ================== 11. DISCARD A VIAL ==================
// "Discard" on a card opens a pop-up asking why. Every dose left is recorded as wasted.
const discardDialog = document.querySelector("#discard-dialog");
const discardForm = document.querySelector("#discard-form");
const discardReason = document.querySelector("#discard-reason");
const discardNotes = document.querySelector("#discard-notes");
const discardError = document.querySelector("#discard-error");
let vialToDiscard = null;

document.querySelector("#vial-list").addEventListener("click", event => {
  const button = event.target.closest("button[data-discard]");
  if (!button) return;
  vialToDiscard = vials[button.dataset.discard];
  const expired = vialToDiscard.expiresAt <= Date.now();

  document.querySelector("#discard-title").textContent = "Discard " + vialToDiscard.vial_id;
  document.querySelector("#discard-sub").textContent =
    `${plural(vialToDiscard.doses_remaining, "dose")} will be recorded as wasted.`;
  // An expired vial was almost certainly thrown away because of the time limit
  discardReason.value = expired ? "time_limit_exceeded" : "unused_doses";
  discardNotes.value = "";
  discardError.textContent = "";
  updateNotesHint();
  discardDialog.showModal();
});

// "Other" needs a note explaining it
function updateNotesHint() {
  document.querySelector("#notes-hint").textContent = discardReason.value === "other" ? "(required)" : "(optional)";
}
discardReason.addEventListener("change", updateNotesHint);

document.querySelector("#discard-cancel").addEventListener("click", () => discardDialog.close());

discardForm.addEventListener("submit", async event => {
  event.preventDefault();   // keep the pop-up open until the backend says OK
  if (!vialToDiscard) return;
  if (discardReason.value === "other" && !discardNotes.value.trim()) {
    discardError.textContent = "Please add a note explaining the reason.";
    return;
  }

  // Sample-data mode: no backend, just take the vial off the list
  if (USE_MOCK) {
    vials = vials.filter(v => v !== vialToDiscard);
    renderVials();
    discardDialog.close();
    return;
  }

  const button = document.querySelector("#discard-confirm");
  button.disabled = true;
  try {
    const result = await api(`/api/vials/${vialToDiscard.id}/discard`, {
      method: "POST",
      body: { reason: discardReason.value, notes: discardNotes.value.trim() || null }
    });
    discardDialog.close();
    const vialMsg = document.querySelector("#vial-msg");
    const worth = result.cost != null ? `, worth ${money(result.cost)}` : "";   // only when a price was recorded
    vialMsg.textContent = `Discarded ${vialToDiscard.vial_id}: ${plural(result.doses_wasted, "dose")} recorded as wasted${worth}.`;
    vialMsg.className = "form-msg ok";
    await loadVials();
  } catch (error) {
    discardError.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});




// ================== 12. STORY HELPERS (Home + Wastage pages) ==================
// Spotify-style: plain sentences with the key number in bold, instead of charts.
const WEEKDAY = iso => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "long" });
const SHORT_DAY = iso => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });

// 39 wasted of 277 -> "1 in every 7"
function oneIn(wasted, given) {
  if (!wasted) return null;
  return `1 in every ${Math.max(1, Math.round((wasted + given) / wasted))}`;
}

// One story card: big bold headline + a short line under it
function storyCard(big, line, tone = "navy", wide = false) {
  return `<div class="story story-${tone}${wide ? " story-wide" : ""}">
            <p class="story-big">${big}</p>
            <p class="story-line">${line}</p>
          </div>`;
}

// Cost line, honest about vials without a recorded price
function costNote(priced, total) {
  if (priced === total) return "";
  return ` (${priced} of ${plural(total, "discarded vial")} had a price recorded)`;
}


// ================== 13. DASHBOARD PAGE (was "Wastage") ==================
// "How are we doing?": this week so far, the weekly recap, wastage over 7/30/90 days, stock health
// and the discard log. Internally the page is still called "wastage" (data-page="wastage").
(function () {
  if (USE_MOCK) return;   // the sample-data mode has no wastage records

  // Heroicons "chart-bar" (solid 24, MIT licence), same style as the other menu icons
  const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.375 2.625a1.875 1.875 0 0 0-1.875 1.875v15a1.875 1.875 0 0 0 1.875 1.875h.75a1.875 1.875 0 0 0 1.875-1.875v-15a1.875 1.875 0 0 0-1.875-1.875h-.75ZM9.75 8.625c0-1.036.84-1.875 1.875-1.875h.75c1.036 0 1.875.84 1.875 1.875v11.25c0 1.035-.84 1.875-1.875 1.875h-.75a1.875 1.875 0 0 1-1.875-1.875V8.625ZM3 13.125c0-1.036.84-1.875 1.875-1.875h.75c1.036 0 1.875.84 1.875 1.875v6.75c0 1.035-.84 1.875-1.875 1.875h-.75A1.875 1.875 0 0 1 3 19.875v-6.75Z"/></svg>`;
  const OLD_TRASH_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M16.5 4.478v.227a48.816 48.816 0 0 1 3.878.512.75.75 0 1 1-.256 1.478l-.209-.035-1.005 13.07a3 3 0 0 1-2.991 2.77H8.084a3 3 0 0 1-2.991-2.77L4.087 6.66l-.209.035a.75.75 0 0 1-.256-1.478A48.567 48.567 0 0 1 7.5 4.705v-.227c0-1.564 1.213-2.9 2.816-2.951a52.662 52.662 0 0 1 3.369 0c1.603.051 2.815 1.387 2.815 2.951Zm-6.136-1.452a51.196 51.196 0 0 1 3.273 0C14.39 3.05 15 3.684 15 4.478v.113a49.488 49.488 0 0 0-6 0v-.113c0-.794.609-1.428 1.364-1.452Zm-.355 5.945a.75.75 0 1 0-1.5.058l.347 9a.75.75 0 1 0 1.499-.058l-.346-9Zm5.48.058a.75.75 0 1 0-1.498-.058l-.347 9a.75.75 0 0 0 1.5.058l.345-9Z" clip-rule="evenodd"/></svg>`;

  // Menu items (sidebar on computers, tab bar on phones)
  document.querySelector('.nav [data-tab="vials"]').insertAdjacentHTML("afterend", `<a href="#" data-tab="wastage">${ICON} Dashboard</a>`);
  document.querySelector('#tabbar [data-tab="vials"]').insertAdjacentHTML("afterend", `<button class="tab" data-tab="wastage">${ICON}Dashboard</button>`);
  PAGES.wastage = { title: "Dashboard", subtitle: "How your hospital is doing: this week, past weeks, and where waste comes from" };

  // The page
  document.querySelector("#recap-card").insertAdjacentHTML("afterend", `
    <div class="card off-page" data-page="wastage">
      <div class="card-head wl-head">
        <h2 id="wl-heading">Wastage: last 7 days</h2>
        <div class="wl-periods" role="group" aria-label="Period">
          <button class="wl-period active" data-days="7">7 days</button>
          <button class="wl-period" data-days="30">30 days</button>
          <button class="wl-period" data-days="90">90 days</button>
        </div>
      </div>
      <p class="form-msg error" id="wl-error"></p>
      <div class="stories" id="wl-stories"></div>
    </div>

    <div class="card off-page" data-page="wastage" id="stock-health-card">
      <div class="card-head">
        <h2>Stock health</h2>
        <a href="#" class="muted hd-link" id="sh-open">Open Stock →</a>
      </div>
      <div id="stock-health"><p class="empty-note">Loading…</p></div>
    </div>

    <div class="card off-page" data-page="wastage">
      <h2>Discard log</h2>
      <div class="table-wrap">
        <table class="table wl-table">
          <thead><tr><th>When</th><th>Vaccine · lot</th><th>Doses</th><th>Reason</th><th>By</th><th>Worth</th></tr></thead>
          <tbody id="wl-records"></tbody>
        </table>
      </div>
    </div>`);

  let days = 7;
  const whenLabel = iso => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  async function loadWastage() {
    const error = document.querySelector("#wl-error");
    try {
      // getTimezoneOffset() is minutes BEHIND UTC, so flip the sign (Lagos -> 60)
      const r = await api(`/api/wastage?days=${days}&tz_offset=${-new Date().getTimezoneOffset()}`);
      error.textContent = "";
      document.querySelector("#wl-heading").textContent = `Wastage: last ${days} days`;
      showStories(r);
      showRecords(r.records);
    } catch (err) {
      error.textContent = "Couldn't load the wastage report. " + err.message;
    }
  }

  function showStories(r) {
    const box = document.querySelector("#wl-stories");
    const clinicDays = r.by_day.filter(d => d.given > 0);
    if (r.doses_given + r.doses_wasted === 0) {
      box.innerHTML = `<p class="empty-note">No vials were used or discarded in the last ${r.days} days.</p>`;
      return;
    }
    // Same tidy tiles as the weekly recap: label on top, number, short note
    const tiles = [];
    const tile = (label, value, note, tone = "") => tiles.push(
      `<div class="rc-tile ${tone}"><p class="rc-label">${label}</p><p class="rc-value">${value}</p><p class="rc-note">${note}</p></div>`);

    tile("Doses thrown away", r.doses_wasted.toLocaleString(),
      `from ${plural(r.vials_discarded, "discarded vial")}; ${r.doses_given.toLocaleString()} doses given`, r.doses_wasted ? "" : "good");
    tile("Wastage rate", `${r.wastage_pct}%`, r.doses_wasted ? `${oneIn(r.doses_wasted, r.doses_given)} opened doses` : "nothing wasted", r.doses_wasted ? "" : "good");
    if (r.cost != null) tile("Cost of waste", money(r.cost), `from recorded prices${costNote(r.priced_discards, r.vials_discarded)}`);
    else if (r.vials_discarded) tile("Cost of waste", "Unknown", "no prices recorded on these vials");
    if (r.by_reason.length) {
      const top = r.by_reason[0];
      tile("Main cause", `<span class="rc-long">${escapeHtml(top.label)}</span>`, `${Math.round(top.doses / r.doses_wasted * 100)}% of wasted doses`);
    }
    const worstVaccine = r.by_vaccine.find(v => v.doses_wasted > 0);
    if (worstVaccine) tile("Most wasted vaccine", escapeHtml(worstVaccine.vaccine),
      `${plural(worstVaccine.doses_wasted, "dose")} (${worstVaccine.wastage_pct}% of its opened doses)`);
    if (clinicDays.length) {
      const clean = clinicDays.filter(d => d.wasted === 0).length;
      tile("Zero-waste days", `${clean} of ${clinicDays.length}`, "vaccination days with no waste", clean === clinicDays.length ? "good" : "");
    }
    const worstDay = r.by_day.reduce((a, d) => (d.wasted > a.wasted ? d : a), { wasted: 0 });
    if (worstDay.wasted > 0) tile("Toughest day", SHORT_DAY(worstDay.date), `${plural(worstDay.wasted, "dose")} wasted`);

    box.innerHTML = `<div class="rc-tiles">${tiles.join("")}</div>`;
  }

  function showRecords(records) {
    const body = document.querySelector("#wl-records");
    body.innerHTML = records.length === 0
      ? `<tr><td colspan="6" class="empty-note">No vials discarded in this period.</td></tr>`
      : records.map(r => `
        <tr>
          <td>${whenLabel(r.recorded_at)}</td>
          <td><strong>${escapeHtml(r.vaccine)}</strong> · ${escapeHtml(r.lot_number)}</td>
          <td>${r.doses_wasted}</td>
          <td>${escapeHtml(r.reason_label)}${r.notes ? `<br><span class="muted">${escapeHtml(r.notes)}</span>` : ""}</td>
          <td>${escapeHtml(r.recorded_by)}</td>
          <td>${r.cost != null ? money(r.cost) : '<span class="muted">no price</span>'}</td>
        </tr>`).join("");
  }

  // Reload each time the page is opened, and when the period changes
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="wastage"]')) { loadWastage(); renderStockHealth(); }
  });
  document.querySelector("#sh-open").addEventListener("click", event => {
    event.preventDefault();
    showPage("stock");
  });
  document.querySelector(".wl-periods").addEventListener("click", event => {
    const button = event.target.closest("[data-days]");
    if (!button) return;
    days = Number(button.dataset.days);
    document.querySelectorAll(".wl-period").forEach(b => b.classList.toggle("active", b === button));
    loadWastage();
  });
})();


// ================== 14. HOME PAGE: TODAY'S REAL NUMBERS ==================
// Reads GET /api/dashboard. Refreshes every 30 seconds and whenever Home is opened.
(function () {
  const homeBox = document.querySelector("#hd-expiring");
  if (USE_MOCK) {
    homeBox.innerHTML = `<p class="empty-note">Connect the backend (USE_MOCK = false) to see real numbers.</p>`;
    return;
  }
  const timeLeft = s => s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`
                      : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`;

  async function loadDashboard() {
    try {
      const d = await api(`/api/dashboard?tz_offset=${-new Date().getTimezoneOffset()}`);
      showCards(d);
      showStories(d);
      showExpiring(d.expiring_next);
    } catch (error) {
      homeBox.innerHTML = `<p class="form-msg error">Couldn't load today's numbers. ${escapeHtml(error.message)}</p>`;
    }
  }

  function showCards(d) {
    // ---- Home: what needs doing right now ----
    document.querySelector("#hd-open").textContent = d.open_vials;
    document.querySelector("#hd-open-sub").textContent =
      d.open_vials ? `${plural(d.doses_left_open, "dose")} ready to use` : "No vials open";

    document.querySelector("#hd-given").textContent = d.doses_given_today.toLocaleString();
    document.querySelector("#hd-given-sub").textContent = d.doses_given_today ? "Keep the queue moving" : "Nothing recorded yet today";

    const attention = d.expiring_soon + d.expired_waiting;
    document.querySelector("#hd-attn").textContent = attention;
    const notes = [];
    if (d.expiring_soon) notes.push(`${d.expiring_soon} under 2 h left`);
    if (d.expired_waiting) notes.push(`${d.expired_waiting} past the limit, discard`);
    document.querySelector("#hd-attn-sub").textContent = notes.length ? notes.join(" · ") : "All open vials are fine";
    document.querySelector("#hd-attn-card").classList.toggle("alarm", attention > 0);

    // ---- Dashboard: this week so far (resets every Monday) ----
    document.querySelector("#db-given").textContent = d.doses_given_week.toLocaleString();
    let givenSub = "since Monday";
    if (d.doses_given_prev_week) givenSub += ` · last week: ${d.doses_given_prev_week.toLocaleString()}`;
    document.querySelector("#db-given-sub").textContent = givenSub;

    document.querySelector("#db-wasted").textContent = `${d.wastage_pct_week}%`;
    document.querySelector("#db-wasted-sub").textContent = d.doses_wasted_week
      ? `${plural(d.doses_wasted_week, "dose")} from opened vials thrown away`
      : (d.doses_given_week ? "Nothing thrown away so far" : "Nothing recorded yet this week");
    const trend = document.querySelector("#db-trend");
    const hadLastWeek = d.doses_given_prev_week + d.doses_wasted_prev_week > 0;
    if (hadLastWeek && d.doses_given_week + d.doses_wasted_week > 0) {
      const change = Math.round((d.wastage_pct_week - d.wastage_pct_prev_week) * 10) / 10;
      trend.className = "trend-pill " + (change < 0 ? "good" : change > 0 ? "bad" : "same");
      trend.textContent = change < 0 ? `▼ Better than last week (${d.wastage_pct_prev_week}%)`
                        : change > 0 ? `▲ Worse than last week (${d.wastage_pct_prev_week}%)` : "● Same as last week";
    } else {
      trend.className = "";
      trend.textContent = "";
    }

    // Cost only from prices staff recorded; never a guess
    if (d.cost_wasted_week != null) {
      document.querySelector("#db-cost").textContent = money(d.cost_wasted_week);
      document.querySelector("#db-cost-sub").textContent = "from recorded prices" + costNote(d.priced_discards_week, d.discards_week);
    } else {
      document.querySelector("#db-cost").textContent = "–";
      document.querySelector("#db-cost-sub").textContent = d.discards_week ? "no prices recorded on this week's discarded vials" : "nothing discarded this week";
    }
  }

  function showStories(d) {
    const box = document.querySelector("#hd-stories");
    if (!box) return;   // the "Last 7 days" card was replaced by the weekly recap
    const lines = [];

    // Doses given (and vs last week)
    let given = `Your team gave <strong>${plural(d.doses_given_week, "dose")}</strong> this week.`;
    if (d.doses_given_prev_week) {
      const diff = d.doses_given_week - d.doses_given_prev_week;
      if (diff) given += ` That's ${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week.`;
    }
    lines.push(given);

    // Waste
    if (d.doses_wasted_week === 0) {
      lines.push(`<strong>Not a single dose</strong> was thrown away this week.`);
    } else {
      lines.push(`<strong>${plural(d.doses_wasted_week, "dose")}</strong> were thrown away: about <strong>${oneIn(d.doses_wasted_week, d.doses_given_week)}</strong> taken out of opened vials.`);
    }

    // Compared with last week
    if (d.doses_given_prev_week + d.doses_wasted_prev_week > 0 && d.wastage_pct_week !== d.wastage_pct_prev_week) {
      const better = d.wastage_pct_week < d.wastage_pct_prev_week;
      lines.push(`Wastage is <strong class="${better ? "good" : "bad"}">${better ? "down" : "up"} from ${d.wastage_pct_prev_week}% to ${d.wastage_pct_week}%</strong> compared with last week.`);
    }

    // Busiest day
    const busiest = d.last_7_days.reduce((a, b) => (b.given > a.given ? b : a));
    if (busiest.given > 0) lines.push(`Your busiest day was <strong>${WEEKDAY(busiest.date)}</strong>, with ${plural(busiest.given, "dose")} given.`);

    // Why
    if (d.top_reason_week) lines.push(`Most waste came from <strong>${escapeHtml(d.top_reason_week.toLowerCase())}</strong> (${d.top_reason_share}% of wasted doses).`);

    // What it cost
    if (d.cost_wasted_week != null) {
      lines.push(`That waste was worth <strong>${money(d.cost_wasted_week)}</strong>${costNote(d.priced_discards_week, d.discards_week)}.`);
    } else if (d.discards_week) {
      lines.push(`Record the price paid when you open a vial to see what waste costs.`);
    }

    box.innerHTML = lines.map(l => `<p class="hd-story">${l}</p>`).join("");
  }

  function showExpiring(list) {
    if (list.length === 0) {
      homeBox.innerHTML = `<p class="empty-note">No open vials right now.</p>`;
      return;
    }
    homeBox.innerHTML = list.map(v => {
      const hours = v.seconds_left / 3600;
      const level = hours < DANGER_HOURS ? "danger" : hours < WARNING_HOURS ? "warning" : "";
      const over = v.seconds_left <= 0;
      return `
        <div class="hd-vial ${over ? "danger" : level}">
          <div>
            <strong>${escapeHtml(v.vaccine_name)}</strong> <span class="muted">· ${escapeHtml(v.lot_number)}</span>
            <p class="muted">${plural(v.doses_left, "dose")} left</p>
          </div>
          <div class="hd-right">
            <span class="hd-time">${over ? "Time's up" : timeLeft(v.seconds_left)}</span>
            ${over ? `<button type="button" class="btn btn-small btn-discard" data-goto-vials>Discard</button>`
                   : v.doses_left > 0 ? `<button type="button" class="btn btn-small" data-dose="${v.id}">+1 dose</button>` : ""}
          </div>
        </div>`;
    }).join("");
  }

  // "+1 dose" straight from Home
  homeBox.addEventListener("click", async event => {
    if (event.target.closest("[data-goto-vials]")) { showPage("vials"); return; }
    const button = event.target.closest("[data-dose]");
    if (!button) return;
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      await api(`/api/vials/${button.dataset.dose}/doses`, { method: "POST", body: { count: 1 } });
      showError(null);
    } catch (error) {
      showError(error.message, "Couldn't save that dose.");
    }
    loadDashboard();
    if (typeof loadVials === "function") loadVials();
    if (typeof loadPlan === "function") loadPlan();
  });

  // "All open vials →" link
  document.querySelector("[data-goto]").addEventListener("click", event => {
    event.preventDefault();
    showPage(event.currentTarget.dataset.goto);
  });

  // Reload when Home is opened, and every 30 seconds
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="home"], [data-tab="wastage"]')) loadDashboard();
  });
  loadDashboard();
  setInterval(loadDashboard, VIAL_REFRESH_SECONDS * 1000);
})();


// ================== 15. STOCK PAGE ==================
// Record deliveries (batches of unopened vials), see what's on the shelf,
// and get warned about low stock and expiring batches (in the red banner).
let stockData = null;   // last GET /api/stock answer, also used by the open-vial batch picker

async function loadStock() {
  if (USE_MOCK) return;
  try {
    stockData = await api("/api/stock");
    stockAlerts = stockData.alerts;
    renderStock();
    if (typeof renderStockHealth === "function") renderStockHealth();
    refreshBatchPicker();
    renderVials();          // redraws the banner with the stock warnings
  } catch (error) {
    const box = document.querySelector("#st-list");
    if (box) box.innerHTML = `<p class="form-msg error">Couldn't load stock. ${escapeHtml(error.message)}</p>`;
  }
}

function renderStock() {
  const box = document.querySelector("#st-list");
  if (!box || !stockData) return;
  if (stockData.vaccines.length === 0) {
    box.innerHTML = `<p class="empty-note">Nothing in stock yet. Record a delivery above.</p>`;
    return;
  }
  const expiryText = b => b.days_to_expiry < 0 ? `expired ${-b.days_to_expiry} d ago`
                        : b.days_to_expiry === 0 ? "expires today" : `in ${b.days_to_expiry} days`;
  box.innerHTML = stockData.vaccines.map(v => `
    <div class="st-vaccine">
      <div class="st-head">
        <div>
          <h3>${escapeHtml(v.vaccine)}</h3>
          <p class="muted">${plural(v.vials_in_stock, "unopened vial")} · ${plural(v.doses_in_stock, "dose")}${v.vials_used_per_week != null ? ` · you use about ${v.vials_used_per_week} a week` : ""}</p>
        </div>
        ${v.low_stock ? `<span class="pill low">Low stock</span>` : `<span class="pill good">In stock</span>`}
      </div>
      ${v.batches.length === 0 ? `<p class="empty-note">No vials left. Record a delivery to restock.</p>` : `
      <div class="table-wrap">
        <table class="table st-table">
          <thead><tr><th>Lot</th><th>Manufacturer</th><th>Expiry</th><th>Vials left</th><th>Price / vial</th><th></th></tr></thead>
          <tbody>
            ${v.batches.map(b => `
              <tr class="st-${b.status}">
                <td><strong>${escapeHtml(b.lot_number)}</strong></td>
                <td>${b.manufacturer ? escapeHtml(b.manufacturer) : '<span class="muted">–</span>'}</td>
                <td>${escapeHtml(b.expiry_date)}<br><span class="st-when">${expiryText(b)}</span></td>
                <td>${b.vials_left} <span class="muted">of ${b.vials_received}</span>${b.vials_at_risk ? `<br><span class="st-risk">${b.vials_at_risk} may expire unused</span>` : ""}</td>
                <td>${b.price_per_vial != null ? money(b.price_per_vial) : '<span class="muted">–</span>'}</td>
                <td>${b.status === "expired"
                      ? `<button class="btn btn-small btn-discard" data-remove-batch="${b.id}">Remove expired</button>`
                      : `<button class="btn btn-small btn-ghost" data-transfer-batch="${b.id}">Transfer</button>`}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`}
    </div>`).join("");
}

(function () {
  if (USE_MOCK) return;   // the sample-data mode has no stock

  // Heroicons "archive-box" (solid 24, MIT licence)
  const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.375 3C2.339 3 1.5 3.84 1.5 4.875v.75c0 1.036.84 1.875 1.875 1.875h17.25c1.035 0 1.875-.84 1.875-1.875v-.75C22.5 3.839 21.66 3 20.625 3H3.375Z"/><path fill-rule="evenodd" d="m3.087 9 .54 9.176A3 3 0 0 0 6.62 21h10.757a3 3 0 0 0 2.995-2.824L20.913 9H3.087Zm6.163 3.75A.75.75 0 0 1 10 12h4a.75.75 0 0 1 0 1.5h-4a.75.75 0 0 1-.75-.75Z" clip-rule="evenodd"/></svg>`;

  // Menu items, right after Open Vials
  document.querySelector('.nav [data-tab="vials"]').insertAdjacentHTML("afterend", `<a href="#" data-tab="stock">${ICON} Stock</a>`);
  document.querySelector('#tabbar [data-tab="vials"]').insertAdjacentHTML("afterend", `<button class="tab" data-tab="stock">${ICON}Stock</button>`);
  PAGES.stock = { title: "Stock", subtitle: "Unopened vials on the shelf, by batch" };

  // The page
  document.querySelector("#vials").insertAdjacentHTML("afterend", `
    <section class="card off-page" data-page="stock">
      <h2>Record a delivery</h2>
      <form id="stock-form" class="inline-form">
        <label>Vaccine (type or pick)
          <input type="text" id="rs-vaccine" maxlength="100" placeholder="e.g. BCG" autocomplete="off" />
        </label>
        <label>Batch / lot number
          <input type="text" id="rs-lot" maxlength="50" placeholder="as printed on the box" />
        </label>
        <label>Manufacturer (optional)
          <input type="text" id="rs-maker" maxlength="100" placeholder="e.g. Serum Institute" />
        </label>
        <label>Expiry date
          <input type="date" id="rs-expiry" />
        </label>
        <label>Number of vials
          <input type="number" id="rs-vials" min="1" placeholder="e.g. 20" />
        </label>
        <label>Price paid per vial (optional)
          <input type="number" id="rs-price" min="0" step="0.01" placeholder="What you paid" />
        </label>
        <div class="ov-new hidden" id="rs-new">
          <p class="ov-new-title">New vaccine. Tell us about it once and it's saved for next time.</p>
          <label>Doses per vial
            <input type="number" id="rs-doses" min="1" max="100" placeholder="e.g. 10" />
          </label>
          <label>Can be used for (after opening)
            <span class="limit-row">
              <input type="number" id="rs-hours" min="0.5" step="0.5" value="6" />
              <select id="rs-hours-unit"><option value="hours">hours</option><option value="days">days</option></select>
            </span>
          </label>
        </div>
        <button type="submit" class="btn" id="rs-btn">Add to stock</button>
      </form>
      <p class="form-msg" id="rs-msg"></p>
    </section>

    <div class="card off-page" data-page="stock">
      <h2>On the shelf</h2>
      <div id="st-list"><p class="empty-note">Loading…</p></div>
    </div>`);

  const msg = document.querySelector("#rs-msg");
  const say = (text, kind) => { msg.textContent = text; msg.className = "form-msg " + (kind || ""); };
  const rsVaccine = document.querySelector("#rs-vaccine");

  rsVaccine.addEventListener("input", () => {
    document.querySelector("#rs-new").classList.toggle("hidden", !rsVaccine.value.trim() || Boolean(findVaccine(rsVaccine.value)));
  });

  document.querySelector("#stock-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = rsVaccine.value.trim();
    const lot = document.querySelector("#rs-lot").value.trim();
    const expiry = document.querySelector("#rs-expiry").value;          // "2027-03-31"
    const vials = Number(document.querySelector("#rs-vials").value);
    const price = document.querySelector("#rs-price").value;
    if (!name) return say("Please type the vaccine name.", "error");
    if (!lot) return say("Please enter the batch / lot number from the box.", "error");
    if (!expiry) return say("Please enter the expiry date printed on the box.", "error");
    if (!(vials >= 1)) return say("How many vials were delivered?", "error");
    const doses = Number(document.querySelector("#rs-doses").value);
    const hours = Number(document.querySelector("#rs-hours").value) *
                  (document.querySelector("#rs-hours-unit").value === "days" ? 24 : 1);
    const problem = newVaccineProblem(name, doses, hours);
    if (problem) return say(problem, "error");

    const button = document.querySelector("#rs-btn");
    button.disabled = true;
    try {
      const vaccine = await ensureVaccine(name, doses, hours);
      const body = {
        vaccine_id: vaccine.id, lot_number: lot, expiry_date: expiry, vials,
        manufacturer: document.querySelector("#rs-maker").value.trim() || null
      };
      if (price !== "") body.price_per_vial = Number(price);
      const batch = await api("/api/batches", { method: "POST", body });
      say(`Added ${plural(vials, "vial")} of ${batch.vaccine_name} (lot ${batch.lot_number}). ` +
          `${plural(batch.vials_left, "vial")} of this lot now in stock.`, "ok");
      event.target.reset();
      document.querySelector("#rs-new").classList.add("hidden");
      await Promise.all([loadStock(), loadVaccines()]);
    } catch (error) {
      say(error.message, "error");
    } finally {
      button.disabled = false;
    }
  });

  // "Remove expired" on a batch: counted as wastage (reason: expired stock)
  document.querySelector("#st-list").addEventListener("click", async event => {
    const button = event.target.closest("[data-remove-batch]");
    if (!button) return;
    button.disabled = true;
    try {
      const batch = await api(`/api/batches/${button.dataset.removeBatch}/discard-expired`, { method: "POST" });
      say(`Removed expired lot ${batch.lot_number} from stock. It's recorded on the Wastage page as expired stock.`, "ok");
      await loadStock();
    } catch (error) {
      say(error.message, "error");
      button.disabled = false;
    }
  });

  // Load now, when the page is opened, and every 30 seconds
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="stock"]')) loadStock();
  });
  loadStock();
  setInterval(loadStock, VIAL_REFRESH_SECONDS * 1000);
})();


// ================== 16. SEVERAL DOSES AT ONCE ==================
// "+ several" on a vial card: record e.g. 5 doses in one go (the same as clicking "+1" five times).
(function () {
  const dialog = document.querySelector("#doses-dialog");
  const count = document.querySelector("#doses-count");
  const errorText = document.querySelector("#doses-error");
  let vial = null;

  document.querySelector("#vial-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-several]");
    if (!button) return;
    vial = vials[button.dataset.several];
    document.querySelector("#doses-title").textContent = "Doses given: " + vial.vial_id;
    document.querySelector("#doses-sub").textContent = `${plural(vial.doses_remaining, "dose")} left in this vial.`;
    count.max = vial.doses_remaining;
    count.value = "";
    errorText.textContent = "";
    dialog.showModal();
    count.focus();
  });
  document.querySelector("#doses-cancel").addEventListener("click", () => dialog.close());

  document.querySelector("#doses-form").addEventListener("submit", async event => {
    event.preventDefault();
    const n = Number(count.value);
    if (!Number.isInteger(n) || n < 1) return (errorText.textContent = "Enter how many doses, e.g. 5.");
    if (n > vial.doses_remaining) return (errorText.textContent = `Only ${plural(vial.doses_remaining, "dose")} left in this vial.`);
    const button = document.querySelector("#doses-confirm");
    button.disabled = true;
    try {
      const updated = await api(`/api/vials/${vial.id}/doses`, { method: "POST", body: { count: n } });
      Object.assign(vial, fromApi(updated));
      dialog.close();
      renderVials();
      showError(null);
      if (typeof loadPlan === "function") loadPlan();
    } catch (error) {
      errorText.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
})();


// ================== 17. TODAY'S SESSION PLAN ==================
// Staff enter today's expected children per vaccine. The backend works out, from their numbers,
// how many vials to open, what would be left over, stock, and the real show-up rate on past days.
async function loadPlan() {
  if (USE_MOCK) return;
  try {
    const plan = await api(`/api/plan?tz_offset=${-new Date().getTimezoneOffset()}`);
    renderPlan(plan);
  } catch (error) {
    document.querySelector("#plan-list").innerHTML =
      `<p class="form-msg error">Couldn't load today's plan. ${escapeHtml(error.message)}</p>`;
  }
}

function renderPlan(plan) {
  document.querySelector("#plan-date").textContent =
    new Date(plan.date + "T12:00:00").toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  const box = document.querySelector("#plan-list");
  if (plan.items.length === 0) {
    box.innerHTML = `<p class="empty-note">No plan for today yet. Add each vaccine you're giving today.</p>`;
    return;
  }
  box.innerHTML = plan.items.map(item => {
    const headline = item.expected_children === 0 ? "Nothing to open"
      : item.still_to_come === 0 ? "All done"
      : item.new_vials_needed === 0 ? "No new vial needed"
      : `Open ${plural(item.new_vials_needed, "new vial")}`;
    const tone = item.enough_stock === false ? "danger" : item.still_to_come === 0 ? "done" : "";
    return `
      <div class="plan-item ${tone}">
        <div class="plan-top">
          <div>
            <h3>${escapeHtml(item.vaccine)}</h3>
            <p class="muted">${item.doses_per_vial} doses per vial · ${item.given_today} given today · ${item.still_to_come} still to come</p>
          </div>
          <div class="plan-headline">${headline}</div>
        </div>
        <ul class="plan-advice">${item.advice.map(a => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
        <div class="plan-edit">
          <label>Expected
            <input type="number" min="0" max="10000" value="${item.expected_children}" data-plan-vaccine="${item.vaccine_id}" />
          </label>
          <button class="btn btn-small btn-ghost" data-plan-remove="${item.id}">Remove</button>
        </div>
      </div>`;
  }).join("");
}

(function () {
  if (USE_MOCK) {
    document.querySelector("#plan-card").classList.add("hidden");
    return;
  }
  const msg = document.querySelector("#pl-msg");
  const say = (text, kind) => { msg.textContent = text; msg.className = "form-msg " + (kind || ""); };
  const tz = () => -new Date().getTimezoneOffset();

  async function savePlan(vaccineId, children) {
    await api("/api/plan", { method: "POST", body: { vaccine_id: vaccineId, expected_children: children, tz_offset: tz() } });
    await loadPlan();
  }

  document.querySelector("#plan-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = document.querySelector("#pl-vaccine").value.trim();
    const children = Number(document.querySelector("#pl-children").value);
    if (!name) return say("Please type the vaccine name.", "error");
    const vaccine = findVaccine(name);
    if (!vaccine) return say(`"${name}" isn't in your vaccine list yet. Add it when you record a delivery or open a vial, then plan it here.`, "error");
    if (document.querySelector("#pl-children").value === "" || !(children >= 0)) return say("How many children do you expect today?", "error");
    try {
      await savePlan(vaccine.id, children);
      say(`Added ${vaccine.name} to today's plan.`, "ok");
      event.target.reset();
    } catch (error) {
      say(error.message, "error");
    }
  });

  const list = document.querySelector("#plan-list");
  // Change the expected number right on the plan
  list.addEventListener("change", async event => {
    const input = event.target.closest("[data-plan-vaccine]");
    if (!input) return;
    try {
      await savePlan(Number(input.dataset.planVaccine), Number(input.value));
      say("Plan updated.", "ok");
    } catch (error) {
      say(error.message, "error");
    }
  });
  list.addEventListener("click", async event => {
    const button = event.target.closest("[data-plan-remove]");
    if (!button) return;
    try {
      await api(`/api/plan/${button.dataset.planRemove}`, { method: "DELETE" });
      await loadPlan();
      say("Removed from today's plan.", "ok");
    } catch (error) {
      say(error.message, "error");
    }
  });

  loadPlan();
})();


// ================== 18. IMPACT PAGE: REAL RESULTS ==================
// From GET /api/impact: only what the clinic actually recorded (no assumptions).
let realImpact = null;

async function loadImpact() {
  if (USE_MOCK) return;
  try {
    realImpact = await api(`/api/impact?tz_offset=${-new Date().getTimezoneOffset()}`);
    renderRealImpact(realImpact);
  } catch (error) {
    document.querySelector("#real-stories").innerHTML =
      `<p class="form-msg error">Couldn't load your results. ${escapeHtml(error.message)}</p>`;
  }
}

function renderRealImpact(r) {
  const box = document.querySelector("#real-stories");
  const since = r.first_record
    ? new Date(r.first_record + "T12:00:00").toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" }) : "";
  const oneInEvery = p => (p > 0 ? `1 in every ${Math.max(1, Math.round(100 / p))}` : "none");
  const cards = [];

  if (!r.first_record) {
    box.innerHTML = storyCard("Nothing recorded yet",
      "Open vials, give doses and record discards. Your real results will appear here.", "light", true);
    document.querySelector("#real-booking").innerHTML = `<p class="empty-note">No records yet.</p>`;
    return;
  }

  if (!r.enough_history) {
    cards.push(storyCard("Keep recording",
      `WasteLess compares your first two weeks with your latest two weeks. You have ${plural(r.history_days, "day")} of records so far.`,
      "light", true));
  } else {
    const w = r.window_days;
    if (r.doses_saved > 0) {
      cards.push(storyCard(`${r.doses_saved.toLocaleString()} doses saved`,
        `in the last ${w} days, compared with how much your clinic wasted in its first ${w} days using WasteLess.`, "navy", true));
    } else {
      cards.push(storyCard("No drop in wastage yet",
        `Your clinic is wasting ${r.recent_wastage_pct}% of opened doses now, vs ${r.start_wastage_pct}% in its first ${w} days.`, "navy", true));
    }
    cards.push(storyCard(`${r.start_wastage_pct}% → ${r.recent_wastage_pct}%`,
      `of opened doses thrown away: your first ${w} days vs the last ${w} days ` +
      `(${oneInEvery(r.start_wastage_pct)} → ${oneInEvery(r.recent_wastage_pct)}).`, "teal"));
    if (r.doses_saved > 0) {
      cards.push(storyCard(`${r.doses_saved.toLocaleString()} more children`,
        "could have been vaccinated with the doses your clinic saved.", "green"));
    }
    cards.push(r.money_saved != null
      ? storyCard(money(r.money_saved), "saved, worked out from the prices your staff recorded on vials.", "light")
      : storyCard("Money saved: unknown", "Record the price paid when you open vials or receive stock to see this.", "light"));
  }
  cards.push(storyCard(`${r.total_doses_given.toLocaleString()} doses given`,
    `since ${since}: ${plural(r.total_vials_opened, "vial")} opened, ${plural(r.total_vials_discarded, "vial")} discarded ` +
    `(${plural(r.total_doses_wasted, "dose")}).`, "light"));
  box.innerHTML = cards.join("");

  document.querySelector("#real-booking").innerHTML = r.booking.length === 0
    ? `<p class="empty-note">No doses recorded in the last 4 weeks.</p>`
    : r.booking.map(b => `
        <div class="rb-vaccine">
          <h3>${escapeHtml(b.vaccine)}</h3>
          <ul>${b.advice.map(a => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
        </div>`).join("");
}

(function () {
  if (USE_MOCK) return;
  // "Use my clinic's numbers": fill the estimate with this clinic's real averages, then run it
  document.querySelector("#use-my-numbers").addEventListener("click", () => {
    if (!realImpact || !realImpact.avg_children_per_clinic_day) {
      showError("Record a few clinic days first, so there are real numbers to use.", "Not enough records yet.");
      return;
    }
    document.querySelector("#daily_expected_patients").value = Math.max(1, Math.round(realImpact.avg_children_per_clinic_day));
    if (realImpact.avg_price_per_vial != null) document.querySelector("#cost_per_vial_usd").value = realImpact.avg_price_per_vial;
    document.querySelector("#num_clinics").value = 1;
    document.querySelector("#sim-form").requestSubmit();
  });
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="cohorts"]')) loadImpact();
  });
  loadImpact();
})();


// ================== 19. CLINICS: switcher, transfers, manager overview ==================
let clinicList = [];

async function loadClinicList() {
  if (USE_MOCK || clinicList.length) return clinicList;
  try { clinicList = await api("/api/clinics"); } catch (error) { clinicList = []; }
  return clinicList;
}

// ---- Managers: choose which clinic to look at (sidebar, under their name) ----
(async function () {
  if (USE_MOCK || !currentUser || currentUser.role !== "manager") return;
  const clinics = await loadClinicList();
  const current = viewingClinicId();
  const name = document.querySelector("#clinic-name");
  name.innerHTML = `<select id="clinic-switch" class="clinic-switch" title="Clinic you're looking at">
      ${clinics.map(c => `<option value="${c.id}" ${c.id === current ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}
    </select><span class="role-badge">Manager</span>`;
  document.querySelector("#clinic-switch").addEventListener("change", event => {
    sessionStorage.setItem("wasteless_view_clinic", event.target.value);
    window.location.reload();       // every page now shows that clinic
  });
})();

// ---- Transfer unopened vials to another clinic (Stock page) ----
(function () {
  if (USE_MOCK) return;
  document.body.insertAdjacentHTML("beforeend", `
    <dialog id="transfer-dialog" class="dialog">
      <form id="transfer-form" novalidate>
        <h2 id="transfer-title">Transfer vials</h2>
        <p class="dialog-sub" id="transfer-sub"></p>
        <label>Send to
          <select id="transfer-to"></select>
        </label>
        <label>Number of vials
          <input type="number" id="transfer-vials" min="1" step="1" />
        </label>
        <p class="form-msg error" id="transfer-error"></p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-ghost" id="transfer-cancel">Cancel</button>
          <button type="submit" class="btn" id="transfer-confirm">Send vials</button>
        </div>
      </form>
    </dialog>`);
  const dialog = document.querySelector("#transfer-dialog");
  const errorText = document.querySelector("#transfer-error");
  let batch = null;

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-transfer-batch]");
    if (!button || !stockData) return;
    batch = stockData.vaccines.flatMap(v => v.batches).find(b => String(b.id) === button.dataset.transferBatch);
    if (!batch) return;
    const here = viewingClinicId() || (currentUser && currentUser.clinic_id);
    const others = (await loadClinicList()).filter(c => c.id !== here);
    document.querySelector("#transfer-title").textContent = `Transfer ${batch.vaccine_name} · ${batch.lot_number}`;
    document.querySelector("#transfer-sub").textContent =
      `${plural(batch.vials_left, "unopened vial")} on your shelf, expires ${batch.expiry_date}.` +
      (batch.vials_at_risk ? ` About ${batch.vials_at_risk} won't be used here in time.` : "");
    document.querySelector("#transfer-to").innerHTML = others.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
    const input = document.querySelector("#transfer-vials");
    input.max = batch.vials_left;
    input.value = batch.vials_at_risk || "";
    errorText.textContent = "";
    dialog.showModal();
  });
  document.querySelector("#transfer-cancel").addEventListener("click", () => dialog.close());

  document.querySelector("#transfer-form").addEventListener("submit", async event => {
    event.preventDefault();
    const n = Number(document.querySelector("#transfer-vials").value);
    if (!Number.isInteger(n) || n < 1) return (errorText.textContent = "How many vials are you sending?");
    if (n > batch.vials_left) return (errorText.textContent = `Only ${plural(batch.vials_left, "vial")} left in this lot.`);
    const button = document.querySelector("#transfer-confirm");
    button.disabled = true;
    try {
      const t = await api("/api/transfers", { method: "POST",
        body: { batch_id: batch.id, to_clinic_id: Number(document.querySelector("#transfer-to").value), vials: n } });
      dialog.close();
      const msg = document.querySelector("#rs-msg");
      msg.textContent = `Sent ${plural(t.vials, "vial")} of ${t.vaccine} (lot ${t.lot_number}) to ${t.to_clinic}. ` +
                        `They now have ${t.to_vials_now} of this lot.`;
      msg.className = "form-msg ok";
      await loadStock();
    } catch (error) {
      errorText.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
})();

// ---- Managers: Clinics page (every clinic side by side + suggested transfers) ----
(function () {
  if (USE_MOCK || !currentUser || currentUser.role !== "manager") return;

  // Heroicons "building-office-2" (solid 24, MIT licence)
  const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M3 2.25a.75.75 0 0 0 0 1.5v16.5h-.75a.75.75 0 0 0 0 1.5H15v-18a.75.75 0 0 0 0-1.5H3ZM6.75 19.5v-2.25a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75v2.25a.75.75 0 0 1-.75.75h-3a.75.75 0 0 1-.75-.75ZM6 6.75A.75.75 0 0 1 6.75 6h.75a.75.75 0 0 1 0 1.5h-.75A.75.75 0 0 1 6 6.75ZM6.75 9a.75.75 0 0 0 0 1.5h.75a.75.75 0 0 0 0-1.5h-.75ZM6 12.75a.75.75 0 0 1 .75-.75h.75a.75.75 0 0 1 0 1.5h-.75a.75.75 0 0 1-.75-.75ZM10.5 6a.75.75 0 0 0 0 1.5h.75a.75.75 0 0 0 0-1.5h-.75Zm-.75 3.75A.75.75 0 0 1 10.5 9h.75a.75.75 0 0 1 0 1.5h-.75a.75.75 0 0 1-.75-.75ZM10.5 12a.75.75 0 0 0 0 1.5h.75a.75.75 0 0 0 0-1.5h-.75ZM16.5 6.75v15h5.25a.75.75 0 0 0 0-1.5H21v-12a.75.75 0 0 0 0-1.5h-4.5Zm1.5 4.5a.75.75 0 0 1 .75-.75h.008a.75.75 0 0 1 .75.75v.008a.75.75 0 0 1-.75.75h-.008a.75.75 0 0 1-.75-.75v-.008Zm.75 2.25a.75.75 0 0 0-.75.75v.008c0 .414.336.75.75.75h.008a.75.75 0 0 0 .75-.75v-.008a.75.75 0 0 0-.75-.75h-.008ZM18 17.25a.75.75 0 0 1 .75-.75h.008a.75.75 0 0 1 .75.75v.008a.75.75 0 0 1-.75.75h-.008a.75.75 0 0 1-.75-.75v-.008Z" clip-rule="evenodd"/></svg>`;
  document.querySelector('.nav [data-tab="cohorts"]').insertAdjacentHTML("afterend", `<a href="#" data-tab="clinics">${ICON} Clinics</a>`);
  document.querySelector('#tabbar [data-tab="cohorts"]').insertAdjacentHTML("afterend", `<button class="tab" data-tab="clinics">${ICON}Clinics</button>`);
  PAGES.clinics = { title: "Clinics", subtitle: "Every clinic side by side, and where stock should move" };

  document.querySelector("#cohorts").insertAdjacentHTML("afterend", `
    <div class="card off-page" data-page="clinics">
      <h2>Your district this week</h2>
      <div class="stories" id="cl-stories"><p class="empty-note">Loading…</p></div>
    </div>
    <div class="card off-page" data-page="clinics">
      <h2>Move stock before it expires</h2>
      <p class="form-msg" id="cl-msg"></p>
      <div id="cl-suggestions"></div>
    </div>
    <div class="card off-page" data-page="clinics">
      <h2>Each clinic</h2>
      <div id="cl-list"></div>
    </div>
    <div class="card off-page" data-page="clinics">
      <h2>Recent transfers</h2>
      <div id="cl-transfers"></div>
    </div>`);

  const when = iso => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  async function loadOverview() {
    try {
      render(await api(`/api/clinics/overview?tz_offset=${-new Date().getTimezoneOffset()}`));
    } catch (error) {
      document.querySelector("#cl-stories").innerHTML = `<p class="form-msg error">${escapeHtml(error.message)}</p>`;
    }
  }

  function render(o) {
    const active = o.clinics.filter(c => c.doses_given_week + c.doses_wasted_week > 0);
    const given = active.reduce((n, c) => n + c.doses_given_week, 0);
    const wasted = active.reduce((n, c) => n + c.doses_wasted_week, 0);
    const cards = [];
    if (!active.length) {
      cards.push(storyCard("No records this week", "Once clinics record vials and doses, they'll be compared here.", "light", true));
    } else {
      cards.push(storyCard(`${given.toLocaleString()} doses given`,
        `across ${plural(active.length, "clinic")} this week, and ${wasted.toLocaleString()} thrown away.`, "navy", true));
      const sorted = [...active].sort((a, b) => a.wastage_pct_week - b.wastage_pct_week);
      cards.push(storyCard(escapeHtml(sorted[0].name), `wastes the least: ${sorted[0].wastage_pct_week}% of opened doses.`, "green"));
      if (sorted.length > 1) {
        const worst = sorted[sorted.length - 1];
        cards.push(storyCard(escapeHtml(worst.name), `wastes the most: ${worst.wastage_pct_week}% of opened doses. Worth a visit.`, "teal"));
      }
      const costs = active.filter(c => c.cost_wasted_week != null);
      if (costs.length) cards.push(storyCard(money(costs.reduce((n, c) => n + c.cost_wasted_week, 0)),
        "of vaccine thrown away this week (from recorded prices).", "light"));
      cards.push(storyCard(`${o.suggestions.length} transfer${o.suggestions.length === 1 ? "" : "s"}`,
        o.suggestions.length ? "could save vials that would otherwise expire. See below." : "needed right now. Stock is where it'll be used.", "light"));
    }
    document.querySelector("#cl-stories").innerHTML = cards.join("");

    document.querySelector("#cl-suggestions").innerHTML = o.suggestions.length === 0
      ? `<p class="empty-note">Nothing to move right now. No clinic has vials it won't use in time that another clinic needs.</p>`
      : o.suggestions.map((t, i) => `
          <div class="cl-suggest">
            <div>
              <p class="cl-suggest-head">Move <strong>${plural(t.vials, "vial")}</strong> of ${escapeHtml(t.vaccine)}
                 (lot ${escapeHtml(t.lot_number)}) from <strong>${escapeHtml(t.from_clinic)}</strong> to <strong>${escapeHtml(t.to_clinic)}</strong></p>
              <p class="muted">${escapeHtml(t.reason)}</p>
            </div>
            <button class="btn btn-small" data-suggest="${i}">Transfer now</button>
          </div>`).join("");
    document.querySelector("#cl-suggestions").onclick = async event => {
      const button = event.target.closest("[data-suggest]");
      if (!button) return;
      const t = o.suggestions[Number(button.dataset.suggest)];
      button.disabled = true;
      const msg = document.querySelector("#cl-msg");
      try {
        const done = await api("/api/transfers", { method: "POST", body: { batch_id: t.batch_id, to_clinic_id: t.to_clinic_id, vials: t.vials } });
        msg.textContent = `Sent ${plural(done.vials, "vial")} of ${done.vaccine} from ${done.from_clinic} to ${done.to_clinic}.`;
        msg.className = "form-msg ok";
        await loadOverview();
      } catch (error) {
        msg.textContent = error.message;
        msg.className = "form-msg error";
        button.disabled = false;
      }
    };

    document.querySelector("#cl-list").innerHTML = o.clinics.map(c => {
      const used = c.doses_given_week + c.doses_wasted_week > 0;
      const trend = !used ? "" : c.wastage_pct_week < c.wastage_pct_prev_week ? `down from ${c.wastage_pct_prev_week}%`
                  : c.wastage_pct_week > c.wastage_pct_prev_week ? `up from ${c.wastage_pct_prev_week}%` : "same as last week";
      const lines = used ? [
        `<strong>${c.wastage_pct_week}%</strong> of opened doses wasted this week (${trend}).`,
        `${c.doses_given_week.toLocaleString()} doses given, ${plural(c.open_vials, "vial")} open now` +
          (c.expiring_soon ? `, ${c.expiring_soon} expiring within 2 hours` : "") + (c.expired_waiting ? `, ${c.expired_waiting} expired waiting to be discarded` : "") + ".",
        `${plural(c.stock_vials, "unopened vial")} in stock` + (c.low_stock.length ? `. <span class="bad">Low on ${c.low_stock.map(escapeHtml).join(", ")}</span>` : "") + "."
      ] : ["No records yet."];
      return `
        <div class="cl-clinic">
          <div class="cl-clinic-top">
            <div><h3>${escapeHtml(c.name)}</h3><p class="muted">${plural(c.staff, "staff member")}${c.alerts ? ` · ${plural(c.alerts, "stock warning")}` : ""}</p></div>
            <button class="btn btn-small btn-ghost" data-view-clinic="${c.id}">View this clinic</button>
          </div>
          <ul>${lines.map(l => `<li>${l}</li>`).join("")}</ul>
        </div>`;
    }).join("");
    document.querySelector("#cl-list").onclick = event => {
      const button = event.target.closest("[data-view-clinic]");
      if (!button) return;
      sessionStorage.setItem("wasteless_view_clinic", button.dataset.viewClinic);
      window.location.reload();
    };

    document.querySelector("#cl-transfers").innerHTML = o.recent_transfers.length === 0
      ? `<p class="empty-note">No transfers yet.</p>`
      : o.recent_transfers.map(t => `<p class="cl-transfer">${when(t.at)}: <strong>${plural(t.vials, "vial")}</strong> of
          ${escapeHtml(t.vaccine)} (lot ${escapeHtml(t.lot_number)}) from ${escapeHtml(t.from_clinic)} to ${escapeHtml(t.to_clinic)}, by ${escapeHtml(t.by)}</p>`).join("");
  }

  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="clinics"]')) loadOverview();
  });
  loadOverview();
})();



// ================== 20. STAFF ACCESS (managers, Clinics page) ==================
// Only pre-registered staff can get in: add them here, give them the one-time code,
// remove their access when they leave.
(function () {
  if (USE_MOCK || !currentUser || currentUser.role !== "manager") return;
  const anchor = document.querySelector("#cl-transfers");
  if (!anchor) return;
  anchor.closest(".card").insertAdjacentHTML("afterend", `
    <div class="card off-page" data-page="clinics">
      <h2>Staff access</h2>
      <p class="muted im-intro">Only people on this list can sign in. Add a staff member, then give them their staff ID and activation code. They use it once to set their own password.</p>
      <form id="ro-form" class="inline-form">
        <label>Full name
          <input type="text" id="ro-name" maxlength="100" placeholder="e.g. Ada Obi" />
        </label>
        <label>Staff ID (optional)
          <input type="text" id="ro-staff" maxlength="20" placeholder="made for you if empty" />
        </label>
        <label>Clinic
          <select id="ro-clinic"></select>
        </label>
        <label>Role
          <select id="ro-role"><option value="staff">Staff (nurse)</option><option value="manager">Manager</option></select>
        </label>
        <button type="submit" class="btn" id="ro-btn">Add and get code</button>
      </form>
      <p class="form-msg" id="ro-msg"></p>
      <div id="ro-code" class="ro-code hidden"></div>
      <div id="ro-list"></div>
    </div>`);

  const msg = document.querySelector("#ro-msg");
  const say = (text, kind) => { msg.textContent = text; msg.className = "form-msg " + (kind || ""); };
  const STATUS = {
    waiting: ["Waiting to activate", "ok"], expired: ["Code expired", "low"],
    active: ["Active", "good"], removed: ["Access removed", "low"]
  };

  function showCode(r) {
    const box = document.querySelector("#ro-code");
    const until = new Date(r.expires_at).toLocaleDateString([], { day: "numeric", month: "long" });
    box.innerHTML = `
      <p>Give these to <strong>${escapeHtml(r.entry.name)}</strong> (${escapeHtml(r.entry.clinic)}). The code works once, until ${until}.</p>
      <div class="ro-code-values">
        <div><span>Staff ID</span><strong>${escapeHtml(r.entry.staff_id)}</strong></div>
        <div><span>Activation code</span><strong>${escapeHtml(r.activation_code)}</strong></div>
      </div>
      <p class="muted">This code is shown only now. If it's lost, use "New code" below.</p>`;
    box.classList.remove("hidden");
  }

  async function loadRoster() {
    try {
      const clinics = await loadClinicList();
      const select = document.querySelector("#ro-clinic");
      if (!select.options.length) {
        select.innerHTML = clinics.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
        select.value = String(viewingClinicId() || currentUser.clinic_id);
      }
      const rows = await api("/api/roster");
      document.querySelector("#ro-list").innerHTML = `
        <div class="table-wrap"><table class="table ro-table">
          <thead><tr><th>Name</th><th>Staff ID</th><th>Clinic</th><th>Role</th><th>Status</th><th></th></tr></thead>
          <tbody>${rows.map(r => {
            const [label, tone] = STATUS[r.status];
            const actions = [];
            if (r.status === "waiting" || r.status === "expired") actions.push(`<button class="btn btn-small btn-ghost" data-ro-code="${r.id}">New code</button>`);
            if (r.status === "waiting" || (r.status === "active" && r.email !== currentUser.email))
              actions.push(`<button class="btn btn-small btn-discard" data-ro-remove="${r.id}">${r.status === "active" ? "Remove access" : "Cancel"}</button>`);
            if (r.status === "removed") actions.push(`<button class="btn btn-small btn-ghost" data-ro-restore="${r.id}">Restore</button>`);
            return `<tr>
              <td><strong>${escapeHtml(r.name)}</strong>${r.email ? `<br><span class="muted">${escapeHtml(r.email)}</span>` : ""}</td>
              <td>${escapeHtml(r.staff_id)}</td>
              <td>${escapeHtml(r.clinic)}</td>
              <td>${r.role === "manager" ? "Manager" : "Staff"}</td>
              <td><span class="pill ${tone}">${label}</span></td>
              <td class="ro-actions">${actions.join("")}</td>
            </tr>`;
          }).join("")}</tbody>
        </table></div>`;
    } catch (error) {
      say(error.message, "error");
    }
  }

  document.querySelector("#ro-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = document.querySelector("#ro-name").value.trim();
    if (name.length < 2) return say("Type the staff member's full name.", "error");
    const button = document.querySelector("#ro-btn");
    button.disabled = true;
    try {
      const r = await api("/api/roster", { method: "POST", body: {
        name, staff_id: document.querySelector("#ro-staff").value.trim() || null,
        clinic_id: Number(document.querySelector("#ro-clinic").value), role: document.querySelector("#ro-role").value } });
      say(`Added ${r.entry.name}.`, "ok");
      showCode(r);
      document.querySelector("#ro-name").value = "";
      document.querySelector("#ro-staff").value = "";
      await loadRoster();
    } catch (error) {
      say(error.message, "error");
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#ro-list").addEventListener("click", async event => {
    const code = event.target.closest("[data-ro-code]");
    const remove = event.target.closest("[data-ro-remove]");
    const restore = event.target.closest("[data-ro-restore]");
    try {
      if (code) {
        const r = await api(`/api/roster/${code.dataset.roCode}/new-code`, { method: "POST" });
        say(`New code for ${r.entry.name}. The old one no longer works.`, "ok");
        showCode(r);
      } else if (remove) {
        const r = await api(`/api/roster/${remove.dataset.roRemove}/remove`, { method: "POST" });
        say(r.user_id ? `${r.name} can no longer sign in. Their records are kept.` : `${r.name}'s code was cancelled.`, "ok");
        document.querySelector("#ro-code").classList.add("hidden");
      } else if (restore) {
        const r = await api(`/api/roster/${restore.dataset.roRestore}/restore`, { method: "POST" });
        say(`${r.name} can sign in again.`, "ok");
      } else {
        return;
      }
      await loadRoster();
    } catch (error) {
      say(error.message, "error");
    }
  });

  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="clinics"]')) loadRoster();
  });
  loadRoster();
})();


// ================== 21. PRACTICE SERVER: "Clear this hospital's records" (managers) ==================
// Hospitals start empty and staff record everything themselves. On the practice server
// (WASTELESS_DEMO=1) a manager can wipe the hospital they're looking at, to start again.
(async function () {
  if (USE_MOCK || !currentUser || currentUser.role !== "manager") return;
  let status;
  try { status = await api("/api/demo"); } catch (error) { return; }
  if (!status.clear_allowed) return;
  const anchor = document.querySelector("#cl-list");
  if (!anchor) return;
  let clinicName = "this hospital";
  try {
    const clinics = await api("/api/clinics");
    const id = viewingClinicId();
    const found = clinics.find(c => c.id === id) || clinics.find(c => c.id === currentUser.clinic_id);
    if (found) clinicName = found.name;
  } catch (error) { /* keep the general wording */ }
  anchor.closest(".card").insertAdjacentHTML("beforebegin", `
    <div class="card off-page" data-page="clinics" id="demo-card">
      <div class="card-head">
        <div>
          <h2>Start fresh</h2>
          <p class="muted im-intro">Deletes every vial, dose, discard, stock batch and plan recorded at <strong>${escapeHtml(clinicName)}</strong>. Staff accounts, vaccines and vaccination days stay. The other hospital isn't touched. To clear the other one, switch to it first.</p>
        </div>
        <button class="btn btn-small btn-discard" id="demo-clear">Clear this hospital's records</button>
      </div>
      <p class="form-msg" id="demo-msg"></p>
    </div>`);
  if (document.querySelector('[data-page="clinics"]:not(.off-page)')) document.querySelector("#demo-card").classList.remove("off-page");
  const button = document.querySelector("#demo-clear");
  const label = button.textContent;
  let armed = false;
  button.addEventListener("click", async () => {
    if (!armed) {   // two clicks, so nobody wipes a hospital by accident
      armed = true;
      button.textContent = "Click again to delete everything";
      setTimeout(() => { armed = false; button.textContent = label; }, 5000);
      return;
    }
    button.disabled = true;
    const msg = document.querySelector("#demo-msg");
    try {
      const r = await api("/api/demo/clear", { method: "POST" });
      msg.textContent = r.message + " Reloading…";
      msg.className = "form-msg ok";
      setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      msg.textContent = error.message;
      msg.className = "form-msg error";
      button.disabled = false;
    }
  });
})();



// ================== 22. VACCINE PICKER (works on phones too) ==================
// Phones don't show the browser's built-in suggestion list reliably, so we draw our own:
// tap the box (or the ▾ arrow) to see every vaccine, type to narrow it down, tap one to pick it.
// A name that isn't in the list can still be typed: it becomes a new vaccine, as before.
function attachVaccinePicker(input) {
  if (!input || input.dataset.picker) return;
  input.dataset.picker = "1";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");

  const wrap = document.createElement("span");
  wrap.className = "vpick";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);

  const arrow = document.createElement("button");
  arrow.type = "button";
  arrow.className = "vpick-arrow";
  arrow.tabIndex = -1;
  arrow.setAttribute("aria-label", "Show all vaccines");
  arrow.innerHTML = "▾";
  wrap.appendChild(arrow);

  const list = document.createElement("ul");
  list.className = "vpick-list hidden";
  list.setAttribute("role", "listbox");
  wrap.appendChild(list);

  let active = -1;
  let shown = [];

  function open(showAll) {
    const typed = input.value.trim().toLowerCase();
    const exact = vaccineList.some(v => v.name.toLowerCase() === typed);
    shown = (showAll || !typed || exact) ? vaccineList.slice()
          : vaccineList.filter(v => v.name.toLowerCase().includes(typed));
    shown.sort((a, b) => a.name.localeCompare(b.name));
    active = -1;
    if (shown.length === 0) {
      list.innerHTML = typed
        ? `<li class="vpick-new">“${escapeHtml(input.value.trim())}” is new. Fill in its details below and it's saved for next time.</li>`
        : `<li class="vpick-new">No vaccines yet. Type a name to add one.</li>`;
    } else {
      list.innerHTML = shown.map((v, i) => `
        <li role="option" data-i="${i}" class="vpick-item${v.name.toLowerCase() === typed ? " chosen" : ""}">
          <strong>${escapeHtml(v.name)}</strong>
          <span>${v.doses_per_vial} doses · ${limitText(v.open_limit_hours)}</span>
        </li>`).join("");
    }
    list.classList.remove("hidden");
    input.setAttribute("aria-expanded", "true");
  }

  function close() {
    list.classList.add("hidden");
    input.setAttribute("aria-expanded", "false");
  }

  function choose(i) {
    const v = shown[i];
    if (!v) return;
    input.value = v.name;
    close();
    // Let the rest of the page react exactly as if the name had been typed
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function highlight(i) {
    const items = list.querySelectorAll(".vpick-item");
    if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach((li, n) => li.classList.toggle("active", n === active));
    items[active].scrollIntoView({ block: "nearest" });
  }

  input.addEventListener("focus", () => open(false));
  input.addEventListener("click", () => open(false));
  input.addEventListener("input", event => { if (event.isTrusted) open(false); });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", event => {
    if (list.classList.contains("hidden") && event.key === "ArrowDown") { open(true); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); highlight(active + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); highlight(active - 1); }
    else if (event.key === "Enter" && active >= 0 && !list.classList.contains("hidden")) { event.preventDefault(); choose(active); }
    else if (event.key === "Escape") close();
  });

  // pointerdown + preventDefault keeps the keyboard/focus where it is while picking
  list.addEventListener("pointerdown", event => event.preventDefault());
  list.addEventListener("click", event => {
    event.preventDefault();               // don't let the surrounding <label> refocus the box
    event.stopPropagation();
    const item = event.target.closest(".vpick-item");
    if (item) choose(Number(item.dataset.i));
  });
  arrow.addEventListener("pointerdown", event => event.preventDefault());
  arrow.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    if (list.classList.contains("hidden")) { input.focus(); open(true); } else close();
  });
}

["#ov-vaccine", "#pl-vaccine", "#rs-vaccine"].forEach(id => attachVaccinePicker(document.querySelector(id)));


// ================== 23. WEEKLY RECAP (Spotify-style, Home page) ==================
// GET /api/weekly. Weeks run Monday to Sunday, so a fresh recap of last week is ready every Monday.
// "‹ Older" and "Newer ›" step through past weeks; the newest is "This week so far".
(function () {
  const box = document.querySelector("#recap-stories");
  if (!box) return;
  if (USE_MOCK) {
    box.innerHTML = `<p class="empty-note">Connect the backend to see your weekly recap.</p>`;
    return;
  }
  const title = document.querySelector("#recap-title");
  const dates = document.querySelector("#recap-dates");
  const older = document.querySelector("#recap-older");
  const newer = document.querySelector("#recap-newer");
  const DAY = iso => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const MONTH_DAY = iso => new Date(iso + "T12:00:00").toLocaleDateString([], { day: "numeric", month: "short" });
  let weeksBack = 1;
  let firstLoad = true;

  // "New" badge the first time someone opens a week's recap (per hospital, per browser)
  function isNew(r) {
    if (r.weeks_back !== 1) return false;
    const key = "wasteless_recap_seen_" + (viewingClinicId() || (currentUser && currentUser.clinic_id) || "");
    try {
      if (localStorage.getItem(key) === r.week_start) return false;
      localStorage.setItem(key, r.week_start);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function load() {
    try {
      let r = await api(`/api/weekly?weeks_back=${weeksBack}&tz_offset=${-new Date().getTimezoneOffset()}`);
      // Brand-new hospital with nothing last week: show this week so far instead
      if (firstLoad && weeksBack === 1 && r.doses_given + r.doses_wasted === 0) {
        const current = await api(`/api/weekly?weeks_back=0&tz_offset=${-new Date().getTimezoneOffset()}`);
        if (current.doses_given + current.doses_wasted > 0) { weeksBack = 0; r = current; }
      }
      firstLoad = false;
      show(r);
    } catch (error) {
      box.innerHTML = `<p class="form-msg error">Couldn't load the weekly recap. ${escapeHtml(error.message)}</p>`;
    }
  }

  function show(r) {
    const label = r.is_current ? "This week so far" : r.weeks_back === 1 ? "Last week" : `Week of ${MONTH_DAY(r.week_start)}`;
    title.innerHTML = `Your week in review: ${label}${isNew(r) ? ' <span class="recap-new">New</span>' : ""}`;
    dates.textContent = `${DAY(r.week_start)} – ${DAY(r.week_end)}` +
      (r.is_current ? " · still going" : r.weeks_back === 1 ? " · a new recap is ready every Monday" : "");
    newer.disabled = r.weeks_back === 0;
    older.disabled = !r.has_older;

    if (r.doses_given + r.doses_wasted === 0) {
      box.innerHTML = storyCard("A quiet week", r.is_current
        ? "Nothing recorded yet this week. Doses and discards will show up here as your team records them."
        : "No doses or discards were recorded that week.", "light", true);
      return;
    }
    // ---- Row 1: the two headline numbers ----
    let givenLine = `from ${plural(r.vials_opened, "vial")} opened`;
    if (r.prev_doses_given) {
      const diff = r.doses_given - r.prev_doses_given;
      givenLine += diff === 0 ? ", the same as the week before" : ` · ${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than the week before`;
    }
    // Waste: the big number, then a green (better) or red (worse) arrow against the week before
    let wasteBig, wasteLine, trend = "";
    if (r.doses_wasted === 0) {
      wasteBig = "0%";
      wasteLine = "Not a single dose from opened vials was thrown away.";
    } else {
      wasteBig = `${r.wastage_pct}%`;
      wasteLine = `of doses from opened vials were thrown away (${plural(r.doses_wasted, "dose")})`;
    }
    if (r.prev_wastage_pct != null) {
      const change = Math.round((r.wastage_pct - r.prev_wastage_pct) * 10) / 10;
      if (change < 0) trend = `<span class="rc-pill good">▼ Better: down from ${r.prev_wastage_pct}% last week</span>`;
      else if (change > 0) trend = `<span class="rc-pill bad">▲ Worse: up from ${r.prev_wastage_pct}% last week</span>`;
      else trend = `<span class="rc-pill same">● Same as last week</span>`;
    }
    const hero = `
      <div class="rc-hero">
        <div class="rc-big rc-navy"><p class="rc-label">Doses given</p><p class="rc-num">${r.doses_given.toLocaleString()}</p><p class="rc-note">${givenLine}</p></div>
        <div class="rc-big rc-navy"><p class="rc-label">Wastage</p><p class="rc-num">${wasteBig}</p><p class="rc-note">${wasteLine}</p>${trend}</div>
      </div>`;

    // ---- Row 2: highlights, all the same size ----
    const tiles = [];
    const tile = (label, value, note, tone = "") => tiles.push(
      `<div class="rc-tile ${tone}"><p class="rc-label">${label}</p><p class="rc-value">${value}</p><p class="rc-note">${note}</p></div>`);
    if (r.improving_weeks >= 2) tile("Streak", `${r.improving_weeks} weeks`, "of wastage going down. Keep it going!", "good");
    if (r.top_vaccine) tile("Top vaccine", escapeHtml(r.top_vaccine), `${plural(r.top_vaccine_doses, "dose")} given`);
    if (r.busiest_day) tile("Busiest day", WEEKDAY(r.busiest_day), `${plural(r.busiest_day_doses, "dose")} given`);
    if (r.clinic_days) tile("Zero-waste days", `${r.clean_days} of ${r.clinic_days}`, "vaccination days with no waste", r.clean_days === r.clinic_days ? "good" : "");
    const highlights = tiles.length ? `<div class="rc-tiles">${tiles.join("")}</div>` : "";

    // ---- Row 3: what to work on (only when something was wasted) ----
    const focus = [];
    if (r.top_reason) focus.push(`<p><span class="rc-label">Main cause of waste</span><strong>${escapeHtml(r.top_reason)}</strong> <span class="muted">(${r.top_reason_share}% of wasted doses)</span></p>`);
    if (r.cost != null && r.cost > 0) focus.push(`<p><span class="rc-label">Cost of waste</span><strong>${money(r.cost)}</strong> <span class="muted">worth of vaccine lost${costNote(r.priced_discards, r.vials_discarded)}</span></p>`);
    const focusRow = focus.length ? `<div class="rc-focus">${focus.join("")}</div>` : "";

    box.innerHTML = hero + highlights + focusRow;
  }

  older.addEventListener("click", () => { weeksBack += 1; load(); });
  newer.addEventListener("click", () => { if (weeksBack > 0) { weeksBack -= 1; load(); } });
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="wastage"]')) load();
  });
  load();
})();


// ================== 24. VACCINATION DAYS ==================
// GET/PUT /api/schedule. Hospitals don't vaccinate every day, so staff tick the days each vaccine
// is given. Days use 0 = Monday ... 6 = Sunday (the same numbers as the backend).
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
let scheduleData = null;           // last GET /api/schedule answer
const weekdayOf = date => (date.getDay() + 6) % 7;   // JavaScript's Sunday = 0 -> our Monday = 0

function daysFor(vaccineName) {
  if (!scheduleData || !vaccineName) return [];
  const found = scheduleData.vaccines.find(v => v.vaccine.toLowerCase() === vaccineName.toLowerCase());
  return found ? found.days : [];
}

// The first vaccination day after today (a Date at 8 a.m.), or null if no days are set
function nextSessionAfterToday(vaccineName) {
  const days = daysFor(vaccineName);
  if (!days.length) return null;
  for (let i = 1; i <= 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    d.setHours(8, 0, 0, 0);
    if (days.includes(weekdayOf(d))) return d;
  }
  return null;
}

// Extra line on long-life (e.g. 28-day) open vials: can it be kept for the next session?
function nextSessionNote(v) {
  const next = nextSessionAfterToday(v.vaccine);
  if (!next) return "";
  const when = next.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
  return next.getTime() < v.expiresAt
    ? ` <strong>Keep it for your next ${escapeHtml(v.vaccine)} session on ${when}.</strong>`
    : ` <strong>It runs out before your next ${escapeHtml(v.vaccine)} session (${when}), so use what you can now.</strong>`;
}

const daysText = days => days.length === 7 ? "Every day"
  : days.length ? days.map(d => DAY_SHORT[d]).join(", ") : "Not set: WasteLess assumes any day";

async function loadSchedule() {
  if (USE_MOCK) return;
  try {
    scheduleData = await api(`/api/schedule?tz_offset=${-new Date().getTimezoneOffset()}`);
    renderDays();
    renderSessions();
    if (typeof renderVials === "function") renderVials();   // refresh the "next session" notes
  } catch (error) {
    const box = document.querySelector("#days-list");
    if (box) box.innerHTML = `<p class="form-msg error">Couldn't load vaccination days. ${escapeHtml(error.message)}</p>`;
  }
}

// ---- Open Vials page: the day chips ----
const extraRows = new Set();   // vaccines added with "Add" that have no days ticked yet

function renderDays() {
  const box = document.querySelector("#days-list");
  if (!box || !scheduleData) return;
  const rows = scheduleData.vaccines.slice();
  extraRows.forEach(id => {
    if (!rows.some(r => r.vaccine_id === id)) {
      const v = vaccineList.find(x => x.id === id);
      if (v) rows.push({ vaccine_id: v.id, vaccine: v.name, days: [] });
    }
  });
  if (rows.length === 0) {
    box.innerHTML = `<p class="empty-note">No vaccines yet. Add the vaccines your hospital gives below, then tick their days.</p>`;
    return;
  }
  box.innerHTML = rows.map(v => `
    <div class="days-row" data-vaccine-id="${v.vaccine_id}">
      <div class="days-name">
        <strong>${escapeHtml(v.vaccine)}</strong>
        <span class="muted">${daysText(v.days)}</span>
      </div>
      <div class="days-chips" role="group" aria-label="${escapeHtml(v.vaccine)} vaccination days">
        ${DAY_SHORT.map((name, d) => `<button type="button" class="day-chip${v.days.includes(d) ? " on" : ""}" data-day="${d}" aria-pressed="${v.days.includes(d)}">${name}</button>`).join("")}
      </div>
    </div>`).join("");
}

(function () {
  const card = document.querySelector("#days-card");
  if (!card) return;
  if (USE_MOCK) { card.classList.add("hidden"); return; }
  const msg = document.querySelector("#dy-msg");
  const say = (text, kind) => { msg.textContent = text; msg.className = "form-msg " + (kind || ""); };

  document.querySelector("#days-list").addEventListener("click", async event => {
    const chip = event.target.closest(".day-chip");
    if (!chip) return;
    const row = chip.closest(".days-row");
    const id = Number(row.dataset.vaccineId);
    chip.classList.toggle("on");                       // show the change straight away
    const days = [...row.querySelectorAll(".day-chip.on")].map(c => Number(c.dataset.day));
    row.querySelectorAll(".day-chip").forEach(c => (c.disabled = true));
    try {
      await api(`/api/schedule?tz_offset=${-new Date().getTimezoneOffset()}`, { method: "PUT", body: { vaccine_id: id, days } });
      if (days.length) extraRows.delete(id); else extraRows.add(id);
      const name = row.querySelector("strong").textContent;
      say(days.length ? `Saved: ${name} on ${days.map(d => DAY_SHORT[d]).join(", ")}.` : `Cleared the days for ${name}.`, "ok");
      await loadSchedule();
      if (typeof loadStock === "function") loadStock();   // warnings now count only these days
      if (typeof loadPlan === "function") loadPlan();
    } catch (error) {
      chip.classList.toggle("on");
      row.querySelectorAll(".day-chip").forEach(c => (c.disabled = false));
      say(error.message, "error");
    }
  });

  document.querySelector("#days-add").addEventListener("submit", event => {
    event.preventDefault();
    const input = document.querySelector("#dy-vaccine");
    const name = input.value.trim();
    if (!name) return say("Type or pick a vaccine first.", "error");
    const vaccine = findVaccine(name);
    if (!vaccine) return say(`"${name}" isn't in your vaccine list yet. Add it when you record a delivery or open a vial.`, "error");
    if (scheduleData && scheduleData.vaccines.some(v => v.vaccine_id === vaccine.id)) {
      say(`${vaccine.name} is already in the list. Tick its days above.`, "ok");
    } else {
      extraRows.add(vaccine.id);
      renderDays();
      say(`Now tick the days ${vaccine.name} is given.`, "ok");
    }
    input.value = "";
  });

  attachVaccinePicker(document.querySelector("#dy-vaccine"));
})();

// ---- Home page: the next sessions ----
function renderSessions() {
  const box = document.querySelector("#sessions-list");
  if (!box || !scheduleData) return;
  const byDate = {};
  scheduleData.vaccines.forEach(v => v.next_sessions.forEach(s => {
    (byDate[s.date] = byDate[s.date] || []).push(v);
  }));
  const dates = Object.keys(byDate).sort();
  if (dates.length === 0) {
    box.innerHTML = `<p class="empty-note">Tick the days your hospital gives each vaccine (Open Vials page) and the next sessions show up here, with how many vials to get ready.</p>`;
    return;
  }
  box.innerHTML = dates.slice(0, 4).map(date => {
    const isToday = date === scheduleData.today;
    const label = isToday ? "Today" : new Date(date + "T12:00:00").toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
    const items = byDate[date].map(v => {
      let line = v.avg_children_per_session
        ? `about ${Math.round(v.avg_children_per_session)} children usually come · get ${plural(v.vials_per_session, "vial")} ready`
        : "no history yet: plan from your booking list";
      let warn = "";
      if (v.stock_vials !== null && v.vials_per_session && v.stock_vials < v.vials_per_session) {
        warn = `<span class="ss-warn">Only ${plural(v.stock_vials, "vial")} in stock</span>`;
      }
      return `<li><strong>${escapeHtml(v.vaccine)}</strong> <span class="muted">${line}</span> ${warn}</li>`;
    }).join("");
    return `<div class="ss-day${isToday ? " today" : ""}"><h3>${label}</h3><ul>${items}</ul></div>`;
  }).join("");
}

(function () {
  const link = document.querySelector("#sessions-edit");
  if (USE_MOCK) {
    const card = document.querySelector("#sessions-card");
    if (card) card.classList.add("hidden");
    return;
  }
  if (link) link.addEventListener("click", event => {
    event.preventDefault();
    showPage("vials");
    document.querySelector("#days-card").scrollIntoView({ behavior: "smooth" });
  });
  document.addEventListener("click", event => {
    if (event.target.closest('[data-tab="home"], [data-tab="vials"]')) loadSchedule();
  });
  loadSchedule();
})();



// ================== 25. HOME QUICK ACTIONS + DASHBOARD STOCK HEALTH ==================
// Quick actions jump to the right form; stock health sums up GET /api/stock for the Dashboard.
document.querySelectorAll("[data-qa]").forEach(button => button.addEventListener("click", () => {
  const go = { open: ["vials", "#open-vial-card", "#ov-vaccine"],
               plan: ["vials", "#plan-card", "#pl-vaccine"],
               delivery: ["stock", "#stock-form", "#rs-vaccine"] }[button.dataset.qa];
  if (!go) return;
  const page = go[0] === "stock" && !PAGES.stock ? "vials" : go[0];
  showPage(page);
  const card = document.querySelector(go[1]);
  if (card) {
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    card.classList.add("flash");
    setTimeout(() => card.classList.remove("flash"), 1600);
  }
  const input = document.querySelector(go[2]);
  if (input) setTimeout(() => input.focus({ preventScroll: true }), 400);
}));

function renderStockHealth() {
  const box = document.querySelector("#stock-health");
  if (!box) return;
  if (!stockData) { box.innerHTML = `<p class="empty-note">Loading…</p>`; return; }
  const kinds = [
    ["expired", "Expired stock to remove", "red"],
    ["expiry_risk", "Batches that will expire unused", "orange"],
    ["expiring_soon", "Batches expiring soon", "amber"],
    ["low_stock", "Vaccines running low", "blue"],
  ];
  const shelf = stockData.vaccines.reduce((sum, v) => sum + v.vials_in_stock, 0);
  const counts = kinds.map(([kind, label, level]) => ({ kind, label, level, items: stockData.alerts.filter(a => a.kind === kind) }));
  const tiles = counts.map(c => `
    <div class="sh-tile sh-${c.level}${c.items.length ? "" : " zero"}">
      <p class="sh-num">${c.items.length}</p><p class="sh-label">${c.label}</p>
    </div>`).join("");
  const problems = counts.filter(c => c.items.length);
  const list = problems.length
    ? `<ul class="sh-list">${problems.flatMap(c => c.items.slice(0, 3).map(a => `<li class="sh-${c.level}">${escapeHtml(a.message)}</li>`)).slice(0, 6).join("")}</ul>`
    : `<p class="sh-ok">${ICONS.done}<span>All stock looks fine: nothing expired, nothing at risk, nothing running low.</span></p>`;
  box.innerHTML = `<p class="muted sh-shelf">${plural(shelf, "unopened vial")} on the shelf across ${plural(stockData.vaccines.filter(v => v.vials_in_stock > 0).length, "vaccine")}.</p>
    <div class="sh-tiles">${tiles}</div>${list}`;
}
