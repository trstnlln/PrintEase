export const catalog = [
  ["pvc-id", "PVC ID"], ["print-edit", "Print & edit"], ["photocopy", "Photocopy"],
  ["bookbind", "Bookbind"], ["scan", "Scan"], ["tarpapel", "Tarpapel"],
  ["laminate", "Laminate"], ["rush-id", "Rush ID"],
  ["vellum-magazine", "Vellum / Magazine"], ["tarpaulin", "Tarpaulin layout & CAD"],
  ["brochure-booklet", "Brochure & Booklet"]
];

export const serviceNames = new Map(catalog);
export const MAX_SERVICE_PRICE = 1000000;

const retiredService = "school-supplies";
export const customServiceIds = Array.from({ length: 8 }, (_, index) => `custom-${index + 1}`);
export const serviceName = (id, label) => label || (id === retiredService ? "School supplies" : serviceNames.get(id));
export const customService = (shop, id) => customServiceIds.includes(id) ? shop?.customServices?.[id] : undefined;
export const startingServicePrice = (shop, id) => customService(shop, id)?.price ?? shop?.serviceCatalog?.[id];

export function validateServiceCatalog(value) {
  if (value === undefined) return;
  const message = "Enter a whole-peso starting price up to ₱1,000,000, or leave it blank for a quote.";
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
  for (const [id, price] of Object.entries(value)) {
    if ((!serviceNames.has(id) && id !== retiredService) || !Number.isInteger(price) || price < 0 || price > MAX_SERVICE_PRICE) {
      throw new Error(message);
    }
  }
}

export function validateCustomServices(value) {
  if (value === undefined) return;
  const error = "Enter a name up to 60 characters and a whole-peso price up to ₱1,000,000 for each added service.";
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(error);
  for (const [id, item] of Object.entries(value)) {
    if (!customServiceIds.includes(id) || !item || Object.keys(item).some(key => !["name", "price"].includes(key)) ||
        typeof item.name !== "string" || !item.name.trim() || item.name.length > 60 ||
        !Number.isInteger(item.price) || item.price < 0 || item.price > MAX_SERVICE_PRICE) {
      throw new Error(error);
    }
  }
}

export function addedServices(shop) {
  return customServiceIds.flatMap(id => {
    const service = customService(shop, id);
    return service ? [[id, service.name]] : [];
  });
}

export function offeredServices(shop) {
  const configured = shop?.serviceCatalog;
  return [...catalog.filter(([id]) => configured === undefined || Object.hasOwn(configured, id)), ...addedServices(shop)];
}

export function offersService(shop, id) {
  return !!customService(shop, id) || serviceNames.has(id) && (shop?.serviceCatalog === undefined || Object.hasOwn(shop.serviceCatalog, id));
}
