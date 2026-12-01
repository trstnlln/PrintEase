package com.printease.app

import android.content.Context
import java.io.File
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject

class DemoRepository(context: Context, private val documents: Documents) : ShopRepository {
    private val prefs = context.getSharedPreferences("printease-demo-v2", Context.MODE_PRIVATE)
    private val mutable = MutableStateFlow(ShopState())
    override val state: StateFlow<ShopState> = mutable
    private val all = mutableListOf<PrintOrder>()
    private var settings =
        runCatching {
                prefs.getString("shopSettings", null)?.let {
                    ShopSettings.fromMap(jsonMap(JSONObject(it)))
                }
            }
            .getOrNull() ?: ShopSettings()

    init {
        val stored = prefs.getString("orders", null)
        if (stored != null)
            runCatching {
                    val array = JSONArray(stored)
                    repeat(array.length()) { i ->
                        val obj = array.getJSONObject(i)
                        all += PrintOrder.fromMap(obj.getString("id"), jsonMap(obj))
                    }
                }
                .onFailure { all.clear() }
        if (stored == null) {
            val now = System.currentTimeMillis()
            all +=
                PrintOrder(
                    "sample-1042",
                    "demo-student",
                    "Alex Reyes",
                    "Research proposal.pdf",
                    "",
                    PrintOptions(pages = 12, copies = 2, color = false, duplex = true),
                    now - 1500000,
                    OrderStatus.Printing,
                    1,
                    queueDay(),
                )
            all +=
                PrintOrder(
                    "sample-1043",
                    "demo-student",
                    "Alex Reyes",
                    "Laboratory activity.pdf",
                    "",
                    PrintOptions(pages = 4, color = true),
                    now - 500000,
                )
            save()
        }
        prefs.getString("role", null)?.let { demoSignIn(it == "admin") }
    }

    override fun demoSignIn(admin: Boolean) {
        prefs.edit().putString("role", if (admin) "admin" else "student").apply()
        mutable.value =
            ShopState(
                session =
                    if (admin)
                        Session(
                            "demo-admin",
                            "Nano Print Alangilan",
                            "admin@demo.local",
                            true,
                            manageShops = false,
                        )
                    else Session("demo-student", "Alex Reyes", "student@demo.local", false),
                reviewAvailable = true,
                paperSizesAvailable = true,
                printToolsAvailable = true,
            )
        publish()
    }

    private fun publish() {
        val session = state.value.session
        mutable.value =
            mutable.value.copy(
                settings = settings,
                queueStatus =
                    QueueStatus.fromStatuses(
                        all.map { it.status.label },
                        System.currentTimeMillis(),
                    ),
                orders =
                    all.filter { session != null && (session.admin || it.ownerId == session.uid) }
                        .sortedByDescending { it.createdAt },
            )
    }

    private fun save() {
        prefs
            .edit()
            .putString(
                "orders",
                JSONArray(all.map { JSONObject(it.toMap() + ("id" to it.id)) }).toString(),
            )
            .apply()
    }

    override fun signOut() {
        prefs.edit().remove("role").apply()
        mutable.value = ShopState()
    }

    override suspend fun signIn(email: String, password: String, name: String?) =
        error("Use a demo role to explore. Real accounts are available in the live build.")

