import { offeredServices } from "./service-catalog.mjs";
import { defaultShop, errorMessage, escapeHtml as e, validateShop } from "./model.mjs";
import { googleMapsUrl, SHOP_PHOTO_MB, shopMediaForm, shopPhotoUrl } from "./shop-media.mjs";
import { icon } from "./ui.mjs";
import { shopCard } from "./shop-card.mjs";
import { canManageStaff, staffManagementView } from "./staff-management.mjs";

const fields = [
  ["name", "Shop name", 100],
  ["address", "Pickup address", 300],
  ["pickupHours", "Pickup hours", 200],
  ["contactEmail", "Shop email (optional)", 254]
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
      this.editor = null;
      this.id = null;
      this.route = null;
      this.loading = false;
      this.error = null;
    }
    const route = uid && state.online && ["home", "account", "shops", "print-shop", "detail", "orders"].includes(state.route)
      ? state.route : null;
    const refresh = route && route !== this.route;
    this.route = route;
    if (refresh && !this.loading) this.load();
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
        this.loading = false;
        this.render();
      }
    }
  }

  startEditing(shop) {
    this.editor = { ...shop, mapUrl: shop.media?.mapUrl || "" };
  }

  readField(target) {
    const model = target.form?.id === "edit-shop-form" ? this.editor : this.form;
    if (!model) return;
    if (target.hasAttribute("data-shop-photo")) {
      const file = target.files?.[0];
      if (file) {
        model.photo = file;
        this.render();
      }
    } else {
      model[target.dataset.shopField] = target.value;
    }
  }

  async add() {
    const draft = this.form;
    const { uid, backend } = this;
    const profile = validateShop({ ...defaultShop(), ...profileFields(draft), version: 0 });
    const form = shopMediaForm(draft.mapUrl || "", draft.photo);
    this.id ??= crypto.randomUUID();
    const id = this.id;
    await backend.createShop(id, profile, draft.staffUid?.trim() || "");
    try {
      if (draft.mapUrl || draft.photo) await backend.saveShopMedia(id, form);
    } catch (error) {
      if (uid === this.uid && backend === this.backend) {
        this.editor = { ...profile, id, version: 1, mapUrl: draft.mapUrl, photo: draft.photo };
        this.form = {};
        this.id = null;
        await this.load();
      }
      throw new Error("The shop was added. Save its photo or location again. " + errorMessage(error));
    }
    if (uid !== this.uid || backend !== this.backend) return;
    this.form = {};
    this.id = null;
    await this.load();
  }

  async save() {
    const editor = this.editor;
    const { uid, backend } = this;
    if (!editor) return;
    const fields = profileFields(editor);
    const form = shopMediaForm(editor.mapUrl || "", editor.photo);
    await backend.editShop(editor.id, fields, editor.version);
    if (editor.photo || (editor.media?.mapUrl || "") !== (form.get("mapUrl") || "")) {
      try {
        await backend.saveShopMedia(editor.id, form);
      } catch (error) {
        throw new Error("The shop details were saved. Save its photo or location again. " + errorMessage(error));
      }
    }
    if (uid !== this.uid || backend !== this.backend) return;
    this.editor = null;
    await this.load();
  }
}

function profileFields(model) {
  return Object.fromEntries(fields.map(([name]) => [name, model[name]?.trim() || ""]));
}

export function listedShops(state, directory) {
  const selected = state.shopId || "";
  const scopedStaff = state.session?.admin && !state.session?.manageShops;
  const rows = directory.rows.filter(shop => !scopedStaff || shop.id === selected);
  const fallback = scopedStaff ? { ...state.settings, id: selected } : { ...defaultShop(), id: "" };
  const shops = rows.some(shop => shop.id === fallback.id) ? rows : [fallback, ...rows];
  return shops.map(shop => shop.id === selected && state.settings && !state.settingsError
    ? { ...shop, ...state.settings } : shop);
}

function directoryStatus(directory, disabled) {
  const loading = directory.loading ? '<p role="status">Loading shops…</p>' : "";
  const error = directory.error ? `<div class="notice error" role="alert">${e(directory.error)}</div><button class="button outline" data-action="reload-shops" ${disabled}>Try again</button>` : "";
  return loading + error;
}

function selectShopAction(state, shop, disabled) {
  if (state.session.admin) return "";
  if (shop.id === (state.shopId || "")) return '<span class="badge">Selected shop</span>';
  return `<button class="button outline" data-action="select-shop" data-id="${e(shop.id)}" aria-label="Open ${e(shop.name)}" ${disabled}>${shop.archived ? "View past orders" : "Open shop"}</button>`;
}

