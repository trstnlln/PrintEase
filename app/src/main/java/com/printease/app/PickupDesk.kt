package com.printease.app

import android.content.Context
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import java.security.SecureRandom
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

internal const val PICKUP_CODE_LENGTH = 8
private const val alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
private val random = SecureRandom()

internal fun normalizePickupCode(code: String) =
    code.uppercase(java.util.Locale.ROOT).filterNot { it.isWhitespace() || it == '-' }

private fun isPickupCode(code: String) =
    code.length == PICKUP_CODE_LENGTH && code.all { it in alphabet }

internal data class CounterPayment(val amount: Long, val paidAt: Long)

internal class NativePickup(context: Context) {
    private val prefs = context.getSharedPreferences("secure-pickup", Context.MODE_PRIVATE)
    private val changes = MutableStateFlow(0)
    private val db
        get() = FirebaseFirestore.getInstance()

    suspend fun enabled(): Boolean {
        if (BuildConfig.DEMO) return true
        return try {
            db.collection("capabilities").document("pickup-v1").get(Source.SERVER).await()
            prefs.edit().putBoolean("enabled", true).apply()
            true
        } catch (error: FirebaseFirestoreException) {
            if (error.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                prefs.edit().remove("enabled").apply()
                false
            } else prefs.getBoolean("enabled", false)
        }
    }

    private fun key(kind: String, id: String, record: String) = "$kind/$id/$record"

    private fun ref(kind: String, id: String, record: String) =
        db.document(key(kind, id, "pickup/$record"))

    suspend fun code(session: Session, kind: String, id: String): String {
        check(!session.admin)
        val code =
            CharArray(PICKUP_CODE_LENGTH) { alphabet[random.nextInt(alphabet.length)] }
                .concatToString()
        val cache = key(kind, id, "code/${session.uid}")
        if (BuildConfig.DEMO) {
            prefs.getString(cache, null)?.let {
                return it
            }
            prefs.edit().putString(cache, code).apply()
            return code
        }
        val record = ref(kind, id, "secret")
        return try {
            val current =
                db.runTransaction { tx ->
                        tx.get(record).getString("code")
                            ?: code.also { tx.set(record, mapOf("code" to it)) }
                    }
                    .await()
            prefs.edit().putString(cache, current).apply()
            current
        } catch (error: FirebaseFirestoreException) {
            if (error.code != FirebaseFirestoreException.Code.UNAVAILABLE) throw error
            prefs.getString(cache, null) ?: throw error
        }
    }

    suspend fun verify(
        session: Session,
        kind: String,
        id: String,
        input: String,
        version: Long?,
        completeDemo: suspend () -> Unit,
    ) {
        val code = normalizePickupCode(input)
        require(session.admin && isPickupCode(code)) {
            "Enter the customer’s eight-character pickup code."
        }
        if (BuildConfig.DEMO) {
            val record = prefs.all.entries.firstOrNull { it.key.startsWith(key(kind, id, "code/")) }
            require(record?.value == code) { "The pickup code did not match." }
            completeDemo()
            return
        }
        val target = db.document("$kind/$id")
        try {
            db.runTransaction { tx ->
                    val snapshot = tx.get(target)
                    val ready = if (kind == "orders") "Ready for Pickup" else "Ready for pickup"
                    check(snapshot.getString("status") == ready) {
                        "Open the latest pickup details and try again."
                    }
                    val updates =
                        if (kind == "orders") {
                            val now = System.currentTimeMillis()
                            mapOf(
                                "status" to "Completed",
                                "note" to "",
                                "updatedAt" to now,
                                "completedAt" to now,
                            )
                        } else {
                            check(snapshot.getLong("version") == version) {
                                "This request changed. Open the latest details."
                            }
                            mapOf(
                                "status" to "Completed",
                                "updatedAt" to FieldValue.serverTimestamp(),
                                "version" to requireNotNull(version) + 1,
                            )
                        }
                    tx.set(
                        ref(kind, id, "proof"),
                        mapOf(
                            "code" to code,
                            "verifiedAt" to FieldValue.serverTimestamp(),
                            "staffId" to session.uid,
                        ),
                    )
                    tx.update(target, updates)
                }
                .await()
        } catch (error: FirebaseFirestoreException) {
            if (error.code == FirebaseFirestoreException.Code.PERMISSION_DENIED)
                error("Pickup could not be verified. Ask the customer for the current code.")
            throw error
        }
    }

    fun payments(kind: String, id: String): Flow<CounterPayment?> {
        if (BuildConfig.DEMO)
            return changes.map {
                val key = key(kind, id, "payment")
                val amount = prefs.getLong("$key/amount", 0)
                if (amount > 0) CounterPayment(amount, prefs.getLong("$key/time", 0)) else null
            }
        return callbackFlow {
            val subscription =
                ref(kind, id, "payment").addSnapshotListener { record, error ->
                    if (error != null) close(error)
                    else if (record != null)
                        trySend(
                            record.getLong("amount")?.let { amount ->
                                CounterPayment(
                                    amount,
                                    record.getTimestamp("paidAt")?.toDate()?.time ?: 0,
                                )
                            }
                        )
                }
            awaitClose { subscription.remove() }
        }
    }

