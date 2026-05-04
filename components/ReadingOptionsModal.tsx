import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import ModalCard from './ModalCard';
import { sharedModalStyles as s } from './sharedModalStyles';

interface VoiceOption {
  identifier: string | null;
  name: string;
  language: string;
  quality: string;
}

const SYSTEM_DEFAULT: VoiceOption = {
  identifier: null,
  name: 'System Default',
  language: 'zh-CN',
  quality: '',
};

const RATE_MIN = 0.1;
const RATE_MAX = 1.0;
const RATE_STEP = 0.05;

const FONT_MIN = 12;
const FONT_MAX = 32;
const FONT_STEP = 2;

const FAMILIAR_MIN = 0;
const FAMILIAR_MAX = 20;
const FAMILIAR_STEP = 1;

function roundRate(value: number): number {
  return Math.round(value * 100) / 100;
}

function rateLabel(rate: number): string {
  if (rate <= 0.15) return 'Very Slow';
  if (rate <= 0.35) return 'Slow';
  if (rate <= 0.55) return 'Normal';
  if (rate <= 0.8) return 'Fast';
  return 'Very Fast';
}

interface ReadingOptionsModalProps {
  visible: boolean;
  onClose: () => void;
  /** When provided (and an ElevenLabs key is set), an audio action row is rendered. */
  onGenerateAudio?: () => void;
  /** Whether the active context already has audio. Used to label the action. */
  audioPresent?: boolean;
  /** When provided and audio is present, a "clear audio" action is rendered. */
  onClearAudio?: () => void;
}

/**
 * Reading-options sheet opened from the story reader and book preview headers.
 * Surfaces a curated subset of Settings (playback speed, font size, familiar
 * threshold, TTS voice, auto-play) so the user can tune the reading experience
 * without leaving the page. Optionally exposes an ElevenLabs "generate audio"
 * action — only rendered when a handler is passed and an API key is set —
 * and a "clear audio" action when audio is present, which reverts playback
 * to device TTS.
 */
