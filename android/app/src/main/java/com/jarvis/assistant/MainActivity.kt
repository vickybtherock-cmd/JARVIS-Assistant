package com.jarvis.assistant

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.ContactsContract
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView
import java.util.Locale

class MainActivity : Activity(), TextToSpeech.OnInitListener {
    private lateinit var status: TextView
    private lateinit var senderAllowlist: EditText
    private lateinit var autoReplyText: EditText
    private var tts: TextToSpeech? = null
    private val prefs by lazy { getSharedPreferences("jarvis_device", MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(24, 32, 24, 32)
            setBackgroundColor(0xFF061421.toInt())
        }
        val title = TextView(this).apply {
            text = "J.A.R.V.I.S.\nANDROID COMPANION"
            textSize = 25f; gravity = Gravity.CENTER
            setTextColor(0xFF51DFFF.toInt())
        }
        status = TextView(this).apply {
            text = "Device assistant ready"; textSize = 16f
            gravity = Gravity.CENTER; setTextColor(0xFFFFFFFF.toInt())
            setPadding(0, 18, 0, 18)
        }
        val listen = Button(this).apply {
            text = "TALK TO JARVIS"
            setOnClickListener { listenOnce() }
        }
        val notifications = Button(this).apply {
            text = "ANDROID NOTIFICATION ACCESS"
            setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        }
        val announce = Switch(this).apply {
            text = "Speak incoming notifications"
            setTextColor(0xFFFFFFFF.toInt())
            isChecked = prefs.getBoolean("announce_notifications", true)
            setOnCheckedChangeListener { _, checked -> prefs.edit().putBoolean("announce_notifications", checked).apply() }
        }
        val autoReply = Switch(this).apply {
            text = "WhatsApp auto-reply (OFF by default)"
            setTextColor(0xFFFFFFFF.toInt())
            isChecked = prefs.getBoolean("whatsapp_auto_reply", false)
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("whatsapp_auto_reply", checked).apply()
                if (checked) say("WhatsApp auto reply enabled for allowlisted senders only.")
            }
        }
        senderAllowlist = EditText(this).apply {
            hint = "Allowed WhatsApp sender names, comma separated"
            setTextColor(0xFFFFFFFF.toInt()); setHintTextColor(0xFF8AAABD.toInt())
            setText(prefs.getStringSet("auto_reply_contacts", emptySet())?.joinToString(",") ?: "")
        }
        autoReplyText = EditText(this).apply {
            hint = "Auto-reply text"
            setTextColor(0xFFFFFFFF.toInt()); setHintTextColor(0xFF8AAABD.toInt())
            setText(prefs.getString("auto_reply_text", "Hi! I saw your message. I'll get back to you soon."))
        }
        val saveAllowlist = Button(this).apply {
            text = "SAVE AUTO-REPLY CONTACTS"
            setOnClickListener {
                val names = senderAllowlist.text.toString().split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet()
                prefs.edit()
                    .putStringSet("auto_reply_contacts", names)
                    .putString("auto_reply_text", autoReplyText.text.toString().trim())
                    .apply()
                say("Saved ${names.size} allowed contacts and reply text.")
            }
        }
        val web = Button(this).apply {
            text = "OPEN JARVIS AI"
            setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://jarvis-assistant-test.vickybtherock.workers.dev"))) }
        }
        root.addView(title); root.addView(status); root.addView(listen)
        root.addView(notifications); root.addView(announce); root.addView(autoReply)
        root.addView(senderAllowlist); root.addView(autoReplyText); root.addView(saveAllowlist); root.addView(web)
        setContentView(root)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 41)
    }

    override fun onInit(code: Int) {
        if (code == TextToSpeech.SUCCESS) tts?.language = Locale("en", "IN")
    }

    private fun listenOnce() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { say("Speech recognition is not available."); return }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Say open WhatsApp, call Rahul, or message Rahul saying hello")
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, 43)
    }

    @Deprecated("Legacy activity result used for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != 43 || resultCode != RESULT_OK) return
        val command = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
        status.text = command; handleCommand(command)
    }

    private fun handleCommand(raw: String) {
        val command = raw.trim()
        val lower = command.lowercase(Locale.ROOT)
        when {
            lower.startsWith("open ") || lower.startsWith("launch ") -> openApp(command.substringAfter(' '))
            lower.startsWith("call ") -> dialContact(command.substringAfter(' ').trim())
            lower.startsWith("message ") || lower.startsWith("text ") -> {
                val bodyMarker = Regex("\\s+(?:saying|that)\\s+", RegexOption.IGNORE_CASE)
                val match = bodyMarker.find(command)
                val name = if (match == null) command.substringAfter(' ').trim() else command.substringAfter(' ').substringBefore(match.value).trim()
                val body = if (match == null) "" else command.substringAfter(match.value).trim()
                composeMessage(name, body)
            }
            else -> say("Try: open WhatsApp, call Rahul, or message Rahul saying I am on my way.")
        }
    }

    private fun openApp(label: String) {
        val apps = packageManager.getInstalledApplications(PackageManager.GET_META_DATA)
        val match = apps.firstOrNull { packageManager.getApplicationLabel(it).toString().equals(label, true) }
            ?: apps.firstOrNull { packageManager.getApplicationLabel(it).toString().contains(label, true) }
        val launch = match?.let { packageManager.getLaunchIntentForPackage(it.packageName) }
        if (launch != null) { startActivity(launch); say("Opening $label") } else say("I could not find $label")
    }

    private fun findNumber(name: String): String? {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), 42)
            say("Please allow contacts access, then repeat the command."); return null
        }
        val cursor = contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME),
            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?",
            arrayOf("%$name%"), null
        )
        val matches = mutableListOf<Pair<String, String>>()
        cursor?.use { while (it.moveToNext()) matches.add(it.getString(0) to it.getString(1)) }
        val unique = matches.distinctBy { it.first }
        if (unique.size > 1) { say("I found multiple matches. Please say the person's full name."); return null }
        if (unique.isEmpty()) { say("I could not find $name in your contacts."); return null }
        return unique.first().first
    }

    private fun dialContact(name: String) {
        val number = findNumber(name) ?: return
        say("Opening phone dialer for $name. Please confirm the call.")
        startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))
    }

    private fun composeMessage(name: String, body: String) {
        val number = findNumber(name) ?: return
        say("Opening messages for $name. Review and send the message.")
        val uri = Uri.parse("smsto:$number")
        startActivity(Intent(Intent.ACTION_SENDTO, uri).apply {
            if (body.isNotBlank()) putExtra("sms_body", body)
        })
    }

    private fun say(text: String) {
        status.text = text
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "jarvis-speech")
    }

    override fun onDestroy() {
        tts?.stop(); tts?.shutdown(); super.onDestroy()
    }
}
