import TtsButton from '@/components/TtsButton';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { DictionaryEntry, useDictionary } from '@/hooks/useDictionary';
import { useSettings } from '@/hooks/useSettings';
import { useUserStories } from '@/hooks/useUserStories';
import { useWordStore } from '@/hooks/useWordStore';
import { Sentence, Word } from '@/types/story';
import { WordStatus } from '@/types/words';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

interface SentenceRef {
  sentence: Sentence;
  storyTitle: string;
}

interface WordModalProps {
  word: Word | null;
  onClose: () => void;
  /** Called when the user taps the character to set its Hanzi practice levels. */
  onOpenCharacterLevels?: (word: Word) => void;
}

export const STATUS_LABEL: Record<WordStatus, string> = {
  new: 'New',
  seen: 'Learning',
  learned: 'Learned',
};

export default function WordModal({ word, onClose, onOpenCharacterLevels }: WordModalProps) {
  const colors = useColors();
  const styles = useStyles();
  const { markSeen, markLearned, unmarkLearned, getWordStatus } = useWordStore();
  const { lookupWords } = useDictionary();
  const { settings } = useSettings();
  const { getStoryById } = useUserStories();

  const status: WordStatus = word && word.chinese ? getWordStatus(word.chinese) : 'new';

  const [showSentences, setShowSentences] = useState(false);
  const [dictEntry, setDictEntry] = useState<DictionaryEntry | null>(null);

  useEffect(() => {
    setShowSentences(false);
    setDictEntry(null);

    if (!word || !word.chinese || !word.normalizedPinyin) return;

    markSeen(word.chinese);
    Speech.stop();
    Speech.speak(word.chinese, { language: 'zh-CN', rate: 0.8, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });

    let cancelled = false;
    (async () => {
      const entries = await lookupWords([word.chinese]);
      if (cancelled) return;
      setDictEntry(entries.get(word.chinese) ?? null);
    })();
    return () => { cancelled = true; };
  }, [word, markSeen, settings.ttsVoiceIdentifier, lookupWords]);

  const totalSentenceCount = useMemo(() => {
    if (!dictEntry) return 0;
    return Object.values(dictEntry).reduce((n, indices) => n + indices.length, 0);
  }, [dictEntry]);

  const sentenceRefs = useMemo<SentenceRef[]>(() => {
    if (!dictEntry) return [];
    const refs: SentenceRef[] = [];
    for (const [storyId, indices] of Object.entries(dictEntry)) {
      const story = getStoryById(storyId);
      if (!story) continue;
      for (const si of indices) {
        if (refs.length >= 10) break;
        const sentence = story.sentences[si];
        if (sentence) {
          refs.push({ sentence, storyTitle: story.title });
        }
      }
      if (refs.length >= 10) break;
    }
    return refs;
  }, [dictEntry, getStoryById]);

  const handleToggleLearned = () => {
    if (!word) return;
    if (status === 'learned') {
      unmarkLearned(word.chinese);
    } else {
      markLearned(word.chinese);
    }
  };

  const handleChinesePress = () => {
    if (!word || !word.chinese || !onOpenCharacterLevels) return;
    onClose();
    onOpenCharacterLevels(word);
  };

  return (
    <Modal
      visible={word !== null}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textSecondary} />
          </Pressable>

          {word && (
            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
            >
              <Pressable
                onPress={handleChinesePress}
                style={({ pressed }) => pressed && styles.pressed}
                hitSlop={8}
              >
                <Text style={styles.chinese}>{word.chinese}</Text>
              </Pressable>
              <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
              <Text style={styles.english}>{word.english}</Text>

              <TtsButton text={word.chinese} size={28} />

              <View style={styles.actionRow}>
                <Pressable
                  onPress={handleToggleLearned}
                  style={({ pressed }) => [
                    styles.actionButton,
                    status === 'learned' ? styles.actionButtonSecondary : styles.actionButtonPrimary,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={
                      status === 'learned'
                        ? styles.actionButtonSecondaryText
                        : styles.actionButtonPrimaryText
                    }
                  >
                    {status === 'learned' ? 'Mark as still learning' : 'I know this word'}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => setShowSentences((prev) => !prev)}
                style={({ pressed }) => [styles.sentencesToggle, pressed && styles.pressed]}
              >
                <Ionicons
                  name={showSentences ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.tint}
                />
                <Text style={styles.sentencesToggleText}>
                  {showSentences
                    ? 'Hide sentences'
                    : `Seen in ${totalSentenceCount} ${totalSentenceCount === 1 ? 'sentence' : 'sentences'}`}
                </Text>
              </Pressable>

              {showSentences && (
                <View style={styles.sentencesList}>
                  {sentenceRefs.length === 0 ? (
                    <Text style={styles.noSentences}>No indexed sentences yet.</Text>
                  ) : (
                    sentenceRefs.map((ref, i) => {
                      const wordInSentence = ref.sentence.words.find(
                        (w) => w.chinese === word.chinese,
                      );
                      return (
                        <View
                          key={`${ref.storyTitle}-${ref.sentence.chineseText}-${i}`}
                          style={[
                            styles.sentenceItem,
                            i < sentenceRefs.length - 1 && styles.sentenceDivider,
                          ]}
                        >
                          <View style={styles.sentencePinyinRow}>
                            <Text style={styles.sentencePinyin}>
                              {ref.sentence.words.map((w, j) => {
                                if (w.chinese === word.chinese) {
                                  return (
                                    <Text key={j} style={styles.highlightedPinyin}>
                                      {w.displayPinyin}
                                    </Text>
                                  );
                                }
                                return <Text key={j}>{w.displayPinyin}</Text>;
                              })}
                            </Text>
                            <TtsButton text={ref.sentence.chineseText} size={16} />
                          </View>
                          {wordInSentence?.english ? (
                            <Text style={styles.wordInSentenceEnglish}>
                              <Text style={styles.wordInSentenceLabel}>{word.chinese}: </Text>
                              {wordInSentence.english}
                            </Text>
                          ) : null}
                          <Text style={styles.sentenceTranslation}>
                            {ref.sentence.englishTranslation}
                          </Text>
                          <Text style={styles.storyTitleLabel}>{ref.storyTitle}</Text>
                        </View>
                      );
                    })
                  )}
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    width: '85%',
    maxWidth: 340,
    maxHeight: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 1,
    padding: 4,
  },
  scrollView: {
    flexGrow: 0,
  },
  content: {
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
  },
  chinese: {
    fontSize: 36,
    fontWeight: '700',
    color: colors.text,
  },
  pinyin: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  english: {
    fontSize: 18,
    color: colors.text,
    textAlign: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 4,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonPrimary: {
    backgroundColor: colors.primary,
  },
  actionButtonSecondary: {
    backgroundColor: colors.translationBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionButtonPrimaryText: {
    color: colors.textLight,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  actionButtonSecondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  sentencesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingVertical: 6,
  },
  sentencesToggleText: {
    fontSize: 14,
    color: colors.tint,
    fontWeight: '500',
  },
  sentencesList: {
    width: '100%',
    marginTop: 4,
  },
  noSentences: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 8,
  },
  sentenceItem: {
    paddingBottom: 10,
    marginBottom: 10,
  },
  sentenceDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sentencePinyinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  sentencePinyin: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  highlightedPinyin: {
    fontWeight: '700',
    color: colors.wordSeenText,
    backgroundColor: colors.wordSeen,
    borderRadius: 3,
  },
  wordInSentenceEnglish: {
    fontSize: 13,
    color: colors.text,
    marginBottom: 2,
  },
  wordInSentenceLabel: {
    fontWeight: '700',
    color: colors.tint,
  },
  sentenceTranslation: {
    fontSize: 13,
    color: colors.textSecondary,
    fontStyle: 'italic',
    marginBottom: 2,
  },
  storyTitleLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    opacity: 0.7,
  },
}));
