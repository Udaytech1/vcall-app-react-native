import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { Button } from './ui';

interface IncomingCallModalProps {
  visible: boolean;
  callerName: string;
  roomId: string;
  onAccept: () => void;
  onReject: () => void;
}

export function IncomingCallModal({
  visible,
  callerName,
  roomId,
  onAccept,
  onReject,
}: IncomingCallModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.badge}>INCOMING VIDEO CALL</Text>
          <Text style={styles.caller}>{callerName || 'Client Device'}</Text>
          <Text style={styles.room}>Room: {roomId || 'N/A'}</Text>

          <View style={styles.actions}>
            <Button label="Reject" variant="danger" onPress={onReject} style={styles.actionBtn} />
            <Button label="Accept" variant="success" onPress={onAccept} style={styles.actionBtn} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlayDark,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.borderHighlight,
    alignItems: 'center',
  },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: colors.successLight,
    marginBottom: 12,
  },
  caller: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  room: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: 6,
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    gap: 14,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
  },
});
