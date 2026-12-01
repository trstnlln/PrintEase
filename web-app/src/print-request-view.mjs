import { button, icon } from "./ui.mjs";
import { currentTransfer, requestTransferView } from "./request-transfer.mjs";
import { handoutOptions, printedSides, slideLayouts, slidesPerSide } from "./handout.mjs";
import { printFileTypes } from "./print-file.mjs";
import {
  MAX_ATTACHMENTS,
  batchRangeMessage,
  batchRangesValid,
  requestOutOfStock,
  hasPartialRanges,
  validCopies,
  validFileOptions,
} from "./attachment.mjs";
import { nextPickupWindow } from "./pickup-schedule.mjs";
import {
  standardPapers,
  quotedPapers,
  customDimensions,
  requiresPaperQuote,
  paperLabel,
  paperStock,
  stockLabels,
  printScaleLabel,
} from "./paper.mjs";
import { addons, MAX_OTHER_ADDON } from "./review.mjs";
import { MAX_FILE_MB, escapeHtml as e, pesos, estimate, defaultShop, rangeText } from "./model.mjs";
import { queueStatusCard } from "./queue-workspace.mjs";

function pickupWindowCard(shop) {
  const next = nextPickupWindow(shop.pickupSchedule);
  if (!next) return "";
  return /* HTML */ `<div class="pickup-estimate">
    <span class="estimate-symbol">${icon("clock")}</span>
    <div>
      <b>Next pickup window</b>
      <p>${e(next.window)}</p>
      <p class="small">
        ${next.cutoff ? `Same-day request cutoff ${e(next.cutoff)}. ` : ""}Philippine time. The shop confirms
        when your order is ready.
      </p>
    </div>
  </div>`;
}

