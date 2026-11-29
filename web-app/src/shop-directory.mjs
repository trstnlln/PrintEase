import { defaultShop, errorMessage, escapeHtml as e } from "./model.mjs";
import { icon } from "./view.mjs";

const fields = [
  ["name", "Shop name", 100],
  ["address", "Pickup address", 300],
  ["pickupHours", "Pickup hours", 200],
  ["staffUid", "Staff Firebase UID", 128]
];

export class ShopDirectory {
  constructor(render) {
    this.render = render;
    this.rows = [];
    this.form = {};
  }

  sync(state, backend) {
    const uid = state.shopsAvailable && state.session?.uid;
    if (uid !== this.uid || backend !== this.backend) {
      this.uid = uid;
      this.backend = backend;
      this.rows = [];
      this.form = {};
      this.id = null;
      this.loaded = false;
      this.loading = false;
      this.error = null;
    }
    if (uid && state.route === "shops" && !this.loaded && !this.loading) this.load();
  }

  async load() {
    const { uid, backend } = this;
    this.loading = true;
    this.error = null;
    try {
      const rows = await backend.shops();
      if (uid === this.uid && backend === this.backend) this.rows = rows;
    } catch (error) {
      if (uid === this.uid && backend === this.backend) this.error = errorMessage(error);
    } finally {
      if (uid === this.uid && backend === this.backend) {
        this.loaded = true;
        this.loading = false;
        this.render();
      }
    }
  }

  async add() {
    const { name, address, pickupHours, staffUid } = this.form;
    const { uid, backend } = this;
    this.id ??= crypto.randomUUID();
    await backend.createShop(this.id, {
      ...defaultShop(), name: name?.trim(), address: address?.trim(), pickupHours: pickupHours?.trim(),
      acceptingOrders: true, contactEmail: "", version: 0,
      rates: { bw: 2, color: 10, legalExtra: 1 }
    }, staffUid?.trim());
    if (uid !== this.uid || backend !== this.backend) return;
    this.form = {};
    this.id = null;
    await this.load();
  }
}

export function directoryView(state, directory) {
  const manager = state.session.manageShops;
  const shops = [{ ...defaultShop(), id: "" }, ...directory.rows];
  const disabled = state.busy || !state.online ? "disabled" : "";
  return `<div class="page-title"><div><h1>Print shops</h1>
    <p class="muted">${manager ? "Add a shop near campus and assign an account to manage its print queue." : "Choose where to send your files and pick up your prints."}</p></div></div>
    <div class="stack">
      ${directory.loading ? '<p role="status">Loading shops…</p>' : ""}
      ${directory.error ? `<div class="notice error" role="alert">${e(directory.error)}</div><button class="button outline" data-action="reload-shops" ${disabled}>Try again</button>` : ""}
      ${shops.map(shop => `<section class="card stack">
        <div class="row">${icon("store")}<h2>${e(shop.name)}</h2></div>
        <p>${e(shop.address)}</p><p class="small">${e(shop.pickupHours)}</p>
        ${shop.id ? `<p class="small">${shop.acceptingOrders ? "Accepting requests" : "Requests paused"}</p>` : ""}
        ${manager ? "" : shop.id === (state.shopId || "")
          ? '<span class="badge">Selected shop</span>'
          : `<button class="button outline" data-action="select-shop" data-id="${e(shop.id)}" ${disabled}>Open shop</button>`}
      </section>`).join("")}
      ${manager ? `<form id="add-shop-form" class="card form">
        <h2>Add a printing shop</h2>
        <p class="small">Have a staff member sign in to PrintEase first. Use their UID from Firebase Authentication → Users.</p>
        ${fields.map(([name, label, length]) => `<label>${label}<input id="shop-directory-${name}" data-shop-field="${name}" name="${name}" maxlength="${length}"
          value="${e(directory.form[name] || "")}" ${name === "staffUid" ? 'autocapitalize="off" spellcheck="false"' : 'minlength="2"'} required ${disabled}></label>`).join("")}
        <p class="small">New shops use sample estimates until staff confirms their rates in Account.</p>
        <button class="button" type="submit" ${disabled}>${state.busy ? "Saving…" : "Add shop"}</button>
      </form>` : ""}
    </div>`;
}
