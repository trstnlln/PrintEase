package com.printease.app.shop

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.printease.app.*
import kotlinx.coroutines.launch

@Composable
fun PickupAlertsCard() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var enabled by remember {
        mutableStateOf(PickupAlerts.enabled(context) && PickupAlerts.allowed(context))
    }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    fun update(value: Boolean) {
        saving = true
        scope.launch {
            try {
                PickupAlerts.setEnabled(context, value)
                enabled = value
                error = null
            } catch (_: Exception) {
                enabled = false
                error = "Could not update pickup alerts. Check your connection and try again."
            } finally {
                saving = false
            }
        }
    }
    val permission =
        androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
        ) { granted ->
            if (granted) update(true)
            else error = "Allow notifications in Android Settings to receive pickup alerts."
        }
    Panel(Modifier.fillMaxWidth()) {
        Text("A heads-up when it’s ready", style = MaterialTheme.typography.titleLarge)
        Text(
            "Receive private pickup reminders. Android checks periodically (about every 15 minutes) and may delay checks to save battery. Open Orders for the latest status.",
            style = MaterialTheme.typography.bodySmall,
        )
        PreferenceSwitch(
            "Pickup alerts",
            if (saving) "Updating…"
            else if (enabled) "Enabled on this device" else "Off on this device",
            enabled,
            !saving,
        ) { value ->
            if (value && !PickupAlerts.allowed(context))
                permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
            else update(value)
        }
        error?.let {
            Text(
                it,
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}
