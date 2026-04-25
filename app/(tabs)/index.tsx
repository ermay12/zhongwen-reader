import StoryCard from '@/components/StoryCard';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { useUserBooks } from '@/hooks/useUserBooks';
import { useUserStories } from '@/hooks/useUserStories';
import { generateChapter, generateStoryboard } from '@/lib/generateBook';
import { generateStory, GenerationProgress } from '@/lib/generateStory';
import { Book } from '@/types/book';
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
  ScrollView,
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

type BookFlowState =
  | { kind: 'idle' }
  | { kind: 'storyboard' }
  | {
      kind: 'chapter';
      bookTitle: string;
      chapterNumber: number;
      tokenize?: { current: number; total: number };
    }
  | { kind: 'success'; title: string }
  | { kind: 'error'; message: string };

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded: progressLoaded } = useStoryProgress();
  const {
    allStories,
    userStories,
    addUserStory,
    removeUserStory,
    getStoryById,
    isLoaded: userStoriesLoaded,
  } = useUserStories();
  const {
    userBooks,
    addBook,
    appendChapterId,
    isLoaded: userBooksLoaded,
  } = useUserBooks();
  const { settings } = useSettings();

  const [fabOpen, setFabOpen] = useState(false);

  // "Create a story" modal state
  const [createVisible, setCreateVisible] = useState(false);
  const [description, setDescription] = useState('');
  const [sentenceCountInput, setSentenceCountInput] = useState('25');
  const [creation, setCreation] = useState<CreationState>({ kind: 'idle' });

  // "Start a book" modal state
  const [startBookVisible, setStartBookVisible] = useState(false);
  const [bookDescription, setBookDescription] = useState('');
  const [chapterCountInput, setChapterCountInput] = useState('10');
  const [sentencesPerChapterInput, setSentencesPerChapterInput] = useState('200');

  // "Continue a book" modal state
  const [continueBookVisible, setContinueBookVisible] = useState(false);

  // Shared book-generation state used by both Start and Continue flows
  const [bookFlow, setBookFlow] = useState<BookFlowState>({ kind: 'idle' });

  // Delete confirmation modal
  const [pendingDelete, setPendingDelete] = useState<Story | null>(null);

  const userStoryIds = useMemo(() => new Set(userStories.map((s) => s.id)), [userStories]);

  const continuableBooks = useMemo(
    () => userBooks.filter((b) => b.chapterStoryIds.length < b.chapters.length),
    [userBooks],
  );
  const hasContinuableBook = continuableBooks.length > 0;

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

  const isStoryBusy = creation.kind === 'generating';
  const isBookBusy = bookFlow.kind === 'storyboard' || bookFlow.kind === 'chapter';

  const handleCreate = async () => {
    if (isStoryBusy) return;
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

  const handleCloseCreate = () => {
    if (isStoryBusy) return;
    setCreateVisible(false);
    setCreation({ kind: 'idle' });
  };

  const handleStartBook = async () => {
    if (isBookBusy) return;
    const trimmed = bookDescription.trim();
    if (!trimmed) {
      setBookFlow({ kind: 'error', message: 'Please describe the book you want.' });
      return;
    }
    if (!settings.claudeApiKey) {
      setBookFlow({
        kind: 'error',
        message: 'Set your Claude API key in Settings to create books.',
      });
      return;
    }
    const chapterCount = parseInt(chapterCountInput, 10);
    if (!Number.isFinite(chapterCount) || chapterCount < 5 || chapterCount > 30) {
      setBookFlow({ kind: 'error', message: 'Chapter count must be between 5 and 30.' });
      return;
    }
    const sentencesPerChapter = parseInt(sentencesPerChapterInput, 10);
    if (
      !Number.isFinite(sentencesPerChapter) ||
      sentencesPerChapter < 50 ||
      sentencesPerChapter > 500
    ) {
      setBookFlow({
        kind: 'error',
        message: 'Sentences per chapter must be between 50 and 500.',
      });
      return;
    }

    setBookFlow({ kind: 'storyboard' });
    try {
      const book = await generateStoryboard(
        trimmed,
        chapterCount,
        sentencesPerChapter,
        settings.claudeApiKey,
      );
      await addBook(book);
      setBookFlow({
        kind: 'chapter',
        bookTitle: book.titleTranslation,
        chapterNumber: 1,
      });
      const story = await generateChapter(book, 0, undefined, settings.claudeApiKey, (p) => {
        if (p.phase === 'tokenize') {
          setBookFlow({
            kind: 'chapter',
            bookTitle: book.titleTranslation,
            chapterNumber: 1,
            tokenize: { current: p.current ?? 0, total: p.total ?? 0 },
          });
        }
      });
      await addUserStory(story);
      await appendChapterId(book.id, story.id);
      setBookFlow({ kind: 'success', title: book.titleTranslation });
      setBookDescription('');
    } catch (e: any) {
      setBookFlow({ kind: 'error', message: e?.message ?? 'Failed to create book.' });
    }
  };

  const handleContinueBook = async (book: Book) => {
    if (isBookBusy) return;
    if (!settings.claudeApiKey) {
      setBookFlow({
        kind: 'error',
        message: 'Set your Claude API key in Settings to write chapters.',
      });
      return;
    }
    const chapterIdx = book.chapterStoryIds.length;
    if (chapterIdx >= book.chapters.length) return;
    const chapterNumber = chapterIdx + 1;

    setBookFlow({ kind: 'chapter', bookTitle: book.titleTranslation, chapterNumber });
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
            setBookFlow({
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
      setBookFlow({ kind: 'success', title: story.titleTranslation });
    } catch (e: any) {
      setBookFlow({ kind: 'error', message: e?.message ?? 'Failed to write chapter.' });
    }
  };

  const handleCloseStartBook = () => {
    if (isBookBusy) return;
    setStartBookVisible(false);
    setBookFlow({ kind: 'idle' });
  };

  const handleCloseContinueBook = () => {
    if (isBookBusy) return;
    setContinueBookVisible(false);
    setBookFlow({ kind: 'idle' });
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

  const openCreateStory = () => {
    setFabOpen(false);
    setCreation({ kind: 'idle' });
    setCreateVisible(true);
  };

  const openStartBook = () => {
    setFabOpen(false);
    setBookFlow({ kind: 'idle' });
    setStartBookVisible(true);
  };

  const openContinueBook = () => {
    setFabOpen(false);
    setBookFlow({ kind: 'idle' });
    setContinueBookVisible(true);
  };

  if (!progressLoaded || !userStoriesLoaded || !userBooksLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const renderBookFlowBody = () => {
    if (bookFlow.kind === 'storyboard') {
      return (
        <View style={styles.centerBlock}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.statusText}>Outlining the storyboard…</Text>
        </View>
      );
    }
    if (bookFlow.kind === 'chapter') {
      return (
        <View style={styles.centerBlock}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.statusText}>
            {bookFlow.tokenize
              ? `Tokenizing chapter ${bookFlow.chapterNumber} (${bookFlow.tokenize.current}/${bookFlow.tokenize.total})…`
              : `Writing chapter ${bookFlow.chapterNumber}…`}
          </Text>
        </View>
      );
    }
    return null;
  };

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

      {/* Speed-dial backdrop */}
      {fabOpen && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setFabOpen(false)}
        />
      )}

      {/* Speed-dial mini actions */}
      {fabOpen && (
        <View style={styles.fabActions} pointerEvents="box-none">
          <FabAction
            label="Create a story"
            icon="document-text"
            onPress={openCreateStory}
          />
          <FabAction
            label="Start a book"
            icon="book"
            onPress={openStartBook}
          />
          {hasContinuableBook && (
            <FabAction
              label="Continue a book"
              icon="bookmark"
              onPress={openContinueBook}
            />
          )}
        </View>
      )}

      <Pressable
        onPress={() => setFabOpen((o) => !o)}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityLabel={fabOpen ? 'Close create menu' : 'Open create menu'}
      >
        <Ionicons name={fabOpen ? 'close' : 'add'} size={30} color={Colors.textLight} />
      </Pressable>

      {/* Create Story Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseCreate}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseCreate} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create a new story</Text>
              <Pressable onPress={handleCloseCreate} disabled={isStoryBusy} hitSlop={8}>
                <Ionicons
                  name="close"
                  size={22}
                  color={isStoryBusy ? Colors.border : Colors.textSecondary}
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
                <Text style={styles.statusText}>{`Created "${creation.title}".`}</Text>
                <Pressable
                  onPress={handleCloseCreate}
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
                  editable={!isStoryBusy}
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
                    editable={!isStoryBusy}
                  />
                  <Text style={styles.lengthHint}>(5–100)</Text>
                </View>
                {creation.kind === 'error' && (
                  <Text style={styles.errorText}>{creation.message}</Text>
                )}
                <View style={styles.modalButtons}>
                  <Pressable
                    onPress={handleCloseCreate}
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

      {/* Start a Book Modal */}
      <Modal
        visible={startBookVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseStartBook}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseStartBook} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Start a new book</Text>
              <Pressable onPress={handleCloseStartBook} disabled={isBookBusy} hitSlop={8}>
                <Ionicons
                  name="close"
                  size={22}
                  color={isBookBusy ? Colors.border : Colors.textSecondary}
                />
              </Pressable>
            </View>

            {bookFlow.kind === 'storyboard' || bookFlow.kind === 'chapter' ? (
              renderBookFlowBody()
            ) : bookFlow.kind === 'success' ? (
              <View style={styles.centerBlock}>
                <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
                <Text style={styles.statusText}>
                  {`Started "${bookFlow.title}". Chapter 1 is ready to read.`}
                </Text>
                <Pressable
                  onPress={handleCloseStartBook}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryButtonText}>Done</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.textInput}
                  value={bookDescription}
                  onChangeText={setBookDescription}
                  placeholder="Describe the book you want. E.g. A young dragon who must save her village from a long winter."
                  placeholderTextColor={Colors.textSecondary}
                  multiline
                  editable={!isBookBusy}
                  textAlignVertical="top"
                />
                <View style={styles.lengthRow}>
                  <Text style={styles.lengthLabel}>Chapters</Text>
                  <TextInput
                    style={styles.lengthInput}
                    value={chapterCountInput}
                    onChangeText={setChapterCountInput}
                    keyboardType="number-pad"
                    maxLength={2}
                    editable={!isBookBusy}
                  />
                  <Text style={styles.lengthHint}>(5–30)</Text>
                </View>
                <View style={styles.lengthRow}>
                  <Text style={styles.lengthLabel}>Sentences / chapter</Text>
                  <TextInput
                    style={styles.lengthInput}
                    value={sentencesPerChapterInput}
                    onChangeText={setSentencesPerChapterInput}
                    keyboardType="number-pad"
                    maxLength={3}
                    editable={!isBookBusy}
                  />
                  <Text style={styles.lengthHint}>(50–500)</Text>
                </View>
                {bookFlow.kind === 'error' && (
                  <Text style={styles.errorText}>{bookFlow.message}</Text>
                )}
                <View style={styles.modalButtons}>
                  <Pressable
                    onPress={handleCloseStartBook}
                    style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryButtonText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleStartBook}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryButtonText}>Start</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Continue a Book Modal */}
      <Modal
        visible={continueBookVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseContinueBook}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleCloseContinueBook} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Continue a book</Text>
              <Pressable onPress={handleCloseContinueBook} disabled={isBookBusy} hitSlop={8}>
                <Ionicons
                  name="close"
                  size={22}
                  color={isBookBusy ? Colors.border : Colors.textSecondary}
                />
              </Pressable>
            </View>

            {bookFlow.kind === 'storyboard' || bookFlow.kind === 'chapter' ? (
              renderBookFlowBody()
            ) : bookFlow.kind === 'success' ? (
              <View style={styles.centerBlock}>
                <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
                <Text style={styles.statusText}>
                  {`Wrote "${bookFlow.title}".`}
                </Text>
                <Pressable
                  onPress={handleCloseContinueBook}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryButtonText}>Done</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {continuableBooks.length === 0 ? (
                  <Text style={styles.emptyText}>
                    All your books are finished. Start a new one!
                  </Text>
                ) : (
                  <ScrollView style={styles.bookList} contentContainerStyle={styles.bookListContent}>
                    {continuableBooks.map((book) => {
                      const written = book.chapterStoryIds.length;
                      const total = book.chapters.length;
                      const next = book.chapters[written];
                      return (
                        <Pressable
                          key={book.id}
                          onPress={() => handleContinueBook(book)}
                          style={({ pressed }) => [styles.bookRow, pressed && styles.pressed]}
                        >
                          <View style={styles.bookRowMain}>
                            <Text style={styles.bookRowTitle}>{book.titleTranslation}</Text>
                            <Text style={styles.bookRowMeta}>
                              {`${written}/${total} chapters · Next: ${next?.titleTranslation ?? '—'}`}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
                {bookFlow.kind === 'error' && (
                  <Text style={styles.errorText}>{bookFlow.message}</Text>
                )}
              </>
            )}
          </View>
        </View>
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
                  {`This will remove "${pendingDelete.titleTranslation}" and its references in the dictionary.`}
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

function FabAction({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.fabActionRow}>
      <View style={styles.fabActionLabel}>
        <Text style={styles.fabActionLabelText}>{label}</Text>
      </View>
      <View style={styles.fabActionButton}>
        <Ionicons name={icon} size={22} color={Colors.textLight} />
      </View>
    </Pressable>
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
  fabActions: {
    position: 'absolute',
    right: 20,
    bottom: 88,
    alignItems: 'flex-end',
    gap: 12,
  },
  fabActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fabActionLabel: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  fabActionLabelText: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.text,
  },
  fabActionButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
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
    flex: 1,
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
  emptyText: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 24,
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
  bookList: {
    maxHeight: 320,
  },
  bookListContent: {
    gap: 8,
    paddingVertical: 4,
  },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  bookRowMain: {
    flex: 1,
  },
  bookRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 2,
  },
  bookRowMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
