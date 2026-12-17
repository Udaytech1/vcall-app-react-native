package com.vcallapp.vcall

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import org.webrtc.SurfaceViewRenderer
import java.util.WeakHashMap

class VCallVideoViewManager : SimpleViewManager<SurfaceViewRenderer>() {
  private val streamTypes = WeakHashMap<SurfaceViewRenderer, String>()

  override fun getName(): String = "VCallVideoView"

  override fun createViewInstance(reactContext: ThemedReactContext): SurfaceViewRenderer {
    return SurfaceViewRenderer(reactContext)
  }

  @ReactProp(name = "streamType")
  fun setStreamType(view: SurfaceViewRenderer, streamType: String?) {
    val type = streamType ?: "local"
    val previous = streamTypes[view]
    val manager = VCallCoordinator.getInstance(view.context).webRtcManager

    if (previous != null && previous != type) {
      manager.detachRenderer(view, previous == "local")
    }
    streamTypes[view] = type
    manager.attachRenderer(view, type == "local")
  }

  override fun onDropViewInstance(view: SurfaceViewRenderer) {
    super.onDropViewInstance(view)
    val type = streamTypes.remove(view) ?: "local"
    VCallCoordinator.getInstance(view.context).webRtcManager.detachRenderer(view, type == "local")
  }
}
