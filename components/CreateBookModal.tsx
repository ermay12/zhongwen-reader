import { Colors } from '@/constants/theme';
import { useBookFlow } from '@/hooks/useBookFlow';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import BookFlowProgress from './BookFlowProgress';
import ModalCard from './ModalCard';
import { sharedModalStyles as s } from './sharedModalStyles';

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
  const { flow, isBusy, reset, startBook } = useBookFlow();
  const { settings } = useSettings();

  const [description, setDescription] = useState('');
  const [chapterCountInput, setChapterCountInput] = useState('10');
  const [sentencesPerChapterInput, setSentencesPerChapterInput] = useState('200');
  const [withAudio, setWithAudio] = useState(false);

  const elevenLabsReady = !!settings.elevenLabsApiKey;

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
      withAudio: withAudio && elevenLabsReady,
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
          <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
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
            placeholderTextColor={Colors.textSecondary}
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
          <View style={toggleStyles.row}>
            <View style={toggleStyles.labelBlock}>
              <Text style={toggleStyles.label}>Generate audio for Ch. 1 (ElevenLabs)</Text>
              {!elevenLabsReady && (
                <Text style={toggleStyles.hint}>Set an ElevenLabs API key in Settings to enable.</Text>
              )}
            </View>
            <Switch
              value={withAudio && elevenLabsReady}
              onValueChange={setWithAudio}
              disabled={!elevenLabsReady || isBusy}
            />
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

const toggleStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  labelBlock: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
  },
  hint: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