export default function ReadingOptionsModal({
  visible,
  onClose,
  onGenerateAudio,
  audioPresent,
  onClearAudio,
}: ReadingOptionsModalProps) {
  const { settings, setSetting } = useSettings();
  const [voices, setVoices] = useState<VoiceOption[]>([SYSTEM_DEFAULT]);
  const [voicesExpanded, setVoicesExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadVoices(retries = 2) {
      for (let i = 0; i < retries; i++) {
        const available = await Speech.getAvailableVoicesAsync();
        const chinese = available
          .filter((v) => v.language.startsWith('zh'))
          .sort((a, b) => {
            if (a.quality !== b.quality) return a.quality === 'Enhanced' ? -1 : 1;
            return a.name.localeCompare(b.name);
          })
          .map((v) => ({
            identifier: v.identifier,
            name: v.name,
            language: v.language,
            quality: v.quality === 'Enhanced' ? 'Enhanced' : '',
          }));

        if (chinese.length > 0 || i === retries - 1) {
          if (!cancelled) setVoices([SYSTEM_DEFAULT, ...chinese]);
          return;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    loadVoices();
    return () => {
      cancelled = true;
    };
  }, []);

  const decrementRate = () => {
    const next = roundRate(settings.sentencePlaybackRate - RATE_STEP);
    if (next >= RATE_MIN) setSetting('sentencePlaybackRate', next);
  };
  const incrementRate = () => {
    const next = roundRate(settings.sentencePlaybackRate + RATE_STEP);
    if (next <= RATE_MAX) setSetting('sentencePlaybackRate', next);
  };
  const decrementFont = () => {
    const next = settings.sentenceFontSize - FONT_STEP;
    if (next >= FONT_MIN) setSetting('sentenceFontSize', next);
  };
  const incrementFont = () => {
    const next = settings.sentenceFontSize + FONT_STEP;
    if (next <= FONT_MAX) setSetting('sentenceFontSize', next);
  };
  const decrementFamiliar = () => {
    const next = settings.familiarThreshold - FAMILIAR_STEP;
    if (next >= FAMILIAR_MIN) setSetting('familiarThreshold', next);
  };
  const incrementFamiliar = () => {
    const next = settings.familiarThreshold + FAMILIAR_STEP;
    if (next <= FAMILIAR_MAX) setSetting('familiarThreshold', next);
  };

  const handleSelectVoice = (voice: VoiceOption) => {
    setSetting('ttsVoiceIdentifier', voice.identifier);
    Speech.stop();
    Speech.speak('你好', {
      language: 'zh-CN',
      rate: 0.8,
      ...(voice.identifier ? { voice: voice.identifier } : {}),
    });
  };

  const selectedVoiceName =
    voices.find((v) => v.identifier === settings.ttsVoiceIdentifier)?.name ?? 'System Default';

  const rateAtMin = roundRate(settings.sentencePlaybackRate) <= RATE_MIN;
  const rateAtMax = roundRate(settings.sentencePlaybackRate) >= RATE_MAX;
  const fontAtMin = settings.sentenceFontSize <= FONT_MIN;
  const fontAtMax = settings.sentenceFontSize >= FONT_MAX;
  const familiarAtMin = settings.familiarThreshold <= FAMILIAR_MIN;
  const familiarAtMax = settings.familiarThreshold >= FAMILIAR_MAX;

  const elevenLabsReady = !!settings.elevenLabsApiKey;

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
              color={Colors.textSecondary}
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
                      <Ionicons name="checkmark" size={18} color={Colors.primary} />
                    )}
                  </Pressable>
                );
              }}
            />
          )}
        </View>

        {/* Audio actions — Generate is gated on an ElevenLabs key, Clear only on audio being present. */}
        {((elevenLabsReady && onGenerateAudio) || (audioPresent && onClearAudio)) && (
          <>
            <View style={styles.divider} />
            {elevenLabsReady && onGenerateAudio && (
              <Pressable
                onPress={onGenerateAudio}
                style={({ pressed }) => [styles.audioAction, pressed && s.pressed]}
              >
                <Ionicons
                  name={audioPresent ? 'musical-notes' : 'musical-notes-outline'}
                  size={20}
                  color={Colors.primary}
                />
                <Text style={styles.audioActionText}>
                  {audioPresent ? 'Regenerate audio' : 'Generate audio'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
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
                <Ionicons name="trash-outline" size={20} color={Colors.wordWritingText} />
                <Text style={[styles.audioActionText, styles.audioActionTextDanger]}>
                  Clear audio (use device voice)
                </Text>
                <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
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
      <Ionicons name={icon} size={18} color={disabled ? Colors.border : Colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
    color: Colors.text,
    fontWeight: '500',
  },
  rowHint: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 12,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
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
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperPressed: {
    backgroundColor: Colors.translationBg,
  },
  stepperDisabled: {
    borderColor: Colors.border,
  },
  stepperDisplay: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperValue: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
  },
  stepperSubLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  stepperPreview: {
    color: Colors.text,
    marginTop: 2,
  },

  // Voice picker
  voiceCard: {
    borderWidth: 1,
    borderColor: Colors.border,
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
    color: Colors.text,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  voiceInfo: {
    flex: 1,
  },
  voiceName: {
    fontSize: 14,
    color: Colors.text,
  },
  voiceNameSelected: {
    fontWeight: '600',
    color: Colors.primary,
  },
  voiceMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  voiceLanguage: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  voiceQuality: {
    fontSize: 12,
    color: Colors.primary,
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
    backgroundColor: Colors.translationBg,
  },
  audioActionSecondary: {
    backgroundColor: 'transparent',
    marginTop: 6,
  },
  audioActionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
  audioActionTextDanger: {
    color: Colors.wordWritingText,
  },
});
