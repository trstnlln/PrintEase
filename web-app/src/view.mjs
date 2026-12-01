import { badge, brand, button, icon, themeToggle } from "./ui.mjs";
import { serviceRequestsLink, servicesAvailable } from "./service-desk.mjs";
import { catalog, MAX_SERVICE_PRICE, offeredServices } from "./service-catalog.mjs";
import { currentTransfer, requestTransferView } from "./request-transfer.mjs";
import { queueWorkspaceEnabled, queueWorkspaceView } from "./queue-workspace.mjs";
import { shopCard, shopLocationUrl } from "./shop-card.mjs";
import { handoutOptions, printedSides, slideLayouts, slidesPerSide } from "./handout.mjs";
import { printFileTypes } from "./print-file.mjs";
import { MAX_ATTACHMENTS, batchRangeMessage, batchRangesValid, requestOutOfStock, hasPartialRanges, validCopies, validFileOptions } from "./attachment.mjs";
import { nextPickupWindow, inputTime, weekdays } from "./pickup-schedule.mjs";
import { standardPapers, quotedPapers, customDimensions, requiresPaperQuote, paperLabel, paperStock, stockPapers, stockLabels, printScaleLabel } from "./paper.mjs";
import { addons, canAccept, reviewLabel, shopQueueGroups, shopQueueGroup } from "./review.mjs";
import { MAX_FILE_MB, greetingName, escapeHtml as e, pesos, estimate, terminal, statuses, dateLabel, filterOrders, defaultShop, defaultRates, pageLabel, rangeText, orderTotal, collectionCode, pickupLabel } from "./model.mjs";
export function installSteps() {
  return `<p>Open the PrintEase link in your phone’s browser.</p>
    <div class="stack"><div><h3>Android · Chrome</h3>
      <ol class="install-steps"><li>Tap Chrome’s three-dot menu.</li><li>Tap <b>Add to Home screen</b>, then <b>Install</b> or <b>Create shortcut</b>. Some versions show <b>Install app</b> in the menu.</li></ol></div>
    <div><h3>iPhone · Safari</h3>
      <ol class="install-steps"><li>Tap <b>Share</b> ${icon("share")}.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol></div></div>
    <small>Open PrintEase from your Home screen and sign in. Live orders need an internet connection.</small>`;
}
export function startupView() {
  return `<main id="main" class="startup" tabindex="-1"><img src="/assets/logo.png" alt=""><h1>PrintEase</h1>
    <p role="status">Getting your print desk ready…</p></main>`;
}
function authView(s) {
  const demo = s.mode === "demo";
  return `<div class="auth"><div class="auth-theme">${themeToggle()}</div><section class="auth-story">${brand()}<div><div class="eyebrow">Made for your campus</div><h1 class="headline">A little less queue.<br><span>A little more you.</span></h1><p class="lead">Your documents, printed on your schedule. Submit from anywhere. Pick up when it\u2019s ready.</p><div class="auth-art" aria-hidden="true"><div class="paper-preview"><div class="row between"><span class="pdf-icon">${icon("pdf")}</span><span class="badge">PDF \xB7 ${MAX_FILE_MB} MB max</span></div><h3 style="margin-top:16px">Your next great idea.pdf</h3><div class="paper-line"></div><div class="paper-line"></div><div class="paper-line short"></div><div class="row between" style="margin-top:22px"><span class="small">From upload to pickup</span>${icon("right")}</div></div><div class="ready-float"><div class="row">${icon("ready")}<div><b>Printed, without the wait.</b><div class="small">Make room for your next class.</div></div></div></div></div></div><p class="small">Print online \xB7 Collect near BSU Alangilan</p></section><main id="main" class="auth-main"><div class="auth-form stack"><div class="auth-mobile-intro" style="display:none">${brand()}<div class="eyebrow">Your campus. Your time.</div><h1>Great prints.<br>Less waiting.</h1><p class="muted">Submit your PDF, follow the queue, and pick up when it\u2019s ready.</p></div><div><span class="badge">${demo ? "LOCAL DEMO" : "PRINTEASE FOR THE WEB"}</span><h2>${demo ? "Try a smoother print day." : s.auth.register ? "Create your account" : "Welcome back."}</h2><p class="small">${demo ? "Explore both sides of the print shop. Demo orders stay in this browser." : "Your nearby print shop, wherever you are."}</p></div>${s.syncError ? `<div class="notice error">${icon("info")}<span>${e(s.syncError)}</span></div>` : ""}${demo ? `<div class="card stack">${button("Continue as customer", "demo-student", { icon: "account", disabled: s.busy })}${button("Explore the shop workspace", "demo-admin", { icon: "store", cls: "outline", disabled: s.busy })}<small>No real accounts or cloud uploads. Files are saved only in this browser.</small></div>${button("Back to Google sign-in", "use-live", { cls: "ghost", disabled: s.busy })}` : `<div class="card stack"><button class="button google full" data-action="google" ${s.busy || !s.ready ? "disabled" : ""}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38c-.23 1.25-.94 2.31-2 3.02v2.51h3.24c1.9-1.75 2.98-4.32 2.98-7.36z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59C4.72 19.76 8.1 22 12 22z"/><path fill="#FBBC05" d="M6.41 13.91a6 6 0 0 1 0-3.82V7.5H3.07a10 10 0 0 0 0 9z"/><path fill="#EA4335" d="M12 5.97c1.47 0 2.79.51 3.83 1.51l2.87-2.87C16.96 3 14.7 2 12 2a10 10 0 0 0-8.93 5.5l3.34 2.59C7.2 7.73 9.4 5.97 12 5.97z"/></svg>Continue with Google</button><div class="divider">or use email</div><form id="auth-form" class="form">${s.auth.error ? `<div class="notice error auth-error" role="alert">${icon("info")}<span>${e(s.auth.error)}</span></div>` : ""}${s.auth.register ? `<label>Full name<input id="auth-name" name="name" autocomplete="name" minlength="2" maxlength="200" value="${e(s.auth.name)}" required ${s.busy ? "disabled" : ""}></label>` : ""}<label>Email address<input id="auth-email" name="email" autocomplete="email" type="email" value="${e(s.auth.email)}" placeholder="you@example.com" required ${s.busy ? "disabled" : ""}></label><label>Password<span class="pass-field"><input id="auth-password" name="password" autocomplete="${s.auth.register ? "new-password" : "current-password"}" type="${s.auth.visible ? "text" : "password"}" value="${e(s.auth.password)}" ${s.auth.register ? 'minlength="8"' : ""} required ${s.busy ? "disabled" : ""}><button type="button" data-action="toggle-password" aria-label="${s.auth.visible ? "Hide" : "Show"} password">${icon("eye")}</button></span>${s.auth.register ? "<small>At least 8 characters</small>" : ""}</label><button class="button full" type="submit" ${s.busy || !s.ready ? "disabled" : ""}>${s.busy ? "Please wait\u2026" : !s.ready ? "Connecting\u2026" : s.auth.register ? "Create account" : "Sign in"}</button></form>${!s.auth.register ? '<button class="inline-link" data-action="reset-password">Reset password</button>' : ""}<button class="inline-link" data-action="toggle-auth">${s.auth.register ? "Already registered? Sign in" : "New here? Create an account"}</button></div><button class="text-action" data-action="use-demo">Explore the demo first ${icon("right")}</button>`}<p class="small">${icon("phone")} <button class="inline-link" data-action="install">Install on your phone</button></p></div></main></div>`;
}
function orderCard(order, admin, shop = null, readOnly = false, selected) {
  const { options, review, queue } = order;
  const price = review?.quote != null ? pesos(review.quote)
    : requiresPaperQuote(options.paper) || order.attachments?.length ? "Shop quote" : pesos(orderTotal(order));
  const document = admin ? e(order.studentName)
    : `${options.pages} ${options.pages === 1 ? "page" : "pages"} · ${options.copies} ${options.copies === 1 ? "copy" : "copies"} · ${e(paperLabel(options.paper))}`;
  const position = queue ? `Queue #${String(queue).padStart(3, "0")} · ${e(order.queueDay)}`
    : `Submitted ${e(dateLabel(order.createdAt))}`;
  const pickup = shop && !terminal.includes(order.status)
    ? `<span class="file-sub order-pickup">${e(pickupLabel(order))}</span>` : "";
  const alerts = shop && (shop.statusUnread || shop.newMessage) ? `<span class="order-card-alerts">
    ${shop.statusUnread ? `<span class="badge order-update">${e(shop.stateAlert.label)}</span>` : ""}
    ${shop.newMessage ? '<span class="badge order-update">New message</span>' : ""}</span>` : "";
  const element = readOnly ? "article" : "button";
  return `<${element} class="order-card ${readOnly ? "queue-view-row" : ""} ${shop ? "inbox-order-card" : ""}"
    ${readOnly ? "" : `data-action="order" data-id="${e(order.id)}"`}
    ${selected === undefined ? "" : `aria-pressed="${selected}"`}
    ${shop ? `data-shop-id="${e(shop.shopId)}" id="inbox-order-${e(shop.shopId || "nano")}-${e(order.id)}"` : ""}>
    <span class="file-main"><span class="pdf-icon">${icon("pdf")}</span><span class="grow">
      ${shop ? `<span class="order-shop-name">${e(shop.shopName)}</span>` : ""}
      <span class="file-title">${e(order.fileName)}</span>
      <span class="file-sub">${document}<br>${position}</span>
      ${pickup}${alerts}
    </span></span>
    <span class="status-cell">${badge(reviewLabel(order))}</span>
    <span class="order-amount">${price}</span>
    ${readOnly ? "" : icon("right", "chevron")}
  </${element}>`;
}

