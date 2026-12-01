package com.printease.app.shop

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.printease.app.ShopSettings

@Composable
internal fun NewShopDialog(onDismiss: () -> Unit, onCreate: (ShopSettings, String) -> Unit) {
    var name by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var hours by remember { mutableStateOf("") }
    var uid by remember { mutableStateOf("") }
    val profile =
        remember(name, address, hours) {
            runCatching {
                    ShopSettings(name.trim(), address.trim(), hours.trim(), contactEmail = "")
                }
                .getOrNull()
        }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add a printing shop") },
        text = {
            Column(
                Modifier.heightIn(max = 400.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    name,
                    { name = it.take(100) },
                    label = { Text("Shop name") },
                    singleLine = true,
                )
                OutlinedTextField(address, { address = it.take(300) }, label = { Text("Address") })
                OutlinedTextField(hours, { hours = it.take(200) }, label = { Text("Pickup hours") })
                OutlinedTextField(
                    uid,
                    { uid = it.take(128) },
                    label = { Text("Staff PrintEase Account ID") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            TextButton(
                { profile?.let { onCreate(it, uid.trim()) } },
                enabled = profile != null && uid.isNotBlank(),
            ) {
                Text("Add shop")
            }
        },
        dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
    )
}
