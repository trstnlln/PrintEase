import { escapeHtml as e } from "./model.mjs";

const paths = {
  home: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  moon: "M21 13.4A9 9 0 1 1 10.6 3 7 7 0 0 0 21 13.4Z",
  location: "M3 10.5 21 3l-7.5 18-2.7-7.8L3 10.5Z",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6",
  account: "M20 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  plus: "M12 5v14M5 12h14",
  right: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  close: "m6 6 12 12M6 18 18 6",
  search: "M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  pdf: "M14 2H5v20h14V7Zm0 0v6h5M8 12h8m-8 4h6",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6",
  check: "m5 12 4 4L19 6",
  layers: "m12 3 10 6-10 6L2 9Zm-8 11 8 5 8-5M4 18l8 5 8-5",
  ready: "M21 11v1a9 9 0 1 1-5-8m-8 7 4 4L22 5",
  refresh: "M20 7a9 9 0 1 0 1 9M20 3v5h-5",
  logout: "M9 3H3v18h6m5-14 5 5-5 5m-7-5h15",
  info: "M12 10v7m0-11v1M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0",
  wifi: "M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 4h.01",
  clock: "M12 7v5l3 2M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0",
  message: "M3 4h18v13H9l-6 4V4Zm4 5h10m-10 4h7",
  store: "M3 9h18l-2-6H5Zm1 0v12h16V9M9 21v-7h6v7",
  printer: "M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6Zm12-2h1",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  share: "M12 15V2m-4 4 4-4 4 4M7 9H4v13h16V9h-3",
  phone: "M7 2h10v20H7Zm3 17h4",
  empty: "M3 4h18v16H3Zm0 9h5l2 3h4l2-3h5"
};
const icon = (name, cls = "") => name === "document"
  ? `<svg class="icon ${cls}" aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="M5 2h9l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V3a1 1 0 0 1 1-1Zm8 2v5h5l-5-5Zm-5 8v2h8v-2H8Zm0 4v2h8v-2H8Z"/></svg>`
  : `<svg class="icon ${cls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name] || paths.info}"/></svg>`;
const brand = () => '<a class="brand" href="#home" aria-label="PrintEase home"><img src="/assets/logo.png" alt=""><span>PrintEase</span></a>';
const badge = (status) => `<span class="badge status" data-status="${e(status)}">${e(status)}</span>`;
const button = (label, action, options = {}) => `<button class="button ${options.cls || ""}${options.compact ? " compact-action" : ""}" data-action="${action}" ${options.disabled ? "disabled" : ""} ${options.compact ? 'aria-label="' + e(label) + '"' : ""}>${options.icon ? icon(options.icon) : ""}${options.compact ? '<span>' + e(label) + '</span>' : e(label)}</button>`;
function themeToggle() {
  const dark = globalThis.document?.documentElement.dataset.theme === "dark";
  return `<button class="icon-button theme-toggle" type="button" data-theme-toggle aria-label="Dark mode" aria-pressed="${dark}" title="Switch to ${dark ? "light" : "dark"} mode">${icon("sun", "theme-sun")}${icon("moon", "theme-moon")}</button>`;
}

export { badge, brand, button, icon, themeToggle };
