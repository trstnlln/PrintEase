package com.printease.app.services

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.printease.app.*
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ServiceForm(
    documents: Documents,
    desk: ServiceDesk,
    uid: String,
    enhanced: Boolean,
    settings: ShopSettings,
    busy: Boolean,
    action: (suspend () -> Unit) -> Unit,
    submit: suspend (ServiceDraft) -> Unit,
) {
    var draft by remember(uid) { mutableStateOf(desk.restoreDraft(uid)) }
    fun change(value: ServiceDraft) {
        draft = value
        desk.saveDraft(uid, value)
    }
    var discard by rememberSaveable { mutableStateOf(false) }
    if (discard)
        AlertDialog(
            onDismissRequest = { discard = false },
            title = { Text("Discard this draft?") },
            text = { Text("This clears the details and attachments saved on this device.") },
            confirmButton = {
                PressTextButton({
                    discard = false
                    desk.clearDraft(uid)
                    draft.front?.let { File(it.path).delete() }
                    draft.back?.let { File(it.path).delete() }
                    draft = ServiceDraft()
                }) {
                    Text("Discard draft")
                }
            },
            dismissButton = { PressTextButton({ discard = false }) { Text("Keep draft") } },
        )
    val choices = offeredShopServices(settings)
    val service = draft.service
    val startingPrice = settings.customServices[service]?.price ?: settings.serviceCatalog?.get(service)
    val quantity = draft.quantity
    val size = draft.size
    val sides = draft.sides
    val design = draft.front
    val double = enhanced && isIdService(service) && sides == "Double-sided"
    var preview by remember { mutableStateOf<PdfFile?>(null) }
    var menu by remember { mutableStateOf(false) }
    var pickBack by rememberSaveable { mutableStateOf(false) }
    val pick =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            val back = pickBack
            if (uri != null)
                action {
                    val file = documents.import(uri)
                    val previous = if (back) draft.back else draft.front
                    change(if (back) draft.copy(back = file) else draft.copy(front = file))
                    previous?.let { File(it.path).delete() }
                }
        }
    Panel(Modifier.fillMaxWidth()) {
        Text("Request a service", style = MaterialTheme.typography.titleLarge)
        Text("The shop will confirm availability, total price, and pickup before you approve.")
        ExposedDropdownMenuBox(expanded = menu, onExpandedChange = { if (!busy) menu = it }) {
            OutlinedTextField(
                value = choices[service] ?: "Choose an available service",
                onValueChange = {},
                readOnly = true,
                enabled = !busy,
                label = { Text("Service") },
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = menu) },
                modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
            )
            ExposedDropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                for ((value, label) in choices) {
                    DropdownMenuItem(
                        text = { Text(label) },
                        onClick = {
                            change(draft.copy(service = value))
                            menu = false
                        },
                    )
                }
            }
        }
        startingPrice?.takeIf { it > 0 }?.let { Text("Starting price ${pesos(it)}") }
        OutlinedTextField(
            quantity,
            { change(draft.copy(quantity = it.filter(Char::isDigit).take(4))) },
            label = { Text("Quantity") },
            modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            enabled = !busy,
        )
        if (service == "tarpaulin")
            OutlinedTextField(
                size,
                { change(draft.copy(size = it.take(120))) },
                label = { Text("Dimensions and unit") },
                placeholder = { Text("e.g. 3 × 4 ft") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
        if (isIdService(service)) {
            Text("Print sides")
            for (side in listOf("Single-sided", "Double-sided")) Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                RadioButton(
                    selected = sides == side,
                    onClick = { change(draft.copy(sides = side)) },
                    enabled = !busy,
                )
                Text(side)
            }
        }
        OutlinedTextField(
            draft.details,
            { change(draft.copy(details = it.take(1000))) },
            label = { Text("Instructions (optional)") },
            placeholder = {
                Text(
                    if (service in listOf("scan", "photocopy"))
                        "Tell the shop when you can bring the original."
                    else "Materials, color, layout, or other preferences"
                )
            },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
            enabled = !busy,
        )
        val files =
            if (double) listOf(false to design, true to draft.back) else listOf(false to design)
        for ((back, file) in files) {
            if (double)
                Text(
                    if (back) "Back design" else "Front design",
                    style = MaterialTheme.typography.labelLarge,
                )
            Text(file?.name ?: "PDF, JPG, or PNG up to $MAX_FILE_MB MB.")
            PressOutlinedButton(
                onClick = {
                    pickBack = back
                    pick.launch(arrayOf("application/pdf", "image/jpeg", "image/png"))
                },
                enabled = !busy,
            ) {
                Text(if (file == null) "Attach design (optional)" else "Replace design")
            }
            if (file != null) {
                PressOutlinedButton(onClick = { preview = file }, enabled = !busy) {
                    Text("Preview design")
                }
                PressTextButton(
                    onClick = {
                        change(if (back) draft.copy(back = null) else draft.copy(front = null))
                        File(file.path).delete()
                    },
                    enabled = !busy,
                ) {
                    Text("Remove attachment")
                }
            }
        }
        Text("Draft saved on this device.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        PressTextButton(onClick = { discard = true }, enabled = !busy) { Text("Discard draft") }
        PressButton(
            onClick = {
                action {
                    submit(draft)
                    draft.front?.let { File(it.path).delete() }
                    draft.back?.let { File(it.path).delete() }
                }
            },
            enabled =
                settings.acceptingOrders &&
                    !busy &&
                    service in choices &&
                    (quantity.toIntOrNull() ?: 0) in 1..1000 &&
                    (service != "tarpaulin" || size.isNotBlank()),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (busy) "Please wait…" else "Send request")
        }
    }
    preview?.let { file ->
        PreviewDialog(
            name = file.name,
            documents = documents,
            load = { File(file.path) },
            onClose = { preview = null },
        )
    }
}
