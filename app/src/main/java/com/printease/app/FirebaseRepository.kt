package com.printease.app

import android.content.Context
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Source
import com.google.firebase.storage.FirebaseStorage
import java.io.File
import java.util.UUID
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.tasks.await

class FirebaseRepository(private val context: Context) : ShopRepository {
    private val auth = FirebaseAuth.getInstance()
    private val db = FirebaseFirestore.getInstance()
    private val storage by lazy { FirebaseStorage.getInstance() }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val cache = File(context.cacheDir, "previews").apply { mkdirs() }
    private val mutable = MutableStateFlow(ShopState(connecting = true))
    override val state: StateFlow<ShopState> = mutable
    private var listener: ListenerRegistration? = null
    private var sessionJob: Job? = null
    private var settingsListener: ListenerRegistration? = null
    private var queueListener: ListenerRegistration? = null
    private var queueSourceListener: ListenerRegistration? = null
    private var generation = 0L
    private var shopGeneration = 0L
    private var directoryListener: ListenerRegistration? = null
    private var nanoProfileListener: ListenerRegistration? = null
    private var staffListener: ListenerRegistration? = null
    private val preferences =
        context.getSharedPreferences("selected-print-shop", Context.MODE_PRIVATE)

    private fun stopShopListeners() {
        shopGeneration++
        settingsListener?.remove()
        queueListener?.remove()
        queueSourceListener?.remove()
        listener?.remove()
        settingsListener = null
        queueListener = null
        queueSourceListener = null
        listener = null
    }

    private fun bindDirectory(currentGeneration: Long) {
        var nano = PrintShop(NANO_SHOP, ShopSettings())
        var additional = emptyList<PrintShop>()
        mutable.value = mutable.value.copy(directoryLoading = true)
        nanoProfileListener =
            db.shopProfile(NANO_SHOP).addSnapshotListener { snapshot, error ->
                if (error == null && snapshot != null && generation == currentGeneration) {
                    runCatching { ShopSettings.fromMap(snapshot.data) }
                        .onSuccess {
                            nano = PrintShop(NANO_SHOP, it, snapshot.getBoolean("archived") == true)
                            mutable.value = mutable.value.copy(shops = listOf(nano) + additional)
                        }
                }
            }
        directoryListener =
            db.collection("shops").orderBy("name").addSnapshotListener(MetadataChanges.INCLUDE) {
                snapshot,
                error ->
                if (generation != currentGeneration) return@addSnapshotListener
                if (error != null) {
                    mutable.value =
                        mutable.value.copy(
                            directoryLoading = false,
                            directoryError =
                                "Could not refresh printing shops. Check your connection.",
                        )
                } else if (snapshot != null) {
                    additional =
                        snapshot.documents
                            .filter { it.id != NANO_SHOP && validShopId(it.id) }
                            .mapNotNull { doc ->
                                runCatching {
                                        PrintShop(
                                            doc.id,
                                            ShopSettings.fromMap(doc.data),
                                            doc.getBoolean("archived") == true,
                                        )
                                    }
                                    .getOrNull()
                            }
                    mutable.value =
                        mutable.value.copy(
                            shops = listOf(nano) + additional,
                            directoryLoading =
                                snapshot.metadata.isFromCache && additional.isEmpty(),
                            directoryError = null,
                        )
                }
            }
    }

    override fun selectShop(id: String) {
        val before = mutable.value
        val session = requireNotNull(before.session)
        check(!session.admin || session.manageShops)
        val selected =
            before.shops.firstOrNull { it.id == id } ?: error("This printing shop is unavailable.")
        if (session.shopId == id) return
        val next = session.copy(shopId = id)
        if (!session.admin) preferences.edit().putString(session.uid, id).apply()
        mutable.value =
            before.copy(
                session = next,
                orders = emptyList(),
                settings = selected.settings,
                queueStatus = null,
                syncError = null,
                cached = false,
                settingsError = null,
                shopArchived = selected.archived,
                shopLoading = true,
            )
        bindShop(next)
    }

