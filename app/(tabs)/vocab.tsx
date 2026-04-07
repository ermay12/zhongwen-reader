import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { getStoryById, stories } from '@/data/storyIndex';
import { useDictionary } from '@/hooks/useDictionary';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useWordStore } from '@/hooks/useWordStore';
import { Sentence } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

interface SentenceRef {
  sentence: Sentence;
  storyTitle: string;
}

interface VocabEntry {
  normalizedPinyin: string;
  chinese: string;
  displayPinyin: string;
  english: string;
  frequency: number;
  sentences: SentenceRef[];
}

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function VocabScreen() {
  const { seenWordsSet, learnedWordsSet, markLearned, isLoaded: wordsLoaded } = useWordStore();
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const { lookupWords, isReady: dictionaryReady } = useDictionary();

  const [vocabList, setVocabList] = useState<VocabEntry[]>([]);
  const [isVocabLoading, setIsVocabLoading] = useState(true);
  const [expandedWord, setExpandedWord] = useState<string | null>(null);
  const [confirmWord, setConfirmWord] = useState<VocabEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredVocabList = useMemo(() => {
    const q = stripAccents(searchQuery.trim());
    if (!q) return vocabList;
    return vocabList.filter((entry) =>
      stripAccents(entry.displayPinyin).includes(q) ||
      stripAccents(entry.english).includes(q) ||
      entry.chinese.includes(searchQuery.trim())
    );
  }, [vocabList, searchQuery]);

  useEffect(() => {
    if (!wordsLoaded || !progressLoaded || !dictionaryReady) return;

    let cancelled = false;

    async function loadVocab() {
      setIsVocabLoading(true);

      // 1. Get learning words (seen but not learned)
      const learningWords = [...seenWordsSet].filter((w) => !learnedWordsSet.has(w));

      if (learningWords.length === 0) {
        if (!cancelled) {
          setVocabList([]);
          setIsVocabLoading(false);
        }
        return;
      }

      // 2. Lookup dictionary entries in one batch
      const dictEntries = await lookupWords(learningWords);

      if (cancelled) return;

      // 3. Determine finished stories
      const finishedStoryIds = new Set(
        stories
          .filter(
            (s) =>
              hasProgress(s.id) &&
              getProgress(s.id) >= s.sentences.length - 1,
          )
          .map((s) => s.id),
      );

      // 4. Build vocab entries from dictionary data
      const entries: VocabEntry[] = [];

      for (const normalizedPinyin of learningWords) {
        const dictEntry = dictEntries.get(normalizedPinyin);
        if (!dictEntry) continue;

        let frequency = 0;
        const sentenceRefs: SentenceRef[] = [];
        let chinese = '';
        let displayPinyin = '';
        let english = '';

        for (const [storyId, indices] of Object.entries(dictEntry)) {
          if (!finishedStoryIds.has(storyId)) continue;

          const story = getStoryById(storyId);
          if (!story) continue;

          for (const si of indices) {
            const sentence = story.sentences[si];
            if (!sentence) continue;

            // Count each sentence occurrence toward frequency
            frequency++;
            if (sentenceRefs.length < 10) {
              sentenceRefs.push({ sentence, storyTitle: story.title });
            }

            // Grab word metadata from the first occurrence
            if (!chinese) {
              const wordObj = sentence.words.find(
                (w) => w.normalizedPinyin === normalizedPinyin,
              );
              if (wordObj) {
                chinese = wordObj.chinese;
                displayPinyin = wordObj.displayPinyin;
                english = wordObj.english;
              }
            }
          }
        }

        if (chinese && frequency > 0) {
          entries.push({
            normalizedPinyin,
            chinese,
            displayPinyin,
            english,
            frequency,
            sentences: sentenceRefs,
          });
        }
      }

      entries.sort((a, b) => b.frequency - a.frequency);

      if (!cancelled) {
        setVocabList(entries);
        setIsVocabLoading(false);
      }
    }

    loadVocab();
    return () => {
      cancelled = true;
    };
  }, [
    wordsLoaded,
    progressLoaded,
    dictionaryReady,
    seenWordsSet,
    learnedWordsSet,
    lookupWords,
    hasProgress,
    getProgress,
  ]);

  if (!wordsLoaded || !progressLoaded || !dictionaryReady || isVocabLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const toggleExpand = (normalizedPinyin: string) => {
    setExpandedWord((prev) =>
      prev === normalizedPinyin ? null : normalizedPinyin,
    );
  };

  const renderSentence = (
    sentenceRef: SentenceRef,
    targetNormalizedPinyin: string,
    index: number,
    total: number,
  ) => {
    const { sentence, storyTitle } = sentenceRef;

    return (
      <View
        key={`${storyTitle}-${sentence.chineseText}-${index}`}
        style={[
          styles.sentenceContainer,
          index < total - 1 && styles.sentenceDivider,
        ]}
      >
        <View style={styles.sentencePinyinRow}>
          <Text style={styles.sentencePinyin}>
            {sentence.words.map((w, i) => {
              const isTarget = w.normalizedPinyin === targetNormalizedPinyin;
              if (isTarget) {
                return (
                  <Text key={i} style={styles.highlightedPinyin}>
                    {w.displayPinyin}
                  </Text>
                );
              }
              return <Text key={i}>{w.displayPinyin}</Text>;
            })}
          </Text>
          <TtsButton text={sentence.chineseText} size={18} />
        </View>
        <Text style={styles.sentenceTranslation}>
          {sentence.englishTranslation}
        </Text>
        <Text style={styles.storyTitleLabel}>{storyTitle}</Text>
      </View>
    );
  };

  const renderItem = ({ item }: { item: VocabEntry }) => {
    const isExpanded = expandedWord === item.normalizedPinyin;

    return (
      <View style={styles.card}>
        <Pressable
          onPress={() => toggleExpand(item.normalizedPinyin)}
          style={({ pressed }) => [
            styles.cardHeader,
            pressed && styles.cardPressed,
          ]}
        >
          <View style={styles.wordInfoRow}>
            <Text style={styles.chinese}>{item.chinese}</Text>
            <View style={styles.pinyinEnglishColumn}>
              <Text style={styles.pinyin}>{item.displayPinyin.trim()}</Text>
              <Text style={styles.english} numberOfLines={1}>
                {item.english}
              </Text>
            </View>
            <View style={styles.cardActions}>
              <TtsButton text={item.chinese} size={20} />
              <View style={styles.frequencyBadge}>
                <Text style={styles.frequencyText}>x{item.frequency}</Text>
              </View>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  setConfirmWord(item);
                }}
                style={({ pressed }) => [
                  styles.learnedIconButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="checkmark-circle-outline" size={22} color={Colors.primary} />
              </Pressable>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={Colors.textSecondary}
              />
            </View>
          </View>
        </Pressable>

        {isExpanded && (
          <View style={styles.sentencesSection}>
            {item.sentences.map((ref, i) =>
              renderSentence(
                ref,
                item.normalizedPinyin,
                i,
                item.sentences.length,
              ),
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredVocabList}
        keyExtractor={(item) => item.normalizedPinyin}
        ListHeaderComponent={
          <>
            <Text style={styles.header}>Vocab Review</Text>
            {vocabList.length > 0 && (
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={18} color={Colors.textSecondary} style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search pinyin, english, or chinese..."
                  placeholderTextColor={Colors.textSecondary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoCorrect={false}
                  autoCapitalize="none"
                  clearButtonMode="while-editing"
                />
              </View>
            )}
          </>
        }
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons
              name="school-outline"
              size={48}
              color={Colors.border}
            />
            <Text style={styles.emptyText}>
              No words being learned yet. Start reading stories to build your
              vocabulary!
            </Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
      />

      {/* Confirmation modal for marking a word as learned */}
      <Modal
        visible={confirmWord !== null}
        transparent
        animationType="none"
        onRequestClose={() => setConfirmWord(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setConfirmWord(null)}>
          <Pressable style={styles.modalCard} onPress={() => { }}>
            {confirmWord && (
              <>
                <Text style={styles.modalChinese}>{confirmWord.chinese}</Text>
                <Text style={styles.modalPinyin}>{confirmWord.displayPinyin.trim()}</Text>
                <Text style={styles.modalMessage}>Mark this word as learned?</Text>
                <View style={styles.modalButtons}>
                  <Pressable
                    onPress={() => setConfirmWord(null)}
                    style={({ pressed }) => [styles.modalCancelButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      markLearned(confirmWord.normalizedPinyin);
                      setConfirmWord(null);
                    }}
                    style={({ pressed }) => [styles.modalConfirmButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.modalConfirmText}>I know this word</Text>
                  </Pressable>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  header: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 12,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    marginBottom: 14,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingVertical: 10,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
    overflow: 'hidden',
  },
  cardHeader: {
    padding: 14,
  },
  cardPressed: {
    backgroundColor: Colors.translationBg,
  },
  wordInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chinese: {
    fontSize: 28,
    fontWeight: '600',
    color: Colors.text,
  },
  pinyinEnglishColumn: {
    flex: 1,
    gap: 2,
  },
  pinyin: {
    fontSize: 16,
    fontWeight: '500',
    color: Colors.text,
  },
  english: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  frequencyBadge: {
    backgroundColor: Colors.wordSeen,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  frequencyText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.wordSeenText,
  },
  sentencesSection: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  sentenceContainer: {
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
    gap: 8,
    marginBottom: 4,
  },
  sentencePinyin: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    lineHeight: 22,
  },
  highlightedPinyin: {
    fontWeight: '700',
    backgroundColor: Colors.wordSeen,
    borderRadius: 3,
  },
  sentenceTranslation: {
    fontSize: 14,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginBottom: 4,
  },
  storyTitleLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    opacity: 0.7,
  },
  learnedIconButton: {
    padding: 2,
  },
  pressed: {
    opacity: 0.6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 24,
    width: '80%',
    maxWidth: 300,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  modalChinese: {
    fontSize: 32,
    fontWeight: '700',
    color: Colors.text,
  },
  modalPinyin: {
    fontSize: 18,
    color: Colors.textSecondary,
  },
  modalMessage: {
    fontSize: 16,
    color: Colors.text,
    marginTop: 8,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    width: '100%',
  },
  modalCancelButton: {
    flex: 1,
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
  modalConfirmButton: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textLight,
  },
});
