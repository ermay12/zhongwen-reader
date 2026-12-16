import BookCard from '@/components/BookCard';
import CreateBookModal from '@/components/CreateBookModal';
import CreateMenuFab from '@/components/CreateMenuFab';
import CreateStoryModal from '@/components/CreateStoryModal';
import { useSharedModalStyles } from '@/components/sharedModalStyles';
import StoryCard from '@/components/StoryCard';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { stories as staticStories } from '@/data/storyIndex';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserBooks } from '@/hooks/useUserBooks';
import { useUserStories } from '@/hooks/useUserStories';
import {
  buildHomeSections,
  HomeEntry,
  HomeSection,
} from '@/lib/homeSections';
import { Book } from '@/types/book';
import { Story } from '@/types/story';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';

type PendingDelete =
  | { kind: 'story'; story: Story }
  | { kind: 'book'; book: Book };

export default function HomeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const ms = useSharedModalStyles();
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const {
    userStories,
    removeUserStory,
    getStoryById,
    isLoaded: userStoriesLoaded,
  } = useUserStories();
  const { userBooks, removeBook, isLoaded: userBooksLoaded } = useUserBooks();

  const [createStoryVisible, setCreateStoryVisible] = useState(false);
  const [createBookVisible, setCreateBookVisible] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const userStoryIds = useMemo(
    () => new Set(userStories.map((s) => s.id)),
    [userStories],
  );

  const sections = useMemo<HomeSection[]>(
    () =>
      buildHomeSections({
        userBooks,
        userStories,
        staticStories,
        hasProgress,
        getProgress,
        getStoryById,
      }),
    [userBooks, userStories, hasProgress, getProgress, getStoryById],
  );

  const showTopHeader = sections.length <= 1;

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

  const renderItem = ({ item }: { item: HomeEntry }) => {
    if (item.kind === 'story') {
      return (
        <StoryCard
          story={item.story}
          progress={getProgress(item.story.id)}
          started={item.status.started}
          onPress={() => router.push(`/story/${item.story.id}` as any)}
          onDelete={
            userStoryIds.has(item.story.id)
              ? () => setPendingDelete({ kind: 'story', story: item.story })
              : undefined
          }
        />
      );
    }
    return (
      <BookCard
        book={item.book}
        readingChapter={item.status.readingChapter}
        chaptersCompleted={item.status.chaptersCompleted}
        completed={item.status.completed}
        onPress={() => router.push(`/book/${item.book.id}` as any)}
        onDelete={() => setPendingDelete({ kind: 'book', book: item.book })}
      />
    );
  };

  if (!progressLoaded || !userStoriesLoaded || !userBooksLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          showTopHeader ? <Text style={styles.header}>Choose a story</Text> : null
        }
        renderSectionHeader={({ section }) => {
          if (showTopHeader) return null;
          const isFirst = section.key === sections[0].key;
          return (
            <Text style={[styles.sectionHeader, !isFirst && styles.sectionHeaderTop]}>
              {section.title}
            </Text>
          );
        }}
        renderItem={renderItem}
      />

      <CreateMenuFab
        onCreateStory={() => setCreateStoryVisible(true)}
        onCreateBook={() => setCreateBookVisible(true)}
      />

      <CreateStoryModal
        visible={createStoryVisible}
        onClose={() => setCreateStoryVisible(false)}
      />
      <CreateBookModal
        visible={createBookVisible}
        onClose={() => setCreateBookVisible(false)}
      />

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

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    padding: 16,
    paddingBottom: 96,
  },
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 16,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: colors.background,
    marginBottom: 12,
  },
  sectionHeaderTop: {
    marginTop: 16,
  },
  deleteBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  deleteCard: {
    backgroundColor: colors.surface,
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
    color: colors.text,
  },
  deleteMessage: {
    fontSize: 14,
    color: colors.textSecondary,
    marginVertical: 12,
  },
}));