    suspend fun recordPayment(session: Session, kind: String, id: String, amount: Long) {
        require(session.admin && amount in 1L..200000000L) {
            "Enter the amount received in whole pesos."
        }
        if (BuildConfig.DEMO) {
            val key = key(kind, id, "payment")
            val previous = prefs.getLong("$key/amount", 0)
            check(previous == 0L || previous == amount) { "Payment is already recorded." }
            if (previous == 0L)
                prefs
                    .edit()
                    .putLong("$key/amount", amount)
                    .putLong("$key/time", System.currentTimeMillis())
                    .apply()
            changes.value++
        } else {
            val record = ref(kind, id, "payment")
            db.runTransaction { tx ->
                    val previous = tx.get(record).getLong("amount")
                    check(previous == null || previous == amount) { "Payment is already recorded." }
                    if (previous == null)
                        tx.set(
                            record,
                            mapOf(
                                "amount" to amount,
                                "paidAt" to FieldValue.serverTimestamp(),
                                "staffId" to session.uid,
                            ),
                        )
                }
                .await()
        }
    }
}

@Composable
internal fun PickupPanel(
    pickup: NativePickup,
    session: Session,
    kind: String,
    id: String,
    ready: Boolean,
    completed: Boolean,
    total: Long?,
    version: Long? = null,
    canEdit: Boolean = true,
    completeDemo: suspend () -> Unit,
) {
    if (!ready && !completed) return
    var code by remember(session.uid, id) { mutableStateOf("") }
    var failure by remember(session.uid, id, completed) { mutableStateOf<String?>(null) }
    var payment by remember(session.uid, id) { mutableStateOf<CounterPayment?>(null) }
    var busy by remember(session.uid, id) { mutableStateOf(false) }
    var retry by remember(id) { mutableIntStateOf(0) }
    var dialog by rememberSaveable(id) { mutableStateOf(false) }
    var input by rememberSaveable(id, completed) { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(session.uid, kind, id, ready, completed, retry) {
        try {
            failure = null
            if (!session.admin && ready) code = pickup.code(session, kind, id)
            if (completed)
                pickup
                    .payments(kind, id)
                    .catch { failure = friendlyError(it as? Exception ?: Exception(it)) }
                    .collect { payment = it }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            failure = friendlyError(error)
        }
    }
    Panel(Modifier.fillMaxWidth()) {
        when {
            completed -> {
                Text("Counter payment", style = MaterialTheme.typography.titleLarge)
                val record = payment
                if (record != null) {
                    Text(
                        "Paid at pickup · ${pesos(record.amount)}",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    if (record.paidAt > 0) Text(formatDate(record.paidAt))
                } else {
                    Text("Payment has no recorded amount yet.")
                    if (session.admin)
                        PressButton(
                            onClick = {
                                input = total?.takeIf { it > 0 }?.toString().orEmpty()
                                dialog = true
                            },
                            enabled = canEdit && !busy,
                        ) {
                            Text("Record payment")
                        }
                }
            }
            session.admin -> {
                Text("Collection", style = MaterialTheme.typography.titleLarge)
                PressButton(
                    onClick = {
                        input = ""
                        dialog = true
                    },
                    enabled = canEdit && !busy,
                ) {
                    Text("Verify collection")
                }
            }
            else -> {
                Text("Your pickup code", style = MaterialTheme.typography.titleLarge)
                if (code.isNotEmpty()) {
                    Text(code, style = MaterialTheme.typography.headlineLarge)
                    Text("Show this code to staff when you collect your request.")
                } else if (failure == null) Text("Loading your pickup code…")
            }
        }
        if (!dialog)
            failure?.let {
                Text(it, color = MaterialTheme.colorScheme.error)
                PressTextButton({ retry++ }) { Text("Retry") }
            }
    }
    if (dialog)
        AlertDialog(
            onDismissRequest = { if (!busy) dialog = false },
            title = { Text(if (completed) "Record counter payment" else "Verify collection") },
            text = {
                androidx.compose.foundation.layout.Column {
                    if (completed) Text("Enter the amount already received from the customer.")
                    else
                        Text(
                            "Ask the customer for the eight-character code shown on their request."
                        )
                    OutlinedTextField(
                        input,
                        {
                            input = it.take(12)
                            failure = null
                        },
                        label = { Text(if (completed) "Amount received (₱)" else "Pickup code") },
                        enabled = !busy,
                        singleLine = true,
                        keyboardOptions =
                            KeyboardOptions(
                                keyboardType =
                                    if (completed) KeyboardType.Number else KeyboardType.Text
                            ),
                    )
                    failure?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                PressButton(
                    onClick = {
                        busy = true
                        scope.launch {
                            try {
                                if (completed) {
                                    pickup.recordPayment(session, kind, id, input.toLong())
                                } else
                                    pickup.verify(session, kind, id, input, version, completeDemo)
                                dialog = false
                            } catch (error: CancellationException) {
                                throw error
                            } catch (error: Exception) {
                                failure = friendlyError(error)
                            } finally {
                                busy = false
                            }
                        }
                    },
                    enabled =
                        !busy &&
                            if (completed) (input.toLongOrNull() ?: 0) in 1L..200000000L
                            else isPickupCode(normalizePickupCode(input)),
                ) {
                    Text(
                        if (busy) "Please wait…"
                        else if (completed) "Record payment" else "Confirm collection"
                    )
                }
            },
            dismissButton = {
                PressTextButton({ dialog = false }, enabled = !busy) { Text("Go back") }
            },
        )
}
