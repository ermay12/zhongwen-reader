import BookFlowProgress from '@/components/BookFlowProgress';
import ConfirmAudioModal from '@/components/ConfirmAudioModal';
import ReadingOptionsModal from '@/components/ReadingOptionsModal';
import { sharedModalStyles as ms } from '@/components/sharedModalStyles';
import { Colors } from '@/constants/theme';
import { useBookFlow } from '@/hooks/useBookFlow';
import { useSettings } from '@/hooks/useSettings';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserBooks } from '@/hooks/useUserBooks';
import { useUserStories } from '@/hooks/useUserStories';
import { audioProgressLabel } from '@/lib/audioProgress';
import { AudioGenerationProgress, estimateAudioCredits, generateStoryAudio } from '@/lib/generateAudio';
import { ChapterSummary } from '@/types/book';
import { Story } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const ONES = ['', 'yī', 'èr', 'sān', 'sì', 'wǔ', 'liù', 'qī', 'bā', 'jiǔ'];

/** Pinyin number with title-case first letter, supporting 1–99. */
function numberPinyin(n: number): string {
  let raw: string;
  if (n < 1 || n > 99) return String(n);
  if (n < 10) raw = ONES[n];
  else if (n === 10) raw = 'shí';
  else if (n < 20) raw = 'shí' + ONES[n - 10];
  else if (n % 10 === 0) raw = ONES[n / 10] + 'shí';
  else raw = ONES[Math.floor(n / 10)] + 'shí' + ONES[n % 10];
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function chapterLabel(n: number): string {
  return `Dì ${numberPinyin(n)} Zhāng (Chapter ${n})`;
}

type ResumeTarget = {
  story: Story;
  chapterNumber: number;
  /** Sentence index the reader will open at. */
  progress: number;
  sentenceCount: number;
  state: 'in-progress' | 'unread' | 'completed';
};

/**
 * Where the header "Continue reading" button jumps to: the first written chapter
 * that's started but unfinished, else the first unread chapter, else the last
 * written chapter (everything is read, so the button re-reads it).
 */
function pickResumeChapter(
  chapterStoryIds: string[],
  getStoryById: (id: string) => Story | undefined,
  hasProgress: (id: string) => boolean,
  getProgress: (id: string) => number,
): ResumeTarget | null {
  let lastRead: ResumeTarget | null = null;

  for (let i = 0; i < chapterStoryIds.length; i++) {
    const story = getStoryById(chapterStoryIds[i]);
    if (!story) continue;
    const sentenceCount = story.sentences.length;
    const started = hasProgress(story.id);
    const progress = started ? Math.min(getProgress(story.id), Math.max(sentenceCount - 1, 0)) : 0;
    const completed = started && progress >= sentenceCount - 1;
    const base = { story, chapterNumber: i + 1, progress, sentenceCount };

    if (!started) return { ...base, state: 'unread' };
    if (!completed) return { ...base, state: 'in-progress' };
    lastRead = { ...base, state: 'completed' };
  }

  return lastRead;
}

export default function BookDetailScreen() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { getBookById } = useUserBooks();
  const { getStoryById } = useUserStories();
  const { getProgress, hasProgress } = useStoryProgress();
  const { flow, isBusy, continueBook, reset } = useBookFlow();
  const { settings } = useSettings();
  const { hasAudio, setAudio } = useStoryAudio();

  // Per-chapter audio-only generation state, keyed by storyId.
  const [audioGen, setAudioGen] = useState<Map<string, AudioGenerationProgress | null>>(
    new Map(),
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  // Story currently pending confirmation for after-the-fact audio generation.
  const [confirmStory, setConfirmStory] = useState<Story | null>(null);
  const [optionsVisible, setOptionsVisible] = useState(false);

  const elevenLabsReady = !!settings.elevenLabsApiKey;

  // Reset transient flow state when leaving the screen so re-entering doesn't
  // show a stale "Wrote …" or error message from a previous visit.
  useEffect(() => {
    return () => reset();
  }, [reset]);

  const book = getBookById(bookId);

  const requestAudioGeneration = useCallback((story: Story) => {
    if (audioGen.has(story.id)) return;
    setAudioError(null);
    setConfirmStory(story);
  }, [audioGen]);

  const runAudioGeneration = useCallback(
    async (story: Story) => {
      if (audioGen.has(story.id)) return;
      const track = (progress: AudioGenerationProgress | null) =>
        setAudioGen((prev) => new Map(prev).set(story.id, progress));
      track(null);
      try {
        const result = await generateStoryAudio(
          story.id,
          story.sentences,
          settings.elevenLabsApiKey,
          settings.elevenLabsVoiceId,
          track,
        );
        await setAudio(result);
      } catch (e: any) {
        setAudioError(e?.message ?? 'Failed to generate audio.');
      } finally {
        setAudioGen((prev) => {
          if (!prev.has(story.id)) return prev;
          const next = new Map(prev);
          next.delete(story.id);
          return next;
        });
      }
    },
    [audioGen, setAudio, settings.elevenLabsApiKey, settings.elevenLabsVoiceId],
  );

  const handleConfirmAudio = useCallback(() => {
    const target = confirmStory;
    setConfirmStory(null);
    if (target) runAudioGeneration(target);
  }, [confirmStory, runAudioGeneration]);

  const handleOpenSettings = useCallback(() => {
    setConfirmStory(null);
    router.push('/settings' as any);
  }, []);

  if (!book) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <Stack.Screen options={{ title: 'Book' }} />
        <Text style={styles.emptyText}>Book not found.</Text>
      </SafeAreaView>
    );
  }

  const total = book.chapters.length;
  const writtenCount = book.chapterStoryIds.length;
  const nextUnwrittenIdx = writtenCount < total ? writtenCount : -1;

  const resume = pickResumeChapter(book.chapterStoryIds, getStoryById, hasProgress, getProgress);
  const resumeLabel = resume
    ? resume.state === 'in-progress'
      ? `Continue Ch. ${resume.chapterNumber} · ${resume.progress + 1}/${resume.sentenceCount}`
      : resume.state === 'unread'
        ? `Start Ch. ${resume.chapterNumber}`
        : `Re-read Ch. ${resume.chapterNumber}`
    : '';

  const handleContinue = async () => {
    await continueBook(book);
  };

  const isProgress = flow.kind === 'storyboard' || flow.kind === 'chapter' || flow.kind === 'audio';

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: book.titleTranslation,
          headerRight: () => (
            <Pressable
              onPress={() => setOptionsVisible(true)}
              style={({ pressed }) => [
                styles.headerButton,
                pressed && styles.headerButtonPressed,
              ]}
              accessibilityLabel="Reading options"
            >
              <Ionicons name="options-outline" size={22} color={Colors.textLight} />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.titleEn}>{book.titleTranslation}</Text>
        <Text style={styles.titlePinyin}>{book.title}</Text>
        <Text style={styles.meta}>
          {`${writtenCount} of ${total} chapters written`}
        </Text>

        {resume && (
          <Pressable
            onPress={() => router.push(`/story/${resume.story.id}` as any)}
            style={({ pressed }) => [styles.resumeButton, pressed && ms.pressed]}
            accessibilityLabel={resumeLabel}
          >
            <Ionicons
              name={resume.state === 'in-progress' ? 'play' : 'book-outline'}
              size={16}
              color={Colors.textLight}
            />
            <Text style={styles.resumeButtonText}>{resumeLabel}</Text>
          </Pressable>
        )}

        {book.chapters.map((chapter, idx) => {
          const storyId = book.chapterStoryIds[idx];
          const story = storyId ? getStoryById(storyId) : undefined;
          const audioReady = storyId ? hasAudio(storyId) : false;
          const audioBusy = storyId ? audioGen.has(storyId) : false;
          const audioStatus = audioBusy
            ? audioProgressLabel((storyId && audioGen.get(storyId)) || undefined)
            : undefined;
          const isWritingThis = idx === nextUnwrittenIdx && isProgress;
          return (
            <ChapterRow
              key={`${idx}-${storyId ?? 'unwritten'}`}
              chapter={chapter}
              chapterNumber={idx + 1}
              story={story}
              isNextUnwritten={idx === nextUnwrittenIdx}
              isCurrent={!!storyId && resume?.story.id === storyId}
              hasProgress={story ? hasProgress(story.id) : false}
              progress={story ? getProgress(story.id) : 0}
              writeBusy={isBusy}
              writeFlow={isWritingThis ? flow : undefined}
              audioReady={audioReady}
              audioBusy={audioBusy}
              audioStatus={audioStatus}
              elevenLabsReady={elevenLabsReady}
              onRead={story ? () => router.push(`/story/${story.id}` as any) : undefined}
              onWrite={idx === nextUnwrittenIdx ? handleContinue : undefined}
              onGenerateAudio={
                story && !audioReady ? () => requestAudioGeneration(story) : undefined
              }
            />
          );
        })}

        {flow.kind === 'error' && (
          <Text style={[ms.errorText, styles.flowMessage]}>{flow.message}</Text>
        )}
        {flow.kind === 'success' && (
          <Text style={styles.flowSuccess}>{`Wrote "${flow.title}".`}</Text>
        )}
        {audioError && (
          <Text style={[ms.errorText, styles.flowMessage]}>{audioError}</Text>
        )}
      </ScrollView>
      <ReadingOptionsModal
        visible={optionsVisible}
        onClose={() => setOptionsVisible(false)}
      />
      <ConfirmAudioModal
        visible={!!confirmStory}
        storyLabel={confirmStory?.titleTranslation || confirmStory?.title || ''}
        sentenceCount={confirmStory?.sentences.length ?? 0}
        creditEstimate={confirmStory ? estimateAudioCredits(confirmStory.sentences) : 0}
        voiceId={settings.elevenLabsVoiceId}
        alreadyHasAudio={confirmStory ? hasAudio(confirmStory.id) : false}
        apiKeyReady={elevenLabsReady}
        onConfirm={handleConfirmAudio}
        onCancel={() => setConfirmStory(null)}
        onOpenSettings={handleOpenSettings}
      />
    </SafeAreaView>
  );
}

