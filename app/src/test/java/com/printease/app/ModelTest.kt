package com.printease.app

import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class ModelTest {
    @Test
    fun greetingSupportsSurnameFirstAccountNames() {
        assertEquals("Ana", greetingName("Villena, Ana Marie"))
        assertEquals("Ana", greetingName("Ana Villena, Jr."))
        assertEquals("Villena", greetingName(" Villena, "))
        assertEquals("", greetingName(""))
    }

    @Test
    fun sampleRatesAndDuplexRounding() {
        assertEquals(48L, PrintOptions(pages = 12, copies = 2, color = false).total)
        assertEquals(66L, PrintOptions("Legal", 3, 2, true).total)
        assertEquals(6, PrintOptions(pages = 5, copies = 2, duplex = true).sheets)
        assertEquals(100L, PrintOptions(pages = 5, copies = 2, duplex = true).total)
        assertEquals(1_100_000L, PrintOptions("Legal", 1000, 100, true).total)
    }

    @Test
    fun printPreviewCentersFitContentAndWarnsWhenActualSizeClips() {
        val fit = printGeometry("Folio", 612, 1000, false)
        val actual = printGeometry("Folio", 612, 1000, true)
        assertTrue(fit.top + .01f >= fit.margin)
        assertFalse(fit.clipped)
        assertEquals(1f, actual.scale, .0001f)
        assertTrue(actual.clipped)
        val settings = ShopSettings(paperStock = PaperStock(listOf("A4"), listOf("Custom")))
        assertEquals(settings, ShopSettings.fromMap(settings.toMap()))
        assertEquals("out", settings.paperStock.status("Custom 200x330 mm"))
        assertEquals(true, PrintOptions(actualSize = true).toMap()["actualSize"])
        assertFalse(PrintOptions().toMap().containsKey("actualSize"))
    }

    @Test
    fun queueResetsAtPhilippineMidnight() {
        assertEquals("2026-11-15", queueDay(Instant.parse("2026-11-14T16:00:00Z").toEpochMilli()))
        assertEquals("2026-11-14", queueDay(Instant.parse("2026-11-14T15:59:59Z").toEpochMilli()))
    }

    @Test
    fun workflowCannotSkipStepsOrReopenFinishedOrders() {
        assertFalse(OrderStatus.Pending.canMoveTo(OrderStatus.Completed))
        assertTrue(OrderStatus.Pending.canMoveTo(OrderStatus.Cancelled))
        assertFalse(OrderStatus.Printing.canMoveTo(OrderStatus.Cancelled))
        assertTrue(OrderStatus.Ready.canMoveTo(OrderStatus.Completed))
        assertFalse(OrderStatus.Completed.canMoveTo(OrderStatus.Accepted))
        assertFalse(OrderStatus.Rejected.canMoveTo(OrderStatus.Pending))
    }

    @Test(expected = IllegalArgumentException::class)
    fun invalidCopiesRejected() {
        PrintOptions(copies = 0)
    }

    @Test(expected = IllegalArgumentException::class)
    fun invalidPaperRejected() {
        PrintOptions(paper = "Unknown")
    }

    @Test
    fun legacyFirestoreOrdersRoundTrip() {
        val order =
            PrintOrder(
                "id",
                "owner",
                "Alex",
                "Report.pdf",
                "documents/owner/id.pdf",
                PrintOptions(pages = 3),
                1234L,
            )
        assertEquals(order, PrintOrder.fromMap(order.id, order.toMap()))
    }

    @Test
    fun adminQueueOrdersAcceptedRequestsBeforePendingByDayAndNumber() {
        val pending =
            PrintOrder("pending", "owner", "Alex", "Report.pdf", "", PrintOptions(), createdAt = 1L)
        val second =
            pending.copy(
                id = "second",
                queue = 2,
                queueDay = "2026-11-14",
                status = OrderStatus.Accepted,
            )
        val first = second.copy(id = "first", queue = 1)
        assertEquals(
            listOf("first", "second", "pending"),
            sortedQueue(listOf(pending, second, first)).map { it.id },
        )
    }

    @Test
    fun selectedPagesAreMergedBoundedAndPricedWithSavedRates() {
        val ranges = parsePageRanges("5, 1-3, 2, 8-10", 10)
        assertEquals(listOf(PageRange(1, 3), PageRange(5, 5), PageRange(8, 10)), ranges)
        val options = PrintOptions(pages = 10, copies = 3, duplex = true, pageRanges = ranges)
        assertEquals(7, options.selectedPages)
        assertEquals(12, options.sheets)
        assertEquals(252L, options.total(PrintRates(4, 12, 2)))
        assertTrue(parsePageRanges("1-10", 10).isEmpty())
        listOf("0", "11", "3-1", "1,,2", "1.5", "1-9999999999999999999999").forEach {
            assertTrue(it, runCatching { parsePageRanges(it, 10) }.isFailure)
        }
    }

    @Test
    fun pageRangeLimitIsCheckedBeforeSubmission() {
        assertEquals(5, parsePageRanges("1,3,5,7,9", 20).size)
        assertTrue(runCatching { parsePageRanges("1,3,5,7,9,11", 20) }.isFailure)
    }

    @Test
    fun ordersRoundTripWithPriceSnapshotAndSelectedRanges() {
        val order =
            PrintOrder(
                "id",
                "a",
                "Alex",
                "Report.pdf",
                "documents/a/id.pdf",
                PrintOptions(pages = 10, pageRanges = listOf(PageRange(1, 3), PageRange(5, 5))),
                pricing = PrintRates(4, 12, 2),
            )
        assertEquals(48L, order.total)
        assertEquals(order, PrintOrder.fromMap(order.id, order.toMap()))
        assertEquals(0, ShopSettings().retentionDays)
        assertTrue(runCatching { ShopSettings(retentionDays = 1) }.isFailure)
    }

    @Test
    fun hostedDocumentMetadataRoundTripsAndRejectsAnUnboundPath() {
        val hash = "a".repeat(64)
        val order =
            PrintOrder(
                "id",
                "student",
                "Alex",
                "Report.pdf",
                "hosted/student/$hash.pdf",
                PrintOptions(pages = 3),
                documentStore = "hosted",
                fileHash = hash,
            )
        assertEquals(order, PrintOrder.fromMap(order.id, order.toMap()))
        assertTrue(runCatching { order.copy(storagePath = "hosted/other/$hash.pdf") }.isFailure)
        assertTrue(runCatching { order.copy(fileHash = "bad") }.isFailure)
    }

    @Test
    fun profilePhotosUseOnlyTrustedGoogleHttpsImages() {
        val photo = "https://lh3.googleusercontent.com/a/profile=s96-c"
        assertEquals(photo, googleProfilePhoto(photo))
        listOf(
                null,
                "http://lh3.googleusercontent.com/photo",
                "javascript:alert(1)",
                "https://googleusercontent.com.evil.example/photo",
                "https://user:password@lh3.googleusercontent.com/photo",
            )
            .forEach { assertNull(googleProfilePhoto(it)) }
    }

    @Test
    fun collectionCodesAndPickupTimesAreBounded() {
        assertEquals("LE1042", collectionCode("sample-1042"))
        assertEquals("000ABC", collectionCode("a-b-c"))
        val now = 1000000000L
        assertTrue(validPickupTime(null, now))
        assertTrue(validPickupTime(now + 30 * 60000, now))
        assertFalse(validPickupTime(now - 60001, now))
        assertFalse(validPickupTime(now + 7L * 86400000 + 1, now))
        val original =
            PrintOrder(
                "id",
                "a",
                "Alex",
                "Report.pdf",
                "documents/a/id.pdf",
                PrintOptions(),
                expectedReadyAt = now,
            )
        assertEquals(original, PrintOrder.fromMap("id", original.toMap()))
    }

    @Test
    fun shopContactsRejectUnsafeLinksAndMigrateOldNanoDetails() {
        assertTrue(validFacebookUrl("https://www.facebook.com/NanoPrint"))
        listOf(
                "javascript:alert(1)",
                "https://facebook.com.evil.example/page",
                "https://user@facebook.com/page",
                "https://facebook.com:8080/page",
            )
            .forEach { assertFalse(validFacebookUrl(it)) }
        val legacy =
            ShopSettings().toMap().toMutableMap().apply {
                this["name"] = "Nano Alangilan"
                this["address"] = "Near BSU Alangilan campus"
                this["pickupHours"] = "Confirm pickup hours with the shop"
                remove("contactEmail")
                remove("facebookUrl")
                remove("ratesConfirmed")
            }
        val shop = ShopSettings.fromMap(legacy)
        assertEquals("Nano Print Alangilan", shop.name)
        assertEquals("6:00 AM–10:00 PM", shop.pickupHours)
        assertFalse(shop.ratesConfirmed)
    }

    @Test
    fun changingAQuoteOrRequestInvalidatesItsPriorApproval() {
        val student = Session("student", "Alex", "alex@example.com", false)
        val shop = Session("staff", "Staff", "shop@example.com", true)
        val order =
            PrintOrder(
                "quote",
                "student",
                "Alex",
                "Report.pdf",
                "",
                PrintOptions(),
                review = OrderReview(addons = listOf(PrintAddon.Lamination.key)),
            )
        val quoted =
            order.copy(review = order.updateReview(shop, ReviewAction.Quote, 0, quote = 42))
        assertFalse(quoted.canAccept)
        assertTrue(runCatching { quoted.updateReview(student, ReviewAction.Approve, 0) }.isFailure)
        val approved = quoted.copy(review = quoted.updateReview(student, ReviewAction.Approve, 1))
        assertTrue(approved.canAccept)
        val returned =
            approved.copy(
                review =
                    approved.updateReview(shop, ReviewAction.RequestCorrection, 2, "Update page 1")
            )
        assertFalse(returned.canAccept)
        assertNull(returned.review?.quote)
        assertEquals(listOf("lamination"), returned.review?.addons)
        assertEquals(returned, PrintOrder.fromMap(returned.id, returned.toMap()))
    }

    @Test
    fun customSizesAndAttachmentsRoundTripWithoutChangingPrintSettings() {
        val custom = requireNotNull(customPaper("203", "330"))
        assertEquals("203 × 330 mm (custom)", paperLabel(custom))
        assertNull(customPaper("49", "330"))
        assertNull(customPaper("210", "1001"))
        val item = OrderAttachment("Cover.pdf", "a".repeat(64), PrintOptions("A3", 1, 2, true))
        val order =
            PrintOrder(
                "paper",
                "owner",
                "Alex",
                "Report.pdf",
                "",
                PrintOptions(paper = custom),
                review = OrderReview(),
                attachments = listOf(item),
            )
        assertEquals(order, PrintOrder.fromMap(order.id, order.toMap()))
    }

    @Test
    fun pickupWindowSkipsClosureDatesAfterTheCutoff() {
        val schedule = PickupSchedule(listOf(1, 2, 3, 4, 5), 360, 1320, 960, "2026-11-24")
        val early = java.time.ZonedDateTime.parse("2026-11-23T07:59:00Z")
        assertTrue(nextPickupWindow(schedule, early)!!.range.startsWith("Today"))
        assertTrue(
            nextPickupWindow(schedule, early.plusMinutes(1))!!.range.startsWith("Wed, Nov 25")
        )
    }
}
