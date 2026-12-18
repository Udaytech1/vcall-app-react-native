package com.vcallapp.vcall

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraEnumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RendererCommon
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule
import java.util.Collections

class WebRtcManager(
  context: Context,
  private val listener: Listener
) {
  interface Listener {
    fun onLocalSdpCreated(type: SessionDescription.Type, sdp: String)
    fun onLocalIceCandidate(candidate: IceCandidate)
    fun onIceConnectionStateChanged(state: PeerConnection.IceConnectionState)
    fun onAudioInterruption(interrupted: Boolean)
    fun onMediaStateChanged(isMicMuted: Boolean, isCameraEnabled: Boolean, isFrontCamera: Boolean)
    fun onWebRtcError(error: String)
  }

  companion object {
    private const val TAG = "WebRtcManager"
    private const val VIDEO_WIDTH = 1280
    private const val VIDEO_HEIGHT = 720
    private const val VIDEO_FPS = 30
  }

  private val appContext = context.applicationContext
  private val mainHandler = Handler(Looper.getMainLooper())
  private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val mediaLock = Any()

  private var eglBase: EglBase? = null
  private var peerConnectionFactory: PeerConnectionFactory? = null
  private var audioDeviceModule: JavaAudioDeviceModule? = null

  private var surfaceTextureHelper: SurfaceTextureHelper? = null
  private var videoCapturer: CameraVideoCapturer? = null
  private var videoSource: VideoSource? = null
  private var audioSource: AudioSource? = null
  private var localVideoTrack: VideoTrack? = null
  private var localAudioTrack: AudioTrack? = null
  private var remoteVideoTrack: VideoTrack? = null

  private val iceLock = Any()
  private var peerConnection: PeerConnection? = null
  private val pendingRemoteIceCandidates = mutableListOf<IceCandidate>()
  private var isRemoteDescriptionSet = false

  private val initializedRenderers = Collections.newSetFromMap(java.util.WeakHashMap<SurfaceViewRenderer, Boolean>())
  private var localRenderer: SurfaceViewRenderer? = null
  private var remoteRenderer: SurfaceViewRenderer? = null

  var isMicMuted: Boolean = false
    private set
  var isCameraEnabled: Boolean = true
    private set
  var isFrontCamera: Boolean = true
    private set

  private var wasCapturingBeforePause = false
  private var previousAudioMode: Int = AudioManager.MODE_NORMAL
  private var audioFocusRequest: AudioFocusRequest? = null
  private var mutedByAudioFocus = false

  private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    when (focusChange) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
        if (!isMicMuted) {
          mutedByAudioFocus = true
          localAudioTrack?.setEnabled(false)
        }
        listener.onAudioInterruption(true)
      }
      AudioManager.AUDIOFOCUS_GAIN -> {
        if (mutedByAudioFocus) {
          mutedByAudioFocus = false
          localAudioTrack?.setEnabled(!isMicMuted)
        }
        listener.onAudioInterruption(false)
      }
    }
  }

  private fun ensureInitialized() {
    if (peerConnectionFactory != null) return

    val egl = EglBase.create()
    eglBase = egl

    val initOptions = PeerConnectionFactory.InitializationOptions.builder(appContext)
      .createInitializationOptions()
    PeerConnectionFactory.initialize(initOptions)

    val adm = JavaAudioDeviceModule.builder(appContext)
      .setUseHardwareAcousticEchoCanceler(true)
      .setUseHardwareNoiseSuppressor(true)
      .createAudioDeviceModule()
    audioDeviceModule = adm

    val encoderFactory = DefaultVideoEncoderFactory(egl.eglBaseContext, true, true)
    val decoderFactory = DefaultVideoDecoderFactory(egl.eglBaseContext)

    peerConnectionFactory = PeerConnectionFactory.builder()
      .setAudioDeviceModule(adm)
      .setVideoEncoderFactory(encoderFactory)
      .setVideoDecoderFactory(decoderFactory)
      .createPeerConnectionFactory()
  }

  fun attachRenderer(renderer: SurfaceViewRenderer, isLocal: Boolean) {
    ensureInitialized()
    mainHandler.post {
      val eglContext = eglBase?.eglBaseContext ?: return@post
      if (!initializedRenderers.contains(renderer)) {
        renderer.init(eglContext, null)
        renderer.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
        renderer.setEnableHardwareScaler(true)
        initializedRenderers.add(renderer)
      }

      synchronized(mediaLock) {
        if (isLocal) {
          localRenderer = renderer
          renderer.setMirror(isFrontCamera)
          renderer.setZOrderMediaOverlay(true)
          localVideoTrack?.addSink(renderer)
        } else {
          remoteRenderer = renderer
          renderer.setMirror(false)
          remoteVideoTrack?.addSink(renderer)
        }
      }
    }
  }

  fun detachRenderer(renderer: SurfaceViewRenderer, isLocal: Boolean) {
    mainHandler.post {
      try {
        synchronized(mediaLock) {
          if (isLocal) {
            localVideoTrack?.removeSink(renderer)
            if (localRenderer === renderer) localRenderer = null
          } else {
            remoteVideoTrack?.removeSink(renderer)
            if (remoteRenderer === renderer) remoteRenderer = null
          }
        }
        if (initializedRenderers.remove(renderer)) {
          renderer.release()
        }
      } catch (_: Exception) {
      }
    }
  }

  fun startLocalMedia(): Boolean {
    ensureInitialized()
    val factory = peerConnectionFactory ?: return false
    val egl = eglBase ?: return false

    if (localVideoTrack != null && localAudioTrack != null) {
      return true
    }

    configureAudioForCall()

    // Audio
    val audioConstraints = MediaConstraints().apply {
      mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
    }
    val aSource = factory.createAudioSource(audioConstraints)
    audioSource = aSource
    val aTrack = factory.createAudioTrack("VCALL_AUDIO", aSource).apply {
      setEnabled(!isMicMuted)
    }
    localAudioTrack = aTrack

    // Video
    val capturer = createCameraCapturer(preferFront = isFrontCamera)
    if (capturer == null) {
      listener.onWebRtcError("No camera found on device")
      return false
    }
    videoCapturer = capturer

    val texHelper = SurfaceTextureHelper.create("VCallCaptureThread", egl.eglBaseContext)
    surfaceTextureHelper = texHelper

    val vSource = factory.createVideoSource(capturer.isScreencast)
    videoSource = vSource
    capturer.initialize(texHelper, appContext, vSource.capturerObserver)

    try {
      capturer.startCapture(VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_FPS)
      wasCapturingBeforePause = true
    } catch (e: Exception) {
      listener.onWebRtcError("Failed to start camera: ${e.message}")
      return false
    }

    val vTrack = factory.createVideoTrack("VCALL_VIDEO", vSource).apply {
      setEnabled(isCameraEnabled)
    }
    localVideoTrack = vTrack

    mainHandler.post {
      localRenderer?.let {
        it.setMirror(isFrontCamera)
        vTrack.addSink(it)
      }
    }

    emitMediaState()
    return true
  }

  private fun createCameraCapturer(preferFront: Boolean): CameraVideoCapturer? {
    val enumerator: CameraEnumerator = if (Camera2Enumerator.isSupported(appContext)) {
      Camera2Enumerator(appContext)
    } else {
      Camera1Enumerator(false)
    }

    val deviceNames = enumerator.deviceNames
    val preferred = deviceNames.firstOrNull {
      if (preferFront) enumerator.isFrontFacing(it) else enumerator.isBackFacing(it)
    }
    if (preferred != null) {
      isFrontCamera = enumerator.isFrontFacing(preferred)
      enumerator.createCapturer(preferred, null)?.let { return it }
    }

    for (name in deviceNames) {
      enumerator.createCapturer(name, null)?.let {
        isFrontCamera = enumerator.isFrontFacing(name)
        return it
      }
    }
    return null
  }

  fun createPeerConnection(): Boolean {
    ensureInitialized()
    val factory = peerConnectionFactory ?: return false

    if (peerConnection != null) {
      closePeerConnectionOnly()
    }

    // Empty ICE server list: local host candidates only, no STUN/TURN required
    val rtcConfig = PeerConnection.RTCConfiguration(emptyList()).apply {
      sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
      continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_ONCE
    }

    synchronized(iceLock) {
      isRemoteDescriptionSet = false
      pendingRemoteIceCandidates.clear()
    }

    val pc = factory.createPeerConnection(rtcConfig, object : PeerConnection.Observer {
      override fun onSignalingChange(newState: PeerConnection.SignalingState) {}

      override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState) {
        Log.d(TAG, "ICE connection state: $newState")
        listener.onIceConnectionStateChanged(newState)
      }

      override fun onIceConnectionReceivingChange(receiving: Boolean) {}

      override fun onIceGatheringChange(newState: PeerConnection.IceGatheringState) {}

      override fun onIceCandidate(candidate: IceCandidate) {
        listener.onLocalIceCandidate(candidate)
      }

      override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) {}

      override fun onAddStream(stream: MediaStream) {}

      override fun onRemoveStream(stream: MediaStream) {}

      override fun onDataChannel(dataChannel: DataChannel) {}

      override fun onRenegotiationNeeded() {}

      override fun onAddTrack(receiver: RtpReceiver, mediaStreams: Array<out MediaStream>) {
        val track = receiver.track()
        if (track is VideoTrack) {
          synchronized(mediaLock) {
            remoteVideoTrack = track
            track.setEnabled(true)
          }
          mainHandler.post {
            synchronized(mediaLock) {
              if (remoteVideoTrack === track) {
                remoteRenderer?.let { track.addSink(it) }
              }
            }
          }
        }
      }
    })

    if (pc == null) {
      listener.onWebRtcError("Failed to create PeerConnection")
      return false
    }

    peerConnection = pc
    val streamIds = listOf("VCALL_STREAM")
    localAudioTrack?.let { pc.addTrack(it, streamIds) }
    localVideoTrack?.let { pc.addTrack(it, streamIds) }
    return true
  }

  fun createOffer() {
    val pc = peerConnection ?: return
    val constraints = MediaConstraints().apply {
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
    }
    pc.createOffer(object : SimpleSdpObserver("createOffer") {
      override fun onCreateSuccess(desc: SessionDescription) {
        pc.setLocalDescription(object : SimpleSdpObserver("setLocalOffer") {
          override fun onSetSuccess() {
            listener.onLocalSdpCreated(desc.type, desc.description)
          }
        }, desc)
      }
    }, constraints)
  }

  fun createAnswer() {
    val pc = peerConnection ?: return
    val constraints = MediaConstraints().apply {
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
    }
    pc.createAnswer(object : SimpleSdpObserver("createAnswer") {
      override fun onCreateSuccess(desc: SessionDescription) {
        pc.setLocalDescription(object : SimpleSdpObserver("setLocalAnswer") {
          override fun onSetSuccess() {
            listener.onLocalSdpCreated(desc.type, desc.description)
          }
        }, desc)
      }
    }, constraints)
  }

  fun setRemoteSdp(type: SessionDescription.Type, sdp: String, onComplete: (() -> Unit)? = null) {
    val pc = peerConnection ?: return
    val desc = SessionDescription(type, sdp)
    pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteDescription") {
      override fun onSetSuccess() {
        synchronized(iceLock) {
          isRemoteDescriptionSet = true
          drainPendingIceCandidates()
        }
        onComplete?.invoke()
      }
    }, desc)
  }

  fun addIceCandidate(sdpMid: String?, sdpMLineIndex: Int, candidateStr: String) {
    val candidate = IceCandidate(sdpMid, sdpMLineIndex, candidateStr)
    synchronized(iceLock) {
      val pc = peerConnection
      if (pc != null && isRemoteDescriptionSet) {
        pc.addIceCandidate(candidate)
      } else {
        pendingRemoteIceCandidates.add(candidate)
      }
    }
  }

  private fun drainPendingIceCandidates() {
    val pc = peerConnection ?: return
    val iterator = pendingRemoteIceCandidates.iterator()
    while (iterator.hasNext()) {
      pc.addIceCandidate(iterator.next())
      iterator.remove()
    }
  }

  fun switchCamera() {
    val capturer = videoCapturer ?: return
    capturer.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
      override fun onCameraSwitchDone(isFront: Boolean) {
        isFrontCamera = isFront
        mainHandler.post {
          localRenderer?.setMirror(isFront)
        }
        emitMediaState()
      }

      override fun onCameraSwitchError(errorDescription: String) {
        listener.onWebRtcError("Camera switch error: $errorDescription")
      }
    })
  }

  fun toggleMicrophone(): Boolean {
    isMicMuted = !isMicMuted
    localAudioTrack?.setEnabled(!isMicMuted && !mutedByAudioFocus)
    emitMediaState()
    return isMicMuted
  }

  fun toggleCamera(): Boolean {
    isCameraEnabled = !isCameraEnabled
    localVideoTrack?.setEnabled(isCameraEnabled)
    emitMediaState()
    return isCameraEnabled
  }

  fun onAppPause() {
    val capturer = videoCapturer ?: return
    if (wasCapturingBeforePause) {
      try {
        capturer.stopCapture()
      } catch (_: Exception) {
      }
    }
  }

  fun onAppResume() {
    val capturer = videoCapturer ?: return
    if (wasCapturingBeforePause && isCameraEnabled) {
      try {
        capturer.startCapture(VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_FPS)
      } catch (_: Exception) {
      }
    }
  }

  private fun emitMediaState() {
    listener.onMediaStateChanged(isMicMuted, isCameraEnabled, isFrontCamera)
  }

  @Suppress("DEPRECATION")
  private fun configureAudioForCall() {
    try {
      previousAudioMode = audioManager.mode
      audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
      audioManager.isSpeakerphoneOn = true

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
              .build()
          )
          .setOnAudioFocusChangeListener(audioFocusChangeListener)
          .build()
        audioFocusRequest = req
        audioManager.requestAudioFocus(req)
      } else {
        audioManager.requestAudioFocus(
          audioFocusChangeListener,
          AudioManager.STREAM_VOICE_CALL,
          AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        )
      }
    } catch (_: Exception) {
    }
  }

  @Suppress("DEPRECATION")
  private fun restoreAudioAfterCall() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        audioFocusRequest = null
      } else {
        audioManager.abandonAudioFocus(audioFocusChangeListener)
      }
      audioManager.isSpeakerphoneOn = false
      audioManager.mode = previousAudioMode
      mutedByAudioFocus = false
    } catch (_: Exception) {
    }
  }

  private fun closePeerConnectionOnly() {
    synchronized(mediaLock) {
      val rTrack = remoteVideoTrack
      val rRend = remoteRenderer
      remoteVideoTrack = null
      try {
        if (rTrack != null && rRend != null) {
          rTrack.removeSink(rRend)
        }
      } catch (_: Exception) {
      }
    }
    try {
      peerConnection?.close()
      peerConnection?.dispose()
    } catch (_: Exception) {
    }
    peerConnection = null
    synchronized(iceLock) {
      isRemoteDescriptionSet = false
      pendingRemoteIceCandidates.clear()
    }
  }

  fun disposeCall() {
    closePeerConnectionOnly()

    val lTrack: VideoTrack?
    synchronized(mediaLock) {
      lTrack = localVideoTrack
      val lRend = localRenderer
      localVideoTrack = null
      try {
        if (lTrack != null && lRend != null) {
          lTrack.removeSink(lRend)
        }
      } catch (_: Exception) {
      }
    }

    try {
      wasCapturingBeforePause = false
      videoCapturer?.stopCapture()
    } catch (_: Exception) {
    }
    try {
      videoCapturer?.dispose()
    } catch (_: Exception) {
    }
    videoCapturer = null

    try {
      lTrack?.dispose()
      localAudioTrack?.dispose()
      videoSource?.dispose()
      audioSource?.dispose()
      surfaceTextureHelper?.dispose()
    } catch (_: Exception) {
    }
    localAudioTrack = null
    videoSource = null
    audioSource = null
    surfaceTextureHelper = null

    isMicMuted = false
    isCameraEnabled = true
    restoreAudioAfterCall()
  }

  fun releaseAll() {
    disposeCall()
    try {
      audioDeviceModule?.release()
      peerConnectionFactory?.dispose()
      eglBase?.release()
    } catch (_: Exception) {
    }
    audioDeviceModule = null
    peerConnectionFactory = null
    eglBase = null
  }

  private open inner class SimpleSdpObserver(private val label: String) : SdpObserver {
    override fun onCreateSuccess(desc: SessionDescription) {}
    override fun onSetSuccess() {}
    override fun onCreateFailure(error: String) {
      Log.w(TAG, "$label create failure: $error")
      listener.onWebRtcError("$label failed: $error")
    }
    override fun onSetFailure(error: String) {
      Log.w(TAG, "$label set failure: $error")
      listener.onWebRtcError("$label failed: $error")
    }
  }
}
