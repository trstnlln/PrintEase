import { collection, doc, getDocsFromServer, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { millis, saveRead, scopedKey, threadKey, watchActivity, watchReads } from "./order-activity.mjs";
import { defaultShop, timeout, validateOptions } from "./model.mjs";
import { shopPath } from "./shop-scope.mjs";

export function statusAlert(order) {
  if (order.status === "Ready for Pickup") return { label: "Ready for pickup", key: "ready" };
  if (order.status === "Pending" && ["quoted", "correction"].includes(order.review?.stage)) {
    return {
      label: order.review.stage === "quoted" ? "Price to approve" : "Changes requested",
      key: order.review.stage + "-" + order.review.version
    };
  }
  return null;
}

const statusKey = (shopId, orderId, alert) => scopedKey(shopId, threadKey("status-" + alert.key, orderId));

export class OrdersInbox {
  constructor(render, notify = () => {}) {
    this.render = render;
    this.notify = notify;
    this.scopes = new Map();
    this.reads = new Map();
    this.saving = new Set();
    this.shopFilter = null;
  }

  sync(state, backend, directory) {
    const available = state.mode === "live" && state.shopsAvailable && state.session && !state.session.admin && backend?.db;
    const uid = available ? state.session.uid : null;
    if (uid !== this.uid || backend !== this.backend) {
      this.stopReads?.();
      this.stopReads = null;
      for (const entry of this.scopes.values()) entry.stop();
      this.scopes.clear();
      this.reads.clear();
      this.saving = new Set();
      this.shopFilter = null;
      this.uid = uid;
      this.backend = backend;
    }
    if (!uid) return;
    const shopId = state.shopId || "";
    const db = backend.db;
    const names = new Map([["", defaultShop().name]]);
    names.set(shopId, state.settings?.name || names.get(shopId) || "Selected print shop");
    for (const shop of directory.rows) names.set(shop.id, shop.name);
    this.names = names;
    if (!this.stopReads) {
      this.stopReads = watchReads(db, uid, rows => {
        if (this.uid !== uid || this.backend !== backend) return;
        for (const row of rows) this.remember(row.id, millis(row.seenAt));
        this.render();
      }, () => {});
    }
    for (const [id, entry] of this.scopes) {
      if (!names.has(id) || entry.alerts !== !!state.shopAlertsAvailable) {
        entry.stop();
        this.scopes.delete(id);
      }
    }
    for (const id of names.keys()) {
      if (!this.scopes.has(id)) this.watchShop(db, id, state.session, !!state.shopAlertsAvailable);
    }
  }

  watchShop(db, shopId, session, alerts) {
    const entry = { orders: [], activity: new Map(), queue: null, loading: true, alerts };
    this.scopes.set(shopId, entry);
    const update = fn => snapshot => {
      if (this.scopes.get(shopId) !== entry) return;
      fn(snapshot);
      this.render();
    };
    const orders = collection(db, ...shopPath(shopId, "orders"));
    const own = query(orders, where("ownerId", "==", session.uid), orderBy("createdAt", "desc"), limit(500));
    entry.orderQuery = own;
    entry.readOrders = update(snapshot => {
      entry.revision = (entry.revision || 0) + 1;
      entry.orders = snapshot.docs.flatMap(row => {
        const order = row.data();
        try { validateOptions(order.options); } catch { return []; }
        return [{ ...order, id: row.id }];
      });
      entry.loading = false;
      entry.error = false;
      entry.limited = snapshot.size === 500;
      entry.cached = snapshot.metadata.fromCache;
    });
    const stops = [
      onSnapshot(own, { includeMetadataChanges: true }, entry.readOrders,
        update(() => { entry.loading = false; entry.error = true; })),
      onSnapshot(doc(db, ...shopPath(shopId, "queueStatus", "current")),
        update(snapshot => { entry.queue = snapshot.data() ?? null; }), () => {})
    ];
    if (!shopId || alerts) {
      stops.push(watchActivity(db, shopId, session, update(rows => this.receiveShopActivity(shopId, entry, rows)), () => {}));
    }
    entry.stop = () => stops.forEach(stop => stop());
  }

  receiveShopActivity(shopId, entry, rows) {
    const activity = new Map(rows.map(row => [threadKey(row.kind, row.id), millis(row.shopAt)]));
    const incoming = entry.threadActivity && rows.find(row => {
      const key = threadKey(row.kind, row.id);
      const time = activity.get(key);
      return time > Math.max(entry.threadActivity.get(key) || 0, this.reads.get(scopedKey(shopId, key)) || 0);
    });
    entry.threadActivity = activity;
    entry.activity = new Map(rows.filter(row => row.kind === "orders").map(row => [row.id, millis(row.shopAt)]));
    if (incoming) this.notify(shopId, incoming);
  }

  remember(key, time) {
    if (time > (this.reads.get(key) || 0)) this.reads.set(key, time);
  }

  async refresh() {
    const results = await Promise.allSettled([...this.scopes.values()].map(async entry => {
      const revision = entry.revision;
      const snapshot = await timeout(getDocsFromServer(entry.orderQuery), 10000);
      if (entry.revision === revision) entry.readOrders(snapshot);
    }));
    if (results.some(result => result.status === "rejected")) {
      throw new Error("Some orders could not refresh. Check your connection and try again.");
    }
  }

  retry() {
    for (const [id, entry] of this.scopes) {
      if (!entry.error) continue;
      entry.stop();
      this.scopes.delete(id);
    }
  }

  close() {
    this.sync({ mode: null }, null, null);
  }

  rows(state) {
    const selected = state.shopId || "";
    const orders = Array.from(this.scopes).flatMap(([id, entry]) => entry.orders.map(order => [id, order]));
    const key = (id, order) => JSON.stringify([id, order.id]);
    const rows = new Map(orders.map(([id, order]) => [key(id, order), [id, order]]));
    // Include the selected shop's live order and any orders loaded via date search.
    for (const order of state.orders) rows.set(key(selected, order), [selected, order]);
    return Array.from(rows.values(), ([shopId, order]) => {
      const stateAlert = statusAlert(order);
      const messageTime = this.scopes.get(shopId)?.activity.get(order.id) || 0;
      const messageSeen = this.reads.get(scopedKey(shopId, threadKey("orders", order.id))) || 0;
      return {
        order, shopId, shopName: this.names?.get(shopId) || state.settings.name,
        newMessage: messageTime > messageSeen,
        statusUnread: !!stateAlert && !this.reads.has(statusKey(shopId, order.id, stateAlert)),
        stateAlert
      };
    });
  }

  acknowledge(state) {
    if (!this.uid || !state.online || state.route !== "detail" || document.visibilityState === "hidden") return;
    const order = state.orders.find(row => row.id === state.selected);
    const alert = order && statusAlert(order);
    if (!alert) return;
    const key = statusKey(state.shopId, order.id, alert);
    if (this.reads.has(key) || this.saving.has(key)) return;
    const { backend, uid, saving } = this;
    saving.add(key);
    saveRead(backend.db, uid, key).then(() => {
      if (this.saving === saving) {
        this.remember(key, Date.now());
        this.render();
      }
    }, () => {}).finally(() => saving.delete(key));
  }
}
