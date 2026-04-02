import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { Sentence, Word } from '@/types/story';
import WordToken from '@/components/WordToken';
import TtsButton from '@/components/TtsButton';
import WordPlaybackControls from '@/components/WordPlaybackControls';

interface SentencePageProps {
  sentence: Sentence;
  onWordPress: (word: Word) => void;
}

export default function SentencePage({ sentence, onWordPress }: SentencePageProps) {
  const { settings } = useSettings();
  const [showTranslation, setShowTranslation] = useState(false);

  return (
    <View style={styles.container}>
      <View style={styles.wordRow}>
        {sentence.words.map((word, index) => (
          <WordToken key={index} word={word} onPress={onWordPress} />
        ))}
      </View>

      <View style={styles.controls}>
        <Pressable
          onPress={() => setShowTranslation((prev) => !prev)}
          style={({ pressed }) => [
            styles.translationButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.translationButtonText}>
            {showTranslation ? 'Hide Translation' : 'Show Translation'}
          </Text>
        </Pressable>

        {showTranslation && (
          <Text style={styles.translationText}>
            {sentence.englishTranslation}
          </Text>
        )}

        <TtsButton text={sentence.chineseText} rate={settings.sentencePlaybackRate} />

        <WordPlaybackControls words={sentence.words} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginBottom: 24,
  },
  controls: {
    alignItems: 'center',
    gap: 16,
  },
  translationButton: {
    backgroundColor: Colors.translationBg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  pressed: {
    opacity: 0.6,
  },
  translationButtonText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '500',
  },
  translationText: {
    color: Colors.textSecondary,
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 22,
  },
});
