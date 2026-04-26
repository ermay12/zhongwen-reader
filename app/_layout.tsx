import { Colors } from "@/constants/theme";
import { DictionaryProvider } from "@/hooks/useDictionary";
import { SettingsProvider } from "@/hooks/useSettings";
import { StoryProgressProvider } from "@/hooks/useStoryProgress";
import { UserBooksProvider } from "@/hooks/useUserBooks";
import { UserStoriesProvider } from "@/hooks/useUserStories";
import { WordStoreProvider } from "@/hooks/useWordStore";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { Pressable } from "react-native";

export default function RootLayout() {
  return (
    <SettingsProvider>
      <WordStoreProvider>
        <StoryProgressProvider>
          <DictionaryProvider>
          <UserStoriesProvider>
          <UserBooksProvider>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: Colors.primary },
              headerTintColor: Colors.textLight,
              headerTitleStyle: { fontWeight: 'bold' },
            }}
          >
            <Stack.Screen
              name="(tabs)"
              options={{
                title: "ZhongguoReader",
                headerRight: () => (
                  <Pressable onPress={() => router.push('/settings' as any)}>
                    <Ionicons name="settings-outline" size={22} color={Colors.textLight} />
                  </Pressable>
                ),
              }}
            />
            <Stack.Screen name="story/[storyId]" options={{ title: "" }} />
            <Stack.Screen name="book/[bookId]" options={{ title: "" }} />
            <Stack.Screen name="settings" options={{ title: "Settings" }} />
          </Stack>
          </UserBooksProvider>
          </UserStoriesProvider>
          </DictionaryProvider>
        </StoryProgressProvider>
      </WordStoreProvider>
    </SettingsProvider>
  );
}
