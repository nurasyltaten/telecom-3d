package live.nexora.monitor

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Private app storage: the server address, a key that can only report events, and the unsent queue. */
class Store(context: Context) {
  private val p = context.applicationContext.getSharedPreferences("kaspi_monitor", Context.MODE_PRIVATE)

  val server get() = p.getString("server", null)
  val key get() = p.getString("key", null)
  val since get() = p.getLong("since", 0)
  val configured get() = server != null && key != null
  var lastSentAt: Long
    get() = p.getLong("last_sent", 0)
    set(v) = p.edit().putLong("last_sent", v).apply()
  var lastError: String?
    get() = p.getString("last_error", null)
    set(v) = p.edit().putString("last_error", v).apply()
  var ignored: Int
    get() = p.getInt("ignored", 0)
    set(v) = p.edit().putInt("ignored", v).apply()
  var diagnostics: Boolean
    get() = p.getBoolean("diagnostics", false)
    set(v) = p.edit().putBoolean("diagnostics", v).apply { if (!v) remove("samples") }.apply()

  fun configure(server: String, key: String) = p.edit().clear()
    .putString("server", server).putString("key", key).putLong("since", System.currentTimeMillis()).commit()

  fun clear() = p.edit().clear().commit()

  /** Remembers the event before it is sent, so nothing is lost without network or after a restart. */
  @Synchronized fun enqueue(fingerprint: String, event: JSONObject): Boolean {
    val seen = list("seen")
    if (fingerprint in seen) return false
    val queue = array("queue").put(event)
    return p.edit().putString("queue", queue.toString()).putString("seen", JSONArray((seen + fingerprint).takeLast(300)).toString()).commit()
  }
  @Synchronized fun first(): JSONObject? = array("queue").optJSONObject(0)
  @Synchronized fun drop(fingerprint: String) {
    val q = array("queue"); val rest = JSONArray()
    for (i in 0 until q.length()) if (q.getJSONObject(i).getString("fingerprint") != fingerprint) rest.put(q.getJSONObject(i))
    p.edit().putString("queue", rest.toString()).commit()
  }
  val queued get() = array("queue").length()

  /** Texts of ignored notifications, kept on this phone only and only while diagnostics is on. */
  @Synchronized fun sample(text: String) {
    if (diagnostics) p.edit().putString("samples", JSONArray((list("samples") + text.take(400)).takeLast(20)).toString()).apply()
  }
  val samples get() = list("samples")

  private fun array(k: String) = JSONArray(p.getString(k, "[]"))
  private fun list(k: String) = array(k).let { a -> List(a.length()) { a.getString(it) } }
}
