import { clockMinutes } from "./pickup-schedule.mjs";
import { readServiceCatalogField } from "./service-catalog-settings.mjs";
import { queueDocument, queueWorkspaceEnabled } from "./queue-workspace.mjs";
import { customPaper } from "./paper.mjs";
import { addons, MAX_OTHER_ADDON, MAX_QUOTE } from "./review.mjs";
import {
  pesos,
  errorMessage,
  MAX_BYTES,
  MAX_FILE_MB,
  validateShop,
  parsePageRanges,
  collectionCode,
} from "./model.mjs";
import { ordersList } from "./view.mjs";
import { validPickupCode } from "./pickup.mjs";
import { listedShops } from "./shop-directory.mjs";
import { inboxOrdersList } from "./orders-page.mjs";
import { canManageStaff } from "./staff-management.mjs";
import { slideLayouts } from "./handout.mjs";
import { shopPushRequest } from "./push.mjs";

export function handleInput(app, event) {
  const target = event.target;
  if (target?.dataset?.shopField || target?.hasAttribute?.("data-shop-photo")) {
    app.directory.readField(target);
    return;
  }
  if (!target || target.disabled) return;
  const id = target.id;
  if (id === "queue-file" && event.type === "change") {
    const selected = queueDocument(app.s);
    const index = Number(target.value);
    if (!selected?.files[index]) return;
    app.s.queueFile = index;
    app.saveQueueView();
    return app.render();
  }
  if (["history-id", "history-from", "history-until"].includes(id)) {
    app.history.filters[id.slice(8)] = target.value;
    app.history.cursor = null;
    const more = app.root.querySelector('[data-action="history-more"]');
    if (more) more.disabled = true;
    return;
  }
  const serviceFields = {
    "service-choice": "service",
    "service-quantity": "quantity",
    "service-details": "details",
    "service-size": "size",
    "service-sides": "sides",
  };
  if (serviceFields[id]) {
    app.services.form[serviceFields[id]] = target.value;
    app.services
      .saveDraft()
      .catch(() => app.toast("This browser could not save your draft. Keep this tab open."));
    if (id === "service-choice" || id === "service-sides") app.render();
    return;
  }
  if (["service-file", "service-file-back"].includes(id) && event.type === "change") {
    const file = target.files[0];
    if (file) {
      if (!file.size || file.size > MAX_BYTES)
        return app.toast(`Choose a PDF, JPG, or PNG up to ${MAX_FILE_MB} MB.`);
      app.services.selectDesign(file, id.endsWith("-back") ? "back" : "front");
      app.services
        .saveDraft()
        .catch(() => app.toast("This browser could not save your draft. Keep this tab open."));
      app.render();
    }
    return;
  }
  if (id === "service-message") {
    app.services.text = target.value;
    return;
  }
  if (["service-quote", "service-pickup", "service-extras", "service-pickup-at"].includes(id)) {
    app.services.quoteDraft = {
      version: app.services.request?.version,
      quote: document.getElementById("service-quote").value,
      pickup: document.getElementById("service-pickup").value,
      extras: document.getElementById("service-extras")?.value || "",
      pickupAt: document.getElementById("service-pickup-at")?.value || "",
    };
    const total = document.getElementById("service-quote-total");
    if (total)
      total.textContent =
        "Total " +
        pesos(Number(app.services.quoteDraft.quote || 0) + Number(app.services.quoteDraft.extras || 0));
    return;
  }
  if (id?.startsWith("auth-")) {
    const key = id.slice(5);
    if (["name", "email", "password"].includes(key)) app.s.auth[key] = target.value;
    return;
  }
  if (id === "order-search") {
    app.s.search = target.value;
    app.saveQueueView();
    if (queueWorkspaceEnabled(app.s)) return app.render();
    const list = document.getElementById("orders-list");
    if (list) list.innerHTML = app.hasOrdersInbox() ? inboxOrdersList(app.s, app.inbox) : ordersList(app.s);
    return;
  }
  if (id === "order-shop-filter" && event.type === "change") {
    app.inbox.shopFilter = target.value === "all" ? null : target.value === "nano" ? "" : target.value;
    app.render();
    return;
  }
  if ((id === "pdf-input" || id === "attachment-input") && event.type === "change") {
    const files = Array.from(target.files ?? []);
    if (files.length) return app.pickFiles(files, id === "attachment-input");
    return;
  }
  if (id === "collection-code") {
    const confirm = document.querySelector('[data-action="collect-confirm"]');
    if (confirm)
      confirm.disabled = app.modal?.pickupRequest
        ? !validPickupCode(target.value)
        : target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase() !== collectionCode(confirm.dataset.id);
    return;
  }
  if (id === "pickup-minutes") {
    const value = Number(target.value),
      confirm = document.querySelector('[data-action="estimate-save"]');
    if (confirm) confirm.disabled = !Number.isInteger(value) || value < 1 || value > 10080;
    return;
  }
  if (id === "reject-reason") {
    const confirm = document.querySelector('[data-action="reject-confirm"]');
    if (confirm) confirm.disabled = !target.value.trim();
    return;
  }
  if (target.dataset.catalogSetting) {
    const edit = app.serviceCatalogDraft(target.form);
    if (edit && readServiceCatalogField(target, edit)) app.render();
    return;
  }
  if (app.s.route === "settings" && target.dataset.stock) {
    const edit = (app.s.shopEdit ??= structuredClone(app.s.settings));
    const stock = (edit.paperStock ??= { available: [], out: [] });
    for (const status of ["available", "out"]) {
      stock[status] = stock[status].filter((size) => size !== target.dataset.stock);
      if (target.value === status) stock[status].push(target.dataset.stock);
    }
    return;
  }
  if (app.s.route === "settings" && target.dataset.calendar) {
    const edit = (app.s.shopEdit ??= structuredClone(app.s.settings));
    const key = target.dataset.calendar;
    if (key === "enabled") {
      edit.pickupSchedule = target.checked
        ? { days: [], open: 360, close: 1320, cutoff: null, closed: "" }
        : null;
      app.render();
    } else if (key === "day") {
      const day = Number(target.value);
      edit.pickupSchedule.days = target.checked
        ? [...new Set([...edit.pickupSchedule.days, day])].sort()
        : edit.pickupSchedule.days.filter((value) => value !== day);
    } else if (key === "closed") edit.pickupSchedule.closed = target.value;
    else edit.pickupSchedule[key] = clockMinutes(target.value);
    return;
  }
  if (app.s.route === "settings" && (target.dataset.setting || target.dataset.rate)) {
    app.s.shopEdit ??= structuredClone(app.s.settings);
    const edit = app.s.shopEdit;
    if (target.dataset.rate) edit.rates[target.dataset.rate] = target.value;
    else if (["acceptingOrders", "ratesConfirmed"].includes(target.dataset.setting))
      edit[target.dataset.setting] = target.checked;
    else
      edit[target.dataset.setting] =
        target.dataset.setting === "retentionDays" ? Number(target.value) : target.value;
    return;
  }
  if (app.s.route !== "request") return;
  const d = app.s.draft;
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
      app.render();
    } else if (field === "paperWidth" || field === "paperHeight") {
      item[field] = target.value;
      const value = customPaper(
        card.querySelector('[data-print-field="paperWidth"]').value,
        card.querySelector('[data-print-field="paperHeight"]').value,
      );
      item.paperError = value ? null : "Enter whole millimeters from 50 to 1,000.";
      if (value) item.options.paper = value;
    } else if (field === "slidesPerSide") {
      const value = Number(target.value);
      if (!slideLayouts.includes(value) || !item.pdf || item.pdf.pages < 2) return;
      item.options.slidesPerSide = value;
      app.render();
    } else if (field === "actualSize") item.options.actualSize = target.value === "actual";
    else if (field === "duplex") item.options.duplex = target.checked;
  } else if (target.id === "addon-other" && !d.revision) {
    d.otherAddon = target.value.slice(0, MAX_OTHER_ADDON);
  } else if (target.dataset.addon && !d.revision) {
    const chosen = new Set(d.addons || []);
    if (target.checked) chosen.add(target.dataset.addon);
    else chosen.delete(target.dataset.addon);
    d.addons = addons.filter((addon) => chosen.has(addon.id)).map((addon) => addon.id);
  } else return;
  app.updateEstimate();
  app.saveDraft().catch((error) => app.toast(errorMessage(error)));
}