function orderFilters(state) {
  const filters = [["All", "All"], ...(state.session.admin ? [["Pending", "Pending"]] : []),
    ["Active", "Active"], ["Ready for Pickup", "Ready"], ["History", "History"]];
  return `<div class="filters" aria-label="Filter orders">${filters.map(([value, name]) => {
    const active = value === state.filter;
    return `<button class="filter ${active ? "active" : ""}" id="order-filter-${name.toLowerCase()}"
      data-action="filter" data-filter="${value}" aria-pressed="${active}">${name}</button>`;
  }).join("")}</div>`;
}
function ordersList(s) {
  const filtered = filterOrders(s.orders, { filter: s.filter, search: s.search, admin: s.session.admin });
  const card = order => orderCard(order, s.session.admin, null, s.session.queueReadOnly,
    queueWorkspaceEnabled(s) ? order.id === s.queueSelection : undefined);
  if (filtered.length && s.session.admin && s.filter === "All") {
    return shopQueueGroups.map(group => {
      const orders = filtered.filter(order => shopQueueGroup(order) === group);
      if (!orders.length) return "";
      return `<section class="queue-group" aria-label="${group}"><div class="queue-group-heading"><h3>${group}</h3><span class="badge">${orders.length}</span></div>
        ${orders.map(card).join("")}
      </section>`;
    }).join("");
  }
  if (filtered.length) return filtered.map(card).join("");
  const title = s.orders.length ? "No matching requests" : s.session.admin ? "No requests yet" : "Your queue starts here.";
  const help = s.orders.length ? "Try another search or choose a different filter."
    : s.session.admin ? "New requests for this shop will appear here."
    : "Send your first PDF and follow it from submission to pickup.";
  return `<div class="card empty">${icon("empty")}<h3>${title}</h3><p>${help}</p>
    ${!s.session.admin && !s.orders.length ? button("New print request", "new-request", { icon: "plus" }) : ""}</div>`;
}
function changeShopButton(s) {
  return s.shopsAvailable && !s.session.admin
    ? button("Change print shop", "open-shops", { cls: "outline", icon: "store" })
    : "";
}
function dashboard(s, priorities = "", shopList = "", queuePicker = "") {
  if (s.route === "home" && s.session.manageShops && shopList) {
    return `<div class="page-title"><div><h1>Shop overview</h1>
      <p class="muted">See the print shops listed in PrintEase.</p></div></div>
      ${button("Manage printing shops", "open-shops", { cls: "outline", icon: "store" })}
      ${shopList}`;
  }
  const admin = s.session.admin;
  const overview = s.route === "home";
  const printQueue = admin && !overview;
  const shopName = (s.settings || defaultShop()).name;
  const name = greetingName(s.session.name);
  const greeting = name ? `Hello, ${e(name)}.` : "Hello!";
  const title = admin ? "Print queue" : overview ? greeting : "Your orders";
  const subtitle = s.session.queueReadOnly ? "Track incoming requests and their status."
    : admin ? "Review and update incoming requests." : "Track your requests from submission to pickup.";
  const connection = s.syncError || s.settingsError || (!s.online
    ? "You’re offline. Drafts stay saved on this device. Reconnect to submit or update live orders."
    : s.cached ? "Showing cached orders. New updates will appear when connected." : "");
  const footnote = s.mode === "demo"
    ? "Demo workspace · Orders and PDFs are saved only in this browser."
    : "Pay at the shop when you collect your prints. Check your order for the shop’s pickup estimate.";
  const olderOrders = !s.session.queueReadOnly && (!overview || admin)
    ? '<a class="button outline history-link" href="#history">Find older orders</a>' : "";
  const actions = printQueue ? `<div class="queue-actions">
    ${olderOrders}
    ${button("Shop details & rates", "shop-settings", { cls: "outline", icon: "store", disabled: s.busy })}
  </div>` : olderOrders;
  return `
    ${printQueue ? '<div class="print-queue">' : ""}
    ${!admin && !overview ? submissionBanner(s) : ""}
    <div class="page-title">
      <div><div class="eyebrow">${!admin && overview && !s.shopId ? "Printing near BSU Alangilan" : e(shopName)}</div>
        <h1>${title}</h1>${overview ? "" : `<p class="muted">${subtitle}</p>`}
      </div>
      ${!admin && !overview ? button("New print request", "new-request", { icon: "plus", compact: true }) : ""}
    </div>
    ${queuePicker}
    ${actions}
    ${connection ? `<div class="notice">${icon("wifi")}<span>${e(connection)}</span></div>` : ""}
    ${printQueue && priorities ? `<div class="queue-priorities">${priorities}</div>` : priorities}
    ${overview ? (admin ? "" : homePrintPanel(s)) + shopList : changeShopButton(s)}
    ${admin ? staffServiceEntry(s) : overview ? "" : serviceRequestsLink(s)}
    ${overview ? dashboardOverview(s, shopList) : ""}
    <section${printQueue ? ' class="queue-requests" aria-label="Print requests"' : ""}>
      ${!admin && overview ? '<div class="section-head"><h2>Recent requests</h2><a class="text-action" href="#orders">View all</a></div>' : ""}
      <div class="list-toolbar">${orderFilters(s)}
        <label class="search"><span class="sr-only">Search orders</span>${icon("search")}
          <input id="order-search" type="search" value="${e(s.search)}"
            placeholder="${admin ? "File, customer, or queue" : "Search your documents"}">
        </label>
      </div>
      ${queueWorkspaceEnabled(s) ? `<div class="queue-workbench">
        <div class="orders-list" id="orders-list">${ordersList(s)}</div>
        ${queueWorkspaceView(s)}
      </div>` : `<div class="orders-list" id="orders-list">${ordersList(s)}</div>`}
    </section>
    <p class="footnote">${icon("info")}<span>${footnote}</span></p>
    ${printQueue ? "</div>" : ""}`;
}