export function requestView(s) {
  const submitLabel = s.busy
    ? "Please wait…"
    : currentTransfer(s)?.phase === "failed"
      ? "Review and retry"
      : "Review request";
  const d = s.draft,
    o = d.options,
    shop = s.settings || defaultShop(),
    valid = validCopies(d);
  const cost = estimate(handoutOptions(o), shop.rates);
  const allowed =
    (shop.acceptingOrders || d.revision) &&
    !s.settingsError &&
    [d, ...(d.attachments ?? [])].every(validFileOptions) &&
    batchRangesValid(d) &&
    !requestOutOfStock(d, shop);
  const quoteOnly = requiresPaperQuote(o.paper) || !!d.attachments?.length || !!d.otherAddon?.trim();
  const priceText = d.pdf && valid && allowed ? (quoteOnly ? "Shop quote" : pesos(cost.total)) : "—";
  return /* HTML */ `<div class="page-title">
      <div>
        <button class="text-action" data-action="back">${icon("back")} Back to orders</button>
        <h1>${d.revision ? "Correct your request" : "New print request"}</h1>
        ${s.shopsAvailable
          ? `<p class="small">Send to <strong>${e(s.settings.name)}</strong></p><button class="text-action" data-action="new-request">Change print shop</button>`
          : ""}
        <p class="muted">
          ${d.revision
            ? e(d.revision.note)
            : "Add your files, choose how they print, and review your request."}
        </p>
      </div>
    </div>
    ${queueStatusCard(s.queueStatus)}${pickupWindowCard(shop)}${s.requestError
      ? `<div class="notice error request-error" role="alert">${icon("info")}<span>${e(s.requestError)}</span></div>`
      : ""}${s.draftWarning
      ? `<div class="notice draft-warning" role="status">${icon("info")}<span>${e(s.draftWarning)}</span></div>`
      : ""}
    <div id="request-transfer" aria-live="polite">${requestTransferView(s)}</div>
    <div class="request-layout">
      <div>
        ${printFilesPicker(s)}${printOptions(s)}${s.reviewAvailable && !d.revision
          ? addonPicker(d, s.busy, s.customAddonsAvailable)
          : ""}${d.pdf ? button("Discard this draft", "discard", { cls: "ghost", disabled: s.busy }) : ""}
      </div>
      <aside class="card estimate stack" aria-label="Order estimate">
        <div><h2>Print summary</h2></div>
        <div>
          ${d.attachments?.length
            ? /* HTML */ `<div class="price-line">
                  <span>Files</span><b>${1 + d.attachments.length} selected</b>
                </div>
                <p class="small">Check each file’s settings before sending.</p>`
            : /* HTML */ `<div class="price-line">
                  <span>Document</span><b>${d.pdf ? `${d.pdf.pages} pages` : "Not selected"}</b>
                </div>
                <div class="price-line">
                  <span>Paper</span><b id="summary-paper">${e(paperLabel(o.paper))}</b>
                </div>
                <div class="price-line">
                  <span>Copies</span><b id="summary-copies">${valid ? o.copies : "\u2014"}</b>
                </div>
                <div class="price-line">
                  <span>Print mode</span><b id="summary-mode">${o.color ? "Color" : "Black & white"}</b>
                </div>
                <div class="price-line">
                  <span>Sides</span><b id="summary-sides">${o.duplex ? "Double-sided" : "Single-sided"}</b>
                </div>
                <div class="price-line">
                  <span>Page sizing</span
                  ><b id="summary-scale"
                    >${slidesPerSide(o) > 1 ? `${slidesPerSide(o)} slides per side` : printScaleLabel(o)}</b
                  >
                </div>`}
          <hr />
          <div class="small" id="summary-price-label">${quoteOnly ? "Pricing" : "Estimated total"}</div>
          <div class="total" id="summary-total">${priceText}</div>
          <small id="summary-formula"
            >${quoteOnly
              ? "The shop checks your files and sends one price for approval."
              : d.pdf && valid
                ? `${printedSides(o)} printed sides \xD7 ${o.copies} copies \xD7 ${pesos(cost.rate)} per printed side<br>${cost.sheets} sheets \xB7 Payment at pickup`
                : "Choose a document to calculate your estimate."}</small
          >
        </div>
        <div class="notice" style="margin:0">
          ${icon("info")}<span
            >${quoteOnly
              ? "The shop will quote the full request after reviewing your files and paper choices."
              : (shop.ratesConfirmed
                  ? "Shop-confirmed rates."
                  : "Sample estimate. The shop confirms the final price.") +
                " Duplex uses fewer sheets. The per-side charge stays the same."}</span
          >
        </div>
        ${!shop.acceptingOrders || s.settingsError
          ? `<div class="notice error">${icon("info")}<span>${e(s.settingsError || "The shop has paused new requests. Your draft is saved.")}</span></div>`
          : ""}
        <div class="desktop-submit">
          ${button(submitLabel, "review", {
            cls: "full",
            icon: "right",
            disabled: !d.pdf || !valid || !allowed || s.busy,
          })}
        </div>
      </aside>
    </div>
    <div class="mobile-submit">
      <div class="row">
        <div style="min-width:94px">
          <div class="small" id="mobile-price-label">${quoteOnly ? "Pricing" : "Estimated total"}</div>
          <strong id="mobile-total">${priceText}</strong>
        </div>
        ${button(submitLabel, "review", { icon: "right", disabled: !d.pdf || !valid || !allowed || s.busy })}
      </div>
    </div>`;
}
function printFilesPicker(s) {
  const draft = s.draft,
    pdf = draft.pdf;
  const count = (pdf ? 1 : 0) + (draft.attachments?.length ?? 0);
  const capacity = s.paperSizesAvailable ? MAX_ATTACHMENTS + 1 : 1;
  const disabled = s.busy ? "disabled" : "";
  const reading = s.fileReading;
  return /* HTML */ `<section class="step">
    <h2 class="step-head">Print files</h2>
    <div class="card upload ${pdf ? "selected" : ""}">
      ${reading
        ? `<div role="status">
        <p class="file-status">${e(reading.stage)} · File ${reading.position} of ${reading.total}</p>
        <p class="small text-wrap">${e(reading.name)}</p>
      </div>${button("Cancel preparation", "cancel-preparation", { cls: "outline" })}`
        : pdf
          ? '<p class="file-status" role="status">File ready to preview.</p>'
          : ""}
      <span class="upload-icon">${icon(pdf ? "pdf" : "upload", "big")}</span>
      <h3>${pdf ? e(pdf.name) : "Add documents or images"}</h3>
      <p class="small">
        ${pdf
          ? `${pdf.pages} pages · ${Math.ceil(pdf.bytes / 1024)} KB${pdf.sourceKind ? " · " + e(pdf.sourceKind) + " converted to PDF" : ""}`
          : `PDF, JPG, or PNG · Up to ${MAX_FILE_MB} MB per file${capacity > 1 ? " · Up to three files" : ""}`}
      </p>
      <div class="file-picker-actions">
        <label class="button outline file-choose"
          >${icon("plus")}${pdf ? "Replace first file" : capacity > 1 ? "Choose files" : "Choose a file"}
          <input
            id="pdf-input"
            type="file"
            accept="${printFileTypes}"
            aria-label="${pdf ? "Replace first file" : "Choose print files"}"
            ${!pdf && capacity > 1 ? "multiple" : ""}
            ${disabled}
        /></label>
        ${pdf && count < capacity
          ? `<label class="button outline file-choose">${icon("plus")}Add files
          <input id="attachment-input" type="file" accept="${printFileTypes}" multiple aria-label="Add print files" ${disabled}></label>`
          : ""}
      </div>
      ${pdf && capacity > 1 ? `<p class="small">${count} of ${capacity} files selected</p>` : ""}
      ${pdf
        ? ""
        : '<p class="file-help small">Export Word, PowerPoint, or Excel as PDF before uploading.</p>'}
    </div>
  </section>`;
}

