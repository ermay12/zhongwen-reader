import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSettings } from '@/hooks/useSettings';
import { Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React, { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

interface WordPlaybackControlsProps {
  words: Word[];
}

export default function WordPlaybackControls({ words }: WordPlaybackControlsProps) {
  const colors = useColors();
  const styles = useStyles();
  const { settings } = useSettings();
  const speakableWords = words.filter(w => w.normalizedPinyin !== '');
  const wordIndexRef = useRef(-1);

  const speakWord = useCallback((index: number) => {
    if (index >= 0 && index < speakableWords.length) {
      Speech.stop();
      Speech.speak(speakableWords[index].chinese, { language: 'zh-CN', rate: 0.8, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });
    }
  }, [speakableWords, settings.ttsVoiceIdentifier]);

  const handleBack = useCallback(() => {
    wordIndexRef.current = Math.max(0, wordIndexRef.current - 1);
    speakWord(wordIndexRef.current);
  }, [speakWord]);

  const handleNext = useCallback(() => {
    const next = wordIndexRef.current + 1;
    if (next < speakableWords.length) {
      wordIndexRef.current = next;
      speakWord(next);
    } else {
      // Reset to start if we've reached the end
      wordIndexRef.current = -1;
    }
  }, [speakWord, speakableWords.length]);

  return (
    <View style={styles.row}>
      <Pressable
        onPress={handleBack}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Ionicons name="caret-back" size={30} color={colors.textLight} />
      </Pressable>
      <Pressable
        onPress={handleNext}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Ionicons name="caret-forward" size={30} color={colors.textLight} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 4,
  },
  button: {
    backgroundColor: colors.primaryLight,
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
}));
