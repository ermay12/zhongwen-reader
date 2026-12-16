import { DictionaryProvider } from "@/hooks/useDictionary";
import { SettingsProvider } from "@/hooks/useSettings";
import { SpacedRepetitionProvider } from "@/hooks/useSpacedRepetition";
import { StoryAudioProvider } from "@/hooks/useStoryAudio";
import { StoryProgressProvider } from "@/hooks/useStoryProgress";
import { ThemeProvider, useTheme } from "@/hooks/useTheme";
import { UserBooksProvider } from "@/hooks/useUserBooks";
import { UserStoriesProvider } from "@/hooks/useUserStories";
import { WordStoreProvider } from "@/hooks/useWordStore";
import { Ionicons } from "@expo/vector-icons";
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from "@react-navigation/native";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useMemo } from "react";
import { Pressable } from "react-native";

function AppStack() {
  const { colors, isDark } = useTheme();
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.tint,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [colors, isDark]);

  // The native view behind every screen, visible during transitions.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  return (
    <NavigationThemeProvider value={navigationTheme}>
      {/* The header is dark blue in both themes. */}
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.header },
          headerTintColor: colors.textLight,
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        <Stack.Screen
          name="(tabs)"
          options={{
            title: "Zhongwen reader",
            headerRight: () => (
              <Pressable onPress={() => router.push('/settings' as any)}>
                <Ionicons name="settings-outline" size={22} color={colors.textLight} />
              </Pressable>
            ),
          }}
        />
        <Stack.Screen name="story/[storyId]" options={{ title: "" }} />
        <Stack.Screen name="book/[bookId]" options={{ title: "" }} />
        <Stack.Screen name="hanzi/practice" options={{ title: "" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
      </Stack>
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SettingsProvider>
      <ThemeProvider>
      <WordStoreProvider>
        <StoryProgressProvider>
          <DictionaryProvider>
          <StoryAudioProvider>
          <UserStoriesProvider>
          <UserBooksProvider>
          <SpacedRepetitionProvider>
          <AppStack />
          </SpacedRepetitionProvider>
          </UserBooksProvider>
          </UserStoriesProvider>
          </StoryAudioProvider>
          </DictionaryProvider>
        </StoryProgressProvider>
      </WordStoreProvider>
      </ThemeProvider>
    </SettingsProvider>
  );
}
