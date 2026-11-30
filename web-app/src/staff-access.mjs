import { collection, doc, getDocsFromServer, query, runTransaction, where } from "firebase/firestore";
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
    requireManager(backend, toShop);
    if (toShop === fromShop) throw new Error("Choose a different printing shop.");
  }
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

function requireManager(backend, shopId) {
  if (!backend.session?.manageShops || !backend.staffManagementAvailable) {
    throw new Error("Staff management requires the latest Firestore rules and a PrintEase admin.");
  }
  if (shopId ? !validShopId(shopId) : !backend.nanoStaffAvailable) throw new Error("Choose a printing shop.");
}
