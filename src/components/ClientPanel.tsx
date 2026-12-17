import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { validateHostIp, validatePort } from '@/constants/config';
import { ConnectionState, DiscoveredHost } from '@/native/VCallBridge';
import { colors } from '@/theme/colors';
import { Button, Card, Input } from './ui';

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
  const [ipError, setIpError] = useState<string | null>(null);
  const [portError, setPortError] = useState<string | null>(null);

  const isConnecting = connectionState === 'connecting';
  const canReconnect =
    (connectionState === 'disconnected' || connectionState === 'failed') &&
    Boolean(manualIp.trim());

  const handleManualConnect = () => {
    const nextIpError = validateHostIp(manualIp);
    const nextPortError = validatePort(manualPort);
    setIpError(nextIpError);
    setPortError(nextPortError);
    if (nextIpError || nextPortError) return;

    onConnect(manualIp.trim(), Number(manualPort.trim()), manualRoomId);
  };

  return (
    <Card title="Discover or Connect to Host">
      <Button
        label={isDiscovering ? 'Stop NSD Discovery' : 'Discover Hosts on Wi-Fi'}
        variant={isDiscovering ? 'warning' : 'primary'}
        disabled={isConnecting}
        onPress={onToggleDiscovery}
      />

      {discoveredHosts.length > 0 && (
        <View style={styles.hostList}>
          {discoveredHosts.map(host => (
            <TouchableOpacity
              key={host.serviceName}
              accessibilityRole="button"
              accessibilityLabel={`Connect to Room ${host.roomId} at ${host.ip}`}
              disabled={isConnecting}
              style={[styles.hostItem, isConnecting && styles.hostItemDisabled]}
              onPress={() => {
                setIpError(null);
                setPortError(null);
                onConnect(host.ip, host.port, host.roomId);
              }}>
              <View>
                <Text style={styles.hostRoom}>Room {host.roomId}</Text>
                <Text style={styles.hostAddr}>
                  {host.ip}:{host.port}
                </Text>
              </View>
              <Text style={styles.connectTag}>{isConnecting ? 'Connecting...' : 'Connect'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={styles.sectionLabel}>Or Enter Host Details Manually</Text>
      <Input
        placeholder="Host IP (e.g. 192.168.1.10)"
        value={manualIp}
        error={ipError}
        editable={!isConnecting}
        onChangeText={text => {
          if (ipError) setIpError(null);
          onChangeIp(text);
        }}
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
      />
      <View style={styles.rowInputs}>
        <Input
          containerStyle={styles.halfInput}
          placeholder="Port (8765)"
          value={manualPort}
          error={portError}
          editable={!isConnecting}
          onChangeText={text => {
            if (portError) setPortError(null);
            onChangePort(text);
          }}
          keyboardType="number-pad"
        />
        <Input
          containerStyle={styles.halfInput}
          placeholder="Room ID (optional)"
          value={manualRoomId}
          editable={!isConnecting}
          onChangeText={onChangeRoomId}
          autoCapitalize="characters"
        />
      </View>

      {connectionState === 'connected' ? (
        <View style={styles.actions}>
          <Button label="Start Video Call" variant="success" onPress={onStartCall} />
          <Button label="Disconnect" variant="secondary" onPress={onDisconnect} />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button
            label={isConnecting ? 'Connecting...' : 'Connect to Host'}
            disabled={isConnecting}
            onPress={handleManualConnect}
          />
          {canReconnect ? (
            <Button label="Reconnect" variant="secondary" onPress={onReconnect} />
          ) : null}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  hostList: {
    marginTop: 14,
    gap: 8,
  },
  hostItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  hostItemDisabled: {
    opacity: 0.6,
  },
  hostRoom: {
    color: colors.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  hostAddr: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  connectTag: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 13,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 18,
    marginBottom: 8,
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
