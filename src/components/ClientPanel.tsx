import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ConnectionState, DiscoveredHost } from '../native/VCallBridge';

interface ClientPanelProps {
  connectionState: ConnectionState;
  isDiscovering: boolean;
  discoveredHosts: DiscoveredHost[];
  manualIp: string;
  manualPort: string;
  manualRoomId: string;
  onChangeIp: (ip: string) => void;
  onChangePort: (port: string) => void;
  onChangeRoomId: (roomId: string) => void;
  onToggleDiscovery: () => void;
  onConnect: (ip: string, port: number, roomId?: string) => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onStartCall: () => void;
}

export function ClientPanel({
  connectionState,
  isDiscovering,
  discoveredHosts,
  manualIp,
  manualPort,
  manualRoomId,
  onChangeIp,
  onChangePort,
  onChangeRoomId,
  onToggleDiscovery,
  onConnect,
  onReconnect,
  onDisconnect,
  onStartCall,
}: ClientPanelProps) {
  const canReconnect =
    (connectionState === 'disconnected' || connectionState === 'failed') && Boolean(manualIp.trim());

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Discover or Connect to Host</Text>

      <TouchableOpacity
        style={[styles.primaryBtn, isDiscovering && styles.warnBtn]}
        onPress={onToggleDiscovery}>
        <Text style={styles.primaryBtnText}>
          {isDiscovering ? 'Stop NSD Discovery' : 'Discover Hosts on Wi-Fi'}
        </Text>
      </TouchableOpacity>

      {discoveredHosts.length > 0 && (
        <View style={styles.hostList}>
          {discoveredHosts.map(host => (
            <TouchableOpacity
              key={host.serviceName}
              style={styles.hostItem}
              onPress={() => onConnect(host.ip, host.port, host.roomId)}>
              <View>
                <Text style={styles.hostRoom}>Room {host.roomId}</Text>
                <Text style={styles.hostAddr}>
                  {host.ip}:{host.port}
                </Text>
              </View>
              <Text style={styles.connectTag}>Connect</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={styles.sectionLabel}>Or Enter Host Details Manually</Text>
      <TextInput
        style={styles.input}
        placeholder="Host IP (e.g. 192.168.1.10)"
        placeholderTextColor="#64748B"
        value={manualIp}
        onChangeText={onChangeIp}
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
      />
      <View style={styles.rowInputs}>
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="Port (8765)"
          placeholderTextColor="#64748B"
          value={manualPort}
          onChangeText={onChangePort}
          keyboardType="number-pad"
        />
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="Room ID (optional)"
          placeholderTextColor="#64748B"
          value={manualRoomId}
          onChangeText={onChangeRoomId}
          autoCapitalize="characters"
        />
      </View>

      {connectionState === 'connected' ? (
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.primaryBtn, styles.callBtn]} onPress={onStartCall}>
            <Text style={styles.primaryBtnText}>Start Video Call</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primaryBtn, styles.secondaryBtn]}
            onPress={onDisconnect}>
            <Text style={styles.primaryBtnText}>Disconnect</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() =>
              onConnect(manualIp, parseInt(manualPort, 10) || 8765, manualRoomId)
            }>
            <Text style={styles.primaryBtnText}>Connect to Host</Text>
          </TouchableOpacity>
          {canReconnect ? (
            <TouchableOpacity
              style={[styles.primaryBtn, styles.secondaryBtn]}
              onPress={onReconnect}>
              <Text style={styles.primaryBtnText}>Reconnect</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111A2E',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 14,
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  warnBtn: {
    backgroundColor: '#D97706',
  },
  callBtn: {
    backgroundColor: '#16A34A',
  },
  secondaryBtn: {
    backgroundColor: '#334155',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  hostList: {
    marginTop: 14,
    gap: 8,
  },
  hostItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0B1120',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2563EB',
  },
  hostRoom: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 14,
  },
  hostAddr: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  connectTag: {
    color: '#38BDF8',
    fontWeight: '700',
    fontSize: 13,
  },
  sectionLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 18,
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInput: {
    flex: 1,
  },
  actions: {
    gap: 10,
    marginTop: 4,
  },
});
