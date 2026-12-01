package com.printease.app.services

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.printease.app.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch

@Composable
internal fun MessageThread(
    desk: ServiceDesk,
    session: Session,
    parent: String,
    id: String,
    customerName: String,
    shopName: String,
    ownerId: String,
    enhanced: Boolean,
    alert: DeskAlert?,
) {
    if (session.manageShops) return
    val customer =
        customerName.trim().ifBlank {
            if (session.admin) "Customer" else session.name.trim().ifBlank { "Customer" }
        }
    val shop = shopName.trim().ifBlank { "Nano Print Alangilan" }
    var pageSize by rememberSaveable(id, session.uid) { mutableLongStateOf(100L) }
    var messages by remember(id, session.uid) { mutableStateOf<List<DeskMessage>?>(null) }
    var error by remember(id, session.uid) { mutableStateOf<String?>(null) }
    var sendError by remember { mutableStateOf<String?>(null) }
    var text by rememberSaveable(id, session.uid) { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val scroll = rememberScrollState()
    LaunchedEffect(messages?.lastOrNull()?.id) {
        if (!messages.isNullOrEmpty()) scroll.scrollTo(scroll.maxValue)
    }
    LaunchedEffect(id, session.uid, parent, pageSize) {
        desk
            .messages(session, parent, id, pageSize)
            .catch { error = deskError(it) }
            .collect { messages = it }
    }
    LaunchedEffect(alert?.time, messages != null) {
        if (enhanced && alert != null && messages != null && error == null) {
            runCatching { desk.markRead(session, parent, id) }
        }
    }
    Panel(Modifier.fillMaxWidth()) {
        Text(
            if (session.admin) "Message customer" else "Message shop",
            style = MaterialTheme.typography.titleLarge,
        )
        Text(
            "Visible to the customer and authorized shop staff.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        when {
            error != null -> Text(error.orEmpty(), color = MaterialTheme.colorScheme.error)
            messages == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
            else -> {
                if ((messages?.size ?: 0) > pageSize)
                    PressOutlinedButton(onClick = { pageSize += 100 }) {
                        Text("Load older messages")
                    }
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 320.dp).verticalScroll(scroll),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    for (message in messages.orEmpty().takeLast(pageSize.toInt())) Surface(
                        modifier =
                            Modifier.align(
                                    if (message.senderId == session.uid) Alignment.End
                                    else Alignment.Start
                                )
                                .widthIn(max = 460.dp),
                        shape = MaterialTheme.shapes.medium,
                        color =
                            if (message.senderId == session.uid)
                                MaterialTheme.colorScheme.secondaryContainer
                            else MaterialTheme.colorScheme.surfaceVariant,
                    ) {
                        Column(
                            Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                if (message.senderRole == "Shop") shop else customer,
                                style = MaterialTheme.typography.labelLarge,
                            )
                            Text(message.text)
                            if (message.createdAt > 0)
                                Text(
                                    formatDate(message.createdAt),
                                    style = MaterialTheme.typography.labelSmall,
                                )
                        }
                    }
                }
                if (messages?.isEmpty() == true) Text("No messages yet.")
                OutlinedTextField(
                    text,
                    { text = it.take(1000) },
                    label = { Text("Message") },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !sending,
                )
                sendError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                PressButton(
                    onClick = {
                        sending = true
                        sendError = null
                        scope.launch {
                            try {
                                desk.send(session, parent, id, text, ownerId, enhanced)
                                text = ""
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                sendError = deskError(e)
                            } finally {
                                sending = false
                            }
                        }
                    },
                    enabled = !sending && text.isNotBlank(),
                ) {
                    Text(if (sending) "Sending…" else "Send message")
                }
            }
        }
    }
}