    override suspend fun resetPassword(email: String) =
        error("Password reset is only available in the live build.")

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
        check(!session.admin)
        all.firstOrNull { it.id == id }
            ?.let { prior ->
                check(
                    prior.options == options &&
                        prior.attachments == extra &&
                        prior.review?.addons.orEmpty() == addons.orEmpty() &&
                        prior.review?.otherAddon.orEmpty() == otherAddon.orEmpty() &&
                        prior.status !in listOf(OrderStatus.Cancelled, OrderStatus.Rejected)
                ) {
                    "This request was already submitted or closed. Check Orders before creating a new request."
                }
                return
            }
        require(pdf.pages == options.pages)
        requirePrintOptions(options, attachments, settings, true)
        check(settings.acceptingOrders) {
            "The shop has paused new requests. Please try again later."
        }
        withContext(Dispatchers.IO) { File(pdf.path).copyTo(documents.file(id), overwrite = true) }
        copyAttachments(id, attachments)
        progress(1f)
        all +=
            PrintOrder(
                id,
                session.uid,
                session.name,
                pdf.name,
                documents.file(id).path,
                options,
                pricing = settings.rates,
                review =
                    if (
                        addons != null ||
                            !otherAddon.isNullOrBlank() ||
                            needsPaperQuote(options.paper) ||
                            extra.isNotEmpty()
                    )
                        OrderReview(
                            addons = addons.orEmpty(),
                            otherAddon = otherAddon?.trim()?.takeIf { it.isNotEmpty() },
                        )
                    else null,
                attachments = extra,
            )
        save()
        publish()
    }

    override suspend fun transition(id: String, next: OrderStatus, note: String) {
        val session = requireNotNull(state.value.session)
        val index = all.indexOfFirst { it.id == id }
        check(index >= 0)
        val old = all[index]
        check(next != OrderStatus.Accepted || old.canAccept) {
            "The customer must approve the final price first."
        }
        check(
            next != OrderStatus.Ready ||
                old.printedFiles.isEmpty() ||
                old.printedFiles.size == old.attachments.size + 1
        ) {
            "Mark every file printed before pickup."
        }
        check(old.status.canMoveTo(next)) { "This order has already changed." }
        check(session.admin || (old.ownerId == session.uid && next == OrderStatus.Cancelled))
        require(next != OrderStatus.Rejected || note.trim().isNotEmpty()) {
            "Enter a reason for rejecting the request."
        }
        val day = queueDay()
        val number = (all.filter { it.queueDay == day }.maxOfOrNull { it.queue ?: 0 } ?: 0) + 1
        all[index] =
            old.copy(
                status = next,
                note = note.trim().take(500),
                queue = if (next == OrderStatus.Accepted) number else old.queue,
                queueDay = if (next == OrderStatus.Accepted) day else old.queueDay,
                updatedAt = System.currentTimeMillis(),
                completedAt =
                    if (next == OrderStatus.Completed) System.currentTimeMillis()
                    else old.completedAt,
            )
        save()
        publish()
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
        val index = all.indexOfFirst { it.id == id }
        check(index >= 0) { "This request is unavailable." }
        val order = all[index]
        val review = order.updateReview(session, action, version, note, quote)
        val revised =
            if (action == ReviewAction.Revise) {
                val correction = requireNotNull(draft)
                correction.options.requireBatchRanges(correction.attachments)
                requirePrintOptions(correction.options, correction.attachments, settings, true)
                val pdf = correction.pdf
                require(pdf.pages == correction.options.pages)
                val target = documents.file("$id-revision-${review.version}")
                withContext(Dispatchers.IO) { File(pdf.path).copyTo(target, overwrite = true) }
                copyAttachments(id, correction.attachments)
                order.copy(
                    attachments = correction.attachments.orderAttachments(),
                    fileName = pdf.name.take(255),
                    storagePath = target.path,
                    options = correction.options,
                    pricing = settings.rates,
                )
            } else order
        all[index] = revised.copy(review = review, updatedAt = System.currentTimeMillis())
        save()
        publish()
        progress(1f)
    }

    override suspend fun markPrinted(id: String, index: Int, checked: Boolean) {
        check(state.value.session?.admin == true)
        val position = all.indexOfFirst { it.id == id }
        check(position >= 0) { "Refresh this request before updating its checklist." }
        val order = all[position]
        all[position] = order.updatePrinted(index, checked)
        save()
        publish()
    }

    override suspend fun setPickupTime(id: String, time: Long?) {
        check(state.value.session?.admin == true) { "Only the shop can set a pickup estimate." }
        require(validPickupTime(time)) { "Choose a pickup time within the next seven days." }
        val index = all.indexOfFirst { it.id == id }
        check(
            index >= 0 &&
                all[index].status in
                    listOf(OrderStatus.Pending, OrderStatus.Accepted, OrderStatus.Printing)
        ) {
            "This request no longer needs a pickup estimate."
        }
        all[index] = all[index].copy(expectedReadyAt = time, updatedAt = System.currentTimeMillis())
        save()
        publish()
    }

    override suspend fun saveSettings(settings: ShopSettings) {
        check(state.value.session?.admin == true)
        check(this.settings.version == settings.version) {
            "Shop details changed. Refresh and try again."
        }
        this.settings = settings.copy(version = settings.version + 1)
        prefs.edit().putString("shopSettings", JSONObject(this.settings.toMap()).toString()).apply()
        publish()
    }

    private fun attachmentFile(id: String, item: OrderAttachment, index: Int): File =
        documents.file("$id-attachment-$index-${item.fileHash}")

    private suspend fun copyAttachments(id: String, attachments: List<AttachmentDraft>) =
        withContext(Dispatchers.IO) {
            attachments.forEachIndexed { index, item ->
                File(item.pdf.path)
                    .copyTo(attachmentFile(id, item.metadata(), index + 1), overwrite = true)
            }
        }

    override suspend fun document(order: PrintOrder, index: Int): File =
        withContext(Dispatchers.IO) {
            if (index > 0) {
                val item =
                    order.attachments.getOrNull(index - 1) ?: error("This PDF is unavailable.")
                return@withContext attachmentFile(order.id, item, index).also {
                    check(it.exists()) { "This PDF is unavailable." }
                }
            }
            if (order.storagePath.isBlank() && order.id.startsWith("sample-"))
                documents.sample(order.id, order.options.pages)
            else
                File(order.storagePath).also {
                    check(it.exists()) {
                        "This local document is no longer available. Submit a new request."
                    }
                }
        }
}

private fun jsonMap(obj: JSONObject): Map<String, Any?> =
    obj.keys().asSequence().associateWith { key ->
        when (val v = obj.get(key)) {
            JSONObject.NULL -> null
            is JSONObject -> jsonMap(v)
            is JSONArray ->
                (0 until v.length()).map { i ->
                    val x = v.get(i)
                    if (x is JSONObject) jsonMap(x) else x
                }
            else -> v
        }
    }
