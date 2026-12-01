package com.printease.app

import com.google.firebase.firestore.FirebaseFirestore

internal const val NANO_SHOP = "nano"

internal fun validShopId(id: String): Boolean =
    id == NANO_SHOP || Regex("[a-f0-9-]{36}").matches(id)

internal fun FirebaseFirestore.shopCollection(shopId: String, collection: String) =
    if (shopId == NANO_SHOP) collection(collection)
    else collection("shops").document(shopId).collection(collection)

internal fun FirebaseFirestore.shopProfile(shopId: String) =
    if (shopId == NANO_SHOP) collection("shopSettings").document("current")
    else collection("shops").document(shopId)

internal fun shopApi(shopId: String): String =
    if (shopId == NANO_SHOP) "/api" else "/api/shops/$shopId"

internal fun hostedKey(shopId: String, owner: String, file: String): String =
    if (shopId == NANO_SHOP) "hosted/$owner/$file.pdf" else "hosted/shops/$shopId/$owner/$file.pdf"

internal fun scopedReadKey(shopId: String, thread: String): String =
    if (shopId == NANO_SHOP) thread else "$shopId--$thread"

data class PrintShop(val id: String, val settings: ShopSettings, val archived: Boolean = false)
