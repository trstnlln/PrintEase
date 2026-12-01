package com.printease.app

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.printease.app.shop.ShopCard

@Composable
fun OrderDetail(
    order: PrintOrder,
    admin: Boolean,
    busy: Boolean,
    cached: Boolean,
    onTransition: (String, OrderStatus, String) -> Unit,
    onPreview: () -> Unit,
    settings: ShopSettings = ShopSettings(),
    onEstimate: (String, Long?) -> Unit = { _, _ -> },
    onReorder: (PrintOrder) -> Unit = {},
    hasDraft: Boolean = false,
    reviewAvailable: Boolean = false,
    onReview: (ReviewAction, Long, String, Long?) -> Unit = { _, _, _, _ -> },
    onEdit: () -> Unit = {},
    onCleanup: () -> Unit = {},
    onPreviewAttachment: (Int) -> Unit = {},
    printToolsAvailable: Boolean = false,
    onPrinted: (Int, Boolean) -> Unit = { _, _ -> },
    onSaveFile: (Int) -> Unit = {},
    onMessages: (() -> Unit)? = null,
    securePickup: Boolean = false,
    pickupPanel: @Composable () -> Unit = {},
) {
    val checklistActive = admin && printToolsAvailable && order.status == OrderStatus.Printing
    val checkedAll = order.printedFiles.size == order.attachments.size + 1
    var replaceForCorrection by rememberSaveable(order.id) { mutableStateOf(false) }
    var removePdf by rememberSaveable(order.id) { mutableStateOf(false) }
    var action by remember { mutableStateOf<OrderStatus?>(null) }
    var reason by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable(order.id) { mutableStateOf("") }
    var estimateDialog by rememberSaveable(order.id) { mutableStateOf(false) }
    var repeatDialog by rememberSaveable(order.id) { mutableStateOf(false) }
    Column(
        Modifier.widthIn(max = 700.dp)
            .fillMaxHeight()
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        pickupPanel()
        onMessages?.let { open ->
            PressOutlinedButton(
                onClick = open,
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (admin) "Message customer" else "Message shop")
            }
        }
        ReviewPanel(order, admin, reviewAvailable, !busy && !cached, onReview) {
            if (hasDraft) replaceForCorrection = true else onEdit()
        }
        Panel(Modifier.fillMaxWidth()) {
            StatusBadge(order.status)
            Text(
                if (order.queue == null)
                    when (order.status) {
                        OrderStatus.Cancelled -> "Request cancelled"
                        OrderStatus.Rejected -> "Request not accepted"
                        else -> "We have your request."
                    }
                else "Queue #${order.queue.toString().padStart(3, '0')}",
                style = MaterialTheme.typography.headlineLarge,
            )
            Text(
                if (order.queueDay != null) "${order.queueDay} · Pickup near campus"
                else "Submitted ${formatDate(order.createdAt)}",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (order.status == OrderStatus.Ready)
                Text(
                    "Your prints are ready. Collect them and pay at the shop.",
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.primary,
                )
            if (order.note.isNotBlank())
                Text("Shop note: ${order.note}", color = MaterialTheme.colorScheme.error)
        }
        PickupSummary(
            order,
            admin,
            busy || cached,
            onEstimate = { estimateDialog = true },
            showLegacyCode = !securePickup,
        )
        if (order.status !in listOf(OrderStatus.Rejected, OrderStatus.Cancelled))
            Panel(Modifier.fillMaxWidth()) {
                Text("From upload to pickup", style = MaterialTheme.typography.titleLarge)
                listOf(
                        OrderStatus.Pending,
                        OrderStatus.Accepted,
                        OrderStatus.Printing,
                        OrderStatus.Ready,
                        OrderStatus.Completed,
                    )
                    .forEach { status ->
                        val passed = order.status.ordinal >= status.ordinal
                        Row(
                            Modifier.padding(vertical = 6.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                if (passed) Icons.Default.CheckCircle
                                else Icons.Default.RadioButtonUnchecked,
                                null,
                                tint =
                                    if (passed) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.outlineVariant,
                            )
                            Text(
                                status.label,
                                fontWeight =
                                    if (status == order.status) FontWeight.Bold
                                    else FontWeight.Normal,
                                color =
                                    if (passed) MaterialTheme.colorScheme.onSurface
                                    else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
            }
        Panel(Modifier.fillMaxWidth()) {
            Text(order.fileName, style = MaterialTheme.typography.titleLarge)
            Text(order.studentName, color = MaterialTheme.colorScheme.onSurfaceVariant)
            HorizontalDivider()
            DetailLine("Paper size", paperLabel(order.options.paper))
            DetailLine("Pages / copies", "${order.options.pages} / ${order.options.copies}")
            DetailLine("Print mode", if (order.options.color) "Color" else "Black & white")
            DetailLine("Sides", if (order.options.duplex) "Double-sided" else "Single-sided")
            DetailLine("Page sizing", order.options.scaleLabel)
            DetailLine("Sheets", "${order.options.sheets}")
            HorizontalDivider()
            DetailLine(
                "Estimated total",
                if (needsPaperQuote(order.options.paper) || order.attachments.isNotEmpty())
                    "Shop quote"
                else pesos(order.total),
            )
            DetailLine("Pages selected", order.options.pageLabel)
            DetailLine("Updated", formatDate(order.updatedAt))
            if (order.documentDeletedAt != null)
                Text(
                    "The PDF has been removed under the shop’s retention policy. Your order history is saved.",
                    style = MaterialTheme.typography.bodySmall,
                )
            PressOutlinedButton(
                onPreview,
                Modifier.fillMaxWidth().heightIn(min = 48.dp),
                enabled = !busy && order.documentDeletedAt == null,
            ) {
                Icon(Icons.Default.PictureAsPdf, null)
                Spacer(Modifier.width(8.dp))
                Text("View PDF")
            }
            if (admin && order.documentDeletedAt == null)
                PressTextButton({ onSaveFile(0) }, enabled = !busy) { Text("Download PDF") }
            if (checklistActive) {
                Text(
                    "Print checklist · ${order.printedFiles.size} of ${order.attachments.size + 1} printed",
                    style = MaterialTheme.typography.titleMedium,
                )
                PrintChecklistToggle(order.fileName, 0 in order.printedFiles, !busy && !cached) {
                    onPrinted(0, it)
                }
            }
            order.attachments.forEachIndexed { index, item ->
                HorizontalDivider()
                Text(item.fileName, style = MaterialTheme.typography.titleMedium)
                Text(
                    "${paperLabel(item.options.paper)} · ${item.options.pageLabel} · ${item.options.copies} copies"
                )
                Text(
                    (if (item.options.color) "Color" else "Black & white") +
                        " · " +
                        (if (item.options.duplex) "Double-sided" else "Single-sided") +
                        " · " +
                        item.options.scaleLabel,
                    style = MaterialTheme.typography.bodySmall,
                )
                if (order.documentDeletedAt == null)
                    PressOutlinedButton(
                        { onPreviewAttachment(index + 1) },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("View PDF")
                    }
                if (admin && order.documentDeletedAt == null)
                    PressTextButton({ onSaveFile(index + 1) }, enabled = !busy) {
                        Text("Download PDF")
                    }
                if (checklistActive)
                    PrintChecklistToggle(
                        item.fileName,
                        index + 1 in order.printedFiles,
                        !busy && !cached,
                    ) {
                        onPrinted(index + 1, it)
                    }
            }
            if (admin && reviewAvailable && canRemovePdf(order, settings)) {
                PressOutlinedButton(
                    { removePdf = true },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !busy && !cached,
                ) {
                    Text("Remove expired PDF")
                }
            }
            if (!admin && !order.status.active && order.documentDeletedAt == null) {
                PrimaryButton(
                    "Print this again",
                    { if (hasDraft) repeatDialog = true else onReorder(order) },
                    Modifier.fillMaxWidth(),
                    !busy && !cached,
                )
            }
            Text(
                "Request ID: ${order.id}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        ShopCard(settings, Modifier.fillMaxWidth())
        if (cached)
            Text(
                "You’re viewing cached details. Connect to the internet before changing this order.",
                style = MaterialTheme.typography.bodySmall,
            )
        if (admin) {
            if (action == OrderStatus.Completed)
                Panel(Modifier.fillMaxWidth()) {
                    Text("Verify collection", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "Ask the customer for the six-character code shown on their request before handing over the prints."
                    )
                    OutlinedTextField(
                        code,
                        { code = it.take(12) },
                        Modifier.fillMaxWidth(),
                        label = { Text("Collection code") },
                        singleLine = true,
                        enabled = !busy,
                    )
                    PrimaryButton(
                        "Confirm collection",
                        {
                            action = null
                            onTransition(order.id, OrderStatus.Completed, code)
                            code = ""
                        },
                        Modifier.fillMaxWidth(),
                        !busy &&
                            !cached &&
                            code
                                .replace(Regex("[^A-Za-z0-9]"), "")
                                .uppercase(java.util.Locale.ROOT) == collectionCode(order.id),
                    )
                    PressTextButton(
                        {
                            action = null
                            code = ""
                        },
                        enabled = !busy,
                    ) {
                        Text("Keep ready for pickup")
                    }
                }
            else if (action == OrderStatus.Rejected)
                Panel(Modifier.fillMaxWidth()) {
                    Text("Why reject this request?", style = MaterialTheme.typography.titleLarge)
                    Text("Tell the customer what to change before submitting again.")
                    OutlinedTextField(
                        reason,
                        { reason = it.take(500) },
                        Modifier.fillMaxWidth(),
                        label = { Text("Reason shown to the customer") },
                        minLines = 3,
                        maxLines = 5,
                        supportingText = { Text("${reason.length}/500") },
                        enabled = !busy,
                    )
                    PrimaryButton(
                        "Confirm rejection",
                        {
                            action = null
                            onTransition(order.id, OrderStatus.Rejected, reason.trim())
                            reason = ""
                        },
                        Modifier.fillMaxWidth(),
                        reason.isNotBlank() && !busy && !cached,
                    )
                    PressTextButton(
                        {
                            action = null
                            reason = ""
                        },
                        enabled = !busy,
                    ) {
                        Text("Keep request")
                    }
                }
            else {
                if (order.status == OrderStatus.Pending)
                    Text(
                        "Review the PDF, page count, and preferences before accepting.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                if (checklistActive && !checkedAll)
                    Text(
                        "Mark every file printed before marking the request ready.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                OrderStatus.entries
                    .filter {
                        order.status.canMoveTo(it) &&
                            it != OrderStatus.Cancelled &&
                            (!securePickup || it != OrderStatus.Completed) &&
                            (it != OrderStatus.Accepted || order.canAccept)
                    }
                    .forEach { next ->
                        PrimaryButton(
                            when (next) {
                                OrderStatus.Accepted -> "Accept & assign queue number"
                                OrderStatus.Rejected -> "Reject request"
                                OrderStatus.Completed -> "Verify collection"
                                else -> "Mark as ${next.label}"
                            },
                            { action = next },
                            Modifier.fillMaxWidth(),
                            !busy &&
                                !cached &&
                                (next != OrderStatus.Ready || !checklistActive || checkedAll),
                        )
                    }
            }
        } else if (order.status == OrderStatus.Pending)
            PressOutlinedButton(
                { action = OrderStatus.Cancelled },
                Modifier.fillMaxWidth().heightIn(min = 48.dp),
                enabled = !busy && !cached,
            ) {
                Text("Cancel request")
            }
        Text(
            "Payment is collected at the shop. A queue number identifies your request; it is not an exact wait-time estimate.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    action
        ?.takeIf { it != OrderStatus.Rejected && it != OrderStatus.Completed }
        ?.let { next ->
            AlertDialog(
                onDismissRequest = { action = null },
                title = {
                    Text(
                        when (next) {
                            OrderStatus.Rejected -> "Why reject this request?"
                            OrderStatus.Cancelled -> "Cancel this request?"
                            else -> "Update to ${next.label}?"
                        }
                    )
                },
                text = {
                    Text(
                        if (next == OrderStatus.Cancelled)
                            "The shop will no longer process this document. You can submit a new request later."
                        else "Make sure the document is ready for the next step before confirming."
                    )
                },
                confirmButton = {
                    PressTextButton(
                        {
                            action = null
                            onTransition(
                                order.id,
                                next,
                                when (next) {
                                    OrderStatus.Rejected -> reason.trim()
                                    OrderStatus.Completed -> code
                                    else -> ""
                                },
                            )
                            reason = ""
                        },
                        enabled =
                            !busy &&
                                (next != OrderStatus.Rejected || reason.isNotBlank()) &&
                                (next != OrderStatus.Completed ||
                                    code
                                        .replace(Regex("[^A-Za-z0-9]"), "")
                                        .uppercase(java.util.Locale.ROOT) ==
                                        collectionCode(order.id)),
                    ) {
                        Text("Confirm")
                    }
                },
                dismissButton = { PressTextButton({ action = null }) { Text("Go back") } },
            )
        }
    if (estimateDialog)
        PickupTimeDialog(
            order,
            { time ->
                estimateDialog = false
                onEstimate(order.id, time)
            },
            { estimateDialog = false },
        )
    if (repeatDialog)
        AlertDialog(
            onDismissRequest = { repeatDialog = false },
            title = { Text("Replace the unfinished draft?") },
            text = {
                Text(
                    "The repeat draft uses this previous PDF and print options. You will review current prices before sending."
                )
            },
            confirmButton = {
                PressTextButton({
                    repeatDialog = false
                    onReorder(order)
                }) {
                    Text("Prepare repeat order")
                }
            },
            dismissButton = { PressTextButton({ repeatDialog = false }) { Text("Keep draft") } },
        )
    if (replaceForCorrection)
        AlertDialog(
            onDismissRequest = { replaceForCorrection = false },
            title = { Text("Edit this request?") },
            text = {
                Text(
                    "The correction will use your draft slot. A draft for a different request will be replaced."
                )
            },
            confirmButton = {
                PressTextButton({
                    replaceForCorrection = false
                    onEdit()
                }) {
                    Text("Edit request")
                }
            },
            dismissButton = {
                PressTextButton({ replaceForCorrection = false }) { Text("Keep draft") }
            },
        )
    if (removePdf)
        AlertDialog(
            onDismissRequest = { removePdf = false },
            title = { Text("Remove the stored PDF?") },
            text = {
                Text(
                    "This removes the PDF and earlier versions for this request. The order history stays available."
                )
            },
            confirmButton = {
                PressTextButton({
                    removePdf = false
                    onCleanup()
                }) {
                    Text("Remove PDF")
                }
            },
            dismissButton = { PressTextButton({ removePdf = false }) { Text("Keep PDF") } },
        )
}

@Composable
private fun PrintChecklistToggle(
    name: String,
    checked: Boolean,
    enabled: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth()
            .toggleable(checked, enabled = enabled, role = Role.Checkbox, onValueChange = onChange)
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked, onCheckedChange = null, enabled = enabled)
        Spacer(Modifier.width(10.dp))
        Text(if (checked) "$name · Printed" else "Mark $name printed")
    }
}
