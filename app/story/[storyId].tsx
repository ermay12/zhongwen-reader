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
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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
  const [writingMode, setWritingMode] = useState<'guided' | 'unguided' | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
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
        // Use setTimeout to ensure FlatList is mounted
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({ index: saved, animated: false });
        }, 100);
      }
      // Index the initial page into the dictionary
      indexSentence(storyId, saved, story.sentences[saved].words);
    }
  }, [isLoaded, storyId, story, getProgress, indexSentence]);

  const handlePageChange = useCallback(
    (index: number) => {
      setCurrentPage(index);
      if (storyId && story) {
        setProgress(storyId, index);
        indexSentence(storyId, index, story.sentences[index].words);
      }
      // Auto-play TTS for the new sentence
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
      flatListRef.current?.scrollToIndex({ index, animated: false });
      handlePageChange(index);
    },
    [currentPage, handlePageChange],
  );

  const handleWordPress = useCallback((word: Word) => {
    const status = word.chinese ? getWordStatus(word.chinese) : 'new';
    if (status === 'writing-guided') {
      setWritingMode('guided');
      setWritingWord(word);
    } else if (status === 'writing-unguided') {
      setWritingMode('unguided');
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
    setWritingMode(null);
  }, []);

  const handleWritingSubmit = useCallback((w: Word) => {
    setWritingWord(null);
    setWritingMode(null);
    setSelectedWord(w);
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
          handlePageChange(index);
        }}
        renderItem={({ item }) => (
          <View style={{ width }}>
            <SentencePage sentence={item} onWordPress={handleWordPress} />
          </View>
        )}
      />

      <WordModal word={selectedWord} onClose={handleCloseModal} />
      <CharacterWritingModal
        word={writingWord}
        mode={writingMode}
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
