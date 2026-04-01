import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

interface TtsButtonProps {
  text: string;
  language?: string;
  size?: number;
  rate?: number;
}

export default function TtsButton({ text, language = 'zh-CN', rate = 0.8, size = 24 }: TtsButtonProps) {
  const { settings } = useSettings();

  const handlePress = () => {
    Speech.stop();
    Speech.speak(text, { language, rate, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });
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
