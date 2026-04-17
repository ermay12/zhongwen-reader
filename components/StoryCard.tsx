import React from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { Story } from '@/types/story';

interface StoryCardProps {
  story: Story;
  progress: number;
  started: boolean;
  onPress: () => void;
  onDelete?: () => void;
}

export default function StoryCard({ story, progress, started, onPress, onDelete }: StoryCardProps) {
  const totalSentences = story.sentences.length;

  const progressLabel = !started
    ? 'Not started'
    : progress >= totalSentences - 1
      ? 'Completed'
      : `Sentence ${progress + 1} of ${totalSentences}`;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.content}>
        <Text style={styles.title}>{story.title}</Text>
        <Text style={styles.subtitle}>{story.titleTranslation}</Text>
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
          accessibilityLabel="Delete story"
        >
          <Ionicons name="trash-outline" size={20} color={Colors.textSecondary} />
        </Pressable>
      )}
      <Ionicons name="chevron-forward" size={22} color={Colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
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
    color: Colors.text,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 6,
  },
  progress: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  deleteButton: {
    padding: 6,
    marginRight: 4,
  },
});
