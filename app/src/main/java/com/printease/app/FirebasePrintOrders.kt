package com.printease.app

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

internal class FirebasePrintOrders(
    private val auth: FirebaseAuth,
    private val db: FirebaseFirestore,
    private val state: StateFlow<ShopState>,
) {
    suspend fun submit(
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

    suspend fun transition(id: String, next: OrderStatus, note: String) {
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

    suspend fun reviewOrder(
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

    suspend fun markPrinted(id: String, index: Int, checked: Boolean) {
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

    suspend fun setPickupTime(id: String, time: Long?) {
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
}