function staffServiceEntry(s) {
  const { queueReadOnly } = s.session;
  const available = servicesAvailable(s);
  const description = available
    ? "Review requests, send quotes and reply to customers."
    : queueReadOnly ? "Staff assigned to this shop can view and handle its service requests."
    : "Service requests for this shop need the latest Firestore rules. Publish the rules and reload PrintEase.";
  return `<section class="card service-entry">
    <div><h2>Service requests</h2>
      <p class="muted">${description}</p>
    </div>
    ${available ? '<a class="button outline" href="#services">Open service requests</a>' : ""}
  </section>`;
}

function dashboardOverview(s, shopList) {
  const admin = s.session.admin;
  const active = s.orders.filter(order => !terminal.includes(order.status));
  const ready = s.orders.filter(order => order.status === "Ready for Pickup");
  const pending = s.orders.filter(order => order.status === "Pending");
  const current = ready[0] || active.find(order => order.queue) || active[0];
  const needsResponse = admin ? [] : pending.filter(order => ["quoted", "correction"].includes(order.review?.stage));
  const serviceAction = !shopList && !admin && servicesAvailable(s) && s.settings.acceptingOrders && offeredServices(s.settings).length
    ? `<a class="button outline" href="#service-new" aria-label="Request a service at ${e(s.settings.name)}">Request a service</a>`
    : "";
  const stats = [
    [admin ? "To review" : "In progress", admin ? pending.length : active.length - ready.length, "layers"],
    ["Ready to collect", ready.length, "ready"],
    ["Completed", s.orders.filter(order => order.status === "Completed").length, "check"]
  ];
  return `
    ${shopList ? "" : shopCard(s, false, !admin, serviceAction)}
    ${!admin && !shopList ? queueStatusCard(s.queueStatus) : ""}
    ${!admin && current ? latestRequestCard(current) : ""}
    <section class="grid stats" aria-label="Order overview">
      ${stats.map(([label, value, symbol]) => `<div class="card stat">
        <div class="stat-icon">${icon(symbol)}</div><div><div class="count">${value}</div><small>${label}</small></div>
      </div>`).join("")}
    </section>
    ${needsResponse.length ? `<section class="card review-panel needs-response stack">
      <h2>Requests that need you</h2>
      ${needsResponse.slice(0, 4).map(order => `<button class="order-card" data-action="order" data-id="${e(order.id)}">
        <span class="file-title">${e(order.fileName)}</span><span class="badge">${e(reviewLabel(order))}</span>
      </button>`).join("")}
    </section>` : ""}`;
}

function homePrintPanel(s) {
  const hasDraft = !!s.draft?.pdf;
  return `<section class="card hero">
    <span class="hero-icon">${icon("document")}</span>
    ${icon("document", "hero-watermark")}
    <h2>Send files to print</h2>
    <p>Upload a PDF, JPG, or PNG and collect it at the shop near campus.</p>
    ${hasDraft && s.shopsAvailable ? `<p class="hero-shop">Draft for <strong>${e(s.settings.name)}</strong></p>` : ""}
    ${button(hasDraft ? "Continue your draft" : "New print request", hasDraft ? "continue-request" : "new-request",
      { icon: "plus", cls: "lime" })}
  </section>`;
}

