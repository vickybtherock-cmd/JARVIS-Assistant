package com.jarvis.assistant

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.ContactsContract
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

class MainActivity : Activity(), TextToSpeech.OnInitListener {
    private lateinit var status: TextView
    private var tts: TextToSpeech? = null
    private val requestAudio = 41
    private val requestContacts = 42

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(28, 40, 28, 40)
            setBackgroundColor(0xFF061421.toInt())
        }
        val title = TextView(this).apply {
            text = "J.A.R.V.I.S.\nANDROID COMPANION"
            textSize = 25f
            gravity = Gravity.CENTER
            setTextColor(0xFF51DFFF.toInt())
        }
        status = TextView(this).apply {
            text = "Device assistant ready"
            textSize = 16f
            gravity = Gravity.CENTER
            setTextColor(0xFFFFFFFF.toInt())
            setPadding(0, 24, 0, 24)
        }
        val listen = Button(this).apply {
            text = "TALK TO JARVIS"
            setOnClickListener { listenOnce() }
        }
        val notifications = Button(this).apply {
            text = "ENABLE NOTIFICATION ACCESS"
            setOnClickListener { startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")) }
        }
        val web = Button(this).apply {
            text = "OPEN JARVIS AI"
            setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://jarvis-assistant-test.vickybtherock.workers.dev"))) }
        }
        root.addView(title); root.addView(status); root.addView(listen); root.addView(notifications); root.addView(web)
        setContentView(root)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), requestAudio)
    }

    override fun onInit(code: Int) {
        if (code == TextToSpeech.SUCCESS) tts?.language = Locale("en", "IN")
    }

    private fun listenOnce() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            say("Speech recognition is not available on this phone."); return
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Hey JARVIS, what should I do?")
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, 43)
    }

    @Deprecated("Legacy activity result used for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != 43 || resultCode != RESULT_OK) return
        val command = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
        status.text = command
        handleCommand(command)
    }

    private fun handleCommand(raw: String) {
        val command = raw.trim()
        val lower = command.lowercase(Locale.ROOT)
        when {
            lower.startsWith("open ") || lower.startsWith("launch ") -> openApp(command.substringAfter(' '))
            lower.startsWith("call ") -> dialContact(command.substringAfter(' ').trim())
            lower.startsWith("message ") || lower.startsWith("text ") -> {
                val name = command.substringAfter(' ').trim()
                composeMessage(name)
            }
            else -> say("I can open apps, find a contact to call, or prepare a text message. Say open WhatsApp or call a contact.")
        }
    }

    private fun openApp(label: String) {
        val apps = packageManager.getInstalledApplications(PackageManager.GET_META_DATA)
        val match = apps.firstOrNull { packageManager.getApplicationLabel(it).toString().equals(label, true) }
            ?: apps.firstOrNull { packageManager.getApplicationLabel(it).toString().contains(label, true) }
        val launch = match?.let { packageManager.getLaunchIntentForPackage(it.packageName) }
        if (launch != null) { startActivity(launch); say("Opening $label") }
        else say("I could not find $label")
    }

    private fun dialContact(name: String) {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), requestContacts)
            say("Please allow contacts access, then repeat the call command."); return
        }
        val cursor = contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME),
            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?",
            arrayOf("%$name%"), null
        )
        val number = cursor?.use { if (it.moveToFirst()) it.getString(0) else null }
        if (number.isNullOrBlank()) say("I could not find $name in your contacts.")
        else {
            say("Opening phone dialer for $name. Please confirm the call.")
            startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))
        }
    }

    private fun composeMessage(name: String) {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), requestContacts)
            say("Please allow contacts access, then repeat the message command."); return
        }
        val cursor = contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?",
            arrayOf("%$name%"), null
        )
        val number = cursor?.use { if (it.moveToFirst()) it.getString(0) else null }
        if (number.isNullOrBlank()) say("I could not find $name in your contacts.")
        else {
            say("Opening messages for $name. You can dictate or review the message before sending.")
            startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$number")))
        }
    }

    private fun say(text: String) {
        status.text = text
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "jarvis-speech")
    }

    override fun onDestroy() {
        tts?.stop(); tts?.shutdown(); super.onDestroy()
    }
}
