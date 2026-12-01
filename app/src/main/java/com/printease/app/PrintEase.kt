@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.printease.app

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.pullToRefresh
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.printease.app.services.MessageThread
import com.printease.app.services.ServiceRequestsContent
import com.printease.app.shop.ShopMedia
import com.printease.app.shop.ShopMediaApi
import com.printease.app.shop.ShopMediaScreen
import com.printease.app.shop.ShopPicker
import com.printease.app.shop.ShopSettingsContent
import com.printease.app.shop.StaffAccessScreen
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

@Composable
fun PrintEase(
    model: PrintViewModel,
    dark: Boolean = isSystemInDarkTheme(),
    onToggleTheme: (() -> Unit)? = null,
) {
    val authContext = LocalContext.current
    val state by model.shop.collectAsStateWithLifecycle()
    val busy by model.busy.collectAsStateWithLifecycle()
    val refreshing by model.refreshing.collectAsStateWithLifecycle()
    val refreshVersion by model.refreshVersion.collectAsStateWithLifecycle()
    val pullRefresh = rememberPullToRefreshState()
    val authError by model.authError.collectAsStateWithLifecycle()
    val progress by model.progress.collectAsStateWithLifecycle()
    val requestedRoute by model.route.collectAsStateWithLifecycle()
    val selected by model.selectedId.collectAsStateWithLifecycle()
    val requestedAddons by model.addons.collectAsStateWithLifecycle()
    val revisionNote by model.revisionNote.collectAsStateWithLifecycle()
    val submittedId by model.submittedId.collectAsStateWithLifecycle()
    val pdf by model.pdf.collectAsStateWithLifecycle()
    val attachments by model.attachments.collectAsStateWithLifecycle()
    val otherAddon by model.otherAddon.collectAsStateWithLifecycle()
    val options by model.options.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    var signOut by remember { mutableStateOf(false) }
    var preview by remember { mutableStateOf<PrintOrder?>(null) }
    var previewIndex by remember { mutableIntStateOf(0) }
    var draftPreview by remember { mutableIntStateOf(-1) }
    var downloadOrder by rememberSaveable { mutableStateOf<String?>(null) }
    var downloadIndex by rememberSaveable { mutableIntStateOf(0) }
    val fileSaver =
        rememberLauncherForActivityResult(
            ActivityResultContracts.CreateDocument("application/pdf")
        ) { uri ->
            val id = downloadOrder
            downloadOrder = null
            if (id != null && uri != null) model.savePrintFile(id, downloadIndex, uri)
        }
    fun downloadPdf(order: PrintOrder, index: Int) {
        val name =
            (if (index == 0) order.fileName else order.attachments[index - 1].fileName)
                .replace('/', '_')
                .replace('\\', '_')
        downloadOrder = order.id
        downloadIndex = index
        fileSaver.launch(if (name.endsWith(".pdf", true)) name else "$name.pdf")
    }
    LaunchedEffect(model) {
        model.messages.collect { snackbar.showSnackbar(it, duration = SnackbarDuration.Long) }
    }
    val session = state.session
    LaunchedEffect(session?.uid, session?.shopId, session?.admin) {
        preview = null
        draftPreview = -1
        downloadOrder = null
    }
    val route =
        if (
            session?.manageShops == true &&
                requestedRoute !in
                    listOf("home", "account", "settings", "shops", "staff", "shop-media")
        )
            "home"
        else requestedRoute
    val selectedService by model.selectedService.collectAsStateWithLifecycle()
    val historical by model.historicalOrder.collectAsStateWithLifecycle()
    val historyId =
        historical?.id?.takeIf { it == selected && historical?.shopId == session?.shopId }
    val detailBackRoute by model.detailBackRoute.collectAsStateWithLifecycle()
    var securePickup by remember(session?.uid) { mutableStateOf(BuildConfig.DEMO) }
    LaunchedEffect(session?.uid) { if (session != null) securePickup = model.pickup.enabled() }
    LaunchedEffect(session?.uid, session?.shopId, historyId) {
        if (!BuildConfig.DEMO && session != null && historyId != null)
            model.orderHistory
                .observe(historyId, session.shopId)
                .catch { model.historicalOrder.value = null }
                .collect { model.historicalOrder.value = it }
    }
    val customerId = session?.uid?.takeIf { !BuildConfig.DEMO && !session.admin }
    val directoryIds = state.shops.map { it.id }.toSet()
    var deskEnhanced by remember(session) { mutableStateOf(BuildConfig.DEMO) }
    var deskAlerts by
        remember(session?.uid, session?.admin) { mutableStateOf(emptyList<DeskAlert>()) }
    LaunchedEffect(session) {
        if (session != null) deskEnhanced = model.serviceDesk.enhancements(session.shopId)
    }
    val alertShops =
        if (customerId != null) directoryIds + session!!.shopId
        else if (session != null && !session.manageShops) setOf(session.shopId) else emptySet()
    val currentShopId by rememberUpdatedState(session?.shopId)
    val currentRoute by rememberUpdatedState(route)
    val currentOrder by rememberUpdatedState(selected)
    val currentService by rememberUpdatedState(selectedService)
    LaunchedEffect(session?.uid, session?.admin, alertShops, refreshVersion) {
        if (session == null || alertShops.isEmpty()) {
            deskAlerts = emptyList()
        } else {
            val watch =
                alertShops.map { id ->
                    model.serviceDesk.alerts(session.copy(shopId = id)).catch { emit(emptyList()) }
                }
            var previous: List<DeskAlert>? = null
            combine(watch) { lists -> lists.asList().flatten().sortedByDescending { it.time } }
                .collect { alerts ->
                    val known = previous
                    previous = alerts
                    deskAlerts = alerts
                    val incoming =
                        known?.let { before ->
                            alerts.firstOrNull { alert ->
                                val open =
                                    currentShopId == alert.shopId &&
                                        (alert.kind == "orders" &&
                                            currentRoute == "order-messages" &&
                                            alert.id == currentOrder ||
                                            alert.kind == "serviceRequests" &&
                                                currentRoute == "services" &&
                                                alert.id == currentService)
                                !open && alert !in before
                            }
                        }
                    if (incoming != null)
                        launch {
                            snackbar.showSnackbar(
                                when {
                                    session.admin ->
                                        "New customer message. Open Needs reply to view it."
                                    incoming.kind == "orders" -> "New message from your print shop."
                                    else -> "New service update from your print shop."
                                },
                                duration = SnackbarDuration.Long,
                            )
                        }
                }
        }
    }
    var allCustomerOrders by remember(customerId) { mutableStateOf(emptyList<PrintOrder>()) }
    LaunchedEffect(customerId, directoryIds, refreshVersion) {
        if (customerId != null && directoryIds.isNotEmpty()) {
            customerShopOrders(customerId, directoryIds).collect { allCustomerOrders = it }
        }
    }
    var shopMedia by remember { mutableStateOf(emptyMap<String, ShopMedia>()) }
    LaunchedEffect(session?.uid, refreshVersion) {
        if (session != null && !BuildConfig.DEMO) {
            try {
                shopMedia = ShopMediaApi.list()
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                // Bundled shop images and the last successful media list remain available.
            }
        }
    }
    val staffQueue =
        session?.takeIf { it.admin && !it.manageShops && route in listOf("home", "orders") }
    var staffServices by remember(staffQueue) { mutableStateOf(emptyList<ServiceRequest>()) }
    LaunchedEffect(staffQueue, refreshVersion) {
        if (staffQueue != null) {
            model.serviceDesk
                .requests(staffQueue)
                .catch { emit(emptyList()) }
                .collect { staffServices = it }
        }
    }
    val mainRoute = route in listOf("home", "orders", "account")
    val backRoute =
        when (route) {
            "staff",
            "shop-media" -> "settings"
            "settings" -> if (session?.manageShops == true) "shops" else "account"
            "print-shops" -> "home"
            "shops" -> "home"
            "services",
            "new-service" -> "home"
            "order-messages" -> "detail"
            "detail" -> detailBackRoute
            else -> "orders"
        }
    BackHandler(enabled = session != null && !mainRoute) { if (!busy) model.navigate(backRoute) }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            if (session != null)
                TopAppBar(
                    title = {
                        if (mainRoute) Brand()
                        else
                            Text(
                                when (route) {
                                    "request" -> "New print request"
                                    "settings" -> "Shop settings"
                                    "staff" -> "Staff access"
                                    "shop-media" -> "Shop photo and location"
                                    "print-shops",
                                    "shops" -> "Choose a print shop"
                                    "services",
                                    "new-service" -> "Service requests"
                                    "history" ->
                                        if (session.admin) "Print history" else "Find print orders"
                                    "order-messages" -> "Order messages"
                                    else -> "Order details"
                                },
                                style = MaterialTheme.typography.titleLarge,
                            )
                    },
                    navigationIcon = {
                        if (!mainRoute)
                            PressIconButton(
                                onClick = { model.navigate(backRoute) },
                                enabled = !busy,
                            ) {
                                Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back")
                            }
                    },
                    actions = {
                        onToggleTheme?.let { ThemeModeButton(dark, it) }
                        if (BuildConfig.DEMO) ModeBadge()
                        if (mainRoute)
                            PressIconButton(
                                onClick = { model.navigate("account") },
                                enabled = !busy,
                            ) {
                                UserAvatar(session, size = 36.dp)
                            }
                    },
                    colors =
                        TopAppBarDefaults.topAppBarColors(
                            containerColor = MaterialTheme.colorScheme.background
                        ),
                )
        },
        bottomBar = {
            if (session != null && mainRoute)
                NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                    listOfNotNull(
                            Triple("home", "Home", Icons.Default.GridView),
                            if (session.manageShops) null
                            else
                                Triple(
                                    "orders",
                                    if (session.admin) "Queue" else "Orders",
                                    Icons.AutoMirrored.Filled.ReceiptLong,
                                ),
                            Triple("account", "Account", Icons.Default.PersonOutline),
                        )
                        .forEach { (target, label, icon) ->
                            val interaction = remember { MutableInteractionSource() }
                            NavigationBarItem(
                                modifier = Modifier.pressFeedback(interaction),
                                interactionSource = interaction,
                                selected = route == target,
                                onClick = { model.navigate(target) },
                                icon = { Icon(icon, null) },
                                label = { Text(label) },
                            )
                        }
                }
        },
    ) { insets ->
        Box(
            Modifier.fillMaxSize()
                .padding(insets)
                .imePadding()
                .pullToRefresh(
                    isRefreshing = refreshing,
                    state = pullRefresh,
                    enabled =
                        session != null &&
                            (!busy || refreshing) &&
                            preview == null &&
                            draftPreview < 0 &&
                            !signOut,
                    onRefresh = model::refresh,
                ),
            contentAlignment = Alignment.TopCenter,
        ) {
            when {
                model.setupError != null ->
                    Column(
                        Modifier.padding(28.dp).widthIn(max = 560.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        Brand()
                        Text(
                            "Connect your Firebase project",
                            style = MaterialTheme.typography.headlineMedium,
                        )
                        Text(model.setupError!!)
                    }
                state.connecting ->
                    Column(
                        Modifier.align(Alignment.Center),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        Brand()
                        CircularProgressIndicator()
                        Text("Restoring your account…")
                    }
                session == null ->
                    AuthContent(
                        BuildConfig.DEMO,
                        busy,
                        authError ?: state.syncError,
                        model::demoLogin,
                        model::authenticate,
                        model::resetPassword,
                        onGoogle = { model.signInWithGoogle(authContext) },
                        dark = dark,
                        onToggleTheme = onToggleTheme,
                    )
                route in listOf("print-shops", "shops") || session.manageShops && route == "home" ->
                    ShopPicker(
                        state,
                        route == "print-shops",
                        busy,
                        onCreate = if (session.manageShops) model::createShop else null,
                    ) { id ->
                        model.selectShop(
                            id,
                            if (session.manageShops) "settings"
                            else if (route == "print-shops") "request" else "orders",
                        )
                    }
                state.shopLoading &&
                    route in listOf("request", "settings", "services", "new-service") ->
                    CircularProgressIndicator(Modifier.padding(32.dp))
                route == "request" && !session.admin ->
                    RequestContent(
                        pdf,
                        options,
                        busy,
                        progress,
                        onPick = { model.pickFiles(listOf(it)) },
                        onPickFiles = model::pickFiles,
                        onOptions = model::setOptions,
                        onSubmit = model::submit,
                        onPreview = { draftPreview = 0 },
                        settings = state.settings,
                        settingsError = state.settingsError,
                        queueStatus = state.queueStatus,
                        reviewAvailable = state.reviewAvailable,
                        paperSizesAvailable = state.paperSizesAvailable,
                        printToolsAvailable = state.printToolsAvailable,
                        onPreviewAttachment = { draftPreview = it + 1 },
                        onResizeImage = model::resizeImage,
                        requestedAddons = requestedAddons,
                        revisionNote = revisionNote,
                        onAddon = model::toggleAddon,
                        otherAddon = otherAddon,
                        onOtherAddon = model::changeOtherAddon,
                        attachments = attachments,
                        onAddFiles = model::addFiles,
                        onChangeAttachment = model::changeAttachment,
                        onRemoveFile = model::removePrintFile,
                        onDiscard = {
                            model.discardDraft()
                            model.navigate("home")
                        },
                    )
                route == "history" ->
                    OrderHistoryScreen(
                        model.orderHistory,
                        session,
                        state.orders,
                        model::openHistoryOrder,
                        refreshVersion,
                    )
                (route == "services" || route == "new-service") && !session.manageShops ->
                    key(session.uid, session.shopId) {
                        ServiceRequestsContent(
                            model.serviceDesk,
                            model.documents,
                            session,
                            state.settings.copy(
                                acceptingOrders =
                                    state.settings.acceptingOrders &&
                                        !state.shopArchived &&
                                        state.settingsError == null
                            ),
                            deskEnhanced,
                            deskAlerts.filter { it.shopId == session.shopId },
                            selectedService,
                            model.pickup,
                            securePickup,
                            startForm = route == "new-service",
                        )
                    }
                route == "order-messages" -> {
                    val order =
                        state.orders.find { it.id == selected }
                            ?: historical?.takeIf {
                                it.id == selected &&
                                    it.shopId == session.shopId &&
                                    (session.admin || it.ownerId == session.uid)
                            }
                    if (order != null)
                        Column(
                            Modifier.widthIn(max = 700.dp)
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState())
                                .padding(22.dp)
                        ) {
                            MessageThread(
                                model.serviceDesk,
                                session,
                                "orders",
                                selected,
                                order.studentName,
                                state.settings.name,
                                order.ownerId,
                                deskEnhanced,
                                deskAlerts.find {
                                    it.shopId == session.shopId &&
                                        it.kind == "orders" &&
                                        it.id == selected
                                },
                            )
                        }
                    else EmptyPanel("Order unavailable", "Return to Orders to open your request.")
                }
                route == "detail" -> {
                    val order =
                        state.orders.find { it.id == selected }
                            ?: historical?.takeIf {
                                it.id == selected &&
                                    it.shopId == session.shopId &&
                                    (session.admin || it.ownerId == session.uid)
                            }
                    if (order != null)
                        OrderDetail(
                            order,
                            session.admin,
                            busy,
                            state.cached,
                            model::transition,
                            {
                                previewIndex = 0
                                preview = order
                            },
                            settings = state.settings,
                            onEstimate = model::setPickupTime,
                            onReorder = model::reorder,
                            hasDraft = pdf != null,
                            reviewAvailable = state.reviewAvailable,
                            onReview = { action, version, note, price ->
                                model.reviewOrder(order.id, action, version, note, price)
                            },
                            onEdit = { model.editCorrection(order) },
                            onCleanup = { model.cleanupPdf(order.id) },
                            onSaveFile = { index -> downloadPdf(order, index) },
                            onMessages =
                                if (session.manageShops) null
                                else {
                                    { model.navigate("order-messages") }
                                },
                            securePickup = securePickup,
                            pickupPanel = {
                                if (securePickup)
                                    PickupPanel(
                                        model.pickup,
                                        session,
                                        "orders",
                                        order.id,
                                        order.status == OrderStatus.Ready,
                                        order.status == OrderStatus.Completed,
                                        order.total,
                                        canEdit = !busy && !state.cached,
                                    ) {
                                        model.completeDemoOrder(order.id)
                                    }
                            },
                            printToolsAvailable = state.printToolsAvailable,
                            onPrinted = { index, checked ->
                                model.markPrinted(order.id, index, checked)
                            },
                            onPreviewAttachment = {
                                previewIndex = it
                                preview = order
                            },
                        )
                    else
                        EmptyPanel(
                            "Order unavailable",
                            "It may still be syncing. Return to Orders to refresh your view.",
                            Icons.Default.CloudOff,
                        )
                }
                route == "shop-media" && session.admin && !BuildConfig.DEMO ->
                    ShopMediaScreen(shopMedia[session.shopId], busy, model::saveShopMedia)
                route == "staff" && session.admin && !BuildConfig.DEMO ->
                    StaffAccessScreen(
                        session,
                        state.settings.name,
                        state.shops,
                        model.shopManagement,
                        refreshVersion,
                    )
                route == "settings" && session.admin && state.shopArchived ->
                    EmptyPanel(
                        "Archived shop",
                        "Choose another shop to edit details or manage staff.",
                    )
                route == "settings" && session.admin ->
                    ShopSettingsContent(
                        state.settings,
                        busy,
                        retentionAvailable =
                            state.reviewAvailable &&
                                !BuildConfig.DEMO &&
                                session.shopId == NANO_SHOP,
                        scheduleAvailable = state.paperSizesAvailable,
                        stockAvailable = state.printToolsAvailable,
                        onSave = model::saveSettings,
                        onStaff =
                            if (BuildConfig.DEMO) null
                            else {
                                { model.navigate("staff") }
                            },
                        onMedia =
                            if (BuildConfig.DEMO) null
                            else {
                                { model.navigate("shop-media") }
                            },
                        onArchive =
                            if (session.manageShops && !BuildConfig.DEMO) model::archiveShop
                            else null,
                    )
                route == "account" ->
                    AccountContent(
                        session,
                        BuildConfig.DEMO,
                        busy,
                        model::demoLogin,
                        { signOut = true },
                        settings = state.settings,
                        shops = state.shops,
                        shopMedia = shopMedia,
                        shopsError = state.directoryError,
                        shopsLoading = state.directoryLoading,
                        onSettings = {
                            model.navigate(if (session.manageShops) "shops" else "settings")
                        },
                    )
                else ->
                    Dashboard(
                        state,
                        BuildConfig.DEMO,
                        route == "home",
                        onNew = {
                            model.navigate(
                                if (BuildConfig.DEMO || revisionNote != null) "request"
                                else "print-shops"
                            )
                        },
                        onChooseShop =
                            if (BuildConfig.DEMO || session.admin) null
                            else {
                                { model.navigate("shops") }
                            },
                        onOrder = model::openShopOrder,
                        shopMedia = shopMedia,
                        customerOrders =
                            if (customerId == null) null
                            else
                                allCustomerOrders.filterNot { it.shopId == session.shopId } +
                                    state.orders,
                        onServices = model::openServices,
                        onShopServices = { model.selectShop(it, "new-service") },
                        onHistory = { model.navigate("history") },
                        inbox = {
                            if (session.admin) {
                                StaffQueuePriorities(
                                    state.orders,
                                    staffServices,
                                    deskAlerts,
                                    session.shopId,
                                    model::openShopOrder,
                                    model::openDeskAlert,
                                )
                            } else if (deskAlerts.isNotEmpty())
                                Panel(Modifier.fillMaxWidth()) {
                                    Text(
                                        "Unread updates · ${deskAlerts.size}",
                                        style = MaterialTheme.typography.titleLarge,
                                    )
                                    for (alert in deskAlerts) {
                                        val order =
                                            (state.orders + allCustomerOrders).find {
                                                alert.kind == "orders" &&
                                                    it.id == alert.id &&
                                                    it.shopId == alert.shopId
                                            }
                                        val label =
                                            order?.fileName
                                                ?: if (alert.kind == "orders") "Print request"
                                                else "Service request"
                                        val shopLabel =
                                            state.shops
                                                .find { it.id == alert.shopId }
                                                ?.settings
                                                ?.name
                                        PressTextButton({ model.openDeskAlert(alert) }) {
                                            Text(
                                                if (shopLabel != null) "$shopLabel · $label"
                                                else "$label · ${alert.id.takeLast(6).uppercase()}"
                                            )
                                        }
                                    }
                                }
                        },
                        submittedId = submittedId,
                        hasDraft = pdf != null,
                    )
            }
            if (session != null)
                PullToRefreshDefaults.Indicator(
                    state = pullRefresh,
                    isRefreshing = refreshing,
                    modifier = Modifier.align(Alignment.TopCenter),
                )
        }
    }
    if (signOut)
        AlertDialog(
            onDismissRequest = { signOut = false },
            title = { Text("Sign out of PrintEase?") },
            text = {
                Text(
                    "Your submitted orders will stay saved. Any unfinished draft on this device will be removed."
                )
            },
            confirmButton = {
                PressTextButton(
                    onClick = {
                        signOut = false
                        model.signOut()
                    }
                ) {
                    Text("Sign out")
                }
            },
            dismissButton = {
                PressTextButton(onClick = { signOut = false }) { Text("Stay signed in") }
            },
        )
    preview?.let { order ->
        PreviewDialog(
            order.attachments.getOrNull(previewIndex - 1)?.fileName ?: order.fileName,
            model.documents,
            load = { model.loadDocument(order, previewIndex) },
            printOptions = order.attachments.getOrNull(previewIndex - 1)?.options ?: order.options,
            onClose = { preview = null },
            onDownload =
                if (session?.admin == true) {
                    { downloadPdf(order, previewIndex) }
                } else null,
        )
    }
    if (draftPreview >= 0) {
        val extra = attachments.getOrNull(draftPreview - 1)
        val file = if (draftPreview == 0) pdf else extra?.pdf
        if (file != null) {
            val selected = extra?.options ?: options
            val handout = selected.slidesPerSide > 1
            PreviewDialog(
                if (handout) "${file.name} · ${selected.slidesPerSide} slides per side"
                else file.name,
                model.documents,
                load = {
                    if (handout) File(model.documents.handout(file, selected).path)
                    else File(file.path)
                },
                onClose = { draftPreview = -1 },
                printOptions = selected.takeUnless { handout },
                deleteLoadedFile = handout,
            )
        }
    }
}
