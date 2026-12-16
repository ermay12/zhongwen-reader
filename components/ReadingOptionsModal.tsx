import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSettings } from '@/hooks/useSettings';
import { useTtsVoices, VoiceOption } from '@/hooks/useTtsVoices';
import {
  FAMILIAR_MAX,
  FAMILIAR_MIN,
  FAMILIAR_STEP,
  FONT_MAX,
  FONT_MIN,
  FONT_STEP,
  RATE_MAX,
  RATE_MIN,
  RATE_STEP,
  rateLabel,
  roundRate,
  step,
} from '@/lib/readingSettings';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import ModalCard from './ModalCard';
import { useSharedModalStyles } from './sharedModalStyles';

interface ReadingOptionsModalProps {
  visible: boolean;
  onClose: () => void;
  /** When provided (and an API key is set), an audio action row is rendered. */
  onGenerateAudio?: () => void;
  /** Whether the active context already has audio. Used to label the action. */
  audioPresent?: boolean;
  /** When provided and audio is present, a "clear audio" action is rendered. */
  onClearAudio?: () => void;
  clearAudioLabel?: string;
}

/**
 * Reading-options sheet opened from the story reader and book preview headers.
 * Surfaces a curated subset of Settings (playback speed, font size, familiar
 * threshold, TTS voice, auto-play) so the user can tune the reading experience
 * without leaving the page. Optionally exposes a narration "generate audio"
 * action — only rendered when a handler is passed and an API key is set —
 * and a "clear audio" action when audio is present, which reverts playback
 * to the story's built-in narration if it has one, else to device TTS.
 */
