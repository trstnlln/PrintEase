import { shopPath } from "./shop-scope.mjs";
import { doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import * as storage from "./db.mjs";
import { escapeHtml as e, pesos } from "./model.mjs";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ready = (kind, status) => status === (kind === "orders" ? "Ready for Pickup" : "Ready for pickup");
const keyFor = (kind, id, record, shopId = "") => ["pickup", ...shopPath(shopId, kind, id, record)].join("/");
const privateCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), n => alphabet[n & 31]).join("");
export const normalizePickupCode = value => value.toUpperCase().replace(/[\s-]/g, "");
export const validPickupCode = value => /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(normalizePickupCode(value));
const validPaidAmount = value => Number.isSafeInteger(value) && value > 0 && value <= 200000000;
const amountAtPickup = (kind, request) => kind === "orders" ? request.review?.quote ?? request.estimatedCost : request.quote;
const completed = (kind, request, time, serviceTime) => kind === "orders"
  ? { status: "Completed", note: "", updatedAt: time, completedAt: time }
  : { status: "Completed", version: request.version + 1, updatedAt: serviceTime };

export class PickupDesk {
  constructor(refresh) {
    this.refresh = refresh;
    this.available = false;
    this.stop = () => {};
  }

  sync(state, backend, service) {
    this.backend = backend;
    this.shopId = state.shopId;
    const session = state.session;
    const local = state.mode === "demo";
    const account = session ? [local, state.shopId, session.uid, session.admin, state.online].join("/") : "";
    if (account !== this.account) {
      this.account = account;
      this.available = local && !!session;
      this.checking = !!session && !local && state.online;
      if (session && !local) {
        try { this.available = localStorage.getItem("pickup-v1") === "on"; } catch {}
      }
      if (!local && session && state.online) {
        getDocFromServer(doc(backend.db, "capabilities", "pickup-v1")).then(() => {
          if (this.account === account) {
            this.available = true;
            this.checking = false;
            try { localStorage.setItem("pickup-v1", "on"); } catch {}
            this.refresh();
          }
        }, error => {
          if (this.account === account) {
            this.checking = false;
            if (error.code === "permission-denied") {
              this.available = false;
              try { localStorage.removeItem("pickup-v1"); } catch {}
            }
            this.refresh();
          }
        });
      }
    }
    const kind = state.route === "service-detail" ? "serviceRequests" : "orders";
    const request = state.route === "service-detail" ? service?.request :
      state.route === "detail" ? state.orders.find(order => order.id === state.selected) : null;
    const active = session && !session.manageShops && this.available && request && (ready(kind, request.status) || request.status === "Completed");
    const detail = active ? [account, kind, request.id, request.status].join("/") : "";
    this.session = session;
    this.request = request;
    this.local = local;
    this.kind = kind;
    if (detail === this.detail) return;
    this.detail = detail;
    this.stop();
    this.stop = () => {};
    this.code = "";
    this.payment = null;
    this.paymentLoading = active && request.status === "Completed";
    this.error = "";
    if (!active) return;
    const update = fn => value => {
      if (this.detail !== detail) return;
      fn(value);
      this.refresh();
    };
    const failed = update(() => { this.paymentLoading = false; this.error = "Pickup details could not load. Check your connection."; });
    if (request.status === "Completed") {
      const showPayment = update(record => { this.paymentLoading = false; this.payment = record; });
      if (local) storage.get("settings", keyFor(kind, request.id, "payment")).then(showPayment, failed);
      else this.stop = onSnapshot(this.ref(kind, request.id, "payment"), snap => showPayment(snap.data()), failed);
    }
    if (!session.admin && ready(kind, request.status)) {
      this.loadCode(kind, request.id, session.uid, local, state.online).then(update(code => { this.code = code; }), failed);
    }
  }

  ref(kind, id, record) {
    return doc(this.backend.db, ...shopPath(this.shopId, kind, id, "pickup", record));
  }

