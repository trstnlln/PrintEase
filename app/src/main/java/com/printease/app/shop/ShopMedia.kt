package com.printease.app.shop

import android.content.Context
import android.net.Uri
import com.printease.app.HostedDocuments
import com.printease.app.Session
import com.printease.app.validShopId
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class ShopMedia(val mapUrl: String, val photoUrl: String)

internal object ShopMediaApi {
    private const val PATH = "/api/shop-media"
    private const val MAX_PHOTO = 3 * 1024 * 1024

    private fun connection(path: String) =
        (URL(HostedDocuments.ORIGIN + PATH + path).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10000
            readTimeout = 15000
            instanceFollowRedirects = false
        }

    private fun mapLink(value: String): String {
        val url = runCatching { URI(value.trim()) }.getOrNull() ?: return ""
        if (url.scheme != "https" || url.userInfo != null || url.port != -1 || value.length > 2048)
            return ""
        return value
            .trim()
            .takeIf {
                when (url.host?.lowercase()) {
                    "maps.app.goo.gl" -> url.path.length > 1
                    "maps.google.com" -> true
                    "google.com",
                    "www.google.com",
                    "goo.gl" -> url.path == "/maps" || url.path.startsWith("/maps/")
                    else -> false
                }
            }
            .orEmpty()
    }

    suspend fun list(): Map<String, ShopMedia> =
        withContext(Dispatchers.IO) {
            val request = connection("")
            try {
                val rows = request.inputStream.bufferedReader().use { JSONArray(it.readText()) }
                buildMap {
                    for (i in 0 until rows.length()) {
                        val row = rows.getJSONObject(i)
                        val id = row.getString("id")
                        if (!validShopId(id)) continue
                        val version = row.optString("photoVersion")
                        val photo =
                            if (version.matches(Regex("[a-zA-Z0-9-]{1,128}"))) {
                                "${HostedDocuments.ORIGIN}$PATH/$id?v=$version"
                            } else ""
                        put(id, ShopMedia(mapLink(row.optString("mapUrl")), photo))
                    }
                }
            } finally {
                request.disconnect()
            }
        }

    suspend fun save(context: Context, session: Session, location: String, photo: Uri?) =
        withContext(Dispatchers.IO) {
            check(session.admin && validShopId(session.shopId))
            val map = mapLink(location)
            require(location.isBlank() || map.isNotBlank()) {
                "Paste a Google Maps link from Share."
            }
            val image =
                photo?.let { uri ->
                    val bytes =
                        context.contentResolver.openInputStream(uri)?.use { input ->
                            val buffer = ByteArray(8192)
                            val output = ByteArrayOutputStream()
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                require(output.size() + count <= MAX_PHOTO) {
                                    "Choose a photo up to 3 MB."
                                }
                                output.write(buffer, 0, count)
                            }
                            output.toByteArray()
                        } ?: error("Choose the photo again before saving.")
                    require(bytes.size in 1..MAX_PHOTO) { "Choose a photo up to 3 MB." }
                    bytes
                }
            val (uid, token) = HostedDocuments.identity()
            check(session.uid == uid)
            val boundary = UUID.randomUUID().toString()
            val mapPart =
                "--$boundary\r\nContent-Disposition: form-data; name=\"mapUrl\"\r\n\r\n$map\r\n"
            val photoPart =
                "--$boundary\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"photo\"\r\nContent-Type: application/octet-stream\r\n\r\n"
            val end = "--$boundary--\r\n"
            val request = connection("/${session.shopId}")
            try {
                request.requestMethod = "PUT"
                request.doOutput = true
                request.setRequestProperty("Authorization", "Bearer $token")
                request.setRequestProperty(
                    "Content-Type",
                    "multipart/form-data; boundary=$boundary",
                )
                val prefix = mapPart.toByteArray()
                val attachment = if (image != null) photoPart.toByteArray() else ByteArray(0)
                val suffix = if (image != null) "\r\n$end".toByteArray() else end.toByteArray()
                request.setFixedLengthStreamingMode(
                    prefix.size + attachment.size + (image?.size ?: 0) + suffix.size
                )
                request.outputStream.use { output ->
                    output.write(prefix)
                    output.write(attachment)
                    image?.let(output::write)
                    output.write(suffix)
                }
                val status = request.responseCode
                if (status !in 200..299) {
                    val detail =
                        runCatching {
                                request.errorStream?.bufferedReader()?.use {
                                    JSONObject(it.readText()).getString("message")
                                }
                            }
                            .getOrNull()
                    error(detail ?: "Could not save the shop photo or location.")
                }
                request.inputStream.close()
            } finally {
                request.disconnect()
            }
        }
}
