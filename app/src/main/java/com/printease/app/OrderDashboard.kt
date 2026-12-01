package com.printease.app

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.printease.app.shop.ShopCard
import com.printease.app.shop.ShopMedia

@Composable
fun Dashboard(
    state: ShopState,
    demo: Boolean,
    overview: Boolean,
    onNew: () -> Unit,
    onOrder: (PrintOrder) -> Unit,
    submittedId: String? = null,
    hasDraft: Boolean = false,
    onServices: (() -> Unit)? = null,
    onHistory: (() -> Unit)? = null,
    onChooseShop: (() -> Unit)? = null,
    onShopServices: (String) -> Unit = {},
    customerOrders: List<PrintOrder>? = null,
    shopMedia: Map<String, ShopMedia> = emptyMap(),
    inbox: @Composable () -> Unit = {},
) {
    val session = state.session ?: return
    var filter by rememberSaveable { mutableStateOf("All") }
    var search by rememberSaveable { mutableStateOf("") }
    var filterShop by rememberSaveable(session.uid) { mutableStateOf("") }
    var showShops by remember { mutableStateOf(false) }
    val shopNames = state.shops.associate { it.id to it.settings.name }
    val source =
        if (session.admin) sortedQueue(state.orders.filter { it.status.active })
        else (customerOrders ?: state.orders).sortedByDescending { it.createdAt }
    val filtered =
        source.filter { o ->
            (filterShop.isEmpty() || o.shopId == filterShop) &&
                (when (filter) {
                    "Active" -> o.status.active
                    "Ready" -> o.status == OrderStatus.Ready
                    "History" -> !o.status.active
                    "Pending" -> o.status == OrderStatus.Pending
                    else -> true
                }) &&
                (search.isBlank() ||
                    o.fileName.contains(search, true) ||
                    o.studentName.contains(search, true) ||
                    shopNames[o.shopId]?.contains(search, true) == true ||
                    o.queue?.toString() == search.trim())
        }
    LazyColumn(
        Modifier.widthIn(max = 900.dp).fillMaxSize(),
        contentPadding = PaddingValues(22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        if (!session.admin && !overview && submittedId != null)
            item {
                Panel(Modifier.fillMaxWidth()) {
                    Text("Request sent", style = MaterialTheme.typography.titleLarge)
                    Text("Request ID $submittedId", style = MaterialTheme.typography.bodySmall)
                    Text(
                        "Follow this request in Orders. The shop assigns a queue number after review."
                    )
                    state.orders
                        .find { it.id == submittedId }
                        ?.let { submitted ->
                            PressTextButton({ onOrder(submitted) }) { Text("View request") }
                        }
                }
            }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Eyebrow(if (session.admin) "NEARBY PRINT SHOP" else "PRINTING NEAR BSU ALANGILAN")
                Text(
                    if (session.admin) "Print queue"
                    else
                        greetingName(session.name).let {
                            if (it.isBlank()) "Hello!" else "Hello, $it."
                        },
                    style = MaterialTheme.typography.headlineLarge,
                )
                if (!overview)
                    Text(
                        if (session.admin) "Review and update incoming requests."
                        else "Track your requests from submission to pickup.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
            }
        }
        onChooseShop?.let { choose ->
            if (!overview)
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box {
                            PressOutlinedButton(
                                { showShops = true },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(shopNames[filterShop] ?: "All print shops")
                                Icon(Icons.Default.ExpandMore, null)
                            }
                            DropdownMenu(
                                expanded = showShops,
                                onDismissRequest = { showShops = false },
                            ) {
                                DropdownMenuItem(
                                    text = { Text("All print shops") },
                                    onClick = {
                                        filterShop = ""
                                        showShops = false
                                    },
                                )
                                for (shop in state.shops) DropdownMenuItem(
                                    text = { Text(shop.settings.name) },
                                    onClick = {
                                        filterShop = shop.id
                                        showShops = false
                                    },
                                )
                            }
                        }
                        PressTextButton(choose) { Text("Switch shop for services and history") }
                    }
                }
        }
        if (overview) {
            if (!session.admin)
                item {
                    Box(
                        Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(26.dp))
                            .background(
                                Brush.linearGradient(listOf(Color(0xFF123D32), Color(0xFF195440)))
                            )
                    ) {
                        Icon(
                            Icons.Default.Description,
                            null,
                            Modifier.align(Alignment.TopEnd).padding(22.dp).size(76.dp),
                            tint = Color.White.copy(alpha = .08f),
                        )
                        Column(
                            Modifier.padding(24.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            Surface(
                                color = Color.White.copy(alpha = .14f),
                                contentColor = Lime,
                                shape = RoundedCornerShape(14.dp),
                            ) {
                                Icon(
                                    Icons.Default.Description,
                                    null,
                                    Modifier.padding(11.dp).size(22.dp),
                                )
                            }
                            Text(
                                "Send files to print",
                                color = Color.White,
                                style = MaterialTheme.typography.headlineMedium,
                            )
                            Text(
                                "Upload a PDF, JPG, or PNG and collect it at the shop near campus.",
                                color = Color(0xFFC6DBD1),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            PrimaryButton(
                                text =
                                    when {
                                        onChooseShop == null && !state.settings.acceptingOrders ->
                                            "Requests paused"
                                        hasDraft -> "Continue your draft"
                                        else -> "New print request"
                                    },
                                onClick = onNew,
                                enabled =
                                    onChooseShop != null ||
                                        state.settings.acceptingOrders &&
                                            state.settingsError == null,
                                icon = Icons.Default.Add,
                                colors =
                                    ButtonDefaults.buttonColors(
                                        containerColor = Lime,
                                        contentColor = Ink,
                                        disabledContainerColor = Color.White.copy(alpha = .14f),
                                        disabledContentColor = Color(0xFFC6DBD1),
                                    ),
                            )
                        }
                    }
                }
            if (onChooseShop == null)
                item {
                    ShopCard(
                        state.settings,
                        Modifier.fillMaxWidth(),
                        stackActions = !session.admin,
                        media = shopMedia[session.shopId],
                    )
                }
            else {
                item { Text("Print shops", style = MaterialTheme.typography.titleLarge) }
                items(state.shops.filterNot { it.archived }, key = { it.id }) { shop ->
                    ShopCard(
                        shop.settings,
                        Modifier.fillMaxWidth(),
                        stackActions = true,
                        onRequestService = { onShopServices(shop.id) },
                        media = shopMedia[shop.id],
                    )
                }
            }
            if (!session.admin)
                state.queueStatus?.let { status -> item { QueueStatusCard(status) } }
            if (!session.admin) {
                val needsResponse =
                    source.filter {
                        it.status == OrderStatus.Pending &&
                            it.review?.stage in listOf(ReviewStage.Quoted, ReviewStage.Correction)
                    }
                if (needsResponse.isNotEmpty())
                    item {
                        Panel(Modifier.fillMaxWidth()) {
                            Text(
                                "Requests that need you",
                                style = MaterialTheme.typography.titleLarge,
                            )
                            needsResponse.take(4).forEach { order ->
                                PressOutlinedButton(
                                    { onOrder(order) },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column {
                                        Text(
                                            order.fileName,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            order.reviewStatus,
                                            style = MaterialTheme.typography.bodySmall,
                                        )
                                    }
                                }
                            }
                        }
                    }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    StatCard(
                        if (session.admin) "To review" else "In progress",
                        source.count {
                            if (session.admin) it.status == OrderStatus.Pending
                            else it.status.active && it.status != OrderStatus.Ready
                        },
                        Icons.Default.Layers,
                        Modifier.weight(1f),
                    )
                    StatCard(
                        "Ready to collect",
                        source.count { it.status == OrderStatus.Ready },
                        Icons.Default.TaskAlt,
                        Modifier.weight(1f),
                    )
                }
            }
        }
        if (!overview || session.admin)
            onHistory?.let { open ->
                item {
                    PressOutlinedButton(onClick = open) {
                        Text(if (session.admin) "History" else "Find older orders")
                    }
                }
            }
        item { inbox() }
        onServices
            ?.takeIf { session.admin || !overview || demo }
            ?.let { open ->
                item {
                    Panel(Modifier.fillMaxWidth()) {
                        Text(
                            if (session.admin) "Service requests" else "Other shop services",
                            style = MaterialTheme.typography.titleLarge,
                        )
                        Text(
                            if (session.admin)
                                "Review requests, send quotes, and reply to customers."
                            else "Request PVC ID, bookbinding, scanning, and more."
                        )
                        PressOutlinedButton(onClick = open, modifier = Modifier.fillMaxWidth()) {
                            Text(
                                if (session.admin) "Open service requests"
                                else "Browse services and requests"
                            )
                        }
                    }
                }
            }
        if (state.cached || state.syncError != null || state.settingsError != null)
            item {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Row(
                        Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Default.CloudOff, null, Modifier.size(20.dp))
                        Text(
                            state.syncError
                                ?: state.settingsError
                                ?: "Showing saved orders. New updates will appear when connected.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        item {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (session.admin) "Print queue" else "Your orders",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.weight(1f),
                )
                if (!session.admin && !overview)
                    PressIconButton(onNew) {
                        Icon(Icons.Default.AddCircleOutline, "New print request")
                    }
            }
        }
        item {
            OutlinedTextField(
                search,
                { search = it },
                Modifier.fillMaxWidth(),
                placeholder = {
                    Text(
                        if (session.admin) "Search document, customer or queue"
                        else "Search your documents"
                    )
                },
                leadingIcon = { Icon(Icons.Default.Search, null) },
                trailingIcon = {
                    if (search.isNotEmpty())
                        PressIconButton({ search = "" }) {
                            Icon(Icons.Default.Close, "Clear search")
                        }
                },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
            )
        }
        item {
            Row(
                Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                (if (session.admin) listOf("All", "Pending", "Active", "Ready")
                    else listOf("All", "Active", "Ready", "History"))
                    .forEach { value ->
                        PressFilterChip(
                            selected = value == filter,
                            onClick = { filter = value },
                            label = { Text(value) },
                        )
                    }
            }
        }
        if (filtered.isEmpty())
            item {
                EmptyPanel(
                    if (source.isEmpty()) "Your queue starts here." else "No matching requests",
                    if (session.admin && source.isEmpty()) "New requests will appear here."
                    else if (source.isEmpty())
                        "Submit your first PDF and its progress will appear here."
                    else "Try another search or choose a different filter.",
                )
            }
        if (session.admin && filter == "All") {
            val grouped = filtered.groupBy { it.queueGroup }
            ShopQueueGroup.entries.forEach { group ->
                val orders = grouped[group].orEmpty()
                if (orders.isNotEmpty()) {
                    item(key = "heading-${group.name}") {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(group.title, style = MaterialTheme.typography.titleMedium)
                            Text(
                                orders.size.toString(),
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                    }
                    items(orders, key = { it.id }) { order ->
                        OrderCard(order, true, { onOrder(order) })
                    }
                }
            }
        } else {
            items(filtered, key = { "${it.shopId}/${it.id}" }) { order ->
                OrderCard(
                    order,
                    session.admin,
                    { onOrder(order) },
                    shopName = shopNames[order.shopId],
                )
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(
                    Icons.Default.Info,
                    null,
                    Modifier.size(16.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    if (demo) "Demo workspace · Orders are saved only on this device."
                    else "Pay at the shop when you collect your prints.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
fun StatCard(title: String, count: Int, icon: ImageVector, modifier: Modifier) {
    Panel(modifier) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.primary)
        Text("$count", style = MaterialTheme.typography.headlineLarge)
        Text(
            title,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun OrderCard(order: PrintOrder, admin: Boolean, onClick: () -> Unit, shopName: String? = null) {
    Surface(
        onClick,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(
                        Icons.Default.PictureAsPdf,
                        null,
                        Modifier.padding(12.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    if (!admin && shopName != null)
                        Text(
                            shopName,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )

                    Text(
                        order.fileName,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        if (admin) order.studentName
                        else
                            "${order.options.pages} pages · ${order.options.copies} copies · ${paperLabel(order.options.paper)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Icon(
                    Icons.Default.ChevronRight,
                    null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                val label = if (admin) order.staffReviewStatus else order.reviewStatus
                if (label != order.status.label) {
                    Text(
                        label,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                } else StatusBadge(order.status)
                Text(
                    order.review?.quote?.let(::pesos)
                        ?: if (
                            needsPaperQuote(order.options.paper) || order.attachments.isNotEmpty()
                        )
                            "Shop quote"
                        else pesos(order.total),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
            }
            Text(
                if (order.queue != null)
                    "Queue #${order.queue.toString().padStart(3, '0')} · ${order.queueDay}"
                else "Submitted ${formatDate(order.createdAt)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
