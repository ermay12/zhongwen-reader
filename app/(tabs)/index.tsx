import StoryCard from '@/components/StoryCard';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserStories } from '@/hooks/useUserStories';
import { generateStory, GenerationProgress } from '@/lib/generateStory';
import { Story } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

type CreationState =
  | { kind: 'idle' }
  | { kind: 'generating'; progress: GenerationProgress }
  | { kind: 'error'; message: string }
  | { kind: 'success'; title: string };

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const { allStories, userStories, addUserStory, removeUserStory, isLoaded: userStoriesLoaded } = useUserStories();
  const { settings } = useSettings();

  const [createVisible, setCreateVisible] = useState(false);
  const [description, setDescription] = useState('');
  const [sentenceCountInput, setSentenceCountInput] = useState('25');
  const [creation, setCreation] = useState<CreationState>({ kind: 'idle' });
  const [pendingDelete, setPendingDelete] = useState<Story | null>(null);

  const userStoryIds = useMemo(() => new Set(userStories.map((s) => s.id)), [userStories]);

  const sortedStories = useMemo(() => {
    return [...allStories].sort((a, b) => {
      const aStarted = hasProgress(a.id);
      const bStarted = hasProgress(b.id);
      const aCompleted = aStarted && getProgress(a.id) >= a.sentences.length - 1;
      const bCompleted = bStarted && getProgress(b.id) >= b.sentences.length - 1;

      // In-progress first, not-started middle, completed last
      const rank = (started: boolean, completed: boolean) =>
        completed ? 2 : started ? 0 : 1;
      return rank(aStarted, aCompleted) - rank(bStarted, bCompleted);
    });
  }, [allStories, getProgress, hasProgress]);

  const isBusy = creation.kind === 'generating';

  const handleCreate = async () => {
    if (isBusy) return;
    const trimmed = description.trim();
    if (!trimmed) {
      setCreation({ kind: 'error', message: 'Please describe the story you want.' });
      return;
    }
    if (!settings.claudeApiKey) {
      setCreation({
        kind: 'error',
        message: 'Set your Claude API key in Settings to create stories.',
      });
      return;
    }
    const parsedCount = parseInt(sentenceCountInput, 10);
    if (!Number.isFinite(parsedCount) || parsedCount < 5 || parsedCount > 100) {
      setCreation({
        kind: 'error',
        message: 'Story length must be a number between 5 and 100.',
      });
      return;
    }

    setCreation({ kind: 'generating', progress: { phase: 'story' } });
    try {
      const story = await generateStory(trimmed, settings.claudeApiKey, parsedCount, (progress) => {
        setCreation({ kind: 'generating', progress });
      });
      await addUserStory(story);
      setCreation({ kind: 'success', title: story.titleTranslation });
      setDescription('');
    } catch (e: any) {
      setCreation({ kind: 'error', message: e?.message ?? 'Failed to generate story.' });
    }
  };

  const handleCloseModal = () => {
    if (isBusy) return;
    setCreateVisible(false);
    setCreation({ kind: 'idle' });
  };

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

  if (!progressLoaded || !userStoriesLoaded) {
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

      <Pressable
        onPress={() => {
          setCreation({ kind: 'idle' });
          setCreateVisible(true);
        }}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityLabel="Create a new story"
      >
        <Ionicons name="add" size={30} color={Colors.textLight} />
      </Pressable>

      {/* Create Story Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleCloseModal}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create a new story</Text>
              <Pressable onPress={handleCloseModal} disabled={isBusy} hitSlop={8}>
                <Ionicons
                  name="close"
                  size={22}
                  color={isBusy ? Colors.border : Colors.textSecondary}
                />
              </Pressable>
            </View>

            {creation.kind === 'generating' ? (
              <View style={styles.centerBlock}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.statusText}>
                  {creation.progress.phase === 'story'
                    ? 'Writing the story…'
                    : `Tokenizing sentences (${creation.progress.current ?? 0}/${creation.progress.total ?? 0})…`}
                </Text>
              </View>
            ) : creation.kind === 'success' ? (
              <View style={styles.centerBlock}>
                <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
                <Text style={styles.statusText}>{`Created “${creation.title}”.`}</Text>
                <Pressable
                  onPress={handleCloseModal}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryButtonText}>Done</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.textInput}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Describe the story you want. E.g. A short fable about a rabbit and a turtle racing."
                  placeholderTextColor={Colors.textSecondary}
                  multiline
                  editable={!isBusy}
                  textAlignVertical="top"
                />
                <View style={styles.lengthRow}>
                  <Text style={styles.lengthLabel}>Sentences</Text>
                  <TextInput
                    style={styles.lengthInput}
                    value={sentenceCountInput}
                    onChangeText={setSentenceCountInput}
                    keyboardType="number-pad"
                    maxLength={3}
                    editable={!isBusy}
                  />
                  <Text style={styles.lengthHint}>(5–100)</Text>
                </View>
                {creation.kind === 'error' && (
                  <Text style={styles.errorText}>{creation.message}</Text>
                )}
                <View style={styles.modalButtons}>
                  <Pressable
                    onPress={handleCloseModal}
                    style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleCreate}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryButtonText}>Create</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPendingDelete(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            {pendingDelete && (
              <>
                <Text style={styles.modalTitle}>Delete story?</Text>
                <Text style={styles.deleteMessage}>
                  {`This will remove “${pendingDelete.titleTranslation}” and its references in the dictionary.`}
                </Text>
                <View style={styles.modalButtons}>
                  <Pressable
                    onPress={() => setPendingDelete(null)}
                    style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleConfirmDelete}
                    style={({ pressed }) => [styles.destructiveButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.destructiveButtonText}>Delete</Text>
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
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 6,
  },
  fabPressed: {
    opacity: 0.8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
  },
  textInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
    minHeight: 120,
    marginBottom: 12,
  },
  lengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  lengthLabel: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
  },
  lengthInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
    width: 64,
    textAlign: 'center',
  },
  lengthHint: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  centerBlock: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  statusText: {
    fontSize: 15,
    color: Colors.text,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#c0392b',
    marginBottom: 12,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: Colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  destructiveButton: {
    flex: 1,
    backgroundColor: '#c0392b',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  destructiveButtonText: {
    color: Colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  deleteMessage: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginVertical: 12,
  },
  pressed: {
    opacity: 0.7,
  },
});
