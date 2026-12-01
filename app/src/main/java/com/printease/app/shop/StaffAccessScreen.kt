package com.printease.app.shop

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.printease.app.Panel
import com.printease.app.PressOutlinedButton
import com.printease.app.PrintShop
import com.printease.app.Session
import com.printease.app.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun StaffAccessScreen(
    session: Session,
    shopName: String,
    shops: List<PrintShop>,
    management: ShopManagement,
    refresh: Int,
) {
    var staff by remember(session) { mutableStateOf(emptyList<StaffMember>()) }
    var failure by remember(session) { mutableStateOf<String?>(null) }
    var notice by remember(session) { mutableStateOf<String?>(null) }
    var busy by remember(session) { mutableStateOf(false) }
    var uid by remember(session) { mutableStateOf("") }
    var name by remember(session) { mutableStateOf("") }
    var editing by remember(session) { mutableStateOf<StaffMember?>(null) }
    val scope = rememberCoroutineScope()
    fun update(success: String? = null, change: suspend () -> Unit = {}) {
        if (busy) return
        busy = true
        failure = null
        notice = null
        scope.launch {
            try {
                change()
                staff = management.staff(session)
                notice = success
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failure = friendlyError(error)
            } finally {
                busy = false
            }
        }
    }
    LaunchedEffect(session, refresh) { update() }

    Column(
        Modifier.widthIn(max = 700.dp)
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(shopName, style = MaterialTheme.typography.headlineMedium)
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        failure?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        notice?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        Panel(Modifier.fillMaxWidth()) {
            Text("Add staff", style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(
                uid,
                { uid = it.take(128) },
                Modifier.fillMaxWidth(),
                label = { Text("PrintEase Account ID") },
                singleLine = true,
            )
            OutlinedTextField(
                name,
                { name = it.take(100) },
                Modifier.fillMaxWidth(),
                label = { Text("Staff name (optional)") },
                singleLine = true,
            )
            PressOutlinedButton(
                {
                    update("Staff access added.") {
                        management.add(session, uid.trim(), name)
                        uid = ""
                        name = ""
                    }
                },
                enabled = !busy && uid.isNotBlank(),
            ) {
                Text("Add staff member")
            }
        }
        staff.forEach { member ->
            Panel(Modifier.fillMaxWidth()) {
                Text(
                    member.name.ifBlank { member.id },
                    style = MaterialTheme.typography.titleMedium,
                )
                if (member.name.isNotBlank()) Text(member.id)
                if (member.id != session.uid) {
                    PressOutlinedButton({ editing = member }, enabled = !busy) {
                        Text("Manage access")
                    }
                }
            }
        }
    }

    editing?.let { member ->
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text("Manage access") },
            text = {
                Column(Modifier.heightIn(max = 300.dp).verticalScroll(rememberScrollState())) {
                    Text(member.name.ifBlank { member.id })
                    if (session.manageShops)
                        shops
                            .filter { !it.archived && it.id != session.shopId }
                            .forEach { shop ->
                                TextButton({
                                    editing = null
                                    update("Staff assignment updated.") {
                                        management.change(session, member.id, shop.id)
                                    }
                                }) {
                                    Text("Transfer to ${shop.settings.name}")
                                }
                            }
                    TextButton({
                        editing = null
                        update("Staff access removed.") {
                            management.change(session, member.id, null)
                        }
                    }) {
                        Text("Remove access")
                    }
                }
            },
            confirmButton = { TextButton({ editing = null }) { Text("Cancel") } },
        )
    }
}
