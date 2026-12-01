import { validEmail } from "./form-actions.mjs";
import { customServiceIds } from "./service-catalog.mjs";
import { queueDocument } from "./queue-workspace.mjs";
import { pesos, escapeHtml as e, errorMessage, collectionCode } from "./model.mjs";
import { servicesAvailable } from "./service-desk.mjs";
import { listedShops, printRequestShops } from "./shop-directory.mjs";
import { canManageStaff } from "./staff-management.mjs";
import { handoutName, slidesPerSide } from "./handout.mjs";
import {
  pushState,
  enablePush,
  disablePush,
  pushRequest,
  shopPushRequest,
  pickupAlertMessage,
} from "./push.mjs";

export async function handleClick(app, event) {
  if (app.s.busy && event.target.closest?.('a[href^="#"]')) {
    event.preventDefault();
    return;
  }
  const node = event.target.closest?.("[data-action]");
  if (!node || node.disabled) return;
  const action = node.dataset.action;
  event.preventDefault();
  if (app.s.busy && !["close-modal", "cancel-preparation"].includes(action)) return;
  switch (action) {
    case "open-shops":
      return app.go("shops");
    case "copy-account-id":
      if (!app.s.session) return;
      try {
        await navigator.clipboard.writeText(app.s.session.uid);
        app.toast("Account ID copied.");
      } catch {
        app.toast("Select the Account ID to copy it.");
      }
      return;
    case "reload-shops":
      if (app.canOpenShops() && !app.directory.loading) return app.directory.load();
      return;
    case "reload-orders":
      if (app.hasOrdersInbox()) return app.refreshScreen();
      return;
    case "manage-staff": {
      if (app.s.route !== "shops" || !canManageStaff(app.s, node.dataset.id)) return;
      const shop = listedShops(app.s, app.directory).find((row) => row.id === node.dataset.id);
      if (shop) return app.openStaff(shop);
      return;
    }
    case "close-staff": {
      const id = app.staff.panel?.shop.id;
      app.staff.close();
      app.render();
      [...app.root.querySelectorAll('[data-action="manage-staff"]')]
        .find((button) => button.dataset.id === id)
        ?.focus();
      return;
    }
    case "remove-staff": {
      const shop = app.staff.panel?.shop;
      const person = app.staff.panel?.rows.find((row) => row.uid === node.dataset.id);
      if (
        app.s.route !== "shops" ||
        !shop ||
        !person ||
        person.uid === app.s.session?.uid ||
        !canManageStaff(app.s, shop.id)
      )
        return;
      return app.confirm(
        "Remove shop access?",
        `${person.name || "This account"} will lose staff access to ${shop.name}.`,
        "Remove access",
        async () => {
          await app.backend.changeStaffShop(person.uid, shop.id);
          await app.staff.open(shop, app.backend);
          app.toast("Staff access removed.");
        },
      );
    }
    case "add-shop-staff": {
      if (app.s.route !== "shops" || !(app.s.session?.manageShops || canManageStaff(app.s, node.dataset.id)))
        return;
      const shop = listedShops(app.s, app.directory).find((row) => row.id === node.dataset.id);
      if (!shop || shop.archived || (!shop.id && !app.s.nanoStaffAvailable)) return;
      return app.openModal(
        /* HTML */ `<form id="add-shop-staff-form" class="dialog-content stack" data-id="${e(shop.id)}">
          <h2>Add staff to ${e(shop.name)}</h2>
          <p>Ask the staff member to sign in and copy the ID from their Account page.</p>
          <label
            >PrintEase Account ID<input
              name="staffUid"
              maxlength="128"
              autocapitalize="off"
              spellcheck="false"
              required
          /></label>
          ${canManageStaff(app.s, shop.id)
            ? '<label>Staff name (optional)<input name="staffName" maxlength="100"></label>'
            : ""}
          <div class="dialog-actions">
            <button class="button outline" type="button" data-action="close-modal">Cancel</button
            ><button class="button" type="submit">Add staff</button>
          </div>
        </form>`,
      );
    }
    case "edit-shop": {
      if (app.s.route !== "shops" || !app.s.session?.admin) return;
      const shop = listedShops(app.s, app.directory).find((row) => row.id === node.dataset.id);
      if (!shop || shop.archived) return;
      app.directory.startEditing(shop);
      app.render();
      document.querySelector("#edit-shop-form h2")?.focus();
      return;
    }
    case "cancel-shop-edit":
      app.directory.editor = null;
      return app.render();
    case "add-custom-service":
    case "remove-custom-service": {
      const edit = app.serviceCatalogDraft(node.form);
      if (!edit) return;
      const custom = (edit.customServices ??= {});
      if (action === "add-custom-service") {
        const id = customServiceIds.find((slot) => !Object.hasOwn(custom, slot));
        if (!id) return;
        custom[id] = { name: "", price: 0 };
        app.render();
        app.root.querySelector(`[data-catalog-setting="custom-name"][data-service-id="${id}"]`)?.focus();
      } else if (customServiceIds.includes(node.dataset.id)) {
        delete custom[node.dataset.id];
        app.render();
        app.root.querySelector('[data-action="add-custom-service"]')?.focus();
      }
      return;
    }
    case "choose-shop-photo":
      document.getElementById(node.dataset.input)?.click();
      return;
    case "delete-shop": {
      if (app.s.route !== "shops" || !app.s.session?.manageShops || !app.s.shopArchiveAvailable) return;
      const shop = listedShops(app.s, app.directory).find((row) => row.id === node.dataset.id);
      if (!shop || shop.archived) return;
      app.confirm(
        `Delete ${shop.name}?`,
        "This shop will be removed from Home and stop receiving new print requests. Existing orders and files stay available.",
        "Delete shop",
        async () => {
          await app.backend.archiveShop(shop.id);
          await app.directory.load();
          app.toast("Printing shop deleted.");
        },
      );
      return;
    }
    case "select-shop":
    case "request-at-shop":
    case "request-shop-service": {
      const printing = action === "request-at-shop";
      if (
        !app.s.session ||
        app.s.session.admin ||
        (printing ? app.s.route !== "print-shop" : !app.canOpenShops())
      )
        return;
      const shopId = node.dataset.id || "";
      const uid = app.s.session.uid;
      const service = action === "request-shop-service";
      const route = printing ? "request" : service ? "service-new" : "home";
      if (service || printing) {
        const shops = printing ? printRequestShops(app.s, app.directory) : listedShops(app.s, app.directory);
        const shop = shops.find((row) => row.id === shopId);
        if (!shop?.acceptingOrders || shop.archived || (service && !servicesAvailable({ ...app.s, shopId })))
          return;
        if (shopId === (app.s.shopId || "")) return app.go(route);
      }
      const selected = await app.action(async () => {
        if (app.s.draft.pdf && !(await app.saveDraft(true)))
          throw new Error("Finish or discard your draft before switching shops.");
        await app.backend.selectShop(shopId);
        return app.s.session?.uid === uid && (app.s.shopId || "") === shopId;
      });
      if (selected) {
        if (printing && !app.s.settings.acceptingOrders)
          return app.toast("This shop has paused requests. Choose another shop.");
        app.go(route);
      }
      return;
    }
    case "service-pick-file":
      document.getElementById(node.dataset.side === "back" ? "service-file-back" : "service-file")?.click();
      return;
    case "service-discard-draft":
      return app.confirm(
        "Discard this draft?",
        "This clears the service details and attachments saved on this device.",
        "Discard draft",
        () => app.services.discardDraft(),
      );
    case "service-remove-file":
      app.services.selectDesign(null, node.dataset.side);
      app.services
        .saveDraft()
        .catch(() => app.toast("This browser could not save your draft. Keep this tab open."));
      app.render();
      document
        .getElementById(node.dataset.side === "back" ? "service-file-picker-back" : "service-file-picker")
        ?.focus({ preventScroll: true });
      return;
    case "service-preview-draft": {
      const file = node.dataset.side === "back" ? app.services.backFile : app.services.file;
      if (file)
        return app.previewPdf(
          file.name,
          async () => {
            const { file: pdf } = await app.services.prepareDesign(file);
            return new Uint8Array(await pdf.arrayBuffer());
          },
          undefined,
          false,
          false,
        );
      return;
    }
    case "service-preview": {
      const side = node.dataset.side;
      const design = side === "back" ? app.services.request?.designBack : app.services.request?.design;
      if (design) return app.previewPdf(design.fileName, () => app.services.designBytes(side));
      return;
    }
    case "service-download":
      return app.action(() => app.services.download(node.dataset.side));
    case "service-update": {
      const next = node.dataset.next;
      if (next === "progress" && app.services.request?.status === "Ready for pickup") {
        if (app.pickup.checking) return app.toast("Checking pickup settings. Try again in a moment.");
        if (app.pickup.available) return app.openPickup("serviceRequests", app.services.request);
      }
      const version = Number(node.dataset.version);
      const update = () => app.updateService(next, version);
      if (next === "Cancelled")
        return app.confirm(
          "Cancel this service request?",
          "The shop will see that you cancelled.",
          "Cancel request",
          update,
        );
      return app.action(update);
    }
    case "cancel-preparation":
      app.preparation?.abort();
      return;
    case "push-enable": {
      const pending = enablePush(app.backend.auth?.currentUser);
      const uid = app.s.session?.uid;
      app.s.push = { ...app.s.push, enabling: true, message: null };
      return app.action(async () => {
        try {
          const state = await pending;
          if (app.s.session?.uid === uid) {
            app.s.push = { ...state, message: "Alerts enabled on this device." };
            await Promise.all(app.syncPickupRecipients());
          }
        } catch (error) {
          if (app.s.session?.uid === uid) {
            app.s.push = { ...app.s.push, enabling: false, error: true, message: errorMessage(error) };
          }
        }
      }, "push");
    }
    case "push-disable":
      return app.action(async () => {
        await disablePush(app.backend.auth?.currentUser);
        app.s.push = { ...(await pushState(app.s.session.uid)), message: "Alerts are off on this device." };
      });
    case "push-notify":
      if (app.s.shopId && !app.s.scopedPushAvailable) return;
      return app.action(async () => {
        const result = await shopPushRequest(
          app.backend.auth?.currentUser,
          app.s.shopId,
          "notify/" + encodeURIComponent(node.dataset.id),
        );
        app.toast(pickupAlertMessage(result));
      });
    case "push-test":
      return app.action(async () => {
        const result = await pushRequest(app.backend.auth?.currentUser, "test");
        app.s.push.message = result.sent
          ? "Test alert sent. Check your notifications."
          : result.failed
            ? "The notification service could not send the test. Keep Orders open for updates."
            : "Turn off alerts here, then enable them again to reconnect this device.";
      });
    case "google":
      return app.action(() => app.backend.google());
    case "toggle-auth":
      app.s.auth.error = null;
      app.s.auth.register = !app.s.auth.register;
      app.s.auth.password = "";
      return app.render();
    case "toggle-password":
      app.s.auth.visible = !app.s.auth.visible;
      return app.render();
    case "reset-password":
      return app.action(async () => {
        if (!validEmail(app.s.auth.email))
          throw new Error("Enter your email above, then tap Reset password.");
        await app.backend.reset(app.s.auth.email);
        app.toast("If an account exists, a reset email will arrive shortly.");
      });
    case "use-demo":
      return app.action(() => app.setBackend("demo"));
    case "use-live":
      return app.action(() => app.setBackend("live"));
    case "demo-student":
      return app.action(() => app.backend.login(false));
    case "demo-admin":
      return app.action(() => app.backend.login(true));
    case "switch-role":
      return app.action(() => app.backend.login(!app.s.session.admin));
    case "shop-settings":
      return app.go("settings");
    case "account-back":
      return app.go("account");
    case "new-request":
      if (app.s.session && !app.s.session.admin) return app.go("print-shop");
      return;
    case "continue-request":
      if (app.s.session && !app.s.session.admin && app.s.draft.pdf) return app.go("request");
      return;
    case "back":
      return app.go(app.s.detailBack === "history" ? "history" : "orders");
    case "order":
      return app.openOrder(node.dataset.id, node.dataset.shopId);
    case "queue-open-request": {
      const selected = queueDocument(app.s);
      if (selected) return app.go("detail", selected.order.id);
      return;
    }
    case "queue-full-preview": {
      const selected = queueDocument(app.s);
      if (selected && !selected.order.documentDeletedAt) {
        const { order, file, index } = selected;
        return app.previewPdf(file.fileName, () => app.backend.bytes(order, index), file.options, true);
      }
      return;
    }
    case "queue-print":
      if (queueDocument(app.s)) return app.queuePreview.print();
      return;
    case "filter":
      app.s.filter = node.dataset.filter;
      app.saveQueueView();
      return app.render();
    case "refresh":
      return app.action(() => app.backend.refresh());
    case "sign-out":
      return app.confirm(
        "Sign out of PrintEase?",
        "Your submitted orders stay saved. The unfinished draft on this device will be removed.",
        "Sign out",
        async () => {
          if (app.s.mode !== "demo") await disablePush(app.backend.auth?.currentUser).catch(() => {});
          await app.clearDraft();
          await app.backend.signOut();
          app.s.route = "home";
          history.replaceState(null, "", "#home");
        },
      );
    case "discard":
      return app.confirm(
        "Discard this draft?",
        "The selected PDF and print preferences will be removed from this browser.",
        "Discard",
        async () => {
          await app.clearDraft();
          app.s.route = "home";
          history.replaceState(null, "", "#home");
        },
      );
    case "review":
      return app.review();
    case "confirm": {
      const callback = app.modal?.callback;
      app.closeModal();
      return app.action(callback);
    }
    case "final-quote":
    case "request-correction":
      return app.staffReviewDialog(action === "final-quote" ? "quote" : "correction");
    case "approve-quote":
    case "decline-quote": {
      const order = app.s.orders.find((item) => item.id === app.s.selected);
      if (order?.review?.stage !== "quoted") return;
      const approve = action === "approve-quote";
      const title = approve ? "Approve this price?" : "Decline this quote?";
      const detail = approve
        ? `Pay ${pesos(order.review.quote)} when you collect your prints. The shop can accept the request after approval.`
        : "The shop can send another price. Printing stays on hold.";
      return app.confirm(title, detail, approve ? "Approve price" : "Decline price", async () => {
        await app.backend.reviewOrder(order.id, approve ? "approve" : "decline", order.review.version);
        app.toast(approve ? "Price approved. The shop can now accept your request." : "Quote declined.");
      });
    }
    case "edit-correction": {
      const order = app.s.orders.find((item) => item.id === app.s.selected);
      if (order?.review?.stage !== "correction") return;
      const revision = app.s.draft.revision;
      if (revision?.id === order.id && revision.version === order.review.version) return app.go("request");
      const prepare = () => app.prepareReorder(order, true);
      if (app.s.draft.pdf)
        return app.confirm(
          "Replace your draft?",
          "The corrected request will use this draft slot.",
          "Edit request",
          prepare,
        );
      return app.action(prepare);
    }
    case "cleanup-pdf": {
      const id = app.s.selected;
      return app.confirm(
        "Remove the stored PDF?",
        "This removes the document and any earlier versions for this request. Your order history stays available.",
        "Remove PDF",
        async () => {
          const removed = await app.backend.cleanupPdf(id);
          app.toast(
            removed
              ? "PDF removed. The order history is still saved."
              : "More PDF versions remain. Run cleanup again.",
          );
        },
      );
    }
    case "remove-print-file":
      return app.removePrintFile(Number(node.dataset.index));
    case "resize-image": {
      const index = Number(node.dataset.index);
      const input = document.getElementById("image-size-" + index);
      const percent = Number(input?.value);
      return app.resizeImage(index, percent);
    }
    case "download-print-file": {
      const order = app.s.orders.find((item) => item.id === app.s.selected);
      if (!order || !app.s.session?.admin) return;
      const index = Number(node.dataset.index);
      const file = index === 0 ? order : order.attachments?.[index - 1];
      if (!file) return;
      return app.action(async () => {
        const bytes = await app.backend.bytes(order, index);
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
      const order = app.s.orders.find((item) => item.id === app.s.selected);
      if (!order) return;
      const index = Number(node.dataset.index);
      return app.action(() => app.backend.markPrinted(order.id, index, !order.printedFiles?.includes(index)));
    }
    case "attachment-preview": {
      const order = app.s.orders.find((item) => item.id === app.s.selected);
      const position = Number(node.dataset.index);
      const attachment = order?.attachments?.[position - 1];
      if (!attachment) return;
      return app.previewPdf(
        attachment.fileName,
        () => app.backend.bytes(order, position),
        attachment.options,
        app.s.session?.admin,
      );
    }
    case "estimate":
      return app.pickupEstimateDialog();
    case "estimate-save": {
      const minutes = Number(document.getElementById("pickup-minutes")?.value),
        id = node.dataset.id;
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) return;
      app.closeModal();
      return app.action(async () => {
        await app.backend.setPickupTime(id, Date.now() + minutes * 60000);
        app.toast("Pickup estimate saved. The customer can see it.");
      });
    }
    case "estimate-clear": {
      const id = node.dataset.id;
      app.closeModal();
      return app.action(async () => {
        await app.backend.setPickupTime(id, null);
        app.toast("Pickup estimate cleared.");
      });
    }
    case "pickup-retry":
      app.pickup.detail = null;
      return app.render();
    case "history-more":
      return app.loadHistory(true);
    case "messages-more":
      return app.action(async () => {
        const previous = app.root.querySelector(".service-messages");
        const height = previous?.scrollHeight ?? 0;
        const position = previous?.scrollTop ?? 0;
        await app.services.loadOlderMessages();
        window.requestAnimationFrame(() => {
          const thread = app.root.querySelector(".service-messages");
          if (thread) thread.scrollTop = position + thread.scrollHeight - height;
        });
      });
    case "collect-confirm": {
      const id = node.dataset.id,
        code = document.getElementById("collection-code")?.value || "";
      const modern = app.modal?.pickupRequest;
      if (modern)
        return app.action(async () => {
          await app.pickup.verify(modern.kind, modern.request, code, async () => {
            if (modern.kind === "orders") {
              await app.backend.refresh();
              app.backend.channel?.postMessage("update");
            } else await app.services.reloadDemo();
          });
          app.closeModal();
          app.toast("Collection verified. Payment recorded at pickup.");
        });
      if (code.replace(/[^A-Za-z0-9]/g, "").toUpperCase() !== collectionCode(id)) return;
      app.closeModal();
      return app.action(async () => {
        await app.backend.transition(id, "Completed");
        app.toast("Collection verified. The request is complete.");
      });
    }
    case "reorder":
      return app.reorder();
    case "status":
      return app.status(node.dataset.status);
    case "reject-confirm": {
      const note = document.getElementById("reject-reason")?.value.trim();
      if (!note) return;
      const id = app.s.selected;
      app.closeModal();
      return app.action(async () => {
        await app.backend.transition(id, "Rejected", note);
        app.toast("Request rejected. The customer can see your reason.");
      });
    }
    case "draft-preview": {
      const index = Number(node.dataset.index);
      const item = index === 0 ? app.s.draft : app.s.draft.attachments?.[index - 1];
      if (!item?.pdf || item.paperError || item.rangeError) return;
      const perSide = slidesPerSide(item.options);
      if (perSide > 1) {
        return app.previewPdf(handoutName(item.pdf.name, perSide), async () => {
          const { prepareHandout } = await import("./handout-pdf.mjs");
          return new Uint8Array(await (await prepareHandout(item)).file.arrayBuffer());
        });
      }
      return app.previewPdf(
        item.pdf.name,
        async () => new Uint8Array(await item.file.arrayBuffer()),
        item.options,
      );
    }
    case "order-preview": {
      const order = app.s.orders.find((o) => o.id === app.s.selected);
      if (order)
        return app.previewPdf(
          order.fileName,
          () => app.backend.bytes(order),
          order.options,
          app.s.session?.admin,
        );
      return;
    }
    case "preview-print":
      return app.pdfPreview.print(node);
    case "preview-layout":
      return app.pdfPreview.toggleLayout();
    case "preview-fit":
      return app.pdfPreview.toggleFit(node);
    case "preview-prev":
      return app.pdfPreview.changePage(-1);
    case "preview-next":
      return app.pdfPreview.changePage(1);
    case "close-modal":
      return app.closeModal();
    case "install":
      return app.installHelp();
  }
}
