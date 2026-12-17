import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ServerInfo } from '../native/VCallBridge';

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
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Host Local Signaling Server</Text>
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
          <TouchableOpacity
            style={[styles.primaryBtn, styles.dangerBtn]}
            onPress={onStopServer}>
            <Text style={styles.primaryBtnText}>Stop Local Server</Text>
          </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity style={styles.primaryBtn} onPress={onStartServer}>
          <Text style={styles.primaryBtnText}>Start Local Server</Text>
        </TouchableOpacity>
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
  infoBox: {
    backgroundColor: '#0B1120',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 6,
  },
  infoLine: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '600',
  },
  peerConnected: {
    color: '#4ADE80',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  dangerBtn: {
    backgroundColor: '#DC2626',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
