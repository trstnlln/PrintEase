package com.printease.app

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable
fun RequestContent(
    pdf: PdfFile?,
    options: PrintOptions,
    busy: Boolean,
    progress: Float,
    onPick: (android.net.Uri) -> Unit,
    onOptions: (PrintOptions) -> Unit,
    onSubmit: () -> Unit,
    onPreview: () -> Unit,
    onDiscard: () -> Unit,
    settings: ShopSettings = ShopSettings(),
    settingsError: String? = null,
    queueStatus: QueueStatus? = null,
    reviewAvailable: Boolean = false,
    paperSizesAvailable: Boolean = false,
    printToolsAvailable: Boolean = false,
    onPreviewAttachment: (Int) -> Unit = {},
    onResizeImage: (Int, Int) -> Unit = { _, _ -> },
    requestedAddons: List<String> = emptyList(),
    revisionNote: String? = null,
    onAddon: (String) -> Unit = {},
    otherAddon: String = "",
    onOtherAddon: (String) -> Unit = {},
    attachments: List<AttachmentDraft> = emptyList(),
    onPickFiles: (List<android.net.Uri>) -> Unit = {},
    onAddFiles: (List<android.net.Uri>) -> Unit = {},
    onChangeAttachment: (Int, AttachmentDraft) -> Unit = { _, _ -> },
    onRemoveFile: (Int) -> Unit = {},
) {
    val picker =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
            it?.let(onPick)
        }
    val fileTypes = arrayOf("application/pdf", "image/jpeg", "image/png")
    val batchPicker =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) {
            if (it.isNotEmpty()) onPickFiles(it)
        }
    val moreFilesPicker =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) {
            if (it.isNotEmpty()) onAddFiles(it)
        }
    var review by rememberSaveable { mutableStateOf(false) }
    var discard by remember { mutableStateOf(false) }
    var promoted by remember { mutableStateOf<AttachmentDraft?>(null) }
    var inputs by
        rememberSaveable(pdf?.path, stateSaver = printOptionTextSaver) {
            mutableStateOf(
                promoted?.takeIf { it.pdf.path == pdf?.path }?.input ?: PrintOptionText(options)
            )
        }
    val validCopies = inputs.validCopies(options)
    val validRanges = inputs.validRanges(options)
    val validDimensions = inputs.validPaper(options)
    val allPagesRequired = attachments.isNotEmpty()
    val quoteOnly = needsPaperQuote(options.paper) || attachments.isNotEmpty()
    val paperOut =
        settings.paperStock.status(options.paper) == "out" ||
            attachments.any { settings.paperStock.status(it.options.paper) == "out" }
    val canSubmit =
        pdf != null &&
            validCopies &&
            validRanges &&
            validDimensions &&
            !paperOut &&
            options.batchRangesValid(attachments) &&
            attachments.all { it.input.valid(it.options) } &&
            (!quoteOnly || paperSizesAvailable) &&
            !busy &&
            (settings.acceptingOrders || revisionNote != null) &&
            settingsError == null
    var reviewedSettings by remember { mutableStateOf(settings) }
    Column(Modifier.widthIn(max = 700.dp).fillMaxSize()) {
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            queueStatus?.let { QueueStatusCard(it) }
            settings.pickupSchedule
                ?.let { schedule -> nextPickupWindow(schedule) }
                ?.let { next ->
                    Panel(Modifier.fillMaxWidth()) {
                        Text("Next pickup window", style = MaterialTheme.typography.titleMedium)
                        Text(next.range)
                        next.cutoff?.let {
                            Text(
                                "Same-day request cutoff $it",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        Text(
                            "Philippine time. The shop confirms when your order is ready.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            if (revisionNote != null)
                Panel(Modifier.fillMaxWidth()) {
                    Text("Correction requested", style = MaterialTheme.typography.titleMedium)
                    Text(revisionNote)
                }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Print files", style = MaterialTheme.typography.titleMedium)
                Panel(Modifier.fillMaxWidth()) {
                    Icon(
                        Icons.Default.UploadFile,
                        null,
                        Modifier.size(38.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        pdf?.name ?: "Add a document or image",
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Text(
                        if (pdf == null) "PDF, JPG, or PNG · Up to $MAX_FILE_MB MB per file"
                        else "${pdf.pages} pages · ${(pdf.bytes + 1023) / 1024} KB · Saved draft",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    PressOutlinedButton(
                        {
                            if (pdf == null && paperSizesAvailable) batchPicker.launch(fileTypes)
                            else picker.launch(fileTypes)
                        },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Default.AttachFile, null)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            if (pdf != null) "Replace first file"
                            else if (paperSizesAvailable) "Choose files" else "Choose a file"
                        )
                    }
                    if (paperSizesAvailable && pdf != null && attachments.size < MAX_ATTACHMENTS)
                        PressOutlinedButton(
                            { moreFilesPicker.launch(fileTypes) },
                            Modifier.fillMaxWidth().heightIn(min = 48.dp),
                            enabled = !busy,
                        ) {
                            Text("Add files")
                        }
                    if (paperSizesAvailable)
                        Text(
                            if (pdf == null) "Up to three files per request."
                            else "${attachments.size + 1} of ${MAX_ATTACHMENTS + 1} files selected",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    if (pdf == null)
                        Text(
                            "Export Word, PowerPoint, or Excel as PDF before uploading.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Print options", style = MaterialTheme.typography.titleMedium)
                Panel(Modifier.fillMaxWidth()) {
                    PrintOptionsEditor(
                        pdf,
                        options,
                        inputs,
                        busy,
                        settings.paperStock,
                        paperSizesAvailable,
                        printToolsAvailable,
                        allPagesRequired,
                        onChange = { next, text ->
                            inputs = text
                            if (next != options) onOptions(next)
                        },
                        onPreview = onPreview,
                        onResize = { onResizeImage(0, it) },
                        onRemove = {
                            promoted = attachments.firstOrNull()
                            onRemoveFile(0)
                        },
                        position = 1,
                        count = attachments.size + 1,
                    )
                }
                attachments.forEachIndexed { index, item ->
                    key(item.pdf.path) {
                        Panel(Modifier.fillMaxWidth()) {
                            PrintOptionsEditor(
                                item.pdf,
                                item.options,
                                item.input,
                                busy,
                                settings.paperStock,
                                paperSizesAvailable,
                                printToolsAvailable,
                                allPagesRequired,
                                onChange = { next, text ->
                                    onChangeAttachment(
                                        index,
                                        item.copy(options = next, input = text),
                                    )
                                },
                                onRemove = { onRemoveFile(index + 1) },
                                onPreview = { onPreviewAttachment(index) },
                                onResize = { onResizeImage(index + 1, it) },
                                position = index + 2,
                                count = attachments.size + 1,
                            )
                        }
                    }
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Print summary", style = MaterialTheme.typography.titleMedium)
                Panel(Modifier.fillMaxWidth()) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Estimated total", Modifier.weight(1f))
                        Text(
                            if (
                                pdf == null ||
                                    !validCopies ||
                                    !validRanges ||
                                    !validDimensions ||
                                    paperOut ||
                                    attachments.any { !it.input.valid(it.options) }
                            )
                                "—"
                            else if (quoteOnly) "Shop quote"
                            else pesos(options.total(settings.rates)),
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    if (pdf != null && !quoteOnly)
                        Text(
                            "${options.printedSides} printed sides × ${options.copies} copies × " +
                                "${pesos(options.rate(settings.rates))} per printed side\n" +
                                "${options.sheets} sheets · Payment at pickup",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    Text(
                        if (settings.ratesConfirmed)
                            "Shop-confirmed rates. Duplex saves sheets and uses the same per-side rate."
                        else
                            "Sample prices. Confirm the actual printing price with the shop before pickup.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            if (reviewAvailable && revisionNote == null) {
                Panel(Modifier.fillMaxWidth()) {
                    Text("Optional add-ons", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "Ask the shop to include these in your final quote.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    PrintAddon.entries.forEach { addon ->
                        PreferenceSwitch(
                            addon.label,
                            "Price confirmed by the shop",
                            addon.key in requestedAddons,
                            !busy,
                        ) {
                            onAddon(addon.key)
                        }
                    }
                    OutlinedTextField(
                        value = otherAddon,
                        onValueChange = onOtherAddon,
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Other add-ons") },
                        placeholder = { Text("Describe what you need") },
                        enabled = !busy,
                        maxLines = 4,
                    )
                }
            }
            if (pdf != null)
                PressTextButton({ discard = true }, enabled = !busy) {
                    Text("Discard this draft", color = MaterialTheme.colorScheme.error)
                }
        }
        Surface(shadowElevation = 6.dp) {
            Column(
                Modifier.padding(horizontal = 22.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (busy) {
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    val files = listOfNotNull(pdf) + attachments.map { it.pdf }
                    val stage = progress * files.size
                    val index = stage.toInt()
                    Text(
                        when {
                            progress >= 1f -> "Saving request…"
                            files.isNotEmpty() && progress > 0f ->
                                "File ${index + 1} of ${files.size} · ${files[index].name} · ${((stage - index) / .97f * 100).toInt().coerceAtMost(100)}%"
                            else -> "Preparing files…"
                        },
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                if ((!settings.acceptingOrders && revisionNote == null) || settingsError != null)
                    Text(
                        settingsError ?: "The shop has paused new requests. Your draft is saved.",
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                PrimaryButton(
                    if (busy) "Please wait…" else "Review request",
                    {
                        reviewedSettings = settings
                        review = true
                    },
                    Modifier.fillMaxWidth(),
                    canSubmit,
                    Icons.AutoMirrored.Filled.ArrowForward,
                )
            }
        }
    }
    if (review && pdf != null)
        AlertDialog(
            onDismissRequest = { review = false },
            title = {
                Text(if (revisionNote != null) "Send the corrected request?" else "Ready to send?")
            },
            text = {
                Column(
                    Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val files =
                        listOf(pdf.name to options) + attachments.map { it.pdf.name to it.options }
                    files.forEachIndexed { index, (name, details) ->
                        if (index > 0) HorizontalDivider()
                        FileOptionsHeading(name, index + 1, files.size)
                        val layout =
                            if (details.slidesPerSide > 1)
                                "${details.slidesPerSide} slides per side · ${details.printedSides} printed sides per copy"
                            else details.scaleLabel
                        Text(
                            "${details.pageLabel} · ${paperLabel(details.paper)} · ${details.copies} copies\n" +
                                "${if (details.color) "Color" else "Black & white"} · " +
                                "${if (details.duplex) "Double-sided" else "Single-sided"} · $layout"
                        )
                    }
                    Text(
                        if (quoteOnly) "Final price confirmed by the shop"
                        else "Estimated total: ${pesos(options.total(reviewedSettings.rates))}",
                        fontWeight = FontWeight.Bold,
                    )
                    if (requestedAddons.isNotEmpty()) {
                        val labels =
                            PrintAddon.entries
                                .filter { it.key in requestedAddons }
                                .joinToString(", ") { it.label }
                        Text("Requested add-ons · $labels")
                    }
                    if (otherAddon.isNotBlank()) Text("Other add-ons · ${otherAddon.trim()}")
                    Text(
                        "Pickup at ${settings.name}. The shop will review your request and assign a queue number. Pay when you collect."
                    )
                }
            },
            confirmButton = {
                PressTextButton({
                    review = false
                    if (reviewedSettings.version == settings.version && canSubmit) onSubmit()
                }) {
                    Text(
                        if (reviewedSettings.version == settings.version && canSubmit) {
                            if (revisionNote != null) "Send correction" else "Submit request"
                        } else "Review updated details"
                    )
                }
            },
            dismissButton = { PressTextButton({ review = false }) { Text("Keep editing") } },
        )
    if (discard)
        AlertDialog(
            onDismissRequest = { discard = false },
            title = { Text("Discard draft?") },
            text = { Text("The selected PDF and print options will be removed from this device.") },
            confirmButton = {
                PressTextButton({
                    discard = false
                    onDiscard()
                }) {
                    Text("Discard")
                }
            },
            dismissButton = { PressTextButton({ discard = false }) { Text("Keep draft") } },
        )
}
