import { brand, button, icon, themeToggle } from "./ui.mjs";
import { MAX_FILE_MB, escapeHtml as e } from "./model.mjs";

export function installSteps() {
  return /* HTML */ `<p>Open the PrintEase link in your phone’s browser.</p>
    <div class="stack">
      <div>
        <h3>Android · Chrome</h3>
        <ol class="install-steps">
          <li>Tap Chrome’s three-dot menu.</li>
          <li>
            Tap <b>Add to Home screen</b>, then <b>Install</b> or <b>Create shortcut</b>. Some versions show
            <b>Install app</b> in the menu.
          </li>
        </ol>
      </div>
      <div>
        <h3>iPhone · Safari</h3>
        <ol class="install-steps">
          <li>Tap <b>Share</b> ${icon("share")}.</li>
          <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        </ol>
      </div>
    </div>
    <small
      >Open PrintEase from your Home screen and sign in. Live orders need an internet connection.</small
    >`;
}
export function startupView() {
  return `<main id="main" class="startup" tabindex="-1"><img src="/assets/logo.png" alt=""><h1>PrintEase</h1>
    <p role="status">Getting your print desk ready…</p></main>`;
}
export function authView(s) {
  const demo = s.mode === "demo";
  return /* HTML */ `<div class="auth">
    <div class="auth-theme">${themeToggle()}</div>
    <section class="auth-story">
      ${brand()}
      <div>
        <div class="eyebrow">Made for your campus</div>
        <h1 class="headline">A little less queue.<br /><span>A little more you.</span></h1>
        <p class="lead">
          Your documents, printed on your schedule. Submit from anywhere. Pick up when it’s ready.
        </p>
        <div class="auth-art" aria-hidden="true">
          <div class="paper-preview">
            <div class="row between">
              <span class="pdf-icon">${icon("pdf")}</span
              ><span class="badge">PDF · ${MAX_FILE_MB} MB max</span>
            </div>
            <h3 style="margin-top:16px">Your next great idea.pdf</h3>
            <div class="paper-line"></div>
            <div class="paper-line"></div>
            <div class="paper-line short"></div>
            <div class="row between" style="margin-top:22px">
              <span class="small">From upload to pickup</span>${icon("right")}
            </div>
          </div>
          <div class="ready-float">
            <div class="row">
              ${icon("ready")}
              <div>
                <b>Printed, without the wait.</b>
                <div class="small">Make room for your next class.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p class="small">Print online · Collect near BSU Alangilan</p>
    </section>
    <main id="main" class="auth-main">
      <div class="auth-form stack">
        <div class="auth-mobile-intro" style="display:none">
          ${brand()}
          <div class="eyebrow">Your campus. Your time.</div>
          <h1>Great prints.<br />Less waiting.</h1>
          <p class="muted">Submit your PDF, follow the queue, and pick up when it’s ready.</p>
        </div>
        <div>
          <span class="badge">${demo ? "LOCAL DEMO" : "PRINTEASE FOR THE WEB"}</span>
          <h2>
            ${demo ? "Try a smoother print day." : s.auth.register ? "Create your account" : "Welcome back."}
          </h2>
          <p class="small">
            ${demo
              ? "Explore both sides of the print shop. Demo orders stay in this browser."
              : "Your nearby print shop, wherever you are."}
          </p>
        </div>
        ${s.syncError
          ? `<div class="notice error">${icon("info")}<span>${e(s.syncError)}</span></div>`
          : ""}${demo
          ? /* HTML */ `<div class="card stack">
                ${button("Continue as customer", "demo-student", {
                  icon: "account",
                  disabled: s.busy,
                })}${button("Explore the shop workspace", "demo-admin", {
                  icon: "store",
                  cls: "outline",
                  disabled: s.busy,
                })}<small>No real accounts or cloud uploads. Files are saved only in this browser.</small>
              </div>
              ${button("Back to Google sign-in", "use-live", { cls: "ghost", disabled: s.busy })}`
          : /* HTML */ `<div class="card stack">
                <button
                  class="button google full"
                  data-action="google"
                  ${s.busy || !s.ready ? "disabled" : ""}
                >
                  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38c-.23 1.25-.94 2.31-2 3.02v2.51h3.24c1.9-1.75 2.98-4.32 2.98-7.36z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59C4.72 19.76 8.1 22 12 22z"
                    />
                    <path fill="#FBBC05" d="M6.41 13.91a6 6 0 0 1 0-3.82V7.5H3.07a10 10 0 0 0 0 9z" />
                    <path
                      fill="#EA4335"
                      d="M12 5.97c1.47 0 2.79.51 3.83 1.51l2.87-2.87C16.96 3 14.7 2 12 2a10 10 0 0 0-8.93 5.5l3.34 2.59C7.2 7.73 9.4 5.97 12 5.97z"
                    /></svg
                  >Continue with Google
                </button>
                <div class="divider">or use email</div>
                <form id="auth-form" class="form">
                  ${s.auth.error
                    ? `<div class="notice error auth-error" role="alert">${icon("info")}<span>${e(s.auth.error)}</span></div>`
                    : ""}${s.auth.register
                    ? /* HTML */ `<label
                        >Full name<input
                          id="auth-name"
                          name="name"
                          autocomplete="name"
                          minlength="2"
                          maxlength="200"
                          value="${e(s.auth.name)}"
                          required
                          ${s.busy ? "disabled" : ""}
                      /></label>`
                    : ""}<label
                    >Email address<input
                      id="auth-email"
                      name="email"
                      autocomplete="email"
                      type="email"
                      value="${e(s.auth.email)}"
                      placeholder="you@example.com"
                      required
                      ${s.busy ? "disabled" : ""} /></label
                  ><label
                    >Password<span class="pass-field"
                      ><input
                        id="auth-password"
                        name="password"
                        autocomplete="${s.auth.register ? "new-password" : "current-password"}"
                        type="${s.auth.visible ? "text" : "password"}"
                        value="${e(s.auth.password)}"
                        ${s.auth.register ? 'minlength="8"' : ""}
                        required
                        ${s.busy ? "disabled" : ""}
                      /><button
                        type="button"
                        data-action="toggle-password"
                        aria-label="${s.auth.visible ? "Hide" : "Show"} password"
                      >
                        ${icon("eye")}
                      </button></span
                    >${s.auth.register ? "<small>At least 8 characters</small>" : ""}</label
                  ><button class="button full" type="submit" ${s.busy || !s.ready ? "disabled" : ""}>
                    ${s.busy
                      ? "Please wait\u2026"
                      : !s.ready
                        ? "Connecting\u2026"
                        : s.auth.register
                          ? "Create account"
                          : "Sign in"}
                  </button>
                </form>
                ${!s.auth.register
                  ? '<button class="inline-link" data-action="reset-password">Reset password</button>'
                  : ""}<button class="inline-link" data-action="toggle-auth">
                  ${s.auth.register ? "Already registered? Sign in" : "New here? Create an account"}
                </button>
              </div>
              <button class="text-action" data-action="use-demo">
                Explore the demo first ${icon("right")}
              </button>`}
        <p class="small">
          ${icon("phone")} <button class="inline-link" data-action="install">Install on your phone</button>
        </p>
      </div>
    </main>
  </div>`;
}
