import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ServerInfo } from '../native/VCallBridge';
import { colors } from '../theme/colors';
import { Button, Card } from './ui';

interface HostPanelProps {
  serverInfo: ServerInfo | null;
  peerName: string | null;
  onStartServer: () => void;
  onStopServer: () => void;
}

export function HostPanel({
  serverInfo,
  peerName,
  onStartServer,
  onStopServer,
}: HostPanelProps) {
  return (
    <Card title="Host Local Signaling Server">
      {serverInfo ? (
        <>
          <View style={styles.infoBox}>
            <Text style={styles.infoLine}>Room ID: {serverInfo.roomId}</Text>
            <Text style={styles.infoLine}>Local IP: {serverInfo.ip}</Text>
            <Text style={styles.infoLine}>Port: {serverInfo.port}</Text>
            {peerName ? (
              <Text style={styles.peerConnected}>Connected Peer: {peerName}</Text>
            ) : null}
          </View>
          <Button label="Stop Local Server" variant="danger" onPress={onStopServer} />
        </>
      ) : (
        <Button label="Start Local Server" onPress={onStartServer} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  infoBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  infoLine: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  peerConnected: {
    color: colors.successLight,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
});
