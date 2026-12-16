import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MODEL_ROLES } from '@/lib/models';
import { LlmConfig } from '@/lib/openRouter';

const SETTINGS_KEY = '@zhongguo/settings';

/** 'system' follows the phone's own light/dark mode. */
export type AppearanceSetting = 'system' | 'light' | 'dark';

interface Settings {
  appearance: AppearanceSetting;
  ttsVoiceIdentifier: string | null;
  sentencePlaybackRate: number;
  sentenceFontSize: number;
  familiarThreshold: number;
  autoPlayOnPage: boolean;
  /** Pays for everything: story writing, word splitting and narration. */
  openRouterApiKey: string;
  /**
   * OpenRouter model ids. null means "the app's default", and is stored as
   * null so that changing a default in lib/models.ts reaches everyone who never
   * picked a model themselves.
   */
  complexModel: string | null;
  basicModel: string | null;
  /** Generate narration as the last step of writing a story or chapter. */
  narrateNewStories: boolean;
  elevenLabsVoiceId: string;
}

/**
 * What may be on disk. Installs from before OpenRouter also hold these two
 * keys. They are unused, but deliberately carried along on every save rather
 * than dropped, so going back to an older build still works.
 */
type StoredSettings = Partial<Settings> & {
  claudeApiKey?: string;
  elevenLabsApiKey?: string;
};

// Siqi Liu — multilingual voice that handles Mandarin well.
const DEFAULT_ELEVENLABS_VOICE_ID = 'W8lBaQb9YIoddhxfQNLP'; // Siqi Liu

const defaults: Settings = {
  appearance: 'system',
  ttsVoiceIdentifier: null,
  sentencePlaybackRate: 0.3,
  sentenceFontSize: 18,
  familiarThreshold: 5,
  autoPlayOnPage: true,
  openRouterApiKey: '',
  complexModel: null,
  basicModel: null,
  narrateNewStories: false,
  elevenLabsVoiceId: DEFAULT_ELEVENLABS_VOICE_ID,
};

interface SettingsContextValue {
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** The key and the two resolved models, ready to hand to lib/generate*. */
  llm: LlmConfig;
  isLoaded: boolean;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const json = await AsyncStorage.getItem(SETTINGS_KEY);
        if (json) {
          const stored = JSON.parse(json) as StoredSettings;
          setSettings({
            ...defaults,
            // Having an ElevenLabs key used to be what turned narration on.
            narrateNewStories: !!stored.elevenLabsApiKey,
            ...stored,
          });
        }
      } catch (e) {
        console.error('Failed to load settings from AsyncStorage', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const setSetting = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(
        (e) => console.error('Failed to persist settings', e),
      );
      return next;
    });
  }, []);

  const { openRouterApiKey, complexModel, basicModel } = settings;
  const llm = useMemo<LlmConfig>(
    () => ({
      apiKey: openRouterApiKey.trim(),
      complexModel: complexModel ?? MODEL_ROLES.complex.defaultModel,
      basicModel: basicModel ?? MODEL_ROLES.basic.defaultModel,
    }),
    [openRouterApiKey, complexModel, basicModel],
  );

  const contextValue: SettingsContextValue = {
    settings,
    setSetting,
    llm,
    isLoaded,
  };

  return React.createElement(SettingsContext.Provider, { value: contextValue }, children);
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
