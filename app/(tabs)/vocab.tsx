import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { stories } from '@/data/storyIndex';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useWordStore } from '@/hooks/useWordStore';
import { Sentence } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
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

export default function VocabScreen() {
  const { getWordStatus, isLoaded: wordsLoaded } = useWordStore();
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const [expandedWord, setExpandedWord] = useState<string | null>(null);

  const vocabList = useMemo(() => {
    if (!wordsLoaded || !progressLoaded) return [];

    // 1. Compute finished stories
    const finishedStories = stories.filter(
      (story) =>
        hasProgress(story.id) &&
        getProgress(story.id) >= story.sentences.length - 1,
    );

    // 2. Build vocab map from finished stories
    const vocabMap = new Map<string, VocabEntry>();

    for (const story of finishedStories) {
      for (const sentence of story.sentences) {
        for (const word of sentence.words) {
          // Skip punctuation
          if (word.normalizedPinyin === '') continue;

          // Only include "seen" (learning) words
          if (getWordStatus(word.normalizedPinyin) !== 'seen') continue;

          const existing = vocabMap.get(word.normalizedPinyin);
          if (existing) {
            existing.frequency += 1;
            // Only add each sentence once per word (avoid duplicates if word appears twice in same sentence)
            const alreadyHasSentence = existing.sentences.some(
              (ref) =>
                ref.sentence.chineseText === sentence.chineseText &&
                ref.storyTitle === story.title,
            );
            if (!alreadyHasSentence) {
              existing.sentences.push({ sentence, storyTitle: story.title });
            }
          } else {
            vocabMap.set(word.normalizedPinyin, {
              normalizedPinyin: word.normalizedPinyin,
              chinese: word.chinese,
              displayPinyin: word.displayPinyin,
              english: word.english,
              frequency: 1,
              sentences: [{ sentence, storyTitle: story.title }],
            });
          }
        }
      }
    }

    // 3. Sort by frequency descending
    return Array.from(vocabMap.values()).sort(
      (a, b) => b.frequency - a.frequency,
    );
  }, [wordsLoaded, progressLoaded, getWordStatus, getProgress, hasProgress]);

  if (!wordsLoaded || !progressLoaded) {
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
        key={`${storyTitle}-${sentence.chineseText}`}
        style={[
          styles.sentenceContainer,
          index < total - 1 && styles.sentenceDivider,
        ]}
      >
        <View style={styles.sentencePinyinRow}>
          <Text style={styles.sentencePinyin}>
            {sentence.words.map((w, i) => {
              const isTarget =
                w.normalizedPinyin === targetNormalizedPinyin;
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
              <Text style={styles.pinyin}>{item.displayPinyin}</Text>
              <Text style={styles.english} numberOfLines={1}>
                {item.english}
              </Text>
            </View>
            <View style={styles.cardActions}>
              <TtsButton text={item.chinese} size={20} />
              <View style={styles.frequencyBadge}>
                <Text style={styles.frequencyText}>x{item.frequency}</Text>
              </View>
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
              renderSentence(ref, item.normalizedPinyin, i, item.sentences.length),
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={vocabList}
        keyExtractor={(item) => item.normalizedPinyin}
        ListHeaderComponent={
          <Text style={styles.header}>Vocab Review</Text>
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
    marginBottom: 16,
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
});
