package com.printease.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

private data class QueuePriority(
    val id: String,
    val name: String,
    val customer: String,
    val time: Long,
    val open: () -> Unit,
)

@Composable
internal fun StaffQueuePriorities(
    orders: List<PrintOrder>,
    services: List<ServiceRequest>,
    alerts: List<DeskAlert>,
    shopId: String,
    onOrder: (PrintOrder) -> Unit,
    onAlert: (DeskAlert) -> Unit,
) {
    val byId = orders.associateBy { it.id }
    val serviceById = services.associateBy { it.id }
    val replies =
        alerts
            .filter { it.shopId == shopId }
            .map { alert ->
                val order = byId[alert.id].takeIf { alert.kind == "orders" }
                val service = serviceById[alert.id].takeIf { alert.kind == "serviceRequests" }
                QueuePriority(
                    alert.id,
                    order?.fileName
                        ?: service?.displayName()
                        ?: "Request ${alert.id.takeLast(6).uppercase()}",
                    order?.studentName ?: service?.customerName.orEmpty(),
                    alert.time,
                ) {
                    onAlert(alert)
                }
            }
    fun print(order: PrintOrder, time: Long) =
        QueuePriority(order.id, order.fileName, order.studentName, time) { onOrder(order) }
    fun service(request: ServiceRequest, time: Long) =
        QueuePriority(request.id, request.displayName(), request.customerName, time) {
            onAlert(DeskAlert("serviceRequests", request.id, time, shopId))
        }
    PriorityCard("Needs reply", "Last message", replies, "No unread messages.")
    PriorityCard(
        "Needs quote",
        "Submitted",
        orders.filter { it.needsQuote }.map { print(it, it.createdAt) } +
            services
                .filter { it.status == "Submitted" || it.status == "Declined" }
                .map { service(it, it.createdAt) },
    )
    PriorityCard(
        "Ready for pickup",
        "Marked ready",
        orders.filter { it.status == OrderStatus.Ready }.map { print(it, it.updatedAt) } +
            services.filter { it.status == "Ready for pickup" }.map { service(it, it.updatedAt) },
    )
}

private fun ServiceRequest.displayName() = serviceLabel.ifBlank { shopServiceName(service) }

@Composable
private fun PriorityCard(
    title: String,
    dateLabel: String,
    rows: List<QueuePriority>,
    empty: String = "No requests.",
) {
    Panel(Modifier.fillMaxWidth()) {
        Text("$title · ${rows.size}", style = MaterialTheme.typography.titleMedium)
        if (rows.isEmpty()) Text(empty, style = MaterialTheme.typography.bodySmall)
        else {
            Text("Oldest first · PH time", style = MaterialTheme.typography.bodySmall)
            rows
                .sortedWith(
                    compareBy<QueuePriority> {
                            it.time.takeIf { time -> time > 0 } ?: Long.MAX_VALUE
                        }
                        .thenBy { it.id }
                )
                .take(6)
                .forEach { row ->
                    HorizontalDivider()
                    PressTextButton(
                        row.open,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Column(Modifier.fillMaxWidth()) {
                            Text(row.name)
                            if (row.customer.isNotBlank())
                                Text(row.customer, style = MaterialTheme.typography.bodySmall)
                            Text(
                                if (row.time > 0) "$dateLabel ${formatDate(row.time)}"
                                else "Time unavailable",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
        }
    }
}
