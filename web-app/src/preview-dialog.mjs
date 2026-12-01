import { escapeHtml as e, errorMessage } from "./model.mjs";
import { paperLabel, printScaleLabel } from "./paper.mjs";
import { mountPreviewPages } from "./pdf-preview.mjs";
import { icon } from "./view.mjs";

export class PreviewDialog {
  constructor(openDialog, isAdmin) {
    this.openDialog = openDialog;
    this.isAdmin = isAdmin;
    this.current = null;
    this.dialog = null;
  }

  close() {
    const preview = this.current;
    this.current = null;
    this.dialog = null;
    if (!preview) return;
    preview.pages?.dispose();
    preview.printController?.abort();
    preview.printJob?.dispose();
    preview.doc?.destroy().catch(() => {});
    if (preview.url) URL.revokeObjectURL(preview.url);
  }

  toggleLayout() {
    if (!this.current?.doc) return;
    this.current.layout = !this.current.layout;
    return this.showPages();
  }

  toggleFit(button) {
    const preview = this.current;
    if (!preview?.pages) return;
    const area = this.dialog.querySelector("#preview-pages");
    const fitWidth = area.dataset.fit !== "width";
    area.dataset.fit = fitWidth ? "width" : "page";
    button.textContent = fitWidth ? "Fit page" : "Fit width";
    preview.pages.jump(preview.page);
  }