    private fun bindShop(session: Session) {
        stopShopListeners()
        val binding = shopGeneration
        val id = session.shopId
        mutable.value = mutable.value.copy(shopLoading = true)
        settingsListener =
            db.shopProfile(id).addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                if (shopGeneration != binding) return@addSnapshotListener
                val invalid = "Shop details could not sync. Refresh before submitting a request."
                if (error != null || snapshot == null || id != NANO_SHOP && !snapshot.exists()) {
                    mutable.value = mutable.value.copy(settingsError = invalid, shopLoading = false)
                } else {
                    runCatching { ShopSettings.fromMap(snapshot.data) }
                        .onSuccess {
                            mutable.value =
                                mutable.value.copy(
                                    settings = it,
                                    settingsError = null,
                                    settingsCached = snapshot.metadata.isFromCache,
                                    shopLoading = false,
                                    shopArchived = snapshot.getBoolean("archived") == true,
                                )
                        }
                        .onFailure {
                            mutable.value =
                                mutable.value.copy(settingsError = invalid, shopLoading = false)
                        }
                }
            }
        if (session.manageShops) return
        scope.launch { bindQueue(binding, session.admin, id) }
        val orders = db.shopCollection(id, "orders")
        val query =
            (if (session.admin) orders else orders.whereEqualTo("ownerId", session.uid))
                .orderBy("createdAt", com.google.firebase.firestore.Query.Direction.DESCENDING)
                .limit(500)
        listener =
            query.addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                if (binding != shopGeneration) return@addSnapshotListener
                if (error != null) {
                    mutable.value =
                        mutable.value.copy(
                            syncError =
                                "Orders could not sync. Check your connection and permissions."
                        )
                } else if (snapshot != null) {
                    val parsed =
                        snapshot.documents.mapNotNull { doc ->
                            runCatching { PrintOrder.fromMap(doc.id, doc.data.orEmpty(), id) }
                                .getOrNull()
                        }
                    mutable.value =
                        mutable.value.copy(
                            orders = parsed,
                            cached = snapshot.metadata.isFromCache,
                            syncError =
                                when {
                                    parsed.size != snapshot.size() ->
                                        "Some saved orders could not be read."
                                    snapshot.size() >= 500 ->
                                        "Showing the latest 500 orders. Use History to find older orders."
                                    else -> null
                                },
                        )
                }
            }
    }

    private val authListener =
        FirebaseAuth.AuthStateListener { firebaseAuth ->
            val previous = mutable.value
            val currentGeneration = ++generation
            sessionJob?.cancel()
            stopShopListeners()
            directoryListener?.remove()
            directoryListener = null
            nanoProfileListener?.remove()
            nanoProfileListener = null
            staffListener?.remove()
            staffListener = null
            val user = firebaseAuth.currentUser
            if (user == null) mutable.value = ShopState()
            else
                sessionJob =
                    scope.launch {
                        if (previous.session?.uid != user.uid)
                            mutable.value = ShopState(connecting = true)
                        try {
                            val token = withTimeout(20000) { user.getIdToken(true).await() }
                            val consoleAdmin =
                                runCatching {
                                        withTimeout(10000) {
                                            db.collection("admins")
                                                .document(user.uid)
                                                .get(Source.SERVER)
                                                .await()
                                                .getBoolean("enabled") == true
                                        }
                                    }
                                    .getOrDefault(false)
                            val manageShops = token.claims["admin"] == true || consoleAdmin
                            val assignment =
                                withTimeout(10000) {
                                    db.collection("shopStaff")
                                        .document(user.uid)
                                        .get(Source.SERVER)
                                        .await()
                                }
                            val staffShop =
                                assignment.getString("shopId")?.takeIf {
                                    !manageShops && validShopId(it)
                                }
                            val selected =
                                preferences.getString(user.uid, NANO_SHOP)?.takeIf(::validShopId)
                                    ?: NANO_SHOP
                            val session =
                                Session(
                                    user.uid,
                                    user.displayName?.takeIf { it.isNotBlank() }
                                        ?: user.email.orEmpty().substringBefore('@'),
                                    user.email.orEmpty(),
                                    manageShops || staffShop != null,
                                    user.photoUrl?.toString(),
                                    user.providerData.any { it.providerId == "google.com" },
                                    manageShops,
                                    staffShop
                                        ?: if (manageShops) {
                                            previous.session
                                                ?.takeIf { it.uid == user.uid && it.manageShops }
                                                ?.shopId ?: NANO_SHOP
                                        } else selected,
                                )
                            if (
                                generation != currentGeneration || auth.currentUser?.uid != user.uid
                            )
                                return@launch
                            mutable.value =
                                if (
                                    previous.session?.uid == session.uid &&
                                        previous.session.admin == session.admin &&
                                        previous.session.manageShops == session.manageShops &&
                                        previous.session.shopId == session.shopId
                                )
                                    previous.copy(session = session, connecting = false)
                                else ShopState(session = session)
                            scope.launch {
                                val available =
                                    try {
                                        withTimeout(10000) {
                                            db.collection("capabilities")
                                                .document("print-review-v1")
                                                .get(Source.SERVER)
                                                .await()
                                        }
                                        true
                                    } catch (_: FirebaseFirestoreException) {
                                        false
                                    } catch (_: TimeoutCancellationException) {
                                        false
                                    }
                                if (
                                    generation == currentGeneration &&
                                        auth.currentUser?.uid == user.uid
                                )
                                    mutable.value = mutable.value.copy(reviewAvailable = available)
                            }
                            scope.launch {
                                val available =
                                    try {
                                        withTimeout(10000) {
                                            db.collection("capabilities")
                                                .document("paper-sizes-v1")
                                                .get(Source.SERVER)
                                                .await()
                                        }
                                        true
                                    } catch (_: FirebaseFirestoreException) {
                                        false
                                    } catch (_: TimeoutCancellationException) {
                                        false
                                    }
                                if (
                                    generation == currentGeneration &&
                                        auth.currentUser?.uid == user.uid
                                )
                                    mutable.value =
                                        mutable.value.copy(paperSizesAvailable = available)
                            }
                            scope.launch {
                                val available =
                                    try {
                                        withTimeout(10000) {
                                            db.collection("capabilities")
                                                .document("print-tools-v1")
                                                .get(Source.SERVER)
                                                .await()
                                        }
                                        true
                                    } catch (_: FirebaseFirestoreException) {
                                        false
                                    } catch (_: TimeoutCancellationException) {
                                        false
                                    }
                                if (
                                    generation == currentGeneration &&
                                        auth.currentUser?.uid == user.uid
                                )
                                    mutable.value =
                                        mutable.value.copy(printToolsAvailable = available)
                            }
                            bindShop(session)
                            if (staffShop == null) bindDirectory(currentGeneration)
                            staffListener =
                                assignment.reference.addSnapshotListener { snapshot, error ->
                                    if (
                                        error == null &&
                                            snapshot != null &&
                                            !snapshot.metadata.isFromCache &&
                                            generation == currentGeneration &&
                                            snapshot.getString("shopId") !=
                                                assignment.getString("shopId")
                                    )
                                        scope.launch { refresh() }
                                }
                            if (!session.admin && PickupAlerts.enabled(context))
                                scope.launch { runCatching { PickupAlerts.register(context) } }
                        } catch (e: CancellationException) {
                            throw e
                        } catch (_: Exception) {
                            if (
                                generation == currentGeneration && auth.currentUser?.uid == user.uid
                            )
                                mutable.value =
                                    if (previous.session?.uid == user.uid)
                                        previous.copy(
                                            cached = true,
                                            syncError =
                                                "Could not refresh. Showing saved orders; reconnect and tap Refresh.",
                                        )
                                    else
                                        ShopState(
                                            syncError =
                                                "Could not restore your account. Check your connection and sign in again."
                                        )
                        }
                    }
        }

    init {
        auth.addAuthStateListener(authListener)
    }

    override suspend fun signIn(email: String, password: String, name: String?) {
        if (name == null)
            withTimeout(25000) { auth.signInWithEmailAndPassword(email.trim(), password).await() }
        else {
            val result =
                withTimeout(25000) {
                    auth.createUserWithEmailAndPassword(email.trim(), password).await()
                }
            result.user!!
                .updateProfile(
                    UserProfileChangeRequest.Builder().setDisplayName(name.trim()).build()
                )
                .await()
            // Re-read the profile after registration without invalidating Firebase's session.
            authListener.onAuthStateChanged(auth)
        }
    }

    override suspend fun signInWithGoogle(idToken: String) {
        require(idToken.isNotBlank()) { "Google did not return a credential. Please try again." }
        val credential = com.google.firebase.auth.GoogleAuthProvider.getCredential(idToken, null)
        withTimeout(25000) { auth.signInWithCredential(credential).await() }
        // Firebase validates the ID token; the usual auth listener loads trusted admin claims.
    }

    override suspend fun resetPassword(email: String) {
        withTimeout(25000) { auth.sendPasswordResetEmail(email.trim()).await() }
    }

    override fun demoSignIn(admin: Boolean) =
        error("Demo role switching is not available in the live app.")

    override suspend fun refresh() {
        authListener.onAuthStateChanged(auth)
        sessionJob?.join()
    }

    override fun signOut() {
        auth.signOut()
        cache.listFiles()?.forEach { it.delete() }
    }

    override suspend fun submit(
        id: String,
        pdf: PdfFile,
        options: PrintOptions,
        addons: List<String>?,
        attachments: List<AttachmentDraft>,
        otherAddon: String?,
        progress: (Float) -> Unit,
    ) {
        options.requireBatchRanges(attachments)
        val extra = attachments.orderAttachments()
        val session = requireNotNull(state.value.session)
        check(!session.admin && !state.value.shopLoading && !state.value.shopArchived)
        require(pdf.pages == options.pages)
        val ref = db.shopCollection(session.shopId, "orders").document(id)
        // A stable ID survives retries and process recreation. Resolve uncertain writes first.
        val existing = withTimeout(15000) { ref.get(Source.SERVER).await() }
        if (existing.exists()) {
            val prior = PrintOrder.fromMap(id, existing.data.orEmpty(), session.shopId)
            check(prior.status !in listOf(OrderStatus.Cancelled, OrderStatus.Rejected)) {
                "This request was closed. Check Orders, then discard this draft to start a new request."
            }
            check(
                prior.options == options &&
                    prior.attachments == extra &&
                    prior.review?.addons.orEmpty() == addons.orEmpty() &&
                    prior.review?.otherAddon.orEmpty() == otherAddon.orEmpty() &&
                    (prior.documentStore != "hosted" || prior.fileHash == pdf.sha256)
            ) {
                "This request was already submitted with earlier print options. Check Orders before creating a new request."
            }
            return
        }
        val quoted = state.value.settings
        val currentSettings = currentShopSettings(session.shopId)
        check(currentSettings.acceptingOrders) {
            "The shop has paused new requests. Your draft is saved."
        }
        check(currentSettings.rates == quoted.rates && currentSettings.version == quoted.version) {
            "Shop details or rates changed. Review the updated total and try again."
        }
        requirePrintOptions(options, attachments, currentSettings, state.value.printToolsAvailable)
        val specialPaper = needsPaperQuote(options.paper) || extra.isNotEmpty()
        check(!specialPaper || state.value.paperSizesAvailable) {
            "This paper size is unavailable. Refresh and try again."
        }
        val review =
            if (addons != null || specialPaper || !otherAddon.isNullOrBlank()) {
                check(state.value.reviewAvailable || specialPaper) {
                    "Order review is unavailable. Refresh and try again."
                }
                OrderReview(
                    addons = addons.orEmpty(),
                    otherAddon = otherAddon?.trim()?.takeIf { it.isNotEmpty() },
                )
            } else null
        val path =
            uploadFiles(
                pdf,
                attachments,
                progress,
                session.uid,
                id.takeIf { review != null || session.shopId != NANO_SHOP },
                session.shopId,
            )
        val order =
            PrintOrder(
                id,
                session.uid,
                session.name.take(200),
                pdf.name.take(255),
                path,
                options,
                pricing = currentSettings.rates,
                documentStore = "hosted",
                fileHash = pdf.sha256,
                review = review,
                attachments = extra,
                shopId = session.shopId,
            )
        withTimeout(25000) { ref.set(order.toMap()).await() }
        progress(1f)
        // Never delete on uncertain writes: retrying uses this ID and resolves the result.
    }

    override suspend fun transition(id: String, next: OrderStatus, note: String) {
        val session = requireNotNull(state.value.session)
        check(!session.manageShops)
        withTimeout(25000) {
            db.runTransaction { tx ->
                    val ref = db.shopCollection(session.shopId, "orders").document(id)
                    val old =
                        PrintOrder.fromMap(
                            id,
                            tx.get(ref).data ?: error("Order no longer exists."),
                            session.shopId,
                        )
                    check(next != OrderStatus.Accepted || old.canAccept) {
                        "The customer must approve the final price first."
                    }
                    check(old.status.canMoveTo(next)) { "Order changed. Review its latest status." }
                    check(
                        session.admin ||
                            (session.uid == old.ownerId && next == OrderStatus.Cancelled)
                    )
                    require(next != OrderStatus.Rejected || note.trim().isNotEmpty())
                    val updates =
                        mutableMapOf<String, Any>(
                            "status" to next.label,
                            "note" to note.trim().take(500),
                            "updatedAt" to System.currentTimeMillis(),
                        )
                    if (next == OrderStatus.Accepted) {
                        val day = queueDay()
                        val counterRef = db.shopCollection(session.shopId, "counters").document(day)
                        val count = (tx.get(counterRef).getLong("last") ?: 0) + 1
                        tx.set(counterRef, mapOf("last" to count, "orderId" to id))
                        updates["queue"] = count
                        updates["queueDay"] = day
                    }
                    if (next == OrderStatus.Completed)
                        updates["completedAt"] = System.currentTimeMillis()
                    tx.update(ref, updates)
                }
                .await()
        }
    }

    private suspend fun uploadFiles(
        pdf: PdfFile,
        attachments: List<AttachmentDraft>,
        progress: (Float) -> Unit,
        owner: String,
        orderId: String?,
        shopId: String,
    ): String {
        val files = listOf(pdf) + attachments.map { it.pdf }
        val paths =
            files.mapIndexed { index, file ->
                progress(index.toFloat() / files.size)
                try {
                    HostedDocuments.upload(
                        file,
                        { progress((index + it) / files.size) },
                        owner,
                        orderId,
                        shopId,
                    )
                } catch (error: Exception) {
                    if (error is kotlinx.coroutines.CancellationException || files.size == 1)
                        throw error
                    throw java.io.IOException(
                        "File ${index + 1} of ${files.size} (${file.name}) could not send. ${friendlyError(error)} Retry to continue.",
                        error,
                    )
                }
            }
        return paths.first()
    }

    private suspend fun currentShopSettings(shopId: String): ShopSettings {
        val snapshot = withTimeout(15000) { db.shopProfile(shopId).get(Source.SERVER).await() }
        check(
            (shopId == NANO_SHOP || snapshot.exists()) && snapshot.getBoolean("archived") != true
        ) {
            "Choose an available print shop."
        }
        return ShopSettings.fromMap(snapshot.data)
    }

    override suspend fun reviewOrder(
        id: String,
        action: ReviewAction,
        version: Long,
        note: String,
        quote: Long?,
        draft: CorrectionDraft?,
        progress: (Float) -> Unit,
    ) {
        val session = requireNotNull(state.value.session)
        check(!session.manageShops && auth.currentUser?.uid == session.uid) {
            "Sign in to update this request."
        }
        val ref = db.shopCollection(session.shopId, "orders").document(id)
        val revisionChanges =
            if (action == ReviewAction.Revise) {
                val correction = requireNotNull(draft)
                correction.options.requireBatchRanges(correction.attachments)
                val pdf = correction.pdf
                val extra = correction.attachments.orderAttachments()
                require(pdf.pages == correction.options.pages)
                check(
                    (!needsPaperQuote(correction.options.paper) && extra.isEmpty()) ||
                        state.value.paperSizesAvailable
                ) {
                    "This paper size is unavailable. Refresh and try again."
                }
                val prior = withTimeout(15000) { ref.get(Source.SERVER).await() }
                val order =
                    PrintOrder.fromMap(
                        id,
                        prior.data ?: error("This request is unavailable."),
                        session.shopId,
                    )
                if (
                    order.ownerId == session.uid &&
                        order.review?.stage == ReviewStage.Revised &&
                        order.review.version == version + 1 &&
                        order.fileHash == pdf.sha256 &&
                        order.fileName == pdf.name.take(255) &&
                        order.options == correction.options &&
                        order.attachments == extra
                )
                    return
                order.updateReview(session, action, version)
                val shop = currentShopSettings(session.shopId)
                check(shop.version == state.value.settings.version) {
                    "Shop rates changed. Review the new estimate."
                }
                requirePrintOptions(
                    correction.options,
                    correction.attachments,
                    shop,
                    state.value.printToolsAvailable,
                )
                val path =
                    uploadFiles(
                        pdf,
                        correction.attachments,
                        progress,
                        session.uid,
                        id,
                        session.shopId,
                    )
                mapOf(
                    "fileName" to pdf.name.take(255),
                    "attachments" to extra.map { it.toMap() },
                    "storagePath" to path,
                    "documentStore" to "hosted",
                    "fileHash" to pdf.sha256,
                    "options" to correction.options.toMap(),
                    "pricing" to shop.rates.toMap(),
                    "estimatedCost" to
                        if (needsPaperQuote(correction.options.paper) || extra.isNotEmpty()) 0L
                        else correction.options.total(shop.rates),
                )
            } else emptyMap()
        withTimeout(25000) {
            db.runTransaction { transaction ->
                    check(auth.currentUser?.uid == session.uid) {
                        "Your account changed. Sign in again."
                    }
                    val current =
                        PrintOrder.fromMap(
                            id,
                            transaction.get(ref).data ?: error("This request is unavailable."),
                            session.shopId,
                        )
                    val review = current.updateReview(session, action, version, note, quote)
                    transaction.update(
                        ref,
                        revisionChanges +
                            mapOf(
                                "review" to review.toMap(),
                                "updatedAt" to System.currentTimeMillis(),
                            ),
                    )
                }
                .await()
        }
        progress(1f)
    }

    override suspend fun cleanupPdf(id: String): Boolean {
        check(
            state.value.session?.let { it.admin && !it.manageShops && it.shopId == NANO_SHOP } ==
                true
        ) {
            "PDF cleanup is available for Nano Print only."
        }
        val removed = HostedDocuments.cleanup(id)
        if (removed)
            cache
                .listFiles()
                ?.filter { it.name.contains("-$NANO_SHOP-$id-") }
                ?.forEach { it.delete() }
        return removed
    }

    override suspend fun markPrinted(id: String, index: Int, checked: Boolean) {
        val session = requireNotNull(state.value.session)
        check(session.admin && !session.manageShops && state.value.printToolsAvailable)
        val target = db.shopCollection(session.shopId, "orders").document(id)
        withTimeout(25000) {
            db.runTransaction { tx ->
                    val snap = tx.get(target)
                    val order = PrintOrder.fromMap(id, requireNotNull(snap.data), session.shopId)
                    val next = order.updatePrinted(index, checked)
                    tx.update(
                        target,
                        mapOf("printedFiles" to next.printedFiles, "updatedAt" to next.updatedAt),
                    )
                }
                .await()
        }
    }

    override suspend fun setPickupTime(id: String, time: Long?) {
        val session = requireNotNull(state.value.session)
        check(session.admin && !session.manageShops) { "Only the shop can set a pickup estimate." }
        require(validPickupTime(time)) { "Choose a pickup time within the next seven days." }
        withTimeout(25000) {
            db.runTransaction { tx ->
                    val target = db.shopCollection(session.shopId, "orders").document(id)
                    val order =
                        PrintOrder.fromMap(
                            id,
                            tx.get(target).data ?: error("Order no longer exists."),
                            session.shopId,
                        )
                    check(
                        order.status in
                            listOf(OrderStatus.Pending, OrderStatus.Accepted, OrderStatus.Printing)
                    ) {
                        "This request no longer needs a pickup estimate."
                    }
                    tx.update(
                        target,
                        mapOf("expectedReadyAt" to time, "updatedAt" to System.currentTimeMillis()),
                    )
                }
                .await()
        }
    }

    override suspend fun saveSettings(settings: ShopSettings) {
        val session = requireNotNull(state.value.session)
        check(session.admin)
        withTimeout(25000) {
            db.runTransaction { tx ->
                    val ref = db.shopProfile(session.shopId)
                    val previous = tx.get(ref).data
                    check(
                        (session.shopId == NANO_SHOP || previous != null) &&
                            previous?.get("archived") != true
                    ) {
                        "This shop is unavailable."
                    }
                    val old = ShopSettings.fromMap(previous)
                    check(old.version == settings.version) {
                        "Shop details changed. Refresh and try again."
                    }
                    val updated =
                        settings
                            .copy(
                                version = old.version + 1,
                                retentionDays =
                                    if (session.shopId == NANO_SHOP) settings.retentionDays else 0,
                            )
                            .toMap() + (previous.orEmpty().filterKeys { it == "archived" })
                    tx.set(ref, updated)
                    if (
                        previous?.containsKey("customServices") == true ||
                            "customServices" in updated
                    ) {
                        tx.set(
                            db.collection("shopServiceCatalogs").document(session.shopId),
                            mapOf(
                                "version" to old.version + 1,
                                "customServices" to
                                    (updated["customServices"] ?: emptyMap<String, Any>()),
                            ),
                        )
                    }
                }
                .await()
        }
    }

    override suspend fun document(order: PrintOrder, index: Int): File =
        withContext(Dispatchers.IO) {
            check(order.documentDeletedAt == null) {
                "This PDF was removed under the shop’s retention policy. Your order history is still saved."
            }
            val session = requireNotNull(state.value.session) { "Sign in before opening a PDF." }
            check(
                !session.manageShops &&
                    order.shopId == session.shopId &&
                    (session.admin || session.uid == order.ownerId)
            ) {
                "You do not have access to this PDF."
            }
            val fileHash =
                if (index == 0) order.fileHash ?: "original"
                else
                    order.attachments.getOrNull(index - 1)?.fileHash
                        ?: error("This PDF is unavailable.")
            val target = File(cache, "${session.uid}-${order.shopId}-${order.id}-$fileHash.pdf")
            if (target.exists()) return@withContext target
            if (order.documentStore == "hosted")
                return@withContext HostedDocuments.download(order, target, index)
            val blob = storage.reference.child(order.storagePath)
            val metadata = withTimeout(15000) { blob.metadata.await() }
            require(metadata.sizeBytes in 5..MAX_PDF_BYTES.toLong()) {
                "The document exceeds the allowed size."
            }
            val temp = File(cache, "${order.id}-${UUID.randomUUID()}.part")
            val task = blob.getFile(temp)
            try {
                withTimeout(60000) { task.await() }
                check(temp.renameTo(target))
                target
            } catch (e: Exception) {
                task.cancel()
                temp.delete()
                throw e
            }
        }

    private suspend fun bindQueue(currentGeneration: Long, isAdmin: Boolean, shopId: String) {
        val target = db.shopCollection(shopId, "queueStatus").document("current")
        try {
            withTimeout(10000) { target.get(Source.SERVER).await() }
        } catch (_: FirebaseFirestoreException) {
            return
        } catch (_: TimeoutCancellationException) {
            return
        }
        if (currentGeneration != shopGeneration) return
        queueListener =
            target.addSnapshotListener { snapshot, error ->
                if (error != null || currentGeneration != shopGeneration) return@addSnapshotListener
                val waiting = snapshot?.getLong("waiting")?.toInt()
                val printing = snapshot?.getLong("printing")?.toInt()
                val checkedAt = snapshot?.getLong("checkedAt")
                mutable.value =
                    mutable.value.copy(
                        queueStatus =
                            if (waiting != null && printing != null && checkedAt != null)
                                QueueStatus(waiting, printing, checkedAt)
                            else null
                    )
            }
        if (!isAdmin) return
        var lastCounts: Pair<Int, Int>? = null
        var observedAt = 0L
        queueSourceListener =
            db.shopCollection(shopId, "orders")
                .whereIn("status", listOf(OrderStatus.Accepted.label, OrderStatus.Printing.label))
                .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                    if (
                        error != null ||
                            snapshot == null ||
                            currentGeneration != shopGeneration ||
                            snapshot.metadata.isFromCache ||
                            snapshot.metadata.hasPendingWrites()
                    )
                        return@addSnapshotListener
                    observedAt = maxOf(System.currentTimeMillis(), observedAt + 1)
                    val next =
                        QueueStatus.fromStatuses(
                            snapshot.documents.map { it.getString("status") },
                            observedAt,
                        )
                    val counts = next.waiting to next.printing
                    if (counts == lastCounts) return@addSnapshotListener
                    lastCounts = counts
                    scope.launch {
                        val saved = runCatching {
                            withTimeout(15000) {
                                db.runTransaction { tx ->
                                        val old = tx.get(target).getLong("checkedAt") ?: 0
                                        if (
                                            currentGeneration == shopGeneration &&
                                                old < next.checkedAt
                                        )
                                            tx.set(target, next.toMap())
                                    }
                                    .await()
                            }
                        }
                        if (saved.isFailure && lastCounts == counts) lastCounts = null
                    }
                }
    }

    override fun close() {
        generation++
        stopShopListeners()
        directoryListener?.remove()
        nanoProfileListener?.remove()
        staffListener?.remove()
        auth.removeAuthStateListener(authListener)
        scope.cancel()
    }
}
