import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ConnectionState, MediaState, VCallVideoView } from '../native/VCallBridge';

interface VideoCallViewProps {
  connectionState: ConnectionState;
  statusMessage: string;
  iceState: string;
  roomId: string;
  mediaState: MediaState;
  audioInterrupted: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onEndCall: () => void;
  onReconnect?: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VideoCallView({
  connectionState,
  statusMessage,
  iceState,
  roomId,
  mediaState,
  audioInterrupted,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onEndCall,
  onReconnect,
}: VideoCallViewProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const isMediaConnected = iceState === 'CONNECTED' || iceState === 'COMPLETED';
  const isReconnecting = connectionState === 'reconnecting' || connectionState === 'failed';

  useEffect(() => {
    if (!isMediaConnected) return;
    const interval = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isMediaConnected]);

  return (
    <View style={styles.container}>
      <VCallVideoView streamType="remote" style={styles.remoteVideo} />

      <View style={styles.topBar}>
        <View style={styles.statusPill}>
          <View style={[styles.dot, isReconnecting ? styles.dotWarn : styles.dotLive]} />
          <Text style={styles.statusText}>
            Room {roomId} • {isMediaConnected ? formatDuration(elapsedSeconds) : connectionState.toUpperCase()}
          </Text>
        </View>
        <Text style={styles.subStatus}>
          {audioInterrupted ? 'Audio interrupted by another app' : statusMessage}
          {iceState ? ` (ICE: ${iceState})` : ''}
        </Text>
      </View>

      <View style={styles.localPreviewWrapper}>
        {mediaState.isCameraEnabled ? (
          <VCallVideoView streamType="local" style={styles.localVideo} />
        ) : (
          <View style={[styles.localVideo, styles.cameraOffPlaceholder]}>
            <Text style={styles.cameraOffText}>Camera Off</Text>
          </View>
        )}
      </View>

      <View style={styles.controlsBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={mediaState.isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
          style={[styles.controlBtn, mediaState.isMicMuted && styles.controlBtnActive]}
          onPress={onToggleMic}>
          <Text style={styles.controlText}>
            {mediaState.isMicMuted ? 'Unmute' : 'Mute'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={mediaState.isCameraEnabled ? 'Disable camera' : 'Enable camera'}
          style={[styles.controlBtn, !mediaState.isCameraEnabled && styles.controlBtnActive]}
          onPress={onToggleCamera}>
          <Text style={styles.controlText}>
            {mediaState.isCameraEnabled ? 'Cam Off' : 'Cam On'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Switch camera"
          style={styles.controlBtn}
          onPress={onSwitchCamera}>
          <Text style={styles.controlText}>
            {mediaState.isFrontCamera ? 'Rear' : 'Front'}
          </Text>
        </TouchableOpacity>

        {isReconnecting && onReconnect ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Retry connection"
            style={[styles.controlBtn, styles.reconnectBtn]}
            onPress={onReconnect}>
            <Text style={styles.controlText}>Retry</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="End call"
          style={[styles.controlBtn, styles.endBtn]}
          onPress={onEndCall}>
          <Text style={styles.controlText}>End</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  remoteVideo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topBar: {
    paddingTop: 18,
    paddingHorizontal: 16,
    alignItems: 'flex-start',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  dotLive: {
    backgroundColor: '#22C55E',
  },
  dotWarn: {
    backgroundColor: '#F59E0B',
  },
  statusText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  subStatus: {
    marginTop: 6,
    color: '#E2E8F0',
    fontSize: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  localPreviewWrapper: {
    position: 'absolute',
    right: 16,
    bottom: 112,
    width: 118,
    height: 166,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#38BDF8',
    backgroundColor: '#0F172A',
  },
  localVideo: {
    width: '100%',
    height: '100%',
  },
  cameraOffPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1E293B',
  },
  cameraOffText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  controlsBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  controlBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#334155',
    alignItems: 'center',
  },
  controlBtnActive: {
    backgroundColor: '#F59E0B',
  },
  reconnectBtn: {
    backgroundColor: '#2563EB',
  },
  endBtn: {
    backgroundColor: '#DC2626',
  },
  controlText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
