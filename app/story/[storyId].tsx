import CharacterWritingModal from '@/components/CharacterWritingModal';
import SentencePage from '@/components/SentencePage';
import SentenceSlider from '@/components/SentenceSlider';
import WordModal from '@/components/WordModal';
import { Colors } from '@/constants/theme';
import { useDictionary } from '@/hooks/useDictionary';
import { useSettings } from '@/hooks/useSettings';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserStories } from '@/hooks/useUserStories';
import { useWordStore } from '@/hooks/useWordStore';
import { Sentence, Word } from '@/types/story';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const WRITING_GATE_DELAY_MS = 5000;

export default function StoryScreen() {
  const { storyId } = useLocalSearchParams<{ storyId: string }>();
  const { getStoryById, isLoaded: userStoriesLoaded } = useUserStories();
  const story = getStoryById(storyId);
  const navigation = useNavigation();
  const { getProgress, setProgress, isLoaded } = useStoryProgress();
  const { indexSentence } = useDictionary();
  const { getWordStatus } = useWordStore();
  const { width } = useWindowDimensions();
  const { settings } = useSettings();

  const flatListRef = useRef<FlatList<Sentence>>(null);
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [writingWord, setWritingWord] = useState<Word | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  // Resets every time the active sentence changes. Practice state is per-visit only:
  // swiping past a sentence doesn't satisfy practice; landing on it for 5s does.
  const [sentencePracticed, setSentencePracticed] = useState<Set<string>>(new Set());
  const [timerElapsed, setTimerElapsed] = useState(false);
  // Banner only appears after the user actually tries to leave without practicing.
  const [showLockBanner, setShowLockBanner] = useState(false);
  const hasScrolledToSaved = useRef(false);

  useEffect(() => {
    if (story) {
      navigation.setOptions({ title: story.title });
    }
  }, [story, navigation]);

  // Scroll to saved progress once loaded
  useEffect(() => {
    if (isLoaded && storyId && story && !hasScrolledToSaved.current) {
      const saved = getProgress(storyId);
      hasScrolledToSaved.current = true;
      if (saved > 0) {
        setCurrentPage(saved);
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({ index: saved, animated: false });
        }, 100);
      }
      indexSentence(storyId, saved, story.sentences[saved].words);
    }
  }, [isLoaded, storyId, story, getProgress, indexSentence]);

  // 5s timer + practice set + banner all reset whenever the current sentence changes.
  useEffect(() => {
    setTimerElapsed(false);
    setSentencePracticed(new Set());
    setShowLockBanner(false);
    const t = setTimeout(() => setTimerElapsed(true), WRITING_GATE_DELAY_MS);
    return () => clearTimeout(t);
  }, [currentPage]);

  // Words in the current sentence that need writing practice and haven't been practiced this session.
  const pendingWritingWords = useMemo(() => {
    if (!story) return [] as string[];
    const sentence = story.sentences[currentPage];
    if (!sentence) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const w of sentence.words) {
      if (!w.chinese || !w.normalizedPinyin) continue;
      if (seen.has(w.chinese)) continue;
      if (getWordStatus(w.chinese) !== 'writing') continue;
      if (sentencePracticed.has(w.chinese)) continue;
      seen.add(w.chinese);
      out.push(w.chinese);
    }
    return out;
  }, [story, currentPage, getWordStatus, sentencePracticed]);

  const isLocked = timerElapsed && pendingWritingWords.length > 0;

  const handlePageChange = useCallback(
    (index: number) => {
      setCurrentPage(index);
      if (storyId && story) {
        setProgress(storyId, index);
        indexSentence(storyId, index, story.sentences[index].words);
      }
      if (story) {
        Speech.stop();
        Speech.speak(story.sentences[index].chineseText, { language: 'zh-CN', rate: settings.sentencePlaybackRate, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });
      }
    },
    [storyId, setProgress, story, settings.ttsVoiceIdentifier, settings.sentencePlaybackRate, indexSentence],
  );

  const handleSliderChange = useCallback(
    (index: number) => {
      if (index === currentPage) return;
      if (isLocked && index > currentPage) {
        setShowLockBanner(true);
        return;
      }
      flatListRef.current?.scrollToIndex({ index, animated: false });
      handlePageChange(index);
    },
    [currentPage, handlePageChange, isLocked],
  );

  const handleWordPress = useCallback((word: Word) => {
    const status = word.chinese ? getWordStatus(word.chinese) : 'new';
    if (status === 'writing') {
      setWritingWord(word);
    } else {
      setSelectedWord(word);
    }
  }, [getWordStatus]);

  const handleCloseModal = useCallback(() => {
    setSelectedWord(null);
  }, []);

  const handleCloseWriting = useCallback(() => {
    setWritingWord(null);
  }, []);

  const handleWritingSubmit = useCallback((w: Word) => {
    setWritingWord(null);
    if (w.chinese) {
      setSentencePracticed((prev) => {
        if (prev.has(w.chinese)) return prev;
        const next = new Set(prev);
        next.add(w.chinese);
        return next;
      });
    }
    setSelectedWord(w);
  }, []);

  const handleStartWritingPractice = useCallback((w: Word) => {
    setSelectedWord(null);
    setWritingWord(w);
  }, []);

  if (!isLoaded || !userStoriesLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!story) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Story not found</Text>
      </View>
    );
  }

  const totalPages = story.sentences.length;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <SentenceSlider
        currentIndex={currentPage}
        totalCount={totalPages}
        onIndexChange={handleSliderChange}
      />

      <FlatList
        ref={flatListRef}
        data={story.sentences}
        keyExtractor={(_, index) => index.toString()}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        onMomentumScrollEnd={(e) => {
          const index = Math.round(e.nativeEvent.contentOffset.x / width);
          if (isLocked && index > currentPage) {
            // Snap back; surface the "practice to continue" banner now that the user tried.
            flatListRef.current?.scrollToIndex({ index: currentPage, animated: true });
            setShowLockBanner(true);
            return;
          }
          if (index !== currentPage) {
            handlePageChange(index);
          }
        }}
        renderItem={({ item, index }) => (
          <View style={{ width }}>
            <SentencePage
              sentence={item}
              onWordPress={handleWordPress}
              practicedSet={index === currentPage ? sentencePracticed : undefined}
              isWritingLocked={index === currentPage && isLocked && showLockBanner}
              pendingWritingWords={index === currentPage ? pendingWritingWords : undefined}
            />
          </View>
        )}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centered: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 18,
    color: Colors.textSecondary,
  },
});
