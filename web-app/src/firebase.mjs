import { attachmentEntries, sameAttachments, requireBatchRanges, requestOutOfStock, uploadRequestFiles } from "./attachment.mjs";
import { requiresPaperQuote } from "./paper.mjs";
import { newReview, canAccept, reviewUpdate } from "./review.mjs";
import { HostedDocuments } from "./documents.mjs";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, getIdTokenResult, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, sendPasswordResetEmail, signOut, browserLocalPersistence, inMemoryPersistence, setPersistence } from "firebase/auth";
import { getFirestore, collection, query, where, orderBy, limit, onSnapshot, doc, getDocFromServer, getDocsFromServer, setDoc, runTransaction } from "firebase/firestore";
import { getStorage, ref, getBytes } from "firebase/storage";
import { dayKey, canTransition, makeOrder, online, timeout, MAX_BYTES, validateOptions, defaultShop, validateShop, queueStatus, sameOptions, validPickupTime } from "./model.mjs";
import { NANO_SHOP_ID, shopPath, shopSettingsPath, validShopId } from "./shop-scope.mjs";
import { shopMediaId } from "./shop-media.mjs";
import { addShopColleague, changeStaffShop, staffForShop } from "./staff-access.mjs";
function writeShopProfile(tx, db, target, shopId, previous, updated) {
  tx.set(target, updated);
  if (Object.hasOwn(previous, "customServices") || Object.hasOwn(updated, "customServices")) {
    tx.set(doc(db, "shopServiceCatalogs", shopId || NANO_SHOP_ID), {
      version: updated.version,
      customServices: updated.customServices ?? {}
    });
  }
}

