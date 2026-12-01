package com.printease.app.shop

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import com.printease.app.*
import com.printease.app.R

private val nanoPrintServices =
    listOf(
        "Print & edit",
        "Photocopy",
        "Bookbind",
        "Scan",
        "Tarpapel",
        "School supplies",
        "Laminate",
        "Rush ID",
        "Vellum / Magazine",
        "Tarpaulin layout & CAD",
        "Brochure & Booklet",
    )

@Composable
fun ShopCard(
    settings: ShopSettings,
    modifier: Modifier = Modifier,
    onEdit: (() -> Unit)? = null,
    stackActions: Boolean = false,
) {
    val context = LocalContext.current
    val isNanoPrint = settings.name in listOf("Nano Print Alangilan", "Nano Alangilan")
    var showServices by rememberSaveable(settings.name) { mutableStateOf(false) }
    Panel(modifier) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Surface(
                color =
                    if (isNanoPrint) Color.White else MaterialTheme.colorScheme.primaryContainer,
                shape = RoundedCornerShape(14.dp),
            ) {
                if (isNanoPrint)
                    Image(
                        painterResource(R.drawable.nano_print_alangilan),
                        contentDescription = null,
                        modifier = Modifier.size(80.dp),
                    )
                else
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
                    if (isNanoPrint) "https://maps.app.goo.gl/gBCZetYJyz46RoeQ9"
                    else "https://www.google.com/maps/search/?api=1&query=${Uri.encode(query)}"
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
        if (isNanoPrint) {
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
                Text(
                    "Send PDF print requests in PrintEase. For other services and prices, contact the shop.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    nanoPrintServices.forEach { service ->
                        Text("•  $service", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
