import { escapeHtml as e } from "./model.mjs";

function signature(draft) {
  return JSON.stringify([draft.id, ...[draft, ...(draft.attachments || [])].map(file =>
    [file.pdf?.sha256, file.pdf?.name, file.options])]);
}

export class RequestTransfer {
  constructor(draft) {
    this.signature = signature(draft);
    this.files = [draft, ...(draft.attachments || [])].map(file => ({
      name: file.pdf.name, status: "Waiting", progress: 0
    }));
    this.phase = "preparing";
  }

  update(file) {
    if (!file || file.phase === "saving") {
      this.phase = "saving";
      return;
    }
    const row = this.files[file.index];
    if (!row) return;
    this.phase = "uploading";
    row.progress = Math.round(Math.min(1, file.fraction / .97) * 100);
    row.status = file.phase === "reused" ? "Already uploaded"
      : file.phase === "uploaded" ? "Uploaded" : `Uploading · ${row.progress}%`;
  }

  fail() {
    this.phase = "failed";
    for (const row of this.files) {
      if (row.status.startsWith("Uploading")) row.status = "Retry needed";
    }
  }
}

export function currentTransfer(s) {
  return s.transfer && s.transfer.signature === signature(s.draft) ? s.transfer : null;
}

export function requestTransferView(s) {
  const transfer = currentTransfer(s);
  if (!transfer) return "";
  const labels = {
    preparing: "Preparing files",
    uploading: "Uploading files",
    saving: "Saving your request",
    failed: "Submission pending confirmation"
  };
  return `<section class="card stack request-transfer" aria-labelledby="request-transfer-title">
    <h2 id="request-transfer-title">${labels[transfer.phase]}</h2>
    ${transfer.phase === "failed" ? '<p>Retry this draft to check the same request. Files already on the server can be reused.</p>' : ""}
    ${!s.online ? '<p class="small">Connection interrupted. Reconnect to continue.</p>' : ""}
    <ul>${transfer.files.map(row => `<li><span class="text-wrap">${e(row.name)}</span>
      <span class="badge">${row.status}</span>
      ${row.status.startsWith("Uploading") ? `<progress max="100" value="${row.progress}" aria-label="Upload progress for ${e(row.name)}"></progress>` : ""}
    </li>`).join("")}</ul>
  </section>`;
}
