import { dateLabel, escapeHtml as e, errorMessage, filterOrders, pageLabel, terminal } from "./model.mjs";
import { paperLabel, printScaleLabel } from "./paper.mjs";
import { icon } from "./ui.mjs";

export const desktopQueue = "(min-width: 1100px)";

export function queueWorkspaceEnabled(s) {
  return s.route === "orders" && s.queueDesktop && s.session?.admin && !s.session.manageShops;
}

export function queueStatusCard(queue) {
  if (!queue || !Number.isInteger(queue.waiting) || !Number.isInteger(queue.printing)) return "";
  return `<section class="card queue-status-card">
    <h2>Shop queue</h2>
    <p class="queue-status-counts">${queue.waiting} waiting · ${queue.printing} printing</p>
    <p class="small">Reported ${e(dateLabel(queue.checkedAt))}. Check your request for the shop’s pickup estimate.</p>
  </section>`;
}

export function printSequenceView(orders) {
  const active = filterOrders(orders, { filter: "Active", admin: true });
  const printing = active.filter(order => order.status === "Printing");
  const waiting = active.filter(order => order.status === "Accepted");
  const entry = order => {
    const position = order.queue
      ? `Queue #${String(order.queue).padStart(3, "0")} · ${e(order.queueDay)}`
      : `Submitted ${e(dateLabel(order.createdAt))}`;
    return `<a class="queue-sequence-order" href="#detail/${encodeURIComponent(order.id)}">
      <span class="small">${position}</span><strong>${e(order.fileName)}</strong>
      <span class="small">${e(order.studentName)}</span>
    </a>`;
  };
  return `<section class="queue-sequence" aria-label="Print sequence">
    <div class="card stack">
      <h2>Printing now <span class="badge">${printing.length}</span></h2>
      ${printing.length ? printing.slice(0, 2).map(entry).join("") : '<p class="small">No requests are printing.</p>'}
      ${printing.length > 2 ? `<p class="small">${printing.length - 2} more in Printing</p>` : ""}
    </div>
    <div class="card stack">
      <h2>Next to print</h2>
      ${waiting.length ? entry(waiting[0]) : '<p class="small">No accepted requests are waiting.</p>'}
      ${waiting.length > 1 ? `<p class="small">${waiting.length - 1} more waiting</p>` : ""}
    </div>
  </section>`;
}

export function queueDocument(s) {
  if (!queueWorkspaceEnabled(s)) return null;
  const order = s.orders.find(item => item.id === s.queueSelection);
  if (!order || terminal.includes(order.status) || !filterOrders([order], { filter: s.filter, search: s.search, admin: true }).length) return null;
  const files = [order, ...(order.attachments || [])];
  const index = files[s.queueFile] ? s.queueFile : 0;
  return { order, file: files[index], index, files };
}

export function queueWorkspaceView(s) {
  const selected = queueDocument(s);
  if (!selected) return `<section class="card empty queue-workspace" aria-label="Selected request">
    <h2>Request preview</h2><p>Select a request to see its files and print settings.</p>
  </section>`;
  const { order, file, index, files } = selected;
  const options = file.options;
  const unavailable = s.busy || (!s.online && s.mode === "live") ? "disabled" : "";
  return `<section class="card stack queue-workspace" aria-labelledby="queue-workspace-title">
    <header><h2 id="queue-workspace-title" tabindex="-1">${e(file.fileName)}</h2>
      <p class="small">${e(order.studentName)} · ${e(order.status)}</p></header>
    ${files.length > 1 ? `<label>Print file<select id="queue-file" ${unavailable}>
      ${files.map((entry, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${e(entry.fileName)}</option>`).join("")}
    </select></label>` : ""}
    ${order.documentDeletedAt ? '<p class="small">The saved PDF is unavailable.</p>' : `<div id="queue-preview" class="queue-preview" aria-label="First selected page"></div>
      <div class="queue-file-actions">
        <button class="button" data-action="queue-print" disabled>${icon("printer")} Print</button>
        <button class="button outline" data-action="queue-full-preview" ${unavailable}>Full preview</button>
      </div>`}
    <dl class="queue-print-settings">
      <div><dt>Paper</dt><dd>${e(paperLabel(options.paper))}</dd></div>
      <div><dt>Selected pages</dt><dd>${e(pageLabel(options))}</dd></div>
      <div><dt>Copies</dt><dd>${options.copies}</dd></div>
      <div><dt>Print mode</dt><dd>${options.color ? "Color" : "Black & white"}</dd></div>
      <div><dt>Sides</dt><dd>${options.duplex ? "Double-sided" : "Single-sided"}</dd></div>
      <div><dt>Page sizing</dt><dd>${e(printScaleLabel(options))}</dd></div>
    </dl>
    <button class="button outline" data-action="queue-open-request" ${s.busy ? "disabled" : ""}>Open request</button>
  </section>`;
}

export class QueuePreview {
  close() {
    const item = this.current;
    this.current = null;
    item?.controller.abort();
    item?.job?.dispose();
    item?.pdf?.destroy().catch(() => {});
  }

  sync(container, key, load, options, blocked) {
    if (!container) return this.close();
    if (this.current?.key !== key) {
      this.close();
      const body = document.createElement("div");
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", "First selected PDF page");
      canvas.hidden = true;
      const status = document.createElement("p");
      status.className = "small";
      status.setAttribute("role", "status");
      status.textContent = "Loading preview…";
      body.append(canvas, status);
      const item = this.current = { key, body, canvas, status, options, controller: new AbortController() };
      this.load(item, load);
    }
    const item = this.current;
    item.printButton = container.parentElement.querySelector('[data-action="queue-print"]');
    item.blocked = blocked;
    container.replaceChildren(item.body);
    this.updateButton(item);
  }

  updateButton(item) {
    if (item.printButton) item.printButton.disabled =
      !item.ready || item.busy || item.blocked || typeof window.print !== "function";
  }

  async load(item, loadBytes) {
    try {
      const { openPdf, renderPrintPage } = await import("./pdf.mjs");
      const bytes = await loadBytes();
      const { signal } = item.controller;
      signal.throwIfAborted();
      const pdf = await openPdf(bytes);
      if (signal.aborted) {
        await pdf.destroy();
        return;
      }
      item.pdf = pdf;
      const page = item.options.pageRanges?.[0]?.start || 1;
      await renderPrintPage(pdf, page, item.canvas, item.options, { dpi: .9, signal });
      signal.throwIfAborted();
      item.canvas.hidden = false;
      item.status.textContent = `Page ${page} of ${pdf.numPages}`;
      item.ready = true;
    } catch (error) {
      if (item.controller.signal.aborted) return;
      item.status.textContent = errorMessage(error) || "Preview unavailable.";
    }
    this.updateButton(item);
  }

  async print() {
    const item = this.current;
    if (!item?.ready || item.busy || item.blocked) return;
    item.busy = true;
    this.updateButton(item);
    try {
      const { prepareBrowserPrint, printDialogSettings } = await import("./browser-print.mjs");
      if (!item.job) {
        item.job = await prepareBrowserPrint(document, item.pdf, item.options, item.controller.signal, (page, count) => {
          item.status.textContent = `Preparing side ${page} of ${count}…`;
        });
      }
      if (this.current !== item) {
        item.job.dispose();
        return;
      }
      item.status.textContent = printDialogSettings(item.options);
      if (!item.blocked) item.job.print();
    } catch {
      if (this.current === item) item.status.textContent = "Printing could not start. Try Full preview.";
    } finally {
      item.busy = false;
      this.updateButton(item);
    }
  }
}
