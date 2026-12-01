package com.printease.app.services

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.printease.app.*
import java.time.LocalDateTime

@Composable
internal fun ServiceDetail(
    request: ServiceRequest,
    session: Session,
    busy: Boolean,
    enhanced: Boolean,
    securePickup: Boolean,
    onPreviewDesign: (Boolean) -> Unit,
    onSaveDesign: (String, Boolean) -> Unit,
    onChange: (String, Long?, String, ServiceQuote?) -> Unit,
) {
    var confirmCancel by rememberSaveable(request.id) { mutableStateOf(false) }
    if (confirmCancel)
        AlertDialog(
            onDismissRequest = { confirmCancel = false },
            title = { Text("Cancel this service request?") },
            text = { Text("The shop will see that you cancelled.") },
            confirmButton = {
                PressTextButton({
                    confirmCancel = false
                    onChange("Cancelled", null, "", null)
                }) {
                    Text("Cancel request")
                }
            },
            dismissButton = { PressTextButton({ confirmCancel = false }) { Text("Keep request") } },
        )
    Panel(Modifier.fillMaxWidth()) {
        Text(request.serviceLabel.ifBlank { shopServiceName(request.service) }, style = MaterialTheme.typography.titleLarge)
        Text(request.status, color = MaterialTheme.colorScheme.primary)
        if (session.admin && request.status == "Quoted")
            Text("Quote sent. Waiting for customer approval.")
        if (session.admin) DetailLine("Customer", request.customerName)
        DetailLine("Quantity", request.quantity.toString())
        if (request.sides.isNotBlank()) DetailLine("Print sides", request.sides)
        if (request.size.isNotBlank()) DetailLine("Dimensions", request.size)
        if (request.details.isNotBlank()) DetailLine("Instructions", request.details)
        if (request.removed)
            Text("The design files were removed under the shop’s retention policy.")
        else
            for ((back, name) in listOf(false to request.designName, true to request.backName)) {
                if (name == null) continue
                DetailLine(
                    if (back) "Back design"
                    else if (request.backName != null) "Front design" else "Design file",
                    name,
                )
                PressOutlinedButton(onClick = { onPreviewDesign(back) }, enabled = !busy) {
                    Text("Preview design")
                }
                PressTextButton(onClick = { onSaveDesign(name, back) }, enabled = !busy) {
                    Text("Download PDF")
                }
            }
        if (request.quote != null) {
            DetailLine("Shop quote", pesos(request.quote))
            request.quoteDetails?.let {
                DetailLine("Service", pesos(it.serviceFee))
                DetailLine("Extras", pesos(it.extrasFee))
                DetailLine("Pickup (PH time)", formatDate(it.pickupAt))
            }
            DetailLine(
                if (request.quoteDetails == null) "Pickup" else "Instructions",
                request.pickup,
            )
        } else if (request.status != "Cancelled")
            Text("Waiting for the shop to confirm the price and pickup.")
        if (!session.admin && enhanced && request.status in serviceQuoteStates) {
            PressTextButton(onClick = { confirmCancel = true }, enabled = !busy) {
                Text("Cancel request")
            }
        }
        if (!session.admin && request.status == "Quoted") {
            PressButton(onClick = { onChange("Approved", null, "", null) }, enabled = !busy) {
                Text("Approve quote")
            }
            PressOutlinedButton(
                onClick = { onChange("Declined", null, "", null) },
                enabled = !busy,
            ) {
                Text("Decline quote")
            }
        }
        if (session.admin && (!securePickup || request.status != "Ready for pickup"))
            serviceNextStatus[request.status]?.let { next ->
                PressButton(onClick = { onChange("progress", null, "", null) }, enabled = !busy) {
                    Text("Mark ${next.lowercase()}")
                }
            }
    }
    if (
        session.admin &&
            (request.status in serviceQuoteStates || enhanced && request.status == "Approved")
    ) {
        var quote by
            rememberSaveable(request.version) {
                mutableStateOf(
                    (request.quoteDetails?.serviceFee ?: request.quote)?.toString().orEmpty()
                )
            }
        var pickup by rememberSaveable(request.version) { mutableStateOf(request.pickup) }
        var extras by
            rememberSaveable(request.version) {
                mutableStateOf(request.quoteDetails?.extrasFee?.toString().orEmpty())
            }
        var pickupDate by
            rememberSaveable(request.version) {
                mutableStateOf(
                    request.quoteDetails
                        ?.let {
                            java.time.Instant.ofEpochMilli(it.pickupAt)
                                .atZone(campusZone)
                                .toLocalDateTime()
                                .toString()
                                .take(16)
                                .replace('T', ' ')
                        }
                        .orEmpty()
                )
            }
        val whenPickup =
            runCatching {
                    LocalDateTime.parse(pickupDate.trim().replace(' ', 'T'))
                        .atZone(campusZone)
                        .toInstant()
                        .toEpochMilli()
                }
                .getOrNull()
        val price = quote.toLongOrNull() ?: 0L
        val extrasPrice = extras.toLongOrNull() ?: 0L
        val breakdown =
            if (enhanced && whenPickup != null) ServiceQuote(price, extrasPrice, whenPickup)
            else null
        Panel(Modifier.fillMaxWidth()) {
            Text(
                if (request.status == "Quoted") "Update quote" else "Send a quote",
                style = MaterialTheme.typography.titleLarge,
            )
            OutlinedTextField(
                quote,
                { quote = it.filter(Char::isDigit).take(9) },
                label = { Text(if (enhanced) "Service price (₱)" else "Total (₱)") },
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                enabled = !busy,
            )
            if (enhanced) {
                OutlinedTextField(
                    extras,
                    { extras = it.filter(Char::isDigit).take(9) },
                    label = { Text("Extras (₱)") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    enabled = !busy,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                OutlinedTextField(
                    pickupDate,
                    { pickupDate = it.take(16) },
                    label = { Text("Pickup date and time (PH time)") },
                    placeholder = { Text("YYYY-MM-DD HH:MM") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    enabled = !busy,
                )
                Text(
                    "Total ${pesos(price + extrasPrice)}",
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            OutlinedTextField(
                pickup,
                { pickup = it.take(250) },
                label = {
                    Text(
                        if (enhanced) "Pickup instructions" else "Pickup schedule and instructions"
                    )
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
            PressButton(
                onClick = {
                    onChange(
                        "quote",
                        price + extrasPrice,
                        pickup.ifBlank { "Collect and pay at the shop." },
                        breakdown,
                    )
                },
                enabled =
                    !busy &&
                        price > 0 &&
                        price + extrasPrice in 1L..200000000L &&
                        (if (enhanced) breakdown != null else pickup.isNotBlank()),
            ) {
                Text("Send quote")
            }
        }
    }
}
