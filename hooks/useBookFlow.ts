import { useCallback, useState } from 'react';
import { useSettings } from '@/hooks/useSettings';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { useUserBooks } from '@/hooks/useUserBooks';
import { useUserStories } from '@/hooks/useUserStories';
import { AudioGenerationProgress, generateStoryAudio } from '@/lib/generateAudio';
import { generateChapter, generateStoryboard } from '@/lib/generateBook';
import { Book } from '@/types/book';

export type BookFlowState =
  | { kind: 'idle' }
  | { kind: 'storyboard' }
  | {
      kind: 'chapter';
      bookTitle: string;
      chapterNumber: number;
      tokenize?: { current: number; total: number };
    }
  | {
      kind: 'audio';
      bookTitle: string;
      chapterNumber: number;
      audio?: AudioGenerationProgress;
    }
  | { kind: 'success'; title: string; bookId: string; storyId: string }
  | { kind: 'error'; message: string };

export interface StartBookArgs {
  description: string;
  chapterCount: number;
  sentencesPerChapter: number;
}

export interface UseBookFlow {
  flow: BookFlowState;
  isBusy: boolean;
  reset: () => void;
  setError: (message: string) => void;
  startBook: (args: StartBookArgs) => Promise<void>;
  continueBook: (book: Book) => Promise<void>;
}

/**
 * Orchestrates the "start a book" and "continue a book" flows: validates inputs,
 * drives the storyboard + chapter generation, and persists results via the user
 * books and user stories stores. Holds a small state machine that the modals
 * render as progress UI.
 */
