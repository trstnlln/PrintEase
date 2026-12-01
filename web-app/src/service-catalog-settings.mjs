import { escapeHtml as e } from "./model.mjs";
import { catalog, customServiceIds, MAX_SERVICE_PRICE, serviceNames } from "./service-catalog.mjs";

export function serviceCatalogSettings(shop, disabled, prefix = "") {
  const configured = shop.serviceCatalog !== undefined;
  const custom = Object.entries(shop.customServices ?? {});
  const customRows = custom.map(([id,item]) => `<div class="catalog-setting">
    <label>Service name<input id="${prefix}${id}-name" value="${e(item.name)}" maxlength="60" required
      data-catalog-setting="custom-name" data-service-id="${id}" ${disabled}></label>
    <label>Starting price (₱)<input id="${prefix}${id}-price" type="number" min="1" max="${MAX_SERVICE_PRICE}"
      inputmode="numeric" placeholder="By quote" value="${e(item.price || "")}"
      data-catalog-setting="custom-price" data-service-id="${id}" ${disabled}></label>
    <button class="button outline" type="button" data-action="remove-custom-service" data-id="${id}" ${disabled}>Remove service</button>
  </div>`).join("");
  return `<section class="card stack">
    <h2>Shop services</h2>
    <label class="switch-row"><span>Choose services customers can request</span>
      <input id="${prefix}shop-catalog-enabled" type="checkbox" data-catalog-setting="enabled" ${configured ? "checked" : ""} ${disabled}>
    </label>
    ${configured ? `<p class="small">Enter a confirmed starting price or leave it blank to request a shop quote.</p>
      <div class="catalog-settings">${catalog.map(([id, label]) => {
        const enabled = Object.hasOwn(shop.serviceCatalog, id);
        const price = shop.serviceCatalog[id] || "";
        return `<div class="catalog-setting">
          <label class="catalog-option"><input id="${prefix}catalog-offer-${id}" type="checkbox" data-catalog-setting="offer" data-service-id="${id}"
            ${enabled ? "checked" : ""} ${disabled}> ${e(label)}</label>
          ${enabled ? `<label>Starting price (₱)<input id="${prefix}catalog-price-${id}" type="number" inputmode="numeric" min="1"
            max="${MAX_SERVICE_PRICE}" value="${e(price)}" placeholder="By quote" data-catalog-setting="price"
            data-service-id="${id}" ${disabled}></label>` : ""}
        </div>`;
      }).join("")}</div>` : ""}
    <div class="stack">
      <h3>Added services</h3>
      ${customRows ? `<div class="catalog-settings">${customRows}</div>` : ""}
      <button class="button outline" type="button" data-action="add-custom-service" ${custom.length === customServiceIds.length ? "disabled" : disabled}>Add service</button>
      ${custom.length === customServiceIds.length ? '<p class="small">This shop has reached the limit for added services.</p>' : ""}
    </div>
  </section>`;
}

export function readServiceCatalogField(target, shop) {
  const { catalogSetting, serviceId } = target.dataset;
  if (catalogSetting === "custom-name" || catalogSetting === "custom-price") {
    const entry = shop.customServices?.[serviceId];
    if (customServiceIds.includes(serviceId) && entry) {
      if (catalogSetting === "custom-name") entry.name = target.value.slice(0,60).trim();
      else entry.price = target.value === "" ? 0 : Number(target.value);
    }
    return false;
  }
  if (catalogSetting === "enabled") {
    if (target.checked) shop.serviceCatalog ??= Object.fromEntries(catalog.map(([id]) => [id, 0]));
    else delete shop.serviceCatalog;
    return true;
  }
  const services = shop.serviceCatalog;
  if (!services || !serviceNames.has(serviceId)) return false;
  if (catalogSetting === "offer") {
    if (target.checked) services[serviceId] ??= 0;
    else delete services[serviceId];
    return true;
  }
  if (Object.hasOwn(services, serviceId)) {
    services[serviceId] = target.value === "" ? 0 : Number(target.value);
  }
  return false;
}
