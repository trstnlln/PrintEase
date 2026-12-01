import { escapeHtml as e, terminal } from "./model.mjs";
import { serviceRequestsLink } from "./service-desk.mjs";
import { icon, orderCard, orderFilters, submissionBanner } from "./view.mjs";

export function inboxOrdersList(state, inbox) {
  const rows = inbox.rows(state);
  const term = state.search.trim().toLocaleLowerCase();
  const visible = rows.filter(({ order, shopId, shopName }) => {
    if (inbox.shopFilter !== null && inbox.shopFilter !== shopId) return false;
    if (state.filter === "Active" && terminal.includes(order.status)) return false;
    if (state.filter === "History" && !terminal.includes(order.status)) return false;
    if (!["All", "Active", "History"].includes(state.filter) && state.filter !== order.status) return false;
    return !term || [order.fileName, order.queue ?? "", shopName].join(" ").toLocaleLowerCase().includes(term);
  }).sort((a, b) => b.order.createdAt - a.order.createdAt);
  if (visible.length) return visible.map(row => orderCard(row.order, false, row)).join("");
  const loading = Array.from(inbox.scopes.values()).some(scope => scope.loading);
  if (loading && !rows.length) return '<p class="notice" role="status">Loading your orders…</p>';
  const filtered = rows.length || term || state.filter !== "All" || inbox.shopFilter !== null;
  return `<div class="card empty">
    ${icon("empty")}
    <h2>${filtered ? "No matching orders" : "No orders to show yet"}</h2>
    <p>${filtered ? "Try another search or choose a different filter." : "Your print requests appear here after you send them."}</p>
    ${filtered ? "" : '<a class="button outline" href="#home">Browse print shops</a>'}
  </div>`;
}

export function ordersPage(state, inbox, directory) {
  const rows = inbox.rows(state);
  const unread = rows.filter(row => row.newMessage || row.statusUnread).length;
  const select = [...(inbox.names || [])].map(([id, name]) => {
    const value = id || "nano";
    return `<option value="${e(value)}" ${inbox.shopFilter === id ? "selected" : ""}>${e(name)}</option>`;
  }).join("");
  const scopes = Array.from(inbox.scopes.values());
  const notices = [
    [scopes.some(scope => scope.error) || directory.error, "Some shops could not sync. Try reloading orders."],
    [scopes.some(scope => scope.limited), "Showing the latest 500 requests per shop."],
    [!state.online || scopes.some(scope => scope.cached), "Showing saved orders while updates sync."]
  ].filter(([when]) => when).map(([, label]) => `<p class="notice" role="status">${label}</p>`).join("");
  return `<div class="customer-orders">
    <header class="page-title orders-page-title">
      <div><h1>Your orders</h1><p class="muted">Track print requests from all shops in one place.</p></div>
      ${unread ? `<span class="badge orders-update-count">${unread} with new updates</span>` : ""}
    </header>
    ${submissionBanner(state)}
    ${serviceRequestsLink(state)}
    ${notices}
    ${scopes.some(scope => scope.error) || directory.error ?
      '<button class="button outline" data-action="reload-orders">Reload orders</button>' : ""}
    <div class="card inbox-toolbar">
      <label>Print shop
        <select id="order-shop-filter"><option value="all">All print shops</option>${select}</select>
      </label>
      <label>Search
        <input id="order-search" type="search" placeholder="File, shop, or queue number" value="${e(state.search)}">
      </label>
      ${orderFilters(state)}
    </div>
    <section class="orders-list inbox-orders" id="orders-list" aria-label="Print requests">
      ${inboxOrdersList(state, inbox)}
    </section>
    <p class="inbox-history"><a class="text-action" href="#history">Find older orders</a>
      <small>Search in ${e(state.settings.name)}.</small></p>
  </div>`;
}
