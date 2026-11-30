export const catalog = [
  ["pvc-id", "PVC ID"], ["print-edit", "Print & edit"], ["photocopy", "Photocopy"],
  ["bookbind", "Bookbind"], ["scan", "Scan"], ["tarpapel", "Tarpapel"],
  ["school-supplies", "School supplies"], ["laminate", "Laminate"], ["rush-id", "Rush ID"],
  ["vellum-magazine", "Vellum / Magazine"], ["tarpaulin", "Tarpaulin layout & CAD"],
  ["brochure-booklet", "Brochure & Booklet"]
];

export const serviceNames = new Map(catalog);
export const MAX_SERVICE_PRICE = 1000000;

export function validateServiceCatalog(value) {
  if (value === undefined) return;
  const message = "Enter a whole-peso starting price up to ₱1,000,000, or leave it blank for a quote.";
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
  for (const [id, price] of Object.entries(value)) {
    if (!serviceNames.has(id) || !Number.isInteger(price) || price < 0 || price > MAX_SERVICE_PRICE) {
      throw new Error(message);
    }
  }
}

export function offeredServices(shop) {
  const configured = shop?.serviceCatalog;
  return catalog.filter(([id]) => configured === undefined || Object.hasOwn(configured, id));
}

export function offersService(shop, id) {
  return serviceNames.has(id) && (shop?.serviceCatalog === undefined || Object.hasOwn(shop.serviceCatalog, id));
}
