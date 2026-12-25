package com.jarvis.assistant

import android.app.Notification
import android.app.RemoteInput
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.speech.tts.TextToSpeech
import java.util.Locale

class JarvisNotificationListener : NotificationListenerService(), TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = null

    override fun onCreate() {
        super.onCreate()
        tts = TextToSpeech(this, this)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) tts?.language = Locale("en", "IN")
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.take(80) ?: return
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.take(180) ?: return
        if (sbn.packageName == packageName || text.isBlank()) return

        val prefs = getSharedPreferences("jarvis_device", MODE_PRIVATE)
        if (prefs.getBoolean("announce_notifications", true)) {
            tts?.speak("Notification from ${appName(sbn.packageName)}. $title. $text",
                TextToSpeech.QUEUE_ADD, null, "notification-${sbn.key}")
        }

        // Auto-reply is OFF by default. It only uses an explicit reply action exposed by
        // the notification; it does not bypass WhatsApp or Android security controls.
        if (sbn.packageName == "com.whatsapp" &&
            prefs.getBoolean("whatsapp_auto_reply", false)) {
            val allowed = prefs.getStringSet("auto_reply_contacts", emptySet()).orEmpty()
            val sender = title.trim()
            if (allowed.contains(sender)) {
                val signature = "${sbn.key}:${text.hashCode()}"
                if (prefs.getString("last_auto_reply_signature", "") == signature) return
                val action = sbn.notification.actions?.firstOrNull { a ->
                    a.remoteInputs?.isNotEmpty() == true &&
                        (a.title?.toString()?.contains("reply", true) == true)
                } ?: return
                val remoteInputs = action.remoteInputs ?: return
                val fillIn = android.content.Intent()
                val results = android.os.Bundle()
                val replyText = prefs.getString("auto_reply_text", "Hi! I saw your message. I'll get back to you soon.")
                    ?.take(500).orEmpty()
                if (replyText.isBlank()) return
                remoteInputs.forEach { input -> results.putCharSequence(input.resultKey, replyText) }
                RemoteInput.addResultsToIntent(remoteInputs, fillIn, results)
                try {
                    action.actionIntent.send(this, 0, fillIn)
                    prefs.edit().putString("last_auto_reply_signature", signature).apply()
                } catch (_: Exception) { }
            }
        }
    }

    private fun appName(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) { pkg }

    override fun onDestroy() {
        tts?.stop(); tts?.shutdown(); super.onDestroy()
    }
}
