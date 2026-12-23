package live.nexora.monitor

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.service.notification.NotificationListenerService
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KaspiMonitorModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val service get() = ComponentName(context, KaspiListener::class.java)
  private fun hasAccess() = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
    ?.split(":")?.any { ComponentName.unflattenFromString(it) == service } == true

  override fun definition() = ModuleDefinition {
    Name("KaspiMonitor")

    Function("status") {
      val s = Store(context)
      mapOf(
        "access" to hasAccess(), "configured" to s.configured, "listening" to (KaspiListener.connected && hasAccess()),
        "queued" to s.queued, "ignored" to s.ignored, "lastSentAt" to s.lastSentAt.toDouble(), "lastError" to s.lastError,
        "diagnostics" to s.diagnostics, "samples" to s.samples,
      )
    }
    Function("configure") { server: String, key: String ->
      Store(context).configure(server, key)
      if (hasAccess()) NotificationListenerService.requestRebind(service)
    }
    Function("disable") { Store(context).clear() }
    Function("setDiagnostics") { on: Boolean -> Store(context).diagnostics = on }
    Function("openSettings") {
      context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
