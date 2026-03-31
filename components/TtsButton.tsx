import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';

interface TtsButtonProps {
  text: string;
  language?: string;
  size?: number;
}

export default function TtsButton({ text, language = 'zh-CN', size = 24 }: TtsButtonProps) {
  const handlePress = () => {
    Speech.stop();
    Speech.speak(text, { language });
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.button,
        { width: size + 16, height: size + 16, borderRadius: (size + 16) / 2 },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name="volume-high" size={size} color={Colors.textLight} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
