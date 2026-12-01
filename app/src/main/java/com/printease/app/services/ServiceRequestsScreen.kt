package com.printease.app.services

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.printease.app.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch

@Composable
internal fun ServiceRequestsContent(
    desk: ServiceDesk,
    documents: Documents,
    session: Session,
    settings: ShopSettings,
    enhanced: Boolean,
    alerts: List<DeskAlert>,
    selectedRequest: String,
    pickup: NativePickup,
    securePickup: Boolean,
    startForm: Boolean = false,
) {
    val accepting = settings.acceptingOrders
    val shopName = settings.name
    var requests by remember(session.uid) { mutableStateOf<List<ServiceRequest>?>(null) }
    var loadError by remember(session.uid) { mutableStateOf<String?>(null) }
    var page by
        rememberSaveable(session.uid, session.shopId, selectedRequest) {
            mutableStateOf(if (startForm && accepting) "new" else selectedRequest)
        }
    var saveError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var upload by remember { mutableStateOf<Pair<String, Float>?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(session) {
        desk.requests(session).catch { loadError = deskError(it) }.collect { requests = it }
    }
    val draftOwner = scopedReadKey(session.shopId, session.uid)
    fun action(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        saveError = null
        scope.launch {
            try {
                block()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                saveError = deskError(error)
            } finally {
                busy = false
            }
        }
    }
    BackHandler(enabled = page.isNotEmpty()) {
        if (!busy) {
            page = ""
            saveError = null
        }
    }
    var savingDesignId by rememberSaveable(session.uid) { mutableStateOf<String?>(null) }
    var savingBack by rememberSaveable(session.uid) { mutableStateOf(false) }
    var previewDesign by
        remember(session.uid, page) { mutableStateOf<Pair<ServiceRequest, Boolean>?>(null) }
    val context = LocalContext.current
    val fileSaver =
        rememberLauncherForActivityResult(
            ActivityResultContracts.CreateDocument("application/pdf")
        ) { uri ->
            val id = savingDesignId
            savingDesignId = null
            val back = savingBack
            if (uri != null && id != null)
                action { desk.saveDesign(id, uri, context, back, session.shopId) }
        }
    key(page) {
        Column(
            Modifier.widthIn(max = 700.dp)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (page.isNotEmpty())
                PressTextButton(
                    onClick = {
                        page = ""
                        saveError = null
                    },
                    enabled = !busy,
                ) {
                    Text("Back to service requests")
                }
            loadError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            saveError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            when {
                loadError != null -> Unit
                requests == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
                page == "new" -> {
                    upload?.let { (name, progress) ->
                        Panel(Modifier.fillMaxWidth()) {
                            Text(
                                if (name.isBlank()) "Saving request…"
                                else "Uploading $name · ${(progress * 100).toInt()}%"
                            )
                            if (name.isNotBlank())
                                LinearProgressIndicator(
                                    progress = { progress },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                        }
                    }
                    ServiceForm(
                        documents,
                        desk,
                        draftOwner,
                        enhanced,
                        settings,
                        busy,
                        action = ::action,
                    ) { draft ->
                        try {
                            desk.submit(
                                session,
                                draft.id,
                                draft.service,
                                draft.quantity.toIntOrNull() ?: 0,
                                draft.details,
                                if (draft.service == "tarpaulin") draft.size else "",
                                draft.sides,
                                draft.front,
                                if (enhanced) draft.back else null,
                                settings = settings,
                                onProgress = { name, progress -> upload = name to progress },
                            )
                        } catch (error: CancellationException) {
                            throw error
                        } catch (error: Exception) {
                            error(
                                "${deskError(error)} Your draft stays saved. Retry to reuse files already uploaded."
                            )
                        } finally {
                            upload = null
                        }
                        desk.clearDraft(draftOwner)
                        page = draft.id
                    }
                }
                page.isNotEmpty() -> {
                    val request = requests?.find { it.id == page }
                    if (request == null) Text("Loading request…")
                    else {
                        ServiceDetail(
                            request,
                            session,
                            busy,
                            enhanced = enhanced,
                            securePickup = securePickup,
                            onPreviewDesign = { back -> previewDesign = request to back },
                            onSaveDesign = { name, back ->
                                savingDesignId = request.id
                                savingBack = back
                                fileSaver.launch(name.replace('/', '_').replace('\\', '_'))
                            },
                            onChange = { change, quote, pickup, breakdown ->
                                action {
                                    desk.update(
                                        session,
                                        request,
                                        change,
                                        quote,
                                        pickup,
                                        breakdown,
                                        enhanced,
                                    )
                                }
                            },
                        )
                        if (securePickup)
                            PickupPanel(
                                pickup,
                                session,
                                "serviceRequests",
                                request.id,
                                request.status == "Ready for pickup",
                                request.status == "Completed",
                                request.quote,
                                version = request.version,
                                canEdit = !busy,
                            ) {
                                desk.update(session, request, "progress", enhanced = enhanced)
                            }
                        MessageThread(
                            desk,
                            session,
                            "serviceRequests",
                            request.id,
                            request.customerName,
                            shopName,
                            request.ownerId,
                            enhanced,
                            alerts.find { it.kind == "serviceRequests" && it.id == request.id },
                        )
                    }
                }
                else -> {
                    if (!session.admin)
                        PressButton(
                            onClick = { page = "new" },
                            enabled = accepting,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (accepting) "Request a service" else "Online requests paused")
                        }
                    if (requests?.isEmpty() == true)
                        Panel(Modifier.fillMaxWidth()) {
                            Text(
                                "No service requests yet",
                                style = MaterialTheme.typography.titleLarge,
                            )
                            Text("Requests and shop quotes appear here.")
                        }
                    for (request in requests.orEmpty()) OutlinedCard(
                        onClick = { page = request.id },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                request.serviceLabel.ifBlank { shopServiceName(request.service) },
                                style = MaterialTheme.typography.titleMedium,
                            )
                            Text(
                                if (
                                    alerts.any {
                                        it.kind == "serviceRequests" && it.id == request.id
                                    }
                                )
                                    "Unread · ${request.status}"
                                else request.status,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Text(
                                if (session.admin) request.customerName
                                else formatDate(request.createdAt)
                            )
                        }
                    }
                }
            }
        }
    }
    previewDesign?.let { (request, back) ->
        PreviewDialog(
            name = (if (back) request.backName else request.designName).orEmpty(),
            documents = documents,
            load = { desk.loadDesign(request.id, back, session.shopId) },
            deleteLoadedFile = !BuildConfig.DEMO,
            onClose = { previewDesign = null },
        )
    }
}
