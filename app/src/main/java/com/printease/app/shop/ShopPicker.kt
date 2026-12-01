package com.printease.app.shop

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.printease.app.Panel
import com.printease.app.PressOutlinedButton
import com.printease.app.ShopSettings
import com.printease.app.ShopState

@Composable
internal fun ShopPicker(
    state: ShopState,
    forRequest: Boolean,
    busy: Boolean,
    onCreate: ((ShopSettings, String) -> Unit)? = null,
    onSelect: (String) -> Unit,
) {
    var showCreate by remember { mutableStateOf(false) }
    LazyColumn(
        Modifier.widthIn(max = 700.dp).fillMaxSize(),
        contentPadding = PaddingValues(22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Print shops", style = MaterialTheme.typography.headlineMedium)
                if (onCreate != null) {
                    PressOutlinedButton({ showCreate = true }, enabled = !busy) { Text("Add shop") }
                }
            }
        }
        state.directoryError?.let { item { Text(it, color = MaterialTheme.colorScheme.error) } }
        if (state.directoryLoading) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        items(state.shops.filter { !forRequest || !it.archived }, key = { it.id }) { shop ->
            Panel(Modifier.fillMaxWidth()) {
                Text(shop.settings.name, style = MaterialTheme.typography.titleLarge)
                Text(shop.settings.address, style = MaterialTheme.typography.bodyMedium)
                Text(shop.settings.pickupHours, style = MaterialTheme.typography.bodyMedium)
                Text(
                    when {
                        shop.archived -> "Archived"
                        shop.settings.acceptingOrders -> "Accepting online requests"
                        else -> "Online requests paused"
                    },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                PressOutlinedButton(
                    onClick = { onSelect(shop.id) },
                    enabled = !busy && (!forRequest || shop.settings.acceptingOrders),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        when {
                            forRequest -> "Print here"
                            state.session?.manageShops == true -> "Manage shop"
                            else -> "View orders & services"
                        }
                    )
                }
            }
        }
    }
    if (showCreate && onCreate != null) {
        NewShopDialog({ showCreate = false }) { profile, uid ->
            showCreate = false
            onCreate(profile, uid)
        }
    }
}
