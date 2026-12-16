import { makeStyles, useColors } from '@/hooks/useTheme';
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
  /** When provided, overrides the default Speech.speak behavior — used by sentence-level
   *  playback that may route through ElevenLabs audio instead. */
  onPress?: () => void;
}

export default function TtsButton({ text, language = 'zh-CN', rate = 0.3, size = 24, onPress }: TtsButtonProps) {
  const colors = useColors();
  const styles = useStyles();
  const { settings } = useSettings();

  const handlePress = () => {
    if (onPress) {
      onPress();
      return;
    }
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
      <Ionicons name="volume-high" size={size} color={colors.textLight} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  button: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
}));