  async loadCode(kind, id, uid, local, online) {
    if (local) return storage.transact(["settings"], async tx => {
      const store = tx.objectStore("settings");
      const key = keyFor(kind, id, "secret");
      const record = await storage.request(store.get(key));
      if (record) return record.code;
      const code = privateCode();
      await storage.request(store.put({ id: key, code }));
      return code;
    });
    const cached = keyFor(kind, id, "secret/" + uid, this.shopId);
    if (!online) {
      const record = await storage.get("settings", cached);
      if (record) return record.code;
      throw new Error("Connect to the internet to load the pickup code.");
    }
    const ref = this.ref(kind, id, "secret");
    const code = await runTransaction(this.backend.db, async tx => {
      const record = (await tx.get(ref)).data();
      if (record) return record.code;
      const code = privateCode();
      tx.set(ref, { code });
      return code;
    });
    await storage.put("settings", { id: cached, code }).catch(() => {});
    return code;
  }

  async verify(kind, request, input, refreshDemo) {
    if (!this.session?.admin || this.session.manageShops || !request || !ready(kind, request.status)) {
      throw new Error("Open the latest pickup details and try again.");
    }
    const code = normalizePickupCode(input);
    if (!validPickupCode(code)) throw new Error("Enter the eight-character code shown on the customer's request.");
    const { id } = request;
    const staffId = this.session.uid;
    const check = current => {
      if (!ready(kind, current?.status) || (kind !== "orders" && current.version !== request.version)) {
        throw new Error("This request changed. Open the latest pickup details.");
      }
      const amount = amountAtPickup(kind, current);
      if (!validPaidAmount(amount)) throw new Error("This request has no valid total to record at pickup.");
      return amount;
    };
    if (this.local) {
      await storage.transact(["orders", "settings"], async tx => {
        const settings = tx.objectStore("settings");
        const rows = tx.objectStore(kind === "orders" ? "orders" : "settings");
        const secret = await storage.request(settings.get(keyFor(kind, id, "secret")));
        if (secret?.code !== code) throw new Error("The pickup code did not match.");
        const current = await storage.request(rows.get(id));
        const amount = check(current), now = Date.now();
        await storage.request(settings.add({ id: keyFor(kind, id, "payment"), amount, paidAt: now, staffId }));
        await storage.request(rows.put({ ...current, ...completed(kind, current, now, now) }));
      });
      await refreshDemo();
      return;
    }
    const db = this.backend.db;
    const target = doc(db, ...shopPath(this.shopId, kind, id));
    const proof = this.ref(kind, id, "proof");
    const payment = this.ref(kind, id, "payment");
    try {
      await runTransaction(db, async tx => {
        const current = (await tx.get(target)).data();
        const amount = check(current);
        tx.set(proof, { code, verifiedAt: serverTimestamp(), staffId });
        tx.set(payment, { amount, paidAt: serverTimestamp(), staffId });
        tx.update(target, completed(kind, current, Date.now(), serverTimestamp()));
      });
    } catch (err) {
      if (err.code === "permission-denied") throw new Error("Pickup could not be verified. Ask the customer for the current code and confirm the request is still ready.");
      throw err;
    }
  }
}

const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export function pickupCard(desk, state) {
  const r = desk.request;
  if (!state.session || !desk.available || !r) return "";
  if (!state.session.admin && ready(desk.kind, r.status)) {
    return `<section class="card stack pickup-detail-card"><h2>Your pickup code</h2>
      ${desk.code ? `<strong class="pickup-secret">${e(desk.code)}</strong><p>Show this code to staff when you collect your request.</p>`
        : `<p role="status">${e(desk.error || "Loading your pickup code…")}</p>
        ${desk.error ? '<button class="button outline" data-action="pickup-retry">Retry</button>' : ""}`}</section>`;
  }
  if (r.status !== "Completed") return "";
  const payment = desk.payment;
  const time = payment?.paidAt?.toMillis?.() ?? payment?.paidAt;
  return `<section class="card stack pickup-detail-card"><h2>Counter payment</h2>
    ${payment ? `<p class="badge">Paid at pickup</p><p>${pesos(payment.amount)}${time ? " · " + e(date.format(time)) : ""}</p>`
      : `<p role="status">${e(desk.error || (desk.paymentLoading ? "Checking payment…" : "No payment record for this pickup."))}</p>`}</section>`;
}
