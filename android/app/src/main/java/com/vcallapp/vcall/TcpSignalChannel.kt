package com.vcallapp.vcall

import android.util.Log
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.Socket
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Shared newline-delimited JSON TCP channel with PING/PONG heartbeat monitoring.
 */
class TcpSignalChannel(
  private val tag: String,
  private val onMessage: (SignalMessage) -> Unit,
  private val onDisconnected: (reason: String) -> Unit
) {
  companion object {
    private const val HEARTBEAT_INTERVAL_MS = 3000L
    private const val HEARTBEAT_TIMEOUT_MS = 9500L
  }

  private val active = AtomicBoolean(false)
  private val writeLock = Any()
  private val lastActivityMs = AtomicLong(0L)

  private var socket: Socket? = null
  private var writer: BufferedWriter? = null
  private var readerExecutor: ExecutorService? = null
  private var heartbeatScheduler: ScheduledExecutorService? = null

  fun attach(newSocket: Socket) {
    close(notify = false, reason = "Replaced")

    synchronized(writeLock) {
      socket = newSocket
      writer = BufferedWriter(OutputStreamWriter(newSocket.getOutputStream(), Charsets.UTF_8))
    }
    active.set(true)
    lastActivityMs.set(System.currentTimeMillis())

    startHeartbeat(newSocket)

    val executor = Executors.newSingleThreadExecutor()
    readerExecutor = executor
    executor.execute { readLoop(newSocket) }
  }

  fun send(message: SignalMessage): Boolean {
    if (!active.get()) return false
    val payload = message.toJsonString()
    return try {
      synchronized(writeLock) {
        val out = writer ?: return false
        out.write(payload)
        out.newLine()
        out.flush()
      }
      true
    } catch (e: Exception) {
      Log.w(tag, "Send failed: ${e.message}")
      close(notify = true, reason = "Connection lost")
      false
    }
  }

  fun isConnected(): Boolean = active.get() && socket?.isConnected == true && socket?.isClosed == false

  fun close(notify: Boolean, reason: String) {
    heartbeatScheduler?.shutdownNow()
    heartbeatScheduler = null

    val wasActive = active.getAndSet(false)
    synchronized(writeLock) {
      try {
        writer?.close()
      } catch (_: Exception) {
      }
      try {
        socket?.close()
      } catch (_: Exception) {
      }
      writer = null
      socket = null
    }

    readerExecutor?.shutdownNow()
    readerExecutor = null

    if (notify && wasActive) {
      onDisconnected(reason)
    }
  }

  private fun readLoop(sock: Socket) {
    try {
      val reader = BufferedReader(InputStreamReader(sock.getInputStream(), Charsets.UTF_8))
      while (active.get() && !sock.isClosed) {
        val line = reader.readLine() ?: break
        lastActivityMs.set(System.currentTimeMillis())
        val msg = SignalMessage.fromJsonString(line) ?: continue
        when (msg.type) {
          SignalType.PING -> send(SignalMessage(SignalType.PONG))
          SignalType.PONG -> {}
          else -> onMessage(msg)
        }
      }
    } catch (e: Exception) {
      if (active.get() && socket === sock) {
        Log.w(tag, "Read error: ${e.message}")
      }
    } finally {
      if (socket === sock) {
        close(notify = true, reason = "Peer disconnected")
      }
    }
  }

  private fun startHeartbeat(sock: Socket) {
    heartbeatScheduler?.shutdownNow()
    val scheduler = Executors.newSingleThreadScheduledExecutor()
    heartbeatScheduler = scheduler
    scheduler.scheduleAtFixedRate({
      if (!active.get() || sock.isClosed || socket !== sock) return@scheduleAtFixedRate

      val elapsed = System.currentTimeMillis() - lastActivityMs.get()
      if (elapsed > HEARTBEAT_TIMEOUT_MS) {
        Log.w(tag, "Heartbeat timed out after ${elapsed}ms")
        close(notify = true, reason = "Connection timed out")
        return@scheduleAtFixedRate
      }
      send(SignalMessage(SignalType.PING))
    }, HEARTBEAT_INTERVAL_MS, HEARTBEAT_INTERVAL_MS, TimeUnit.MILLISECONDS)
  }
}
