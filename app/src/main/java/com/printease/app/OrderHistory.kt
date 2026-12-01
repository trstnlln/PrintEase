package com.printease.app

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

internal class NativeOrderHistory {
    data class Page(val rows: List<PrintOrder>, val cursor: DocumentSnapshot?, val offset: Int)

    private val db
        get() = FirebaseFirestore.getInstance()

    suspend fun page(
        session: Session,
        orders: List<PrintOrder>,
        id: String,
        since: String,
        until: String,
        previous: Page?,
    ): Page {
        check(!session.manageShops) { "Order history is available to shop staff and customers." }
        val request = id.trim()
        require(request.isEmpty() || request.matches(Regex("[A-Za-z0-9_-]{1,128}"))) {
            "Enter a valid full request ID."
        }
        fun date(text: String, end: Boolean): Long? {
            if (text.isBlank()) return null
            val day =
                runCatching { LocalDate.parse(text) }
                    .getOrElse { error("Use YYYY-MM-DD for dates.") }
            return (if (end) day.plusDays(1) else day)
                .atStartOfDay(campusZone)
                .toInstant()
                .toEpochMilli()
        }
        val start = date(since, false)
        val end = date(until, true)
        require(start == null || end == null || start < end) {
            "Choose an end date on or after the start date."
        }
        if (BuildConfig.DEMO) {
            val current = previous?.rows.orEmpty()
            val skip = previous?.offset ?: 0
            val matches =
                orders
                    .filter { !session.admin || !it.status.active }
                    .filter { order ->
                        if (request.isNotEmpty()) order.id == request
                        else
                            (start == null || order.createdAt >= start) &&
                                (end == null || order.createdAt < end)
                    }
                    .sortedByDescending { it.createdAt }
            val page = matches.drop(skip).take(25)
            val offset = if (skip + page.size < matches.size) skip + page.size else -1
            return Page(current + page, null, offset)
        }
        if (request.isNotEmpty()) {
            val found =
                db.shopCollection(session.shopId, "orders")
                    .document(request)
                    .get(Source.SERVER)
                    .await()
            return Page(
                listOfNotNull(
                    found.data
                        ?.let { PrintOrder.fromMap(found.id, it, session.shopId) }
                        ?.takeIf { !session.admin || !it.status.active }
                ),
                null,
                -1,
            )
        }
        var query: Query = db.shopCollection(session.shopId, "orders")
        query =
            if (session.admin)
                query.whereIn(
                    "status",
                    OrderStatus.entries.filterNot { it.active }.map { it.label },
                )
            else query.whereEqualTo("ownerId", session.uid)
        if (start != null) query = query.whereGreaterThanOrEqualTo("createdAt", start)
        if (end != null) query = query.whereLessThan("createdAt", end)
        query = query.orderBy("createdAt", Query.Direction.DESCENDING)
        if (previous?.cursor != null) query = query.startAfter(previous.cursor)
        val documents = query.limit(26).get(Source.SERVER).await().documents
        val page =
            documents.take(25).mapNotNull { doc ->
                runCatching { PrintOrder.fromMap(doc.id, requireNotNull(doc.data), session.shopId) }
                    .getOrNull()
            }
        return Page(
            previous?.rows.orEmpty() + page,
            documents.getOrNull(24).takeIf { documents.size > 25 },
            -1,
        )
    }

    fun observe(id: String, shopId: String = NANO_SHOP): Flow<PrintOrder?> = callbackFlow {
        val listener =
            db.shopCollection(shopId, "orders").document(id).addSnapshotListener { snapshot, error
                ->
                if (error != null) close(error)
                else if (snapshot != null)
                    trySend(snapshot.data?.let { PrintOrder.fromMap(id, it, shopId) })
            }
        awaitClose { listener.remove() }
    }
}

@Composable
internal fun OrderHistoryScreen(
    history: NativeOrderHistory,
    session: Session,
    orders: List<PrintOrder>,
    open: (PrintOrder) -> Unit,
    refreshVersion: Int,
) {
    var id by rememberSaveable(session.uid) { mutableStateOf("") }
    var from by rememberSaveable(session.uid) { mutableStateOf("") }
    var through by rememberSaveable(session.uid) { mutableStateOf("") }
    var results by remember(session.uid) { mutableStateOf<NativeOrderHistory.Page?>(null) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun search(next: Boolean) {
        busy = true
        failure = null
        scope.launch {
            try {
                results = history.page(session, orders, id, from, through, results.takeIf { next })
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failure = friendlyError(error)
            } finally {
                busy = false
            }
        }
    }
    var viewedRefresh by remember { mutableIntStateOf(refreshVersion) }
    LaunchedEffect(session.uid, session.admin, refreshVersion) {
        val refreshed = refreshVersion != viewedRefresh
        viewedRefresh = refreshVersion
        if (!busy && (refreshed || session.admin && results == null)) search(false)
    }
    Column(
        Modifier.widthIn(max = 700.dp)
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Panel(Modifier.fillMaxWidth()) {
            OutlinedTextField(
                id,
                {
                    id = it.take(128)
                    results = null
                },
                label = { Text("Full request ID") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                enabled = !busy,
            )
            OutlinedTextField(
                from,
                {
                    from = it.take(10)
                    results = null
                },
                label = { Text("From (PH date)") },
                placeholder = { Text("YYYY-MM-DD") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
            OutlinedTextField(
                through,
                {
                    through = it.take(10)
                    results = null
                },
                label = { Text("Through (PH date)") },
                placeholder = { Text("YYYY-MM-DD") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
            )
            Text("Search by full request ID, or browse using the dates.")
            PressButton({ search(false) }, enabled = !busy) {
                Text(if (busy) "Loading…" else "Search orders")
            }
            failure?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
        results?.let { page ->
            if (page.rows.isEmpty()) Text("No matching orders.")
            for (order in page.rows) OutlinedCard(
                onClick = { open(order) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(14.dp)) {
                    Text(order.fileName, style = MaterialTheme.typography.titleMedium)
                    Text("${order.status.label} · ${formatDate(order.createdAt)}")
                }
            }
            if (page.cursor != null || page.offset >= 0)
                PressOutlinedButton({ search(true) }, enabled = !busy) { Text("Load older orders") }
        }
    }
}
