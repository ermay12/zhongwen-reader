import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { getStoryById } from '@/data/storyIndex';
import { useDictionary, DictionaryEntry } from '@/hooks/useDictionary';
import { useSettings } from '@/hooks/useSettings';
import { useWordStore } from '@/hooks/useWordStore';
import { Sentence, Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

interface SentenceRef {
  sentence: Sentence;
  storyTitle: string;
}

interface WordModalProps {
  word: Word | null;
  onClose: () => void;
}

export default function WordModal({ word, onClose }: WordModalProps) {
  const { markSeen, markLearned, unmarkLearned, getWordStatus } = useWordStore();
  const { lookupWords } = useDictionary();
  const { settings } = useSettings();

  const status = word && word.normalizedPinyin ? getWordStatus(word.normalizedPinyin) : 'new';
  const isLearned = status === 'learned';

  const [showSentences, setShowSentences] = useState(false);
  const [sentenceRefs, setSentenceRefs] = useState<SentenceRef[]>([]);

  useEffect(() => {
    if (word && word.normalizedPinyin) {
      markSeen(word.normalizedPinyin);
      Speech.stop();
      Speech.speak(word.chinese, { language: 'zh-CN', rate: 0.8, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });
    }
    // Reset expansion when word changes
    setShowSentences(false);
    setSentenceRefs([]);
  }, [word, markSeen, settings.ttsVoiceIdentifier]);

  useEffect(() => {
    if (!showSentences || !word || !word.normalizedPinyin) return;
    if (sentenceRefs.length > 0) return; // already loaded

    let cancelled = false;

    async function load() {
      const entries = await lookupWords([word!.normalizedPinyin]);
      if (cancelled) return;

      const dictEntry: DictionaryEntry | undefined = entries.get(word!.normalizedPinyin);
      if (!dictEntry) {
        setSentenceRefs([]);
        return;
      }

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
      if (!cancelled) {
        setSentenceRefs(refs);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [showSentences, word, lookupWords, sentenceRefs.length]);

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
            <Ionicons name="close" size={24} color={Colors.textSecondary} />
          </Pressable>

          {word && (
            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.chinese}>{word.chinese}</Text>
              <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
              <Text style={styles.english}>{word.english}</Text>

              <TtsButton text={word.chinese} size={28} />

              <Pressable
                onPress={() => {
                  if (isLearned) {
                    unmarkLearned(word.normalizedPinyin);
                  } else {
                    markLearned(word.normalizedPinyin);
                    onClose();
                  }
                }}
                style={({ pressed }) => [
                  isLearned ? styles.stillLearningButton : styles.learnedButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={isLearned ? styles.stillLearningButtonText : styles.learnedButtonText}>
                  {isLearned ? 'Still learning' : 'I know this word'}
                </Text>
              </Pressable>

              {/* Expandable sentences section */}
              <Pressable
                onPress={() => setShowSentences((prev) => !prev)}
                style={({ pressed }) => [styles.sentencesToggle, pressed && styles.pressed]}
              >
                <Ionicons
                  name={showSentences ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={Colors.primary}
                />
                <Text style={styles.sentencesToggleText}>
                  {showSentences ? 'Hide sentences' : 'See in sentences'}
                </Text>
              </Pressable>

              {showSentences && (
                <View style={styles.sentencesList}>
                  {sentenceRefs.length === 0 ? (
                    <Text style={styles.noSentences}>No indexed sentences yet.</Text>
                  ) : (
                    sentenceRefs.map((ref, i) => (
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
                              if (w.normalizedPinyin === word.normalizedPinyin) {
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
                        <Text style={styles.sentenceTranslation}>
                          {ref.sentence.englishTranslation}
                        </Text>
                        <Text style={styles.storyTitleLabel}>{ref.storyTitle}</Text>
                      </View>
                    ))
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

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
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
    color: Colors.text,
  },
  pinyin: {
    fontSize: 20,
    color: Colors.textSecondary,
  },
  english: {
    fontSize: 18,
    color: Colors.text,
    textAlign: 'center',
  },
  learnedButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 8,
  },
  stillLearningButton: {
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 8,
  },
  pressed: {
    opacity: 0.6,
  },
  learnedButtonText: {
    color: Colors.textLight,
    fontSize: 16,
    fontWeight: '600',
  },
  stillLearningButtonText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '600',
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
    color: Colors.primary,
    fontWeight: '500',
  },
  sentencesList: {
    width: '100%',
    marginTop: 4,
  },
  noSentences: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 8,
  },
  sentenceItem: {
    paddingBottom: 10,
    marginBottom: 10,
  },
  sentenceDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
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
    color: Colors.text,
    lineHeight: 20,
  },
  highlightedPinyin: {
    fontWeight: '700',
    backgroundColor: Colors.wordSeen,
    borderRadius: 3,
  },
  sentenceTranslation: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginBottom: 2,
  },
  storyTitleLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    opacity: 0.7,
  },
});
