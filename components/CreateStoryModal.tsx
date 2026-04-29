import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { useUserStories } from '@/hooks/useUserStories';
import { generateStoryAudio } from '@/lib/generateAudio';
import { generateStory, GenerationProgress } from '@/lib/generateStory';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import ModalCard from './ModalCard';
import { sharedModalStyles as s } from './sharedModalStyles';

type GenerationPhase = GenerationProgress | { phase: 'audio' };

type CreationState =
  | { kind: 'idle' }
  | { kind: 'generating'; progress: GenerationPhase }
  | { kind: 'error'; message: string }
  | { kind: 'success'; title: string };

interface CreateStoryModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * "Create a story" modal: free-form description + sentence count, then drives
 * the two-phase generation in lib/generateStory and persists via useUserStories.
 */
export default function CreateStoryModal({ visible, onClose }: CreateStoryModalProps) {
  const { settings } = useSettings();
  const { addUserStory } = useUserStories();
  const { setAudio } = useStoryAudio();

  const [description, setDescription] = useState('');
  const [sentenceCountInput, setSentenceCountInput] = useState('25');
  const [generateAudio, setGenerateAudio] = useState(false);
  const [creation, setCreation] = useState<CreationState>({ kind: 'idle' });

  const isBusy = creation.kind === 'generating';
  const elevenLabsReady = !!settings.elevenLabsApiKey;

  const handleClose = () => {
    if (isBusy) return;
    onClose();
    setCreation({ kind: 'idle' });
  };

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

      if (generateAudio && elevenLabsReady) {
        setCreation({ kind: 'generating', progress: { phase: 'audio' } });
        try {
          const audio = await generateStoryAudio(
            story.id,
            story.sentences,
            settings.elevenLabsApiKey,
            settings.elevenLabsVoiceId,
          );
          await setAudio(audio);
        } catch (audioErr: any) {
          // Story is already saved — surface the audio failure but don't roll back.
          setCreation({
            kind: 'error',
            message: `Story saved, but audio generation failed: ${audioErr?.message ?? audioErr}`,
          });
          return;
        }
      }

      setCreation({ kind: 'success', title: story.titleTranslation });
      setDescription('');
    } catch (e: any) {
      setCreation({ kind: 'error', message: e?.message ?? 'Failed to generate story.' });
    }
  };

  return (
    <ModalCard
      visible={visible}
      onRequestClose={handleClose}
      title="Create a new story"
      busy={isBusy}
    >
      {creation.kind === 'generating' ? (
        <View style={s.centerBlock}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={s.statusText}>
            {creation.progress.phase === 'story'
              ? 'Writing the story…'
              : creation.progress.phase === 'audio'
                ? 'Generating audio…'
                : `Tokenizing sentences (${creation.progress.current ?? 0}/${creation.progress.total ?? 0})…`}
          </Text>
        </View>
      ) : creation.kind === 'success' ? (
        <View style={s.centerBlock}>
          <Ionicons name="checkmark-circle" size={48} color={Colors.primary} />
          <Text style={s.statusText}>{`Created "${creation.title}".`}</Text>
          <Pressable
            onPress={handleClose}
            style={({ pressed }) => [s.primaryButton, pressed && s.pressed]}
          >
            <Text style={s.primaryButtonText}>Done</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <TextInput
            style={s.textInput}
            value={description}
            onChangeText={setDescription}
            placeholder="Describe the story you want. E.g. A short fable about a rabbit and a turtle racing."
            placeholderTextColor={Colors.textSecondary}
            multiline
            editable={!isBusy}
            textAlignVertical="top"
          />
          <View style={s.lengthRow}>
            <Text style={s.lengthLabel}>Sentences</Text>
            <TextInput
              style={s.lengthInput}
              value={sentenceCountInput}
              onChangeText={setSentenceCountInput}
              keyboardType="number-pad"
              maxLength={3}
              editable={!isBusy}
            />
            <Text style={s.lengthHint}>(5–100)</Text>
          </View>
          <View style={toggleStyles.row}>
            <View style={toggleStyles.labelBlock}>
              <Text style={toggleStyles.label}>Generate audio (ElevenLabs)</Text>
              {!elevenLabsReady && (
                <Text style={toggleStyles.hint}>Set an ElevenLabs API key in Settings to enable.</Text>
              )}
            </View>
            <Switch
              value={generateAudio && elevenLabsReady}
              onValueChange={setGenerateAudio}
              disabled={!elevenLabsReady || isBusy}
            />
          </View>
          {creation.kind === 'error' && <Text style={s.errorText}>{creation.message}</Text>}
          <View style={s.buttonRow}>
            <Pressable
              onPress={handleClose}
              style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}
            >
              <Text style={s.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleCreate}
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
