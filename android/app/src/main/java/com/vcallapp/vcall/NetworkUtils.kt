package com.vcallapp.vcall

import android.os.Build
import java.net.Inet4Address
import java.net.NetworkInterface
import kotlin.random.Random

object NetworkUtils {
  private val PREFERRED_IFACE_PREFIXES = listOf("wlan", "ap", "swlan", "p2p")

  fun getLocalIpAddress(): String? {
    return try {
      val interfaces = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
      val candidates = mutableListOf<Pair<Int, String>>()

      for (iface in interfaces) {
        if (!iface.isUp || iface.isLoopback) continue
        val name = iface.name.lowercase()
        val priority = PREFERRED_IFACE_PREFIXES.indexOfFirst { name.startsWith(it) }
        val rank = if (priority >= 0) priority else 100

        for (addr in iface.inetAddresses) {
          if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
            val host = addr.hostAddress ?: continue
            candidates.add(rank to host)
          }
        }
      }

      candidates.minByOrNull { it.first }?.second
    } catch (_: Exception) {
      null
    }
  }

  fun generateRoomId(): String {
    val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return buildString(6) {
      repeat(6) {
        append(chars[Random.nextInt(chars.length)])
      }
    }
  }

  fun getDeviceName(): String {
    val manufacturer = Build.MANUFACTURER?.trim().orEmpty()
    val model = Build.MODEL?.trim().orEmpty()
    return if (model.startsWith(manufacturer, ignoreCase = true)) {
      model.ifEmpty { "Android Device" }
    } else {
      "$manufacturer $model".trim().ifEmpty { "Android Device" }
    }
  }
}
