import { icon } from "./ui.mjs";
import { serviceCatalogSettings } from "./service-catalog-settings.mjs";
import { inputTime, weekdays } from "./pickup-schedule.mjs";
import { paperStock, stockPapers, stockLabels } from "./paper.mjs";
import { escapeHtml as e, defaultShop } from "./model.mjs";

function pickupScheduleSettings(shop, busy) {
  const schedule = shop.pickupSchedule;
  const disabled = busy ? "disabled" : "";
  return /* HTML */ `<section class="card stack">
    <h2>Pickup schedule</h2>
    <label class="switch-row"
      ><span>Show pickup windows</span
      ><input
        id="calendar-enabled"
        data-calendar="enabled"
        type="checkbox"
        ${schedule ? "checked" : ""}
        ${disabled}
    /></label>
    ${schedule
      ? /* HTML */ `<fieldset class="schedule-days">
            <legend>Opening days</legend>
            ${weekdays
              .map(
                (
                  day,
                  index,
                ) => `<label><input type="checkbox" id="schedule-day-${index + 1}" data-calendar="day" value="${index + 1}"
        ${schedule.days.includes(index + 1) ? "checked" : ""} ${disabled}>${day}</label>`,
              )
              .join("")}
          </fieldset>
          <div class="paper-dimensions">
            ${[
              ["open", "Opens"],
              ["close", "Closes"],
              ["cutoff", "Same-day cutoff"],
            ]
              .map(
                ([key, label]) =>
                  /* HTML */ `<label
                    >${label}<input
                      id="schedule-${key}"
                      data-calendar="${key}"
                      type="time"
                      value="${inputTime(schedule[key])}"
                      ${key === "cutoff" ? "" : "required"}
                      ${disabled}
                  /></label>`,
              )
              .join("")}
          </div>
          <label
            >Closure dates<input
              id="schedule-closed"
              data-calendar="closed"
              value="${e(schedule.closed)}"
              placeholder="YYYY-MM-DD, YYYY-MM-DD"
              maxlength="153"
              ${disabled}
            /><small>Separate dates with commas. Times use Philippine time.</small></label
          >`
      : ""}
  </section>`;
}

function paperStockSettings(shop, busy) {
  return /* HTML */ `<section class="card stack">
    <h2>Paper availability</h2>
    <p class="small">
      Customers see these statuses in the paper menu. Out-of-stock sizes cannot be selected for new requests.
    </p>
    <div class="stock-settings">
      ${stockPapers
        .map(
          (paper, index) =>
            /* HTML */ `<label
              >${paper === "Custom" ? "Custom sizes" : paper}
              <select id="stock-${index}" data-stock="${paper}" ${busy ? "disabled" : ""}>
                ${Object.entries(stockLabels)
                  .map(
                    ([key, label]) =>
                      `<option value="${key}" ${paperStock(shop, paper) === key ? "selected" : ""}>${label}</option>`,
                  )
                  .join("")}
              </select></label
            >`,
        )
        .join("")}
    </div>
  </section>`;
}

