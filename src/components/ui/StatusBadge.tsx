import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';

interface StatusBadgeProps {
  label: string;
  tone?: 'live' | 'warn';
}

export function StatusBadge({ label, tone = 'live' }: StatusBadgeProps) {
  return (
    <View style={styles.pill}>
      <View
        style={[
          styles.dot,
          { backgroundColor: tone === 'warn' ? colors.warningAmber : colors.successDot },
        ]}
      />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.overlayPill,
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
  text: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
