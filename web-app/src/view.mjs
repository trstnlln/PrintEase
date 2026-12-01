import { canUseMessages } from "./order-activity.mjs";
import { badge, brand, button, icon, themeToggle } from "./ui.mjs";
import { serviceRequestsLink, servicesAvailable } from "./service-desk.mjs";
import { offeredServices } from "./service-catalog.mjs";
import { printSequenceView, queueWorkspaceEnabled, queueWorkspaceView, queueStatusCard } from "./queue-workspace.mjs";
import { shopCard, shopLocationUrl } from "./shop-card.mjs";
import { requiresPaperQuote, paperLabel, printScaleLabel } from "./paper.mjs";
import { addons, canAccept, reviewLabel, staffReviewLabel, shopQueueGroups, shopQueueGroup } from "./review.mjs";
import { MAX_FILE_MB, greetingName, escapeHtml as e, pesos, estimate, terminal, dateLabel, filterOrders, defaultShop, pageLabel, orderTotal, collectionCode, pickupLabel } from "./model.mjs";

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
function orderCard(order, admin, shop = null, selected) {
  const { options, review, queue } = order;
  const price = review?.quote != null ? pesos(review.quote)
    : requiresPaperQuote(options.paper) || order.attachments?.length || order.review?.otherAddon ? "Shop quote" : pesos(orderTotal(order));
  const document = admin ? e(order.studentName)
    : `${options.pages} ${options.pages === 1 ? "page" : "pages"} · ${options.copies} ${options.copies === 1 ? "copy" : "copies"} · ${e(paperLabel(options.paper))}`;
  const position = queue ? `Queue #${String(queue).padStart(3, "0")} · ${e(order.queueDay)}`
    : `Submitted ${e(dateLabel(order.createdAt))}`;
  const pickup = shop && !terminal.includes(order.status)
    ? `<span class="file-sub order-pickup">${e(pickupLabel(order))}</span>` : "";
  const alerts = shop && (shop.statusUnread || shop.newMessage) ? `<span class="order-card-alerts">
    ${shop.statusUnread ? `<span class="badge order-update">${e(shop.stateAlert.label)}</span>` : ""}
    ${shop.newMessage ? '<span class="badge order-update">New message</span>' : ""}</span>` : "";
  return `<button class="order-card${admin ? "" : " customer-order-card"}${shop ? " inbox-order-card" : ""}"
    data-action="order" data-id="${e(order.id)}"
    ${selected === undefined ? "" : `aria-pressed="${selected}"`}
    ${shop ? `data-shop-id="${e(shop.shopId)}" id="inbox-order-${e(shop.shopId || "nano")}-${e(order.id)}"` : ""}>
    <span class="file-main"><span class="pdf-icon">${icon("pdf")}</span><span class="grow">
      ${shop ? `<span class="order-shop-name">${e(shop.shopName)}</span>` : ""}
      <span class="file-title">${e(order.fileName)}</span>
      <span class="file-sub">${document}<br>${position}</span>
      ${pickup}${alerts}
    </span></span>
    <span class="status-cell">${badge(admin ? staffReviewLabel(order) : reviewLabel(order))}</span>
    <span class="order-amount">${price}</span>
    ${icon("right", "chevron")}
  </button>`;
}

