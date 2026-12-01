import { canUseMessages } from "./order-activity.mjs";
import { MAX_ATTACHMENTS, batchRangeMessage, batchRangesValid, hasPartialRanges, requestOutOfStock, validCopies, validFileOptions } from "./attachment.mjs";
import { clockMinutes } from "./pickup-schedule.mjs";
import { customServiceIds } from "./service-catalog.mjs";
import { readServiceCatalogField } from "./service-catalog-settings.mjs";
import { RequestTransfer, requestTransferView } from "./request-transfer.mjs";
import { desktopQueue, queueDocument, queueWorkspaceEnabled, QueuePreview } from "./queue-workspace.mjs";
import { customPaper, requiresPaperQuote, paperLabel, printScaleLabel } from "./paper.mjs";
import { addons, MAX_OTHER_ADDON, MAX_QUOTE } from "./review.mjs";
import { firebaseConfig } from "./config.mjs";
import { defaults, estimate, pesos, escapeHtml as e, errorMessage, validateOptions, MAX_BYTES, MAX_FILE_MB, defaultShop, validateShop, parsePageRanges, rangeText, pageLabel, collectionCode, terminal } from "./model.mjs";
import { requestView } from "./print-request-view.mjs";
import { settingsView } from "./shop-settings-view.mjs";
import { authView, dashboard, detailView, icon, installSteps, ordersList, startupView } from "./view.mjs";
import { accountView, shell } from "./workspace-view.mjs";
import { PickupDesk, pickupCard, validPickupCode } from "./pickup.mjs";
import { OrderHistory, historyView } from "./history.mjs";
import { bindPullRefresh } from "./pull-refresh.mjs";
import { ServiceDesk, serviceView, inboxView, messageInboxView, adminPriorities, servicesAvailable } from "./service-desk.mjs";
import * as db from "./db.mjs";
import { PreviewDialog } from "./preview-dialog.mjs";
import { ShopDirectory, directoryView, homeShopList, listedShops, printRequestShops, printShopPicker } from "./shop-directory.mjs";
import { OrdersInbox } from "./orders-inbox.mjs";
import { ordersPage, inboxOrdersList } from "./orders-page.mjs";
import { canManageStaff, StaffManagement } from "./staff-management.mjs";
import { handoutName, handoutOptions, printedSides, slideLayouts, slidesPerSide } from "./handout.mjs";
import {pushState,pushSupported,reconcilePushUser,enablePush,disablePush,pushRequest,shopPushRequest,pickupAlertMessage} from "./push.mjs";
const FILE_PREPARATION_MS = 20_000;
const DRAFT_SAVE_MS = 5_000;
const requestRoutes = new Set(["orders", "detail", "history", "services", "service-new", "service-detail", "request", "print-shop", "order-messages", "messages"]);
const restrictedMessageRoute = (route, session) => ["messages", "order-messages"].includes(route)
  && (!canUseMessages(session) || route === "messages" && !session.admin);
const freshDraft = () => ({ id: crypto.randomUUID(), pdf: null, file: null, options: defaults(), rawCopies: "1", rawRanges: "", rangeError: null });
class PrintEase {
  constructor({ root = document.getElementById("app"), demo = false } = {}) {
    this.root = root;
    this.s = {
      mode: demo ? "demo" : readMode(),
      session: null, orders: [], settings: defaultShop(), submitted: null, queueStatus: null,
      reviewAvailable: false, customAddonsAvailable: false, paperSizesAvailable: false, printToolsAvailable: false,
      settingsError: null, syncError: null, shopEdit: null,
      ready: false, cached: false, busy: false, online: navigator.onLine,
      route: "home", selected: "", filter: "All", search: "",
      auth: { register: false, name: "", email: "", password: "", visible: false },
      draft: freshDraft(), requestError: null, draftWarning: null, fileReading: false,
      push: { supported: false, enabled: false, message: null }
    };
    this.services = new ServiceDesk(() => this.render(), kind => {
      if (this.s.session?.admin) this.toast("New customer message. Open Messages to reply.");
      else if (!this.inbox.uid) this.toast(kind === "orders"
        ? "New message from your print shop. Open Orders to view it."
        : "New service update. Open Service requests to view it.");
    });
    this.pickupEnrollments = new Map();
    this.pickup = new PickupDesk(() => this.render());
    this.history = new OrderHistory();
    this.directory = new ShopDirectory(() => this.render());
    this.inbox = new OrdersInbox(() => this.render(), (shopId, row) => {
      const isPrint = row.kind === "orders";
      const route = isPrint ? "order-messages" : "service-detail";
      if (document.visibilityState !== "hidden" && this.s.route === route &&
          (this.s.shopId || "") === shopId && this.s.selected === row.id) return;
      const shop = this.inbox.names.get(shopId) || "your print shop";
      this.toast(isPrint ? `New message from ${shop}. Open Orders to view it.`
        : `New service update from ${shop}.`);
    });
    this.staff = new StaffManagement(() => this.render());
    this.queueViews = new Map();
    this.queuePreview = new QueuePreview();
    this.queueMedia = window.matchMedia?.(desktopQueue);
    this.s.queueDesktop = !!this.queueMedia?.matches;
    this.queueResize = event => {
      this.s.queueDesktop = event.matches;
      if (this.s.route === "orders" && this.s.session?.admin) this.render();
    };
    this.queueMedia?.addEventListener?.("change", this.queueResize);
    this.baseOrders = [];
    this.retentionTimer = setInterval(() => this.s.online && this.services.runRetention(this.s.settings), 15 * 60000);
    this.deskVisibility = () => {
      this.services.markRead();
      this.inbox.acknowledge(this.s);
      if (document.visibilityState === "visible" && this.s.online) this.services.runRetention(this.s.settings);
    };
    document.addEventListener("visibilitychange", this.deskVisibility);
    this.modal = null;
    this.unbindPullRefresh = bindPullRefresh(root,
      () => !!this.s.session && !this.s.busy && !this.modal,
      () => this.refreshScreen());
    this.pdfPreview = new PreviewDialog(html => this.openModal(html, null, true),
      () => this.s.session?.admin);
    this.preparation = null;
    this.generation = 0;
    this.imageError = (event) => {
      if (event.target?.matches?.("img.profile-photo, img[data-shop-artwork]")) event.target.remove();
    };
    document.addEventListener("error", this.imageError, true);
    this.click = (e2) => this.onClick(e2);
    this.input = (e2) => this.onInput(e2);
    this.submit = (e2) => this.onSubmit(e2);
    this.hash = () => {
      if (this.s.busy) {
        this.toast("Please wait for the current action to finish.");
        return;
      }
      this.routeFromHash();
      this.render();
    };
    this.connection = () => {
      this.s.online = navigator.onLine;
      this.render();
    };
    document.addEventListener("click", this.click);
    document.addEventListener("input", this.input);
    document.addEventListener("change", this.input);
    document.addEventListener("submit", this.submit);
    window.addEventListener("hashchange", this.hash);
    window.addEventListener("online", this.connection);
    window.addEventListener("offline", this.connection);
  }
  async start() {
    this.render();
    await this.setBackend(this.s.mode);
    this.registerWorker();
  }
  async setBackend(mode) {
    this.preparation?.abort();
    this.backend?.close();
    this.history.reset();
    this.baseOrders = [];
    const generation = ++this.generation;
    this.closeModal();
    this.s = { ...this.s, mode, session: null, orders: [], settings: defaultShop(), shopId: "", shopsAvailable: false, reviewAvailable: false, customAddonsAvailable: false, paperSizesAvailable: false, printToolsAvailable: false, submitted: null, queueStatus: null, settingsError: null, shopEdit: null, ready: false, syncError: null, route: "home", draft: freshDraft(), auth: { ...this.s.auth, password: "" } };
    try {
      localStorage.setItem("pe_mode", mode);
    } catch {
    }
    this.render();
    const change = (snapshot) => {
      if (generation !== this.generation) return;
      const old = this.s.session;
      const newAccount = old?.uid !== snapshot.session?.uid;
      const newShop = (old?.shopId || "") !== (snapshot.session?.shopId || "");
      const newlyReady = !newAccount && !newShop && this.s.orders.some((o) => o.status !== "Ready for Pickup" && snapshot.orders.some((n) => n.id === o.id && n.status === "Ready for Pickup"));
      const newRole = old?.admin !== snapshot.session?.admin || old?.manageShops !== snapshot.session?.manageShops;
      if (newAccount || newShop || newRole) this.history.reset();
      if (newAccount || newRole) {
        this.queueViews.clear();
        this.pickupEnrollments.clear();
      }
      if (newAccount || newRole || newShop && (old?.admin || snapshot.session?.admin)) {
        this.staff.close();
        const queue = snapshot.session?.admin ? this.queueViews.get(snapshot.session.shopId || "") : null;
        Object.assign(this.s, { filter: "All", search: "", queueSelection: "", queueFile: 0, ...queue });
      }
      this.baseOrders = snapshot.orders ?? [];
      this.s = { ...this.s, ...snapshot, orders: this.history.combined(this.baseOrders) };
      if (newAccount) {
        const uid = snapshot.session?.uid;
        this.s.push = { supported: pushSupported(), enabled: false, syncing: true, message: null };
        reconcilePushUser(uid)
          .catch(() => ({ supported: pushSupported(), enabled: false }))
          .then(value => {
            if (generation !== this.generation || this.s.session?.uid !== uid) return;
            this.s.push = { ...value, message: null };
            this.render();
          });
      }
      if (newAccount || newShop || newRole) {
        this.preparation?.abort();
        this.closeModal();
        this.s.draft = freshDraft();
        this.s.transfer = null;
        this.s.draftWarning = null;
        this.s.requestError = null;
        this.s.submitted = null;
        this.s.auth.password = "";
        this.s.auth.register = false;
        if (snapshot.session) {
          const key = this.draftKey;
          this.loadDraft().then(() => {
            if (this.draftKey === key) this.render();
          });
          this.routeFromHash();
        } else this.s.route = "home";
      }
      this.render();
      if (newlyReady && !snapshot.session?.admin) this.toast("Your prints are ready. Open Orders for pickup details.");
    };
    try {
      if (mode === "demo") {
        const { DemoBackend } = await import("./demo.mjs");
        this.backend = new DemoBackend(change);
      } else {
        const { FirebaseBackend } = await import("./firebase.mjs");
        this.backend = new FirebaseBackend(firebaseConfig, change);
      }
      await this.backend.init();
    } catch (error) {
      this.s.ready = true;
      this.s.syncError = errorMessage(error);
      this.render();
    }
  }
  routeFromHash() {
    const hash = location.hash.slice(1);
    const [route, id, source] = hash.split("/");
    const pickup = /^pickup\/(nano|[a-f0-9-]{36})\/(detail|service-detail)\/([A-Za-z0-9_-]{1,128})$/.exec(hash);
    if (pickup && this.s.session && !this.s.session.admin) {
      this.s.route = "orders";
      const [, scope, targetRoute, requestId] = pickup;
      queueMicrotask(() => this.openPickupAlert(scope === "nano" ? "" : scope, targetRoute, requestId));
      return;
    }
    if (route === "history" && ["home", "orders"].includes(this.s.route)) this.history.started = false;
    if (route === "detail") this.s.detailBack = source === "history" && this.s.session?.admin ? "history" : "orders";
    this.s.route = ["home", "orders", "account", "print-shop", "request", "detail", "settings", "services", "service-new", "service-detail", "order-messages", "messages", "history", "shops"].includes(route) ? route : "home";
    if (["detail", "service-detail", "order-messages"].includes(route)) {
      try {
        this.s.selected = decodeURIComponent(id || "");
      } catch {
        this.s.selected = "";
      }
    }
    if (route === "settings" && !this.s.session?.admin) this.s.route = "account";
    if (route === "shops" && !this.canOpenShops()) this.s.route = "home";
    if (!servicesAvailable(this.s) && ["services", "service-new", "service-detail"].includes(route)) this.s.route = "orders";
    if (this.s.session?.admin && ["request", "print-shop"].includes(this.s.route)) this.s.route = "orders";
    if (restrictedMessageRoute(route, this.s.session)) this.s.route = "orders";
    if (this.s.session?.manageShops && requestRoutes.has(this.s.route)) this.s.route = "home";
    this.restoreQueueView();
  }
  canOpenShops() {
    return this.s.shopsAvailable && this.s.session;
  }
  hasOrdersInbox() {
    const { mode, session, shopsAvailable, route } = this.s;
    return mode === "live" && session && !session.admin && shopsAvailable && route === "orders";
  }

