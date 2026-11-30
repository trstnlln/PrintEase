import { googleMapsUrl, SHOP_MEDIA_PATH, SHOP_PHOTO_BYTES, SHOP_PHOTO_MB, validMediaId } from "../src/shop-media.mjs";

const PREFIX = "shop-media/";
const BODY_LIMIT = SHOP_PHOTO_BYTES + 8192;
const png = [137, 80, 78, 71, 13, 10, 26, 10];

export function shopMediaApi({ authorize, administrator, firestore, fail, json }) {
  const tooLarge = () => fail(413, "shop/photo-too-large", `Choose a photo up to ${SHOP_PHOTO_MB} MB.`);

  async function readForm(request) {
    const type = request.headers.get("Content-Type");
    if (!type?.startsWith("multipart/form-data;") || !request.body) {
      fail(400, "shop/invalid-form", "Choose a JPG or PNG photo and use the shop form.");
    }
    if (Number(request.headers.get("Content-Length")) > BODY_LIMIT) tooLarge();
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > BODY_LIMIT) {
          await reader.cancel();
          tooLarge();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    try {
      return await new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
    } catch {
      fail(400, "shop/invalid-form", "The photo or link could not be read. Try again.");
    }
  }

  return async (request, env, path) => {
    if (!env.BUCKET) fail(503, "shop/media-unavailable", "Shop photo storage is unavailable.");
    const bucket = env.BUCKET;
    if (path === SHOP_MEDIA_PATH && request.method === "GET") {
      const rows = [];
      let cursor;
      do {
        const page = await bucket.list({ prefix: PREFIX, include: ["customMetadata"], cursor });
        for (const entry of page.objects) {
          const id = entry.key.slice(PREFIX.length);
          if (validMediaId(id)) rows.push({
            id, mapUrl: googleMapsUrl(entry.customMetadata?.mapUrl),
            photoVersion: entry.customMetadata?.hasPhoto === "true" ? entry.etag : ""
          });
        }
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return json(rows);
    }
    const id = path.slice(SHOP_MEDIA_PATH.length + 1);
    if (!validMediaId(id)) fail(404, "shop/media-missing", "This shop photo is unavailable.");
    const key = PREFIX + id;
    if (request.method === "GET") {
      const photo = await bucket.get(key);
      if (photo?.customMetadata?.hasPhoto !== "true") fail(404, "shop/media-missing", "This shop photo is unavailable.");
      return new Response(photo.body, { headers: {
        "Content-Type": photo.httpMetadata.contentType,
        "Cache-Control": "public, max-age=0, must-revalidate",
        "X-Content-Type-Options": "nosniff"
      } });
    }
    if (request.method !== "PUT") fail(405, "shop/unsupported-method", "Open the shop profile to edit it.");
    const user = await authorize(request);
    if (!await administrator(user)) {
      const assignment = id === "nano" ? null : await firestore(user, "shopStaff/" + encodeURIComponent(user.uid));
      if (!assignment?.response.ok || assignment.data.fields?.shopId?.stringValue !== id) {
        fail(403, "shop/access-denied", "You can update the photo and location for your own shop.");
      }
    }
    if (id !== "nano") {
      const shop = await firestore(user, "shops/" + id);
      if (!shop.response.ok || shop.data.fields?.archived?.booleanValue === true) {
        fail(404, "shop/not-found", "This shop is no longer available.");
      }
    }
    const form = await readForm(request);
    const mapInput = form.get("mapUrl");
    if (typeof mapInput !== "string" || (mapInput.trim() && !googleMapsUrl(mapInput))) {
      fail(400, "shop/invalid-map", "Paste a Google Maps link from Share → Copy link.");
    }
    const mapUrl = googleMapsUrl(mapInput);
    const file = form.get("photo");
    const old = await bucket.get(key);
    let bytes = old?.body ?? new Uint8Array(0);
    let contentType = old?.httpMetadata?.contentType ?? "application/octet-stream";
    let hasPhoto = old?.customMetadata?.hasPhoto === "true";
    if (file !== null) {
      if (typeof file === "string") fail(400, "shop/invalid-photo", "Choose a JPG or PNG photo.");
      if (file.size > SHOP_PHOTO_BYTES) tooLarge();
      bytes = new Uint8Array(await file.arrayBuffer());
      if (png.every((byte, index) => bytes[index] === byte)) contentType = "image/png";
      else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) contentType = "image/jpeg";
      else fail(415, "shop/invalid-photo", "Choose a JPG or PNG photo.");
      hasPhoto = true;
    }
    const saved = await bucket.put(key, bytes, {
      onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: "*" },
      customMetadata: { mapUrl, hasPhoto: String(hasPhoto) },
      httpMetadata: { contentType }
    });
    if (!saved) fail(409, "shop/media-changed", "This shop profile changed. Reopen it and try again.");
    return json({ id, mapUrl, photoVersion: hasPhoto ? saved.etag : "" });
  };
}