function orderFilters(state) {
  const filters = [["All", "All"], ...(state.session.admin ? [["Pending", "Pending"]] : []),
    ["Active", "Active"], ["Ready for Pickup", "Ready"], ...(!state.session.admin ? [["History", "History"]] : [])];
  return `<div class="filters" aria-label="Filter orders">${filters.map(([value, name]) => {
    const active = value === state.filter;
    return `<button class="filter ${active ? "active" : ""}" id="order-filter-${name.toLowerCase()}"
      data-action="filter" data-filter="${value}" aria-pressed="${active}">${name}</button>`;
  }).join("")}</div>`;
}
function ordersList(s) {
  const queueOrders = s.session.admin ? s.orders.filter(order => !terminal.includes(order.status)) : s.orders;
  const filtered = filterOrders(queueOrders, { filter: s.filter, search: s.search, admin: s.session.admin });
  const card = order => orderCard(order, s.session.admin, null,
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
  const title = queueOrders.length ? "No matching requests" : s.session.admin ? "No requests yet" : "Your queue starts here.";
  const help = queueOrders.length ? "Try another search or choose a different filter."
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
function dashboard(s, priorities = "", shopList = "") {
  if (s.session.manageShops) {
    return `<div class="page-title"><div><h1>Shop overview</h1>
      <p class="muted">See the print shops listed in PrintEase.</p></div></div>
      ${button("Manage printing shops", "open-shops", { cls: "outline", icon: "store" })}
      ${shopList}`;
  }
  const admin = s.session.admin;
  const overview = s.route === "home";
  const printQueue = admin && !overview;
  const recentRequests = !admin && overview;
  const shopName = (s.settings || defaultShop()).name;
  const name = greetingName(s.session.name);
  const greeting = name ? `Hello, ${e(name)}.` : "Hello!";
  const title = admin ? "Print queue" : overview ? greeting : "Your orders";
  const subtitle = admin ? "Review and update incoming requests." : "Track your requests from submission to pickup.";
  const connection = s.syncError || s.settingsError || (!s.online
    ? "You’re offline. Drafts stay saved on this device. Reconnect to submit or update live orders."
    : s.cached ? "Showing cached orders. New updates will appear when connected." : "");
  const footnote = s.mode === "demo"
    ? "Demo workspace · Orders and PDFs are saved only in this browser."
    : "Pay at the shop when you collect your prints. Check your order for the shop’s pickup estimate.";
  const olderOrders = admin
    ? `<a class="button outline history-link" href="#history">${icon("clock")} History</a>`
    : !overview ? '<a class="button outline history-link" href="#history">Find older orders</a>' : "";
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
    ${actions}
    ${connection ? `<div class="notice">${icon("wifi")}<span>${e(connection)}</span></div>` : ""}
    ${printQueue ? printSequenceView(s.orders) : ""}
    ${printQueue && priorities ? `<div class="queue-priorities">${priorities}</div>` : priorities}
    ${overview ? (admin ? "" : homePrintPanel(s)) + shopList : changeShopButton(s)}
    ${admin ? staffServiceEntry(s) : overview ? "" : serviceRequestsLink(s)}
    ${overview ? dashboardOverview(s, shopList) : ""}
    <section${printQueue ? ' class="queue-requests" aria-label="Print requests"'
      : recentRequests ? ' class="recent-requests" aria-labelledby="recent-requests-title"' : ""}>
      ${recentRequests ? '<div class="section-head"><h2 id="recent-requests-title">Recent requests</h2><a class="text-action" href="#orders">View all</a></div>' : ""}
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
  const available = servicesAvailable(s);
  const description = available
    ? "Review requests, send quotes and reply to customers."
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

function orderReviewPanel(order, admin, available, disabled, inSummary = false) {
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
  const classes = inSummary ? "review-panel stack" : `card review-panel stack ${pending && !admin && stage === "correction" ? "needs-response" : ""}`;
  return `<section class="${classes}">
    <h2>${headings[stage] ?? "Shop review"}</h2>
    ${review?.quote != null ? `<div class="quote-amount">${pesos(review.quote)}</div>` : ""}
    ${requested.length ? `<p class="small">Requested add-ons · ${e(requested.join(", "))}</p>` : ""}
    ${review?.otherAddon ? `<p class="small">Other add-on · ${e(review.otherAddon)}</p>` : ""}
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
  const needsQuote = (requiresPaperQuote(order.options.paper) || order.attachments?.length || order.review?.otherAddon) && order.review?.quote == null;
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
    ${!closed && !needsPriceReview ? `<p><b>${e(pickupLabel(order))}</b></p>` : ""}
    ${ready && (collectionCard || !s.securePickup) ? collectionCard || `<div class="collection-pass">
      <div><b>Your collection code</b><p class="small">Show this when you collect your prints.</p></div>
      <strong class="collection-code">${e(collectionCode(order.id))}</strong>
    </div>` : ""}
    ${address}
    ${needsPriceReview ? orderReviewPanel(order, false, s.reviewAvailable, disabled, true) : `<div class="price-line"><span>${amountLabel}</span><b>${amount}</b></div>`}
  </section>`;
}

function detailView(s, collectionCard = "") {
 const o=s.orders.find(item=>item.id===s.selected);
 if(!o)return '<section class="card empty"><h2>Order unavailable</h2><p>Refresh Orders to load the latest requests.</p><a class="button" href="#orders">Back to orders</a></section>';
 const admin=s.session.admin,closed=terminal.includes(o.status),options=o.options;
 const disabled=s.busy||s.cached||(!s.online&&s.mode==='live');
 const steps=['Pending','Accepted','Printing','Ready for Pickup','Completed'],position=steps.indexOf(o.status);
 const canEstimate=['Pending','Accepted','Printing'].includes(o.status);
 const needsPriceReview = !admin && o.status === 'Pending' && o.review?.stage === 'quoted';
 const quoteOnly = requiresPaperQuote(options.paper) || o.attachments?.length || o.review?.otherAddon;
 const printDetails = [
   ["Paper", paperLabel(options.paper)],
   ["Selected pages", pageLabel(options)],
   ["Copies", options.copies],
   ["Print mode", options.color ? "Color" : "Black & white"],
   ["Sides", options.duplex ? "Double-sided" : "Single-sided"],
   ["Page sizing", printScaleLabel(options)],
   ["Sheets", estimate(options).sheets],
 ];
 if (!needsPriceReview && o.review?.quote == null) {
   printDetails.push(quoteOnly ? ["Pricing", "Shop quote"] : ["Estimated total", pesos(orderTotal(o))]);
 }
 printDetails.push(["Last update", dateLabel(o.updatedAt || o.createdAt)]);
 const transitions={Pending:canAccept(o)?['Accepted','Rejected']:['Rejected'],Accepted:['Printing'],Printing:['Ready for Pickup'],'Ready for Pickup':['Completed']}[o.status]||[];
 const checklistPending = s.printToolsAvailable && o.status === 'Printing' &&
   (o.printedFiles?.length ?? 0) !== 1 + (o.attachments?.length ?? 0);
 return `<div class="page-title"><div><button class="text-action" data-action="back">${icon('back')} ${s.detailBack === 'history' ? 'Back to history' : admin ? 'Back to queue' : 'Back to orders'}</button><h1>${admin?'Request workspace':'Your print request'}</h1><p class="muted">${e(o.fileName)}${admin && s.shopsAvailable ? " · " + e(s.settings.name) : ""}</p></div>${admin ? badge(staffReviewLabel(o)) : ""}</div>
 <div class="detail-grid"><div class="stack">
  ${admin ? collectionCard : customerOrderLead(s, o, collectionCard, disabled)}
  ${!admin && o.status === "Completed" ? collectionCard : ""}
  ${needsPriceReview ? "" : orderReviewPanel(o, admin, s.reviewAvailable, disabled)}
  ${canUseMessages(s.session) ? `<a class="button outline" href="#order-messages/${encodeURIComponent(o.id)}">${admin ? "Message customer" : "Message shop"}${s.unreadThreads?.some(thread => thread.kind === "orders" && thread.id === o.id) ? '<span class="badge order-update">Unread</span>' : ""}</a>` : ""}
  ${admin && !o.documentDeletedAt ? printChecklist(o, s, disabled) : ""}
  <section class="card pickup-overview"><div class="eyebrow">${o.status==='Ready for Pickup'?'Your prints are ready':'Pickup progress'}</div>
   <div class="queue-large">${o.queue?`Queue #${String(o.queue).padStart(3,'0')}`:closed?e(o.status):'Request received'}</div>
   <p class="small">${o.queueDay?e(o.queueDay)+' · '+e((s.settings||defaultShop()).name):'Submitted '+dateLabel(o.createdAt)}</p>
   ${!needsPriceReview && !['Rejected','Cancelled','Completed'].includes(o.status)?`<div class="pickup-estimate"><span class="estimate-symbol">${icon('clock')}</span><div><b>${e(pickupLabel(o))}</b><p class="small">${o.status==='Ready for Pickup'?'Collect and pay at the shop.':o.expectedReadyAt?'This is the shop’s estimate and may change.':'The shop will confirm after reviewing your document.'}</p></div></div>`:''}
   ${!s.securePickup&&!admin&&!['Rejected','Cancelled','Completed','Ready for Pickup'].includes(o.status)?`<div class="collection-pass"><div><b>Your collection code</b><p class="small">Show this when you collect your prints.</p></div><strong class="collection-code">${e(collectionCode(o.id))}</strong></div>`:''}
   ${admin&&canEstimate?button(o.expectedReadyAt?'Update pickup estimate':'Set pickup estimate','estimate',{cls:'outline',icon:'clock',disabled}):''}
   ${o.note?`<div class="notice ${o.status==='Rejected'?'error':''}">${icon('info')}<span><b>Shop note:</b> ${e(o.note)}</span></div>`:''}
  </section>
  ${position>=0?`<section class="card"><h3>From upload to pickup</h3><div class="timeline">${steps.map((step,i)=>`<div class="timeline-item ${i<=position?'done':''}"><span class="round">${i<=position?icon('check'):''}</span><span>${step}</span>${i===position?'<span class="badge">Current</span>':''}</div>`).join('')}</div></section>`:''}
  ${shopCard(s)}
 </div><aside class="stack"><section class="card stack"><div class="row">${icon('pdf','big')}<div class="grow"><h3 class="detail-file">${e(o.fileName)}</h3><p class="small">${e(o.studentName)}</p></div></div><hr>
  ${printDetails.map(([label, value]) => `<div class="price-line"><span>${label}</span><b>${e(value)}</b></div>`).join("")}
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
 ${admin&&!closed?`<section class="card action-panel"><h3>Next step</h3><p class="small">${o.status==='Pending'?(canAccept(o) ? 'Review the PDF and print options before accepting.' : 'Finish the shop review and wait for approval before accepting.'):o.status==='Ready for Pickup'?'Check the customer’s collection code before handover.':checklistPending?'Mark every file printed in the checklist.':'Update the status as the job progresses.'}</p>${o.status==='Ready for Pickup'&&s.mode!=='demo'&&(!s.shopId||s.scopedPushAvailable)?`<button class="button outline" data-action="push-notify" data-id="${e(o.id)}" ${disabled?'disabled':''}>Send pickup alert</button>`:''}${transitions.map(next=>`<button class="button ${next==='Rejected'?'outline':''}" data-action="status" data-status="${next}" ${disabled || (next === 'Ready for Pickup' && checklistPending) ? 'disabled' : ''}>${next==='Accepted'?'Accept & assign queue':next==='Rejected'?'Reject request':next==='Completed'?'Verify collection':'Mark as '+next}</button>`).join('')}</section>`:!admin&&o.status==='Pending'?`<button class="button outline" data-action="status" data-status="Cancelled" ${disabled?'disabled':''}>Cancel request</button>`:''}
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
  shopCard
};
