import { errorMessage, escapeHtml as e } from "./model.mjs";

export function canManageStaff(state, shopId) {
  const { session } = state;
  if (!session || (!shopId && !state.nanoStaffAvailable)) return false;
  return session.manageShops ? !!state.staffManagementAvailable
    : !!state.staffDelegationAvailable && session.admin && (state.shopId || "") === shopId;
}

export class StaffManagement {
  constructor(render) {
    this.render = render;
    this.close();
  }

  close() {
    this.panel = null;
  }

  async open(shop, backend) {
    const panel = { shop, loading: true, rows: [] };
    this.panel = panel;
    this.render();
    try {
      panel.rows = await backend.staffForShop(shop.id);
    } catch (error) {
      panel.error = errorMessage(error);
    } finally {
      if (this.panel === panel) {
        panel.loading = false;
        this.render();
      }
    }
  }
}

export function staffManagementView(state, staff, shops) {
  const panel = staff.panel;
  if (!panel || !canManageStaff(state, panel.shop.id)) return "";
  const { shop, rows, error, loading } = panel;
  const targets = state.session.manageShops
    ? shops.filter(row => !row.archived && row.id !== shop.id && (row.id || state.nanoStaffAvailable))
    : [];
  const actionsDisabled = state.busy || !state.online ? "disabled" : "";
  const options = targets.map(row => `<option value="${e(row.id || "nano")}">${e(row.name)}</option>`).join("");
  return `<section class="card stack staff-panel" aria-labelledby="staff-panel-title">
    <div class="section-head">
      <div><h2 id="staff-panel-title" tabindex="-1">Manage staff</h2><p class="muted">${e(shop.name)}</p></div>
      <button class="button ghost" data-action="close-staff">Close</button>
    </div>
    <p class="muted">Each staff member can access only their assigned shop.</p>
    ${shop.archived ? '<p class="muted">This shop has been removed from Home.</p>' :
      `<button class="button" data-action="add-shop-staff" data-id="${e(shop.id)}" ${actionsDisabled}>Add staff</button>`}
    ${loading ? '<p role="status">Loading shop staff…</p>' : ""}
    ${error ? `<p class="notice error" role="alert">${e(error)}</p>
      <button class="button outline" data-action="manage-staff" data-id="${e(shop.id)}" ${actionsDisabled}>Try again</button>` : ""}
    ${!loading && !error && !rows.length ? '<p class="muted">No staff assigned yet.</p>' : ""}
    ${rows.length ? `<ul class="staff-list">${rows.map(row => `<li class="staff-row">
      <div class="staff-identity">
        ${row.name ? `<strong>${e(row.name)}</strong>` : "<strong>Shop staff account</strong>"}
        <small>UID ${e(row.uid)}</small>
      </div>
      ${targets.length ? `<form class="staff-transfer" data-staff-transfer="${e(row.uid)}">
        <label>Move to another shop<select name="destination" required ${actionsDisabled}>
          <option value="">Choose a shop</option>${options}
        </select></label>
        <button class="button outline" type="submit" ${actionsDisabled}>Transfer</button>
      </form>` : ""}
      ${row.uid === state.session.uid ? '<span class="small">Your account</span>' :
        `<button class="button outline" data-action="remove-staff" data-id="${e(row.uid)}" ${actionsDisabled}>Remove access</button>`}
    </li>`).join("")}</ul>` : ""}
  </section>`;
}
