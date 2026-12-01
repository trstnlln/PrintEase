package com.printease.app.services

import com.google.firebase.firestore.FirebaseFirestoreException

internal fun deskError(error: Throwable): String =
    if (
        (error as? FirebaseFirestoreException)?.code ==
            FirebaseFirestoreException.Code.PERMISSION_DENIED
    )
        "This request is unavailable, or the shop still needs to activate service requests and messages."
    else error.message ?: "Couldn’t sync. Check your connection and try again."