function shopTile(state, shop, disabled, selection = selectShopAction(state, shop, disabled)) {
  const canEdit = state.session.admin && (state.session.manageShops || shop.id === state.shopId);
  const photo = shopPhotoUrl(shop.id, shop.media);
  const mapUrl = googleMapsUrl(shop.media?.mapUrl);
  return `<article class="card shop-list-item">
    ${photo ? `<img class="shop-list-photo" src="${e(photo)}" alt="" loading="lazy" width="480" height="270">` : ""}
    <div class="shop-list-details">
      <h3>${e(shop.name)}</h3>
      <p class="small">${e(shop.address)}</p>
      <p class="small">${e(shop.pickupHours)}</p>
      <span class="availability ${shop.acceptingOrders && !shop.archived ? "" : "paused"}">${shop.archived ? "Deleted shop" : shop.acceptingOrders ? "Accepting requests" : "Requests paused"}</span>
    </div>
    <div class="shop-list-actions">
      ${mapUrl ? `<a class="button outline" href="${e(mapUrl)}" target="_blank" rel="noopener noreferrer">${icon("location")} View map</a>` : ""}
      ${canEdit && !shop.archived ? `<button class="button outline" data-action="edit-shop" data-id="${e(shop.id)}" ${disabled}>Edit details</button>` : ""}
      ${canManageStaff(state, shop.id) ? `<button class="button outline" data-action="manage-staff"
        data-id="${e(shop.id)}" ${disabled}>Manage staff</button>` :
        state.session.manageShops && (shop.id || state.nanoStaffAvailable) && !shop.archived ?
          `<button class="button outline" data-action="add-shop-staff" data-id="${e(shop.id)}" ${disabled}>Add staff</button>` : ""}
      ${state.session.manageShops && state.shopArchiveAvailable && !shop.archived ? `<button class="button outline" data-action="delete-shop" data-id="${e(shop.id)}" ${disabled}>Delete shop</button>` : ""}
      ${selection}
    </div>
  </article>`;
}

export function printRequestShops(state, directory) {
  const shops = state.shopsAvailable ? listedShops(state, directory) : [{ ...state.settings, id: state.shopId || "" }];
  return shops.filter(shop => !shop.archived);
}

export function printShopPicker(state, directory) {
  const disabled = state.busy || !state.online ? "disabled" : "";
  const selected = state.shopId || "";
  const stores = printRequestShops(state, directory);
  const tiles = stores.map(shop => {
    const blocked = state.busy || !shop.acceptingOrders || (shop.id !== selected && !state.online);
    const action = `<button type="button" class="button" data-action="request-at-shop" data-id="${e(shop.id)}"
      aria-label="Print at ${e(shop.name)}" ${blocked ? "disabled" : ""}>Print here</button>`;
    return shopTile(state, shop, disabled, action);
  });
  return `<div class="page-title"><div><h1>Choose a print shop</h1>
    <p class="muted">Send your files to the shop where you’ll pick up your prints.</p></div></div>
    <section class="stack" aria-label="Available print shops">
      ${directoryStatus(directory, disabled)}
      ${!state.online && state.shopsAvailable ? '<p class="notice">Reconnect to choose a different shop.</p>' : ""}
      ${tiles.length ? `<div class="grid shop-list">${tiles.join("")}</div>` : '<p class="muted">No shops are available right now.</p>'}
    </section>`;
}

export function homeShopList(state, directory, inbox) {
  const disabled = state.busy || !state.online ? "disabled" : "";
  const shops = listedShops(state, directory).filter(shop => !shop.archived);
  const cards = shops.map(shop => {
    const queue = inbox?.scopes.get(shop.id)?.queue ?? (shop.id === (state.shopId || "") ? state.queueStatus : null);
    const canRequest = !state.session.admin && shop.acceptingOrders && (!shop.id || state.scopedServicesAvailable) && offeredServices(shop).length;
    const service = canRequest ? `<button class="button outline" data-action="request-shop-service" data-id="${e(shop.id)}"
      aria-label="Request a service at ${e(shop.name)}" ${disabled}>Request a service</button>` : "";
    const actions = selectShopAction(state, shop, disabled) + service;
    return shopCard({ settings: shop, shopId: shop.id, shopMedia: shop.media },
      false, true, actions, state.session.admin ? undefined : queue);
  });
  return `<section class="stack home-shops" aria-labelledby="home-shops-title">
    <h2 id="home-shops-title">Print shops</h2>
    ${directoryStatus(directory, disabled)}
    ${cards.length ? `<div class="grid shop-list">${cards.join("")}</div>` : '<p class="muted">No shops are available right now.</p>'}
  </section>`;
}

