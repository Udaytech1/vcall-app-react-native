package com.vcallapp.vcall

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.util.Log
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean

class NsdDiscoveryManager(
  context: Context,
  private val listener: Listener
) {
  interface Listener {
    fun onHostDiscovered(serviceName: String, roomId: String, ip: String, port: Int)
    fun onHostLost(serviceName: String, roomId: String)
    fun onNsdError(error: String)
  }

  companion object {
    private const val TAG = "NsdDiscoveryManager"
    private const val SERVICE_TYPE = "_vcall._tcp."
    private const val SERVICE_PREFIX = "VCall-"
  }

  private val appContext = context.applicationContext
  private val nsdManager = appContext.getSystemService(Context.NSD_SERVICE) as NsdManager
  private val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
  private var multicastLock: WifiManager.MulticastLock? = null

  private var registrationListener: NsdManager.RegistrationListener? = null
  private var discoveryListener: NsdManager.DiscoveryListener? = null
  private var registeredServiceName: String? = null

  private val resolveQueue = ConcurrentLinkedQueue<NsdServiceInfo>()
  private val isResolving = AtomicBoolean(false)

  fun registerService(roomId: String, port: Int) {
    unregisterService()
    acquireMulticastLock()

    val serviceInfo = NsdServiceInfo().apply {
      serviceName = "$SERVICE_PREFIX$roomId"
      serviceType = SERVICE_TYPE
      setPort(port)
    }

    val regListener = object : NsdManager.RegistrationListener {
      override fun onServiceRegistered(info: NsdServiceInfo) {
        registeredServiceName = info.serviceName
        Log.d(TAG, "NSD registered: ${info.serviceName} on port $port")
      }

      override fun onRegistrationFailed(info: NsdServiceInfo, errorCode: Int) {
        Log.w(TAG, "NSD registration failed: $errorCode")
        listener.onNsdError("NSD registration failed ($errorCode)")
      }

      override fun onServiceUnregistered(info: NsdServiceInfo) {
        Log.d(TAG, "NSD unregistered: ${info.serviceName}")
        registeredServiceName = null
      }

      override fun onUnregistrationFailed(info: NsdServiceInfo, errorCode: Int) {
        Log.w(TAG, "NSD unregistration failed: $errorCode")
      }
    }

    registrationListener = regListener
    try {
      nsdManager.registerService(serviceInfo, NsdManager.PROTOCOL_DNS_SD, regListener)
    } catch (e: Exception) {
      Log.w(TAG, "registerService exception: ${e.message}")
      listener.onNsdError("NSD register error: ${e.message}")
    }
  }

  fun unregisterService() {
    val reg = registrationListener ?: return
    registrationListener = null
    registeredServiceName = null
    try {
      nsdManager.unregisterService(reg)
    } catch (_: Exception) {
    }
    releaseMulticastLockIfIdle()
  }

  fun startDiscovery() {
    stopDiscovery()
    acquireMulticastLock()

    val discListener = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(regType: String) {
        Log.d(TAG, "NSD discovery started")
      }

      override fun onServiceFound(service: NsdServiceInfo) {
        if (!service.serviceType.contains("_vcall")) return
        if (service.serviceName == registeredServiceName) return
        if (!service.serviceName.startsWith(SERVICE_PREFIX)) return

        resolveQueue.offer(service)
        processNextResolve()
      }

      override fun onServiceLost(service: NsdServiceInfo) {
        if (service.serviceName.startsWith(SERVICE_PREFIX)) {
          val roomId = service.serviceName.removePrefix(SERVICE_PREFIX)
          listener.onHostLost(service.serviceName, roomId)
        }
      }

      override fun onDiscoveryStopped(serviceType: String) {
        Log.d(TAG, "NSD discovery stopped")
      }

      override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
        Log.w(TAG, "NSD startDiscoveryFailed: $errorCode")
        listener.onNsdError("Discovery start failed ($errorCode)")
        stopDiscovery()
      }

      override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {
        Log.w(TAG, "NSD stopDiscoveryFailed: $errorCode")
      }
    }

    discoveryListener = discListener
    try {
      nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discListener)
    } catch (e: Exception) {
      Log.w(TAG, "discoverServices exception: ${e.message}")
      listener.onNsdError("Discovery error: ${e.message}")
    }
  }

  fun stopDiscovery() {
    resolveQueue.clear()
    isResolving.set(false)
    val disc = discoveryListener ?: return
    discoveryListener = null
    try {
      nsdManager.stopServiceDiscovery(disc)
    } catch (_: Exception) {
    }
    releaseMulticastLockIfIdle()
  }

  @Suppress("DEPRECATION")
  private fun processNextResolve() {
    if (!isResolving.compareAndSet(false, true)) return
    val next = resolveQueue.poll()
    if (next == null) {
      isResolving.set(false)
      return
    }

    try {
      nsdManager.resolveService(next, object : NsdManager.ResolveListener {
        override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
          Log.w(TAG, "Resolve failed for ${serviceInfo.serviceName}: $errorCode")
          isResolving.set(false)
          processNextResolve()
        }

        override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
          val hostAddress = serviceInfo.host?.hostAddress
          val port = serviceInfo.port
          val serviceName = serviceInfo.serviceName
          val roomId = serviceName.removePrefix(SERVICE_PREFIX)
          if (!hostAddress.isNullOrEmpty() && port > 0) {
            listener.onHostDiscovered(serviceName, roomId, hostAddress, port)
          }
          isResolving.set(false)
          processNextResolve()
        }
      })
    } catch (e: Exception) {
      Log.w(TAG, "resolveService exception: ${e.message}")
      isResolving.set(false)
      processNextResolve()
    }
  }

  private fun acquireMulticastLock() {
    try {
      if (multicastLock == null) {
        multicastLock = wifiManager?.createMulticastLock("VCallMulticastLock")?.apply {
          setReferenceCounted(false)
        }
      }
      if (multicastLock?.isHeld == false) {
        multicastLock?.acquire()
      }
    } catch (_: Exception) {
    }
  }

  private fun releaseMulticastLockIfIdle() {
    if (registrationListener == null && discoveryListener == null) {
      try {
        if (multicastLock?.isHeld == true) {
          multicastLock?.release()
        }
      } catch (_: Exception) {
      }
    }
  }

  fun release() {
    stopDiscovery()
    unregisterService()
  }
}
