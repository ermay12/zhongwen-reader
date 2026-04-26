import { Colors } from '@/constants/theme';
import { useBookFlow } from '@/hooks/useBookFlow';
import { useUserBooks } from '@/hooks/useUserBooks';
import { Book } from '@/types/book';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import BookFlowProgress from './BookFlowProgress';
import ModalCard from './ModalCard';
import { sharedModalStyles as s } from './sharedModalStyles';

interface ContinueBookModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * "Continue a book" modal: lists books with at least one unwritten chapter and
 * triggers chapter generation on tap via useBookFlow.continueBook.
 */
export default function ContinueBookModal({ visible, onClose }: ContinueBookModalProps) {
  const { userBooks } = useUserBooks();
  const { flow, isBusy, reset, continueBook } = useBookFlow();

  const continuableBooks = useMemo(
    () => userBooks.filter((b) => b.chapterStoryIds.length < b.chapters.length),
    [userBooks],
  );

  const handleClose = () => {
    if (isBusy) return;
    onClose();
    reset();
  };

  const handleSelect = async (book: Book) => {
    await continueBook(book);
  };

  return (
    <ModalCard
      visible={visible}
      onRequestClose={handleClose}
      title="Continue a book"
      busy={isBusy}
      keyboardAvoiding={false}
    >
      {flow.kind === 'storyboard' || flow.kind === 'chapter' ? (
        <BookFlowProgress flow={flow} />
      ) : flow.kind === 'success' ? (
        <View style={s.centerBlock}>
          <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
          <Text style={s.statusText}>{`Wrote "${flow.title}".`}</Text>
          <View style={s.buttonRow}>
            <Pressable
              onPress={() => {
                handleClose();
                router.push(`/book/${flow.bookId}` as any);
              }}
              style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}
            >
              <Text style={s.secondaryButtonText}>Open book</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const storyId = flow.storyId;
                handleClose();
                router.push(`/story/${storyId}` as any);
              }}
              style={({ pressed }) => [s.primaryButton, pressed && s.pressed]}
            >
              <Text style={s.primaryButtonText}>Read it</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          {continuableBooks.length === 0 ? (
            <Text style={styles.emptyText}>All your books are finished. Start a new one!</Text>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {continuableBooks.map((book) => (
                <BookRow key={book.id} book={book} onPress={() => handleSelect(book)} />
              ))}
            </ScrollView>
          )}
          {flow.kind === 'error' && <Text style={s.errorText}>{flow.message}</Text>}
        </>
      )}
    </ModalCard>
  );
}

function BookRow({ book, onPress }: { book: Book; onPress: () => void }) {
  const written = book.chapterStoryIds.length;
  const total = book.chapters.length;
  const next = book.chapters[written];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && s.pressed]}
    >
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle}>{book.titleTranslation}</Text>
        <Text style={styles.rowMeta}>
          {`${written}/${total} chapters · Next: ${next?.titleTranslation ?? '—'}`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  emptyText: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 24,
  },
  list: {
    maxHeight: 320,
  },
  listContent: {
    gap: 8,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowMain: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 2,
  },
  rowMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
});
