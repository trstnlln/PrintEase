import { validShopId } from "./shop-scope.mjs";
import { apiUrl } from "./hosting.mjs";

export const SHOP_PHOTO_MB = 3;
export const SHOP_PHOTO_BYTES = SHOP_PHOTO_MB * 1024 * 1024;
export const SHOP_MEDIA_PATH = "/api/shop-media";
export const shopMediaId = shopId => shopId || "nano";
export const validMediaId = id => id === "nano" || validShopId(id);

export function googleMapsUrl(input) {
  if (typeof input !== "string" || input.length > 2048) return "";
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    if (url.hostname === "maps.app.goo.gl" && url.pathname.length > 1) return url.href;
    if (url.hostname === "maps.google.com") return url.href;
    if (["google.com", "www.google.com", "goo.gl"].includes(url.hostname) &&
        (url.pathname === "/maps" || url.pathname.startsWith("/maps/"))) return url.href;
  } catch {}
  return "";
}

export function shopPhotoUrl(shopId, media) {
  return media?.photoVersion
    ? apiUrl(`${SHOP_MEDIA_PATH}/${shopMediaId(shopId)}?v=${encodeURIComponent(media.photoVersion)}`)
    : "";
}

export function shopMediaForm(mapInput, photo) {
  const mapUrl = googleMapsUrl(mapInput);
  if (mapInput.trim() && !mapUrl) throw new Error("Paste a Google Maps link from Share → Copy link.");
  if (photo?.size > SHOP_PHOTO_BYTES) throw new Error(`Choose a photo up to ${SHOP_PHOTO_MB} MB.`);
  const form = new FormData();
  form.set("mapUrl", mapUrl);
  if (photo) form.set("photo", photo);
  return form;
}
