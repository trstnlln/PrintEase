export const FILE_SERVICE_ORIGIN = "https://printease-campus.consideratefennel8.chatgpt.site";
export const FIREBASE_HOSTING_ORIGINS = [
  "https://printease-ce44e.web.app",
  "https://printease-ce44e.firebaseapp.com"
];

export function externalApiOrigin(origin = globalThis.location?.origin) {
  return FIREBASE_HOSTING_ORIGINS.includes(origin) ? FILE_SERVICE_ORIGIN : "";
}

export function apiUrl(path, origin = globalThis.location?.origin) {
  return externalApiOrigin(origin) + path;
}
