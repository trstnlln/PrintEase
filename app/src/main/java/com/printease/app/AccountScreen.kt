package com.printease.app

import android.content.ClipData
import android.content.ClipboardManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.printease.app.shop.PickupAlertsCard
import com.printease.app.shop.ShopCard
import com.printease.app.shop.ShopMedia

@Composable
fun AccountContent(
    session: Session,
    demo: Boolean,
    busy: Boolean,
    onSwitch: (Boolean) -> Unit,
    onSignOut: () -> Unit,
    settings: ShopSettings = ShopSettings(),
    onSettings: () -> Unit = {},
    shops: List<PrintShop> = emptyList(),
    shopMedia: Map<String, ShopMedia> = emptyMap(),
    shopsError: String? = null,
    shopsLoading: Boolean = false,
) {
    val context = LocalContext.current
    var showId by remember(session.uid) { mutableStateOf(false) }
    Column(
        Modifier.widthIn(max = 700.dp)
            .fillMaxHeight()
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Eyebrow("YOUR WORKSPACE")
        Text("Account & print guide", style = MaterialTheme.typography.headlineLarge)
        Panel(Modifier.fillMaxWidth()) {
            UserAvatar(session, size = 88.dp)
            Text(session.name, style = MaterialTheme.typography.titleLarge)
            Text(session.email, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (session.admin)
                Text(
                    if (demo || !session.manageShops) "Shop Staff" else "PrintEase Admin",
                    fontWeight = FontWeight.SemiBold,
                )
        }
        if (!demo) {
            Panel(Modifier.fillMaxWidth()) {
                PressTextButton({ showId = !showId }) {
                    Text(if (showId) "Hide PrintEase Account ID" else "PrintEase Account ID")
                }
                if (showId) {
                    Text(session.uid, style = MaterialTheme.typography.bodySmall)
                    PressOutlinedButton({
                        context
                            .getSystemService(ClipboardManager::class.java)
                            .setPrimaryClip(
                                ClipData.newPlainText("PrintEase Account ID", session.uid)
                            )
                    }) {
                        Text("Copy Account ID")
                    }
                }
            }
        }
        if (session.manageShops && !demo) {
            Panel(Modifier.fillMaxWidth()) {
                Text("Printing shops", style = MaterialTheme.typography.titleLarge)
                PressOutlinedButton(
                    onSettings,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Manage printing shops")
                }
            }
        } else {
            val visibleShops =
                if (session.admin || shops.isEmpty()) listOf(PrintShop(session.shopId, settings))
                else shops.filterNot { it.archived }
            Text("Printing shops", style = MaterialTheme.typography.titleLarge)
            shopsError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            if (shopsLoading) LinearProgressIndicator(Modifier.fillMaxWidth())
            visibleShops.forEach { shop ->
                key(shop.id) {
                    ShopCard(
                        shop.settings,
                        Modifier.fillMaxWidth(),
                        onEdit = if (session.admin) onSettings else null,
                        stackActions = true,
                        media = shopMedia[shop.id],
                        showPrintRates = true,
                    )
                }
            }
            if (session.admin) {
                PressOutlinedButton(
                    onSettings,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Manage shop details & rates")
                }
            }
        }
        if (!demo && !session.admin) PickupAlertsCard()
        if (demo)
            Panel(Modifier.fillMaxWidth()) {
                Text("Try the other side", style = MaterialTheme.typography.titleLarge)
                Text(
                    "Orders are shared between demo roles on this device and remain after restarting. Demo does not send documents to Firebase."
                )
                PressOutlinedButton(
                    { onSwitch(!session.admin) },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    Icon(Icons.Default.SwapHoriz, null)
                    Spacer(Modifier.width(8.dp))
                    Text(if (session.admin) "Switch to customer" else "Switch to administrator")
                }
            }
        PressOutlinedButton(
            onSignOut,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        ) {
            Text("Sign out")
        }
        Text(
            "PrintEase ${BuildConfig.VERSION_NAME} · Native Android\nPDF, JPG, and PNG, up to $MAX_FILE_MB MB per file. Keep your queue number for pickup.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
