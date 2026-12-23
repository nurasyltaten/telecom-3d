package live.nexora.monitor

import android.app.Notification
import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Watches notifications of the Kaspi app and nothing else. Notifications of other apps are
 * dropped before their text is touched. Only the sum, the sender, the time and a YouTube or
 * SoundCloud link leave the phone.
 */
class KaspiListener : NotificationListenerService() {
  private lateinit var store: Store
  private lateinit var worker: ScheduledExecutorService
  private var nextBeat = 0L

  override fun onCreate() {
    super.onCreate()
    store = Store(this)
    worker = Executors.newSingleThreadScheduledExecutor()
    worker.scheduleWithFixedDelay(::tick, 5, 20, TimeUnit.SECONDS)
  }

  override fun onDestroy() {
    worker.shutdownNow()
    super.onDestroy()
  }

  override fun onListenerConnected() {
    connected = true
    nextBeat = 0
    // Transfers that arrived while the service was not running.
    runCatching { activeNotifications?.forEach(::handle) }
  }

  override fun onListenerDisconnected() {
    connected = false
    requestRebind(ComponentName(this, KaspiListener::class.java))
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) = handle(sbn)

  private fun handle(sbn: StatusBarNotification) {
    if (sbn.packageName != KASPI || !store.configured || sbn.postTime < store.since) return
    val n = sbn.notification ?: return
    if (n.flags and (Notification.FLAG_GROUP_SUMMARY or Notification.FLAG_ONGOING_EVENT) != 0) return
    val title = n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val text = (n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: n.extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    val found = Parser.parse(title, text)
    if (found == null) {
      store.ignored += 1
      store.sample("$title\n$text")
      return
    }
    val at = if (n.`when` > 0) n.`when` else sbn.postTime
    val fingerprint = sha256("${sbn.key}|$at|$title|$text")
    val event = JSONObject().put("fingerprint", fingerprint).put("amount_minor", found.amountMinor).put("sender_name", found.sender).put("posted_at", iso(sbn.postTime))
    if (found.song.isNotEmpty()) event.put("music_url", found.song)
    if (store.enqueue(fingerprint, event)) worker.execute(::tick)
  }

  private fun tick() {
    // Anything thrown here would silently stop the schedule.
    runCatching {
      if (!store.configured) return
      while (true) {
        val event = store.first() ?: break
        val code = post("events", event)
        if (code == 401) return switchedOff()
        // 4xx other than these means the server will never accept this event.
        if (code in 200..299 || (code in 400..499 && code != 401 && code != 403 && code != 408 && code != 429)) store.drop(event.getString("fingerprint"))
        if (code !in 200..299) { store.lastError = "Сервер ответил $code"; return }
        done()
      }
      if (System.currentTimeMillis() >= nextBeat) {
        val code = post("status", JSONObject().put("listening", connected))
        if (code == 401) return switchedOff()
        if (code in 200..299) done() else store.lastError = "Сервер ответил $code"
        nextBeat = System.currentTimeMillis() + 5 * 60_000
      }
    }.onFailure { store.lastError = "Нет связи с сервером" }
  }

  /** The phone was disconnected on the computer: the key is dead, so stop watching. */
  private fun switchedOff() { store.clear() }

  private fun done() { store.lastSentAt = System.currentTimeMillis(); store.lastError = null }

  private fun post(path: String, body: JSONObject): Int {
    val c = URL("${store.server}/api/monitor/$path").openConnection() as HttpURLConnection
    try {
      c.requestMethod = "POST"
      c.connectTimeout = 10_000
      c.readTimeout = 10_000
      c.instanceFollowRedirects = false
      c.doOutput = true
      c.setRequestProperty("Authorization", "Bearer ${store.key}")
      c.setRequestProperty("Content-Type", "application/json")
      c.outputStream.use { it.write(body.toString().toByteArray()) }
      return c.responseCode
    } finally {
      c.disconnect()
    }
  }

  companion object {
    const val KASPI = "kz.kaspi.mobile"
    @Volatile var connected = false
      private set
  }
}

private fun sha256(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
private fun iso(ms: Long) = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(ms))
