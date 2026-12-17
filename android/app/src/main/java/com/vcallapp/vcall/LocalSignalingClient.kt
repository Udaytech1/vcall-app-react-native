package com.vcallapp.vcall

import android.util.Log
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.Executors

class LocalSignalingClient(
  private val listener: Listener
) {
  interface Listener {
    fun onConnected(ip: String, port: Int)
    fun onMessageReceived(message: SignalMessage)
    fun onDisconnected(reason: String)
    fun onConnectionFailed(error: String)
  }

  companion object {
    private const val TAG = "LocalSignalingClient"
    private const val CONNECT_TIMEOUT_MS = 5000
  }

  private val connectExecutor = Executors.newSingleThreadExecutor()

  private val channel = TcpSignalChannel(
    tag = TAG,
    onMessage = { listener.onMessageReceived(it) },
    onDisconnected = { listener.onDisconnected(it) }
  )

  fun connect(ip: String, port: Int) {
    channel.close(notify = false, reason = "Reconnecting")

    connectExecutor.execute {
      try {
        val sock = Socket()
        sock.tcpNoDelay = true
        sock.connect(InetSocketAddress(ip, port), CONNECT_TIMEOUT_MS)
        channel.attach(sock)
        listener.onConnected(ip, port)
      } catch (e: Exception) {
        Log.w(TAG, "Connect failed to $ip:$port -> ${e.message}")
        channel.close(notify = false, reason = "Connect failed")
        listener.onConnectionFailed(e.message ?: "Unable to connect to $ip:$port")
      }
    }
  }

  fun send(message: SignalMessage): Boolean = channel.send(message)

  fun isConnected(): Boolean = channel.isConnected()

  fun disconnect() {
    channel.close(notify = false, reason = "Disconnected by user")
  }
}