export function useBookFlow(): UseBookFlow {
  const { settings } = useSettings();
  const { addUserStory, getStoryById } = useUserStories();
  const { addBook, appendChapterId } = useUserBooks();
  const { setAudio } = useStoryAudio();
  const [flow, setFlow] = useState<BookFlowState>({ kind: 'idle' });

  const isBusy =
    flow.kind === 'storyboard' || flow.kind === 'chapter' || flow.kind === 'audio';

  const reset = useCallback(() => setFlow({ kind: 'idle' }), []);
  const setError = useCallback(
    (message: string) => setFlow({ kind: 'error', message }),
    [],
  );

  const startBook = useCallback(
    async ({ description, chapterCount, sentencesPerChapter }: StartBookArgs) => {
      if (isBusy) return;
      const trimmed = description.trim();
      if (!trimmed) {
        setFlow({ kind: 'error', message: 'Please describe the book you want.' });
        return;
      }
      if (!settings.claudeApiKey) {
        setFlow({
          kind: 'error',
          message: 'Set your Claude API key in Settings to create books.',
        });
        return;
      }
      if (!Number.isFinite(chapterCount) || chapterCount < 5 || chapterCount > 30) {
        setFlow({ kind: 'error', message: 'Chapter count must be between 5 and 30.' });
        return;
      }
      if (
        !Number.isFinite(sentencesPerChapter) ||
        sentencesPerChapter < 50 ||
        sentencesPerChapter > 500
      ) {
        setFlow({
          kind: 'error',
          message: 'Sentences per chapter must be between 50 and 500.',
        });
        return;
      }

      setFlow({ kind: 'storyboard' });
      try {
        const book = await generateStoryboard(
          trimmed,
          chapterCount,
          sentencesPerChapter,
          settings.claudeApiKey,
        );
        await addBook(book);
        setFlow({
          kind: 'chapter',
          bookTitle: book.titleTranslation,
          chapterNumber: 1,
        });
        const story = await generateChapter(book, 0, undefined, settings.claudeApiKey, (p) => {
          if (p.phase === 'tokenize') {
            setFlow({
              kind: 'chapter',
              bookTitle: book.titleTranslation,
              chapterNumber: 1,
              tokenize: { current: p.current ?? 0, total: p.total ?? 0 },
            });
          }
        });
        await addUserStory(story);
        await appendChapterId(book.id, story.id);

        if (settings.elevenLabsApiKey && settings.elevenLabsVoiceId) {
          setFlow({
            kind: 'audio',
            bookTitle: book.titleTranslation,
            chapterNumber: 1,
          });
          try {
            const audio = await generateStoryAudio(
              story.id,
              story.sentences,
              settings.elevenLabsApiKey,
              settings.elevenLabsVoiceId,
              (progress) =>
                setFlow({
                  kind: 'audio',
                  bookTitle: book.titleTranslation,
                  chapterNumber: 1,
                  audio: progress,
                }),
            );
            await setAudio(audio);
          } catch (audioErr: any) {
            setFlow({
              kind: 'error',
              message: `Book and chapter saved, but audio generation failed: ${audioErr?.message ?? audioErr}`,
            });
            return;
          }
        }

        setFlow({
          kind: 'success',
          title: book.titleTranslation,
          bookId: book.id,
          storyId: story.id,
        });
      } catch (e: any) {
        setFlow({ kind: 'error', message: e?.message ?? 'Failed to create book.' });
      }
    },
    [
      addBook,
      addUserStory,
      appendChapterId,
      isBusy,
      setAudio,
      settings.claudeApiKey,
      settings.elevenLabsApiKey,
      settings.elevenLabsVoiceId,
    ],
  );

  const continueBook = useCallback(
    async (book: Book) => {
      if (isBusy) return;
      if (!settings.claudeApiKey) {
        setFlow({
          kind: 'error',
          message: 'Set your Claude API key in Settings to write chapters.',
        });
        return;
      }
      const chapterIdx = book.chapterStoryIds.length;
      if (chapterIdx >= book.chapters.length) return;
      const chapterNumber = chapterIdx + 1;

      setFlow({ kind: 'chapter', bookTitle: book.titleTranslation, chapterNumber });
      try {
        const prevId = chapterIdx > 0 ? book.chapterStoryIds[chapterIdx - 1] : undefined;
        const prevStory = prevId ? getStoryById(prevId) : undefined;
        if (chapterIdx > 0 && !prevStory) {
          throw new Error('Previous chapter is missing — try again later.');
        }
        const story = await generateChapter(
          book,
          chapterIdx,
          prevStory,
          settings.claudeApiKey,
          (p) => {
            if (p.phase === 'tokenize') {
              setFlow({
                kind: 'chapter',
                bookTitle: book.titleTranslation,
                chapterNumber,
                tokenize: { current: p.current ?? 0, total: p.total ?? 0 },
              });
            }
          },
        );
        await addUserStory(story);
        await appendChapterId(book.id, story.id);

        if (settings.elevenLabsApiKey && settings.elevenLabsVoiceId) {
          setFlow({ kind: 'audio', bookTitle: book.titleTranslation, chapterNumber });
          try {
            const audio = await generateStoryAudio(
              story.id,
              story.sentences,
              settings.elevenLabsApiKey,
              settings.elevenLabsVoiceId,
              (progress) =>
                setFlow({
                  kind: 'audio',
                  bookTitle: book.titleTranslation,
                  chapterNumber,
                  audio: progress,
                }),
            );
            await setAudio(audio);
          } catch (audioErr: any) {
            setFlow({
              kind: 'error',
              message: `Chapter saved, but audio generation failed: ${audioErr?.message ?? audioErr}`,
            });
            return;
          }
        }

        setFlow({
          kind: 'success',
          title: story.titleTranslation,
          bookId: book.id,
          storyId: story.id,
        });
      } catch (e: any) {
        setFlow({ kind: 'error', message: e?.message ?? 'Failed to write chapter.' });
      }
    },
    [
      addUserStory,
      appendChapterId,
      getStoryById,
      isBusy,
      setAudio,
      settings.claudeApiKey,
      settings.elevenLabsApiKey,
      settings.elevenLabsVoiceId,
    ],
  );

  return { flow, isBusy, reset, setError, startBook, continueBook };
}
