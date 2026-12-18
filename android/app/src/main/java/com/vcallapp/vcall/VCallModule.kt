package com.vcallapp.vcall

import android.view.WindowManager
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class VCallModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

  private val coordinator = VCallCoordinator.getInstance(reactContext)

  init {
    reactContext.addLifecycleEventListener(this)
    coordinator.setEventEmitter(object : VCallCoordinator.EventEmitter {
      override fun emit(eventName: String, params: WritableMap) {
        if (eventName == "onConnectionStateChanged") {
          val state = params.getString("state")
          setKeepScreenOn(state == "calling" || state == "in_call" || state == "reconnecting")
        }
        if (reactContext.hasActiveReactInstance()) {
          reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
        }
      }
    })
  }

  override fun getName(): String = "VCallModule"

  @ReactMethod
  fun startLocalServer(promise: Promise) {
    try {
      val info = coordinator.startLocalServer()
      promise.resolve(info)
    } catch (e: Exception) {
      promise.reject("SERVER_START_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun stopLocalServer(promise: Promise) {
    try {
      coordinator.stopLocalServer()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SERVER_STOP_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun startDiscovery(promise: Promise) {
    try {
      coordinator.startDiscovery()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("DISCOVERY_START_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun stopDiscovery(promise: Promise) {
    try {
      coordinator.stopDiscovery()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("DISCOVERY_STOP_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun connectToHost(ip: String, port: Int, roomId: String?, promise: Promise) {
    try {
      coordinator.connectToHost(ip, port, roomId)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("CONNECT_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun reconnect(promise: Promise) {
    try {
      coordinator.reconnect()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("RECONNECT_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun disconnectFromHost(promise: Promise) {
    try {
      coordinator.disconnectFromHost()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("DISCONNECT_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun startVideoCall(promise: Promise) {
    try {
      coordinator.startVideoCall()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("START_CALL_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun acceptCall(promise: Promise) {
    try {
      coordinator.acceptCall()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ACCEPT_CALL_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun rejectCall(promise: Promise) {
    try {
      coordinator.rejectCall()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("REJECT_CALL_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun switchCamera() {
    coordinator.switchCamera()
  }

  @ReactMethod
  fun toggleMicrophone(promise: Promise) {
    promise.resolve(coordinator.toggleMicrophone())
  }

  @ReactMethod
  fun toggleCamera(promise: Promise) {
    promise.resolve(coordinator.toggleCamera())
  }

  @ReactMethod
  fun endCall(promise: Promise) {
    try {
      coordinator.endCall()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("END_CALL_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun releaseResources() {
    coordinator.releaseResources()
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for NativeEventEmitter
  }

  override fun onHostResume() {
    coordinator.onAppResume()
  }

  override fun onHostPause() {
    coordinator.onAppPause()
  }

  override fun onHostDestroy() {
    setKeepScreenOn(false)
    coordinator.releaseResources()
  }

  override fun invalidate() {
    super.invalidate()
    setKeepScreenOn(false)
    reactContext.removeLifecycleEventListener(this)
    coordinator.setEventEmitter(null)
  }

  private fun setKeepScreenOn(enabled: Boolean) {
    val activity = reactContext.currentActivity ?: return
    activity.runOnUiThread {
      if (enabled) {
        activity.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        activity.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
  }
}
