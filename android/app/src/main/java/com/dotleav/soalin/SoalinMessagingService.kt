package com.dotleav.soalin

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Menerima push FCM (topik "soalin_updates") dari GitHub Actions saat release baru dipublikasikan.
 * Langsung mengecek output-metadata.json tanpa menunggu interval 6 jam.
 */
class SoalinMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data["type"] == "update" || message.data.isEmpty()) {
            UpdateChecker.checkNow(applicationContext)
        }
    }

    override fun onNewToken(token: String) {
        UpdateChecker.subscribeToUpdatesTopic(applicationContext)
    }
}