function shopForm(model, disabled, edit = false) {
  const prefix = edit ? "edit-shop" : "add-shop";
  const name = edit ? "Edit shop details" : "Add a printing shop";
  const photo = edit && shopPhotoUrl(model.id, model.media);
  return `<form id="${prefix}-form" class="card form">
    <h2 tabindex="-1">${name}</h2>
    ${edit ? "" : '<p class="small">Have a staff member sign in to PrintEase first. Use their UID from Firebase Authentication → Users.</p>'}
    ${fields.map(([key, label, max]) => `<label>${label}<input id="${prefix}-${key}" data-shop-field="${key}" name="${key}" maxlength="${max}"
      value="${e(model[key] || "")}" ${key === "contactEmail" ? 'type="email"' : 'minlength="2" required'} ${disabled}></label>`).join("")}
    ${edit ? "" : `<label>Staff Firebase UID<input id="${prefix}-staffUid" data-shop-field="staffUid" name="staffUid" maxlength="128"
      value="${e(model.staffUid || "")}" autocapitalize="off" spellcheck="false" required ${disabled}></label>`}
    <label>Google Maps link<input id="${prefix}-mapUrl" type="url" data-shop-field="mapUrl" name="mapUrl" maxlength="2048"
      value="${e(model.mapUrl || "")}" placeholder="https://maps.app.goo.gl/…" ${disabled}>
      <small>In Google Maps, open the shop and tap Share → Copy link.</small></label>
    <div class="stack">
      <p><strong>Shop photo</strong></p>
      ${photo ? `<img class="shop-list-photo" src="${e(photo)}" alt="Current photo of ${e(model.name)}" width="480" height="270">` : ""}
      <input type="file" id="${prefix}-photo" accept="image/jpeg,image/png,.jpg,.jpeg,.png" data-shop-photo hidden ${disabled}>
      <button class="button outline" type="button" data-action="choose-shop-photo" data-input="${prefix}-photo" ${disabled}>${model.photo || photo ? "Replace photo" : "Choose photo"}</button>
      <small role="status">${model.photo ? e(model.photo.name) : `JPG or PNG · Up to ${SHOP_PHOTO_MB} MB`}</small>
    </div>
    <div class="row wrap"><button class="button" type="submit" ${disabled}>${edit ? "Save shop details" : "Add shop"}</button>
      ${edit ? '<button class="button outline" type="button" data-action="cancel-shop-edit">Cancel</button>' : ""}</div>
  </form>`;
}

export function directoryView(state, directory, staff) {
  const manager = state.session.manageShops;
  const stores = listedShops(state, directory);
  const active = stores.filter(shop => !shop.archived);
  const archived = stores.filter(shop => shop.archived);
  const disabled = state.busy || !state.online ? "disabled" : "";
  const renderShops = shops => shops.map(shop => shopTile(state, shop, disabled)).join("");
  return `<div class="page-title"><div><h1>${state.session.admin && !manager ? "Your shop" : "Print shops"}</h1>
    <p class="muted">${state.session.admin ? "Manage shop details shown to customers." : "Choose where to send your files and pick up your prints."}</p></div></div>
    <div class="stack">
      ${directoryStatus(directory, disabled)}
      ${staff ? staffManagementView(state, staff, active) : ""}
      ${directory.editor ? shopForm(directory.editor, disabled, true) : ""}
      ${active.length ? `<div class="grid shop-list">${renderShops(active)}</div>` : ""}
      ${archived.length ? `<section class="stack"><h2>Past shops</h2><div class="grid shop-list">${renderShops(archived)}</div></section>` : ""}
      ${manager && !directory.editor ? shopForm(directory.form, disabled) : ""}
    </div>`;
}

export function queueShopPicker(state, directory) {
  if (!state.session.manageShops || !state.shopsAvailable || state.route !== "orders") return "";
  const shops = listedShops(state, directory);
  const disabled = state.busy || !state.online ? "disabled" : "";
  const options = shops.map(shop => {
    const selected = shop.id === (state.shopId || "");
    const available = state.adminQueueAvailable || !shop.id || selected || shop.id === state.session.assignedShop;
    return `<option value="${e(shop.id || "nano")}" ${selected ? "selected" : ""} ${available ? "" : "disabled"}>
      ${e(shop.name)}${shop.archived ? " (archived)" : ""}</option>`;
  }).join("");
  return `<section class="queue-shop-picker">
    <label for="admin-queue-shop">Printing shop</label>
    <select id="admin-queue-shop" ${disabled}>${options}</select>
    ${directoryStatus(directory, disabled)}
    ${state.session.queueReadOnly ? '<p class="small">View-only queue. Assigned staff can process these requests.</p>' : ""}
    ${!state.adminQueueAvailable && shops.some(shop => shop.id && shop.id !== state.session.assignedShop)
      ? '<p class="small">Publish the latest Firestore rules to open the remaining queues.</p>' : ""}
  </section>`;
}
