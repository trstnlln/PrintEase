package com.printease.app.draft

import android.os.Bundle
import androidx.lifecycle.SavedStateHandle
import com.printease.app.*
import java.io.File

internal class PrintDraftStore(private val saved: SavedStateHandle, private val documents: Documents) {
    fun restorePdf(): PdfFile? {
        val path = saved.get<String>("pdfPath") ?: return null
        if (!File(path).exists()) return null
        return runCatching { documents.inspect(File(path), saved["pdfName"] ?: "Document.pdf") }
            .getOrNull()
    }

    fun restoreAttachments(): List<AttachmentDraft> =
        saved.get<ArrayList<Bundle>>("attachments").orEmpty().take(MAX_ATTACHMENTS).mapNotNull {
            item ->
            runCatching {
                    val path = requireNotNull(item.getString("path"))
                    val pdf = documents.inspect(File(path), item.getString("name", "Document.pdf"))
                    val options =
                        PrintOptions(
                            item.getString("paper", "A4"),
                            pdf.pages,
                            item.getInt("copies", 1),
                            item.getBoolean("color"),
                            item.getBoolean("duplex"),
                            actualSize = item.getBoolean("actualSize"),
                            slidesPerSide = item.getInt("slidesPerSide", 1),
                        )
                    AttachmentDraft(
                        pdf,
                        options,
                        PrintOptionText(options).let { defaults ->
                            PrintOptionText(
                                item.getString("copiesText", defaults.copies),
                                item.getString("rangesText", defaults.ranges),
                                item.getString("paperWidth", defaults.width),
                                item.getString("paperHeight", defaults.height),
                            )
                        },
                    )
                }
                .getOrNull()
        }

    fun saveAttachments(items: List<AttachmentDraft>) {
        saved["attachments"] =
            ArrayList(
                items.map { item ->
                    Bundle().apply {
                        putString("path", item.pdf.path)
                        putString("name", item.pdf.name)
                        putString("paper", item.options.paper)
                        putInt("copies", item.options.copies)
                        putBoolean("color", item.options.color)
                        putBoolean("duplex", item.options.duplex)
                        putBoolean("actualSize", item.options.actualSize)
                        putInt("slidesPerSide", item.options.slidesPerSide)
                        putString("copiesText", item.input.copies)
                        putString("rangesText", item.input.ranges)
                        putString("paperWidth", item.input.width)
                        putString("paperHeight", item.input.height)
                    }
                }
            )
    }
}
