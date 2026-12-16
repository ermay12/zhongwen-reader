import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { makeStyles, useColors } from '@/hooks/useTheme';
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
  /** Replacement for the sentence-level TTS button — called instead of Speech.speak. */
  onPlaySentence?: () => void;
}

export default function SentencePage({
  sentence,
  onWordPress,
  onPlaySentence,
}: SentencePageProps) {
  const colors = useColors();
  const styles = useStyles();
  const { settings } = useSettings();
  const [showTranslation, setShowTranslation] = useState(false);
  const { lookupWords } = useDictionary();
  const { getWordStatus } = useWordStore();
  const [familiarWords, setFamiliarWords] = useState<Set<string>>(new Set());
  const [justCopied, setJustCopied] = useState(false);
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const threshold = settings.familiarThreshold;
    if (threshold <= 0) {
      setFamiliarWords(new Set());
      return;
    }

    const seenChinese = sentence.words
      .filter((w) => w.chinese && w.normalizedPinyin && getWordStatus(w.chinese) === 'seen')
      .map((w) => w.chinese);

    const uniqueChinese = [...new Set(seenChinese)];
    if (uniqueChinese.length === 0) {
      setFamiliarWords(new Set());
      return;
    }

    lookupWords(uniqueChinese).then((entries) => {
      const familiar = new Set<string>();
      for (const [chinese, entry] of entries) {
        const totalSentences = Object.values(entry).reduce((sum, indices) => sum + indices.length, 0);
        if (totalSentences >= threshold) {
          familiar.add(chinese);
        }
      }
      setFamiliarWords(familiar);
    });
  }, [sentence, getWordStatus, lookupWords, settings.familiarThreshold]);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) {
        clearTimeout(copyResetTimer.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(sentence.chineseText);
      setJustCopied(true);
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
      copyResetTimer.current = setTimeout(() => setJustCopied(false), 1500);
    } catch (e) {
      console.error('Failed to copy sentence', e);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.wordRow}>
        {sentence.words.map((word, index) => (
          <WordToken
            key={index}
            word={word}
            onPress={onWordPress}
            isFamiliar={familiarWords.has(word.chinese)}
          />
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

        <View style={styles.audioRow}>
          <TtsButton
            text={sentence.chineseText}
            rate={settings.sentencePlaybackRate}
            onPress={onPlaySentence}
          />
          <Pressable
            onPress={handleCopy}
            style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
            accessibilityLabel="Copy sentence"
          >
            <Ionicons
              name={justCopied ? 'checkmark' : 'copy-outline'}
              size={22}
              color={colors.textLight}
            />
          </Pressable>
        </View>

        <WordPlaybackControls words={sentence.words} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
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
    backgroundColor: colors.translationBg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  pressed: {
    opacity: 0.6,
  },
  translationButtonText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '500',
  },
  translationText: {
    color: colors.textSecondary,
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 22,
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copyButton: {
    backgroundColor: colors.primary,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
