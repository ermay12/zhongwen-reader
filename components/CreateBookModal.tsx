import { useColors } from '@/hooks/useTheme';
import { useBookFlow } from '@/hooks/useBookFlow';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import BookFlowProgress from './BookFlowProgress';
import ModalCard from './ModalCard';
import { useSharedModalStyles } from './sharedModalStyles';

interface CreateBookModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * "Create a book" modal: collects description + chapter count + sentences/chapter,
 * then delegates to useBookFlow.startBook (which writes the storyboard, persists
 * the Book, and writes chapter 1).
 */
export default function CreateBookModal({ visible, onClose }: CreateBookModalProps) {
  const colors = useColors();
  const s = useSharedModalStyles();
  const { flow, isBusy, reset, startBook } = useBookFlow();

  const [description, setDescription] = useState('');
  const [chapterCountInput, setChapterCountInput] = useState('10');
  const [sentencesPerChapterInput, setSentencesPerChapterInput] = useState('200');

  const handleClose = () => {
    if (isBusy) return;
    onClose();
    reset();
  };

  const handleStart = async () => {
    await startBook({
      description,
      chapterCount: parseInt(chapterCountInput, 10),
      sentencesPerChapter: parseInt(sentencesPerChapterInput, 10),
    });
  };

  // Clear input on a successful run so reopening shows a fresh form.
  useEffect(() => {
    if (flow.kind === 'success') setDescription('');
  }, [flow.kind]);

  return (
    <ModalCard
      visible={visible}
      onRequestClose={handleClose}
      title="Create a new book"
      busy={isBusy}
    >
      {flow.kind === 'storyboard' || flow.kind === 'chapter' || flow.kind === 'audio' ? (
        <BookFlowProgress flow={flow} />
      ) : flow.kind === 'success' ? (
        <View style={s.centerBlock}>
          <Ionicons name="checkmark-circle" size={48} color={colors.tint} />
          <Text style={s.statusText}>
            {`Created "${flow.title}". Chapter 1 is ready to read.`}
          </Text>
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
              <Text style={s.primaryButtonText}>Read Ch. 1</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <TextInput
            style={s.textInput}
            value={description}
            onChangeText={setDescription}
            placeholder="Describe the book you want. E.g. A young dragon who must save her village from a long winter."
            placeholderTextColor={colors.textSecondary}
            multiline
            editable={!isBusy}
            textAlignVertical="top"
          />
          <View style={s.lengthRow}>
            <Text style={s.lengthLabel}>Chapters</Text>
            <TextInput
              style={s.lengthInput}
              value={chapterCountInput}
              onChangeText={setChapterCountInput}
              keyboardType="number-pad"
              maxLength={2}
              editable={!isBusy}
            />
            <Text style={s.lengthHint}>(5–30)</Text>
          </View>
          <View style={s.lengthRow}>
            <Text style={s.lengthLabel}>Sentences / chapter</Text>
            <TextInput
              style={s.lengthInput}
              value={sentencesPerChapterInput}
              onChangeText={setSentencesPerChapterInput}
              keyboardType="number-pad"
              maxLength={3}
              editable={!isBusy}
            />
            <Text style={s.lengthHint}>(50–500)</Text>
          </View>
          {flow.kind === 'error' && <Text style={s.errorText}>{flow.message}</Text>}
          <View style={s.buttonRow}>
            <Pressable
              onPress={handleClose}
              style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}
            >
              <Text style={s.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleStart}
              style={({ pressed }) => [s.primaryButton, pressed && s.pressed]}
            >
              <Text style={s.primaryButtonText}>Create</Text>
            </Pressable>
          </View>
        </>
      )}
    </ModalCard>
  );
}
