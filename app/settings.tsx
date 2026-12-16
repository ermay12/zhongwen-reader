import ModelPickerModal from '@/components/ModelPickerModal';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useTtsVoices, VoiceOption } from '@/hooks/useTtsVoices';
import { MODEL_ROLES, ModelRole } from '@/lib/models';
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
import { useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const OPENROUTER_KEYS_URL = 'https://openrouter.ai/settings/keys';
const MODEL_ROLE_ORDER: ModelRole[] = ['complex', 'basic'];

/** A recommended model's friendly name; any other model shows its id. */
function modelName(role: ModelRole, id: string): string {
  const { recommended, defaultModel } = MODEL_ROLES[role];
  const name = recommended.find((m) => m.id === id)?.name ?? id;
  return id === defaultModel ? `${name} (default)` : name;
}

export default function SettingsScreen() {
  const { settings, setSetting, llm } = useSettings();
  const { voices, isLoading: loading, selectedVoiceName, selectVoice } = useTtsVoices();
  const [voicesExpanded, setVoicesExpanded] = useState(false);
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [pickingModel, setPickingModel] = useState<ModelRole | null>(null);
  const modelIds: Record<ModelRole, string> = {
    complex: llm.complexModel,
    basic: llm.basicModel,
  };

  const handleSelectModel = (id: string) => {
    if (!pickingModel) return;
    // Choosing the default stores null, so it keeps following future defaults.
    const value = id === MODEL_ROLES[pickingModel].defaultModel ? null : id;
    setSetting(pickingModel === 'complex' ? 'complexModel' : 'basicModel', value);
    setPickingModel(null);
  };

  const handleSelectVoice = (voice: VoiceOption) => selectVoice(voice);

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

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.content}>
      {/* Sentence Playback Speed */}
      <Text style={styles.sectionHeader}>Sentence Playback Speed</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={decrementRate}
            disabled={roundRate(settings.sentencePlaybackRate) <= RATE_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              roundRate(settings.sentencePlaybackRate) <= RATE_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={roundRate(settings.sentencePlaybackRate) <= RATE_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentencePlaybackRate.toFixed(2)}x</Text>
            <Text style={styles.stepperLabel}>{rateLabel(settings.sentencePlaybackRate)}</Text>
          </View>

          <Pressable
            onPress={incrementRate}
            disabled={roundRate(settings.sentencePlaybackRate) >= RATE_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              roundRate(settings.sentencePlaybackRate) >= RATE_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={roundRate(settings.sentencePlaybackRate) >= RATE_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
      </View>

      {/* Sentence Font Size */}
      <Text style={styles.sectionHeader}>Sentence Font Size</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => bump('sentenceFontSize', -FONT_STEP, FONT_MIN, FONT_MAX)}
            disabled={settings.sentenceFontSize <= FONT_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.sentenceFontSize <= FONT_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={settings.sentenceFontSize <= FONT_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentenceFontSize}pt</Text>
            <Text style={[styles.stepperPreview, { fontSize: settings.sentenceFontSize }]}>Āa</Text>
          </View>

          <Pressable
            onPress={() => bump('sentenceFontSize', FONT_STEP, FONT_MIN, FONT_MAX)}
            disabled={settings.sentenceFontSize >= FONT_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.sentenceFontSize >= FONT_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={settings.sentenceFontSize >= FONT_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
      </View>

      {/* Familiar Word Threshold */}
      <Text style={styles.sectionHeader}>Familiar Word Threshold</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => bump('familiarThreshold', -FAMILIAR_STEP, FAMILIAR_MIN, FAMILIAR_MAX)}
            disabled={settings.familiarThreshold <= FAMILIAR_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.familiarThreshold <= FAMILIAR_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={settings.familiarThreshold <= FAMILIAR_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>
              {settings.familiarThreshold === 0 ? 'Off' : settings.familiarThreshold}
            </Text>
            <Text style={styles.stepperLabel}>
              {settings.familiarThreshold === 0
                ? 'Disabled'
                : `sentence${settings.familiarThreshold === 1 ? '' : 's'} seen`}
            </Text>
          </View>

          <Pressable
            onPress={() => bump('familiarThreshold', FAMILIAR_STEP, FAMILIAR_MIN, FAMILIAR_MAX)}
            disabled={settings.familiarThreshold >= FAMILIAR_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.familiarThreshold >= FAMILIAR_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={settings.familiarThreshold >= FAMILIAR_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
        <Text style={styles.familiarHint}>
          Learning words turn green after appearing in this many sentences
        </Text>
      </View>

      {/* OpenRouter API Key */}
      <Text style={styles.sectionHeader}>OpenRouter API Key</Text>
      <View style={styles.card}>
        <View style={styles.apiKeyRow}>
          <TextInput
            style={styles.apiKeyInput}
            value={settings.openRouterApiKey}
            onChangeText={(v) => setSetting('openRouterApiKey', v.trim())}
            placeholder="sk-or-..."
            placeholderTextColor={Colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={!apiKeyVisible}
          />
          <Pressable
            onPress={() => setApiKeyVisible((prev) => !prev)}
            style={({ pressed }) => [styles.apiKeyEye, pressed && styles.pressed]}
            accessibilityLabel={apiKeyVisible ? 'Hide API key' : 'Show API key'}
          >
            <Ionicons
              name={apiKeyVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={Colors.textSecondary}
            />
          </Pressable>
        </View>
        <Text style={styles.familiarHint}>
          Pays for writing stories and for narration. Stored only on this device.
        </Text>
        <Pressable
          onPress={() => Linking.openURL(OPENROUTER_KEYS_URL)}
          style={({ pressed }) => pressed && styles.pressed}
          accessibilityRole="link"
        >
          <Text style={styles.link}>Get a key at openrouter.ai</Text>
        </Pressable>
      </View>

      {/* AI Models */}
      <Text style={styles.sectionHeader}>AI Models</Text>
      <View style={styles.card}>
        {MODEL_ROLE_ORDER.map((role, i) => (
          <Pressable
            key={role}
            onPress={() => setPickingModel(role)}
            style={({ pressed }) => [
              styles.modelRow,
              i > 0 && styles.rowDivider,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{MODEL_ROLES[role].title}</Text>
              <Text style={styles.rowHint}>{MODEL_ROLES[role].description}</Text>
              <Text style={styles.modelName}>{modelName(role, modelIds[role])}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
          </Pressable>
        ))}
      </View>

      {/* Narration */}
      <Text style={styles.sectionHeader}>Narration</Text>
      <View style={styles.card}>
        <View style={styles.modelRow}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Narrate new stories</Text>
            <Text style={styles.rowHint}>
              Adds a recorded voice to each new story and chapter, for about $0.25 per 200
              sentences. You can also add it later to any story.
            </Text>
          </View>
          <Switch
            value={settings.narrateNewStories}
            onValueChange={(v) => setSetting('narrateNewStories', v)}
          />
        </View>
        <View style={[styles.apiKeyRow, styles.rowDivider]}>
          <TextInput
            style={styles.apiKeyInput}
            value={settings.elevenLabsVoiceId}
            onChangeText={(v) => setSetting('elevenLabsVoiceId', v.trim())}
            placeholder="W8lBaQb9YIoddhxfQNLP"
            placeholderTextColor={Colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <Text style={styles.familiarHint}>
          ElevenLabs voice ID. The default is Siqi Liu (Mandarin).
        </Text>
      </View>

      {/* Voice Selection */}
      <Text style={styles.sectionHeader}>Text-to-Speech Voice</Text>
      <View style={styles.card}>
        <Pressable
          onPress={() => setVoicesExpanded((prev) => !prev)}
          style={({ pressed }) => [styles.collapsibleHeader, pressed && styles.pressed]}
        >
          <View style={styles.collapsibleHeaderText}>
            <Text style={styles.selectedVoiceLabel}>{selectedVoiceName}</Text>
          </View>
          <Ionicons
            name={voicesExpanded ? 'chevron-up' : 'chevron-down'}
            size={20}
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
                  style={({ pressed }) => [styles.voiceRow, pressed && styles.pressed]}
                >
                  <View style={styles.voiceInfo}>
                    <Text style={[styles.voiceName, isSelected && styles.voiceNameSelected]}>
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
                    <Ionicons name="checkmark" size={20} color={Colors.primary} />
                  )}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </ScrollView>
    <ModelPickerModal
      role={pickingModel}
      selectedId={pickingModel ? modelIds[pickingModel] : ''}
      onSelect={handleSelectModel}
      onClose={() => setPickingModel(null)}
    />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: 24,
  },
  centered: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 8,
  },
  card: {
    backgroundColor: Colors.surface,
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.7,
  },

  // Stepper
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 20,
  },
  stepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  stepperLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  stepperPreview: {
    color: Colors.text,
    marginTop: 4,
  },
  familiarHint: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },

  // Collapsible voice header
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  collapsibleHeaderText: {
    flex: 1,
  },
  selectedVoiceLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: Colors.text,
  },

  // Voice list
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  voiceInfo: {
    flex: 1,
  },
  voiceName: {
    fontSize: 15,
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
    fontSize: 13,
    color: Colors.textSecondary,
  },
  voiceQuality: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '500',
  },

  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: Colors.text,
  },
  rowHint: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  modelName: {
    fontSize: 15,
    color: Colors.primary,
    marginTop: 6,
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primary,
    textAlign: 'center',
    paddingBottom: 14,
  },

  apiKeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  apiKeyInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.background,
  },
  apiKeyEye: {
    padding: 8,
  },
});
