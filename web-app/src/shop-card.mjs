import { dateLabel, defaultShop, escapeHtml as e, pesos } from "./model.mjs";
import { googleMapsUrl, shopPhotoUrl } from "./shop-media.mjs";
import { icon } from "./ui.mjs";
import { addedServices, offeredServices, startingServicePrice } from "./service-catalog.mjs";
import { pickupOpen } from "./pickup-schedule.mjs";

const nanoPrintServices = [
  "Print & edit",
  "Photocopy",
  "Bookbind",
  "Scan",
  "Tarpapel",
  "Laminate",
  "Rush ID",
  "Vellum / Magazine",
  "Tarpaulin layout & CAD",
  "Brochure & Booklet",
];

function shopServices(shop, shopId, isNanoPrint) {
  const configured = shop.serviceCatalog !== undefined;
  const pricedServices = (configured ? offeredServices(shop) : addedServices(shop)).map(([id, label]) => {
    const price = startingServicePrice(shop, id);
    return price ? `${label} · From ${pesos(price)}` : label;
  });
  const services = !configured && isNanoPrint ? [...nanoPrintServices, ...pricedServices] : pricedServices;
  const available = shop.paperStock?.available || [];
  const out = shop.paperStock?.out || [];
  if (!configured && !services.length && !available.length && !out.length) return "";
  return `<details class="shop-services">
    <summary id="shop-services-toggle${shopId ? "-" + e(shopId) : ""}">View shop services</summary>
    ${services.length ? `<ul>${services.map(service => `<li>${e(service)}</li>`).join("")}</ul>`
      : configured ? '<p>No additional online services listed.</p>' : ""}
    ${available.length ? `<p>Paper in stock · ${e(available.join(", "))}</p>` : ""}
    ${out.length ? `<p>Out of stock · ${e(out.join(", "))}</p>` : ""}
  </details>`;
}

export function shopLocationUrl(shop, shopId, media) {
  const generic = shop.name === "Nearby print shop" && shop.address === "Near BSU Alangilan campus";
  const query = generic ? "printing shops near BSU Alangilan" : `${shop.name} ${shop.address}`;
  const nano = !shopId && ["Nano Print Alangilan", "Nano Alangilan"].includes(shop.name);
  return googleMapsUrl(media?.mapUrl) || (nano ? "https://maps.app.goo.gl/gBCZetYJyz46RoeQ9"
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
}

export function shopArtwork(shop, shopId, media, wide = false) {
  const photo = shopPhotoUrl(shopId, media);
  const nano = !shopId && ["Nano Print Alangilan", "Nano Alangilan"].includes(shop.name);
  if (wide && !photo && !nano) return "";
  const classes = wide ? "shop-list-photo" : "shop-symbol" + (nano && !photo ? " shop-logo" : "");
  return `<div class="shop-artwork ${classes}" aria-hidden="true">
    ${icon("store")}
    ${nano ? '<img data-shop-artwork src="/assets/nano-print-alangilan.jpg" alt="" width="480" height="480">' : ""}
    ${photo ? `<img class="shop-photo" data-shop-artwork src="${e(photo)}" alt="" crossorigin="anonymous"
      width="${wide ? 480 : 88}" height="${wide ? 270 : 88}">` : ""}
  </div>`;
}

function shopRates(shop, shopId) {
  const rates = [
    ["A4 / Letter · B&W", pesos(shop.rates.bw)],
    ["A4 / Letter · Color", pesos(shop.rates.color)],
    ["Legal paper surcharge", "+" + pesos(shop.rates.legalExtra)]
  ];
  return `<details class="shop-rates">
    <summary class="button outline" id="shop-rates-${e(shopId || 'nano')}">Print rates</summary>
    <div class="shop-rate-details">
      <p class="small">${shop.ratesConfirmed ? "Shop-confirmed rates." : "Sample estimates. The shop confirms the final price."}</p>
      ${rates.map(([label, value]) => `<div class="price-line"><span>${label}</span><b>${value} / side</b></div>`).join("")}
    </div>
  </details>`;
}

export function shopCard(s, account = false, home = false, selection = "", queue) {
 const shop=s.settings||defaultShop();
 const generic=shop.name==='Nearby print shop'&&shop.address==='Near BSU Alangilan campus';
 const isNanoPrint = !s.shopId && ['Nano Print Alangilan','Nano Alangilan'].includes(shop.name);
 const mapsUrl=shopLocationUrl(shop, s.shopId, s.shopMedia);
 const shopMark = shopArtwork(shop, s.shopId, s.shopMedia);
 const open = pickupOpen(shop.pickupSchedule);
 const heading = `<div class="row between shop-heading"><h3>${e(shop.name)}</h3>
   <span class="availability ${shop.acceptingOrders ? "" : "paused"}">${shop.acceptingOrders ? "Accepting online requests" : "Online requests paused"}</span></div>`;
 const details = `<div class="shop-details"><p>${e(shop.address)}</p><div class="shop-hours">${icon('clock')}
   <span><strong>${open === null ? "Pickup hours" : open ? "Open for pickup" : "Closed for pickup"}</strong><br>${e(shop.pickupHours)}</span></div>
   ${shop.ratesConfirmed && !account ? `<small>B&W ${pesos(shop.rates.bw)} · Color ${pesos(shop.rates.color)} per A4 / Letter side</small>` : ""}
   <small>Collect and pay at the shop near campus.</small></div>`;
 const actions = `<div class="shop-actions">${selection}<a class="button outline" href="${e(mapsUrl)}" target="_blank" rel="noopener noreferrer">${icon('location')}${generic?'Find shops near campus':'View location'}</a>${shop.contactEmail?`<a class="button ${home && !selection ? "outline" : "ghost"}" href="mailto:${encodeURIComponent(shop.contactEmail)}">Email shop</a>`:''}${shop.facebookUrl?`<a class="button ghost" href="${e(shop.facebookUrl)}" target="_blank" rel="noopener noreferrer">Facebook</a>`:''}</div>`;
 const services = shopServices(shop, s.shopId, isNanoPrint);
 const queueSummary = queue === undefined ? "" : shopQueueSummary(queue);
 const content = home
   ? `<div class="shop-card-header">${shopMark}${heading}</div>
     <div class="shop-info">${details}${queueSummary}</div>`
   : `${shopMark}<div class="shop-info">${heading}${details}${queueSummary}${services}</div>`;
 return `<section class="card shop-card ${account ? "" : "shop-overview"}${isNanoPrint ? " shop-card--branded" : ""}
   ${home ? " shop-card--home" : ""}">${content}${account ? shopRates(shop, s.shopId) : ""}${actions}${home ? services : ""}</section>`;
}

function shopQueueSummary(queue) {
  if (!queue || !Number.isInteger(queue.waiting) || !Number.isInteger(queue.printing)) {
    return '<small class="shop-queue-summary">Queue update unavailable</small>';
  }
  return `<div class="shop-queue-summary">
    <strong>${queue.waiting} waiting · ${queue.printing} printing</strong>
    ${Number.isSafeInteger(queue.checkedAt) ? `<small>Last reported ${e(dateLabel(queue.checkedAt))}</small>` : ""}
  </div>`;
}
