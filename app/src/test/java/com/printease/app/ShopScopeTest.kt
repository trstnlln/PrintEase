package com.printease.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShopScopeTest {
    private val giga = "187d21ad-67b9-471d-a39c-d321aff9dea9"
    private val owner = "customer"
    private val id = "request"
    private val hash = "a".repeat(64)

    @Test
    fun scopedHostedOrdersRoundTripAndLegacyOrdersStillRead() {
        val review = OrderReview(otherAddon = "Trim the edges")
        val scoped =
            PrintOrder(
                id,
                owner,
                "Customer",
                "Handout.pdf",
                hostedKey(giga, owner, "$id/$hash"),
                PrintOptions(),
                documentStore = "hosted",
                fileHash = hash,
                review = review,
                shopId = giga,
            )
        assertEquals(scoped, PrintOrder.fromMap(id, scoped.toMap(), giga))
        assertFalse("shopId" in scoped.toMap())
        assertTrue(runCatching { PrintOrder.fromMap(id, scoped.toMap()) }.isFailure)

        val legacy = scoped.copy(shopId = NANO_SHOP, storagePath = "hosted/$owner/$hash.pdf")
        assertEquals(legacy, PrintOrder.fromMap(id, legacy.toMap()))
    }

    @Test
    fun documentAndNotificationPathsKeepShopIdentity() {
        assertTrue(validShopId(NANO_SHOP))
        assertTrue(validShopId(giga))
        assertFalse(validShopId("shops/$giga"))
        assertEquals("/api", shopApi(NANO_SHOP))
        assertEquals("/api/shops/$giga", shopApi(giga))
        val thread = "orders--$id"
        assertEquals(thread, scopedReadKey(NANO_SHOP, thread))
        assertEquals("$giga--$thread", scopedReadKey(giga, thread))
        assertNotEquals(
            hostedKey(NANO_SHOP, owner, "$id/$hash"),
            hostedKey(giga, owner, "$id/$hash"),
        )
    }

    @Test
    fun pendingStaffLabelsDistinguishQuoteFromDirectAcceptance() {
        val pending = PrintOrder(id, owner, "Customer", "Handout.pdf", "", PrintOptions())
        assertEquals("Review & accept", pending.staffReviewStatus)
        assertEquals("Pending", pending.reviewStatus)
        assertTrue(pending.canAccept)
        assertFalse(pending.needsQuote)

        val needsQuote = pending.copy(review = OrderReview())
        assertEquals("Needs quote", needsQuote.staffReviewStatus)
        assertTrue(needsQuote.needsQuote)
        assertFalse(needsQuote.canAccept)

        val approved = pending.copy(review = OrderReview(stage = ReviewStage.Approved, quote = 20))
        assertFalse(approved.needsQuote)
        assertTrue(approved.canAccept)
        assertEquals("Approved price", approved.staffReviewStatus)
    }
}
