package com.printease.app

import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow

internal fun customerShopOrders(uid: String, shopIds: Set<String>) = callbackFlow {
    val db = FirebaseFirestore.getInstance()
    val pages = mutableMapOf<String, List<PrintOrder>>()
    val subscriptions =
        shopIds.map { shopId ->
            db.shopCollection(shopId, "orders")
                .whereEqualTo("ownerId", uid)
                .orderBy("createdAt", Query.Direction.DESCENDING)
                .limit(100)
                .addSnapshotListener { snapshot, error ->
                    if (error != null) pages.remove(shopId)
                    else if (snapshot != null) {
                        pages[shopId] =
                            snapshot.documents.mapNotNull { doc ->
                                runCatching {
                                        PrintOrder.fromMap(doc.id, doc.data.orEmpty(), shopId)
                                    }
                                    .getOrNull()
                            }
                    }
                    trySend(pages.values.flatten().sortedByDescending { it.createdAt })
                }
        }
    awaitClose { subscriptions.forEach { it.remove() } }
}
