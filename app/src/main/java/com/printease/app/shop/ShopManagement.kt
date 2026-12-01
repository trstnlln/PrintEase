package com.printease.app.shop

import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import com.printease.app.NANO_SHOP
import com.printease.app.Session
import com.printease.app.ShopSettings
import com.printease.app.shopProfile
import com.printease.app.validShopId
import java.util.UUID
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

internal data class StaffMember(val id: String, val name: String)

internal class ShopManagement {
    private val db
        get() = FirebaseFirestore.getInstance()

    private val people
        get() = db.collection("shopStaff")

    suspend fun staff(session: Session): List<StaffMember> {
        check(session.admin)
        val snapshot =
            withTimeout(15000) {
                people.whereEqualTo("shopId", session.shopId).get(Source.SERVER).await()
            }
        return snapshot.documents
            .map { StaffMember(it.id, it.getString("name").orEmpty()) }
            .sortedBy { it.name.ifBlank { it.id }.lowercase() }
    }

    private fun validateStaffId(session: Session, uid: String) {
        require(uid.matches(Regex("[A-Za-z0-9_-]{1,128}")) && uid != session.uid) {
            "Enter a separate staff member’s PrintEase Account ID."
        }
    }

    suspend fun add(session: Session, uid: String, name: String) {
        check(session.admin)
        validateStaffId(session, uid)
        val assignment = mapOf("shopId" to session.shopId, "name" to name.trim().take(100))
        withTimeout(15000) {
            if (session.manageShops) {
                db.runTransaction { tx ->
                        val target = people.document(uid)
                        check(!tx.get(target).exists()) {
                            "This account already has a shop assignment."
                        }
                        tx.set(target, assignment)
                    }
                    .await()
            } else people.document(uid).set(assignment).await()
        }
    }

    suspend fun change(session: Session, uid: String, destination: String?) {
        check(session.admin && (destination == null || session.manageShops))
        validateStaffId(session, uid)
        require(destination == null || validShopId(destination) && destination != session.shopId)
        withTimeout(15000) {
            db.runTransaction { tx ->
                    val target = people.document(uid)
                    val assignment = tx.get(target)
                    check(assignment.getString("shopId") == session.shopId) {
                        "This staff assignment changed. Refresh the list."
                    }
                    if (destination == null) tx.delete(target)
                    else {
                        val registry = tx.get(db.collection("shops").document(destination))
                        val profile =
                            if (destination == NANO_SHOP) tx.get(db.shopProfile(destination))
                            else registry
                        check(registry.exists() && profile.getBoolean("archived") != true) {
                            "Choose an active printing shop."
                        }
                        tx.update(target, "shopId", destination)
                    }
                }
                .await()
        }
    }

    suspend fun create(session: Session, settings: ShopSettings, uid: String) {
        check(session.manageShops)
        validateStaffId(session, uid)
        val id = UUID.randomUUID().toString()
        withTimeout(15000) {
            db.runTransaction { tx ->
                    val profile = db.shopProfile(id)
                    val assignment = people.document(uid)
                    check(!tx.get(assignment).exists()) {
                        "This account already has a shop assignment."
                    }
                    tx.set(profile, settings.copy(version = 1).toMap())
                    tx.set(assignment, mapOf("shopId" to id))
                }
                .await()
        }
    }

    suspend fun archive(session: Session) {
        check(session.manageShops)
        withTimeout(15000) {
            db.runTransaction { tx ->
                    val target = db.shopProfile(session.shopId)
                    val snapshot = tx.get(target)
                    val profile = snapshot.data ?: error("This shop is unavailable.")
                    if (profile["archived"] != true) {
                        tx.update(
                            target,
                            mapOf(
                                "archived" to true,
                                "acceptingOrders" to false,
                                "version" to (snapshot.getLong("version") ?: 0L) + 1,
                            ),
                        )
                    }
                }
                .await()
        }
    }
}
