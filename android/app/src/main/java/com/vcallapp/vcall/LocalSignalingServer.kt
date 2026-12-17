package com.vcallapp.vcall

import android.util.Log
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class LocalSignalingServer(
  private val listener: Listener
) {
  interface Listener {
    fun onClientConnected(remoteAddress: String)
    fun onMessageReceived(message: SignalMessage)
    fun onClientDisconnected(reason: String)
    fun onServerError(error: String)
  }

  companion object {
    private const val TAG = "LocalSignalingServer"
    private const val PREFERRED_PORT = 8765
  }

  private val running = AtomicBoolean(false)
  private var serverSocket: ServerSocket? = null
  private val acceptExecutor = Executors.newSingleThreadExecutor()

  private val channel = TcpSignalChannel(
    tag = TAG,
    onMessage = { listener.onMessageReceived(it) },
    onDisconnected = { listener.onClientDisconnected(it) }
  )

  var boundPort: Int = -1
    private set

  fun start(): Int {
    if (running.get() && serverSocket != null && boundPort > 0) {
      return boundPort
    }

    val socket = try {
      ServerSocket(PREFERRED_PORT)
    } catch (_: Exception) {
      ServerSocket(0)
    }
    socket.reuseAddress = true
    serverSocket = socket
    boundPort = socket.localPort
    running.set(true)

    acceptExecutor.execute { acceptLoop(socket) }
    return boundPort
  }

  private fun acceptLoop(server: ServerSocket) {
    while (running.get() && !server.isClosed) {
      try {
        val accepted = server.accept()
        accepted.tcpNoDelay = true
        channel.attach(accepted)
        val remoteIp = accepted.inetAddress?.hostAddress ?: "unknown"
        listener.onClientConnected(remoteIp)
      } catch (e: Exception) {
        if (running.get()) {
          Log.w(TAG, "Accept error: ${e.message}")
          listener.onServerError("Server accept failed: ${e.message}")
        }
        break
      }
    }
  }

  fun send(message: SignalMessage): Boolean = channel.send(message)

  fun hasConnectedClient(): Boolean = channel.isConnected()

  fun stop() {
    running.set(false)
    channel.close(notify = false, reason = "Server stopped")
    try {
      serverSocket?.close()
    } catch (_: Exception) {
    }
    serverSocket = null
    boundPort = -1
  }
}