  page(collectionCard, shopList) {
    const s = this.s;
    if (s.session.manageShops && requestRoutes.has(s.route)) return dashboard(s, "", shopList);
    if (s.route === "shops" && this.canOpenShops()) return directoryView(s, this.directory, this.staff);
    if (s.route === "messages") return messageInboxView(s, this.services);
    if (["services", "service-new", "service-detail", "order-messages"].includes(s.route)) {
      return serviceView(s, this.services, collectionCard);
    }
    if (s.route === "history") return historyView(s, this.history);
    if (s.route === "print-shop") return printShopPicker(s, this.directory);
    if (s.route === "request") return requestView(s);
    if (s.route === "detail") return detailView(s, collectionCard);
    if (s.route === "account") return accountView(s, this.directory);
    if (s.route === "settings" && s.session.admin) return settingsView(s);
    if (this.hasOrdersInbox()) return ordersPage(s, this.inbox, this.directory);
    const priorities = inboxView(s, this.services) + adminPriorities(s, this.services);
    return dashboard(s, priorities, shopList);
  }

  go(route, id = "") {
    if (this.s.busy || (route === "shops" && !this.canOpenShops())) return;
    if (this.s.session?.manageShops && requestRoutes.has(route)) return;
    if (restrictedMessageRoute(route, this.s.session)) return;
    if (!servicesAvailable(this.s) && ["services", "service-new", "service-detail"].includes(route)) return;
    if (route === "settings") {
      if (!this.s.session?.admin) return;
      this.s.shopEdit = structuredClone(this.s.settings);
    }
    if (route === "history" && ["home", "orders"].includes(this.s.route)) this.history.started = false;
    if (route === "detail") this.s.detailBack = "orders";
    this.s.route = route;
    if (id) this.s.selected = id;
    this.restoreQueueView();
    history.replaceState(null, "", `#${route}${id ? "/" + encodeURIComponent(id) : ""}`);
    this.render();
    const workspace = this.root.querySelector(".workspace");
    if (workspace) workspace.scrollTop = 0;
    window.scrollTo?.({ top: 0, behavior: "instant" });
    document.querySelector("#main")?.focus({ preventScroll: true });
  }
  render() {
    const focused = document.activeElement, id = focused?.id;
    let selection;
    try {
      selection = [focused.selectionStart, focused.selectionEnd];
    } catch {
    }
    const s = this.s;
    this.directory.sync(s, this.backend);
    this.inbox.sync(s, this.backend, this.directory);
    this.syncPickupRecipients();
    if (!s.busy) this.inbox.acknowledge(s);
    s.unreadOrders = this.inbox.uid
      ? this.inbox.rows(s).filter(row => row.newMessage || row.statusUnread).length
      : 0;
    s.shopMedia = this.directory.rows.find(shop => shop.id === (s.shopId || ""))?.media;
    const shopList = s.route === "home" && s.shopsAvailable && s.session && (!s.session.admin || s.session.manageShops)
      ? homeShopList(s, this.directory, this.inbox) : "";
    this.services.syncAccount(s, this.backend);
    this.services.sync(s, this.backend);
    s.unreadThreads = this.services.unread;
    if (s.session?.admin) s.unreadOrders = s.unreadThreads.length;
    if (s.route === "history" && s.session?.admin && !s.session.manageShops &&
        !this.history.started && !s.busy && (s.mode === "demo" || s.online)) {
      queueMicrotask(() => {
        if (this.s.route === "history" && !this.history.started) this.loadHistory();
      });
    }
    this.history.watch(s, this.backend, this.baseOrders, () => {
      this.s.orders = this.history.combined(this.baseOrders);
      this.render();
    });
    this.pickup.sync(s, this.backend, this.services);
    s.securePickup = !!s.shopId || this.pickup.available || this.pickup.checking;
    const collectionCard = pickupCard(this.pickup, s);
    const retentionKey = s.session?.admin && !s.session.manageShops && this.services.enhanced && s.online ? [s.session.uid, s.settings?.retentionDays].join("/") : "";
    if (this.retentionKey !== retentionKey) {
      this.retentionKey = retentionKey;
      if (retentionKey) this.services.runRetention(s.settings);
    }
    const oldThread = this.root.querySelector(".service-messages");
    const threadScroll = oldThread && oldThread.scrollHeight - oldThread.clientHeight - oldThread.scrollTop > 24 ? oldThread.scrollTop : null;
    const shopDisclosures = ".shop-services, .shop-rates";
    const openShopDetails = new Set([...this.root.querySelectorAll(shopDisclosures)].filter(group => group.open)
      .map(group => group.querySelector("summary")?.id));
    const pageKey = s.session ? JSON.stringify([s.session.uid, s.shopId, s.route, s.selected]) : null;
    const workspaceScroll = this.renderedPageKey === pageKey ? this.root.querySelector(".workspace")?.scrollTop : 0;
    if (s.session) this.root.innerHTML = shell(s, this.page(collectionCard, shopList));
    else if (s.ready) this.root.innerHTML = authView(s);
    else if (!this.root.querySelector(".startup")) this.root.innerHTML = startupView();
    this.renderedPageKey = pageKey;
    const workspace = this.root.querySelector(".workspace");
    if (workspaceScroll && workspace) workspace.scrollTop = workspaceScroll;
    const queue = queueDocument(s);
    const preview = this.root.querySelector("#queue-preview");
    if (queue && preview) {
      const { order, file, index } = queue;
      const key = JSON.stringify([s.session.uid, s.shopId, order.id, index, file.fileHash, file.options, s.online]);
      this.queuePreview.sync(preview, key, () => this.backend.bytes(order, index), file.options, s.busy || !s.online);
    } else this.queuePreview.close();
    const thread = this.root.querySelector(".service-messages");
    if (thread) thread.scrollTop = threadScroll ?? thread.scrollHeight;
    for (const group of this.root.querySelectorAll(shopDisclosures)) {
      group.open = openShopDetails.has(group.querySelector("summary")?.id);
    }
    if (id) {
      const node = document.getElementById(id);
      if (node && node !== focused) {
        node.focus({ preventScroll: true });
        if (selection && typeof selection[0] === "number") try {
          node.setSelectionRange(...selection);
        } catch {
        }
      }
    }
  }
  async action(fn, scope = null) {
    if (this.s.busy) return;
    const context = scope || (!this.s.session ? "auth" : this.s.route === "request" ? "request" : null);
    this.s.busy = true;
    if (context === "auth") this.s.auth.error = null;
    if (context === "request") this.s.requestError = null;
    this.render();
    try {
      return await fn();
    } catch (error) {
      const message = errorMessage(error);
      if (message) {
        if (context === "auth") this.s.auth.error = message;
        else if (context === "request") this.s.requestError = message;
        else this.toast(message);
      }
    } finally {
      this.s.busy = false;
      this.render();
    }
  }
  toast(text) {
    const node = document.getElementById("toast");
    node.textContent = text;
    node.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => node.classList.remove("show"), 7500);
  }
  async openPickupAlert(shopId, route, id) {
    if (this.s.busy || !this.s.session || this.s.session.admin) return;
    const uid = this.s.session.uid;
    if (this.s.shopId !== shopId) {
      const selected = await this.action(async () => {
        if (this.s.draft.pdf && !(await this.saveDraft(true))) throw new Error("Save your draft before switching shops.");
        await this.backend.selectShop(shopId);
        return this.s.session?.uid === uid && !this.s.session.admin && this.s.shopId === shopId;
      });
      if (!selected) return;
    }
    this.go(route, id);
  }

  syncPickupRecipients() {
    const { online, push, scopedPushAvailable, session } = this.s;
    if (!online || !push.enabled || !scopedPushAvailable || !session || session.admin) {
      this.pickupEnrollments.clear();
      return [];
    }
    const ids = new Set(this.directory.rows.map(shop => shop.id).filter(Boolean));
    if (this.s.shopId) ids.add(this.s.shopId);
    return [...ids].map(shopId => {
      const print = (shopId === this.s.shopId ? this.s.orders : this.inbox.scopes.get(shopId)?.orders)
        ?.find(order => order.ownerId === session.uid);
      return this.enrollPickupRecipient(shopId, print ? { kind: "orders", id: print.id } : null);
    });
  }

  enrollPickupRecipient(shopId, request = null) {
    if (!shopId || !this.s.push.enabled || !this.s.scopedPushAvailable || this.s.session?.admin) return;
    const key = request ? request.kind + "/" + request.id : "";
    const prior = this.pickupEnrollments.get(shopId);
    if (prior?.linked || prior?.key === key || (!request && prior)) return prior.result;
    const enrollment = { key };
    this.pickupEnrollments.set(shopId, enrollment);
    enrollment.result = this.backend.enrollPickupRecipient(shopId, request).then(linked => {
      enrollment.linked = linked;
      return linked;
    }, () => false);
    return enrollment.result;
  }

  async openOrder(id, shopId = this.s.shopId || "") {
    if (this.s.session?.manageShops) return;
    if (queueWorkspaceEnabled(this.s) && this.s.orders.some(order => order.id === id)) {
      this.s.queueSelection = id;
      this.s.queueFile = 0;
      this.saveQueueView();
      this.render();
      this.root.querySelector("#queue-workspace-title")?.focus({ preventScroll: true });
      return;
    }
    if (shopId === (this.s.shopId || "")) return this.go("detail", id);
    if (!this.hasOrdersInbox()) return;
    const uid = this.s.session.uid;
    const known = this.inbox.scopes.get(shopId)?.orders.find(order => order.id === id);
    const selected = await this.action(async () => {
      if (this.s.draft.pdf && !(await this.saveDraft(true))) throw new Error("Save or discard your draft before switching shops.");
      await this.backend.selectShop(shopId);
      return this.s.session?.uid === uid && !this.s.session.admin && (this.s.shopId || "") === shopId;
    });
    if (!selected) return;
    if (known && !this.s.orders.some(order => order.id === id)) {
      this.history.saved.set(id, known);
      this.s.orders = this.history.combined(this.baseOrders);
    }
    return this.go("detail", id);
  }

  saveQueueView() {
    const { session, route, shopId, filter, search, queueSelection, queueFile } = this.s;
    if (session?.admin && route === "orders") this.queueViews.set(shopId || "", { filter, search, queueSelection, queueFile });
  }

  restoreQueueView() {
    if (this.s.session?.admin && this.s.route === "orders") {
      Object.assign(this.s, this.queueViews.get(this.s.shopId || ""));
    }
  }

  openStaff(shop) {
    const loading = this.staff.open(shop, this.backend);
    this.root.querySelector("#staff-panel-title")?.focus();
    return loading;
  }

  async onClick(event) {
    if (this.s.busy && event.target.closest?.('a[href^="#"]')) {
      event.preventDefault();
      return;
    }
    const node = event.target.closest?.("[data-action]");
    if (!node || node.disabled) return;
    const action = node.dataset.action;
    event.preventDefault();
    if (this.s.busy && !["close-modal", "cancel-preparation"].includes(action)) return;
    switch (action) {
      case "open-shops":
        return this.go("shops");
      case "copy-account-id":
        if (!this.s.session) return;
        try {
          await navigator.clipboard.writeText(this.s.session.uid);
          this.toast("Account ID copied.");
        } catch {
          this.toast("Select the Account ID to copy it.");
        }
        return;
      case "reload-shops":
        if (this.canOpenShops() && !this.directory.loading) return this.directory.load();
        return;
      case "reload-orders":
        if (this.hasOrdersInbox()) return this.refreshScreen();
        return;
      case "manage-staff": {
        if (this.s.route !== "shops" || !canManageStaff(this.s, node.dataset.id)) return;
        const shop = listedShops(this.s, this.directory).find(row => row.id === node.dataset.id);
        if (shop) return this.openStaff(shop);
        return;
      }
      case "close-staff": {
        const id = this.staff.panel?.shop.id;
        this.staff.close();
        this.render();
        [...this.root.querySelectorAll('[data-action="manage-staff"]')].find(button => button.dataset.id === id)?.focus();
        return;
      }
      case "remove-staff": {
        const shop = this.staff.panel?.shop;
        const person = this.staff.panel?.rows.find(row => row.uid === node.dataset.id);
        if (this.s.route !== "shops" || !shop || !person || person.uid === this.s.session?.uid || !canManageStaff(this.s, shop.id)) return;
        return this.confirm(
          "Remove shop access?",
          `${person.name || "This account"} will lose staff access to ${shop.name}.`,
          "Remove access",
          async () => {
            await this.backend.changeStaffShop(person.uid, shop.id);
            await this.staff.open(shop, this.backend);
            this.toast("Staff access removed.");
          }
        );
      }
      case "add-shop-staff": {
        if (this.s.route !== "shops" || !(this.s.session?.manageShops || canManageStaff(this.s, node.dataset.id))) return;
        const shop = listedShops(this.s, this.directory).find(row => row.id === node.dataset.id);
        if (!shop || shop.archived || (!shop.id && !this.s.nanoStaffAvailable)) return;
        return this.openModal(`<form id="add-shop-staff-form" class="dialog-content stack" data-id="${e(shop.id)}">
          <h2>Add staff to ${e(shop.name)}</h2>
          <p>Ask the staff member to sign in and copy the ID from their Account page.</p>
          <label>PrintEase Account ID<input name="staffUid" maxlength="128" autocapitalize="off" spellcheck="false" required></label>
          ${canManageStaff(this.s, shop.id) ? '<label>Staff name (optional)<input name="staffName" maxlength="100"></label>' : ""}
          <div class="dialog-actions"><button class="button outline" type="button" data-action="close-modal">Cancel</button><button class="button" type="submit">Add staff</button></div>
        </form>`);
      }
      case "edit-shop": {
        if (this.s.route !== "shops" || !this.s.session?.admin) return;
        const shop = listedShops(this.s, this.directory).find(row => row.id === node.dataset.id);
        if (!shop || shop.archived) return;
        this.directory.startEditing(shop);
        this.render();
        document.querySelector("#edit-shop-form h2")?.focus();
        return;
      }
      case "cancel-shop-edit":
        this.directory.editor = null;
        return this.render();
      case "add-custom-service":
      case "remove-custom-service": {
        const edit = this.serviceCatalogDraft(node.form);
        if (!edit) return;
        const custom = edit.customServices ??= {};
        if (action === "add-custom-service") {
          const id = customServiceIds.find(slot => !Object.hasOwn(custom, slot));
          if (!id) return;
          custom[id] = { name: "", price: 0 };
          this.render();
          this.root.querySelector(`[data-catalog-setting="custom-name"][data-service-id="${id}"]`)?.focus();
        } else if (customServiceIds.includes(node.dataset.id)) {
          delete custom[node.dataset.id];
          this.render();
          this.root.querySelector('[data-action="add-custom-service"]')?.focus();
        }
        return;
      }
      case "choose-shop-photo":
        document.getElementById(node.dataset.input)?.click();
        return;
      case "delete-shop": {
        if (this.s.route !== "shops" || !this.s.session?.manageShops || !this.s.shopArchiveAvailable) return;
        const shop = listedShops(this.s, this.directory).find(row => row.id === node.dataset.id);
        if (!shop || shop.archived) return;
        this.confirm(`Delete ${shop.name}?`, "This shop will be removed from Home and stop receiving new print requests. Existing orders and files stay available.", "Delete shop", async () => {
          await this.backend.archiveShop(shop.id);
          await this.directory.load();
          this.toast("Printing shop deleted.");
        });
        return;
      }
      case "select-shop":
      case "request-at-shop":
      case "request-shop-service": {
        const printing = action === "request-at-shop";
        if (!this.s.session || this.s.session.admin || (printing ? this.s.route !== "print-shop" : !this.canOpenShops())) return;
        const shopId = node.dataset.id || "";
        const uid = this.s.session.uid;
        const service = action === "request-shop-service";
        const route = printing ? "request" : service ? "service-new" : "home";
        if (service || printing) {
          const shops = printing ? printRequestShops(this.s, this.directory) : listedShops(this.s, this.directory);
          const shop = shops.find(row => row.id === shopId);
          if (!shop?.acceptingOrders || shop.archived || (service && !servicesAvailable({ ...this.s, shopId }))) return;
          if (shopId === (this.s.shopId || "")) return this.go(route);
        }
        const selected = await this.action(async () => {
          if (this.s.draft.pdf && !(await this.saveDraft(true))) throw new Error("Finish or discard your draft before switching shops.");
          await this.backend.selectShop(shopId);
          return this.s.session?.uid === uid && (this.s.shopId || "") === shopId;
        });
        if (selected) {
          if (printing && !this.s.settings.acceptingOrders) return this.toast("This shop has paused requests. Choose another shop.");
          this.go(route);
        }
        return;
      }
      case "service-pick-file":
        document.getElementById(node.dataset.side === "back" ? "service-file-back" : "service-file")?.click();
        return;
      case "service-discard-draft":
        return this.confirm("Discard this draft?", "This clears the service details and attachments saved on this device.", "Discard draft", () => this.services.discardDraft());
      case "service-remove-file":
        this.services.selectDesign(null, node.dataset.side);
        this.services.saveDraft().catch(() => this.toast("This browser could not save your draft. Keep this tab open."));
        this.render();
        document.getElementById(node.dataset.side === "back" ? "service-file-picker-back" : "service-file-picker")?.focus({ preventScroll: true });
        return;
      case "service-preview-draft": {
        const file = node.dataset.side === "back" ? this.services.backFile : this.services.file;
        if (file) return this.previewPdf(file.name, async () => {
          const { file: pdf } = await this.services.prepareDesign(file);
          return new Uint8Array(await pdf.arrayBuffer());
        }, undefined, false, false);
        return;
      }
      case "service-preview": {
        const side = node.dataset.side;
        const design = side === "back" ? this.services.request?.designBack : this.services.request?.design;
        if (design) return this.previewPdf(design.fileName, () => this.services.designBytes(side));
        return;
      }
      case "service-download":
        return this.action(() => this.services.download(node.dataset.side));
      case "service-update": {
        const next = node.dataset.next;
        if (next === "progress" && this.services.request?.status === "Ready for pickup") {
          if (this.pickup.checking) return this.toast("Checking pickup settings. Try again in a moment.");
          if (this.pickup.available) return this.openPickup("serviceRequests", this.services.request);
        }
        const version = Number(node.dataset.version);
        const update = () => this.updateService(next, version);
        if (next === "Cancelled") return this.confirm("Cancel this service request?", "The shop will see that you cancelled.", "Cancel request", update);
        return this.action(update);
      }
      case "cancel-preparation":
        this.preparation?.abort();
        return;
      case "push-enable": {
        const pending = enablePush(this.backend.auth?.currentUser);
        const uid = this.s.session?.uid;
        this.s.push = { ...this.s.push, enabling: true, message: null };
        return this.action(async () => {
          try {
            const state = await pending;
            if (this.s.session?.uid === uid) {
              this.s.push = { ...state, message: "Alerts enabled on this device." };
              await Promise.all(this.syncPickupRecipients());
            }
          } catch (error) {
            if (this.s.session?.uid === uid) {
              this.s.push = { ...this.s.push, enabling: false, error: true, message: errorMessage(error) };
            }
          }
        }, "push");
      }
      case "push-disable": return this.action(async()=>{await disablePush(this.backend.auth?.currentUser);this.s.push={...await pushState(this.s.session.uid),message:"Alerts are off on this device."};});
      case "push-notify":
        if (this.s.shopId && !this.s.scopedPushAvailable) return;
        return this.action(async () => {
          const result = await shopPushRequest(this.backend.auth?.currentUser, this.s.shopId, "notify/" + encodeURIComponent(node.dataset.id));
          this.toast(pickupAlertMessage(result));
        });
      case "push-test":
        return this.action(async () => {
          const result = await pushRequest(this.backend.auth?.currentUser, "test");
          this.s.push.message = result.sent ? "Test alert sent. Check your notifications."
            : result.failed ? "The notification service could not send the test. Keep Orders open for updates."
            : "Turn off alerts here, then enable them again to reconnect this device.";
        });
      case "google":
        return this.action(() => this.backend.google());
      case "toggle-auth":
        this.s.auth.error = null;
        this.s.auth.register = !this.s.auth.register;
        this.s.auth.password = "";
        return this.render();
      case "toggle-password":
        this.s.auth.visible = !this.s.auth.visible;
        return this.render();
      case "reset-password":
        return this.action(async () => {
          if (!validEmail(this.s.auth.email)) throw new Error("Enter your email above, then tap Reset password.");
          await this.backend.reset(this.s.auth.email);
          this.toast("If an account exists, a reset email will arrive shortly.");
        });
      case "use-demo":
        return this.action(() => this.setBackend("demo"));
      case "use-live":
        return this.action(() => this.setBackend("live"));
      case "demo-student":
        return this.action(() => this.backend.login(false));
      case "demo-admin":
        return this.action(() => this.backend.login(true));
      case "switch-role":
        return this.action(() => this.backend.login(!this.s.session.admin));
      case "shop-settings":
        return this.go("settings");
      case "account-back":
        return this.go("account");
      case "new-request":
        if (this.s.session && !this.s.session.admin) return this.go("print-shop");
        return;
      case "continue-request":
        if (this.s.session && !this.s.session.admin && this.s.draft.pdf) return this.go("request");
        return;
      case "back":
        return this.go(this.s.detailBack === "history" ? "history" : "orders");
      case "order":
        return this.openOrder(node.dataset.id, node.dataset.shopId);
      case "queue-open-request": {
        const selected = queueDocument(this.s);
        if (selected) return this.go("detail", selected.order.id);
        return;
      }
      case "queue-full-preview": {
        const selected = queueDocument(this.s);
        if (selected && !selected.order.documentDeletedAt) {
          const { order, file, index } = selected;
          return this.previewPdf(file.fileName, () => this.backend.bytes(order, index), file.options, true);
        }
        return;
      }
      case "queue-print":
        if (queueDocument(this.s)) return this.queuePreview.print();
        return;
      case "filter":
        this.s.filter = node.dataset.filter;
        this.saveQueueView();
        return this.render();
      case "refresh":
        return this.action(() => this.backend.refresh());
      case "sign-out":
        return this.confirm("Sign out of PrintEase?", "Your submitted orders stay saved. The unfinished draft on this device will be removed.", "Sign out", async () => {
          if(this.s.mode!=="demo")await disablePush(this.backend.auth?.currentUser).catch(()=>{});
          await this.clearDraft();
          await this.backend.signOut();
          this.s.route = "home";
          history.replaceState(null, "", "#home");
        });
      case "discard":
        return this.confirm("Discard this draft?", "The selected PDF and print preferences will be removed from this browser.", "Discard", async () => {
          await this.clearDraft();
          this.s.route = "home";
          history.replaceState(null, "", "#home");
        });
      case "review":
        return this.review();
      case "confirm": {
        const callback = this.modal?.callback;
        this.closeModal();
        return this.action(callback);
      }
      case "final-quote":
      case "request-correction":
        return this.staffReviewDialog(action === "final-quote" ? "quote" : "correction");
      case "approve-quote":
      case "decline-quote": {
        const order = this.s.orders.find(item => item.id === this.s.selected);
        if (order?.review?.stage !== "quoted") return;
        const approve = action === "approve-quote";
        const title = approve ? "Approve this price?" : "Decline this quote?";
        const detail = approve
          ? `Pay ${pesos(order.review.quote)} when you collect your prints. The shop can accept the request after approval.`
          : "The shop can send another price. Printing stays on hold.";
        return this.confirm(title, detail, approve ? "Approve price" : "Decline price", async () => {
          await this.backend.reviewOrder(order.id, approve ? "approve" : "decline", order.review.version);
          this.toast(approve ? "Price approved. The shop can now accept your request." : "Quote declined.");
        });
      }
      case "edit-correction": {
        const order = this.s.orders.find(item => item.id === this.s.selected);
        if (order?.review?.stage !== "correction") return;
        const revision = this.s.draft.revision;
        if (revision?.id === order.id && revision.version === order.review.version) return this.go("request");
        const prepare = () => this.prepareReorder(order, true);
        if (this.s.draft.pdf) return this.confirm("Replace your draft?", "The corrected request will use this draft slot.", "Edit request", prepare);
        return this.action(prepare);
      }
      case "cleanup-pdf": {
        const id = this.s.selected;
        return this.confirm("Remove the stored PDF?", "This removes the document and any earlier versions for this request. Your order history stays available.", "Remove PDF", async () => {
          const removed = await this.backend.cleanupPdf(id);
          this.toast(removed ? "PDF removed. The order history is still saved." : "More PDF versions remain. Run cleanup again.");
        });
      }
      case "remove-print-file":
        return this.removePrintFile(Number(node.dataset.index));
      case "resize-image": {
        const index = Number(node.dataset.index);
        const input = document.getElementById("image-size-" + index);
        const percent = Number(input?.value);
        return this.resizeImage(index, percent);
      }
      case "download-print-file": {
        const order = this.s.orders.find(item => item.id === this.s.selected);
        if (!order || !this.s.session?.admin) return;
        const index = Number(node.dataset.index);
        const file = index === 0 ? order : order.attachments?.[index - 1];
        if (!file) return;
        return this.action(async () => {
          const bytes = await this.backend.bytes(order, index);
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = /\.pdf$/i.test(file.fileName) ? file.fileName : file.fileName + ".pdf";
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        });
      }
      case "mark-printed": {
        const order = this.s.orders.find(item => item.id === this.s.selected);
        if (!order) return;
        const index = Number(node.dataset.index);
        return this.action(() => this.backend.markPrinted(order.id, index, !order.printedFiles?.includes(index)));
      }
      case "attachment-preview": {
        const order = this.s.orders.find(item => item.id === this.s.selected);
        const position = Number(node.dataset.index);
        const attachment = order?.attachments?.[position-1];
        if (!attachment) return;
        return this.previewPdf(attachment.fileName, () => this.backend.bytes(order, position), attachment.options, this.s.session?.admin);
      }
      case "estimate": return this.pickupEstimateDialog();
      case "estimate-save": {
        const minutes=Number(document.getElementById('pickup-minutes')?.value),id=node.dataset.id;
        if(!Number.isInteger(minutes)||minutes<1||minutes>10080)return;
        this.closeModal();return this.action(async()=>{await this.backend.setPickupTime(id,Date.now()+minutes*60000);this.toast('Pickup estimate saved. The customer can see it.');});
      }
      case "estimate-clear": {
        const id=node.dataset.id;this.closeModal();return this.action(async()=>{await this.backend.setPickupTime(id,null);this.toast('Pickup estimate cleared.');});
      }
      case "pickup-retry":
        this.pickup.detail = null;
        return this.render();
      case "history-more":
        return this.loadHistory(true);
      case "messages-more":
        return this.action(async () => {
          const previous = this.root.querySelector(".service-messages");
          const height = previous?.scrollHeight ?? 0;
          const position = previous?.scrollTop ?? 0;
          await this.services.loadOlderMessages();
          window.requestAnimationFrame(() => {
            const thread = this.root.querySelector(".service-messages");
            if (thread) thread.scrollTop = position + thread.scrollHeight - height;
          });
        });
      case "collect-confirm": {
        const id=node.dataset.id,code=document.getElementById('collection-code')?.value||'';
        const modern = this.modal?.pickupRequest;
        if (modern) return this.action(async () => {
          await this.pickup.verify(modern.kind, modern.request, code, async () => {
            if (modern.kind === "orders") {
              await this.backend.refresh();
              this.backend.channel?.postMessage("update");
            } else await this.services.reloadDemo();
          });
          this.closeModal();
          this.toast("Collection verified. Payment recorded at pickup.");
        });
        if(code.replace(/[^A-Za-z0-9]/g,'').toUpperCase()!==collectionCode(id))return;
        this.closeModal();return this.action(async()=>{await this.backend.transition(id,'Completed');this.toast('Collection verified. The request is complete.');});
      }
      case "reorder": return this.reorder();
      case "status":
        return this.status(node.dataset.status);
      case "reject-confirm": {
        const note = document.getElementById("reject-reason")?.value.trim();
        if (!note) return;
        const id = this.s.selected;
        this.closeModal();
        return this.action(async () => {
          await this.backend.transition(id, "Rejected", note);
          this.toast("Request rejected. The customer can see your reason.");
        });
      }
      case "draft-preview": {
        const index = Number(node.dataset.index);
        const item = index === 0 ? this.s.draft : this.s.draft.attachments?.[index - 1];
        if (!item?.pdf || item.paperError || item.rangeError) return;
        const perSide = slidesPerSide(item.options);
        if (perSide > 1) {
          return this.previewPdf(handoutName(item.pdf.name, perSide), async () => {
            const { prepareHandout } = await import("./handout-pdf.mjs");
            return new Uint8Array(await (await prepareHandout(item)).file.arrayBuffer());
          });
        }
        return this.previewPdf(item.pdf.name, async () => new Uint8Array(await item.file.arrayBuffer()), item.options);
      }
      case "order-preview": {
        const order = this.s.orders.find((o) => o.id === this.s.selected);
        if (order) return this.previewPdf(order.fileName, () => this.backend.bytes(order), order.options, this.s.session?.admin);
        return;
      }
      case "preview-print":
        return this.pdfPreview.print(node);
      case "preview-layout":
        return this.pdfPreview.toggleLayout();
      case "preview-fit":
        return this.pdfPreview.toggleFit(node);
      case "preview-prev":
        return this.pdfPreview.changePage(-1);
      case "preview-next":
        return this.pdfPreview.changePage(1);
      case "close-modal":
        return this.closeModal();
      case "install":
        return this.installHelp();
    }
  }
  onInput(event) {
    const target = event.target;
    if (target?.dataset?.shopField || target?.hasAttribute?.("data-shop-photo")) {
      this.directory.readField(target);
      return;
    }
    if (!target || target.disabled) return;
    const id = target.id;
    if (id === "queue-file" && event.type === "change") {
      const selected = queueDocument(this.s);
      const index = Number(target.value);
      if (!selected?.files[index]) return;
      this.s.queueFile = index;
      this.saveQueueView();
      return this.render();
    }
    if (["history-id","history-from","history-until"].includes(id)) {
      this.history.filters[id.slice(8)] = target.value;
      this.history.cursor = null;
      const more = this.root.querySelector('[data-action="history-more"]');
      if (more) more.disabled = true;
      return;
    }
    const serviceFields = { "service-choice": "service", "service-quantity": "quantity", "service-details": "details", "service-size": "size", "service-sides": "sides" };
    if (serviceFields[id]) {
      this.services.form[serviceFields[id]] = target.value;
      this.services.saveDraft().catch(() => this.toast("This browser could not save your draft. Keep this tab open."));
      if (id === "service-choice" || id === "service-sides") this.render();
      return;
    }
    if (["service-file", "service-file-back"].includes(id) && event.type === "change") {
      const file = target.files[0];
      if (file) {
        if (!file.size || file.size > MAX_BYTES) return this.toast(`Choose a PDF, JPG, or PNG up to ${MAX_FILE_MB} MB.`);
        this.services.selectDesign(file, id.endsWith("-back") ? "back" : "front");
        this.services.saveDraft().catch(() => this.toast("This browser could not save your draft. Keep this tab open."));
        this.render();
      }
      return;
    }
    if (id === "service-message") {
      this.services.text = target.value;
      return;
    }
    if (["service-quote","service-pickup","service-extras","service-pickup-at"].includes(id)) {
      this.services.quoteDraft = {
        version: this.services.request?.version,
        quote: document.getElementById("service-quote").value,
        pickup: document.getElementById("service-pickup").value,
        extras: document.getElementById("service-extras")?.value || "",
        pickupAt: document.getElementById("service-pickup-at")?.value || ""
      };
      const total = document.getElementById("service-quote-total");
      if (total) total.textContent = "Total " + pesos(Number(this.services.quoteDraft.quote || 0) + Number(this.services.quoteDraft.extras || 0));
      return;
    }
    if (id?.startsWith("auth-")) {
      const key = id.slice(5);
      if (["name", "email", "password"].includes(key)) this.s.auth[key] = target.value;
      return;
    }
    if (id === "order-search") {
      this.s.search = target.value;
      this.saveQueueView();
      if (queueWorkspaceEnabled(this.s)) return this.render();
      const list = document.getElementById("orders-list");
      if (list) list.innerHTML = this.hasOrdersInbox() ? inboxOrdersList(this.s, this.inbox) : ordersList(this.s);
      return;
    }
    if (id === "order-shop-filter" && event.type === "change") {
      this.inbox.shopFilter = target.value === "all" ? null : target.value === "nano" ? "" : target.value;
      this.render();
      return;
    }
    if ((id === "pdf-input" || id === "attachment-input") && event.type === "change") {
      const files = Array.from(target.files ?? []);
      if (files.length) return this.pickFiles(files, id === "attachment-input");
      return;
    }
    if(id==='collection-code'){
      const confirm=document.querySelector('[data-action="collect-confirm"]');
      if(confirm)confirm.disabled = this.modal?.pickupRequest ? !validPickupCode(target.value) :
        target.value.replace(/[^A-Za-z0-9]/g,'').toUpperCase() !== collectionCode(confirm.dataset.id);
      return;
    }
    if(id==='pickup-minutes'){
      const value=Number(target.value),confirm=document.querySelector('[data-action="estimate-save"]');
      if(confirm)confirm.disabled=!Number.isInteger(value)||value<1||value>10080;
      return;
    }
    if (id === "reject-reason") {
      const confirm = document.querySelector('[data-action="reject-confirm"]');
      if (confirm) confirm.disabled = !target.value.trim();
      return;
    }
    if (target.dataset.catalogSetting) {
      const edit = this.serviceCatalogDraft(target.form);
      if (edit && readServiceCatalogField(target, edit)) this.render();
      return;
    }
    if (this.s.route === "settings" && target.dataset.stock) {
      const edit = this.s.shopEdit ??= structuredClone(this.s.settings);
      const stock = edit.paperStock ??= { available: [], out: [] };
      for (const status of ["available", "out"]) {
        stock[status] = stock[status].filter(size => size !== target.dataset.stock);
        if (target.value === status) stock[status].push(target.dataset.stock);
      }
      return;
    }
    if (this.s.route === "settings" && target.dataset.calendar) {
      const edit = this.s.shopEdit ??= structuredClone(this.s.settings);
      const key = target.dataset.calendar;
      if (key === "enabled") {
        edit.pickupSchedule = target.checked ? { days: [], open: 360, close: 1320, cutoff: null, closed: "" } : null;
        this.render();
      } else if (key === "day") {
        const day = Number(target.value);
        edit.pickupSchedule.days = target.checked
          ? [...new Set([...edit.pickupSchedule.days, day])].sort()
          : edit.pickupSchedule.days.filter(value => value !== day);
      } else if (key === "closed") edit.pickupSchedule.closed = target.value;
      else edit.pickupSchedule[key] = clockMinutes(target.value);
      return;
    }
    if (this.s.route === "settings" && (target.dataset.setting || target.dataset.rate)) {
      this.s.shopEdit ??= structuredClone(this.s.settings);
      const edit = this.s.shopEdit;
      if (target.dataset.rate) edit.rates[target.dataset.rate] = target.value;
      else if (["acceptingOrders","ratesConfirmed"].includes(target.dataset.setting)) edit[target.dataset.setting] = target.checked;
      else edit[target.dataset.setting] = target.dataset.setting === "retentionDays" ? Number(target.value) : target.value;
      return;
    }
    if (this.s.route !== "request") return;
    const d = this.s.draft;
    const field = target.dataset.printField;
    if (field) {
      const card = target.closest("[data-print-file-index]");
      const index = Number(card?.dataset.printFileIndex);
      const item = index === 0 ? d : d.attachments?.[index - 1];
      if (!item) return;
      if (field === "copies") {
        item.rawCopies = target.value;
        const copies = Number(target.value);
        if (Number.isInteger(copies) && copies >= 1 && copies <= 100) item.options.copies = copies;
      } else if (field === "ranges") {
        item.rawRanges = target.value;
        try {
          item.options.pageRanges = parsePageRanges(target.value, item.options.pages);
          delete item.options.selectedPages;
          item.rangeError = null;
        } catch (error) {
          item.rangeError = error.message;
        }
      } else if (field === "paper") {
        item.paperError = null;
        if (target.value === "Custom") {
          item.paperWidth = "";
          item.paperHeight = "";
          item.paperError = "Enter the width and height in millimeters.";
          item.options.paper = "Custom 210x297 mm";
        } else item.options.paper = target.value;
        this.render();
      } else if (field === "paperWidth" || field === "paperHeight") {
        item[field] = target.value;
        const value = customPaper(card.querySelector('[data-print-field="paperWidth"]').value, card.querySelector('[data-print-field="paperHeight"]').value);
        item.paperError = value ? null : "Enter whole millimeters from 50 to 1,000.";
        if (value) item.options.paper = value;
      } else if (field === "slidesPerSide") {
        const value = Number(target.value);
        if (!slideLayouts.includes(value) || !item.pdf || item.pdf.pages < 2) return;
        item.options.slidesPerSide = value;
        this.render();
      } else if (field === "actualSize") item.options.actualSize = target.value === "actual";
      else if (field === "duplex") item.options.duplex = target.checked;
    } else if (target.id === "addon-other" && !d.revision) {
      d.otherAddon = target.value.slice(0, MAX_OTHER_ADDON);
    } else if (target.dataset.addon && !d.revision) {
      const chosen = new Set(d.addons || []);
      if (target.checked) chosen.add(target.dataset.addon);
      else chosen.delete(target.dataset.addon);
      d.addons = addons.filter(addon => chosen.has(addon.id)).map(addon => addon.id);
    } else return;
    this.updateEstimate();
    this.saveDraft().catch(error => this.toast(errorMessage(error)));
  }
  serviceCatalogDraft(form) {
    if (!this.s.session?.admin || (this.s.mode !== "demo" && !this.s.shopCatalogAvailable)) return null;
    if (this.s.route === "settings" && form?.id === "shop-form") {
      return this.s.shopEdit ??= structuredClone(this.s.settings);
    }
    if (this.s.route === "shops" && form?.id === "edit-shop-form" && this.directory.editor) {
      this.directory.catalogEdited = true;
      return this.directory.editor;
    }
    return null;
  }

  async updateService(action, version, input) {
    const { id, request, enhanced, local, shopId } = this.services;
    const alert = action === "quote" || (action === "progress" && request?.status === "In progress");
    await this.services.update(action, version, input);
    if (action === "quote") this.toast("Quote sent. Waiting for customer approval.");
    if (alert && enhanced && !local && (!shopId || this.s.scopedPushAvailable)) {
      shopPushRequest(this.backend.auth?.currentUser, shopId, "service/" + encodeURIComponent(id) + "/" + (version + 1)).catch(() => {});
    }
  }

  refreshScreen() {
    if (!this.s.session || this.s.busy) return;
    this.pickupEnrollments.clear();
    if (this.s.mode !== "demo" && !this.s.online) return this.toast("You’re offline. Reconnect to refresh.");
    const { route, session } = this.s;
    this.s.refreshing = true;
    return this.action(async () => {
      try {
        await this.backend.refresh();
        if (this.s.session?.uid !== session.uid || this.s.route !== route) return;
        if (this.hasOrdersInbox()) {
          this.inbox.retry();
          if (!this.directory.loading) await this.directory.load();
          await this.inbox.refresh();
        } else if (route === "history") {
          await this.searchHistory();
        } else if (["home", "shops", "print-shop", "account"].includes(route) && this.s.shopsAvailable &&
            !this.directory.loading) {
          await this.directory.load();
        }
      } finally {
        this.s.refreshing = false;
      }
    });
  }

  loadHistory(append = false) {
    if (this.s.route !== "history" || this.s.busy || !this.s.session || this.s.session.manageShops ||
        this.s.mode !== "demo" && !this.s.online) return;
    if (append && this.history.cursor === null) return;
    return this.action(() => this.searchHistory(append));
  }

  async searchHistory(append = false) {
    this.history.started = true;
    this.history.error = null;
    const generation = this.history.saved;
    try {
      await this.history.search(this.s, this.backend, append);
      this.s.orders = this.history.combined(this.baseOrders);
    } catch (error) {
      if (this.history.saved === generation) this.history.error = errorMessage(error);
    }
  }

  openPickup(kind, request) {
    const amount = kind === "orders" ? request.review?.quote ?? request.estimatedCost : request.quote;
    if (!Number.isSafeInteger(amount) || amount < 1) return this.toast("This request has no valid total to record at pickup.");
    this.openModal(`<div class="dialog-content stack"><h2>Verify collection</h2><p>Ask for the pickup code after receiving ${pesos(amount)}. Confirming collection records the payment.</p>
      <label>Pickup code<input id="collection-code" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <div class="dialog-actions"><button class="button outline" data-action="close-modal">Go back</button><button class="button" data-action="collect-confirm" data-id="${e(request.id)}" disabled>Confirm collection</button></div></div>`);
    this.modal.pickupRequest = { kind, request };
  }

  async onSubmit(event) {
    const serviceForm = event.target;
    if (serviceForm.hasAttribute("data-staff-transfer")) {
      event.preventDefault();
      const shop = this.staff.panel?.shop;
      const person = this.staff.panel?.rows.find(row => row.uid === serviceForm.dataset.staffTransfer);
      if (this.s.route !== "shops" || !this.s.session?.manageShops || !shop || !person) return;
      const id = serviceForm.elements.namedItem("destination").value;
      const destination = id && listedShops(this.s, this.directory).find(row => (row.id || "nano") === id && !row.archived);
      if (!destination || destination.id === shop.id) return;
      return this.confirm(
        "Transfer staff access?",
        `${person.name || "This account"} will move from ${shop.name} to ${destination.name}.`,
        "Transfer staff",
        async () => {
          await this.backend.changeStaffShop(person.uid, shop.id, destination.id);
          await this.staff.open(shop, this.backend);
          this.toast("Staff transferred.");
        }
      );
    }
    if (serviceForm.id === "add-shop-staff-form") {
      event.preventDefault();
      const { id } = serviceForm.dataset;
      if (this.s.route !== "shops" || !(this.s.session?.manageShops || canManageStaff(this.s, id))) return;
      const uid = serviceForm.elements.namedItem("staffUid").value.trim();
      if (!uid) return this.toast("Enter the staff member’s PrintEase Account ID.");
      return this.action(async () => {
        const name = serviceForm.elements.namedItem("staffName")?.value || "";
        await this.backend.assignShopStaff(serviceForm.dataset.id, uid, name);
        this.closeModal();
        const shop = this.staff.panel?.shop;
        if (shop?.id === serviceForm.dataset.id) await this.staff.open(shop, this.backend);
        this.toast(this.s.staffManagementAvailable ? "Staff access added." : "Staff added. Ask them to sign in again.");
      });
    }
    if (["add-shop-form", "edit-shop-form"].includes(serviceForm.id)) {
      event.preventDefault();
      const adding = serviceForm.id === "add-shop-form";
      if (!this.canOpenShops() || !this.s.session.admin || (adding && !this.s.session.manageShops)) return;
      for (const input of serviceForm.querySelectorAll("[data-shop-field]")) {
        this.directory.readField(input);
      }
      return this.action(async () => {
        if (adding) await this.directory.add();
        else await this.directory.save(this.s.shopCatalogAvailable || this.s.mode === "demo");
        this.toast(adding ? "Printing shop added." : "Shop details saved.");
      });
    }
    if (serviceForm.id === "history-search") {
      event.preventDefault();
      return this.loadHistory();
    }
    if (["service-request-form", "service-message-form", "service-quote-form"].includes(serviceForm.id)) {
      event.preventDefault();
      if (this.s.busy) return;
      if (serviceForm.id === "service-message-form") return this.action(() => this.services.send());
      if (serviceForm.id === "service-quote-form") {
        const serviceFee = serviceForm.querySelector("#service-quote").valueAsNumber;
        const pickup = serviceForm.querySelector("#service-pickup").value;
        const pickupAt = serviceForm.querySelector("#service-pickup-at")?.value;
        const extrasFee = Number(serviceForm.querySelector("#service-extras")?.value || 0);
        if (this.services.enhanced && !pickupAt) return this.toast("Choose the pickup date and time.");
        const quoteDetails = pickupAt ? { serviceFee, extrasFee, pickupAt: Date.parse(pickupAt + "+08:00") } : null;
        const input = { quote: serviceFee + extrasFee, pickup: pickup || (quoteDetails ? "Collect and pay at the shop." : ""), quoteDetails };
        const version = Number(serviceForm.dataset.version);
        return this.action(() => this.updateService("quote", version, input));
      }
      let id;
      await this.action(async () => {
        const shopId = this.s.shopId;
        id = await this.services.submit();
        if (id) await this.enrollPickupRecipient(shopId, { kind: "serviceRequests", id });
      });
      if (id) this.go("service-detail", id);
      return;
    }
    if (event.target.id === "review-form") {
      event.preventDefault();
      if (this.s.busy) return;
      const { order, reviewAction } = this.modal ?? {};
      if (!order) return;
      const form = event.target;
      const note = form.elements.namedItem("note").value.trim();
      const quoteInput = form.elements.namedItem("quote");
      const quote = quoteInput ? Number(quoteInput.value) : null;
      if ((reviewAction === "quote" && (!Number.isSafeInteger(quote) || quote < 1 || quote > MAX_QUOTE)) ||
          (reviewAction === "correction" && !note)) {
        form.querySelector("[role=alert]").textContent = reviewAction === "quote" ? "Enter a valid price in whole pesos." : "Describe what the customer should change.";
        return;
      }
      return this.action(async () => {
        try {
          const { shopId, scopedPushAvailable } = this.s;
          const user = this.backend.auth?.currentUser;
          await this.backend.reviewOrder(order.id, reviewAction, order.review?.version ?? -1, { quote, note });
          this.closeModal();
          const savedMessage = reviewAction === "quote" ? "Final price sent for customer approval." : "Correction requested.";
          if (this.s.mode === "live") {
            try {
              const version = (order.review?.version ?? -1) + 1;
              if (!shopId || scopedPushAvailable) await shopPushRequest(user, shopId, "review/" + encodeURIComponent(order.id) + "/" + version);
            } catch { /* The saved update stays visible in Orders if push is unavailable. */ }
          }
          this.toast(savedMessage);
        } catch (error) {
          form.querySelector("[role=alert]").textContent = errorMessage(error);
        }
      });
    }
    if (event.target.id === "shop-form") {
      event.preventDefault();
      if (this.s.busy || !this.s.session?.admin) return;
      return this.action(async () => {
        const edit = structuredClone(this.s.shopEdit || this.s.settings);
        for (const key of ["name", "address", "pickupHours", "contactEmail", "facebookUrl"]) edit[key] = edit[key].trim();
        for (const key of ["bw", "color", "legalExtra"]) {
          if (String(edit.rates[key]).trim() === "") throw new Error("Enter all three print rates.");
          edit.rates[key] = Number(edit.rates[key]);
        }
        if (edit.pickupSchedule) edit.pickupSchedule.closed = edit.pickupSchedule.closed.split(",").map(date => date.trim()).join(",");
        validateShop(edit);
        await this.backend.saveSettings(edit);
        this.s.route = "account";
        this.s.shopEdit = null;
        history.replaceState(null, "", "#account");
        this.toast("Shop details saved. Existing orders keep their quoted price.");
      });
    }
    if (event.target.id !== "auth-form") return;
    event.preventDefault();
    if (this.s.busy) return;
    const form = event.target;
    const a = { ...this.s.auth, email: form.elements.email?.value ?? this.s.auth.email, password: form.elements.password?.value ?? this.s.auth.password, name: form.elements.name?.value ?? this.s.auth.name };
    this.s.auth = { ...this.s.auth, ...a, error: null };
    return this.action(async () => {
      if (!validEmail(a.email)) throw new Error("Enter a valid email address.");
      if (a.register && (a.name.trim().length < 2 || a.password.length < 8)) throw new Error("Enter your full name and a password with at least 8 characters.");
      await this.backend.email(a.email, a.password, a.register ? a.name : null);
    });
  }
  get draftKey() {
    const shop = this.s.shopId ? `-${this.s.shopId}` : "";
    return `draft-${this.s.mode}-${this.s.session?.uid || "none"}${shop}`;
  }
  async loadDraft() {
    const key = this.draftKey;
    try {
      const saved = await db.get("settings", key);
      if (saved?.value && key === this.draftKey) {
        const file = await db.get("files", key);
        if (file?.blob && key === this.draftKey && !this.s.draft.pdf) {
          validateOptions(saved.value.options);
          this.s.draft = { ...saved.value, file: file.blob };
        }
      }
    } catch {
      this.s.draftWarning = "This browser could not restore a saved draft. Choose your PDF again.";
    }
  }
  async saveDraft(includeFile = false) {
    if (!this.s.session || !this.s.draft.pdf) return true;
    const { file, ...value } = this.s.draft;
    const id = this.draftKey;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DRAFT_SAVE_MS);
    try {
      const stores = includeFile ? ["settings", "files"] : ["settings"];
      await db.transact(stores, tx => {
        tx.objectStore("settings").put({ id, value });
        if (includeFile) tx.objectStore("files").put({ id, blob: file });
      }, "readwrite", controller.signal);
      return true;
    } catch {
      if (id === this.draftKey) this.s.draftWarning = "A recovery copy could not be saved on this device. Keep this tab open until you submit.";
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async removePrintFile(index) {
    if (this.s.busy || !Number.isInteger(index) || index < 0) return;
    const draft = this.s.draft;
    if (!draft.pdf) return;
    const attachments = draft.attachments ?? [];
    if (index > attachments.length) return;
    const remaining = attachments.filter((_, i) => index !== i + 1);
    this.s.requestError = null;
    let saving;
    if (index > 0) {
      draft.attachments = remaining;
      saving = this.saveDraft();
    } else if (remaining.length) {
      const [next, ...extras] = remaining;
      this.s.draft = { ...freshDraft(), id: draft.id, revision: draft.revision, addons: draft.addons, otherAddon: draft.otherAddon,
        ...next, attachments: extras };
      saving = this.saveDraft(true);
    } else {
      saving = this.clearDraft({ ...freshDraft(), revision: draft.revision, addons: draft.addons, otherAddon: draft.otherAddon });
    }
    this.render();
    const nextButton = document.getElementById(`remove-print-file-${Math.min(index, attachments.length - 1)}`);
    (nextButton ?? document.getElementById("pdf-input"))?.focus({ preventScroll: true });
    const saved = await saving;
    if (saved === false && this.s.route === "request") this.render();
  }
  async clearDraft(next = freshDraft()) {
    const key = this.draftKey;
    this.s.draft = next;
    this.s.requestError = null;
    this.s.draftWarning = null;
    try {
      await db.transact(["settings", "files"], (tx) => {
        tx.objectStore("settings").delete(key);
        tx.objectStore("files").delete(key);
      });
    } catch {
    }
  }
  pick(file) {
    return this.pickFiles([file]);
  }
  pickFiles(files, append = false) {
    if (this.s.busy || !files.length) return;
    const draft = this.s.draft, uid = this.s.session?.uid, generation = this.generation;
    if (append && !draft.pdf) return;
    const extras = draft.attachments ?? [];
    const capacity = this.s.paperSizesAvailable ? MAX_ATTACHMENTS + 1 : 1;
    const limit = append ? capacity - 1 - extras.length : draft.pdf ? 1 : capacity;
    const controller = new AbortController();
    this.preparation = controller;
    this.s.fileReading = { position: 1, total: files.length, name: files[0].name, stage: "Reading file" };
    return this.action(async () => {
      try {
        if (files.length > limit) throw new Error(`Choose up to ${limit} ${limit === 1 ? "file" : "files"} in this selection.`);
        const { preparePrintFile } = await import("./print-file.mjs");
        const prepared = [];
        for (const [index, file] of files.entries()) {
          let stage = "Reading file";
          const onStage = value => {
            stage = value;
            this.s.fileReading = { position: index + 1, total: files.length, name: file.name, stage };
            this.render();
          };
          controller.signal.throwIfAborted();
          onStage(stage);
          const timer = setTimeout(() => {
            const hint = stage === "Reading file"
              ? "Download it to your device, then choose it again."
              : "Try opening it first, then choose it again or export a fresh copy.";
            controller.abort(new Error(`File ${index + 1} of ${files.length} took too long while ${stage.toLowerCase()}. ${hint}`));
          }, FILE_PREPARATION_MS);
          try {
            const item = await preparePrintFile(file, { signal: controller.signal, onStage });
            prepared.push({ ...item, options: { ...defaults(), pages: item.pdf.pages }, rawCopies: "1" });
          } finally {
            clearTimeout(timer);
          }
        }
        controller.signal.throwIfAborted();
        if (generation !== this.generation || uid !== this.s.session?.uid) return;
        if (append) draft.attachments = [...extras, ...prepared];
        else {
          const [first, ...rest] = prepared;
          const { selectedPages: ignored, ...oldOptions } = draft.options;
          this.s.draft = {
            ...draft, id: draft.revision ? draft.id : crypto.randomUUID(), pdf: first.pdf, file: first.file,
            attachments: [...extras, ...rest],
            options: { ...oldOptions, pages: first.pdf.pages, pageRanges: [], slidesPerSide: 1 }, rawRanges: "", rangeError: null
          };
        }
        this.s.draftWarning = null;
        this.s.fileReading = false;
        this.render();
        await this.saveDraft(!append);
      } catch (error) {
        if (controller.signal.aborted && error?.name === "AbortError") return;
        throw error;
      } finally {
        this.s.fileReading = false;
        this.preparation = null;
      }
    }, "request");
  }
  resizeImage(index, percent) {
    const draft = this.s.draft, uid = this.s.session?.uid;
    const item = index === 0 ? draft : draft.attachments?.[index - 1];
    if (!item?.file || !item.pdf || percent === (item.pdf.imagePercent ?? 100)) return;
    return this.action(async () => {
      const { resizePrintImage } = await import("./print-file.mjs");
      const resized = await resizePrintImage(item.file, item.pdf, percent);
      if (this.s.session?.uid !== uid || draft !== this.s.draft) return;
      Object.assign(item, resized);
      await this.saveDraft(index === 0);
    }, "request");
  }
  updateEstimate() {
    const d = this.s.draft, o = d.options, cost = estimate(handoutOptions(o), this.s.settings.rates);
    const files = [d, ...(d.attachments ?? [])];
    const rangesAvailable = files.length === 1;
    const valid = files.every(validFileOptions) && batchRangesValid(d);
    const set = (id, value) => {
      const node = document.getElementById(id);
      if (node) node.textContent = value;
    };
    set("summary-copies", validCopies(d) ? o.copies : "\u2014");
    set("summary-mode", o.color ? "Color" : "Black & white");
    set("summary-sides", o.duplex ? "Double-sided" : "Single-sided");
    set("summary-paper", paperLabel(o.paper));
    set("summary-scale", slidesPerSide(o) > 1 ? `${slidesPerSide(o)} slides per side` : printScaleLabel(o));
    const quoteOnly = requiresPaperQuote(o.paper) || !!d.attachments?.length || !!d.otherAddon?.trim();
    set("summary-price-label", quoteOnly ? "Pricing" : "Estimated total");
    set("mobile-price-label", quoteOnly ? "Pricing" : "Estimated total");
    set("summary-total", d.pdf && valid && !requestOutOfStock(d, this.s.settings) ? (quoteOnly ? "Shop quote" : pesos(cost.total)) : "\u2014");
    set("mobile-total", d.pdf && valid && !requestOutOfStock(d, this.s.settings) ? (quoteOnly ? "Shop quote" : pesos(cost.total)) : "\u2014");
    set("summary-formula", quoteOnly ? "The shop checks your files and sends one price for approval." : d.pdf && valid ? `${printedSides(o)} printed sides \xD7 ${o.copies} copies \xD7 ${pesos(cost.rate)} per printed side. ${cost.sheets} sheets \xB7 Payment at pickup` : "Choose a document to calculate your estimate.");
    document.querySelectorAll("[data-print-file-index]").forEach(card => {
      const file = files[Number(card.dataset.printFileIndex)];
      const updateHelp = (name, message, invalid) => {
        const help = card.querySelector(`[data-${name}-help]`);
        if (help) {
          help.textContent = message;
          help.classList.toggle("danger-text", invalid);
        }
      };
      const rangeProblem = file.rangeError || (!rangesAvailable && hasPartialRanges(file.options) ? batchRangeMessage : "");
      const range = card.querySelector('[data-print-field="ranges"]');
      range.disabled = this.s.busy || !file.pdf || (!rangesAvailable && !rangeProblem);
      range.setAttribute("aria-invalid", String(!!rangeProblem));
      updateHelp("range", rangeProblem || (rangesAvailable ? "Leave blank for all pages, or enter 1-3, 5, 8-10." : batchRangeMessage), !!rangeProblem);
      const copies = validCopies(file);
      card.querySelector('[data-print-field="copies"]').setAttribute("aria-invalid", String(!copies));
      updateHelp("copy", copies ? "Choose 1–100 copies." : "Enter a whole number from 1 to 100.", !copies);
      updateHelp("paper", file.paperError || "Enter whole millimeters from 50 to 1,000.", !!file.paperError);
      card.querySelectorAll('[data-print-field="paperWidth"],[data-print-field="paperHeight"]').forEach(input => input.setAttribute("aria-invalid", String(!!file.paperError)));
      const sides = card.querySelector("[data-printed-sides]");
      if (sides) sides.textContent = `${printedSides(file.options)} printed sides per copy`;
      const preview = card.querySelector('[data-action="draft-preview"]');
      if (preview) preview.disabled = this.s.busy || !!file.paperError || !!file.rangeError;
    });
    document.querySelectorAll('[data-action="review"]').forEach((button) => button.disabled = !d.pdf || !valid || requestOutOfStock(d, this.s.settings) || this.s.busy || (!this.s.settings.acceptingOrders && !d.revision) || !!this.s.settingsError);
  }
  review() {
    const d = this.s.draft;
    if (!d.pdf) return this.toast("Choose a file to print.");
    if (requestOutOfStock(d, this.s.settings)) return this.toast("Choose a paper size the shop can supply.");
    if (!batchRangesValid(d)) return this.toast(batchRangeMessage);
    const invalid = [d, ...(d.attachments ?? [])].find(file => !validFileOptions(file));
    if (invalid) return this.toast(invalid.paperError || invalid.rangeError || "Enter 1–100 copies for each file.");
    if ((!this.s.settings.acceptingOrders && !d.revision) || this.s.settingsError) return this.toast(this.s.settingsError || "The shop has paused new requests. Your draft is saved.");
    const quotedVersion = this.s.settings.version;
    const cost = estimate(handoutOptions(d.options), this.s.settings.rates);
    const displayTotal = requiresPaperQuote(d.options.paper) || d.attachments?.length || d.otherAddon?.trim() ? "Shop quote" : pesos(cost.total);
    const files = [d, ...(d.attachments ?? [])];
    const summary = `<div class="review-sheet review-request-files">
      ${files.map(({pdf, options}, index) => `<section>
        <header class="review-file">${icon("pdf")}<div><p class="small">File ${index + 1} of ${files.length}</p><h3 class="text-wrap" ${index === 0 ? 'tabindex="-1" autofocus' : ""}>${e(pdf.name)}</h3></div></header>
        <dl class="review-options">${[
          ["Pages to print", pageLabel(options)],
          ["Paper", paperLabel(options.paper)],
          ["Copies", options.copies],
          ["Print mode", options.color ? "Color" : "Black & white"],
          ["Sides", options.duplex ? "Double-sided" : "Single-sided"],
          slidesPerSide(options) > 1
            ? ["Slides per side", `${slidesPerSide(options)} · ${printedSides(options)} printed sides per copy`]
            : ["Page sizing", printScaleLabel(options)]
        ].map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>
      </section>`).join("")}
      <div class="review-total"><span>${displayTotal === "Shop quote" ? "Pricing" : "Estimated total"}</span><strong>${displayTotal}</strong></div>
      <p class="small">Pickup at ${e(this.s.settings.name)}. ${displayTotal === "Shop quote" ? "The shop will send one price for approval." :
        this.s.settings.ratesConfirmed ? "Pay at pickup." : "Sample estimate. The shop confirms the final price."} The shop reviews your request before assigning a queue number.</p>
    </div>`;
    const selectedAddons = addons.filter(addon => d.addons?.includes(addon.id)).map(addon => addon.label);
    if (d.otherAddon?.trim()) selectedAddons.push(d.otherAddon.trim());
    const addonSummary = selectedAddons.length ? `<p><b>Requested add-ons:</b> ${e(selectedAddons.join(", "))}</p>` : "";
    this.confirm(d.revision ? "Send the corrected request?" : "Ready to send?", "", d.revision ? "Send correction" : "Submit request", async () => {
      if (quotedVersion !== this.s.settings.version) throw new Error("Shop details or rates changed. Review your updated total.");
      await this.saveDraft();
      const transfer = this.s.transfer = new RequestTransfer(d);
      const refresh = () => {
        const section = this.root.querySelector("#request-transfer");
        if (section && this.s.transfer === transfer) section.innerHTML = requestTransferView(this.s);
      };
      const progress = (_, file) => {
        transfer.update(file);
        refresh();
      };
      refresh();
      this.root.querySelector("#request-transfer")?.scrollIntoView?.({ block: "start" });
      try {
        let request = d;
        if (files.some(file => slidesPerSide(file.options) > 1)) {
          const { prepareHandout } = await import("./handout-pdf.mjs");
          const prepared = [];
          for (const file of files) prepared.push(await prepareHandout(file));
          const [first, ...attachments] = prepared;
          request = { ...first, attachments };
        }
        if (d.revision) {
          await this.backend.reviewOrder(d.revision.id, "revise", d.revision.version, { draft: request, onProgress: progress });
        } else {
          const shopId = this.s.shopId;
          await this.backend.submit({ ...request, addons: this.s.reviewAvailable ? d.addons ?? [] : d.addons, otherAddon: d.otherAddon }, progress);
          await this.enrollPickupRecipient(shopId, { kind: "orders", id: d.id });
        }
      } catch (error) {
        transfer.fail();
        refresh();
        throw error;
      }
      if (this.s.draft !== d) return;
      this.s.transfer = null;
      await this.clearDraft();
      this.s.submitted = { id: d.revision?.id ?? d.id, revision: !!d.revision };
      this.s.route = "orders";
      history.replaceState(null, "", "#orders");
      this.toast(d.revision ? "Correction sent. The shop will review it again." : "Request submitted. Follow its progress in Orders.");
    }, summary + addonSummary);
  }
  staffReviewDialog(action) {
    const order = this.s.orders.find(item => item.id === this.s.selected);
    if (!order || !this.s.session?.admin || !this.s.reviewAvailable || order.status !== "Pending") return;
    const quote = action === "quote";
    this.openModal(`<form id="review-form" class="dialog-content stack">
      <h2>${quote ? "Set the final price" : "Request a correction"}</h2>
      <p class="small">${quote ? "Include any confirmed add-ons. The customer must approve before you can accept the request." : "Tell the customer what needs to change. They can update this same request."}</p>
      ${quote ? `<label>Final price (₱)<input name="quote" type="number" inputmode="numeric" min="1" max="${MAX_QUOTE}" required value="${order.review?.quote ?? ((requiresPaperQuote(order.options.paper) || order.attachments?.length || order.review?.otherAddon) ? "" : estimate(order.options, order.pricing).total)}"></label>` : ""}
      <label>${quote ? "Note for the customer (optional)" : "What needs to change?"}<textarea name="note" maxlength="500" rows="3" ${quote ? "" : "required"}></textarea></label>
      <p class="danger-text" role="alert"></p>
      <div class="dialog-actions"><button type="button" class="button outline" data-action="close-modal">Back</button><button class="button" type="submit">${quote ? "Send price" : "Request correction"}</button></div>
    </form>`);
    this.modal.order = order;
    this.modal.reviewAction = action;
  }
  status(next) {
    const order = this.s.orders.find((o) => o.id === this.s.selected);
    if (!order) return;
    if (next === "Ready for Pickup" && this.s.printToolsAvailable && order.printedFiles?.length !== (order.attachments?.length ?? 0) + 1) return this.toast("Mark each file printed before pickup.");
    if(next==='Completed'){
      if (this.pickup.checking) return this.toast("Checking pickup settings. Try again in a moment.");
      if (this.pickup.available) return this.openPickup("orders", order);
      if (this.s.shopId) return this.toast("Connect to load the private pickup code.");
      this.openModal(`<div class="dialog-content stack"><h2>Verify collection</h2><p class="small">Ask the customer for the six-character code shown on their request before handing over the prints.</p><label>Collection code<input id="collection-code" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Enter student’s code"></label><div class="dialog-actions"><button class="button outline" data-action="close-modal">Go back</button><button class="button" data-action="collect-confirm" data-id="${e(order.id)}" disabled>Confirm collection</button></div></div>`);return;
    }

    if (next === "Rejected") {
      this.openModal(`<div class="dialog-content"><div class="row between"><h2>Why reject this request?</h2><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div><p class="small">Tell the customer what to change before submitting again.</p><label>Reason shown to the customer<textarea id="reject-reason" maxlength="500" rows="4"></textarea></label><div class="dialog-actions"><button class="button outline" data-action="close-modal">Keep request</button><button class="button danger" data-action="reject-confirm" disabled>Confirm rejection</button></div></div>`);
      return;
    }
    this.confirm(next === "Cancelled" ? "Cancel this request?" : next === "Accepted" ? "Accept this request?" : `Mark as ${next}?`, next === "Cancelled" ? "The shop will no longer process this PDF. You can submit a new request later." : next === "Accepted" ? "Check the PDF, page count and printing preferences. A unique queue number will be assigned." : "Make sure the document is ready for the next step before confirming.", "Confirm", async () => {
      const { shopId, scopedPushAvailable, mode } = this.s;
      const user = this.backend.auth?.currentUser;
      await this.backend.transition(order.id, next);
      if (next === "Ready for Pickup" && mode !== "demo" && (!shopId || scopedPushAvailable)) {
        try {
          const result = await shopPushRequest(user, shopId, "notify/" + encodeURIComponent(order.id));
          if (result.failed || result.expired || result.invalid || result.untracked) {
            this.toast("Marked ready. " + pickupAlertMessage(result));
            return;
          }
        } catch {
          this.toast("Marked ready. Background alerts could not send. The customer can still check Orders.");
          return;
        }
      }
      this.toast(next === "Accepted" ? "Accepted. A unique queue number has been assigned." : next === "Cancelled" ? "Request cancelled." : `Order updated: ${next}.`);
    });
  }
  pickupEstimateDialog(){
    const order=this.s.orders.find(item=>item.id===this.s.selected);
    if(!this.s.session?.admin||!order||!['Pending','Accepted','Printing'].includes(order.status))return;
    const minutes=order.expectedReadyAt?Math.min(10080,Math.max(1,Math.ceil((order.expectedReadyAt-Date.now())/60000))):30;
    this.openModal(`<div class="dialog-content stack"><h2>Set pickup estimate</h2><p class="small">Give the customer a realistic ready time. You can update it if the workload changes.</p><label>Minutes from now<input id="pickup-minutes" type="number" inputmode="numeric" min="1" max="10080" value="${minutes}"><small>Choose 1 minute to 7 days.</small></label><div class="dialog-actions">${order.expectedReadyAt?`<button class="button ghost" data-action="estimate-clear" data-id="${e(order.id)}">Clear estimate</button>`:''}<button class="button outline" data-action="close-modal">Go back</button><button class="button" data-action="estimate-save" data-id="${e(order.id)}">Save estimate</button></div></div>`);
  }
  reorder(){
    const order=this.s.orders.find(item=>item.id===this.s.selected);
    if(!order||this.s.session?.admin||order.ownerId!==this.s.session?.uid||!terminal.includes(order.status)||order.documentDeletedAt)return;
    const prepare=()=>this.prepareReorder(order);
    if(this.s.draft.pdf)return this.confirm('Replace the unfinished draft?','The new draft will use this previous PDF and print options. You will review current prices before sending.','Prepare repeat order',prepare);
    return this.action(prepare);
  }
  async prepareReorder(order, correcting = false){
    const uid=this.s.session?.uid,generation=this.generation,key=this.draftKey;
    const bytes=await this.backend.bytes(order),file=new Blob([bytes],{type:'application/pdf'});file.name=order.fileName;
    const { inspectPdf } = await import('./pdf.mjs');
    const { readImageSize } = await import('./print-file.mjs');
    const pdf = { ...await inspectPdf(file), imagePercent: await readImageSize(file) };
    if(uid!==this.s.session?.uid||generation!==this.generation)return;
    const options=structuredClone(order.options);delete options.selectedPages;options.pages=pdf.pages;validateOptions(options);
    const revision = correcting ? { id: order.id, version: order.review.version, note: order.review.note } : null;
    const attachments = await Promise.all((order.attachments ?? []).map(async (item,index) => {
      const file = new Blob([await this.backend.bytes(order,index+1)],{type:"application/pdf"});
      file.name = item.fileName;
      const pdf = { ...await inspectPdf(file), imagePercent: await readImageSize(file) };
      if (pdf.pages !== item.options.pages) throw new Error("A saved PDF no longer matches its page count.");
      const options = structuredClone(item.options);
      validateOptions(options);
      return { pdf, file, options, rawCopies: String(options.copies) };
    }));
    if(uid!==this.s.session?.uid||generation!==this.generation)return;
    if (!correcting) {
      const color = defaults().color;
      options.color = color;
      for (const attachment of attachments) attachment.options.color = color;
    }
    const draft={id:correcting ? order.id : crypto.randomUUID(),revision,addons:order.review?.addons,otherAddon:order.review?.otherAddon,attachments,pdf,file,options,rawCopies:String(options.copies),rawRanges:rangeText(options.pageRanges),rangeError:null};
    this.s.draft=draft;this.s.draftWarning=null;this.s.requestError=null;
    const {file:blob,...value}=draft;
    try{await db.transact(['settings','files'],tx=>{tx.objectStore('settings').put({id:key,value});tx.objectStore('files').put({id:key,blob});});}
    catch{this.s.draftWarning='Your repeat order is ready, but a recovery copy could not be saved. Keep this tab open until you submit.';}
    this.s.route='request';history.replaceState(null,'','#request');
    this.toast(correcting ? 'Update the PDF or print options, then send your correction.' : 'Repeat draft ready. Review current prices before submitting.');
  }
  confirm(title, text, label, callback, details = "") {
    this.openModal(`<div class="dialog-content"><h2 id="dialog-title">${e(title)}</h2>${details || `<p style="white-space:pre-line">${e(text)}</p>`}<div class="dialog-actions"><button class="button outline" data-action="close-modal">Go back</button><button class="button" data-action="confirm">${e(label)}</button></div></div>`, callback);
  }
  openModal(html, callback = null, preview = false) {
    this.closeModal();
    const root = document.getElementById("modal-root");
    root.innerHTML = `<dialog aria-label="${preview ? "PDF preview" : "PrintEase dialog"}" class="${preview ? "preview-dialog" : ""}">${html}</dialog>`;
    const dialog = root.querySelector("dialog");
    this.modal = { dialog, callback, previous: document.activeElement };
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (!this.s.busy) this.closeModal();
    });
    dialog.showModal();
    (dialog.querySelector("[autofocus]") ?? dialog.querySelector("button,input,textarea,a"))?.focus();
    return dialog;
  }
  closeModal() {
    this.pdfPreview.close();
    const previous = this.modal?.previous;
    this.modal?.dialog?.close();
    this.modal = null;
    const root = document.getElementById("modal-root");
    if (root) root.innerHTML = "";
    previous?.isConnected && previous.focus({ preventScroll: true });
  }
  installHelp() {
    this.openModal(`<div class="dialog-content"><div class="row between"><h2>Add PrintEase to your phone</h2><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close")}</button></div>${installSteps()}<div class="dialog-actions"><button class="button" data-action="close-modal">Done</button></div></div>`);
  }
  previewPdf(name, load, options, adminPrint, canDownload) {
    return this.pdfPreview.open(name, load, options, adminPrint, canDownload);
  }
  async registerWorker() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    try {
      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
    } catch {
    }
  }
  close() {
    this.unbindPullRefresh();
    this.queueMedia?.removeEventListener?.("change", this.queueResize);
    this.queuePreview.close();
    this.inbox.close();
    this.services.stop();
    this.pickup.stop();
    this.history.reset();
    this.services.stopAccount?.();
    clearInterval(this.retentionTimer);
    document.removeEventListener("visibilitychange", this.deskVisibility);
    this.preparation?.abort();
    document.removeEventListener("error", this.imageError, true);
    this.backend?.close();
    this.closeModal();
    clearTimeout(this.toastTimer);
    document.removeEventListener("click", this.click);
    document.removeEventListener("input", this.input);
    document.removeEventListener("change", this.input);
    document.removeEventListener("submit", this.submit);
    window.removeEventListener("hashchange", this.hash);
    window.removeEventListener("online", this.connection);
    window.removeEventListener("offline", this.connection);
    window.removeEventListener("focus", this.focus);
  }
}
function readMode() {
  try {
    return localStorage.getItem("pe_mode") === "demo" ? "demo" : "live";
  } catch {
    return "live";
  }
}
function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
if (typeof document !== "undefined" && !globalThis.__PE_TEST__) {
  const app = new PrintEase();
  app.start().catch((error) => app.toast(errorMessage(error)));
}
export {
  PrintEase
};