export default function ReadingOptionsModal({
  visible,
  onClose,
  onGenerateAudio,
  audioPresent,
  onClearAudio,
  clearAudioLabel = 'Clear audio (use device voice)',
}: ReadingOptionsModalProps) {
  const colors = useColors();
  const styles = useStyles();
  const s = useSharedModalStyles();
  const { settings, llm, setSetting } = useSettings();
  const { voices, selectedVoiceName, selectVoice } = useTtsVoices();
  const [voicesExpanded, setVoicesExpanded] = useState(false);

  const bump = <K extends 'sentencePlaybackRate' | 'sentenceFontSize' | 'familiarThreshold'>(
    key: K,
    delta: number,
    min: number,
    max: number,
  ) => {
    const next = step(settings[key], delta, min, max);
    if (next !== null) setSetting(key, next);
  };

  const decrementRate = () =>
    bump('sentencePlaybackRate', -RATE_STEP, RATE_MIN, RATE_MAX);
  const incrementRate = () =>
    bump('sentencePlaybackRate', RATE_STEP, RATE_MIN, RATE_MAX);
  const decrementFont = () => bump('sentenceFontSize', -FONT_STEP, FONT_MIN, FONT_MAX);
  const incrementFont = () => bump('sentenceFontSize', FONT_STEP, FONT_MIN, FONT_MAX);
  const decrementFamiliar = () =>
    bump('familiarThreshold', -FAMILIAR_STEP, FAMILIAR_MIN, FAMILIAR_MAX);
  const incrementFamiliar = () =>
    bump('familiarThreshold', FAMILIAR_STEP, FAMILIAR_MIN, FAMILIAR_MAX);

  const handleSelectVoice = (voice: VoiceOption) => selectVoice(voice);


  const rateAtMin = roundRate(settings.sentencePlaybackRate) <= RATE_MIN;
  const rateAtMax = roundRate(settings.sentencePlaybackRate) >= RATE_MAX;
  const fontAtMin = settings.sentenceFontSize <= FONT_MIN;
  const fontAtMax = settings.sentenceFontSize >= FONT_MAX;
  const familiarAtMin = settings.familiarThreshold <= FAMILIAR_MIN;
  const familiarAtMax = settings.familiarThreshold >= FAMILIAR_MAX;

  const apiKeyReady = !!llm.apiKey;

  return (
    <ModalCard
      visible={visible}
      onRequestClose={onClose}
      title="Reading Options"
      keyboardAvoiding={false}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Auto-play toggle */}
        <View style={styles.row}>
          <View style={styles.rowLabelBlock}>
            <Text style={styles.rowLabel}>Auto-play sentence on swipe</Text>
            <Text style={styles.rowHint}>Plays audio when you advance to the next sentence.</Text>
          </View>
          <Switch
            value={settings.autoPlayOnPage}
            onValueChange={(v) => setSetting('autoPlayOnPage', v)}
          />
        </View>

        <View style={styles.divider} />

        {/* Playback Speed */}
        <Text style={styles.sectionLabel}>Sentence Playback Speed</Text>
        <View style={styles.stepperRow}>
          <StepperButton icon="remove" disabled={rateAtMin} onPress={decrementRate} />
          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentencePlaybackRate.toFixed(2)}x</Text>
            <Text style={styles.stepperSubLabel}>{rateLabel(settings.sentencePlaybackRate)}</Text>
          </View>
          <StepperButton icon="add" disabled={rateAtMax} onPress={incrementRate} />
        </View>

        {/* Font Size */}
        <Text style={styles.sectionLabel}>Sentence Font Size</Text>
        <View style={styles.stepperRow}>
          <StepperButton icon="remove" disabled={fontAtMin} onPress={decrementFont} />
          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentenceFontSize}pt</Text>
            <Text style={[styles.stepperPreview, { fontSize: settings.sentenceFontSize }]}>Āa</Text>
          </View>
          <StepperButton icon="add" disabled={fontAtMax} onPress={incrementFont} />
        </View>

        {/* Familiar Threshold */}
        <Text style={styles.sectionLabel}>Familiar Word Threshold</Text>
        <View style={styles.stepperRow}>
          <StepperButton icon="remove" disabled={familiarAtMin} onPress={decrementFamiliar} />
          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>
              {settings.familiarThreshold === 0 ? 'Off' : settings.familiarThreshold}
            </Text>
            <Text style={styles.stepperSubLabel}>
              {settings.familiarThreshold === 0
                ? 'Disabled'
                : `sentence${settings.familiarThreshold === 1 ? '' : 's'} seen`}
            </Text>
          </View>
          <StepperButton icon="add" disabled={familiarAtMax} onPress={incrementFamiliar} />
        </View>

        {/* TTS Voice */}
        <Text style={styles.sectionLabel}>Text-to-Speech Voice</Text>
        <View style={styles.voiceCard}>
          <Pressable
            onPress={() => setVoicesExpanded((prev) => !prev)}
            style={({ pressed }) => [styles.voiceHeader, pressed && s.pressed]}
          >
            <Text style={styles.voiceHeaderText} numberOfLines={1}>
              {selectedVoiceName}
            </Text>
            <Ionicons
              name={voicesExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textSecondary}
            />
          </Pressable>
          {voicesExpanded && (
            <FlatList
              data={voices}
              scrollEnabled={false}
              keyExtractor={(item) => item.identifier ?? 'default'}
              renderItem={({ item }) => {
                const isSelected = settings.ttsVoiceIdentifier === item.identifier;
                return (
                  <Pressable
                    onPress={() => handleSelectVoice(item)}
                    style={({ pressed }) => [styles.voiceRow, pressed && s.pressed]}
                  >
                    <View style={styles.voiceInfo}>
                      <Text
                        style={[styles.voiceName, isSelected && styles.voiceNameSelected]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <View style={styles.voiceMeta}>
                        <Text style={styles.voiceLanguage}>{item.language}</Text>
                        {item.quality !== '' && (
                          <Text style={styles.voiceQuality}>{item.quality}</Text>
                        )}
                      </View>
                    </View>
                    {isSelected && (
                      <Ionicons name="checkmark" size={18} color={colors.tint} />
                    )}
                  </Pressable>
                );
              }}
            />
          )}
        </View>

        {/* Audio actions — Generate is gated on an API key, Clear only on audio being present. */}
        {((apiKeyReady && onGenerateAudio) || (audioPresent && onClearAudio)) && (
          <>
            <View style={styles.divider} />
            {apiKeyReady && onGenerateAudio && (
              <Pressable
                onPress={onGenerateAudio}
                style={({ pressed }) => [styles.audioAction, pressed && s.pressed]}
              >
                <Ionicons
                  name={audioPresent ? 'musical-notes' : 'musical-notes-outline'}
                  size={20}
                  color={colors.tint}
                />
                <Text style={styles.audioActionText}>
                  {audioPresent ? 'Regenerate audio' : 'Generate audio'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </Pressable>
            )}
            {audioPresent && onClearAudio && (
              <Pressable
                onPress={onClearAudio}
                style={({ pressed }) => [
                  styles.audioAction,
                  styles.audioActionSecondary,
                  pressed && s.pressed,
                ]}
              >
                <Ionicons name="trash-outline" size={20} color={colors.wordWritingText} />
                <Text style={[styles.audioActionText, styles.audioActionTextDanger]}>
                  {clearAudioLabel}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </ModalCard>
  );
}

interface StepperButtonProps {
  icon: 'remove' | 'add';
  disabled: boolean;
  onPress: () => void;
}

function StepperButton({ icon, disabled, onPress }: StepperButtonProps) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.stepperButton,
        pressed && styles.stepperPressed,
        disabled && styles.stepperDisabled,
      ]}
    >
      <Ionicons name={icon} size={18} color={disabled ? colors.border : colors.tint} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  scroll: {
    maxHeight: 520,
  },
  scrollContent: {
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  rowLabelBlock: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '500',
  },
  rowHint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 12,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
    marginBottom: 6,
  },

  // Stepper
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 16,
    marginBottom: 4,
  },
  stepperButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperPressed: {
    backgroundColor: colors.translationBg,
  },
  stepperDisabled: {
    borderColor: colors.border,
  },
  stepperDisplay: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperValue: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  stepperSubLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  stepperPreview: {
    color: colors.text,
    marginTop: 2,
  },

  // Voice picker
  voiceCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 4,
  },
  voiceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  voiceHeaderText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  voiceInfo: {
    flex: 1,
  },
  voiceName: {
    fontSize: 14,
    color: colors.text,
  },
  voiceNameSelected: {
    fontWeight: '600',
    color: colors.tint,
  },
  voiceMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  voiceLanguage: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  voiceQuality: {
    fontSize: 12,
    color: colors.tint,
    fontWeight: '500',
  },

  // Audio action
  audioAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.translationBg,
  },
  audioActionSecondary: {
    backgroundColor: 'transparent',
    marginTop: 6,
  },
  audioActionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  audioActionTextDanger: {
    color: colors.wordWritingText,
  },
}));