export function settingsView(s) {
  const shop = s.shopEdit || s.settings || defaultShop();
  const field = (id, label, value, max) =>
    `<label>${label}<input id="shop-${id}" data-setting="${id}" value="${e(value)}" maxlength="${max}" required ${s.busy ? "disabled" : ""}></label>`;
  return /* HTML */ `<div class="page-title">
      <div>
        <button class="text-action" data-action="account-back">${icon("back")} Back to account</button>
        <div class="eyebrow">Your shop, your way</div>
        <h1>Shop settings.</h1>
        <p class="muted">Give customers a clear place, time, and price for pickup.</p>
      </div>
    </div>
    <form id="shop-form" class="settings-layout">
      <section class="card stack">
        <h2>Pickup details</h2>
        ${field("name", "Shop name", shop.name, 100)}${field(
          "address",
          "Address or landmark near campus",
          shop.address,
          300,
        )}${field("pickupHours", "Pickup hours", shop.pickupHours, 200)}<label
          >Email contact<input
            id="shop-contactEmail"
            data-setting="contactEmail"
            type="email"
            maxlength="254"
            value="${e(shop.contactEmail || "")}"
            ${s.busy ? "disabled" : ""} /></label
        ><label
          >Facebook page<input
            id="shop-facebookUrl"
            data-setting="facebookUrl"
            type="url"
            maxlength="2048"
            placeholder="https://www.facebook.com/…"
            value="${e(shop.facebookUrl || "")}"
            ${s.busy ? "disabled" : ""} /></label
        ><label class="switch-row"
          ><span>Accept new requests<small>Pause submissions when your shop is unavailable.</small></span
          ><input
            id="shop-acceptingOrders"
            data-setting="acceptingOrders"
            type="checkbox"
            ${shop.acceptingOrders ? "checked" : ""}
            ${s.busy ? "disabled" : ""}
        /></label>
      </section>
      <section class="card stack">
        <h2>Print rates</h2>
        <label class="switch-row"
          ><span
            >Rates confirmed with the shop<small
              >Leave off until the shop verifies the prices below.</small
            ></span
          ><input
            id="shop-ratesConfirmed"
            data-setting="ratesConfirmed"
            type="checkbox"
            ${shop.ratesConfirmed ? "checked" : ""}
            ${s.busy ? "disabled" : ""}
        /></label>
        <p class="small">
          Whole Philippine pesos per printed side. New rates apply to new requests; submitted quotes stay
          saved.
        </p>
        ${[
          ["bw", "Black & white \xB7 A4 / Letter", 1],
          ["color", "Color \xB7 A4 / Letter", 1],
          ["legalExtra", "Legal paper surcharge", 0],
        ]
          .map(
            ([key, label, min]) =>
              /* HTML */ `<label
                >${label}
                <div class="currency-input">
                  <span>₱</span
                  ><input
                    id="rate-${key}"
                    data-rate="${key}"
                    type="number"
                    inputmode="numeric"
                    min="${min}"
                    max="1000"
                    step="1"
                    value="${e(shop.rates[key])}"
                    required
                    ${s.busy ? "disabled" : ""}
                  /></div
              ></label>`,
          )
          .join("")}
      </section>
      ${s.printToolsAvailable ? paperStockSettings(shop, s.busy) : ""}${s.shopCatalogAvailable ||
      s.mode === "demo"
        ? serviceCatalogSettings(shop, s.busy ? "disabled" : "")
        : `<section class="card stack">
          <h2>Shop services</h2>
          <p class="small">Publish the latest Firestore rules to manage the services offered by this shop.</p>
        </section>`}
      ${s.paperSizesAvailable
        ? pickupScheduleSettings(shop, s.busy)
        : ""}
      <section class="card stack">
        <h2>PDF retention</h2>
        ${s.reviewAvailable && s.mode === "live" && !s.shopId
          ? /* HTML */ `<p class="small">
                Set how long to keep completed order PDFs. Staff can remove eligible files from the order
                screen. Order history stays saved.
              </p>
              <label
                >Keep files after pickup<select data-setting="retentionDays" ${s.busy ? "disabled" : ""}>
                  ${[0, 7, 14, 30]
                    .map(
                      (days) =>
                        `<option value="${days}" ${shop.retentionDays === days ? "selected" : ""}>${days ? days + " days" : "Keep files"}</option>`,
                    )
                    .join("")}
                </select></label
              >`
          : '<p class="small">PDF cleanup is unavailable in this workspace.</p>'}
      </section>
      <div class="settings-save">
        <button type="submit" class="button" ${s.busy ? "disabled" : ""}>
          ${icon("check")}${s.busy ? "Saving\u2026" : "Save shop details"}
        </button>
        <p class="small">Customers see these details on Android and the web.</p>
      </div>
    </form>`;
}