function latestRequestCard(current) {
  return `<section class="card pickup-card">
    <div class="row between"><h2>Latest request</h2>${icon("clock")}</div>
    ${badge(reviewLabel(current))}
    <p class="file-small">${e(current.fileName)}</p>
    ${current.queue ? `<p class="small">Queue #${String(current.queue).padStart(3, "0")}</p>` : ""}
    <button class="button outline" data-action="order" data-id="${e(current.id)}">${current.status === "Ready for Pickup" ? "View pickup details" : "View request"}</button>
  </section>`;
}

function submissionBanner(s) {
  if (!s.submitted) return "";
  const { id, revision } = s.submitted;
  const tracked = s.orders.find(order => order.id === id);
  return `<section class="card submission-banner" role="status"><span class="upload-icon">${icon("check")}</span>
    <div class="grow"><h2>${revision ? "Correction sent" : "Request submitted"}</h2>
    <p class="text-wrap small">Request ID ${e(id)}</p><p>${tracked?.queue ? "Follow this request in Orders." : "The shop will review your files and assign a queue number."}</p></div>
    ${tracked ? `<button class="button outline" data-action="order" data-id="${e(id)}">View request</button>` : ""}</section>`;
}

function queueStatusCard(queue) {
  if (!queue || !Number.isInteger(queue.waiting) || !Number.isInteger(queue.printing)) return "";
  return `<section class="card queue-status-card">
    <h2>Shop queue</h2>
    <p class="queue-status-counts">${queue.waiting} waiting · ${queue.printing} printing</p>
    <p class="small">Reported ${e(dateLabel(queue.checkedAt))}. Check your request for the shop’s pickup estimate.</p>
  </section>`;
}

function pickupWindowCard(shop) {
  const next = nextPickupWindow(shop.pickupSchedule);
  if (!next) return "";
  return `<div class="pickup-estimate"><span class="estimate-symbol">${icon("clock")}</span><div>
    <b>Next pickup window</b><p>${e(next.window)}</p>
    <p class="small">${next.cutoff ? `Same-day request cutoff ${e(next.cutoff)}. ` : ""}Philippine time. The shop confirms when your order is ready.</p>
  </div></div>`;
}

function requestView(s) {
  const submitLabel = s.busy ? "Please wait…" : currentTransfer(s)?.phase === "failed" ? "Review and retry" : "Review request";
  const d = s.draft, o = d.options, shop = s.settings || defaultShop(), valid = validCopies(d);
  const cost = estimate(handoutOptions(o), shop.rates);
  const allowed = (shop.acceptingOrders || d.revision) && !s.settingsError &&
    [d, ...(d.attachments ?? [])].every(validFileOptions) &&
    batchRangesValid(d) && !requestOutOfStock(d, shop);
  const quoteOnly = requiresPaperQuote(o.paper) || !!d.attachments?.length;
  const priceText = d.pdf && valid && allowed ? (quoteOnly ? "Shop quote" : pesos(cost.total)) : "—";
  return `<div class="page-title"><div><button class="text-action" data-action="back">${icon("back")} Back to orders</button><h1>${d.revision ? "Correct your request" : "New print request"}</h1>${s.shopsAvailable ? `<p class="small">Send to <strong>${e(s.settings.name)}</strong></p><button class="text-action" data-action="new-request">Change print shop</button>` : ""}<p class="muted">${d.revision ? e(d.revision.note) : "Add your files, choose how they print, and review your request."}</p></div></div>${queueStatusCard(s.queueStatus)}${pickupWindowCard(shop)}${s.requestError ? `<div class="notice error request-error" role="alert">${icon("info")}<span>${e(s.requestError)}</span></div>` : ""}${s.draftWarning ? `<div class="notice draft-warning" role="status">${icon("info")}<span>${e(s.draftWarning)}</span></div>` : ""}<div id="request-transfer" aria-live="polite">${requestTransferView(s)}</div><div class="request-layout"><div>${printFilesPicker(s)}${printOptions(s)}${s.reviewAvailable && !d.revision ? addonPicker(d, s.busy) : ""}${d.pdf ? button("Discard this draft", "discard", { cls: "ghost", disabled: s.busy }) : ""}</div><aside class="card estimate stack" aria-label="Order estimate"><div><h2>Print summary</h2></div><div>${d.attachments?.length ? `<div class="price-line"><span>Files</span><b>${1 + d.attachments.length} selected</b></div><p class="small">Check each file’s settings before sending.</p>` : `<div class="price-line"><span>Document</span><b>${d.pdf ? `${d.pdf.pages} pages` : "Not selected"}</b></div><div class="price-line"><span>Paper</span><b id="summary-paper">${e(paperLabel(o.paper))}</b></div><div class="price-line"><span>Copies</span><b id="summary-copies">${valid ? o.copies : "\u2014"}</b></div><div class="price-line"><span>Print mode</span><b id="summary-mode">${o.color ? "Color" : "Black & white"}</b></div><div class="price-line"><span>Sides</span><b id="summary-sides">${o.duplex ? "Double-sided" : "Single-sided"}</b></div><div class="price-line"><span>Page sizing</span><b id="summary-scale">${slidesPerSide(o) > 1 ? `${slidesPerSide(o)} slides per side` : printScaleLabel(o)}</b></div>`}<hr><div class="small" id="summary-price-label">${quoteOnly ? "Pricing" : "Estimated total"}</div><div class="total" id="summary-total">${priceText}</div><small id="summary-formula">${quoteOnly ? "The shop checks your files and sends one price for approval." : d.pdf && valid ? `${printedSides(o)} printed sides \xD7 ${o.copies} copies \xD7 ${pesos(cost.rate)} per printed side<br>${cost.sheets} sheets \xB7 Payment at pickup` : "Choose a document to calculate your estimate."}</small></div><div class="notice" style="margin:0">${icon("info")}<span>${quoteOnly ? "The shop will quote the full request after reviewing your files and paper choices." :
    (shop.ratesConfirmed ? "Shop-confirmed rates." : "Sample estimate. The shop confirms the final price.") + " Duplex uses fewer sheets. The per-side charge stays the same."}</span></div>${!shop.acceptingOrders || s.settingsError ? `<div class="notice error">${icon("info")}<span>${e(s.settingsError || "The shop has paused new requests. Your draft is saved.")}</span></div>` : ""}<div class="desktop-submit">${button(submitLabel, "review", { cls: "full", icon: "right", disabled: !d.pdf || !valid || !allowed || s.busy })}</div></aside></div><div class="mobile-submit"><div class="row"><div style="min-width:94px"><div class="small">${quoteOnly ? "Pricing" : "Estimated total"}</div><strong id="mobile-total">${priceText}</strong></div>${button(submitLabel, "review", { icon: "right", disabled: !d.pdf || !valid || !allowed || s.busy })}</div></div>`;
}
function printFilesPicker(s) {
  const draft = s.draft, pdf = draft.pdf;
  const count = (pdf ? 1 : 0) + (draft.attachments?.length ?? 0);
  const capacity = s.paperSizesAvailable ? MAX_ATTACHMENTS + 1 : 1;
  const disabled = s.busy ? "disabled" : "";
  const reading = s.fileReading;
  return `<section class="step"><h2 class="step-head">Print files</h2>
    <div class="card upload ${pdf ? "selected" : ""}">
      ${reading ? `<div role="status">
        <p class="file-status">${e(reading.stage)} · File ${reading.position} of ${reading.total}</p>
        <p class="small text-wrap">${e(reading.name)}</p>
      </div>${button("Cancel preparation", "cancel-preparation", { cls: "outline" })}`
      : pdf ? '<p class="file-status" role="status">File ready to preview.</p>' : ""}
      <span class="upload-icon">${icon(pdf ? "pdf" : "upload", "big")}</span>
      <h3>${pdf ? e(pdf.name) : "Add documents or images"}</h3>
      <p class="small">${pdf ? `${pdf.pages} pages · ${Math.ceil(pdf.bytes / 1024)} KB${pdf.sourceKind ? " · " + e(pdf.sourceKind) + " converted to PDF" : ""}`
        : `PDF, JPG, or PNG · Up to ${MAX_FILE_MB} MB per file${capacity > 1 ? " · Up to three files" : ""}`}</p>
      <div class="file-picker-actions">
        <label class="button outline file-choose">${icon("plus")}${pdf ? "Replace first file" : capacity > 1 ? "Choose files" : "Choose a file"}
          <input id="pdf-input" type="file" accept="${printFileTypes}" aria-label="${pdf ? "Replace first file" : "Choose print files"}"
            ${!pdf && capacity > 1 ? "multiple" : ""} ${disabled}></label>
        ${pdf && count < capacity ? `<label class="button outline file-choose">${icon("plus")}Add files
          <input id="attachment-input" type="file" accept="${printFileTypes}" multiple aria-label="Add print files" ${disabled}></label>` : ""}
      </div>
      ${pdf && capacity > 1 ? `<p class="small">${count} of ${capacity} files selected</p>` : ""}
      ${pdf ? "" : '<p class="file-help small">Export Word, PowerPoint, or Excel as PDF before uploading.</p>'}
    </div>
  </section>`;
}

function fileOptionsHeading(pdf, position, count, remove = "") {
  return `<header class="file-options-heading">
    <div><p class="small">File ${position} of ${count}</p><h3 id="print-file-${position}" class="text-wrap">${e(pdf.name)}</h3></div>
    ${remove}
  </header>`;
}

function printOptions(s) {
  const files = [s.draft, ...(s.draft.attachments ?? [])];
  return `<section class="step">
    <h2 class="step-head" id="print-options-title">Print options</h2>
    ${files.map((item, index) => printOptionsCard(s, item, index, files.length)).join("")}
  </section>`;
}

const firstFileFields = {
  ranges: "page-ranges", paper: "paper-size", paperWidth: "paper-width", paperHeight: "paper-height",
  copies: "copies", actualSize: "scale", slidesPerSide: "slides-per-side", duplex: "duplex"
};

function printOptionsCard(s, item, index, count) {
  const { pdf, options } = item;
  const disabled = s.busy ? "disabled" : "";
  const id = key => index === 0 ? firstFileFields[key] : `file-${index - 1}-${key}`;
  const field = key => `id="${id(key)}" data-print-field="${key}" ${disabled}`;
  const rangeUnavailable = count > 1;
  const rangeConflict = rangeUnavailable && hasPartialRanges(options);
  const rangeError = item.rangeError || (rangeConflict ? batchRangeMessage : "");
  const remove = pdf ? `<button type="button" class="icon-button file-remove" id="remove-print-file-${index}"
    data-action="remove-print-file" data-index="${index}" aria-label="Remove ${e(pdf.name)}" title="Remove file" ${disabled}>${icon("close")}</button>` : "";
  const valid = validCopies(item);
  return `<div class="card options-grid file-options" data-print-file-index="${index}" role="group"
    aria-labelledby="${pdf ? `print-file-${index + 1}` : "print-options-title"}">
    ${pdf ? fileOptionsHeading(pdf, index + 1, count, remove) : ""}
    <label>Pages to print<input ${field("ranges")} inputmode="text" maxlength="120" placeholder="All pages"
      value="${e(item.rawRanges ?? rangeText(options.pageRanges))}" aria-describedby="${index === 0 ? "range-help" : id("ranges") + "-help"}"
      aria-invalid="${!!rangeError}" ${!pdf || (rangeUnavailable && !rangeError) ? "disabled" : ""}>
      <small id="${index === 0 ? "range-help" : id("ranges") + "-help"}" data-range-help class="${rangeError ? "danger-text" : ""}">
        ${e(rangeError || (rangeUnavailable ? batchRangeMessage : "Leave blank for all pages, or enter 1-3, 5, 8-10."))}
      </small></label>
    ${paperPicker(s, item, field, id)}
    ${layoutControl(s, item, index, field)}
    <label>Number of copies<input ${field("copies")} type="number" inputmode="numeric" min="1" max="100" step="1"
      value="${e(item.rawCopies ?? options.copies)}" aria-describedby="${id("copies")}-help" aria-invalid="${!valid}">
      <small id="${id("copies")}-help" data-copy-help class="${valid ? "" : "danger-text"}">${valid ? "Choose 1–100 copies." : "Enter a whole number from 1 to 100."}</small></label>
    <hr>
    <label class="switch-row"><span>Double-sided<small>Use both sides to save paper</small></span><input ${field("duplex")} type="checkbox" ${options.duplex ? "checked" : ""}></label>
  </div>`;
}

function paperPicker(s, item, field, id) {
  const current = item.options.paper;
  const size = customDimensions(current);
  const options = list => list.map(paper => paperOption(paper, current, s)).join("");
  return `<div class="paper-picker stack">
    <label for="${id("paper")}">Paper size</label>
    <select ${field("paper")}>
      <optgroup label="Standard sizes">${options(standardPapers)}</optgroup>
      ${s.paperSizesAvailable || requiresPaperQuote(current) ? `<optgroup label="Special sizes · Quote required">
        ${options(quotedPapers)}${paperOption("Custom", size ? "Custom" : current, s)}
      </optgroup>` : ""}
    </select>
    ${size ? `<div class="paper-dimensions"><label>Width (mm)<input ${field("paperWidth")} type="number" inputmode="numeric"
      min="50" max="1000" step="1" value="${e(item.paperWidth ?? size[0])}" aria-describedby="${id("paper")}-dimension-help" aria-invalid="${!!item.paperError}"></label>
      <label>Height (mm)<input ${field("paperHeight")} type="number" inputmode="numeric"
      min="50" max="1000" step="1" value="${e(item.paperHeight ?? size[1])}" aria-describedby="${id("paper")}-dimension-help" aria-invalid="${!!item.paperError}"></label></div>
      <small id="${id("paper")}-dimension-help" data-paper-help class="${item.paperError ? "danger-text" : ""}">${e(item.paperError || "Enter whole millimeters from 50 to 1,000.")}</small>` : ""}
    ${stockNote(s, current)}
    ${s.paperSizesAvailable && !size ? '<small>Choose Custom size to set the width and height.</small>' : ""}
    ${requiresPaperQuote(current) ? '<p class="small">The shop will confirm the final price.</p>' : ""}
  </div>`;
}

function paperOption(paper, current, s) {
  const state = paperStock(s.settings, paper);
  return `<option value="${paper}" ${paper === current ? "selected" : ""} ${state === "out" && paper !== current ? "disabled" : ""}>${paper === "Custom" ? "Custom size" : paper}${s.printToolsAvailable && state !== "ask" ? " · " + stockLabels[state] : ""}</option>`;
}

function stockNote(s, paper) {
  if (!s.printToolsAvailable) return "";
  const state = paperStock(s.settings, paper);
  return `<p class="paper-stock ${state === "out" ? "danger-text" : "small"}">${state === "out" ? "Out of stock. Choose another paper size." : stockLabels[state]}</p>`;
}

function scaleOptions(options) {
  return `<option value="fit" ${options.actualSize ? "" : "selected"}>Fit to paper</option>
    <option value="actual" ${options.actualSize ? "selected" : ""}>Actual size</option>`;
}

function imageSizeEditor(pdf, index, busy) {
  if (!pdf) return "";
  if (!pdf.imagePercent && !pdf.sourceKind) {
    return '<p class="small image-size-note"><strong>Image size (%)</strong><br>Available for JPG or PNG uploads.</p>';
  }
  return `<div class="image-size-editor">
    <label>Image size (%)<input id="image-size-${index}" type="number" inputmode="numeric" min="1" max="100" step="1"
      value="${pdf.imagePercent ?? 100}" aria-describedby="image-size-help-${index}" ${busy ? "disabled" : ""}></label>
    <button class="button outline" data-action="resize-image" data-index="${index}" ${busy ? "disabled" : ""}>Apply size</button>
    <small id="image-size-help-${index}">Enter 1–100%. For example, 40% prints at 40% of the original fitted width and height.</small>
  </div>`;
}

function layoutControl(s, item, index, field) {
  const perSide = slidesPerSide(item.options);
  return `<div class="layout-control">
    ${item.pdf?.pages > 1 ? `<label>Slides per side<select ${field("slidesPerSide")}>
      ${slideLayouts.map(n => `<option value="${n}" ${n === perSide ? "selected" : ""}>${n}</option>`).join("")}
    </select><small>Each PDF page counts as one slide.</small></label>` : ""}
    ${s.printToolsAvailable && perSide === 1 ? `<label>Page sizing<select ${field("actualSize")}>${scaleOptions(item.options)}</select></label>` : ""}
    ${perSide > 1 ? `<p class="small" data-printed-sides>${printedSides(item.options)} printed sides per copy</p>` : ""}
    ${imageSizeEditor(item.pdf, index, s.busy)}
    ${item.pdf ? `<button class="button outline" data-action="draft-preview" data-index="${index}" ${s.busy || item.paperError || item.rangeError ? "disabled" : ""}>${icon("eye")} Preview print layout</button>` : ""}
    ${s.printToolsAvailable && perSide === 1 ? '<small>Fit shrinks oversized pages. Actual size can crop at the margins.</small>' : ""}
  </div>`;
}

function addonPicker(draft, busy) {
  return `<fieldset class="card print-addons stack">
    <legend>Optional add-ons</legend>
    <p class="small">Ask the shop to include these in your final quote.</p>
    ${addons.map(({ id, label }) => `<label class="switch-row"><span>${label}</span><input type="checkbox"
      id="addon-${id}" data-addon="${id}" ${draft.addons?.includes(id) ? "checked" : ""} ${busy ? "disabled" : ""}></label>`).join("")}
  </fieldset>`;
}

function orderReviewPanel(order, admin, available, disabled) {
  const review = order.review;
  if (!review && (!admin || !available || order.status !== "Pending")) return "";
  const pending = order.status === "Pending";
  const stage = review?.stage ?? "submitted";
  const requested = addons.filter(item => review?.addons.includes(item.id)).map(item => item.label);
  const headings = {
    submitted: "Shop review",
    revised: "Correction received",
    correction: "Correction requested",
    quoted: "Final quote",
    approved: "Approved price",
    declined: "Quote declined",
  };
  const message = {
    submitted: admin ? "Review the PDF and add-ons, then send a final price." : "The shop will review your request and send a final price.",
    revised: admin ? "Review the customer’s updated PDF and options before quoting." : "The shop will review your updated request.",
    quoted: admin ? "Waiting for the customer to approve this price." : "Approve this price so the shop can accept your request.",
    approved: admin ? "The customer approved this price. You can accept the request." : "You’ll pay this amount when you collect your prints.",
    declined: admin ? "The customer declined the quote. You can send a new price." : "The shop can send another quote.",
  };
  const staffCanQuote = pending && admin && available && !["approved", "correction"].includes(stage);
  const staffCanCorrect = pending && admin && available && stage !== "correction";
  return `<section class="card review-panel stack ${pending && !admin && ["quoted","correction"].includes(stage) ? "needs-response" : ""}"
    ${pending && !admin && stage === "quoted" ? 'id="request-price" tabindex="-1"' : ""}>
    <h2>${headings[stage] ?? "Shop review"}</h2>
    ${review?.quote != null ? `<div class="quote-amount">${pesos(review.quote)}</div>` : ""}
    ${requested.length ? `<p class="small">Requested add-ons · ${e(requested.join(", "))}</p>` : ""}
    ${review?.note ? `<p class="review-note">${e(review.note)}</p>` : ""}
    ${pending && message[stage] ? `<p class="small">${message[stage]}</p>` : ""}
    ${staffCanQuote ? button(stage === "quoted" ? "Update quote" : "Send final price", "final-quote", { disabled }) : ""}
    ${staffCanCorrect ? button("Request a correction", "request-correction", { cls:"outline", disabled }) : ""}
    ${pending && !admin && stage === "correction" ? button("Edit this request", "edit-correction", { disabled }) : ""}
    ${pending && !admin && stage === "quoted" ? `<div class="review-buttons">${button("Approve price","approve-quote",{ disabled })}${button("Decline quote","decline-quote",{cls:"outline", disabled})}</div>` : ""}
  </section>`;
}

function customerOrderLead(s, order, collectionCard, disabled) {
  const shop = s.settings || defaultShop();
  const ready = order.status === "Ready for Pickup";
  const needsPriceReview = order.status === "Pending" && order.review?.stage === "quoted";
  const closed = terminal.includes(order.status);
  const needsQuote = (requiresPaperQuote(order.options.paper) || order.attachments?.length) && order.review?.quote == null;
  const amount = order.review?.quote != null ? pesos(order.review.quote)
    : needsQuote ? "Awaiting shop quote" : pesos(orderTotal(order));
  const amountLabel = needsQuote ? "Pricing" : order.review?.quote != null ? "Shop quote" : "Estimated total";
  const address = ready ? `<div class="pickup-destination"><div><b>Pickup address</b><p>${e(shop.address)}</p></div>
    <a class="button outline" href="${e(shopLocationUrl(shop, s.shopId, s.shopMedia))}" target="_blank" rel="noopener noreferrer">
      ${icon("location")} View location
    </a></div>` : "";
  return `<section class="card stack customer-order-lead" aria-label="Order status and next step">
    <div class="customer-order-head"><h2>${e(shop.name)}</h2>${badge(reviewLabel(order))}</div>
    ${order.queue ? `<p class="small">Queue #${String(order.queue).padStart(3,"0")}</p>` : ""}
    ${!closed ? `<p><b>${e(pickupLabel(order))}</b></p>` : ""}
    ${ready && (collectionCard || !s.securePickup) ? collectionCard || `<div class="collection-pass">
      <div><b>Your collection code</b><p class="small">Show this when you collect your prints.</p></div>
      <strong class="collection-code">${e(collectionCode(order.id))}</strong>
    </div>` : ""}
    ${address}
    <div class="price-line"><span>${amountLabel}</span><b>${amount}</b></div>
    ${needsPriceReview ? button("Review price", "review-price", { disabled }) : ""}
  </section>`;
}

function detailView(s, collectionCard = "") {
 const o=s.orders.find(item=>item.id===s.selected);
 if(!o)return '<section class="card empty"><h2>Order unavailable</h2><p>Refresh Orders to load the latest requests.</p><a class="button" href="#orders">Back to orders</a></section>';
 const admin=s.session.admin,closed=terminal.includes(o.status),options=o.options;
 const disabled=s.busy||s.cached||(!s.online&&s.mode==='live');
 const steps=['Pending','Accepted','Printing','Ready for Pickup','Completed'],position=steps.indexOf(o.status);
 const canEstimate=['Pending','Accepted','Printing'].includes(o.status);
 const transitions={Pending:canAccept(o)?['Accepted','Rejected']:['Rejected'],Accepted:['Printing'],Printing:['Ready for Pickup'],'Ready for Pickup':['Completed']}[o.status]||[];
 const checklistPending = s.printToolsAvailable && o.status === 'Printing' &&
   (o.printedFiles?.length ?? 0) !== 1 + (o.attachments?.length ?? 0);
 return `<div class="page-title"><div><button class="text-action" data-action="back">${icon('back')} Back to orders</button><h1>${admin?'Request workspace':'Your print request'}</h1><p class="muted">${e(o.fileName)}${admin && s.shopsAvailable ? " · " + e(s.settings.name) : ""}</p></div>${admin ? badge(reviewLabel(o)) : ""}</div>
 <div class="detail-grid"><div class="stack">
  ${admin ? collectionCard : customerOrderLead(s, o, collectionCard, disabled)}
  ${!admin && o.status === "Completed" ? collectionCard : ""}
  ${orderReviewPanel(o, admin, s.reviewAvailable, disabled)}
  <a class="button outline" href="#order-messages/${encodeURIComponent(o.id)}">${admin ? "Message customer" : "Message shop"}</a>
  ${admin && !o.documentDeletedAt ? printChecklist(o, s, disabled) : ""}
  <section class="card pickup-overview"><div class="eyebrow">${o.status==='Ready for Pickup'?'Your prints are ready':'Pickup progress'}</div>
   <div class="queue-large">${o.queue?`Queue #${String(o.queue).padStart(3,'0')}`:closed?e(o.status):'Request received'}</div>
   <p class="small">${o.queueDay?e(o.queueDay)+' · '+e((s.settings||defaultShop()).name):'Submitted '+dateLabel(o.createdAt)}</p>
   ${!['Rejected','Cancelled','Completed'].includes(o.status)?`<div class="pickup-estimate"><span class="estimate-symbol">${icon('clock')}</span><div><b>${e(pickupLabel(o))}</b><p class="small">${o.status==='Ready for Pickup'?'Collect and pay at the shop.':o.expectedReadyAt?'This is the shop’s estimate and may change.':'The shop will confirm after reviewing your document.'}</p></div></div>`:''}
   ${!s.securePickup&&!admin&&!['Rejected','Cancelled','Completed','Ready for Pickup'].includes(o.status)?`<div class="collection-pass"><div><b>Your collection code</b><p class="small">Show this when you collect your prints.</p></div><strong class="collection-code">${e(collectionCode(o.id))}</strong></div>`:''}
   ${admin&&canEstimate?button(o.expectedReadyAt?'Update pickup estimate':'Set pickup estimate','estimate',{cls:'outline',icon:'clock',disabled}):''}
   ${o.note?`<div class="notice ${o.status==='Rejected'?'error':''}">${icon('info')}<span><b>Shop note:</b> ${e(o.note)}</span></div>`:''}
  </section>
  ${position>=0?`<section class="card"><h3>From upload to pickup</h3><div class="timeline">${steps.map((step,i)=>`<div class="timeline-item ${i<=position?'done':''}"><span class="round">${i<=position?icon('check'):''}</span><span>${step}</span>${i===position?'<span class="badge">Current</span>':''}</div>`).join('')}</div></section>`:''}
  ${shopCard(s)}
 </div><aside class="stack"><section class="card stack"><div class="row">${icon('pdf','big')}<div class="grow"><h3 class="detail-file">${e(o.fileName)}</h3><p class="small">${e(o.studentName)}</p></div></div><hr>
  ${[['Paper',paperLabel(options.paper)],['Selected pages',pageLabel(options)],['Copies',options.copies],['Print mode',options.color?'Color':'Black & white'],['Sides',options.duplex?'Double-sided':'Single-sided'],['Page sizing',printScaleLabel(options)],['Sheets',estimate(options).sheets],['Estimated total',(requiresPaperQuote(options.paper) || o.attachments?.length) ? 'Shop quote' : pesos(orderTotal(o))],['Last update',dateLabel(o.updatedAt||o.createdAt)]].map(([key,value])=>`<div class="price-line"><span>${key}</span><b>${e(value)}</b></div>`).join('')}
  ${o.documentDeletedAt?'<div class="notice">'+icon('info')+'<span>The PDF is no longer available. Your order history stays saved.</span></div>':button('View PDF','order-preview',{cls:'outline',icon:'eye',disabled:s.busy})}
  ${admin && s.mode === "live" && s.reviewAvailable && o.status === "Completed" &&
    !o.documentDeletedAt && (s.settings?.retentionDays || 0) > 0 && o.completedAt &&
    Date.now() >= o.completedAt + s.settings.retentionDays * 86400000 &&
    o.storagePath === `hosted/${o.ownerId}/${o.id}/${o.fileHash}.pdf`
      ? button("Remove expired PDF", "cleanup-pdf", { cls:"outline", disabled }) : ""}
  ${!admin&&closed&&!o.documentDeletedAt?button('Print this again','reorder',{icon:'refresh',disabled:s.busy}):''}
  ${!admin && o.attachments?.length ? `<div class="extra-files stack"><h3>Additional PDFs</h3>
    ${o.attachments.map((item,index) => `<div class="extra-file stack"><b class="text-wrap">${e(item.fileName)}</b>
      <p class="small">${e(paperLabel(item.options.paper))} · ${item.options.pages} pages · ${item.options.copies} copies · ${item.options.color ? "Color" : "Black & white"} · ${item.options.duplex ? "Double-sided" : "Single-sided"} · ${printScaleLabel(item.options)}</p>
      ${!o.documentDeletedAt ? `<button class="button outline" data-action="attachment-preview" data-index="${index+1}" ${s.busy ? "disabled" : ""}>View PDF</button>` : ""}
    </div>`).join("")}</div>` : ""}
  <small class="text-wrap">Request ID: ${e(o.id)}</small>
 </section>
 ${admin&&!closed?`<section class="card action-panel"><h3>Next step</h3><p class="small">${o.status==='Pending'?(canAccept(o) ? 'Review the PDF and print options before accepting.' : 'Finish the shop review and wait for approval before accepting.'):o.status==='Ready for Pickup'?'Check the customer’s collection code before handover.':checklistPending?'Mark every file printed in the checklist.':'Update the status as the job progresses.'}</p>${o.status==='Ready for Pickup'&&s.mode!=='demo'&&!s.shopId?`<button class="button outline" data-action="push-notify" data-id="${e(o.id)}" ${disabled?'disabled':''}>Send pickup alert</button>`:''}${transitions.map(next=>`<button class="button ${next==='Rejected'?'outline':''}" data-action="status" data-status="${next}" ${disabled || (next === 'Ready for Pickup' && checklistPending) ? 'disabled' : ''}>${next==='Accepted'?'Accept & assign queue':next==='Rejected'?'Reject request':next==='Completed'?'Verify collection':'Mark as '+next}</button>`).join('')}</section>`:!admin&&o.status==='Pending'?`<button class="button outline" data-action="status" data-status="Cancelled" ${disabled?'disabled':''}>Cancel request</button>`:''}
 <p class="small">Pay at pickup. An estimate helps you plan; the shop confirms the final price.</p>
 </aside></div>`;
}

function printChecklist(order, s, disabled) {
  const files = [order, ...(order.attachments ?? [])];
  const canCheck = s.printToolsAvailable && order.status === "Printing";
  return `<section class="card stack print-checklist"><div class="row between"><h2>${canCheck ? "Print checklist" : "Files to print"}</h2>
    ${canCheck ? `<span class="badge">${order.printedFiles?.length ?? 0} of ${files.length} printed</span>` : ""}</div>
    ${files.map((file, index) => {
      const options = file.options, checked = order.printedFiles?.includes(index);
      return `<article class="print-file-row">
        <div class="row">${icon("pdf")}<h3 class="text-wrap">${e(file.fileName)}</h3></div>
        <p class="small">${e(paperLabel(options.paper))} · ${e(pageLabel(options))} · ${options.copies} ${options.copies === 1 ? "copy" : "copies"}</p>
        <p class="small">${options.color ? "Color" : "Black & white"} · ${options.duplex ? "Double-sided" : "Single-sided"} · ${printScaleLabel(options)}</p>
        <div class="row print-file-actions">
          <button class="button outline" data-action="${index ? "attachment-preview" : "order-preview"}" data-index="${index}" ${s.busy ? "disabled" : ""}>${icon("eye")} Preview</button>
          <button class="button outline" data-action="download-print-file" data-index="${index}" ${s.busy ? "disabled" : ""}>${icon("download")} Download PDF</button>
          ${canCheck ? `<button class="button ${checked ? "outline" : ""}" data-action="mark-printed" data-index="${index}" aria-pressed="${!!checked}" ${disabled ? "disabled" : ""}>${checked ? "Printed · undo" : "Mark printed"}</button>` : ""}
        </div></article>`;
    }).join("")}</section>`;
}

function pickupScheduleSettings(shop, busy) {
  const schedule = shop.pickupSchedule;
  const disabled = busy ? "disabled" : "";
  return `<section class="card stack"><h2>Pickup schedule</h2>
    <label class="switch-row"><span>Show pickup windows</span><input id="calendar-enabled" data-calendar="enabled" type="checkbox" ${schedule ? "checked" : ""} ${disabled}></label>
    ${schedule ? `<fieldset class="schedule-days"><legend>Opening days</legend>
      ${weekdays.map((day,index) => `<label><input type="checkbox" id="schedule-day-${index+1}" data-calendar="day" value="${index+1}"
        ${schedule.days.includes(index+1) ? "checked" : ""} ${disabled}>${day}</label>`).join("")}
    </fieldset><div class="paper-dimensions">
      ${[["open","Opens"],["close","Closes"],["cutoff","Same-day cutoff"]].map(([key,label]) => `<label>${label}<input id="schedule-${key}" data-calendar="${key}" type="time" value="${inputTime(schedule[key])}" ${key === "cutoff" ? "" : "required"} ${disabled}></label>`).join("")}
    </div>
    <label>Closure dates<input id="schedule-closed" data-calendar="closed" value="${e(schedule.closed)}" placeholder="YYYY-MM-DD, YYYY-MM-DD" maxlength="153" ${disabled}><small>Separate dates with commas. Times use Philippine time.</small></label>` : ""}
  </section>`;
}

function paperStockSettings(shop, busy) {
  return `<section class="card stack"><h2>Paper availability</h2>
    <p class="small">Customers see these statuses in the paper menu. Out-of-stock sizes cannot be selected for new requests.</p>
    <div class="stock-settings">${stockPapers.map((paper, index) => `<label>${paper === "Custom" ? "Custom sizes" : paper}
      <select id="stock-${index}" data-stock="${paper}" ${busy ? "disabled" : ""}>
        ${Object.entries(stockLabels).map(([key,label]) => `<option value="${key}" ${paperStock(shop, paper) === key ? "selected" : ""}>${label}</option>`).join("")}
      </select></label>`).join("")}</div></section>`;
}

function serviceCatalogSettings(shop, busy) {
  const configured = shop.serviceCatalog !== undefined;
  const disabled = busy ? "disabled" : "";
  return `<section class="card stack">
    <h2>Service catalog</h2>
    <label class="switch-row"><span>Choose services customers can request</span>
      <input id="shop-catalog-enabled" type="checkbox" data-catalog-setting="enabled" ${configured ? "checked" : ""} ${disabled}>
    </label>
    ${configured ? `<p class="small">Enter a confirmed starting price or leave it blank to request a shop quote.</p>
      <div class="catalog-settings">${catalog.map(([id, label]) => {
        const enabled = Object.hasOwn(shop.serviceCatalog, id);
        const price = shop.serviceCatalog[id] || "";
        return `<div class="catalog-setting">
          <label class="catalog-option"><input id="catalog-offer-${id}" type="checkbox" data-catalog-setting="offer" data-service-id="${id}"
            ${enabled ? "checked" : ""} ${disabled}> ${e(label)}</label>
          ${enabled ? `<label>Starting price (₱)<input id="catalog-price-${id}" type="number" inputmode="numeric" min="1"
            max="${MAX_SERVICE_PRICE}" value="${e(price)}" placeholder="By quote" data-catalog-setting="price"
            data-service-id="${id}" ${disabled}></label>` : ""}
        </div>`;
      }).join("")}</div>` : ""}
  </section>`;
}

function settingsView(s) {
  const shop = s.shopEdit || s.settings || defaultShop();
  const field = (id, label, value, max) => `<label>${label}<input id="shop-${id}" data-setting="${id}" value="${e(value)}" maxlength="${max}" required ${s.busy ? "disabled" : ""}></label>`;
  return `<div class="page-title"><div><button class="text-action" data-action="account-back">${icon("back")} Back to account</button><div class="eyebrow">Your shop, your way</div><h1>Shop settings.</h1><p class="muted">Give customers a clear place, time, and price for pickup.</p></div></div><form id="shop-form" class="settings-layout"><section class="card stack"><h2>Pickup details</h2>${field("name", "Shop name", shop.name, 100)}${field("address", "Address or landmark near campus", shop.address, 300)}${field("pickupHours", "Pickup hours", shop.pickupHours, 200)}<label>Email contact<input id="shop-contactEmail" data-setting="contactEmail" type="email" maxlength="254" value="${e(shop.contactEmail||'')}" ${s.busy?'disabled':''}></label><label>Facebook page<input id="shop-facebookUrl" data-setting="facebookUrl" type="url" maxlength="2048" placeholder="https://www.facebook.com/…" value="${e(shop.facebookUrl||'')}" ${s.busy?'disabled':''}></label><label class="switch-row"><span>Accept new requests<small>Pause submissions when your shop is unavailable.</small></span><input id="shop-acceptingOrders" data-setting="acceptingOrders" type="checkbox" ${shop.acceptingOrders ? "checked" : ""} ${s.busy ? "disabled" : ""}></label></section><section class="card stack"><h2>Print rates</h2><label class="switch-row"><span>Rates confirmed with the shop<small>Leave off until the shop verifies the prices below.</small></span><input id="shop-ratesConfirmed" data-setting="ratesConfirmed" type="checkbox" ${shop.ratesConfirmed?'checked':''} ${s.busy?'disabled':''}></label><p class="small">Whole Philippine pesos per printed side. New rates apply to new requests; submitted quotes stay saved.</p>${[["bw", "Black & white \xB7 A4 / Letter", 1], ["color", "Color \xB7 A4 / Letter", 1], ["legalExtra", "Legal paper surcharge", 0]].map(([key, label, min]) => `<label>${label}<div class="currency-input"><span>\u20B1</span><input id="rate-${key}" data-rate="${key}" type="number" inputmode="numeric" min="${min}" max="1000" step="1" value="${e(shop.rates[key])}" required ${s.busy ? "disabled" : ""}></div></label>`).join("")}</section>${s.printToolsAvailable ? paperStockSettings(shop, s.busy) : ""}${s.shopCatalogAvailable || s.mode === "demo" ? serviceCatalogSettings(shop, s.busy) : '<section class="card stack"><h2>Service catalog</h2><p class="small">Publish the latest Firestore rules to manage the services offered by this shop.</p></section>'}${s.paperSizesAvailable ? pickupScheduleSettings(shop, s.busy) : ""}<section class="card stack"><h2>PDF retention</h2>${s.reviewAvailable && s.mode === "live" && !s.shopId ? `<p class="small">Set how long to keep completed order PDFs. Staff can remove eligible files from the order screen. Order history stays saved.</p><label>Keep files after pickup<select data-setting="retentionDays" ${s.busy ? "disabled" : ""}>${[0,7,14,30].map(days => `<option value="${days}" ${shop.retentionDays === days ? "selected" : ""}>${days ? days + " days" : "Keep files"}</option>`).join("")}</select></label>` : '<p class="small">PDF cleanup is unavailable in this workspace.</p>'}</section><div class="settings-save"><button type="submit" class="button" ${s.busy ? "disabled" : ""}>${icon("check")}${s.busy ? "Saving\u2026" : "Save shop details"}</button><p class="small">Customers see these details on Android and the web.</p></div></form>`;
}
export {
  authView,
  badge,
  brand,
  dashboard,
  detailView,
  icon,
  orderCard,
  orderFilters,
  ordersList,
  submissionBanner,
  requestView,
  settingsView,
  shopCard
};
