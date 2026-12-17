package com.vcallapp.vcall

import org.json.JSONObject

enum class SignalType {
  JOIN,
  JOIN_ACK,
  CALL_REQUEST,
  CALL_ACCEPT,
  CALL_REJECT,
  CALL_END,
  SDP_OFFER,
  SDP_ANSWER,
  ICE_CANDIDATE,
  PING,
  PONG
}

data class SignalMessage(
  val type: SignalType,
  val roomId: String? = null,
  val deviceName: String? = null,
  val accepted: Boolean = true,
  val reason: String? = null,
  val sdp: String? = null,
  val sdpMid: String? = null,
  val sdpMLineIndex: Int = 0,
  val candidate: String? = null
) {
  fun toJsonString(): String {
    val obj = JSONObject()
    obj.put("type", type.name)
    roomId?.let { obj.put("roomId", it) }
    deviceName?.let { obj.put("deviceName", it) }
    if (type == SignalType.JOIN_ACK) {
      obj.put("accepted", accepted)
    }
    reason?.let { obj.put("reason", it) }
    sdp?.let { obj.put("sdp", it) }
    sdpMid?.let { obj.put("sdpMid", it) }
    if (type == SignalType.ICE_CANDIDATE) {
      obj.put("sdpMLineIndex", sdpMLineIndex)
    }
    candidate?.let { obj.put("candidate", it) }
    return obj.toString()
  }

  companion object {
    fun fromJsonString(raw: String): SignalMessage? {
      return try {
        val obj = JSONObject(raw)
        val type = SignalType.valueOf(obj.getString("type"))
        SignalMessage(
          type = type,
          roomId = obj.optString("roomId", "").ifEmpty { null },
          deviceName = obj.optString("deviceName", "").ifEmpty { null },
          accepted = obj.optBoolean("accepted", true),
          reason = obj.optString("reason", "").ifEmpty { null },
          sdp = obj.optString("sdp", "").ifEmpty { null },
          sdpMid = obj.optString("sdpMid", "").ifEmpty { null },
          sdpMLineIndex = obj.optInt("sdpMLineIndex", 0),
          candidate = obj.optString("candidate", "").ifEmpty { null }
        )
      } catch (_: Exception) {
        null
      }
    }
  }
}
