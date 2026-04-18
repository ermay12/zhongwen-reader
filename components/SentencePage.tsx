import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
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
  /** Chinese keys of words practiced this story session (treated as 'learned' visually). */
  practicedSet?: ReadonlySet<string>;
  /** When true, show a lock banner prompting the user to finish writing practice. */
  isWritingLocked?: boolean;
  /** Chinese keys still pending practice; used in the banner. */
  pendingWritingWords?: string[];
}

export default function SentencePage({
  sentence,
  onWordPress,
  practicedSet,
  isWritingLocked,
  pendingWritingWords,
}: SentencePageProps) {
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
            isPracticed={practicedSet?.has(word.chinese)}
          />
        ))}
      </View>

      {isWritingLocked && pendingWritingWords && pendingWritingWords.length > 0 && (
        <View style={styles.lockBanner}>
          <Ionicons name="lock-closed" size={16} color={Colors.wordWritingText} />
          <Text style={styles.lockBannerText}>
            Practice writing {pendingWritingWords.join(' · ')} to continue
          </Text>
        </View>
      )}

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
          <TtsButton text={sentence.chineseText} rate={settings.sentencePlaybackRate} />
          <Pressable
            onPress={handleCopy}
            style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
            accessibilityLabel="Copy sentence"
          >
            <Ionicons
              name={justCopied ? 'checkmark' : 'copy-outline'}
              size={22}
              color={Colors.textLight}
            />
          </Pressable>
        </View>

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
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copyButton: {
    backgroundColor: Colors.primary,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBanner: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.wordWritingText,
    backgroundColor: '#FDECEA',
  },
  lockBannerText: {
    flex: 1,
    color: Colors.wordWritingText,
    fontSize: 14,
    fontWeight: '600',
  },
});
