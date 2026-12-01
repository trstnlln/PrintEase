package com.printease.app

import java.io.File
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.StateFlow

interface ShopRepository {
    val state: StateFlow<ShopState>

    suspend fun signIn(email: String, password: String, name: String? = null)

    suspend fun signInWithGoogle(idToken: String) {
        error("Google sign-in is available in the live app. Use a demo role to explore locally.")
    }

    suspend fun resetPassword(email: String)

    fun demoSignIn(admin: Boolean)

    fun signOut()

    suspend fun refresh() {}

    fun selectShop(id: String) {
        check(id == NANO_SHOP) { "Choose an available print shop." }
    }

    suspend fun submit(
        id: String,
        pdf: PdfFile,
        options: PrintOptions,
        addons: List<String>? = null,
        attachments: List<AttachmentDraft> = emptyList(),
        otherAddon: String? = null,
        progress: (Float) -> Unit,
    )

    suspend fun transition(id: String, next: OrderStatus, note: String = "")

    suspend fun reviewOrder(
        id: String,
        action: ReviewAction,
        version: Long,
        note: String = "",
        quote: Long? = null,
        draft: CorrectionDraft? = null,
        progress: (Float) -> Unit = {},
    ) {
        error("Order review is unavailable.")
    }

    suspend fun cleanupPdf(id: String): Boolean = error("PDF cleanup is unavailable.")

    suspend fun setPickupTime(id: String, time: Long?) {
        error("Pickup estimates are unavailable.")
    }

    suspend fun markPrinted(id: String, index: Int, checked: Boolean)

    suspend fun saveSettings(settings: ShopSettings)

    suspend fun document(order: PrintOrder, index: Int = 0): File

    fun close() {}
}

internal fun requirePrintOptions(
    options: PrintOptions,
    attachments: List<AttachmentDraft>,
    shop: ShopSettings,
    tools: Boolean,
) {
    val choices = listOf(options) + attachments.map { it.options }
    require(tools || choices.none { it.actualSize }) {
        "Actual-size printing is unavailable. Choose Fit to paper or refresh."
    }
    require(choices.none { shop.paperStock.status(it.paper) == "out" }) {
        "A selected paper size is out of stock. Choose a different size."
    }
}

internal fun PrintOrder.updatePrinted(index: Int, checked: Boolean): PrintOrder {
    require(status == OrderStatus.Printing && index in 0..attachments.size) {
        "Refresh this request before updating its checklist."
    }
    return copy(
        printedFiles =
            (if (checked) printedFiles + index else printedFiles - index).distinct().sorted(),
        updatedAt = System.currentTimeMillis(),
    )
}