export async function handleSubmit(app, event) {
  const serviceForm = event.target;
  if (serviceForm.hasAttribute("data-staff-transfer")) {
    event.preventDefault();
    const shop = app.staff.panel?.shop;
    const person = app.staff.panel?.rows.find((row) => row.uid === serviceForm.dataset.staffTransfer);
    if (app.s.route !== "shops" || !app.s.session?.manageShops || !shop || !person) return;
    const id = serviceForm.elements.namedItem("destination").value;
    const destination =
      id && listedShops(app.s, app.directory).find((row) => (row.id || "nano") === id && !row.archived);
    if (!destination || destination.id === shop.id) return;
    return app.confirm(
      "Transfer staff access?",
      `${person.name || "This account"} will move from ${shop.name} to ${destination.name}.`,
      "Transfer staff",
      async () => {
        await app.backend.changeStaffShop(person.uid, shop.id, destination.id);
        await app.staff.open(shop, app.backend);
        app.toast("Staff transferred.");
      },
    );
  }
  if (serviceForm.id === "add-shop-staff-form") {
    event.preventDefault();
    const { id } = serviceForm.dataset;
    if (app.s.route !== "shops" || !(app.s.session?.manageShops || canManageStaff(app.s, id))) return;
    const uid = serviceForm.elements.namedItem("staffUid").value.trim();
    if (!uid) return app.toast("Enter the staff member’s PrintEase Account ID.");
    return app.action(async () => {
      const name = serviceForm.elements.namedItem("staffName")?.value || "";
      await app.backend.assignShopStaff(serviceForm.dataset.id, uid, name);
      app.closeModal();
      const shop = app.staff.panel?.shop;
      if (shop?.id === serviceForm.dataset.id) await app.staff.open(shop, app.backend);
      app.toast(
        app.s.staffManagementAvailable ? "Staff access added." : "Staff added. Ask them to sign in again.",
      );
    });
  }
  if (["add-shop-form", "edit-shop-form"].includes(serviceForm.id)) {
    event.preventDefault();
    const adding = serviceForm.id === "add-shop-form";
    if (!app.canOpenShops() || !app.s.session.admin || (adding && !app.s.session.manageShops)) return;
    for (const input of serviceForm.querySelectorAll("[data-shop-field]")) {
      app.directory.readField(input);
    }
    return app.action(async () => {
      if (adding) await app.directory.add();
      else await app.directory.save(app.s.shopCatalogAvailable || app.s.mode === "demo");
      app.toast(adding ? "Printing shop added." : "Shop details saved.");
    });
  }
  if (serviceForm.id === "history-search") {
    event.preventDefault();
    return app.loadHistory();
  }
  if (["service-request-form", "service-message-form", "service-quote-form"].includes(serviceForm.id)) {
    event.preventDefault();
    if (app.s.busy) return;
    if (serviceForm.id === "service-message-form") return app.action(() => app.services.send());
    if (serviceForm.id === "service-quote-form") {
      const serviceFee = serviceForm.querySelector("#service-quote").valueAsNumber;
      const pickup = serviceForm.querySelector("#service-pickup").value;
      const pickupAt = serviceForm.querySelector("#service-pickup-at")?.value;
      const extrasFee = Number(serviceForm.querySelector("#service-extras")?.value || 0);
      if (app.services.enhanced && !pickupAt) return app.toast("Choose the pickup date and time.");
      const quoteDetails = pickupAt
        ? { serviceFee, extrasFee, pickupAt: Date.parse(pickupAt + "+08:00") }
        : null;
      const input = {
        quote: serviceFee + extrasFee,
        pickup: pickup || (quoteDetails ? "Collect and pay at the shop." : ""),
        quoteDetails,
      };
      const version = Number(serviceForm.dataset.version);
      return app.action(() => app.updateService("quote", version, input));
    }
    let id;
    await app.action(async () => {
      const shopId = app.s.shopId;
      id = await app.services.submit();
      if (id) await app.enrollPickupRecipient(shopId, { kind: "serviceRequests", id });
    });
    if (id) app.go("service-detail", id);
    return;
  }
  if (event.target.id === "review-form") {
    event.preventDefault();
    if (app.s.busy) return;
    const { order, reviewAction } = app.modal ?? {};
    if (!order) return;
    const form = event.target;
    const note = form.elements.namedItem("note").value.trim();
    const quoteInput = form.elements.namedItem("quote");
    const quote = quoteInput ? Number(quoteInput.value) : null;
    if (
      (reviewAction === "quote" && (!Number.isSafeInteger(quote) || quote < 1 || quote > MAX_QUOTE)) ||
      (reviewAction === "correction" && !note)
    ) {
      form.querySelector("[role=alert]").textContent =
        reviewAction === "quote"
          ? "Enter a valid price in whole pesos."
          : "Describe what the customer should change.";
      return;
    }
    return app.action(async () => {
      try {
        const { shopId, scopedPushAvailable } = app.s;
        const user = app.backend.auth?.currentUser;
        await app.backend.reviewOrder(order.id, reviewAction, order.review?.version ?? -1, { quote, note });
        app.closeModal();
        const savedMessage =
          reviewAction === "quote" ? "Final price sent for customer approval." : "Correction requested.";
        if (app.s.mode === "live") {
          try {
            const version = (order.review?.version ?? -1) + 1;
            if (!shopId || scopedPushAvailable)
              await shopPushRequest(user, shopId, "review/" + encodeURIComponent(order.id) + "/" + version);
          } catch {
            /* The saved update stays visible in Orders if push is unavailable. */
          }
        }
        app.toast(savedMessage);
      } catch (error) {
        form.querySelector("[role=alert]").textContent = errorMessage(error);
      }
    });
  }
  if (event.target.id === "shop-form") {
    event.preventDefault();
    if (app.s.busy || !app.s.session?.admin) return;
    return app.action(async () => {
      const edit = structuredClone(app.s.shopEdit || app.s.settings);
      for (const key of ["name", "address", "pickupHours", "contactEmail", "facebookUrl"])
        edit[key] = edit[key].trim();
      for (const key of ["bw", "color", "legalExtra"]) {
        if (String(edit.rates[key]).trim() === "") throw new Error("Enter all three print rates.");
        edit.rates[key] = Number(edit.rates[key]);
      }
      if (edit.pickupSchedule)
        edit.pickupSchedule.closed = edit.pickupSchedule.closed
          .split(",")
          .map((date) => date.trim())
          .join(",");
      validateShop(edit);
      await app.backend.saveSettings(edit);
      app.s.route = "account";
      app.s.shopEdit = null;
      history.replaceState(null, "", "#account");
      app.toast("Shop details saved. Existing orders keep their quoted price.");
    });
  }
  if (event.target.id !== "auth-form") return;
  event.preventDefault();
  if (app.s.busy) return;
  const form = event.target;
  const a = {
    ...app.s.auth,
    email: form.elements.email?.value ?? app.s.auth.email,
    password: form.elements.password?.value ?? app.s.auth.password,
    name: form.elements.name?.value ?? app.s.auth.name,
  };
  app.s.auth = { ...app.s.auth, ...a, error: null };
  return app.action(async () => {
    if (!validEmail(a.email)) throw new Error("Enter a valid email address.");
    if (a.register && (a.name.trim().length < 2 || a.password.length < 8))
      throw new Error("Enter your full name and a password with at least 8 characters.");
    await app.backend.email(a.email, a.password, a.register ? a.name : null);
  });
}

export function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
