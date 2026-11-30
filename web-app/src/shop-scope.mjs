export const validShopId = id => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
export const NANO_SHOP_ID = "nano";

export const shopPath = (shopId, ...segments) =>
  shopId ? ["shops", shopId, ...segments] : segments;

export const shopSettingsPath = shopId =>
  shopId ? ["shops", shopId] : ["shopSettings", "current"];

export const shopDocumentKey = (shopId, uid, orderId, hash) =>
  `hosted/shops/${shopId}/${uid}/${orderId}/${hash}.pdf`;
