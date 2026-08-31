import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = '@zhongguo/settings';

interface Settings {
  ttsVoiceIdentifier: string | null;
  sentencePlaybackRate: number;
  sentenceFontSize: number;
  familiarThreshold: number;
  autoPlayOnPage: boolean;
  claudeApiKey: string;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
}

// Siqi Liu — multilingual voice that handles Mandarin well.
const DEFAULT_ELEVENLABS_VOICE_ID = 'W8lBaQb9YIoddhxfQNLP'; // Siqi Liu

const defaults: Settings = {
  ttsVoiceIdentifier: null,
  sentencePlaybackRate: 0.3,
  sentenceFontSize: 18,
  familiarThreshold: 5,
  autoPlayOnPage: true,
  claudeApiKey: '',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: DEFAULT_ELEVENLABS_VOICE_ID,
};

interface SettingsContextValue {
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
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
          const stored = JSON.parse(json) as Partial<Settings>;
          setSettings({ ...defaults, ...stored });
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

  const contextValue: SettingsContextValue = {
    settings,
    setSetting,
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
