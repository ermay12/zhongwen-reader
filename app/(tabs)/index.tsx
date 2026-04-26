import BookCard from '@/components/BookCard';
import ContinueBookModal from '@/components/ContinueBookModal';
import CreateMenuFab from '@/components/CreateMenuFab';
import CreateStoryModal from '@/components/CreateStoryModal';
import { sharedModalStyles as ms } from '@/components/sharedModalStyles';
import StartBookModal from '@/components/StartBookModal';
import StoryCard from '@/components/StoryCard';
import { Colors } from '@/constants/theme';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserBooks } from '@/hooks/useUserBooks';
import { useUserStories } from '@/hooks/useUserStories';
import { Book } from '@/types/book';
import { Story } from '@/types/story';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

type HomeItem =
  | { kind: 'story'; story: Story }
  | { kind: 'book'; book: Book };

type PendingDelete =
  | { kind: 'story'; story: Story }
  | { kind: 'book'; book: Book };

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const {
    allStories,
    userStories,
    removeUserStory,
    getStoryById,
    isLoaded: userStoriesLoaded,
  } = useUserStories();
  const { userBooks, removeBook, isLoaded: userBooksLoaded } = useUserBooks();

  const [createStoryVisible, setCreateStoryVisible] = useState(false);
  const [startBookVisible, setStartBookVisible] = useState(false);
  const [continueBookVisible, setContinueBookVisible] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const userStoryIds = useMemo(() => new Set(userStories.map((s) => s.id)), [userStories]);
  const hasContinuableBook = useMemo(
    () => userBooks.some((b) => b.chapterStoryIds.length < b.chapters.length),
    [userBooks],
  );

  const homeItems = useMemo<HomeItem[]>(() => {
    // Chapter stories shouldn't appear standalone — they're consolidated under their book.
    const inBookStoryIds = new Set<string>();
    for (const b of userBooks) {
      for (const sid of b.chapterStoryIds) inBookStoryIds.add(sid);
    }
    const standaloneStories = allStories.filter((s) => !inBookStoryIds.has(s.id));

    const items: HomeItem[] = [
      ...userBooks.map((book) => ({ kind: 'book' as const, book })),
      ...standaloneStories.map((story) => ({ kind: 'story' as const, story })),
    ];

    // Rank: in-progress (0), not-started (1), completed (2). Sort stable within rank.
    const isStoryCompleted = (s: Story) =>
      hasProgress(s.id) && getProgress(s.id) >= s.sentences.length - 1;

    const isBookCompleted = (b: Book) => {
      if (b.chapterStoryIds.length < b.chapters.length) return false;
      // All chapters written — book is completed when the last chapter is fully read.
      const lastId = b.chapterStoryIds[b.chapterStoryIds.length - 1];
      const lastStory = lastId ? getStoryById(lastId) : undefined;
      if (!lastStory) return false;
      return getProgress(lastStory.id) >= lastStory.sentences.length - 1;
    };

    const rank = (item: HomeItem): number => {
      if (item.kind === 'story') {
        const s = item.story;
        const started = hasProgress(s.id);
        const completed = started && isStoryCompleted(s);
        return completed ? 2 : started ? 0 : 1;
      }
      // Books always have at least chapter 1 written, so they're never "not started".
      return isBookCompleted(item.book) ? 2 : 0;
    };

    return items.sort((a, b) => rank(a) - rank(b));
  }, [userBooks, allStories, hasProgress, getProgress, getStoryById]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    try {
      if (target.kind === 'story') {
        await removeUserStory(target.story.id);
      } else {
        const chapterIds = await removeBook(target.book.id);
        for (const sid of chapterIds) {
          await removeUserStory(sid);
        }
      }
    } catch (e) {
      console.error('Failed to delete', e);
    }
  };

  if (!progressLoaded || !userStoriesLoaded || !userBooksLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={homeItems}
        keyExtractor={(item) =>
          item.kind === 'story' ? `story:${item.story.id}` : `book:${item.book.id}`
        }
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={<Text style={styles.header}>Choose a story</Text>}
        renderItem={({ item }) =>
          item.kind === 'story' ? (
            <StoryCard
              story={item.story}
              progress={getProgress(item.story.id)}
              started={hasProgress(item.story.id)}
              onPress={() => router.push(`/story/${item.story.id}` as any)}
              onDelete={
                userStoryIds.has(item.story.id)
                  ? () => setPendingDelete({ kind: 'story', story: item.story })
                  : undefined
              }
            />
          ) : (
            <BookCardItem
              book={item.book}
              onPress={() => router.push(`/book/${item.book.id}` as any)}
              onDelete={() => setPendingDelete({ kind: 'book', book: item.book })}
            />
          )
        }
      />

      <CreateMenuFab
        hasContinuableBook={hasContinuableBook}
        onCreateStory={() => setCreateStoryVisible(true)}
        onStartBook={() => setStartBookVisible(true)}
        onContinueBook={() => setContinueBookVisible(true)}
      />

      <CreateStoryModal
        visible={createStoryVisible}
        onClose={() => setCreateStoryVisible(false)}
      />
      <StartBookModal
        visible={startBookVisible}
        onClose={() => setStartBookVisible(false)}
      />
      <ContinueBookModal
        visible={continueBookVisible}
        onClose={() => setContinueBookVisible(false)}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
      >
        <Pressable style={styles.deleteBackdrop} onPress={() => setPendingDelete(null)}>
          <Pressable style={styles.deleteCard} onPress={() => {}}>
            {pendingDelete && (
              <>
                <Text style={styles.deleteTitle}>
                  {pendingDelete.kind === 'story' ? 'Delete story?' : 'Delete book?'}
                </Text>
                <Text style={styles.deleteMessage}>
                  {pendingDelete.kind === 'story'
                    ? `This will remove "${pendingDelete.story.titleTranslation}" and its references in the dictionary.`
                    : `This will remove "${pendingDelete.book.titleTranslation}", its ${pendingDelete.book.chapterStoryIds.length} written chapter${pendingDelete.book.chapterStoryIds.length === 1 ? '' : 's'}, and all dictionary references.`}
                </Text>
                <View style={ms.buttonRow}>
                  <Pressable
                    onPress={() => setPendingDelete(null)}
                    style={({ pressed }) => [ms.secondaryButton, pressed && ms.pressed]}
                  >
                    <Text style={ms.secondaryButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleConfirmDelete}
                    style={({ pressed }) => [ms.destructiveButton, pressed && ms.pressed]}
                  >
                    <Text style={ms.destructiveButtonText}>Delete</Text>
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

/**
 * Wraps BookCard with the per-book progress lookups so the home screen render
 * stays light (no inline reduce on every list item).
 */
function BookCardItem({
  book,
  onPress,
  onDelete,
}: {
  book: Book;
  onPress: () => void;
  onDelete: () => void;
}) {
  const { getStoryById } = useUserStories();
  const { hasProgress, getProgress } = useStoryProgress();

  let chaptersCompleted = 0;
  let readingChapter: number | null = null;
  for (let i = 0; i < book.chapterStoryIds.length; i++) {
    const story = getStoryById(book.chapterStoryIds[i]);
    if (!story) continue;
    if (hasProgress(story.id)) {
      const progress = getProgress(story.id);
      if (progress >= story.sentences.length - 1) {
        chaptersCompleted++;
      } else if (readingChapter === null) {
        readingChapter = i + 1;
      }
    }
  }

  const completed =
    book.chapterStoryIds.length === book.chapters.length &&
    chaptersCompleted === book.chapters.length;

  return (
    <BookCard
      book={book}
      readingChapter={readingChapter}
      chaptersCompleted={chaptersCompleted}
      completed={completed}
      onPress={onPress}
      onDelete={onDelete}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  listContent: {
    padding: 16,
    paddingBottom: 96,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 16,
  },
  deleteBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  deleteCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  deleteTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
  },
  deleteMessage: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginVertical: 12,
  },
});
