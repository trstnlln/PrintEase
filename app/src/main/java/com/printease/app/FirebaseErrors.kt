package com.printease.app

import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.storage.StorageException

fun friendlyError(e: Exception): String =
    when (e) {
        is com.google.firebase.FirebaseNetworkException ->
            "You appear to be offline. Check your internet connection and try again."
        is androidx.credentials.exceptions.NoCredentialException ->
            "No Google account is available. Add an account to this device and check that Google Play services are enabled."
        is androidx.credentials.exceptions.GetCredentialProviderConfigurationException ->
            "Google sign-in needs Google Play services. Use a supported phone or a Google Play emulator."
        is androidx.credentials.exceptions.GetCredentialException ->
            "Google sign-in could not finish. Check your connection and the Firebase Google provider, signing fingerprints, and updated configuration file."
        is FirebaseAuthException ->
            when {
                e.message.orEmpty().contains("CONFIGURATION_NOT_FOUND", ignoreCase = true) ->
                    "Firebase Authentication is not ready. Enable Google or Email/Password sign-in in your Firebase project."
                else ->
                    when (e.errorCode) {
                        "ERROR_OPERATION_NOT_ALLOWED" ->
                            "This sign-in method is disabled. Enable it in Firebase Authentication and try again."
                        "ERROR_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL" ->
                            "This email uses another sign-in method. Sign in with that method first."
                        "ERROR_INVALID_EMAIL" -> "Enter a valid email address."
                        "ERROR_EMAIL_ALREADY_IN_USE" ->
                            "This email is registered. Sign in or reset your password."
                        "ERROR_WEAK_PASSWORD" ->
                            "Choose a stronger password with at least 8 characters."
                        "ERROR_TOO_MANY_REQUESTS" ->
                            "Too many attempts. Please wait a moment before trying again."
                        else ->
                            "Could not sign in. Check your email, password, and internet connection."
                    }
            }
        is FirebaseFirestoreException ->
            "Could not save or sync the request. Check your connection and Firebase rules, then review Orders before retrying."
        is StorageException ->
            "The document could not transfer. Check your connection and retry this draft."
        else -> e.message?.takeIf { it.length <= 250 } ?: "Something went wrong. Please try again."
    }
