package com.jarvis.assistant

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.media.AudioManager
import android.hardware.camera2.CameraManager
import android.graphics.Bitmap
import android.provider.MediaStore
import android.util.Base64
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.ContactsContract
import android.provider.Settings
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.text.InputType
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView
import java.util.Locale

class MainActivity : Activity(), TextToSpeech.OnInitListener {
    private lateinit var status: TextView
    private var tts: TextToSpeech? = null
    private val network = Executors.newSingleThreadExecutor()
    private val apiBase = "https://jarvis-assistant-test.vickybtherock.workers.dev"
    @Volatile private var sessionCookie: String? = null
    private var threadId: String = ""
    private val prefs by lazy { getSharedPreferences("jarvis_device", MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        threadId = prefs.getString("ai_thread_id", "").orEmpty()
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
        val aiPassword = EditText(this).apply {
            hint = "JARVIS account password (not saved)"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setTextColor(0xFFFFFFFF.toInt()); setHintTextColor(0xFF8AAABD.toInt())
        }
        val connectAi = Button(this).apply {
            text = "CONNECT TO JARVIS AI"
            setOnClickListener { val entered = aiPassword.text.toString(); aiPassword.text.clear(); connectToAi(entered) }
        }
        val aiPrompt = EditText(this).apply {
            hint = "Ask JARVIS anything..."
            minLines = 2
            setTextColor(0xFFFFFFFF.toInt()); setHintTextColor(0xFF8AAABD.toInt())
        }
        val sendAi = Button(this).apply {
            text = "SEND TO JARVIS AI"
            setOnClickListener { sendToAi(aiPrompt.text.toString()) }
        }
        val cameraScan = Button(this).apply {
            text = "SCAN WITH CAMERA"
            setOnClickListener {
                val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                if (intent.resolveActivity(packageManager) != null) startActivityForResult(intent, 44)
                else say("No camera app is available.")
            }
        }
        val web = Button(this).apply {
            text = "OPEN JARVIS WEB DASHBOARD"
            setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(apiBase))) }
        }
        root.addView(title); root.addView(status); root.addView(listen)
        root.addView(aiPassword); root.addView(connectAi); root.addView(aiPrompt); root.addView(sendAi)
        root.addView(cameraScan)
        val phoneControls = Button(this).apply {
            text = "PHONE QUICK CONTROLS"
            setOnClickListener { showPhoneControls() }
        }
        root.addView(notifications); root.addView(announce); root.addView(phoneControls); root.addView(web)
        setContentView(root)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 41)
    }

    override fun onInit(code: Int) {
        if (code == TextToSpeech.SUCCESS) {
            val result = tts?.setLanguage(Locale("en", "IN"))
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts?.language = Locale.US
            }
        }
    }

    private fun requestJson(path: String, payload: JSONObject, cookie: String? = null): Pair<JSONObject, String?> {
        val connection = (URL(apiBase + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 30000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            if (!cookie.isNullOrBlank()) setRequestProperty("Cookie", cookie)
        }
        try {
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = if (responseText.isBlank()) JSONObject() else JSONObject(responseText)
            if (code !in 200..299) throw IllegalStateException(response.optString("error", "JARVIS request failed ($code)"))
            return response to connection.getHeaderField("Set-Cookie")?.substringBefore(";")
        } finally {
            connection.disconnect()
        }
    }

    private fun connectToAi(password: String) {
        if (password.isBlank()) { say("Enter your JARVIS password first."); return }
        status.text = "Connecting securely to JARVIS AI..."
        network.execute {
            try {
                val (response, cookie) = requestJson("/api/login", JSONObject().put("password", password))
                if (!response.optBoolean("authenticated") || cookie.isNullOrBlank()) {
                    throw IllegalStateException("JARVIS did not return an authenticated session.")
                }
                sessionCookie = cookie
                runOnUiThread { say("JARVIS AI connected. Ask me anything.") }
            } catch (error: Exception) {
                runOnUiThread { say("AI connection failed: ${error.message ?: "network error"}") }
            }
        }
    }

    private fun sendToAi(rawMessage: String) {
        val message = rawMessage.trim()
        val cookie = sessionCookie
        if (message.isBlank()) { say("Type a message first."); return }
        if (cookie.isNullOrBlank()) { say("Connect to JARVIS AI first. Your password is not saved."); return }
        status.text = "JARVIS AI is thinking..."
        network.execute {
            try {
                val payload = JSONObject().put("message", message)
                if (threadId.isNotBlank()) payload.put("thread_id", threadId)
                val (response, _) = requestJson("/api/chat", payload, cookie)
                val reply = response.optString("reply", "JARVIS returned an empty response.")
                threadId = response.optString("thread_id", threadId)
                getSharedPreferences("jarvis_device", MODE_PRIVATE).edit().putString("ai_thread_id", threadId).apply()
                runOnUiThread { say(reply) }
            } catch (error: Exception) {
                sessionCookie = null
                runOnUiThread { say("JARVIS AI request failed: ${error.message ?: "network error"}. Reconnect if your session expired.") }
            }
        }
    }

    private fun listenOnce() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { say("Speech recognition is not available."); return }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Try: open WhatsApp, Wi-Fi settings kholo, torch on, or volume badhao")
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, 43)
    }

    @Deprecated("Legacy activity result used for broad Android compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK) return
        if (requestCode == 43) {
            val command = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            status.text = command; handleCommand(command)
            return
        }
        if (requestCode == 44) {
            val bitmap = data?.extras?.get("data") as? Bitmap
            if (bitmap == null) { say("Camera image was not returned. Try again."); return }
            analyzeCameraBitmap(bitmap)
        }
    }

    private fun analyzeCameraBitmap(bitmap: Bitmap) {
        val cookie = sessionCookie
        if (cookie.isNullOrBlank()) { say("Connect to JARVIS AI before scanning an image."); return }
        status.text = "Sending camera image to JARVIS Vision..."
        network.execute {
            try {
                val bytes = java.io.ByteArrayOutputStream().use { output ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 82, output)
                    output.toByteArray()
                }
                val image = "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
                val payload = JSONObject()
                    .put("image", image)
                    .put("question", "Describe the main things visible in this image. Read clear text if possible and mention important details.")
                val (response, _) = requestJson("/api/vision", payload, cookie)
                val answer = response.optString("answer", "JARVIS could not describe this image.")
                runOnUiThread { say(answer) }
            } catch (error: Exception) {
                runOnUiThread { say("Vision scan failed: ${error.message ?: "network error"}") }
            } finally {
                bitmap.recycle()
            }
        }
    }

    private fun handleCommand(raw: String) {
        val command = raw.trim()
        val lower = command.lowercase(Locale.ROOT)
        val openMatch = Regex("^(?:hey\\s+)?(?:jarvis\\s+)?(?:open|launch|start)\\s+(.+)$", RegexOption.IGNORE_CASE).find(command)
            ?: Regex("^(.+?)\\s+(?:khol(?:o|\\s+do)?|kholo|chalao|चलाओ|खोलो|खोल)$", RegexOption.IGNORE_CASE).find(command)
        when {
            openMatch != null -> openApp(openMatch.groupValues[1].trim())
            Regex("\\b(torch|flashlight)\\s+(on|off)\\b", RegexOption.IGNORE_CASE).containsMatchIn(command) -> setTorch(Regex("\\bon\\b", RegexOption.IGNORE_CASE).containsMatchIn(command))
            Regex("\\b(torch|flashlight)\\s+(chalu|band)\\b", RegexOption.IGNORE_CASE).containsMatchIn(command) -> setTorch(Regex("\\bchalu\\b", RegexOption.IGNORE_CASE).containsMatchIn(command))
            Regex("\\b(volume|awaz|awaaz)\\s*(?:ko\\s*)?(\\d{1,3})\\s*%?(?!\\d)", RegexOption.IGNORE_CASE).find(command)?.let { match ->
                setMediaVolumePercent(match.groupValues[2].toInt())
            } != null -> Unit
            lower.contains("wifi") || lower.contains("wi-fi") || lower.contains("internet settings") -> openSettingsPanel("internet")
            lower.contains("bluetooth") -> openSettingsPanel("bluetooth")
            lower.contains("location settings") || lower.contains("gps settings") -> openSettingsPanel("location")
            lower.contains("sound settings") || lower.contains("ringer settings") -> openSettingsPanel("sound")
            lower.contains("display settings") || lower.contains("brightness settings") -> openSettingsPanel("display")
            lower.contains("volume up") || lower.contains("volume badhao") || lower.contains("awaz badhao") -> adjustVolume(AudioManager.ADJUST_RAISE)
            lower.contains("volume down") || lower.contains("volume kam") || lower.contains("awaz kam") -> adjustVolume(AudioManager.ADJUST_LOWER)
            lower.contains("mute") || lower.contains("awaz band") -> adjustVolume(AudioManager.ADJUST_MUTE)
            lower.startsWith("call ") || lower.startsWith("call karo ") -> dialContact(command.substringAfter(' ').removePrefix("karo ").trim())
            lower.startsWith("message ") || lower.startsWith("text ") -> {
                val bodyMarker = Regex("\\s+(?:saying|that)\\s+", RegexOption.IGNORE_CASE)
                val match = bodyMarker.find(command)
                val name = if (match == null) command.substringAfter(' ').trim() else command.substringAfter(' ').substringBefore(match.value).trim()
                val body = if (match == null) "" else command.substringAfter(match.value).trim()
                composeMessage(name, body)
            }
            else -> say("Try: open WhatsApp, Wi-Fi settings kholo, torch on, volume badhao, call Rahul, or message Rahul saying hello.")
        }
    }

    private fun showPhoneControls() {
        val actions = arrayOf("Wi-Fi / Internet", "Bluetooth", "Location", "Sound", "Display", "Torch ON", "Torch OFF", "Volume UP", "Volume DOWN", "Mute media")
        AlertDialog.Builder(this).setTitle("JARVIS PHONE CONTROLS").setItems(actions) { _, which ->
            when (which) {
                0 -> openSettingsPanel("internet")
                1 -> openSettingsPanel("bluetooth")
                2 -> openSettingsPanel("location")
                3 -> openSettingsPanel("sound")
                4 -> openSettingsPanel("display")
                5 -> setTorch(true)
                6 -> setTorch(false)
                7 -> adjustVolume(AudioManager.ADJUST_RAISE)
                8 -> adjustVolume(AudioManager.ADJUST_LOWER)
                9 -> adjustVolume(AudioManager.ADJUST_MUTE)
            }
        }.show()
    }

    private fun openSettingsPanel(kind: String) {
        val action = when (kind) {
            "internet" -> if (android.os.Build.VERSION.SDK_INT >= 29) "android.settings.panel.action.INTERNET_CONNECTIVITY" else Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            else -> Settings.ACTION_DISPLAY_SETTINGS
        }
        try {
            startActivity(Intent(action))
            say("Opening $kind controls. Android keeps system settings under your control.")
        } catch (_: Exception) { say("This settings page is not available on this phone.") }
    }

    private fun adjustVolume(direction: Int) {
        try {
            val audio = getSystemService(AUDIO_SERVICE) as AudioManager
            audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
            say("Media volume adjusted.")
        } catch (_: Exception) { say("I could not adjust the media volume.") }
    }

    private fun setMediaVolumePercent(percent: Int) {
        try {
            val audio = getSystemService(AUDIO_SERVICE) as AudioManager
            val maxVolume = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val safePercent = percent.coerceIn(0, 100)
            val target = (maxVolume * safePercent / 100f).toInt().coerceIn(0, maxVolume)
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, target, AudioManager.FLAG_SHOW_UI)
            say("Media volume set to $safePercent percent.")
        } catch (_: Exception) { say("I could not set the media volume.") }
    }

    private fun setTorch(enabled: Boolean) {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 45)
            say("Camera permission is needed for flashlight control. Allow it and repeat the command.")
            return
        }
        try {
            val camera = getSystemService(CAMERA_SERVICE) as CameraManager
            val flashCamera = camera.cameraIdList.firstOrNull { id ->
                camera.getCameraCharacteristics(id).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
            if (flashCamera == null) { say("This phone has no controllable flashlight."); return }
            camera.setTorchMode(flashCamera, enabled)
            say(if (enabled) "Flashlight on." else "Flashlight off.")
        } catch (_: Exception) { say("Android could not change the flashlight state.") }
    }

    private fun openApp(label: String) {
        val normalized = label.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9]"), "")
        val packageAliases = mapOf(
            "youtube" to listOf("com.google.android.youtube"),
            "chrome" to listOf("com.android.chrome"),
            "browser" to listOf("com.android.chrome"),
            "googlemaps" to listOf("com.google.android.apps.maps"),
            "maps" to listOf("com.google.android.apps.maps"),
            "whatsapp" to listOf("com.whatsapp"),
            "instagram" to listOf("com.instagram.android"),
            "gmail" to listOf("com.google.android.gm"),
            "playstore" to listOf("com.android.vending"),
            "camera" to listOf("com.android.camera2", "com.google.android.GoogleCamera"),
            "photos" to listOf("com.google.android.apps.photos"),
            "googlephotos" to listOf("com.google.android.apps.photos"),
            "telegram" to listOf("org.telegram.messenger"),
            "spotify" to listOf("com.spotify.music"),
            "settings" to listOf("com.android.settings"),
            "phone" to listOf("com.google.android.dialer", "com.android.dialer"),
            "messages" to listOf("com.google.android.apps.messaging", "com.android.messaging"),
            "drive" to listOf("com.google.android.apps.docs")
        )
        val packageName = packageAliases[normalized]
            ?.firstOrNull { packageManager.getLaunchIntentForPackage(it) != null }
        val launch = packageName?.let { packageManager.getLaunchIntentForPackage(it) }
        if (launch != null) {
            startActivity(launch)
            say("Opening $label")
            return
        }
        val apps = packageManager.getInstalledApplications(PackageManager.GET_META_DATA)
        val match = apps.firstOrNull { packageManager.getApplicationLabel(it).toString().equals(label, true) }
            ?: apps.firstOrNull { packageManager.getApplicationLabel(it).toString().contains(label, true) }
        val fallback = match?.let { packageManager.getLaunchIntentForPackage(it.packageName) }
        if (fallback != null) { startActivity(fallback); say("Opening $label") }
        else say("I could not find $label. Check that it is installed.")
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
        network.shutdownNow()
        tts?.stop(); tts?.shutdown(); super.onDestroy()
    }
}
