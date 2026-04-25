import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { useDictionary, DictionaryEntry } from '@/hooks/useDictionary';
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
  /** Called when the user wants to open the writing practice modal for this word. */
  onStartWritingPractice?: (word: Word) => void;
}

export const STAGE_LABEL: Record<WordStatus, string> = {
  'new': 'New',
  'seen': 'Learning',
  'learned': 'Learned',
  'writing': 'Writing practice',
  'char-only': 'Character only',
  'mastered': 'Mastered',
};

function getStageButtons(status: WordStatus): { back?: string; forward?: string } {
  switch (status) {
    case 'new':
    case 'seen':
      return { forward: 'I know this word' };
    case 'learned':
      return { back: 'Still learning', forward: 'Next: character only →' };
    case 'char-only':
      return { back: '← Back', forward: 'Start writing practice →' };
    case 'writing':
      return { back: '← Back', forward: 'Mark as mastered →' };
    case 'mastered':
      return { back: '← Back to writing practice' };
  }
}

export default function WordModal({ word, onClose, onStartWritingPractice }: WordModalProps) {
  const {
    markSeen,
    getWordStatus,
    advanceStage,
    retreatStage,
  } = useWordStore();
  const { lookupWords } = useDictionary();
  const { settings } = useSettings();
  const { getStoryById } = useUserStories();

  const status: WordStatus = word && word.chinese ? getWordStatus(word.chinese) : 'new';
  const { back, forward } = getStageButtons(status);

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

  const handleBack = () => {
    if (!word) return;
    retreatStage(word.chinese);
  };

  const handleForward = () => {
    if (!word) return;
    if (status === 'char-only' && onStartWritingPractice) {
      // Advance to 'writing' and jump straight into the writing test.
      advanceStage(word.chinese);
      onClose();
      onStartWritingPractice(word);
      return;
    }
    advanceStage(word.chinese);
    if (status === 'seen' || status === 'new') {
      onClose();
    }
  };

  const handleChinesePress = () => {
    if (!word || !word.chinese || !onStartWritingPractice) return;
    onClose();
    onStartWritingPractice(word);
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
            <Ionicons name="close" size={24} color={Colors.textSecondary} />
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

              <View style={styles.stageBadge}>
                <Text style={styles.stageBadgeText}>Stage: {STAGE_LABEL[status]}</Text>
              </View>

              <View style={styles.stageButtonRow}>
                {back && (
                  <Pressable
                    onPress={handleBack}
                    style={({ pressed }) => [styles.stageButtonSecondary, pressed && styles.pressed]}
                  >
                    <Text style={styles.stageButtonSecondaryText} numberOfLines={2}>{back}</Text>
                  </Pressable>
                )}
                {forward && (
                  <Pressable
                    onPress={handleForward}
                    style={({ pressed }) => [styles.stageButtonPrimary, pressed && styles.pressed]}
                  >
                    <Text style={styles.stageButtonPrimaryText} numberOfLines={2}>{forward}</Text>
                  </Pressable>
                )}
              </View>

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
  stageBadge: {
    backgroundColor: Colors.translationBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 4,
  },
  stageBadgeText: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  stageButtonRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 4,
  },
  stageButtonPrimary: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageButtonSecondary: {
    flex: 1,
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageButtonPrimaryText: {
    color: Colors.textLight,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  stageButtonSecondaryText: {
    color: Colors.text,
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
  wordInSentenceEnglish: {
    fontSize: 13,
    color: Colors.text,
    marginBottom: 2,
  },
  wordInSentenceLabel: {
    fontWeight: '700',
    color: Colors.primary,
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
