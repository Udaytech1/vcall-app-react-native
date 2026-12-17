package com.vcallapp.vcall

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import org.webrtc.IceCandidate
import org.webrtc.PeerConnection
import org.webrtc.SessionDescription

class VCallCoordinator private constructor(context: Context) {
  companion object {
    private const val TAG = "VCallCoordinator"

    @Volatile
    private var instance: VCallCoordinator? = null

    fun getInstance(context: Context): VCallCoordinator {
      return instance ?: synchronized(this) {
        instance ?: VCallCoordinator(context.applicationContext).also { instance = it }
      }
    }
  }

  interface EventEmitter {
    fun emit(eventName: String, params: WritableMap)
  }

  enum class Role { NONE, HOST, CLIENT }

  private val appContext = context.applicationContext
  private var emitter: EventEmitter? = null

  private var role: Role = Role.NONE
  private var currentRoomId: String? = null
  private var hostIp: String? = null
  private var hostPort: Int = -1
  private var isCallActive = false
  private var isNetworkAvailable = true
  private var shouldAutoReconnect = false

  private val connectivityManager =
    appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private var networkCallbackRegistered = false

  val webRtcManager: WebRtcManager = WebRtcManager(appContext, object : WebRtcManager.Listener {
    override fun onLocalSdpCreated(type: SessionDescription.Type, sdp: String) {
      val msgType = if (type == SessionDescription.Type.OFFER) {
        SignalType.SDP_OFFER
      } else {
        SignalType.SDP_ANSWER
      }
      sendSignal(SignalMessage(type = msgType, roomId = currentRoomId, sdp = sdp))
    }

    override fun onLocalIceCandidate(candidate: IceCandidate) {
      sendSignal(
        SignalMessage(
          type = SignalType.ICE_CANDIDATE,
          roomId = currentRoomId,
          sdpMid = candidate.sdpMid,
          sdpMLineIndex = candidate.sdpMLineIndex,
          candidate = candidate.sdp
        )
      )
    }

    override fun onIceConnectionStateChanged(state: PeerConnection.IceConnectionState) {
      val map = Arguments.createMap().apply {
        putString("state", state.name)
      }
      emit("onIceConnectionStateChanged", map)

      when (state) {
        PeerConnection.IceConnectionState.DISCONNECTED -> {
          emitConnectionState("reconnecting", "Media connection interrupted")
        }
        PeerConnection.IceConnectionState.FAILED -> {
          emitConnectionState("failed", "WebRTC ICE connection failed")
        }
        PeerConnection.IceConnectionState.CONNECTED,
        PeerConnection.IceConnectionState.COMPLETED -> {
          emitConnectionState("in_call", "Media connected")
        }
        else -> {}
      }
    }

    override fun onAudioInterruption(interrupted: Boolean) {
      val map = Arguments.createMap().apply {
        putBoolean("interrupted", interrupted)
      }
      emit("onAudioInterruption", map)
    }

    override fun onMediaStateChanged(
      isMicMuted: Boolean,
      isCameraEnabled: Boolean,
      isFrontCamera: Boolean
    ) {
      val map = Arguments.createMap().apply {
        putBoolean("isMicMuted", isMicMuted)
        putBoolean("isCameraEnabled", isCameraEnabled)
        putBoolean("isFrontCamera", isFrontCamera)
      }
      emit("onMediaStateChanged", map)
    }

    override fun onWebRtcError(error: String) {
      emitError(error)
    }
  })

  private val nsdManager: NsdDiscoveryManager = NsdDiscoveryManager(appContext, object : NsdDiscoveryManager.Listener {
    override fun onHostDiscovered(serviceName: String, roomId: String, ip: String, port: Int) {
      val map = Arguments.createMap().apply {
        putString("serviceName", serviceName)
        putString("roomId", roomId)
        putString("ip", ip)
        putInt("port", port)
      }
      emit("onHostDiscovered", map)
    }

    override fun onHostLost(serviceName: String, roomId: String) {
      val map = Arguments.createMap().apply {
        putString("serviceName", serviceName)
        putString("roomId", roomId)
      }
      emit("onHostLost", map)
    }

    override fun onNsdError(error: String) {
      emitError(error)
    }
  })

