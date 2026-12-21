import { createId, makeDemoShipments, parseCsv, riskRank, scoreShipment, STORAGE_KEY, toCsv } from "./domain.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const elements = {
  rows: $("#shipment-rows"),
  empty: $("#empty-state"),
  search: $("#search-input"),
  carrier: $("#carrier-filter"),
  title: $("#view-title"),
  heading: $("#list-heading"),
  subtitle: $("#list-subtitle"),
  clearFilters: $("#clear-filters"),
  detailOverlay: $("#detail-overlay"),
  detailContent: $("#detail-content"),
  addOverlay: $("#add-overlay"),
  form: $("#shipment-form"),
  formError: $("#form-error"),
  toastRegion: $("#toast-region"),
};

const viewTitles = { all: "Overview", exceptions: "Exceptions", "in-transit": "In transit", delivered: "Delivered" };
const statusClass = {
  "In transit": "status-transit",
  "Out for delivery": "status-out",
  Exception: "status-exception",
  Delivered: "status-delivered",
  Customs: "status-customs",
  "Label created": "status-label",
};
const state = {
  shipments: loadShipments(),
  view: "all",
  tab: "all",
  search: "",
  carrier: "",
  sortDescending: false,
};

function loadShipments() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      const demo = makeDemoShipments();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
      return demo;
    }
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved shipment data is not a list.");
    return parsed;
  } catch (error) {
    queueMicrotask(() => showToast(`Could not load saved shipments: ${error.message}`, "error"));
    return makeDemoShipments();
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.shipments));
    return true;
  } catch (error) {
    showToast(`Could not save your changes: ${error.message}`, "error");
    return false;
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function localDate(value) {
  if (!value) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateLabel(value, options = { month: "short", day: "numeric" }) {
  const parsed = localDate(value);
  return parsed ? new Intl.DateTimeFormat(undefined, options).format(parsed) : "Date not set";
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  elements.toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function statusMarkup(status) {
  const style = statusClass[status] ?? "status-label";
  const dot = status === "Delivered" ? "✓" : status === "Exception" ? "!" : "•";
  return `<span class="status-pill ${style}"><span class="status-symbol">${dot}</span>${escapeHtml(status || "Unknown")}</span>`;
}

function riskMarkup(shipment) {
  const risk = scoreShipment(shipment);
  const icon = { critical: "!", "at-risk": "↗", watch: "◷", "on-track": "✓", delivered: "✓" }[risk.key] ?? "•";
  return `<span class="risk-pill risk-${risk.key}"><span>${icon}</span>${escapeHtml(risk.label)}</span>`;
}

function trackingMarkup(shipment) {
  const carrierCode = escapeHtml(String(shipment.carrier || "—").slice(0, 2).toUpperCase());
  return `<div class="shipment-identity"><span class="carrier-mark carrier-${escapeHtml(String(shipment.carrier || "").toLowerCase().replace(/[^a-z]/g, ""))}">${carrierCode}</span><span class="shipment-copy"><strong>${escapeHtml(shipment.customer)}</strong><small>${escapeHtml(shipment.tracking)}</small></span></div>`;
}

function refreshCarrierOptions() {
  const current = elements.carrier.value || state.carrier;
  const carriers = [...new Set(state.shipments.map((item) => item.carrier).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  elements.carrier.innerHTML = `<option value="">All carriers</option>${carriers.map((carrier) => `<option value="${escapeHtml(carrier)}">${escapeHtml(carrier)}</option>`).join("")}`;
  elements.carrier.value = carriers.includes(current) ? current : "";
  state.carrier = elements.carrier.value;
}

function visibleShipments() {
  const query = state.search.trim().toLowerCase();
  return state.shipments.filter((shipment) => {
    const risk = scoreShipment(shipment);
    if (state.view === "exceptions" && !["critical", "at-risk"].includes(risk.key)) return false;
    if (state.view === "in-transit" && ["Delivered", "Label created"].includes(shipment.status)) return false;
    if (state.view === "delivered" && shipment.status !== "Delivered") return false;
    if (state.tab === "attention" && !["critical", "at-risk"].includes(risk.key)) return false;
    if (state.tab === "on-track" && !["on-track", "delivered"].includes(risk.key)) return false;
    if (state.carrier && shipment.carrier !== state.carrier) return false;
    if (query && ![shipment.customer, shipment.tracking, shipment.carrier, shipment.origin, shipment.destination, shipment.status]
      .some((value) => String(value ?? "").toLowerCase().includes(query))) return false;
    return true;
  }).sort((a, b) => {
    const riskDelta = riskRank(a) - riskRank(b);
    const dateDelta = String(a.promisedAt ?? "").localeCompare(String(b.promisedAt ?? ""));
    return (riskDelta || dateDelta) * (state.sortDescending ? -1 : 1);
  });
}

function renderMetrics() {
  const active = state.shipments.filter((item) => item.status !== "Delivered" && item.status !== "Label created");
  const needsAttention = state.shipments.filter((item) => ["critical", "at-risk"].includes(scoreShipment(item).key));
  const dueToday = state.shipments.filter((item) => item.status !== "Delivered" && item.promisedAt === todayString());
  const delivered = state.shipments.filter((item) => item.status === "Delivered");
  const onTime = delivered.filter((item) => item.deliveredAt && item.promisedAt && item.deliveredAt <= item.promisedAt);
  const rate = delivered.length ? Math.round((onTime.length / delivered.length) * 100) : null;

  $("#metric-active").textContent = active.length;
  $("#metric-risk").textContent = needsAttention.length;
  $("#metric-due").textContent = dueToday.length;
  $("#metric-sla").textContent = rate ?? "—";
  $("#exception-count").textContent = needsAttention.length;
  $("#risk-footnote").textContent = `${needsAttention.length} ${needsAttention.length === 1 ? "shipment needs" : "shipments need"} attention`;

  const insightTitle = $("#insight-title");
  const insightMessage = $("#insight-message");
  const insightBanner = $("#insight-banner");
  if (!needsAttention.length) {
    insightBanner.classList.remove("insight-alert");
    insightTitle.textContent = "You’re all caught up";
    insightMessage.textContent = "No urgent delivery risks right now. Nice work keeping things moving.";
  } else {
    insightBanner.classList.add("insight-alert");
    insightTitle.textContent = `${needsAttention.length} ${needsAttention.length === 1 ? "shipment needs" : "shipments need"} a closer look`;
    const exceptions = needsAttention.filter((item) => scoreShipment(item).key === "critical").length;
    insightMessage.textContent = exceptions
      ? `${exceptions} critical ${exceptions === 1 ? "exception" : "exceptions"} could affect a delivery promise.`
      : "Some estimated delivery dates are later than the customer promise.";
  }
}

function renderRows() {
  const shipments = visibleShipments();
  elements.rows.innerHTML = shipments.map((shipment) => {
    const due = shipment.status === "Delivered" ? `Delivered ${dateLabel(shipment.deliveredAt || shipment.eta)}` : dateLabel(shipment.eta);
    const risk = scoreShipment(shipment);
    const dateClass = ["critical", "at-risk"].includes(risk.key) ? "date-late" : "";
    return `<tr class="shipment-row" data-id="${escapeHtml(shipment.id)}" tabindex="0" aria-label="View shipment ${escapeHtml(shipment.tracking)}">
      <td>${trackingMarkup(shipment)}</td>
      <td><div class="destination-cell"><strong>${escapeHtml(shipment.destination || "Not provided")}</strong><small>From ${escapeHtml(shipment.origin || "Not provided")}</small></div></td>
      <td><span class="carrier-name">${escapeHtml(shipment.carrier || "Other")}</span></td>
      <td>${statusMarkup(shipment.status)}</td>
      <td><span class="delivery-date ${dateClass}">${due}</span></td>
      <td>${riskMarkup(shipment)}</td>
      <td><button class="row-more" data-open="${escapeHtml(shipment.id)}" aria-label="Open shipment ${escapeHtml(shipment.tracking)}">···</button></td>
    </tr>`;
  }).join("");

  elements.empty.hidden = shipments.length > 0;
  $("table").hidden = shipments.length === 0;
  $("#result-count").textContent = `Showing ${shipments.length} of ${state.shipments.length} ${state.shipments.length === 1 ? "shipment" : "shipments"}`;
  const hasFilters = state.search || state.carrier || state.view !== "all" || state.tab !== "all";
  elements.clearFilters.hidden = !hasFilters;
  $("#tab-count-all").textContent = state.shipments.length;
  $("#tab-count-risk").textContent = state.shipments.filter((item) => ["critical", "at-risk"].includes(scoreShipment(item).key)).length;
  $("#tab-count-track").textContent = state.shipments.filter((item) => ["on-track", "delivered"].includes(scoreShipment(item).key)).length;
  $$(".table-tab").forEach((tab) => {
    const selected = tab.dataset.filter === state.tab;
    tab.classList.toggle("selected", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
}

function render() {
  refreshCarrierOptions();
  renderMetrics();
  renderRows();
  elements.title.textContent = viewTitles[state.view] ?? "Overview";
  elements.heading.textContent = state.view === "all" ? "All shipments" : viewTitles[state.view];
  elements.subtitle.textContent = state.view === "all"
    ? "A live view of every delivery in your workspace"
    : `A focused view of your ${viewTitles[state.view].toLowerCase()} shipments`;
  $$(".nav-link[data-view]").forEach((link) => {
    const selected = link.dataset.view === state.view;
    link.classList.toggle("active", selected);
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function renderDetails(id) {
  const shipment = state.shipments.find((item) => item.id === id);
  if (!shipment) return;
  const risk = scoreShipment(shipment);
  elements.detailContent.innerHTML = `
    <div class="detail-title-row"><div><h2 id="detail-title">${escapeHtml(shipment.customer)}</h2><p>${escapeHtml(shipment.tracking)}</p></div>${riskMarkup(shipment)}</div>
    <div class="detail-route"><div class="route-point"><span class="route-dot"></span><small>ORIGIN</small><strong>${escapeHtml(shipment.origin || "Not provided")}</strong></div><div class="route-line"><span>✈</span></div><div class="route-point"><span class="route-dot route-dot-end"></span><small>DESTINATION</small><strong>${escapeHtml(shipment.destination || "Not provided")}</strong></div></div>
    <div class="detail-info-grid"><div><small>CARRIER</small><strong>${escapeHtml(shipment.carrier || "Other")}</strong></div><div><small>CURRENT STATUS</small>${statusMarkup(shipment.status)}</div><div><small>ESTIMATED ARRIVAL</small><strong>${dateLabel(shipment.eta, { month: "long", day: "numeric", year: "numeric" })}</strong></div><div><small>CUSTOMER PROMISE</small><strong>${dateLabel(shipment.promisedAt, { month: "long", day: "numeric", year: "numeric" })}</strong></div></div>
    <div class="risk-explanation"><span class="risk-explanation-icon">✦</span><div><strong>${escapeHtml(risk.label)} · ${escapeHtml(risk.detail)}</strong><p>ParcelOps compares the latest estimated arrival with the promised delivery date.</p></div></div>
    <div class="timeline-heading"><h3>Latest carrier update</h3><span>${shipment.lastEventAt ? dateLabel(shipment.lastEventAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Shipment activity"}</span></div>
    <div class="event-card"><span class="event-dot"></span><div><strong>${escapeHtml(shipment.lastEvent || "Shipment information received")}</strong><small>${escapeHtml(shipment.carrier || "Carrier")} · ${escapeHtml(shipment.destination || "Location not provided")}</small></div></div>
    <div class="detail-actions"><button class="button button-secondary" id="delete-shipment" data-id="${escapeHtml(id)}">Delete shipment</button><label class="field status-update">Update status<select id="detail-status" data-id="${escapeHtml(id)}"><option ${shipment.status === "In transit" ? "selected" : ""}>In transit</option><option ${shipment.status === "Out for delivery" ? "selected" : ""}>Out for delivery</option><option ${shipment.status === "Exception" ? "selected" : ""}>Exception</option><option ${shipment.status === "Customs" ? "selected" : ""}>Customs</option><option ${shipment.status === "Label created" ? "selected" : ""}>Label created</option><option ${shipment.status === "Delivered" ? "selected" : ""}>Delivered</option></select></label></div>`;
  elements.detailOverlay.hidden = false;
  document.body.classList.add("modal-open");
  $(".close-button", elements.detailOverlay)?.focus();
}

function openModal(overlay) {
  overlay.hidden = false;
  document.body.classList.add("modal-open");
  overlay.querySelector("input, select, button")?.focus();
}

function closeModal(overlay) {
  overlay.hidden = true;
  if ($$(".overlay:not([hidden])").length === 0) document.body.classList.remove("modal-open");
}

function addShipment(formData) {
  const tracking = String(formData.get("tracking")).trim();
  if (state.shipments.some((shipment) => shipment.tracking.toLowerCase() === tracking.toLowerCase())) {
    elements.formError.textContent = "That tracking number is already in your workspace.";
    return;
  }
  const shipment = {
    id: createId(),
    tracking,
    customer: String(formData.get("customer")).trim(),
    carrier: String(formData.get("carrier")).trim(),
    origin: String(formData.get("origin")).trim(),
    destination: String(formData.get("destination")).trim(),
    eta: String(formData.get("eta")),
    promisedAt: String(formData.get("promisedAt")),
    status: String(formData.get("status")),
    shippedAt: todayString(),
    lastEvent: "Shipment added to ParcelOps",
    lastEventAt: new Date().toISOString(),
  };
  state.shipments.unshift(shipment);
  const saved = persist();
  render();
  closeModal(elements.addOverlay);
  elements.form.reset();
  elements.formError.textContent = "";
  if (saved) showToast("Shipment added to your workspace.");
}

function downloadCsv() {
  const csv = toCsv(state.shipments);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `parcelops-shipments-${todayString()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  showToast(`${state.shipments.length} shipments exported.`);
}

async function importCsv(file) {
  if (file.size > 2 * 1024 * 1024) {
    showToast("CSV files must be smaller than 2 MB.", "error");
    return;
  }
  try {
    const imported = parseCsv(await file.text());
    if (!imported.length) throw new Error("CSV has a header row but no shipment records.");
    let added = 0;
    let updated = 0;
    const existing = new Map(state.shipments.map((item, index) => [item.tracking.toLowerCase(), index]));
    for (const item of imported) {
      const currentIndex = existing.get(item.tracking.toLowerCase());
      if (currentIndex === undefined) {
        state.shipments.push(item);
        existing.set(item.tracking.toLowerCase(), state.shipments.length - 1);
        added += 1;
      } else {
        state.shipments[currentIndex] = { ...state.shipments[currentIndex], ...item, id: state.shipments[currentIndex].id };
        updated += 1;
      }
    }
    const saved = persist();
    render();
    if (saved) showToast(`Imported ${added} new ${added === 1 ? "shipment" : "shipments"}${updated ? ` and updated ${updated}` : ""}.`);
  } catch (error) {
    showToast(`Import failed: ${error.message}`, "error");
  }
}

function resetDemo() {
  if (!window.confirm("Restore the sample workspace? This replaces the shipments currently saved on this device.")) return;
  state.shipments = makeDemoShipments();
  state.view = "all";
  state.tab = "all";
  state.search = "";
  state.carrier = "";
  elements.search.value = "";
  const saved = persist();
  render();
  if (saved) showToast("Sample shipments restored.");
}

function bindEvents() {
  $$(".nav-link[data-view]").forEach((link) => link.addEventListener("click", () => {
    state.view = link.dataset.view;
    state.tab = "all";
    render();
  }));
  $$(".table-tab").forEach((tab) => tab.addEventListener("click", () => {
    state.tab = tab.dataset.filter;
    render();
  }));
  elements.search.addEventListener("input", () => {
    state.search = elements.search.value;
    renderRows();
  });
  elements.carrier.addEventListener("change", () => {
    state.carrier = elements.carrier.value;
    renderRows();
  });
  $("#sort-button").addEventListener("click", (event) => {
    state.sortDescending = !state.sortDescending;
    event.currentTarget.classList.toggle("sort-desc", state.sortDescending);
    renderRows();
  });
  $("#clear-filters").addEventListener("click", () => {
    state.view = "all";
    state.tab = "all";
    state.search = "";
    state.carrier = "";
    elements.search.value = "";
    render();
  });
  $("#shipment-rows").addEventListener("click", (event) => {
    const row = event.target.closest("[data-id]");
    if (row) renderDetails(row.dataset.id);
  });
  $("#shipment-rows").addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("tr[data-id]")) {
      event.preventDefault();
      renderDetails(event.target.dataset.id);
    }
  });
  $("#detail-content").addEventListener("change", (event) => {
    if (!event.target.matches("#detail-status")) return;
    const shipment = state.shipments.find((item) => item.id === event.target.dataset.id);
    if (!shipment) return;
    shipment.status = event.target.value;
    shipment.lastEvent = event.target.value === "Delivered" ? "Delivered · Marked by operations" : `Status updated to ${event.target.value}`;
    shipment.lastEventAt = new Date().toISOString();
    if (event.target.value === "Delivered") shipment.deliveredAt = todayString();
    const saved = persist();
    render();
    renderDetails(shipment.id);
    if (saved) showToast("Shipment status updated.");
  });
  $("#detail-content").addEventListener("click", (event) => {
    if (!event.target.closest("#delete-shipment")) return;
    const id = event.target.closest("#delete-shipment").dataset.id;
    const shipment = state.shipments.find((item) => item.id === id);
    if (!shipment || !window.confirm(`Delete shipment ${shipment.tracking}?`)) return;
    state.shipments = state.shipments.filter((item) => item.id !== id);
    const saved = persist();
    closeModal(elements.detailOverlay);
    render();
    if (saved) showToast("Shipment deleted.");
  });
  $("#add-shipment").addEventListener("click", () => openModal(elements.addOverlay));
  $("#empty-add").addEventListener("click", () => openModal(elements.addOverlay));
  $("#import-button").addEventListener("click", () => $("#csv-input").click());
  $("#csv-input").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    if (file) await importCsv(file);
    event.target.value = "";
  });
  $("#export-button").addEventListener("click", downloadCsv);
  $("#reset-demo").addEventListener("click", resetDemo);
  $("#review-risks").addEventListener("click", () => {
    state.view = "exceptions";
    state.tab = "all";
    render();
  });
  elements.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!elements.form.reportValidity()) return;
    addShipment(new FormData(elements.form));
  });
  $$(".close-button").forEach((button) => button.addEventListener("click", () => closeModal(button.closest(".overlay"))));
  $$(".overlay").forEach((overlay) => overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeModal(overlay);
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") $$(".overlay:not([hidden])").forEach(closeModal);
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      elements.search.focus();
    }
  });
}

$("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
$("#shipment-form [name=eta]").value = todayString();
const defaultPromise = new Date();
defaultPromise.setDate(defaultPromise.getDate() + 1);
$("#shipment-form [name=promisedAt]").value = `${defaultPromise.getFullYear()}-${String(defaultPromise.getMonth() + 1).padStart(2, "0")}-${String(defaultPromise.getDate()).padStart(2, "0")}`;
bindEvents();
render();
