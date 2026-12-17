import React from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';

interface InputProps extends TextInputProps {
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({ style, ...rest }: InputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.textPlaceholder}
      style={[styles.input, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
});
