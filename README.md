# VCallApp — Local Peer-to-Peer Video Calling (Android)

A React Native (TypeScript) + Native Android (Kotlin) peer-to-peer video and audio calling application that operates **entirely over a local Wi-Fi network or mobile hotspot**, with **no cloud backend, no Firebase/Supabase, and no external STUN/TURN/signaling server**.

---

## 1. Setup & Build Instructions

### Prerequisites
- **Node.js** `>= 22.11.0` (or `>= 20.x`)
- **JDK** 17 or 20
- **Android SDK** (compileSdk 37, minSdk 24)
- **Two physical Android devices** on the same Wi-Fi network or mobile hotspot (recommended for camera/audio/NSD testing)

### Install & Run
```bash
# 1. Install JS dependencies
npm install

# 2. Run on a connected Android device
npx react-native run-android

# 3. Build a standalone Debug or Release APK for testing
cd android && ./gradlew assembleDebug
# Debug APK: android/app/build/outputs/apk/debug/app-debug.apk

cd android && ./gradlew assembleRelease
# Release APK: android/app/build/outputs/apk/release/app-release.apk
```

---

## 2. Architecture & Signaling Flow

### High-Level Architecture
- **React Native UI (TypeScript)** (using `@/*` path aliases via `babel-plugin-module-resolver`):
  - `App.tsx`: Top-level shell rendering `HostPanel`, `ClientPanel`, `VideoCallView`, and `IncomingCallModal`.
  - `src/hooks/useVCall.ts`: `useReducer` state machine, native event subscriptions, `AppState` permission refresh, and `BackHandler` confirmation during active calls.
  - `src/components/HostPanel.tsx` & `src/components/ClientPanel.tsx`: Host server details/controls, NSD discovery list, and inline-validated manual IP/Port connection form.
  - `src/components/VideoCallView.tsx`: Full-screen remote video + PiP local video + live call timer + mute/camera/switch-camera/reconnect/end controls.
  - `src/components/IncomingCallModal.tsx`: Host incoming call Accept/Reject modal.
  - `src/components/ui/`: Reusable core UI primitives (`Button`, `Card`, `Input`, `StatusBadge`) backed by `src/theme/colors.ts` and `src/constants/config.ts`.
  - `src/native/VCallBridge.ts`: Strongly typed `VCallEventMap`, `NativeEventEmitter` wrapper, and `VCallVideoView` native component.
- **Native Android (Kotlin)** (`android/app/src/main/java/com/vcallapp/vcall/`):
  - `VCallCoordinator.kt`: Central state machine orchestrating signaling, NSD, WebRTC, and network callbacks.
  - `TcpSignalChannel.kt`: Shared newline-delimited JSON TCP framing with 3s `PING`/`PONG` heartbeat and 9.5s timeout.
  - `LocalSignalingServer.kt`: Host TCP `ServerSocket` (default port `8765`, fallback to ephemeral) backed by `TcpSignalChannel`.
  - `LocalSignalingClient.kt`: Client TCP `Socket` with 5s connect timeout and reconnect support backed by `TcpSignalChannel`.
  - `NsdDiscoveryManager.kt`: Android `NsdManager` (`_vcall._tcp.`) with `WifiManager.MulticastLock` and sequential `resolveService` queue.
  - `WebRtcManager.kt`: `PeerConnectionFactory`, `EglBase`, `Camera2Enumerator` (with `Camera1Enumerator` fallback), `JavaAudioDeviceModule` (hardware AEC/NS), `SurfaceViewRenderer`, and empty `iceServers` (local host ICE candidates only).
  - `VCallModule.kt` & `VCallVideoViewManager.kt`: React Native NativeModule + `SimpleViewManager<SurfaceViewRenderer>`.

### Signaling & Call Flow

```mermaid
sequenceDiagram
    participant H as Host (Device A)
    participant NSD as Android NSD (_vcall._tcp.)
    participant C as Client (Device B)

    H->>H: startLocalServer() -> Room ID + IP:Port
    H->>NSD: registerService("VCall-<roomId>", port)
    C->>NSD: startDiscovery()
    NSD-->>C: onHostDiscovered(roomId, ip, port)
    C->>H: TCP connect(ip, port) + JOIN(roomId)
    H-->>C: JOIN_ACK(accepted: true)
    C->>H: startVideoCall() -> CALL_REQUEST
    H->>H: Show IncomingCallModal
    H->>C: acceptCall() -> CALL_ACCEPT
    C->>H: SDP_OFFER
    H->>C: SDP_ANSWER
    C<<->>H: ICE_CANDIDATE (local host candidates)
    C<<->>H: Direct WebRTC Audio/Video RTP Streams
    Note over C,H: Either device can send CALL_END to terminate
```

