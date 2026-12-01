package com.printease.app.shop

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.printease.app.*
import com.printease.app.R

@Composable
fun ShopCard(
    settings: ShopSettings,
    modifier: Modifier = Modifier,
    onEdit: (() -> Unit)? = null,
    stackActions: Boolean = false,
    onRequestService: (() -> Unit)? = null,
    media: ShopMedia? = null,
    showPrintRates: Boolean = false,
) {
    val context = LocalContext.current
    val services = offeredShopServices(settings)
    val isNanoPrint = settings.name in listOf("Nano Print Alangilan", "Nano Alangilan")
    val isGigaPrint = settings.name.startsWith("GigaPrint", ignoreCase = true)
    val logo =
        when {
            isNanoPrint -> R.drawable.nano_print_alangilan
            isGigaPrint -> R.drawable.gigaprint_alangilan
            else -> null
        }
    var showServices by rememberSaveable(settings.name) { mutableStateOf(false) }
    var ratesExpanded by rememberSaveable(settings.name) { mutableStateOf(false) }
    Panel(modifier) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Surface(
                color =
                    if (logo != null) Color.White else MaterialTheme.colorScheme.primaryContainer,
                shape = RoundedCornerShape(14.dp),
            ) {
                val photo = media?.photoUrl?.takeIf { it.isNotBlank() }
                if (logo != null || photo != null) {
                    val fallback = logo?.let { painterResource(it) }
                    AsyncImage(
                        model = photo ?: logo,
                        placeholder = fallback,
                        error = fallback,
                        contentDescription = null,
                        modifier = Modifier.size(80.dp),
                        contentScale = ContentScale.Fit,
                    )
                } else
                    Icon(
                        Icons.Default.Storefront,
                        null,
                        Modifier.padding(12.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(settings.name, style = MaterialTheme.typography.titleMedium)
                Text(
                    if (settings.acceptingOrders) "Online requests open"
                    else "Online requests paused",
                    style = MaterialTheme.typography.labelMedium,
                    color =
                        if (settings.acceptingOrders) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.error,
                )
            }
            if (onEdit != null)
                PressIconButton(onEdit) { Icon(Icons.Default.Edit, "Edit shop details") }
        }
        Text(settings.address, style = MaterialTheme.typography.bodyMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Default.Schedule, null, Modifier.size(18.dp))
            Text(settings.pickupHours, style = MaterialTheme.typography.bodySmall)
        }
        Text(
            "Collect and pay at the shop near campus.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (showPrintRates) {
            PressOutlinedButton(
                { ratesExpanded = !ratesExpanded },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text(if (ratesExpanded) "Hide print rates" else "Print rates")
            }
            if (ratesExpanded) {
                Text(
                    if (settings.ratesConfirmed) "Shop-confirmed rates."
                    else "Sample estimates. The shop confirms the final price.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                DetailLine("A4 / Letter · B&W", "${pesos(settings.rates.bw)} / side")
                DetailLine("A4 / Letter · Color", "${pesos(settings.rates.color)} / side")
                DetailLine("Legal paper surcharge", "+${pesos(settings.rates.legalExtra)} / side")
            }
        }
        PressOutlinedButton(
            {
                val query =
                    if (
                        settings.name == "Nearby print shop" &&
                            settings.address == "Near BSU Alangilan campus"
                    )
                        "printing shops near BSU Alangilan"
                    else "${settings.name} ${settings.address}"
                val mapsUrl =
                    media?.mapUrl?.takeIf { it.isNotBlank() }
                        ?: when {
                            isNanoPrint -> "https://maps.app.goo.gl/UeGzZ8LD94jHZWJeA"
                            isGigaPrint -> "https://maps.app.goo.gl/RKDj8ww6rQ9PbFXH9"
                            else ->
                                "https://www.google.com/maps/search/?api=1&query=${Uri.encode(query)}"
                        }
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(mapsUrl)))
                }
            },
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Icon(Icons.Default.NearMe, null, Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                if (settings.name == "Nearby print shop") "Find shops near campus"
                else "View location"
            )
        }
        if (settings.contactEmail.isNotBlank() || settings.facebookUrl.isNotBlank()) {
            val contacts: @Composable (Modifier) -> Unit = { buttonModifier ->
                if (settings.contactEmail.isNotBlank())
                    PressOutlinedButton(
                        {
                            runCatching {
                                    context.startActivity(
                                        Intent(
                                            Intent.ACTION_SENDTO,
                                            Uri.fromParts("mailto", settings.contactEmail, null),
                                        )
                                    )
                                }
                                .onFailure {
                                    android.widget.Toast.makeText(
                                            context,
                                            "No email app found. Email ${settings.contactEmail}",
                                            android.widget.Toast.LENGTH_LONG,
                                        )
                                        .show()
                                }
                        },
                        buttonModifier.heightIn(min = 48.dp),
                    ) {
                        Text("Email shop")
                    }
                if (settings.facebookUrl.isNotBlank())
                    PressOutlinedButton(
                        {
                            runCatching {
                                    context.startActivity(
                                        Intent(Intent.ACTION_VIEW, Uri.parse(settings.facebookUrl))
                                    )
                                }
                                .onFailure {
                                    android.widget.Toast.makeText(
                                            context,
                                            "No browser app is available.",
                                            android.widget.Toast.LENGTH_LONG,
                                        )
                                        .show()
                                }
                        },
                        buttonModifier.heightIn(min = 48.dp),
                    ) {
                        Text("Facebook")
                    }
            }
            if (stackActions) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    contacts(Modifier.fillMaxWidth())
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    contacts(Modifier.weight(1f))
                }
            }
        }
        onRequestService?.let {
            PressOutlinedButton(
                onClick = it,
                enabled = settings.acceptingOrders && services.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text("Request a service")
            }
        }
        if (services.isNotEmpty()) {
            HorizontalDivider()
            PressTextButton(
                onClick = { showServices = !showServices },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text(if (showServices) "Hide shop services" else "View shop services")
                Spacer(Modifier.width(8.dp))
                Icon(if (showServices) Icons.Default.ExpandLess else Icons.Default.ExpandMore, null)
            }
            if (showServices) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    services.forEach { (id, name) ->
                        val price =
                            settings.customServices[id]?.price ?: settings.serviceCatalog?.get(id)
                        val detail =
                            if (price != null && price > 0) "$name · from ${pesos(price)}" else name
                        Text(detail, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