function fileOptionsHeading(pdf, position, count, remove = "") {
  return `<header class="file-options-heading">
    <div><p class="small">File ${position} of ${count}</p><h3 id="print-file-${position}" class="text-wrap">${e(pdf.name)}</h3></div>
    ${remove}
  </header>`;
}

function printOptions(s) {
  const files = [s.draft, ...(s.draft.attachments ?? [])];
  return `<section class="step">
    <h2 class="step-head" id="print-options-title">Print options</h2>
    ${files.map((item, index) => printOptionsCard(s, item, index, files.length)).join("")}
  </section>`;
}

const firstFileFields = {
  ranges: "page-ranges",
  paper: "paper-size",
  paperWidth: "paper-width",
  paperHeight: "paper-height",
  copies: "copies",
  actualSize: "scale",
  slidesPerSide: "slides-per-side",
  duplex: "duplex",
};

function printOptionsCard(s, item, index, count) {
  const { pdf, options } = item;
  const disabled = s.busy ? "disabled" : "";
  const id = (key) => (index === 0 ? firstFileFields[key] : `file-${index - 1}-${key}`);
  const field = (key) => `id="${id(key)}" data-print-field="${key}" ${disabled}`;
  const rangeUnavailable = count > 1;
  const rangeConflict = rangeUnavailable && hasPartialRanges(options);
  const rangeError = item.rangeError || (rangeConflict ? batchRangeMessage : "");
  const remove = pdf
    ? /* HTML */ `<button
        type="button"
        class="icon-button file-remove"
        id="remove-print-file-${index}"
        data-action="remove-print-file"
        data-index="${index}"
        aria-label="Remove ${e(pdf.name)}"
        title="Remove file"
        ${disabled}
      >
        ${icon("close")}
      </button>`
    : "";
  const valid = validCopies(item);
  return /* HTML */ `<div
    class="card options-grid file-options"
    data-print-file-index="${index}"
    role="group"
    aria-labelledby="${pdf ? `print-file-${index + 1}` : "print-options-title"}"
  >
    ${pdf ? fileOptionsHeading(pdf, index + 1, count, remove) : ""}
    <label
      >Pages to print<input
        ${field("ranges")}
        inputmode="text"
        maxlength="120"
        placeholder="All pages"
        value="${e(item.rawRanges ?? rangeText(options.pageRanges))}"
        aria-describedby="${index === 0 ? "range-help" : id("ranges") + "-help"}"
        aria-invalid="${!!rangeError}"
        ${!pdf || (rangeUnavailable && !rangeError) ? "disabled" : ""}
      />
      <small
        id="${index === 0 ? "range-help" : id("ranges") + "-help"}"
        data-range-help
        class="${rangeError ? "danger-text" : ""}"
      >
        ${e(
          rangeError ||
            (rangeUnavailable ? batchRangeMessage : "Leave blank for all pages, or enter 1-3, 5, 8-10."),
        )}
      </small></label
    >
    ${paperPicker(s, item, field, id)} ${layoutControl(s, item, index, field)}
    <label
      >Number of copies<input
        ${field("copies")}
        type="number"
        inputmode="numeric"
        min="1"
        max="100"
        step="1"
        value="${e(item.rawCopies ?? options.copies)}"
        aria-describedby="${id("copies")}-help"
        aria-invalid="${!valid}"
      />
      <small id="${id("copies")}-help" data-copy-help class="${valid ? "" : "danger-text"}"
        >${valid ? "Choose 1–100 copies." : "Enter a whole number from 1 to 100."}</small
      ></label
    >
    <hr />
    <label class="switch-row"
      ><span>Double-sided<small>Use both sides to save paper</small></span
      ><input ${field("duplex")} type="checkbox" ${options.duplex ? "checked" : ""}
    /></label>
  </div>`;
}

