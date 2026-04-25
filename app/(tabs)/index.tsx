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

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const {
    allStories,
    userStories,
    removeUserStory,
    isLoaded: userStoriesLoaded,
  } = useUserStories();
  const { userBooks, isLoaded: userBooksLoaded } = useUserBooks();

  const [createStoryVisible, setCreateStoryVisible] = useState(false);
  const [startBookVisible, setStartBookVisible] = useState(false);
  const [continueBookVisible, setContinueBookVisible] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Story | null>(null);

  const userStoryIds = useMemo(() => new Set(userStories.map((s) => s.id)), [userStories]);
  const hasContinuableBook = useMemo(
    () => userBooks.some((b) => b.chapterStoryIds.length < b.chapters.length),
    [userBooks],
  );

  const sortedStories = useMemo(() => {
    return [...allStories].sort((a, b) => {
      const aStarted = hasProgress(a.id);
      const bStarted = hasProgress(b.id);
      const aCompleted = aStarted && getProgress(a.id) >= a.sentences.length - 1;
      const bCompleted = bStarted && getProgress(b.id) >= b.sentences.length - 1;
      const rank = (started: boolean, completed: boolean) =>
        completed ? 2 : started ? 0 : 1;
      return rank(aStarted, aCompleted) - rank(bStarted, bCompleted);
    });
  }, [allStories, getProgress, hasProgress]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    try {
      await removeUserStory(id);
    } catch (e) {
      console.error('Failed to remove user story', e);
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
        data={sortedStories}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={<Text style={styles.header}>Choose a story</Text>}
        renderItem={({ item }) => (
          <StoryCard
            story={item}
            progress={getProgress(item.id)}
            started={hasProgress(item.id)}
            onPress={() => router.push(`/story/${item.id}` as any)}
            onDelete={userStoryIds.has(item.id) ? () => setPendingDelete(item) : undefined}
          />
        )}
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
                <Text style={styles.deleteTitle}>Delete story?</Text>
                <Text style={styles.deleteMessage}>
                  {`This will remove "${pendingDelete.titleTranslation}" and its references in the dictionary.`}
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
