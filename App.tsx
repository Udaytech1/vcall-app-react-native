import React from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ClientPanel } from './src/components/ClientPanel';
import { HostPanel } from './src/components/HostPanel';
import { IncomingCallModal } from './src/components/IncomingCallModal';
import { VideoCallView } from './src/components/VideoCallView';
import { useVCall } from './src/hooks/useVCall';
import { VCallBridge } from './src/native/VCallBridge';
import { openAppSettings } from './src/utils/permissions';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <VCallHome />
    </SafeAreaProvider>
  );
}

function VCallHome() {
  const vcall = useVCall();

  if (vcall.isInCallView) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <VideoCallView
          connectionState={vcall.connectionState}
          statusMessage={vcall.statusMessage}
          iceState={vcall.iceState}
          roomId={vcall.activeRoomId}
          mediaState={vcall.mediaState}
          audioInterrupted={vcall.audioInterrupted}
          onToggleMic={() => VCallBridge.toggleMicrophone()}
          onToggleCamera={() => VCallBridge.toggleCamera()}
          onSwitchCamera={() => VCallBridge.switchCamera()}
          onEndCall={() => VCallBridge.endCall()}
          onReconnect={vcall.mode === 'client' ? () => VCallBridge.reconnect() : undefined}
        />
      </SafeAreaView>
    );
  }

  const isPermissionBlocked =
    vcall.permissions.camera === 'blocked' || vcall.permissions.microphone === 'blocked';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>VCall Local P2P</Text>
        <Text style={styles.subtitle}>
          Direct Wi-Fi / Hotspot Video Calling • WebRTC + Kotlin
        </Text>

        {!vcall.permissions.granted && (
          <View style={styles.permissionBanner}>
            <Text style={styles.bannerTitle}>Permissions Needed</Text>
            <Text style={styles.bannerText}>
              Camera and Microphone permissions are required to place or answer video calls.
            </Text>
            <View style={styles.bannerActions}>
              <TouchableOpacity style={styles.smallBtn} onPress={vcall.ensurePermissions}>
                <Text style={styles.smallBtnText}>Grant Permissions</Text>
              </TouchableOpacity>
              {isPermissionBlocked && (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.secondaryBtn]}
                  onPress={() => openAppSettings()}>
                  <Text style={styles.smallBtnText}>Open Settings</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        <View style={styles.statusCard}>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>State:</Text>
            <Text style={styles.statusValue}>{vcall.connectionState.toUpperCase()}</Text>
          </View>
          <Text style={styles.statusDetail}>{vcall.statusMessage}</Text>
          {!vcall.networkAvailable && (
            <Text style={styles.networkWarn}>Wi-Fi network unavailable</Text>
          )}
        </View>

        <View style={styles.modeTabs}>
          <TouchableOpacity
            style={[styles.tab, vcall.mode === 'host' && styles.tabActive]}
            onPress={() => vcall.switchMode('host')}>
            <Text style={[styles.tabText, vcall.mode === 'host' && styles.tabTextActive]}>
              Host (Server)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, vcall.mode === 'client' && styles.tabActive]}
            onPress={() => vcall.switchMode('client')}>
            <Text style={[styles.tabText, vcall.mode === 'client' && styles.tabTextActive]}>
              Client (User)
            </Text>
          </TouchableOpacity>
        </View>

        {vcall.mode === 'host' ? (
          <HostPanel
            serverInfo={vcall.serverInfo}
            peerName={vcall.peerName}
            onStartServer={vcall.startServer}
            onStopServer={vcall.stopServer}
          />
        ) : (
          <ClientPanel
            connectionState={vcall.connectionState}
            isDiscovering={vcall.isDiscovering}
            discoveredHosts={vcall.discoveredHosts}
            manualIp={vcall.manualIp}
            manualPort={vcall.manualPort}
            manualRoomId={vcall.manualRoomId}
            onChangeIp={vcall.setManualIp}
            onChangePort={vcall.setManualPort}
            onChangeRoomId={vcall.setManualRoomId}
            onToggleDiscovery={vcall.toggleDiscovery}
            onConnect={vcall.connectToHost}
            onReconnect={() => VCallBridge.reconnect()}
            onDisconnect={() => VCallBridge.disconnectFromHost()}
            onStartCall={vcall.startCall}
          />
        )}
      </ScrollView>

      <IncomingCallModal
        visible={vcall.incomingCall.visible}
        callerName={vcall.incomingCall.callerName}
        roomId={vcall.incomingCall.roomId}
        onAccept={vcall.acceptCall}
        onReject={vcall.rejectCall}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  scroll: {
    padding: 20,
    paddingBottom: 40,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    marginBottom: 18,
  },
  permissionBanner: {
    backgroundColor: '#3B1D1D',
    borderColor: '#EF4444',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  bannerTitle: {
    color: '#FCA5A5',
    fontWeight: '700',
    fontSize: 14,
  },
  bannerText: {
    color: '#FECACA',
    fontSize: 12,
    marginTop: 4,
    marginBottom: 10,
  },
  bannerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  smallBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  secondaryBtn: {
    backgroundColor: '#334155',
  },
  smallBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  statusCard: {
    backgroundColor: '#111A2E',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 16,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  statusValue: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '800',
  },
  statusDetail: {
    color: '#E2E8F0',
    fontSize: 13,
    marginTop: 4,
  },
  networkWarn: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#111A2E',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  tab: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#2563EB',
  },
  tabText: {
    color: '#94A3B8',
    fontWeight: '700',
    fontSize: 14,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
});

export default App;
