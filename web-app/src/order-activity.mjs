import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { shopPath } from "./shop-scope.mjs";

export const canUseMessages = session => !!session && !session.manageShops;
export const millis = value => value?.toMillis?.() ?? value ?? 0;
export const threadKey = (kind, id) => kind + "--" + id;
export const scopedKey = (shopId, key) => shopId ? shopId + "--" + key : key;
const record = snapshot => snapshot.docs.map(item => ({ id: item.id, ...item.data() }));

export function watchActivity(db, shopId, session, next, error) {
  const rows = collection(db, ...shopPath(shopId, "threadActivity"));
  const source = session.admin ? rows : query(rows, where("ownerId", "==", session.uid));
  return onSnapshot(source, snapshot => next(record(snapshot)), error);
}

export function watchReads(db, uid, next, error) {
  const ref = collection(db, "users", uid, "threadReads");
  return onSnapshot(ref, snapshot => next(record(snapshot)), error);
}

export function saveRead(db, uid, key) {
  return setDoc(doc(db, "users", uid, "threadReads", key), { seenAt: serverTimestamp() });
}

export function writeActivity(tx, db, shopId, kind, id, ownerId, field, metadata = {}) {
  const ref = doc(db, ...shopPath(shopId, "threadActivity", threadKey(kind, id)));
  tx.set(ref, {
    kind, id, ownerId, [field]: serverTimestamp(),
    ...(shopId ? metadata : {})
  }, { merge: true });
}
