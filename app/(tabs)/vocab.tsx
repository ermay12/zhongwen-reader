import CharacterWritingModal from '@/components/CharacterWritingModal';
import WordModal, { STAGE_LABEL } from '@/components/WordModal';
import { Colors } from '@/constants/theme';
import { useDictionary } from '@/hooks/useDictionary';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserStories } from '@/hooks/useUserStories';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';
import { WordStatus } from '@/types/words';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

interface VocabEntry {
  chinese: string;
  displayPinyin: string;
  normalizedPinyin: string;
  english: string;
  frequency: number;
}

type FilterMode = 'learning' | 'learned';

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function VocabScreen() {
  const { seenWordsSet, learnedWordsSet, getWordStatus, isLoaded: wordsLoaded } = useWordStore();
  const { isLoaded: progressLoaded } = useStoryProgress();
  const { lookupWords, isReady: dictionaryReady } = useDictionary();
  const { getStoryById, isLoaded: userStoriesLoaded } = useUserStories();

  const [filterMode, setFilterMode] = useState<FilterMode>('learning');
  const [vocabByMode, setVocabByMode] = useState<Record<FilterMode, VocabEntry[]>>({
    learning: [],
    learned: [],
  });
  const [isVocabLoading, setIsVocabLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [writingWord, setWritingWord] = useState<Word | null>(null);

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

      const buildEntries = (keys: string[]): VocabEntry[] => {
        const entries: VocabEntry[] = [];
        for (const chinese of keys) {
          const dictEntry = dictEntries.get(chinese);
          if (!dictEntry) continue;

          let frequency = 0;
          let displayPinyin = '';
          let normalizedPinyin = '';
          let english = '';

          for (const [storyId, indices] of Object.entries(dictEntry)) {
            const story = getStoryById(storyId);
            if (!story) continue;

            for (const si of indices) {
              const sentence = story.sentences[si];
              if (!sentence) continue;
              frequency++;
              if (!displayPinyin) {
                const wordObj = sentence.words.find((w) => w.chinese === chinese);
                if (wordObj) {
                  displayPinyin = wordObj.displayPinyin;
                  normalizedPinyin = wordObj.normalizedPinyin;
                  english = wordObj.english;
                }
              }
            }
          }

          if (frequency > 0) {
            entries.push({ chinese, displayPinyin, normalizedPinyin, english, frequency });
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
    getStoryById,
  ]);

  const handleWordPress = useCallback((entry: VocabEntry) => {
    const word: Word = {
      chinese: entry.chinese,
      displayPinyin: entry.displayPinyin,
      normalizedPinyin: entry.normalizedPinyin,
      english: entry.english,
    };
    setSelectedWord(word);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedWord(null);
  }, []);

  const handleCloseWriting = useCallback(() => {
    setWritingWord(null);
  }, []);

  const handleWritingSubmit = useCallback((w: Word) => {
    setWritingWord(null);
    setSelectedWord(w);
  }, []);

  const handleStartWritingPractice = useCallback((w: Word) => {
    setSelectedWord(null);
    setWritingWord(w);
  }, []);

  if (!wordsLoaded || !progressLoaded || !dictionaryReady || !userStoriesLoaded || isVocabLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const renderItem = ({ item }: { item: VocabEntry }) => {
    const status: WordStatus = getWordStatus(item.chinese);
    return (
      <Pressable
        onPress={() => handleWordPress(item)}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        <Text style={styles.chinese}>{item.chinese}</Text>
        <View style={styles.pinyinEnglishColumn}>
          <Text style={styles.pinyin}>{item.displayPinyin.trim()}</Text>
          <Text style={styles.english} numberOfLines={1}>
            {item.english}
          </Text>
        </View>
        <View style={styles.trailingColumn}>
          <Text style={styles.frequencyText}>×{item.frequency}</Text>
          <View style={styles.stageBadge}>
            <Text style={styles.stageBadgeText}>{STAGE_LABEL[status]}</Text>
          </View>
        </View>
      </Pressable>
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

      <WordModal
        word={selectedWord}
        onClose={handleCloseModal}
        onStartWritingPractice={handleStartWritingPractice}
      />
      <CharacterWritingModal
        word={writingWord}
        onClose={handleCloseWriting}
        onSubmit={handleWritingSubmit}
      />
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
    padding: 14,
  },
  cardPressed: {
    backgroundColor: Colors.translationBg,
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
  frequencyText: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  trailingColumn: {
    alignItems: 'flex-end',
    gap: 4,
  },
  stageBadge: {
    backgroundColor: Colors.translationBg,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stageBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
});