  private val signalingServer: LocalSignalingServer = LocalSignalingServer(object : LocalSignalingServer.Listener {
    override fun onClientConnected(remoteAddress: String) {
      emitConnectionState("connected", "Client connected ($remoteAddress)")
    }

    override fun onMessageReceived(message: SignalMessage) {
      handleHostSignal(message)
    }

    override fun onClientDisconnected(reason: String) {
      if (isCallActive) {
        isCallActive = false
        webRtcManager.disposeCall()
        emitCallEnded("Connection lost: $reason")
      }
      if (role == Role.HOST) {
        emitConnectionState("listening", "Waiting for client ($reason)")
      }
    }

    override fun onServerError(error: String) {
      emitError(error)
    }
  })

  private val signalingClient: LocalSignalingClient = LocalSignalingClient(object : LocalSignalingClient.Listener {
    override fun onConnected(ip: String, port: Int) {
      shouldAutoReconnect = true
      emitConnectionState("connected", "Connected to $ip:$port")
      signalingClient.send(
        SignalMessage(
          type = SignalType.JOIN,
          roomId = currentRoomId,
          deviceName = NetworkUtils.getDeviceName()
        )
      )
    }

    override fun onMessageReceived(message: SignalMessage) {
      handleClientSignal(message)
    }

    override fun onDisconnected(reason: String) {
      if (isCallActive) {
        isCallActive = false
        webRtcManager.disposeCall()
        emitCallEnded("Disconnected: $reason")
      }
      if (role == Role.CLIENT) {
        emitConnectionState("disconnected", reason)
      }
    }

    override fun onConnectionFailed(error: String) {
      emitConnectionState("failed", error)
      emitError(error)
    }
  })

  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      val wasUnavailable = !isNetworkAvailable
      isNetworkAvailable = true
      if (wasUnavailable) {
        emitNetworkStatus(true)
        if (role == Role.CLIENT && shouldAutoReconnect && !signalingClient.isConnected()) {
          val ip = hostIp
          val port = hostPort
          if (!ip.isNullOrEmpty() && port > 0) {
            emitConnectionState("reconnecting", "Network restored, reconnecting...")
            signalingClient.connect(ip, port)
          }
        }
      }
    }

    override fun onLost(network: Network) {
      isNetworkAvailable = false
      emitNetworkStatus(false)
      if (isCallActive || signalingClient.isConnected() || signalingServer.hasConnectedClient()) {
        emitConnectionState("reconnecting", "Local network lost")
      }
    }
  }

  fun setEventEmitter(eventEmitter: EventEmitter?) {
    emitter = eventEmitter
    if (eventEmitter != null) {
      registerNetworkCallback()
    }
  }

  private fun registerNetworkCallback() {
    if (networkCallbackRegistered) return
    try {
      val request = NetworkRequest.Builder()
        .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        .addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        .build()
      connectivityManager.registerNetworkCallback(request, networkCallback)
      networkCallbackRegistered = true
    } catch (_: Exception) {
    }
  }

  private fun unregisterNetworkCallback() {
    if (!networkCallbackRegistered) return
    try {
      connectivityManager.unregisterNetworkCallback(networkCallback)
    } catch (_: Exception) {
    }
    networkCallbackRegistered = false
  }

  // Host actions
  fun startLocalServer(): WritableMap {
    stopAllConnectionsOnly()
    role = Role.HOST
    val roomId = NetworkUtils.generateRoomId()
    currentRoomId = roomId
    val port = signalingServer.start()
    val ip = NetworkUtils.getLocalIpAddress() ?: "0.0.0.0"
    hostIp = ip
    hostPort = port

    nsdManager.registerService(roomId, port)
    emitConnectionState("listening", "Hosting room $roomId on $ip:$port")

    return Arguments.createMap().apply {
      putString("ip", ip)
      putInt("port", port)
      putString("roomId", roomId)
    }
  }

  fun stopLocalServer() {
    if (isCallActive) {
      sendSignal(SignalMessage(type = SignalType.CALL_END, roomId = currentRoomId, reason = "Host closed server"))
    }
    stopAllConnectionsOnly()
    emitConnectionState("idle", "Server stopped")
  }

  // Client discovery & connection
  fun startDiscovery() {
    nsdManager.startDiscovery()
  }

  fun stopDiscovery() {
    nsdManager.stopDiscovery()
  }

  fun connectToHost(ip: String, port: Int, roomId: String?) {
    stopAllConnectionsOnly()
    role = Role.CLIENT
    hostIp = ip.trim()
    hostPort = port
    currentRoomId = roomId?.trim()?.ifEmpty { null }
    shouldAutoReconnect = true
    emitConnectionState("connecting", "Connecting to $ip:$port...")
    signalingClient.connect(ip.trim(), port)
  }

  fun reconnect() {
    if (role == Role.CLIENT) {
      val ip = hostIp ?: return
      val port = hostPort
      if (port <= 0) return
      emitConnectionState("reconnecting", "Reconnecting to $ip:$port...")
      signalingClient.connect(ip, port)
    }
  }

  fun disconnectFromHost() {
    if (isCallActive) {
      sendSignal(SignalMessage(type = SignalType.CALL_END, roomId = currentRoomId, reason = "Client disconnected"))
    }
    shouldAutoReconnect = false
    stopAllConnectionsOnly()
    emitConnectionState("idle", "Disconnected")
  }

  // Call actions
  fun startVideoCall() {
    if (role != Role.CLIENT || !signalingClient.isConnected()) {
      emitError("Not connected to a Host")
      return
    }
    if (!webRtcManager.startLocalMedia()) return
    isCallActive = true
    emitConnectionState("calling", "Calling Host...")
    signalingClient.send(
      SignalMessage(
        type = SignalType.CALL_REQUEST,
        roomId = currentRoomId,
        deviceName = NetworkUtils.getDeviceName()
      )
    )
  }

  fun acceptCall() {
    if (role != Role.HOST) return
    if (!webRtcManager.startLocalMedia()) return
    if (!webRtcManager.createPeerConnection()) return
    isCallActive = true
    emitConnectionState("in_call", "Call accepted, connecting media...")
    signalingServer.send(SignalMessage(type = SignalType.CALL_ACCEPT, roomId = currentRoomId))
  }

  fun rejectCall() {
    if (role != Role.HOST) return
    isCallActive = false
    webRtcManager.disposeCall()
    signalingServer.send(
      SignalMessage(type = SignalType.CALL_REJECT, roomId = currentRoomId, reason = "Call declined by Host")
    )
    emitConnectionState("connected", "Call rejected")
  }

  fun endCall() {
    val wasActive = isCallActive
    isCallActive = false
    if (wasActive) {
      sendSignal(SignalMessage(type = SignalType.CALL_END, roomId = currentRoomId, reason = "Ended by peer"))
    }
    webRtcManager.disposeCall()
    emitCallEnded("Call ended")
    val nextState = when {
      role == Role.HOST && signalingServer.hasConnectedClient() -> "connected"
      role == Role.HOST -> "listening"
      role == Role.CLIENT && signalingClient.isConnected() -> "connected"
      else -> "disconnected"
    }
    emitConnectionState(nextState, "Call ended")
  }

  fun switchCamera() {
    webRtcManager.switchCamera()
  }

  fun toggleMicrophone(): Boolean = webRtcManager.toggleMicrophone()

  fun toggleCamera(): Boolean = webRtcManager.toggleCamera()

  fun onAppPause() {
    webRtcManager.onAppPause()
  }

  fun onAppResume() {
    webRtcManager.onAppResume()
  }

  fun releaseResources() {
    shouldAutoReconnect = false
    stopAllConnectionsOnly()
    webRtcManager.releaseAll()
    unregisterNetworkCallback()
  }

  private fun stopAllConnectionsOnly() {
    isCallActive = false
    webRtcManager.disposeCall()
    nsdManager.stopDiscovery()
    nsdManager.unregisterService()
    signalingServer.stop()
    signalingClient.disconnect()
    role = Role.NONE
  }

  private fun sendSignal(message: SignalMessage) {
    when (role) {
      Role.HOST -> signalingServer.send(message)
      Role.CLIENT -> signalingClient.send(message)
      Role.NONE -> Log.w(TAG, "Cannot send signal in NONE role")
    }
  }

  private fun handleHostSignal(msg: SignalMessage) {
    when (msg.type) {
      SignalType.JOIN -> {
        val matches = currentRoomId == null || msg.roomId.isNullOrEmpty() || msg.roomId == currentRoomId
        if (matches) {
          signalingServer.send(
            SignalMessage(type = SignalType.JOIN_ACK, roomId = currentRoomId, accepted = true)
          )
          val map = Arguments.createMap().apply {
            putString("roomId", currentRoomId ?: "")
            putString("peerName", msg.deviceName ?: "Client")
          }
          emit("onPeerJoined", map)
        } else {
          signalingServer.send(
            SignalMessage(
              type = SignalType.JOIN_ACK,
              roomId = currentRoomId,
              accepted = false,
              reason = "Invalid Room ID"
            )
          )
        }
      }

      SignalType.CALL_REQUEST -> {
        val map = Arguments.createMap().apply {
          putString("roomId", msg.roomId ?: currentRoomId ?: "")
          putString("callerName", msg.deviceName ?: "Client")
        }
        emitConnectionState("incoming_call", "Incoming call from ${msg.deviceName ?: "Client"}")
        emit("onIncomingCall", map)
      }

      SignalType.SDP_OFFER -> {
        val sdp = msg.sdp ?: return
        webRtcManager.setRemoteSdp(SessionDescription.Type.OFFER, sdp) {
          webRtcManager.createAnswer()
        }
      }

      SignalType.ICE_CANDIDATE -> {
        val candidate = msg.candidate ?: return
        webRtcManager.addIceCandidate(msg.sdpMid, msg.sdpMLineIndex, candidate)
      }

      SignalType.CALL_END -> {
        isCallActive = false
        webRtcManager.disposeCall()
        emitCallEnded(msg.reason ?: "Client ended the call")
        emitConnectionState("connected", "Client ended the call")
      }

      else -> {}
    }
  }

  private fun handleClientSignal(msg: SignalMessage) {
    when (msg.type) {
      SignalType.JOIN_ACK -> {
        if (msg.accepted) {
          currentRoomId = msg.roomId ?: currentRoomId
          val map = Arguments.createMap().apply {
            putString("roomId", currentRoomId ?: "")
          }
          emit("onJoinedRoom", map)
        } else {
          shouldAutoReconnect = false
          signalingClient.disconnect()
          emitConnectionState("failed", msg.reason ?: "Room rejected")
          emitError(msg.reason ?: "Room rejected")
        }
      }

      SignalType.CALL_ACCEPT -> {
        if (!webRtcManager.createPeerConnection()) return
        isCallActive = true
        emitConnectionState("in_call", "Host accepted call")
        emit("onCallAccepted", Arguments.createMap())
        webRtcManager.createOffer()
      }

      SignalType.CALL_REJECT -> {
        isCallActive = false
        webRtcManager.disposeCall()
        val map = Arguments.createMap().apply {
          putString("reason", msg.reason ?: "Call rejected")
        }
        emit("onCallRejected", map)
        emitConnectionState("connected", msg.reason ?: "Call rejected")
      }

      SignalType.SDP_ANSWER -> {
        val sdp = msg.sdp ?: return
        webRtcManager.setRemoteSdp(SessionDescription.Type.ANSWER, sdp)
      }

      SignalType.ICE_CANDIDATE -> {
        val candidate = msg.candidate ?: return
        webRtcManager.addIceCandidate(msg.sdpMid, msg.sdpMLineIndex, candidate)
      }

      SignalType.CALL_END -> {
        isCallActive = false
        webRtcManager.disposeCall()
        emitCallEnded(msg.reason ?: "Host ended the call")
        emitConnectionState("connected", "Host ended the call")
      }

      else -> {}
    }
  }

  private fun emitConnectionState(state: String, message: String) {
    val map = Arguments.createMap().apply {
      putString("state", state)
      putString("message", message)
    }
    emit("onConnectionStateChanged", map)
  }

  private fun emitCallEnded(reason: String) {
    val map = Arguments.createMap().apply {
      putString("reason", reason)
    }
    emit("onCallEnded", map)
  }

  private fun emitNetworkStatus(available: Boolean) {
    val map = Arguments.createMap().apply {
      putBoolean("available", available)
    }
    emit("onNetworkStatusChanged", map)
  }

  private fun emitError(error: String) {
    val map = Arguments.createMap().apply {
      putString("error", error)
    }
    emit("onError", map)
  }

  private fun emit(eventName: String, params: WritableMap) {
    emitter?.emit(eventName, params)
  }
}
