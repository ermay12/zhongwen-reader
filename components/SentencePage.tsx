import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useDictionary } from '@/hooks/useDictionary';
import { useWordStore } from '@/hooks/useWordStore';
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
  const { lookupWords } = useDictionary();
  const { getWordStatus } = useWordStore();
  const [familiarWords, setFamiliarWords] = useState<Set<string>>(new Set());

  useEffect(() => {
    const threshold = settings.familiarThreshold;
    if (threshold <= 0) {
      setFamiliarWords(new Set());
      return;
    }

    const seenPinyins = sentence.words
      .filter((w) => w.normalizedPinyin && getWordStatus(w.normalizedPinyin) === 'seen')
      .map((w) => w.normalizedPinyin);

    const uniquePinyins = [...new Set(seenPinyins)];
    if (uniquePinyins.length === 0) {
      setFamiliarWords(new Set());
      return;
    }

    lookupWords(uniquePinyins).then((entries) => {
      const familiar = new Set<string>();
      for (const [pinyin, entry] of entries) {
        const totalSentences = Object.values(entry).reduce((sum, indices) => sum + indices.length, 0);
        if (totalSentences >= threshold) {
          familiar.add(pinyin);
        }
      }
      setFamiliarWords(familiar);
    });
  }, [sentence, getWordStatus, lookupWords, settings.familiarThreshold]);

  return (
    <View style={styles.container}>
      <View style={styles.wordRow}>
        {sentence.words.map((word, index) => (
          <WordToken key={index} word={word} onPress={onWordPress} isFamiliar={familiarWords.has(word.normalizedPinyin)} />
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
