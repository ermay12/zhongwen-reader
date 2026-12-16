import CharacterLevelModal from '@/components/CharacterLevelModal';
import ConfirmAudioModal from '@/components/ConfirmAudioModal';
import ReadingOptionsModal from '@/components/ReadingOptionsModal';
import SentencePage from '@/components/SentencePage';
import SentenceSlider from '@/components/SentenceSlider';
import WordModal from '@/components/WordModal';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { useDictionary } from '@/hooks/useDictionary';
import { useSentencePlayback } from '@/hooks/useSentencePlayback';
import { useSettings } from '@/hooks/useSettings';
import { bundledNarration } from '@/data/narration';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserStories } from '@/hooks/useUserStories';
import { audioProgressLabel } from '@/lib/audioProgress';
import { AudioGenerationProgress, estimateAudioCost, generateStoryAudio } from '@/lib/generateAudio';
import { Sentence, Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type AudioState =
  | { kind: 'idle' }
  | { kind: 'generating'; progress?: AudioGenerationProgress }
  | { kind: 'error'; message: string };

export default function StoryScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { storyId } = useLocalSearchParams<{ storyId: string }>();
  const { getStoryById, isLoaded: userStoriesLoaded } = useUserStories();
  const story = getStoryById(storyId);
  const navigation = useNavigation();
  const { getProgress, setProgress, isLoaded } = useStoryProgress();
  const { indexSentence } = useDictionary();
  const { width } = useWindowDimensions();
  const { settings, llm } = useSettings();
  const { hasAudio, hasOwnAudio, setAudio, removeAudio } = useStoryAudio();

  const sentences = useMemo(() => story?.sentences ?? [], [story]);
  const playback = useSentencePlayback(storyId, sentences);
  const audioPresent = storyId ? hasAudio(storyId) : false;

  const flatListRef = useRef<FlatList<Sentence>>(null);
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  const [levelWord, setLevelWord] = useState<Word | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [audioState, setAudioState] = useState<AudioState>({ kind: 'idle' });
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);
  const hasScrolledToSaved = useRef(false);

  const costEstimate = useMemo(
    () => (story ? estimateAudioCost(story.sentences) : 0),
    [story],
  );

  const runGenerateAudio = useCallback(async () => {
    if (!story || !storyId) return;
    if (audioState.kind === 'generating') return;
    setAudioState({ kind: 'generating' });
    try {
      const result = await generateStoryAudio(
        storyId,
        story.sentences,
        llm.apiKey,
        settings.elevenLabsVoiceId,
        (progress) => setAudioState({ kind: 'generating', progress }),
      );
      await setAudio(result);
      setAudioState({ kind: 'idle' });
    } catch (e: any) {
      setAudioState({
        kind: 'error',
        message: e?.message ?? 'Failed to generate audio.',
      });
    }
  }, [audioState.kind, setAudio, llm.apiKey, settings.elevenLabsVoiceId, story, storyId]);

  const handleGenerateAudioFromOptions = useCallback(() => {
    if (audioState.kind === 'generating') return;
    setOptionsVisible(false);
    setConfirmVisible(true);
  }, [audioState.kind]);

  const handleClearAudio = useCallback(async () => {
    if (!storyId) return;
    setOptionsVisible(false);
    playback.stop();
    await removeAudio(storyId);
  }, [storyId, playback, removeAudio]);

  const handleOpenOptions = useCallback(() => {
    setOptionsVisible(true);
  }, []);

  const handleConfirm = useCallback(() => {
    setConfirmVisible(false);
    runGenerateAudio();
  }, [runGenerateAudio]);

  const handleOpenSettings = useCallback(() => {
    setConfirmVisible(false);
    router.push('/settings' as any);
  }, []);

  useEffect(() => {
    if (!story) return;
    navigation.setOptions({
      title: story.title,
      headerRight: () => (
        <Pressable
          onPress={handleOpenOptions}
          style={({ pressed }) => [
            styles.headerButton,
            pressed && styles.headerButtonPressed,
          ]}
          accessibilityLabel="Reading options"
        >
          {audioState.kind === 'generating' ? (
            <ActivityIndicator size="small" color={colors.textLight} />
          ) : (
            <Ionicons name="options-outline" size={22} color={colors.textLight} />
          )}
        </Pressable>
      ),
    });
  }, [story, navigation, audioState.kind, handleOpenOptions, colors, styles]);

  // Scroll to saved progress once loaded
  useEffect(() => {
    if (isLoaded && storyId && story && !hasScrolledToSaved.current) {
      const saved = Math.max(
        0,
        Math.min(getProgress(storyId), story.sentences.length - 1),
      );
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

  const handlePageChange = useCallback(
    (index: number) => {
      setCurrentPage(index);
      if (storyId && story) {
        setProgress(storyId, index);
        indexSentence(storyId, index, story.sentences[index].words);
      }
      if (story && settings.autoPlayOnPage) {
        playback.play(index);
      }
    },
    [storyId, setProgress, story, playback, indexSentence, settings.autoPlayOnPage],
  );

  const handleSliderPreview = useCallback(
    (index: number) => {
      if (index === currentPage) return;
      setCurrentPage(index);
      flatListRef.current?.scrollToIndex({ index, animated: false });
    },
    [currentPage],
  );

  const handleSliderCommit = useCallback(
    (index: number) => {
      flatListRef.current?.scrollToIndex({ index, animated: false });
      handlePageChange(index);
    },
    [handlePageChange],
  );

  const handleWordPress = useCallback((word: Word) => {
    setSelectedWord(word);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedWord(null);
  }, []);

  const handleCloseLevels = useCallback(() => {
    setLevelWord(null);
  }, []);

  const handleOpenCharacterLevels = useCallback((w: Word) => {
    setSelectedWord(null);
    setLevelWord(w);
  }, []);

  if (!isLoaded || !userStoriesLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.tint} />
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
        onIndexChange={handleSliderPreview}
        onIndexCommit={handleSliderCommit}
      />

      {audioState.kind === 'generating' && (
        <View style={styles.audioBanner}>
          <ActivityIndicator size="small" color={colors.tint} />
          <Text style={styles.audioBannerText}>
            {audioProgressLabel(audioState.progress)}
          </Text>
        </View>
      )}
      {audioState.kind === 'error' && (
        <Pressable
          onPress={() => setAudioState({ kind: 'idle' })}
          style={styles.audioErrorBanner}
        >
          <Ionicons name="warning-outline" size={16} color={colors.wordWritingText} />
          <Text style={styles.audioErrorText}>{audioState.message}</Text>
          <Ionicons name="close" size={16} color={colors.wordWritingText} />
        </Pressable>
      )}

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
          if (index !== currentPage) {
            handlePageChange(index);
          }
        }}
        renderItem={({ item, index }) => (
          <View style={{ width }}>
            <SentencePage
              sentence={item}
              onWordPress={handleWordPress}
              onPlaySentence={() => playback.play(index)}
            />
          </View>
        )}
      />

      <WordModal
        word={selectedWord}
        onClose={handleCloseModal}
        onOpenCharacterLevels={handleOpenCharacterLevels}
      />
      <CharacterLevelModal
        word={levelWord}
        onClose={handleCloseLevels}
        onDone={handleCloseLevels}
      />
      <ReadingOptionsModal
        visible={optionsVisible}
        onClose={() => setOptionsVisible(false)}
        onGenerateAudio={handleGenerateAudioFromOptions}
        audioPresent={audioPresent}
        onClearAudio={storyId && hasOwnAudio(storyId) ? handleClearAudio : undefined}
        clearAudioLabel={
          storyId && storyId in bundledNarration
            ? 'Clear my audio (use the built-in one)'
            : undefined
        }
      />
      <ConfirmAudioModal
        visible={confirmVisible}
        storyLabel={story.titleTranslation || story.title}
        sentenceCount={story.sentences.length}
        costEstimate={costEstimate}
        voiceId={settings.elevenLabsVoiceId}
        alreadyHasAudio={audioPresent}
        apiKeyReady={!!llm.apiKey}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmVisible(false)}
        onOpenSettings={handleOpenSettings}
      />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 18,
    color: colors.textSecondary,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  headerButtonPressed: {
    opacity: 0.6,
  },
  audioBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.translationBg,
  },
  audioBannerText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '500',
  },
  audioErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.errorBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.wordWritingText,
  },
  audioErrorText: {
    flex: 1,
    color: colors.wordWritingText,
    fontSize: 13,
    fontWeight: '600',
  },
}));