class FirebaseBackend {
  constructor(config, change, documents = new HostedDocuments()) {
    this.documents = documents;
    this.app = initializeApp(config);
    this.auth = getAuth(this.app);
    this.db = getFirestore(this.app);
    this.storage = getStorage(this.app);
    this.change = change;
    this.mode = "live";
    this.session = null;
    this.generation = 0;
    this.orders = [];
    this.cache = false;
    this.error = null;
    this.settings = defaultShop();
    this.shopId = "";
    this.shopsAvailable = false;
    this.shopArchiveAvailable = false;
    this.nanoStaffAvailable = false;
    this.staffManagementAvailable = false;
    this.staffDelegationAvailable = false;
    this.shopAlertsAvailable = false;
    this.scopedPushAvailable = false;
    this.scopedServicesAvailable = false;
    this.shopCatalogAvailable = false;
    this.settingsError = null;
    this.queueStatus = null;
    this.reviewAvailable = false;
    this.customAddonsAvailable = false;
    this.paperSizesAvailable = false;
    this.printToolsAvailable = false;
  }
  async init() {
    try {
      await setPersistence(this.auth, browserLocalPersistence);
    } catch {
      await setPersistence(this.auth, inMemoryPersistence);
      this.persistenceWarning = "This browser cannot keep your session. You may need to sign in again after closing it.";
    }
    this.unAuth = onAuthStateChanged(this.auth, (user) => this.bind(user));
  }
  async bind(user, selectedShop) {
    const previous = { session: this.session, orders: this.orders, settings: this.settings }, generation = ++this.generation;
    this.unOrders?.();
    this.unSettings?.();
    this.unQueueStatus?.();
    this.unQueueSource?.();
    this.unStaff?.();
    this.unOrders = null;
    this.unSettings = null;
    if (!user) {
      this.orders = [];
      this.session = null;
      this.settings = defaultShop();
      this.shopId = "";
      this.shopsAvailable = false;
      this.shopArchiveAvailable = false;
      this.nanoStaffAvailable = false;
      this.staffManagementAvailable = false;
      this.staffDelegationAvailable = false;
      this.shopAlertsAvailable = false;
      this.scopedPushAvailable = false;
      this.scopedServicesAvailable = false;
      this.shopCatalogAvailable = false;
      this.queueStatus = null;
      this.settingsError = null;
      this.error = null;
      this.cache = false;
      this.reviewAvailable = false;
      this.customAddonsAvailable = false;
      this.paperSizesAvailable = false;
      this.printToolsAvailable = false;
      this.emit();
      return;
    }
    const same = previous.session?.uid === user.uid;
    if (!same) {
      this.orders = [];
      this.session = null;
      this.settings = defaultShop();
      this.shopId = "";
      this.shopsAvailable = false;
      this.shopArchiveAvailable = false;
      this.nanoStaffAvailable = false;
      this.staffManagementAvailable = false;
      this.staffDelegationAvailable = false;
      this.shopAlertsAvailable = false;
      this.scopedPushAvailable = false;
      this.scopedServicesAvailable = false;
      this.shopCatalogAvailable = false;
      this.queueStatus = null;
      this.settingsError = null;
      this.error = null;
      this.cache = false;
      this.reviewAvailable = false;
      this.customAddonsAvailable = false;
      this.paperSizesAvailable = false;
      this.printToolsAvailable = false;
      this.change({ session: null, orders: [], ready: false, syncError: null });
    }
    try {
      const token = await timeout(getIdTokenResult(user, true));
      let consoleAdmin = false;
      if (token.claims.admin !== true) try {
        const role = await timeout(getDocFromServer(doc(this.db, "admins", user.uid)), 1e4);
        consoleAdmin = role.data()?.enabled === true;
      } catch {
      }
      const manageShops = token.claims.admin === true || consoleAdmin;
      const assignmentRef = doc(this.db, "shopStaff", user.uid);
      const capability = name => timeout(getDocFromServer(doc(this.db, "capabilities", name)), 6000)
        .then(() => true, () => false);
      const [
        shopsAvailable, staffId, canArchive, nanoStaffAvailable,
        staffManagementAvailable, shopAlertsAvailable, staffDelegationAvailable,
        scopedServicesAvailable, shopCatalogAvailable, scopedPushAvailable
      ] = await Promise.all([
        capability("multi-shop-v1"),
        timeout(getDocFromServer(assignmentRef), 6000).then(snap => snap.data()?.shopId, () => ""),
        manageShops && capability("shop-admin-v2"),
        capability("nano-staff-v1"),
        capability("staff-management-v1"),
        capability("shop-alerts-v1"),
        capability("staff-delegation-v1"),
        capability("scoped-services-v1"),
        capability("shop-catalog-v1"),
        capability("scoped-push-v1")
      ]);
      if (generation !== this.generation) return;
      const assignedNano = shopsAvailable && nanoStaffAvailable && staffId === NANO_SHOP_ID
        && (await timeout(getDocFromServer(doc(this.db, "shops", NANO_SHOP_ID)), 6000).then(record => record.exists(), () => false));
      if (generation !== this.generation) return;
      const assignedShop = shopsAvailable && validShopId(staffId) ? staffId : "";
      const isAdmin = manageShops || assignedNano || !!assignedShop;
      let preferredShop;
      try { preferredShop = globalThis.localStorage?.getItem("pe_shop_" + user.uid); } catch {}
      preferredShop = selectedShop ?? preferredShop;
      const shopId = manageShops ? ""
        : assignedShop || (shopsAvailable && !isAdmin && validShopId(preferredShop) ? preferredShop : "");
      if (!same || previous.session.admin !== isAdmin || previous.session.shopId !== shopId ||
          previous.session.manageShops !== manageShops) {
        this.orders = [];
        this.queueStatus = null;
        this.settings = shopId ? { ...defaultShop(), name: "Selected print shop", address: "Loading pickup details…", pickupHours: "Loading…", contactEmail: "", acceptingOrders: false } : defaultShop();
        this.settingsError = shopId ? "Loading shop details…" : null;
        this.error = null;
        this.cache = false;
      }
      this.shopId = shopId;
      this.shopsAvailable = shopsAvailable;
      this.shopArchiveAvailable = canArchive;
      this.nanoStaffAvailable = nanoStaffAvailable;
      this.staffManagementAvailable = staffManagementAvailable;
      this.staffDelegationAvailable = staffDelegationAvailable;
      this.shopAlertsAvailable = shopAlertsAvailable;
      this.scopedPushAvailable = scopedPushAvailable;
      this.scopedServicesAvailable = scopedServicesAvailable;
      this.shopCatalogAvailable = shopCatalogAvailable;
      this.session = {
        uid: user.uid,
        name: user.displayName || user.email?.split("@")[0] || "Customer",
        email: user.email,
        admin: isAdmin,
        manageShops,
        assignedShop,
        shopId,
        photoUrl: user.photoURL || null,
        provider: user.providerData?.some((p) => p.providerId === "google.com") ? "google" : "email"
      };
      this.emit();
      if (staffManagementAvailable) {
        this.unStaff = onSnapshot(assignmentRef, { includeMetadataChanges: true }, snapshot => {
          if (generation !== this.generation || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
          if ((snapshot.data()?.shopId || "") !== (staffId || "")) this.bind(user);
        }, () => {});
      }
      timeout(getDocFromServer(doc(this.db, "capabilities", "print-review-v1")), 10000).then(() => {
        if (generation === this.generation) {
          this.reviewAvailable = true;
          this.emit();
        }
      }).catch(() => {});
      timeout(getDocFromServer(doc(this.db, "capabilities", "print-custom-addon-v1")), 10000).then(() => {
        if (generation === this.generation) {
          this.customAddonsAvailable = true;
          this.emit();
        }
      }).catch(() => {});
      timeout(getDocFromServer(doc(this.db, "capabilities", "paper-sizes-v1")), 10000).then(() => {
        if (generation === this.generation) {
          this.paperSizesAvailable = true;
          this.emit();
        }
      }).catch(() => {});
      timeout(getDocFromServer(doc(this.db, "capabilities", "print-tools-v1")), 10000).then(() => {
        if (generation === this.generation) {
          this.printToolsAvailable = true;
          this.emit();
        }
      }).catch(() => {});
      if (!manageShops) this.bindQueue(generation, isAdmin);
      this.unSettings = onSnapshot(doc(this.db, ...shopSettingsPath(shopId)), { includeMetadataChanges: true }, (snapshot) => {
        if (generation !== this.generation) return;
        try {
          if (shopId && !snapshot.exists()) throw new Error("This shop is unavailable.");
          this.settings = validateShop(snapshot.exists() ? snapshot.data() : defaultShop());
          this.settingsError = null;
        } catch {
          this.settingsError = "The shop details could not be read. Contact the shop before submitting.";
        }
        this.emit();
      }, () => {
        if (generation !== this.generation) return;
        this.settingsError = "Order tracking is not ready. Your PDF can stay selected; contact the shop before sending.";
        this.emit();
      });
      if (manageShops) return;
      let q = collection(this.db, ...shopPath(shopId, "orders"));
      q = this.session.admin ? query(q, orderBy("createdAt", "desc"), limit(500)) : query(q, where("ownerId", "==", user.uid), orderBy("createdAt", "desc"), limit(500));
      this.unOrders = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
        if (generation !== this.generation) return;
        this.orders = snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).filter((o) => {
          try {
            validateOptions(o.options);
            return true;
          } catch {
            return false;
          }
        });
        this.cache = snapshot.metadata.fromCache;
        this.error = snapshot.size === 500 ? "Showing the latest 500 requests." : this.orders.length !== snapshot.size ? "Some saved requests could not be read. Contact the shop." : null;
        this.emit();
      }, () => {
        if (generation !== this.generation) return;
        this.error = "Orders could not sync. Check your connection, then check Orders again. If this continues, contact the shop.";
        this.emit();
      });
    } catch (error) {
      if (generation !== this.generation) return;
      if (same) {
        this.session = previous.session;
        this.orders = previous.orders;
        this.settings = previous.settings;
        this.cache = true;
        this.error = "Could not refresh. Showing saved orders; reconnect to sync.";
        this.emit();
      } else this.change({ session: null, orders: [], ready: true, syncError: "Could not restore the account. Check your connection and sign in again." });
    }
  }
  async bindQueue(generation, admin) {
    const shopId = this.shopId;
    const target = doc(this.db, ...shopPath(shopId, "queueStatus", "current"));
    try { await timeout(getDocFromServer(target), 10000); }
    catch { return; }
    if (generation !== this.generation) return;
    this.unQueueStatus = onSnapshot(target, snapshot => {
      if (generation !== this.generation) return;
      this.queueStatus = snapshot.data() ?? null;
      this.emit();
    }, () => {});
    if (!admin) return;
    let lastKey, observedAt = 0;
    const source = query(collection(this.db, ...shopPath(shopId, "orders")), where("status", "in", ["Accepted", "Printing"]));
    // Report only server-confirmed snapshots. Older observations cannot overwrite newer ones.
    this.unQueueSource = onSnapshot(source, { includeMetadataChanges: true }, snapshot => {
      if (generation !== this.generation || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const next = queueStatus(snapshot.docs.map(item => item.data()), observedAt = Math.max(Date.now(), observedAt + 1));
      const key = next.waiting + ":" + next.printing;
      if (key === lastKey) return;
      lastKey = key;
      timeout(runTransaction(this.db, async tx => {
        const previous = (await tx.get(target)).data();
        if (generation === this.generation && (previous?.checkedAt ?? 0) < next.checkedAt) tx.set(target, next);
      })).catch(() => { if (lastKey === key) lastKey = null; });
    }, () => {});
  }
  emit() {
    this.change({
      session: this.session,
      shopId: this.shopId,
      shopsAvailable: this.shopsAvailable,
      shopArchiveAvailable: this.shopArchiveAvailable,
      nanoStaffAvailable: this.nanoStaffAvailable,
      staffManagementAvailable: this.staffManagementAvailable,
      staffDelegationAvailable: this.staffDelegationAvailable,
      shopAlertsAvailable: this.shopAlertsAvailable,
      scopedPushAvailable: this.scopedPushAvailable,
      scopedServicesAvailable: this.scopedServicesAvailable,
      shopCatalogAvailable: this.shopCatalogAvailable,
      orders: this.orders,
      ready: true,
      cached: this.cache,
      settings: this.settings,
      settingsError: this.settingsError,
      queueStatus: this.queueStatus,
      reviewAvailable: this.reviewAvailable,
      customAddonsAvailable: this.customAddonsAvailable,
      paperSizesAvailable: this.paperSizesAvailable,
      printToolsAvailable: this.printToolsAvailable,
      syncError: this.error || this.persistenceWarning || null
    });
  }
  google() {
    online();
    const login = signInWithPopup(this.auth, new GoogleAuthProvider().setCustomParameters({ prompt: "select_account" }));
    return login.then(async (credential) => {
      await this.bind(credential.user);
      return credential;
    });
  }
  async email(email, password, name) {
    online();
    if (!name) {
      const result = await timeout(signInWithEmailAndPassword(this.auth, email.trim(), password));
      await this.bind(result.user);
      return result;
    }
    const credential = await timeout(createUserWithEmailAndPassword(this.auth, email.trim(), password));
    await timeout(updateProfile(credential.user, { displayName: name.trim() }));
    await this.bind(credential.user);
  }
  reset(email) {
    online();
    return timeout(sendPasswordResetEmail(this.auth, email.trim()));
  }
  async signOut() {
    this.unOrders?.();
    this.orders = [];
    this.error = null;
    this.cache = false;
    await signOut(this.auth);
  }
  refresh() {
    return this.bind(this.auth.currentUser);
  }
  async enrollPickupRecipient(shopId, request = null) {
    const session = this.session;
    if (!this.scopedPushAvailable || !session || session.admin || !validShopId(shopId)) return false;
    const ref = doc(this.db, ...shopPath(shopId, "pickupRecipients", session.uid));
    if ((await timeout(getDocFromServer(ref), 6000)).exists()) return true;
    if (!request) {
      const kinds = ["orders", "serviceRequests"];
      const candidates = await Promise.all(kinds.map(async kind => {
        const owned = query(collection(this.db, ...shopPath(shopId, kind)), where("ownerId", "==", session.uid), limit(1));
        const snapshot = await timeout(getDocsFromServer(owned), 6000);
        return snapshot.docs[0] ? { kind, id: snapshot.docs[0].id } : null;
      }));
      request = candidates.find(Boolean);
    }
    if (!request || this.session?.uid !== session.uid || this.auth.currentUser?.uid !== session.uid) return false;
    await timeout(setDoc(ref, request), 6000);
    return true;
  }
  async shops() {
    if (!this.shopsAvailable || !this.session) throw new Error("The shop directory is unavailable.");
    const mediaPromise = this.documents.shopMedia().catch(() => []);
    const entry = (id, settings, media) => ({
      ...validateShop(settings), id, media: media.find(item => item.id === shopMediaId(id))
    });
    if (this.session.admin && !this.session.manageShops) {
      const id = this.shopId;
      const [record, media] = await Promise.all([timeout(getDocFromServer(doc(this.db, ...shopSettingsPath(id)))), mediaPromise]);
      return record.exists() ? [entry(id, record.data(), media)] : id ? [] : [entry("", defaultShop(), media)];
    }
    const [snap, nano, media] = await Promise.all([
      timeout(getDocsFromServer(query(collection(this.db, "shops"), orderBy("name")))),
      timeout(getDocFromServer(doc(this.db, ...shopSettingsPath("")))),
      mediaPromise
    ]);
    if (this.session?.manageShops && this.nanoStaffAvailable && !snap.docs.some(record => record.id === NANO_SHOP_ID)) {
      await this.assignShopStaff("");
    }
    const records = snap.docs.filter(record => record.id !== NANO_SHOP_ID);
    return [entry("", nano.exists() ? nano.data() : defaultShop(), media), ...records.map(record => entry(record.id, record.data(), media))];
  }
  async assignShopStaff(shopId, staffUid = "", staffName = "") {
    online();
    const name = staffName.trim();
    if (name.length > 100) throw new Error("Use up to 100 characters for the staff name.");
    if (!this.session?.manageShops) return addShopColleague(this, shopId, staffUid, name);
    if (!this.shopsAvailable) throw new Error("The shop directory is unavailable.");
    if (!shopId && !this.nanoStaffAvailable) throw new Error("Publish the latest Firestore rules before adding Nano staff.");
    if (shopId && !validShopId(shopId)) throw new Error("Choose a printing shop.");
    if ((shopId || staffUid) && (!/^[A-Za-z0-9_-]{1,128}$/.test(staffUid) || staffUid === this.session.uid)) {
      throw new Error("Enter the Firebase UID of a separate staff account.");
    }
    const assignedShopId = shopId || NANO_SHOP_ID;
    const shop = doc(this.db, "shops", assignedShopId);
    const staff = staffUid ? doc(this.db, "shopStaff", staffUid) : null;
    await timeout(runTransaction(this.db, async tx => {
      const [existing, assignment, legacySettings] = await Promise.all([
        tx.get(shop), staff ? tx.get(staff) : null, shopId ? null : tx.get(doc(this.db, ...shopSettingsPath("")))
      ]);
      const profile = shopId ? existing : legacySettings;
      if ((shopId && !existing.exists()) || (staff && profile.data()?.archived)) {
        throw new Error("This shop is no longer available.");
      }
      if (assignment?.exists() && assignment.data().shopId !== assignedShopId) {
        throw new Error("This account is assigned to another shop.");
      }
      if (!existing.exists()) tx.set(shop, { name: defaultShop().name });
      if (staff && !assignment.exists()) tx.set(staff, {
        shopId: assignedShopId,
        ...(this.staffManagementAvailable && name ? { name } : {})
      });
    }));
  }
  staffForShop(shopId) {
    return staffForShop(this, shopId);
  }
  changeStaffShop(uid, fromShop, toShop) {
    return changeStaffShop(this, uid, fromShop, toShop);
  }
  async selectShop(shopId) {
    online();
    if (!this.session || this.session.admin || !this.shopsAvailable || (shopId && !validShopId(shopId))) {
      throw new Error("Choose a shop using a customer account.");
    }
    const { uid } = this.session;
    if (shopId && !(await timeout(getDocFromServer(doc(this.db, "shops", shopId)))).exists()) {
      throw new Error("This shop is no longer available.");
    }
    if (this.session?.uid !== uid) throw new Error("Sign in again before changing shops.");
    try { globalThis.localStorage?.setItem("pe_shop_" + uid, shopId); } catch {}
    await this.bind(this.auth.currentUser, shopId);
    if (this.session?.uid === uid && this.shopId !== shopId) throw new Error("The shop could not be opened. Check your connection and try again.");
  }
  async createShop(shopId, settings, staffUid) {
    online();
    if (!this.shopsAvailable || !this.session?.manageShops) throw new Error("Only the PrintEase admin can add shops.");
    if (!validShopId(shopId) || !/^[A-Za-z0-9_-]{1,128}$/.test(staffUid) || staffUid === this.session.uid) {
      throw new Error("Enter the Firebase UID of a separate shop staff account.");
    }
    const profile = validateShop(settings);
    const shop = doc(this.db, "shops", shopId), assignment = doc(this.db, "shopStaff", staffUid);
    await timeout(runTransaction(this.db, async tx => {
      const [existing, assigned] = await Promise.all([tx.get(shop), tx.get(assignment)]);
      if (existing.exists() && assigned.data()?.shopId === shopId) return;
      if (assigned.exists()) throw new Error("This account already manages a shop. Use a separate staff account.");
      if (existing.exists()) throw new Error("This shop already exists. Open the shop directory.");
      writeShopProfile(tx, this.db, shop, shopId, {}, { ...profile, version: 1, retentionDays: 0 });
      tx.set(assignment, { shopId });
    }));
  }
  async editShop(shopId, fields, version) {
    online();
    if (!this.canEditShop(shopId)) throw new Error("You can edit the details for your own shop.");
    if (shopId && !validShopId(shopId)) throw new Error("Choose a printing shop.");
    const catalogs = ["serviceCatalog", "customServices"].filter(key => Object.hasOwn(fields, key));
    if (catalogs.length && !this.shopCatalogAvailable) {
      throw new Error("Shop services require the latest Firestore rules.");
    }
    const target = doc(this.db, ...shopSettingsPath(shopId));
    await timeout(runTransaction(this.db, async tx => {
      const snapshot = await tx.get(target);
      if (shopId && !snapshot.exists()) throw new Error("This shop is unavailable.");
      const current = snapshot.exists() ? snapshot.data() : defaultShop();
      if (current.archived) throw new Error("This shop has been deleted.");
      const next = validateShop({ ...current, ...fields });
      const keys = ["name", "address", "pickupHours", "contactEmail"];
      const catalogMatches = catalogs.every(key => next[key] === current[key] ||
        (next[key] && current[key] && JSON.stringify(Object.entries(next[key]).sort()) ===
          JSON.stringify(Object.entries(current[key]).sort())));
      if (catalogMatches && keys.every(key => (next[key] || "") === (current[key] || ""))) return;
      if (version !== current.version) throw new Error("Shop details changed. Reopen the shop and try again.");
      const updated = { ...current, ...Object.fromEntries(keys.map(key => [key, next[key]])), version: current.version + 1 };
      for (const key of catalogs) {
        if (next[key] === undefined) delete updated[key];
        else updated[key] = next[key];
      }
      writeShopProfile(tx, this.db, target, shopId, current, updated);
    }));
  }
  async saveShopMedia(shopId, form) {
    online();
    if (!this.canEditShop(shopId)) throw new Error("You can edit the details for your own shop.");
    return this.documents.saveShopMedia(this.auth.currentUser, shopId, form);
  }
  canEditShop(shopId) {
    return this.shopsAvailable && this.session?.admin && (this.session.manageShops || shopId === this.shopId);
  }
  async archiveShop(shopId) {
    online();
    if (!this.session?.manageShops || !this.shopArchiveAvailable) throw new Error("Shop deletion requires the latest Firestore rules and a PrintEase admin.");
    if (shopId && !validShopId(shopId)) throw new Error("Choose a printing shop.");
    const target = doc(this.db, ...shopSettingsPath(shopId));
    await timeout(runTransaction(this.db, async tx => {
      const snapshot = await tx.get(target);
      if (shopId && !snapshot.exists()) throw new Error("This shop is unavailable.");
      const current = snapshot.exists() ? snapshot.data() : defaultShop();
      if (current.archived) return;
      tx.set(target, { ...current, archived: true, acceptingOrders: false, version: current.version + 1 });
    }));
  }
  async submit(draft, onProgress) {
    online();
    const session = this.session;
    const shopId = this.shopId;
    if (!session) throw new Error("Sign in first.");
    requireBatchRanges(draft);
    this.checkPrintTools(draft);
    const attachments = attachmentEntries(draft.attachments);
    const specialPaper = requiresPaperQuote(draft.options.paper) || attachments.length > 0;
    if (specialPaper && !this.paperSizesAvailable) throw new Error("Expanded paper sizes and multi-PDF requests are unavailable. Refresh before submitting.");
    if (draft.otherAddon?.trim() && !this.customAddonsAvailable) {
      throw new Error("Other add-ons are unavailable. Your draft is saved.");
    }
    const review = (draft.addons != null && this.reviewAvailable) || specialPaper || draft.otherAddon?.trim()
      ? newReview(draft.addons ?? [], draft.otherAddon) : null;
    if (draft.addons?.length && !review) throw new Error("Add-ons are unavailable. Refresh before submitting.");
    let order = makeOrder(draft.id, session, draft.pdf, draft.options, this.settings.rates);
    const orderRef = doc(this.db, ...shopPath(shopId, "orders", order.id));
    const matchesDraft = saved => (saved.documentStore !== "hosted" || saved.fileHash === draft.pdf.sha256) &&
      sameOptions(saved.options, draft.options) && JSON.stringify(saved.review?.addons || []) === JSON.stringify(review?.addons || []) &&
      (saved.review?.otherAddon ?? "") === (review?.otherAddon ?? "") && sameAttachments(saved.attachments, attachments);
    const prior = await timeout(getDocFromServer(orderRef));
    if (prior.exists()) {
      const saved = prior.data();
      if (["Cancelled", "Rejected"].includes(saved.status)) throw new Error("This request was closed. Check Orders, then discard the draft to start a new request.");
      if (!matchesDraft(saved)) throw new Error("This request was already submitted with an earlier document or options. Check Orders before starting a new request.");
      return order.id;
    }
    const shop = await timeout(getDocFromServer(doc(this.db, ...shopSettingsPath(shopId))));
    if (shopId && !shop.exists()) throw new Error("Choose an available print shop.");
    const current = validateShop(shop.exists() ? shop.data() : defaultShop());
    if (!current.acceptingOrders) throw new Error("The shop has paused new requests. Your draft is saved.");
    if (current.version !== this.settings.version || JSON.stringify(current.rates) !== JSON.stringify(this.settings.rates)) throw new Error("Shop details or rates changed. Review the updated total and try again.");
    order = makeOrder(draft.id, session, draft.pdf, draft.options, current.rates);
    const user = this.auth.currentUser;
    if (!user || user.uid !== session.uid || this.session?.uid !== session.uid || this.shopId !== shopId) throw new Error("Open the shop again before sending your PDF.");
    if (review) order.review = review;
    if (attachments.length) order.attachments = attachments;
    if (specialPaper) order.estimatedCost = 0;
    Object.assign(order, await uploadRequestFiles(this.documents,user,draft,onProgress,review || shopId ? order.id : null, shopId));
    const { id, ...metadata } = order;
    try {
      await timeout(setDoc(orderRef, metadata));
    } catch (error) {
      const saved = await timeout(getDocFromServer(orderRef), 4000).then(record => record.data(), () => null);
      if (!saved || !matchesDraft(saved) || ["Cancelled", "Rejected"].includes(saved.status)) throw error;
    }
    onProgress(1);
    return id;
  }
  async transition(id, next, note = "") {
    online();
    if (!this.session) throw new Error("Sign in first.");
    const session = this.session;
    const shopId = this.shopId;
    await timeout(runTransaction(this.db, async (tx) => {
      const target = doc(this.db, ...shopPath(shopId, "orders", id)), snapshot = await tx.get(target);
      if (!snapshot.exists()) throw new Error("The order no longer exists.");
      const old = snapshot.data();
      if (!canTransition(old.status, next)) throw new Error("The order changed. Review its latest status.");
      if (!session.admin && !(session.uid === old.ownerId && next === "Cancelled")) throw new Error("You cannot update this order.");
      if (next === "Rejected" && !note.trim()) throw new Error("Give the customer a reason for rejecting the request.");
      const updates = { status: next, note: note.trim().slice(0, 500), updatedAt: Date.now() };
      if (next === "Completed") updates.completedAt = Date.now();
      if (next === "Accepted") {
        if (!canAccept(old)) throw new Error("The customer must approve the final price first.");
        const day = dayKey(), counter = doc(this.db, ...shopPath(shopId, "counters", day)), current = await tx.get(counter), number = (current.data()?.last ?? 0) + 1;
        tx.set(counter, { last: number, orderId: id });
        updates.queue = number;
        updates.queueDay = day;
      }
      tx.update(target, updates);
    }));
  }
  async reviewOrder(id, action, version, input = {}) {
    online();
    const session = this.session;
    const shopId = this.shopId;
    const target = doc(this.db, ...shopPath(shopId, "orders", id));
    const user = this.auth.currentUser;
    if (!session || user?.uid !== session.uid) throw new Error("Sign in to update this request.");
    let changes = {};
    if (action === "revise") {
      const prior = (await timeout(getDocFromServer(target))).data();
      const draft = input.draft;
      requireBatchRanges(draft);
      this.checkPrintTools(draft);
      const attachments = attachmentEntries(draft.attachments);
      if ((requiresPaperQuote(draft.options.paper) || attachments.length) && !this.paperSizesAvailable) throw new Error("Expanded paper sizes and multi-PDF requests are unavailable. Refresh before submitting.");
      // The transaction may have committed before the network acknowledged it.
      if (prior?.ownerId === session.uid && prior.review?.stage === "revised" &&
          prior.review.version === version + 1 && prior.fileHash === draft.pdf.sha256 &&
          prior.fileName === draft.pdf.name.slice(0, 255) && sameOptions(prior.options, draft.options) &&
          sameAttachments(prior.attachments, attachments)) return;
      reviewUpdate(prior, session, action, version);
      const settings = await timeout(getDocFromServer(doc(this.db, ...shopSettingsPath(shopId))));
      if (shopId && !settings.exists()) throw new Error("This shop is unavailable.");
      const shop = validateShop(settings.exists() ? settings.data() : defaultShop());
      if (shop.version !== this.settings.version) throw new Error("Shop rates changed. Review the new estimate.");
      const { fileName, options, pricing, estimatedCost } = makeOrder(id, session, draft.pdf, draft.options, shop.rates);
      changes = { fileName, options, pricing, estimatedCost: requiresPaperQuote(options.paper) || attachments.length ? 0 : estimatedCost, attachments,
        ...await uploadRequestFiles(this.documents,user,draft,input.onProgress ?? (() => {}),id,shopId) };
    }
    await timeout(runTransaction(this.db, async tx => {
      if (this.auth.currentUser?.uid !== session.uid) throw new Error("Your account changed. Sign in again.");
      const order = (await tx.get(target)).data();
      const review = reviewUpdate(order, session, action, version, input);
      tx.update(target, { ...changes, review, updatedAt: Date.now() });
    }));
  }
  async cleanupPdf(id) {
    if (this.shopId) throw new Error("PDF cleanup is unavailable for this shop.");
    if (!this.session?.admin) throw new Error("Only the shop can remove an expired PDF.");
    return this.documents.cleanup(this.auth.currentUser, id);
  }
  checkPrintTools(draft) {
    const files = [draft, ...(draft.attachments ?? [])];
    if (!this.printToolsAvailable && files.some(file => file.options.actualSize)) throw new Error("Actual-size printing is unavailable. Choose Fit to paper or refresh.");
    if (requestOutOfStock(draft, this.settings)) throw new Error("A selected paper size is out of stock. Choose a different size.");
  }
  async markPrinted(id, index, checked) {
    online();
    if (!this.session?.admin || !this.printToolsAvailable) throw new Error("The print checklist is unavailable.");
    const target = doc(this.db, ...shopPath(this.shopId, "orders", id));
    await timeout(runTransaction(this.db, async tx => {
      const order = (await tx.get(target)).data();
      if (order?.status !== "Printing" || !Number.isInteger(index) || index < 0 || index > (order.attachments?.length ?? 0)) throw new Error("Refresh this request before updating its checklist.");
      const printed = new Set(order.printedFiles ?? []);
      if (checked) printed.add(index);
      else printed.delete(index);
      tx.update(target, { printedFiles: [...printed].sort(), updatedAt: Date.now() });
    }));
  }
  async setPickupTime(id, time) {
    online();
    if (!this.session?.admin) throw new Error("Only the shop can set a pickup estimate.");
    if (!validPickupTime(time)) throw new Error("Choose a pickup time within the next seven days.");
    const target = doc(this.db, ...shopPath(this.shopId, "orders", id));
    await timeout(runTransaction(this.db, async (tx) => {
      const snap = await tx.get(target);
      if (!snap.exists() || !["Pending", "Accepted", "Printing"].includes(snap.data().status)) throw new Error("This request no longer needs a pickup estimate.");
      tx.update(target, { expectedReadyAt: time, updatedAt: Date.now() });
    }));
  }
  async saveSettings(settings) {
    online();
    if (!this.session?.admin) throw new Error("Administrator access is required.");
    validateShop(settings);
    const shopId = this.shopId;
    const target = doc(this.db, ...shopSettingsPath(shopId));
    await timeout(runTransaction(this.db, async (tx) => {
      const snapshot = await tx.get(target);
      if (shopId && !snapshot.exists()) throw new Error("This shop is unavailable.");
      const old = snapshot.exists() ? snapshot.data() : defaultShop();
      if (old.version !== settings.version) throw new Error("Shop details changed. Refresh and try again.");
      writeShopProfile(tx, this.db, target, shopId, old, { ...settings, version: old.version + 1 });
    }));
  }
  async bytes(order, index = 0) {
    online();
    if (order.documentDeletedAt) throw new Error("This PDF was removed under the shop\u2019s retention policy. Your order history is saved.");
    if (order.documentStore === "hosted") return this.documents.bytes(this.auth.currentUser, order, index, this.shopId);
    if (index) throw new Error("This PDF is unavailable.");
    try {
      return new Uint8Array(await timeout(getBytes(ref(this.storage, order.storagePath), MAX_BYTES), 6e4));
    } catch (e) {
      if (e.code === "storage/unknown") throw new Error("PDF preview could not load. Check the Storage bucket CORS setup and your connection.");
      throw e;
    }
  }
  close() {
    this.generation++;
    this.unAuth?.();
    this.unOrders?.();
    this.unSettings?.();
    this.unQueueStatus?.();
    this.unQueueSource?.();
    this.unStaff?.();
  }
}
export {
  FirebaseBackend
};
