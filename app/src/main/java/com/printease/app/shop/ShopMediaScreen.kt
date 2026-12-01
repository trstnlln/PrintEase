package com.printease.app.shop

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.printease.app.PressOutlinedButton

@Composable
internal fun ShopMediaScreen(media: ShopMedia?, busy: Boolean, onSave: (String, Uri?) -> Unit) {
    var map by remember(media) { mutableStateOf(media?.mapUrl.orEmpty()) }
    var photo by remember { mutableStateOf<Uri?>(null) }
    val picker =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            uri?.let { photo = it }
        }
    Column(
        Modifier.widthIn(max = 700.dp)
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        OutlinedTextField(
            map,
            { map = it.take(2048) },
            Modifier.fillMaxWidth(),
            label = { Text("Google Maps link") },
            enabled = !busy,
        )
        PressOutlinedButton(
            { picker.launch(arrayOf("image/jpeg", "image/png")) },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (photo != null) "Photo selected · Change" else "Choose shop photo")
        }
        Text("JPG or PNG, up to 3 MB.")
        Button(
            { onSave(map, photo) },
            enabled = !busy && (photo != null || map != media?.mapUrl.orEmpty()),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Save photo and location")
        }
    }
}