  async print(button) {
    const preview = this.current;
    if (!preview?.doc || !preview.canPrint || !this.isAdmin() || preview.printController) return;
    const status = this.dialog.querySelector("#print-job-status");
    try {
      if (preview.printJob) {
        preview.printJob.print();
        return;
      }
      const controller = new AbortController();
      preview.printController = controller;
      button.disabled = true;
      button.textContent = "Preparing…";
      const { prepareBrowserPrint } = await import("./browser-print.mjs");
      const job = await prepareBrowserPrint(document, preview.doc, preview.options, controller.signal,
        (page, count) => { status.textContent = `Preparing side ${page} of ${count}…`; });
      if (this.current !== preview || !this.isAdmin()) {
        job.dispose();
        return;
      }
      preview.printJob = job;
      const { copies, color, duplex } = preview.options;
      status.textContent = `Set ${copies} ${copies === 1 ? "copy" : "copies"} · ${color ? "Color" : "Black & white"} · ${duplex ? "Double-sided" : "Single-sided"} in the print dialog.`;
      button.textContent = "Open print dialog";
      job.print();
    } catch {
      if (this.current === preview) {
        status.textContent = "Print preview is unavailable. Use Download PDF to print from your PDF viewer.";
        button.textContent = preview.printJob ? "Open print dialog" : "Print";
      }
    } finally {
      if (this.current === preview) {
        preview.printController = null;
        button.disabled = false;
      }
    }
  }
  async open(name, load, options, adminPrint = false, canDownload = true) {
    const canPrint = !!options && adminPrint && typeof window.print === "function";
    const downloadName = /\.pdf$/i.test(name) ? name : name + ".pdf";
    const printSettings = options
      ? `${e(paperLabel(options.paper))} · ${options.copies} ${options.copies === 1 ? "copy" : "copies"} · ${options.color ? "Color" : "Black & white"} · ${options.duplex ? "Double-sided" : "Single-sided"}`
      : "";
    const actions = canDownload ? `<div class="preview-file-actions">
      ${canPrint ? `<button class="button" type="button" data-action="preview-print" disabled>${icon("printer")}Print</button>` : ""}
      <a id="pdf-download" class="button outline hidden" download="${e(downloadName)}">${icon("download")} Download PDF</a></div>` : "";
    this.dialog = this.openDialog(`<div class="preview-shell">
      <header class="preview-head">
        <div class="grow"><h2>${e(name)}</h2>
          ${options ? `<p class="small preview-print-settings">${printSettings} · ${e(printScaleLabel(options))}</p>` : ""}
        </div>
        <button type="button" class="icon-button" data-action="close-modal" aria-label="Close PDF">${icon("close")}</button>
      </header>
      <div class="preview-toolbar">
        <div class="preview-view-actions">
          ${options ? `<button type="button" class="button outline" data-action="preview-layout" disabled>View original PDF</button>` : ""}
          <button type="button" class="button outline" data-action="preview-fit" disabled>Fit width</button>
        </div>
        ${actions}
      </div>
      <div class="preview-pages" id="preview-pages" role="region" aria-label="Scrollable PDF pages" tabindex="0"><div class="spinner" role="status" aria-label="Loading PDF"></div></div>
      <footer class="preview-footer">
        <div class="preview-pager">
          <button type="button" class="button outline" data-action="preview-prev" disabled>Previous</button>
          <span id="page-label" class="small" role="status">Loading…</span>
          <button type="button" class="button outline" data-action="preview-next" disabled>Next</button>
        </div>
        ${options ? `<div class="preview-notes">
          <p class="small" id="preview-margins">Dashed lines show estimated printer margins.</p>
          <p class="small danger-text" id="preview-clipped" role="status" hidden></p>
          ${canPrint ? `<p class="small" id="print-job-status" role="status"></p>` : ""}
        </div>` : ""}
      </footer>
    </div>`);
    const current = { doc: null, page: options?.pageRanges?.[0]?.start ?? 1, url: null, pages: null, options, layout: !!options, canPrint, printJob: null, printController: null };
    this.current = current;
    try {
      const bytes = await load();
      if (this.current !== current) return;
      const a = this.dialog.querySelector("#pdf-download");
      if (a) {
        current.url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        a.href = current.url;
        a.classList.remove("hidden");
      }
      const { openPdf } = await import("./pdf.mjs");
      const doc = await openPdf(bytes);
      if (this.current !== current) {
        await doc.destroy();
        return;
      }
      current.doc = doc;
      const print = this.dialog.querySelector('[data-action="preview-print"]');
      if (print) print.disabled = false;
      await this.showPages();
    } catch (error) {
      if (this.current === current) {
        this.dialog.querySelector("#preview-pages").innerHTML = `<div class="card stack"><h3>PDF preview unavailable</h3><p>${e(errorMessage(error))}</p><button class="button outline" data-action="close-modal">Close and try again</button></div>`;
      }
    }
  }
  async showPages() {
    const p = this.current;
    if (!p?.doc) return;
    const { renderPage, renderPrintPage } = await import("./pdf.mjs");
    if (this.current !== p) return;
    const area = this.dialog.querySelector("#preview-pages");
    const label = this.dialog.querySelector("#page-label");
    const note = this.dialog.querySelector("#preview-clipped");
    const margins = this.dialog.querySelector("#preview-margins");
    const toggle = this.dialog.querySelector('[data-action="preview-layout"]');
    const previous = this.dialog.querySelector('[data-action="preview-prev"]');
    const next = this.dialog.querySelector('[data-action="preview-next"]');
    const layout = p.layout;
    if (toggle) {
      toggle.disabled = false;
      toggle.textContent = layout ? "View original PDF" : "View print layout";
      margins.hidden = !layout;
    }
    p.pages?.dispose();
    p.pages = mountPreviewPages(area, {
      pages: p.doc.numPages,
      initialPage: p.page,
      renderPage: async (page, canvas) => {
        if (layout) return renderPrintPage(p.doc, page, canvas, p.options);
        await renderPage(p.doc, page, canvas);
        return false;
      },
      onPage: (page, clipped) => {
        p.page = page;
        label.textContent = `${page} / ${p.doc.numPages}`;
        previous.disabled = page <= 1;
        next.disabled = page >= p.doc.numPages;
        if (note) {
          note.hidden = !clipped;
          note.textContent = clipped ? "Actual size may cut off content. Use Fit to paper to keep the whole page." : "";
        }
      }
    });
    this.dialog.querySelector('[data-action="preview-fit"]').disabled = false;
  }
  changePage(delta) {
    const p = this.current;
    p?.pages?.jump(p.page + delta);
  }
}