function paperPicker(s, item, field, id) {
  const current = item.options.paper;
  const size = customDimensions(current);
  const options = (list) => list.map((paper) => paperOption(paper, current, s)).join("");
  return /* HTML */ `<div class="paper-picker stack">
    <label for="${id("paper")}">Paper size</label>
    <select ${field("paper")}>
      <optgroup label="Standard sizes">${options(standardPapers)}</optgroup>
      ${s.paperSizesAvailable || requiresPaperQuote(current)
        ? `<optgroup label="Special sizes · Quote required">
        ${options(quotedPapers)}${paperOption("Custom", size ? "Custom" : current, s)}
      </optgroup>`
        : ""}
    </select>
    ${size
      ? /* HTML */ `<div class="paper-dimensions">
            <label
              >Width (mm)<input
                ${field("paperWidth")}
                type="number"
                inputmode="numeric"
                min="50"
                max="1000"
                step="1"
                value="${e(item.paperWidth ?? size[0])}"
                aria-describedby="${id("paper")}-dimension-help"
                aria-invalid="${!!item.paperError}"
            /></label>
            <label
              >Height (mm)<input
                ${field("paperHeight")}
                type="number"
                inputmode="numeric"
                min="50"
                max="1000"
                step="1"
                value="${e(item.paperHeight ?? size[1])}"
                aria-describedby="${id("paper")}-dimension-help"
                aria-invalid="${!!item.paperError}"
            /></label>
          </div>
          <small
            id="${id("paper")}-dimension-help"
            data-paper-help
            class="${item.paperError ? "danger-text" : ""}"
            >${e(item.paperError || "Enter whole millimeters from 50 to 1,000.")}</small
          >`
      : ""}
    ${stockNote(s, current)}
    ${s.paperSizesAvailable && !size ? "<small>Choose Custom size to set the width and height.</small>" : ""}
    ${requiresPaperQuote(current) ? '<p class="small">The shop will confirm the final price.</p>' : ""}
  </div>`;
}

