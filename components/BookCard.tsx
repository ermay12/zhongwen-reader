import { makeStyles, useColors } from '@/hooks/useTheme';
import { Book } from '@/types/book';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface BookCardProps {
  book: Book;
  /** 1-based chapter number the user is currently reading, or null if none started. */
  readingChapter: number | null;
  /** Number of chapters fully read end-to-end. */
  chaptersCompleted: number;
  /** True when every chapter is written and read to completion. */
  completed: boolean;
  onPress: () => void;
  onDelete?: () => void;
}

export default function BookCard({
  book,
  readingChapter,
  chaptersCompleted,
  completed,
  onPress,
  onDelete,
}: BookCardProps) {
  const colors = useColors();
  const styles = useStyles();
  const written = book.chapterStoryIds.length;
  const total = book.chapters.length;

  const progressLabel = completed
    ? 'Completed'
    : readingChapter !== null
      ? `Reading Ch. ${readingChapter} of ${total}`
      : `${written}/${total} chapters written · ${chaptersCompleted} read`;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={1}>
          {book.title}
        </Text>
        <Text style={styles.subtitle}>{book.titleTranslation}</Text>
        <Text style={styles.progress}>{progressLabel}</Text>
      </View>
      {onDelete && (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
          accessibilityLabel="Delete book"
        >
          <Ionicons name="trash-outline" size={20} color={colors.textSecondary} />
        </Pressable>
      )}
      <Ionicons name="chevron-forward" size={22} color={colors.textSecondary} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  progress: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  deleteButton: {
    padding: 6,
    marginRight: 4,
  },
}));