interface ChapterRowProps {
  chapter: ChapterSummary;
  chapterNumber: number;
  story: Story | undefined;
  isNextUnwritten: boolean;
  /** The chapter the header resume button points at — the only filled read button. */
  isCurrent: boolean;
  hasProgress: boolean;
  progress: number;
  writeBusy: boolean;
  writeFlow?: import('@/hooks/useBookFlow').BookFlowState;
  audioReady: boolean;
  audioBusy: boolean;
  /** Status line while this chapter's audio is generating. */
  audioStatus?: string;
  elevenLabsReady: boolean;
  onRead?: () => void;
  onWrite?: () => Promise<void>;
  onGenerateAudio?: () => void;
}

function ChapterRow({
  chapter,
  chapterNumber,
  story,
  isNextUnwritten,
  isCurrent,
  hasProgress,
  progress,
  writeBusy,
  writeFlow,
  audioReady,
  audioBusy,
  audioStatus,
  elevenLabsReady,
  onRead,
  onWrite,
  onGenerateAudio,
}: ChapterRowProps) {
  const isWritten = !!story;
  const sentenceCount = story?.sentences.length ?? 0;
  const completed = isWritten && hasProgress && progress >= sentenceCount - 1;
  const inProgress = isWritten && hasProgress && !completed;

  return (
    <View style={styles.chapterCard}>
      <View style={styles.chapterHeader}>
        <Text style={styles.chapterNumber}>{chapterLabel(chapterNumber)}</Text>
        {audioReady && (
          <Ionicons name="musical-notes" size={16} color={Colors.primary} />
        )}
        {completed && (
          <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />
        )}
        {inProgress && <View style={styles.inProgressDot} />}
      </View>
      <Text style={styles.chapterTitleEn}>{chapter.titleTranslation}</Text>
      <Text style={styles.chapterTitlePinyin}>{chapter.title}</Text>

      {isWritten && onRead ? (
        <Pressable
          onPress={onRead}
          style={({ pressed }) => [
            styles.readButton,
            !isCurrent && styles.readButtonSecondary,
            pressed && ms.pressed,
          ]}
        >
          <Text style={[styles.readButtonText, !isCurrent && styles.readButtonTextSecondary]}>
            {completed
              ? 'Re-read chapter'
              : hasProgress
                ? `Continue reading · ${progress + 1}/${sentenceCount}`
                : 'Read chapter'}
          </Text>
        </Pressable>
      ) : isNextUnwritten && onWrite ? (
        writeFlow ? (
          <View style={styles.writeProgress}>
            <BookFlowProgress flow={writeFlow} />
          </View>
        ) : (
          <Pressable
            onPress={onWrite}
            disabled={writeBusy}
            style={({ pressed }) => [
              styles.writeButton,
              (pressed || writeBusy) && ms.pressed,
            ]}
          >
            <Ionicons name="create-outline" size={16} color={Colors.primary} />
            <Text style={styles.writeButtonText}>Write this chapter</Text>
          </Pressable>
        )
      ) : !isWritten ? (
        <Text style={styles.lockedText}>
          Write the previous chapter first
        </Text>
      ) : null}

      {isWritten && !audioReady && onGenerateAudio && (
        <Pressable
          onPress={onGenerateAudio}
          disabled={audioBusy || !elevenLabsReady}
          style={({ pressed }) => [
            styles.audioGenButton,
            (pressed || audioBusy || !elevenLabsReady) && ms.pressed,
          ]}
        >
          {audioBusy ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <Ionicons name="musical-notes-outline" size={14} color={Colors.primary} />
          )}
          <Text style={styles.audioGenButtonText}>
            {audioBusy ? (audioStatus ?? 'Generating audio…') : 'Generate audio'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  titleEn: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  titlePinyin: {
    fontSize: 18,
    color: Colors.textSecondary,
  },
  meta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  resumeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 4,
    marginBottom: 4,
  },
  resumeButtonText: {
    color: Colors.textLight,
    fontSize: 15,
    fontWeight: '700',
  },
  descriptionCard: {
    backgroundColor: Colors.surface,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    marginVertical: 4,
  },
  descriptionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  descriptionText: {
    fontSize: 14,
    color: Colors.text,
    lineHeight: 20,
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
  chapterCard: {
    backgroundColor: Colors.surface,
    padding: 14,
    borderRadius: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chapterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chapterNumber: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  inProgressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.accent,
  },
  chapterTitleEn: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  },
  chapterTitlePinyin: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  readButton: {
    backgroundColor: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 6,
  },
  readButtonText: {
    color: Colors.textLight,
    fontSize: 14,
    fontWeight: '600',
  },
  readButtonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  readButtonTextSecondary: {
    color: Colors.primary,
    fontWeight: '500',
  },
  writeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.translationBg,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 6,
  },
  writeButtonText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  writeProgress: {
    marginTop: 6,
    paddingVertical: 12,
    backgroundColor: Colors.translationBg,
    borderRadius: 8,
  },
  lockedText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginTop: 6,
  },
  audioGenButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 6,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  audioGenButtonText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  flowMessage: {
    marginTop: 8,
  },
  flowSuccess: {
    fontSize: 14,
    color: Colors.primary,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  emptyText: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
    padding: 24,
  },
});
