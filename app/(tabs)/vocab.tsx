import CharacterLevelModal from '@/components/CharacterLevelModal';
import WordModal, { STATUS_LABEL } from '@/components/WordModal';
import { makeStyles, useColors } from '@/hooks/useTheme';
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
  ScrollView,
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

type FilterMode = 'all' | 'seen' | 'learned';

const FILTER_OPTIONS: { key: FilterMode; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'seen', label: 'Learning' },
  { key: 'learned', label: 'Learned' },
];

const EMPTY_TEXT: Record<FilterMode, string> = {
  all: 'No words yet. Start reading stories to build your vocabulary!',
  seen: 'No words being learned yet. Start reading stories to build your vocabulary!',
  learned: 'No learned words yet. Tap "I know this word" on words you have mastered.',
};

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export default function VocabScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { seenWordsSet, learnedWordsSet, getWordStatus, isLoaded: wordsLoaded } = useWordStore();
  const { isLoaded: progressLoaded } = useStoryProgress();
  const { lookupWords } = useDictionary();
  const { getStoryById, isLoaded: userStoriesLoaded } = useUserStories();

  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [vocab, setVocab] = useState<VocabEntry[]>([]);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [levelWord, setLevelWord] = useState<Word | null>(null);

  const counts = useMemo(() => {
    const c: Record<FilterMode, number> = { all: vocab.length, seen: 0, learned: 0 };
    for (const entry of vocab) {
      const status = getWordStatus(entry.chinese);
      if (status === 'seen' || status === 'learned') c[status]++;
    }
    return c;
  }, [vocab, getWordStatus]);

  const filteredVocabList = useMemo(() => {
    let list = vocab;
    if (filterMode !== 'all') {
      list = list.filter((entry) => getWordStatus(entry.chinese) === filterMode);
    }
    const q = stripAccents(searchQuery.trim());
    if (q) {
      const rawQ = searchQuery.trim();
      list = list.filter((entry) =>
        stripAccents(entry.displayPinyin).includes(q) ||
        stripAccents(entry.english).includes(q) ||
        entry.chinese.includes(rawQ)
      );
    }
    return list;
  }, [vocab, filterMode, searchQuery, getWordStatus]);

  useEffect(() => {
    if (!wordsLoaded || !progressLoaded || !userStoriesLoaded) return;

    let cancelled = false;

    async function loadVocab() {
      const allKeys = [...seenWordsSet];

      if (allKeys.length === 0) {
        if (!cancelled) {
          setVocab([]);
          setInitialLoadDone(true);
        }
        return;
      }

      const dictEntries = await lookupWords(allKeys);
      if (cancelled) return;

      const entries: VocabEntry[] = [];
      for (const chinese of allKeys) {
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

      if (!cancelled) {
        setVocab(entries);
        setInitialLoadDone(true);
      }
    }

    loadVocab();
    return () => {
      cancelled = true;
    };
  }, [
    wordsLoaded,
    progressLoaded,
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

  const handleCloseLevels = useCallback(() => {
    setLevelWord(null);
  }, []);

  // Returning from the level picker reopens the word, so the vocab row the user
  // tapped stays on screen instead of dropping them back to the bare list.
  const handleLevelsDone = useCallback((w: Word) => {
    setLevelWord(null);
    setSelectedWord(w);
  }, []);

  const handleOpenCharacterLevels = useCallback((w: Word) => {
    setSelectedWord(null);
    setLevelWord(w);
  }, []);

  if (!wordsLoaded || !progressLoaded || !userStoriesLoaded || !initialLoadDone) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.tint} />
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
          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText}>{STATUS_LABEL[status]}</Text>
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
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {FILTER_OPTIONS.map((option) => {
                const active = filterMode === option.key;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setFilterMode(option.key)}
                    style={({ pressed }) => [
                      styles.filterTab,
                      active && styles.filterTabActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterTabText,
                        active && styles.filterTabTextActive,
                      ]}
                    >
                      {option.label} ({counts[option.key]})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {vocab.length > 0 && (
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={18} color={colors.textSecondary} style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search pinyin, english, or chinese..."
                  placeholderTextColor={colors.textSecondary}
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
              color={colors.border}
            />
            <Text style={styles.emptyText}>{EMPTY_TEXT[filterMode]}</Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
      />

      <WordModal
        word={selectedWord}
        onClose={handleCloseModal}
        onOpenCharacterLevels={handleOpenCharacterLevels}
      />
      <CharacterLevelModal
        word={levelWord}
        onClose={handleCloseLevels}
        onDone={handleLevelsDone}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: colors.background,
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
    color: colors.text,
    marginBottom: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    marginBottom: 12,
  },
  filterTab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterTabTextActive: {
    color: colors.textLight,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    marginBottom: 14,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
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
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
    padding: 14,
  },
  cardPressed: {
    backgroundColor: colors.translationBg,
  },
  chinese: {
    fontSize: 28,
    fontWeight: '600',
    color: colors.text,
  },
  pinyinEnglishColumn: {
    flex: 1,
    gap: 2,
  },
  pinyin: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  english: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  frequencyText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  trailingColumn: {
    alignItems: 'flex-end',
    gap: 4,
  },
  statusBadge: {
    backgroundColor: colors.translationBg,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
}));
