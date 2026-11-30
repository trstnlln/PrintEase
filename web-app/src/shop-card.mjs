import { dateLabel, defaultShop, escapeHtml as e } from "./model.mjs";
import { googleMapsUrl, shopPhotoUrl } from "./shop-media.mjs";
import { icon } from "./ui.mjs";

const nanoPrintServices = [
  "Print & edit",
  "Photocopy",
  "Bookbind",
  "Scan",
  "Tarpapel",
  "School supplies",
  "Laminate",
  "Rush ID",
  "Vellum / Magazine",
  "Tarpaulin layout & CAD",
  "Brochure & Booklet",
];

function shopServices() {
  return `<details class="shop-services">
    <summary id="shop-services-toggle">View shop services</summary>
    <p>Send PDF print requests in PrintEase. For other services and prices, contact the shop.</p>
    <ul>${nanoPrintServices.map(service => `<li>${e(service)}</li>`).join("")}</ul>
  </details>`;
}

export function shopCard(s, account = false, home = false, selection = "", queue) {
 const shop=s.settings||defaultShop();
 const generic=shop.name==='Nearby print shop'&&shop.address==='Near BSU Alangilan campus';
 const query=generic?'printing shops near BSU Alangilan':`${shop.name} ${shop.address}`;
 const isNanoPrint = !s.shopId && ['Nano Print Alangilan','Nano Alangilan'].includes(shop.name);
 const mapsUrl=googleMapsUrl(s.shopMedia?.mapUrl) || (isNanoPrint ? 'https://maps.app.goo.gl/gBCZetYJyz46RoeQ9' : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
 const photo = shopPhotoUrl(s.shopId, s.shopMedia);
 const shopMark = photo
   ? `<img class="shop-symbol shop-photo" src="${e(photo)}" alt="" width="88" height="88" loading="lazy">`
   : isNanoPrint
   ? '<img class="shop-symbol shop-logo" src="/assets/nano-print-alangilan.jpg" alt="" width="480" height="480">'
   : `<div class="shop-symbol">${icon("store")}</div>`;
 const heading = `<div class="row between shop-heading"><h3>${e(shop.name)}</h3><span class="availability ${shop.acceptingOrders?'':'paused'}">${shop.acceptingOrders?'Online requests open':'Online requests paused'}</span></div>`;
 const details = `<div class="shop-details"><p>${e(shop.address)}</p><div class="shop-hours">${icon('clock')}<span>${e(shop.pickupHours)}</span></div><small>Collect and pay at the shop near campus.</small></div>`;
 const actions = `<div class="shop-actions">${selection}<a class="button outline" href="${e(mapsUrl)}" target="_blank" rel="noopener noreferrer">${icon('location')}${generic?'Find shops near campus':'View location'}</a>${shop.contactEmail?`<a class="button ${home && !selection ? "outline" : "ghost"}" href="mailto:${encodeURIComponent(shop.contactEmail)}">Email shop</a>`:''}${shop.facebookUrl?`<a class="button ghost" href="${e(shop.facebookUrl)}" target="_blank" rel="noopener noreferrer">Facebook</a>`:''}</div>`;
 const services = isNanoPrint ? shopServices() : "";
 return `<section class="card shop-card ${account?'':'shop-overview'}${isNanoPrint?' shop-card--branded':''}">${shopMark}<div class="shop-info">${heading}${details}${queue === undefined ? "" : shopQueueSummary(queue)}${home ? "" : services}</div>${actions}${home ? services : ""}</section>`;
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
