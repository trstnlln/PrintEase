import { shopPath } from "./shop-scope.mjs";
import { collection, doc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, where } from "firebase/firestore";
import { escapeHtml as e, terminal, validateOptions } from "./model.mjs";

import { badge, icon } from "./ui.mjs";

const pageSize = 25;
const dateBoundary = (text, end = false) => Date.parse(text + (end ? "T23:59:59.999+08:00" : "T00:00:00+08:00"));

export class OrderHistory {
  constructor() { this.reset(); }
  reset() {
    this.stop?.();
    this.stop = null;
    this.watchId = null;
    this.filters = { id: "", from: "", until: "" };
    this.rows = [];
    this.saved = new Map();
    this.cursor = null;
    this.searched = false;
    this.started = false;
    this.error = null;
  }

  async search(state, backend, append = false) {
    const requestId = this.filters.id.trim();
    if (requestId && !/^[A-Za-z0-9_-]{1,128}$/.test(requestId)) throw new Error("Enter a valid full request ID.");
    const from = this.filters.from ? dateBoundary(this.filters.from) : null;
    const until = this.filters.until ? dateBoundary(this.filters.until, true) : null;
    if ([from, until].some(value => value !== null && !Number.isFinite(value)) || from !== null && until !== null && from > until) {
      throw new Error("Choose a valid start and end date.");
    }
    const generation = this.saved;
    const staff = state.session.admin;
    const keep = order => {
      if (staff && !terminal.includes(order.status)) return false;
      try { validateOptions(order.options); return Number.isFinite(order.createdAt); } catch { return false; }
    };
    let rows = [], cursor = null;
    if (state.mode === "demo") {
      const matches = state.orders.filter(order => keep(order) && (requestId ? order.id === requestId :
        (from === null || order.createdAt >= from) && (until === null || order.createdAt <= until)))
        .sort((a,b) => b.createdAt - a.createdAt);
      const offset = append ? this.cursor : 0;
      rows = matches.slice(offset, offset + pageSize);
      cursor = matches.length > offset + rows.length ? offset + rows.length : null;
    } else if (requestId) {
      const snap = await getDocFromServer(doc(backend.db, ...shopPath(state.shopId, "orders", requestId)));
      if (snap.exists()) rows = [{ id: snap.id, ...snap.data() }];
    } else {
      const terms = [
        ...(staff ? [where("status", "in", terminal)] : [where("ownerId", "==", state.session.uid)]),
        ...(from === null ? [] : [where("createdAt", ">=", from)]),
        ...(until === null ? [] : [where("createdAt", "<=", until)]),
        orderBy("createdAt", "desc"), ...(append && this.cursor ? [startAfter(this.cursor)] : []), limit(pageSize + 1)
      ];
      const snap = await getDocsFromServer(query(collection(backend.db, ...shopPath(state.shopId, "orders")), ...terms));
      rows = snap.docs.slice(0, pageSize).map(d => ({ id: d.id, ...d.data() }));
      cursor = snap.size > pageSize ? snap.docs[pageSize - 1] : null;
    }
    if (this.saved !== generation) return;
    rows = rows.filter(keep);
    for (const order of rows) this.saved.set(order.id, order);
    this.rows = append ? [...this.rows, ...rows] : rows;
    this.cursor = cursor;
    this.searched = true;
  }

  watch(state, backend, baseOrders, update) {
    const id = ["detail","order-messages"].includes(state.route) && state.session && state.mode !== "demo" &&
      !baseOrders.some(order => order.id === state.selected) && this.saved.has(state.selected) ? state.selected : null;
    if (id === this.watchId) return;
    this.stop?.();
    this.stop = null;
    this.watchId = id;
    if (!id) return;
    this.stop = onSnapshot(doc(backend.db, ...shopPath(state.shopId, "orders", id)), snapshot => {
      if (this.watchId !== id) return;
      if (snapshot.exists()) this.saved.set(id, { id, ...snapshot.data() });
      else this.saved.delete(id);
      update();
    }, () => {
      if (this.watchId !== id) return;
      this.saved.delete(id);
      update();
    });
  }

  combined(orders) {
    const merged = new Map(this.saved);
    for (const order of orders) merged.set(order.id, order);
    return [...merged.values()];
  }
}

const when = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export function historyView(state, history) {
  const { id, from, until } = history.filters;
  const staff = state.session.admin;
  const offline = !state.online && state.mode !== "demo";
  const disabled = state.busy || offline ? "disabled" : "";
  return `<div class="page-title"><div><a class="text-action" href="#orders">${icon("back")} ${staff ? "Back to queue" : "Back to orders"}</a>
      ${staff ? `<div class="eyebrow">${e(state.settings.name)}</div>` : ""}
      <h1>${staff ? "Print history" : "Find print orders"}</h1>
      ${staff ? '<p class="muted">Completed, rejected, and cancelled requests.</p>' : ""}</div></div>
    <form class="card stack history-search" id="history-search">
      <label>Full request ID<input id="history-id" value="${e(id)}" maxlength="128" placeholder="Enter the ID from the request details"></label>
      <div class="history-dates"><label>From (PH date)<input id="history-from" type="date" value="${e(from)}"></label>
      <label>Through (PH date)<input id="history-until" type="date" value="${e(until)}"></label></div>
      <p class="small">Use the dates or full request ID to narrow the results.</p>
      <button class="button" ${disabled}>${state.busy ? "Loading…" : "Search orders"}</button>
    </form>
    <div class="stack history-results" aria-busy="${state.busy}">
      ${offline ? '<p class="notice">Reconnect to search order history.</p>' : ""}
      ${history.error ? `<p class="notice error" role="alert">${e(history.error)}</p>` : ""}
      ${history.rows.map(order => `<a class="card service-row" href="#detail/${encodeURIComponent(order.id)}${staff ? "/history" : ""}"><div><strong>${e(order.fileName)}</strong>
        <p class="muted">${e(when.format(order.createdAt))} · ${e(staff ? order.studentName : order.id)}</p></div>${badge(order.status)}</a>`).join("")}
      ${history.searched && !history.rows.length && !state.busy && !history.error ? '<p class="notice">No matching orders.</p>' : ""}
      ${history.cursor !== null ? `<button class="button outline" data-action="history-more" ${disabled}>Load older orders</button>` : ""}
    </div>`;
}