function paperOption(paper, current, s) {
  const state = paperStock(s.settings, paper);
  const label = paper === "Custom" ? "Custom size" : paper;
  const stock = s.printToolsAvailable && state !== "ask" ? " · " + stockLabels[state] : "";
  return `<option value="${paper}" ${paper === current ? "selected" : ""}
    ${state === "out" && paper !== current ? "disabled" : ""}>${label}${stock}</option>`;
}

function stockNote(s, paper) {
  if (!s.printToolsAvailable) return "";
  const state = paperStock(s.settings, paper);
  return /* HTML */ `<p class="paper-stock ${state === "out" ? "danger-text" : "small"}">
    ${state === "out" ? "Out of stock. Choose another paper size." : stockLabels[state]}
  </p>`;
}

function scaleOptions(options) {
  return `<option value="fit" ${options.actualSize ? "" : "selected"}>Fit to paper</option>
    <option value="actual" ${options.actualSize ? "selected" : ""}>Actual size</option>`;
}

function imageSizeEditor(pdf, index, busy) {
  if (!pdf) return "";
  if (!pdf.imagePercent && !pdf.sourceKind) {
    return '<p class="small image-size-note"><strong>Image size (%)</strong><br>Available for JPG or PNG uploads.</p>';
  }
  return `<div class="image-size-editor">
    <label>Image size (%)<input id="image-size-${index}" type="number" inputmode="numeric" min="1" max="100" step="1"
      value="${pdf.imagePercent ?? 100}" aria-describedby="image-size-help-${index}" ${busy ? "disabled" : ""}></label>
    <button class="button outline" data-action="resize-image" data-index="${index}" ${busy ? "disabled" : ""}>Apply size</button>
    <small id="image-size-help-${index}">Enter 1–100%. For example, 40% prints at 40% of the original fitted width and height.</small>
  </div>`;
}

function layoutControl(s, item, index, field) {
  const perSide = slidesPerSide(item.options);
  return /* HTML */ `<div class="layout-control">
    ${item.pdf?.pages > 1
      ? `<label>Slides per side<select ${field("slidesPerSide")}>
      ${slideLayouts.map((n) => `<option value="${n}" ${n === perSide ? "selected" : ""}>${n}</option>`).join("")}
    </select><small>Each PDF page counts as one slide.</small></label>`
      : ""}
    ${s.printToolsAvailable && perSide === 1
      ? `<label>Page sizing<select ${field("actualSize")}>${scaleOptions(item.options)}</select></label>`
      : ""}
    ${perSide > 1
      ? `<p class="small" data-printed-sides>${printedSides(item.options)} printed sides per copy</p>`
      : ""}
    ${imageSizeEditor(item.pdf, index, s.busy)}
    ${item.pdf
      ? /* HTML */ `<button
          class="button outline"
          data-action="draft-preview"
          data-index="${index}"
          ${s.busy || item.paperError || item.rangeError ? "disabled" : ""}
        >
          ${icon("eye")} Preview print layout
        </button>`
      : ""}
    ${s.printToolsAvailable && perSide === 1
      ? "<small>Fit shrinks oversized pages. Actual size can crop at the margins.</small>"
      : ""}
  </div>`;
}

function addonPicker(draft, busy, otherAvailable) {
  return `<fieldset class="card print-addons stack">
    <legend>Optional add-ons</legend>
    <p class="small">Ask the shop to include these in your final quote.</p>
    ${addons
      .map(
        ({ id, label }) => `<label class="switch-row"><span>${label}</span><input type="checkbox"
      id="addon-${id}" data-addon="${id}" ${draft.addons?.includes(id) ? "checked" : ""} ${busy ? "disabled" : ""}></label>`,
      )
      .join("")}
    ${
      otherAvailable || draft.otherAddon
        ? `<label>Others (optional)
      <textarea id="addon-other" rows="2" maxlength="${MAX_OTHER_ADDON}"
        placeholder="e.g. Staple each set separately" ${busy ? "disabled" : ""}>${e(draft.otherAddon ?? "")}</textarea></label>`
        : ""
    }
  </fieldset>`;
}
