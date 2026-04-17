import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { useDictionary } from '@/hooks/useDictionary';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserStories } from '@/hooks/useUserStories';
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
  chinese: string;
  displayPinyin: string;
  english: string;
  frequency: number;
  sentences: SentenceRef[];
}

type FilterMode = 'learning' | 'learned';

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function VocabScreen() {
  const { seenWordsSet, learnedWordsSet, markLearned, unmarkLearned, isLoaded: wordsLoaded } = useWordStore();
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const { lookupWords, isReady: dictionaryReady } = useDictionary();
  const { allStories, getStoryById, isLoaded: userStoriesLoaded } = useUserStories();

  const [filterMode, setFilterMode] = useState<FilterMode>('learning');
  const [vocabByMode, setVocabByMode] = useState<Record<FilterMode, VocabEntry[]>>({
    learning: [],
    learned: [],
  });
  const [isVocabLoading, setIsVocabLoading] = useState(true);
  const [expandedWord, setExpandedWord] = useState<string | null>(null);
  const [confirmWord, setConfirmWord] = useState<VocabEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const vocabList = vocabByMode[filterMode];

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
    if (!wordsLoaded || !progressLoaded || !dictionaryReady || !userStoriesLoaded) return;

    let cancelled = false;

    async function loadVocab() {
      setIsVocabLoading(true);

      const learningKeys = [...seenWordsSet].filter((w) => !learnedWordsSet.has(w));
      const learnedKeys = [...learnedWordsSet];
      const allKeys = [...new Set([...learningKeys, ...learnedKeys])];

      if (allKeys.length === 0) {
        if (!cancelled) {
          setVocabByMode({ learning: [], learned: [] });
          setIsVocabLoading(false);
        }
        return;
      }

      const dictEntries = await lookupWords(allKeys);
      if (cancelled) return;

      // Only count occurrences from stories the user has finished
      const finishedStoryIds = new Set(
        allStories
          .filter(
            (s) =>
              hasProgress(s.id) &&
              getProgress(s.id) >= s.sentences.length - 1,
          )
          .map((s) => s.id),
      );

      const buildEntries = (keys: string[]): VocabEntry[] => {
        const entries: VocabEntry[] = [];
        for (const chinese of keys) {
          const dictEntry = dictEntries.get(chinese);
          if (!dictEntry) continue;

          let frequency = 0;
          const sentenceRefs: SentenceRef[] = [];
          let displayPinyin = '';
          let english = '';

          for (const [storyId, indices] of Object.entries(dictEntry)) {
            if (!finishedStoryIds.has(storyId)) continue;
            const story = getStoryById(storyId);
            if (!story) continue;

            for (const si of indices) {
              const sentence = story.sentences[si];
              if (!sentence) continue;
              frequency++;
              if (sentenceRefs.length < 10) {
                sentenceRefs.push({ sentence, storyTitle: story.title });
              }
              if (!displayPinyin) {
                const wordObj = sentence.words.find((w) => w.chinese === chinese);
                if (wordObj) {
                  displayPinyin = wordObj.displayPinyin;
                  english = wordObj.english;
                }
              }
            }
          }

          if (frequency > 0) {
            entries.push({ chinese, displayPinyin, english, frequency, sentences: sentenceRefs });
          }
        }
        entries.sort((a, b) => b.frequency - a.frequency);
        return entries;
      };

      const learning = buildEntries(learningKeys);
      const learned = buildEntries(learnedKeys);

      if (!cancelled) {
        setVocabByMode({ learning, learned });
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
    userStoriesLoaded,
    seenWordsSet,
    learnedWordsSet,
    lookupWords,
    hasProgress,
    getProgress,
    allStories,
    getStoryById,
  ]);

  if (!wordsLoaded || !progressLoaded || !dictionaryReady || !userStoriesLoaded || isVocabLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const toggleExpand = (chinese: string) => {
    setExpandedWord((prev) => (prev === chinese ? null : chinese));
  };

  const renderSentence = (
    sentenceRef: SentenceRef,
    targetChinese: string,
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
              const isTarget = w.chinese === targetChinese;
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
    const isExpanded = expandedWord === item.chinese;
    const isLearnedEntry = filterMode === 'learned';

    return (
      <View style={styles.card}>
        <Pressable
          onPress={() => toggleExpand(item.chinese)}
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
                  if (isLearnedEntry) {
                    unmarkLearned(item.chinese);
                  } else {
                    setConfirmWord(item);
                  }
                }}
                style={({ pressed }) => [
                  styles.learnedIconButton,
                  pressed && styles.pressed,
                ]}
                accessibilityLabel={isLearnedEntry ? 'Mark as still learning' : 'Mark as learned'}
              >
                <Ionicons
                  name={isLearnedEntry ? 'refresh-outline' : 'checkmark-circle-outline'}
                  size={22}
                  color={Colors.primary}
                />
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
              renderSentence(ref, item.chinese, i, item.sentences.length),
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
        keyExtractor={(item) => item.chinese}
        ListHeaderComponent={
          <>
            <Text style={styles.header}>Vocab Review</Text>
            <View style={styles.filterRow}>
              <Pressable
                onPress={() => setFilterMode('learning')}
                style={({ pressed }) => [
                  styles.filterTab,
                  filterMode === 'learning' && styles.filterTabActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    filterMode === 'learning' && styles.filterTabTextActive,
                  ]}
                >
                  Learning ({vocabByMode.learning.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setFilterMode('learned')}
                style={({ pressed }) => [
                  styles.filterTab,
                  filterMode === 'learned' && styles.filterTabActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    filterMode === 'learned' && styles.filterTabTextActive,
                  ]}
                >
                  Learned ({vocabByMode.learned.length})
                </Text>
              </Pressable>
            </View>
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
              {filterMode === 'learning'
                ? 'No words being learned yet. Start reading stories to build your vocabulary!'
                : 'No learned words yet. Tap "I know this word" on words you have mastered.'}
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
                      markLearned(confirmWord.chinese);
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
  filterRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 4,
    marginBottom: 12,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 7,
  },
  filterTabActive: {
    backgroundColor: Colors.primary,
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  filterTabTextActive: {
    color: Colors.textLight,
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
