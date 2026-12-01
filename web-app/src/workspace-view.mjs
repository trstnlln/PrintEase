import { canUseMessages } from "./order-activity.mjs";
import { MAX_FILE_MB, defaultShop, escapeHtml as e, pesos } from "./model.mjs";
import { shopCard } from "./shop-card.mjs";
import { brand, button, icon, themeToggle } from "./ui.mjs";

function avatar(session, large = false) {
  let photo = null;
  try {
    const url = new URL(session.photoUrl);
    if (url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443") && (url.hostname === "googleusercontent.com" || url.hostname.endsWith(".googleusercontent.com") || url.hostname.endsWith(".ggpht.com"))) photo = url.href;
  } catch {
  }
  const initial = e(session.name?.trim()?.[0]?.toUpperCase() || "P");
  return `<${large ? "div" : "a"} class="${large ? "profile-avatar" : "avatar"} user-avatar" ${large ? `role="img" aria-label="Profile photo for ${e(session.name)}"` : `href="#account" aria-label="Open profile for ${e(session.name)}"`}><span class="avatar-initial" aria-hidden="true">${initial}</span>${photo ? `<img class="profile-photo" src="${e(photo)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ""}</${large ? "div" : "a"}>`;
}
function shell(s, content) {
  const session = s.session;
  const nav = [
    ["home", "Home", "home"],
    session.manageShops ? ["shops", "Print shops", "store"] : ["orders", session.admin ? "Queue" : "Orders", "orders"],
    ["account", "Account", "account"]
  ];
  const active = {
    "print-shop": "orders", request: "orders", detail: "orders", history: "orders", "order-messages": "orders",
    services: "orders", "service-new": "orders", "service-detail": "orders", messages: "orders",
    settings: "account", shops: session.manageShops ? "shops" : session.admin ? "account" : "home"
  }[s.route] || s.route;
  const section = { detail: "Order details", request: "New print request", shops: "Print shops", "print-shop": "Choose a print shop", messages: "Messages" }[s.route]
    || nav.find(([route]) => route === s.route)?.[1] || "Home";
  const role = session.manageShops ? "PrintEase Admin" : session.admin ? "Shop Staff" : "";
  const manageShops = session.manageShops && s.shopsAvailable;
  const shop = (s.settings || defaultShop()).name;
  const unread = s.unreadOrders ?? 0;
  const navigation = mobile => nav.map(([route, label, symbol]) => {
    const count = route === "orders" && unread
      ? `<span class="nav-count" aria-label="${unread} orders with new updates">${unread > 99 ? "99+" : unread}</span>`
      : "";
    return `<a href="#${route}" class="${mobile ? "" : "nav-item "}${active === route ? "active" : ""}"
      ${active === route ? 'aria-current="page"' : ""}>
      ${mobile ? `<span class="icon-wrap">${icon(symbol)}</span>` : icon(symbol)}
      ${label}${count}</a>`;
  }).join("");
  return `<div class="shell">
    <aside class="sidebar">
      ${brand()}
      <div class="eyebrow">${session.manageShops ? "PrintEase workspace" : session.admin ? "Shop workspace" : "Your print desk"}</div>
      <nav class="nav-items" aria-label="Main navigation">${navigation(false)}</nav>
      <div class="sidebar-bottom">
        ${manageShops
          ? `<a class="shop-note directory-shortcut" href="#shops">${icon("store")}<b>Manage printing shops</b><small>Shop details and staff access</small></a>`
          : `<div class="shop-note">${icon("store")}<b class="compact-label">${e(shop)}</b><small>Near BSU Alangilan<br>Payment upon pickup</small></div>`}
        <div class="row">${avatar(session)}<div class="grow">
          <b class="compact-label">${e(session.name)}</b>${role ? `<div class="small">${role}</div>` : ""}
        </div><button class="icon-button" data-action="sign-out" aria-label="Sign out" ${s.busy ? "disabled" : ""}>${icon("logout")}</button></div>
      </div>
    </aside>
    <header class="topbar">${brand()}
        <div class="breadcrumb">Your workspace ${icon("right")} <b>${section}</b></div>
        <div class="top-actions">${themeToggle()}
          ${session.admin && canUseMessages(session) ? `<a class="icon-button message-shortcut" href="#messages" aria-label="Messages${unread ? `, ${unread} unread` : ""}" title="Messages">${icon("message")}<span class="message-shortcut-label">Messages</span>${unread ? `<span class="nav-count" aria-hidden="true">${unread > 99 ? "99+" : unread}</span>` : ""}</a>` : ""}
          ${s.mode === "demo" ? '<span class="badge">DEMO</span>' :
            `<span class="small row online-label"><span class="dot ${s.online ? "" : "offline-dot"}"></span>${s.online ? "Connected" : "Offline"}</span>`}
          ${avatar(session)}
          <button class="icon-button" data-action="sign-out" aria-label="Sign out" ${s.busy ? "disabled" : ""}>${icon("logout")}</button>
        </div>
    </header>
    <p class="pull-refresh-status" role="status" ${s.refreshing ? "" : "hidden"}>${s.refreshing ? "Refreshing…" : ""}</p>
    <div class="workspace">
      <main id="main" tabindex="-1" class="main ${s.route === "request" ? "request-page" :
        s.route === "detail" ? "order-detail-page" : s.route === "home" && !session.admin ? "customer-home" : ""}">${content}</main>
    </div>
    <nav class="bottom-nav" aria-label="Mobile navigation">${navigation(true)}</nav>
  </div>`;
}
function accountView(s) {
  const role = s.session.admin ? (s.session.manageShops ? "PrintEase Admin" : "Shop Staff") : "";
  const canManage = s.shopsAvailable && s.session.manageShops;
  const profile = `<section class="card stack">
    ${avatar(s.session, true)}<div><h2>${e(s.session.name)}</h2>
      <p class="muted text-wrap">${e(s.session.email)}</p></div>
    ${role ? `<span class="badge account-role">${role}</span>` : ""}
    ${s.mode === "live" ? `<details class="account-id">
      <summary>PrintEase Account ID</summary>
      <p class="small">Share this ID with the shop when they add you as staff.</p>
      <code>${e(s.session.uid)}</code>
      ${button("Copy ID", "copy-account-id", { cls: "outline" })}
    </details>` : ""}
    ${s.shopsAvailable && s.session.admin && !canManage
      ? button("Your shop details", "open-shops", { cls: "outline", icon: "store" }) : ""}
    ${button("Sign out", "sign-out", { cls: "outline", icon: "logout", disabled: s.busy })}
  </section>`;
  const workspace = canManage ? `<section class="card stack admin-directory-panel">
    <span class="pdf-icon">${icon("store")}</span>
    <div><h2>Printing shops</h2><p class="muted">View all shops, update their details, and manage staff access.</p></div>
    ${button("Manage printing shops", "open-shops", { icon: "store" })}
  </section>` : "";
  const alerts = !s.session.admin && s.mode !== "demo" && !s.shopId ? pickupAlertSettings(s) : "";
  const selectedShop = !canManage ? `
    ${s.shopsAvailable && !s.session.admin ? button("Choose a print shop", "open-shops", { cls: "outline", icon: "store" }) : ""}
    ${shopCard(s, true)}${accountPrices(s)}` : "";
  const install = `<section class="card stack">
    <div class="row">${icon("phone", "big")}<h2>Install PrintEase on your phone</h2></div>
    <p class="small">Add a shortcut on Android or iPhone for quick access to PrintEase.</p>
    ${button("View installation steps", "install", { cls: "outline" })}
  </section>`;
  const demo = s.mode === "demo" ? `<section class="card stack"><h2>Try another role</h2>
    <p class="small">Demo orders are saved in this browser. Switch roles to review the same requests.</p>
    ${button(s.session.admin ? "Switch to customer" : "Switch to administrator", "switch-role", { cls: "outline", disabled: s.busy })}
  </section>` : "";
  return `<div class="page-title"><div><h1>${s.session.admin ? "Account" : "Account & print guide"}</h1></div></div>
    <div class="account-grid">${profile}${workspace}${alerts}${selectedShop}${install}${demo}</div>`;
}

function pickupAlertSettings(s) {
  const push = s.push || {};
  return `<section class="card stack">
    <h2>Pickup alerts from Nano</h2>
    <p class="small">${push.enabled ? "Alerts are enabled on this device." :
      "Enable background pickup alerts from Nano Print Alangilan. On iPhone, install PrintEase from Safari first."}</p>
    ${button(push.enabled ? "Turn off alerts" : push.enabling ? "Enabling pickup alerts…" : "Enable pickup alerts", push.enabled ? "push-disable" : "push-enable",
      { cls: "outline", disabled: s.busy || push.syncing })}
    ${push.enabled ? button("Send a test alert", "push-test", { cls: "ghost", disabled: s.busy }) : ""}
    ${push.message ? `<p class="notice${push.error ? " error" : ""}" role="${push.error ? "alert" : "status"}">${e(push.message)}</p>` : ""}
    <small>Open Orders for the latest updates from your shops.</small>
  </section>`;
}

function accountPrices(s) {
  const shop = s.settings || defaultShop();
  const rates = [
    ["A4 / Letter · B&W", pesos(shop.rates.bw) + " / side"],
    ["A4 / Letter · Color", pesos(shop.rates.color) + " / side"],
    ["Legal paper", "+" + pesos(shop.rates.legalExtra) + " / side"]
  ];
  return `<section class="card stack">
    <h2>Print rates</h2>
    <p class="small">${shop.ratesConfirmed
      ? "Shop-confirmed rates. Existing orders keep their estimate."
      : "Sample estimates. The shop confirms the final price."}</p>
    ${rates.map(([label, value]) => `<div class="price-line"><span>${label}</span><b>${value}</b></div>`).join("")}
    <hr>
    <p class="small">PDF, JPG, and PNG up to ${MAX_FILE_MB} MB per file. Export Word, PowerPoint, and Excel to PDF first.</p>
    ${s.session.admin ? button("Manage shop details & rates", "shop-settings", { cls: "outline", icon: "store", disabled: s.busy }) : ""}
  </section>`;
}

export { accountView, avatar, shell };