---

## 3. Dependencies Used

### JavaScript / React Native
- `react` (`19.3.0`) & `react-native` (`0.89.1`)
- `react-native-safe-area-context` (`^5.5.2`)
- `babel-plugin-module-resolver` (devDependency for `@/*` path aliases)

### Native Android (Kotlin / Gradle)
- `io.github.webrtc-sdk:android:125.6422.06.1` — Official prebuilt Android WebRTC SDK (PeerConnection, Camera2 capturer, JavaAudioDeviceModule, SurfaceViewRenderer).
- Android Framework APIs: `android.net.nsd.NsdManager`, `android.net.ConnectivityManager`, `android.media.AudioManager`, `java.net.ServerSocket` / `java.net.Socket`, `org.json.JSONObject`.

---

## 4. Connection Handling & Lifecycle Management

1. **Unexpected Disconnections & Heartbeat**:
   - Both `LocalSignalingServer` and `LocalSignalingClient` exchange `PING`/`PONG` messages every 3 seconds with a 9.5-second timeout to detect silent Wi-Fi drops where TCP FIN is not received.
2. **Network Loss & Reconnection**:
   - `ConnectivityManager.NetworkCallback` monitors Wi-Fi availability. When Wi-Fi drops, the UI transitions to `reconnecting`; when Wi-Fi returns on the Client, `LocalSignalingClient` automatically attempts reconnection (and a manual **Retry / Reconnect** button is also exposed).
3. **App Background / Foreground Transitions**:
   - `VCallModule` implements `LifecycleEventListener`: `onHostPause()` stops camera capture cleanly without tearing down the call, and `onHostResume()` restarts capture if the camera is enabled.
   - `AppState` in `src/hooks/useVCall.ts` re-checks Camera/Microphone permissions when returning from Android Settings, and `BackHandler` prompts confirmation before ending an active call.
4. **Permissions Handling**:
   - `src/utils/permissions.ts` handles `granted`, `denied` (re-requestable), and `never_ask_again` (prompts to open Android App Settings via `Linking.openSettings()`).
5. **Audio Interruptions**:
   - `WebRtcManager` configures `AudioManager.MODE_IN_COMMUNICATION` with speakerphone enabled and requests `AUDIOFOCUS_GAIN_TRANSIENT`. If another app or GSM call takes audio focus, the local microphone track is muted and `onAudioInterruption` notifies the UI; focus restoration unmutes automatically.
6. **Resource Release & Leak Prevention**:
   - `endCall()` / `disposeCall()` stops and disposes `CameraVideoCapturer`, `VideoTrack`, `AudioTrack`, `SurfaceTextureHelper`, `PeerConnection`, and abandons audio focus.
   - `VCallVideoViewManager.onDropViewInstance()` detaches and releases each `SurfaceViewRenderer`.
   - `src/hooks/useVCall.ts` registers native listeners in a single `useEffect` and removes all subscriptions + calls `releaseResources()` on unmount.

---

## 5. Known Limitations & Architectural Decisions

- **TCP Newline-Delimited JSON vs. WebSocket**: Used pure Kotlin `ServerSocket`/`Socket` with newline-delimited JSON instead of adding a third-party WebSocket server library. This avoids extra dependencies and handshake overhead while keeping signaling trivial to debug.
- **Local Host ICE Candidates Only**: `PeerConnection.RTCConfiguration` uses an empty `iceServers` list (no STUN/TURN). Both devices must be on the same L2/L3 local subnet without AP/client isolation (some public/corporate Wi-Fi networks block peer-to-peer traffic).
- **Android NSD on Mobile Hotspots**: Some Android OEMs restrict mDNS multicast over mobile hotspot interfaces (`ap0`/`wlan1`). If NSD discovery does not list the Host on a hotspot, use the **manual IP & Port entry** displayed on the Host screen.
- **Single Active Call**: The Host signaling server supports one active client session at a time (a new connection replaces a stale socket).
