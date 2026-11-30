import { collection, doc, getDocsFromServer, query, runTransaction, setDoc, where } from "firebase/firestore";
import { online, timeout } from "./model.mjs";
import { NANO_SHOP_ID, shopSettingsPath, validShopId } from "./shop-scope.mjs";

const assignmentId = shopId => shopId || NANO_SHOP_ID;

export async function staffForShop(backend, shopId) {
  requireManager(backend, shopId);
  const people = collection(backend.db, "shopStaff");
  const snapshot = await timeout(getDocsFromServer(query(people, where("shopId", "==", assignmentId(shopId)))));
  return snapshot.docs.map(row => ({ uid: row.id, name: row.data().name || "" }))
    .sort((a, b) => (a.name || a.uid).localeCompare(b.name || b.uid));
}

export async function changeStaffShop(backend, uid, fromShop, toShop = null) {
  online();
  requireManager(backend, fromShop);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("Choose a staff account.");
  if (toShop !== null) {
    if (!backend.session.manageShops) throw new Error("Only a PrintEase admin can transfer staff.");
    requireManager(backend, toShop);
    if (toShop === fromShop) throw new Error("Choose a different printing shop.");
  }
  if (uid === backend.session.uid && !backend.session.manageShops) throw new Error("Ask a PrintEase admin to remove your own access.");
  const db = backend.db;
  const ref = doc(db, "shopStaff", uid);
  await timeout(runTransaction(db, async tx => {
    const assignment = (await tx.get(ref)).data();
    if (!assignment && toShop === null) return;
    if (toShop !== null && assignment?.shopId === assignmentId(toShop)) return;
    if (assignment?.shopId !== assignmentId(fromShop)) throw new Error("This staff assignment has changed. Reload the staff list.");
    if (toShop === null) {
      tx.delete(ref);
      return;
    }
    const destination = await tx.get(doc(db, "shops", assignmentId(toShop)));
    const profile = toShop ? destination : await tx.get(doc(db, ...shopSettingsPath("")));
    if (!destination.exists() || profile.data()?.archived) throw new Error("Choose an active printing shop.");
    tx.update(ref, { shopId: assignmentId(toShop) });
  }));
}

export async function addShopColleague(backend, shopId, uid, name) {
  requireManager(backend, shopId);
  if (!uid || uid === backend.session.uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    throw new Error("Enter another staff member’s PrintEase Account ID.");
  }
  const ref = doc(backend.db, "shopStaff", uid);
  try {
    await timeout(setDoc(ref, { shopId: assignmentId(shopId), ...(name ? { name } : {}) }));
  } catch (error) {
    if (error.code === "permission-denied") throw new Error("This account could not be added. Check the Account ID or ask your PrintEase admin.");
    throw error;
  }
}

function requireManager(backend, shopId) {
  const session = backend.session;
  const admin = session?.manageShops && backend.staffManagementAvailable;
  const staff = backend.staffDelegationAvailable && session?.admin && session.shopId === shopId;
  if (!admin && !staff) throw new Error("You can manage staff for an authorized printing shop.");
  if (shopId ? !validShopId(shopId) : !backend.nanoStaffAvailable) throw new Error("Choose a printing shop.");
}
