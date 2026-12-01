package com.printease.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.*
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
    private data class PickupTarget(val shop: String, val request: String, val service: Boolean)

    private var notification by mutableStateOf<PickupTarget?>(null)

    private fun readNotification(intent: Intent) {
        val id = intent.getStringExtra("orderId") ?: return
        val shop = intent.getStringExtra("shopId") ?: NANO_SHOP
        if (validShopId(shop) && id.matches(Regex("[A-Za-z0-9_-]{1,128}"))) {
            notification = PickupTarget(shop, id, intent.getBooleanExtra("serviceRequest", false))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readNotification(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        readNotification(intent)
        val appearance = getSharedPreferences("printease-appearance", MODE_PRIVATE)
        setContent {
            var preference by remember {
                mutableStateOf(
                    if (appearance.contains("dark")) appearance.getBoolean("dark", false) else null
                )
            }
            val systemDark = isSystemInDarkTheme()
            val dark = preference ?: systemDark
            SideEffect {
                val controller = WindowCompat.getInsetsController(window, window.decorView)
                controller.isAppearanceLightStatusBars = !dark
                controller.isAppearanceLightNavigationBars = !dark
            }
            PrintEaseTheme(dark = dark) {
                val model: PrintViewModel = viewModel()
                val state by model.shop.collectAsStateWithLifecycle()
                val busy by model.busy.collectAsStateWithLifecycle()
                LaunchedEffect(notification, state.session, state.shops, busy) {
                    if (busy) return@LaunchedEffect
                    val (shop, order, service) = notification ?: return@LaunchedEffect
                    val session = state.session ?: return@LaunchedEffect
                    if (session.admin) notification = null
                    else if (session.shopId == shop || state.shops.any { it.id == shop }) {
                        if (session.shopId != shop) model.selectShop(shop, "orders")
                        if (model.shop.value.session?.shopId == shop) {
                            if (service)
                                model.openDeskAlert(DeskAlert("serviceRequests", order, 0, shop))
                            else model.openOrder(order)
                            notification = null
                        }
                    }
                }
                PrintEase(
                    model,
                    dark = dark,
                    onToggleTheme = {
                        val next = !dark
                        preference = next
                        appearance.edit().putBoolean("dark", next).apply()
                    },
                )
            }
        }
    }
}
