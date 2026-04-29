import { Colors } from '@/constants/theme';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ModalCard from './ModalCard';
import { sharedModalStyles as s } from './sharedModalStyles';

interface ConfirmAudioModalProps {
  visible: boolean;
  /** Title of the story or chapter the audio is for. */
  storyLabel: string;
  sentenceCount: number;
  /** Estimated ElevenLabs character credits for this request. */
  creditEstimate: number;
  voiceId: string;
  alreadyHasAudio: boolean;
  apiKeyReady: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenSettings: () => void;
}

function formatCredits(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * Reusable confirmation step shown before kicking off an after-the-fact
 * ElevenLabs audio generation (story reader header button + per-chapter
 * "Generate audio" button on the book detail screen). Doubles as the place
 * where we explain the missing-API-key case.
 */
export default function ConfirmAudioModal({
  visible,
  storyLabel,
  sentenceCount,
  creditEstimate,
  voiceId,
  alreadyHasAudio,
  apiKeyReady,
  onConfirm,
  onCancel,
  onOpenSettings,
}: ConfirmAudioModalProps) {
  const title = !apiKeyReady
    ? 'ElevenLabs API key required'
    : alreadyHasAudio
      ? 'Regenerate audio?'
      : 'Generate audio?';

  return (
    <ModalCard
      visible={visible}
      onRequestClose={onCancel}
      title={title}
      keyboardAvoiding={false}
    >
      {!apiKeyReady ? (
        <>
          <Text style={styles.body}>
            Generating audio uses ElevenLabs. Add an ElevenLabs API key in Settings to
            continue. The default voice is Siqi Liu — you can change it there too.
          </Text>
          <View style={s.buttonRow}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}
            >
              <Text style={s.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onOpenSettings}
              style={({ pressed }) => [s.primaryButton, pressed && s.pressed]}
            >
              <Text style={s.primaryButtonText}>Open Settings</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <View style={styles.infoBlock}>
            <Text style={styles.label}>Story</Text>
            <Text style={styles.value} numberOfLines={2}>
              {storyLabel}
            </Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.label}>Sentences</Text>
            <Text style={styles.value}>{sentenceCount}</Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.label}>Voice</Text>
            <Text style={styles.value} numberOfLines={1}>
              {voiceId}
            </Text>
          </View>
          <View style={styles.infoBlock}>
            <Text style={styles.label}>Credits</Text>
            <Text style={styles.value}>
              {`~${formatCredits(creditEstimate)} (1 per character)`}
            </Text>
          </View>
          {alreadyHasAudio && (
            <View style={styles.warningBlock}>
              <Ionicons name="warning-outline" size={16} color={Colors.wordWritingText} />
              <Text style={styles.warningText}>
                The existing audio will be replaced.
              </Text>
            </View>
          )}
          <Text style={styles.cost}>
            Credit usage is estimated from the request text. Your ElevenLabs account
            will be charged once the call completes.
          </Text>
          <View style={s.buttonRow}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}
            >
              <Text style={s.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              style={({ pressed }) => [s.primaryButton, pressed && s.pressed]}
            >
              <Text style={s.primaryButtonText}>
                {alreadyHasAudio ? 'Regenerate' : 'Generate'}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </ModalCard>
  );
}

const styles = StyleSheet.create({
  body: {
    fontSize: 14,
    color: Colors.text,
    lineHeight: 20,
    marginBottom: 4,
  },
  infoBlock: {
    flexDirection: 'row',
    paddingVertical: 6,
    gap: 12,
  },
  label: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
    width: 84,
  },
  value: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
  },
  warningBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    marginBottom: 4,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#FDECEA',
  },
  warningText: {
    flex: 1,
    color: Colors.wordWritingText,
    fontSize: 13,
    fontWeight: '500',
  },
  cost: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 8,
    marginBottom: 4,
  },
});
