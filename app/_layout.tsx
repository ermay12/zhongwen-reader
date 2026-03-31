import { Stack } from "expo-router";
import { WordStoreProvider } from "@/hooks/useWordStore";
import { StoryProgressProvider } from "@/hooks/useStoryProgress";
import { Colors } from "@/constants/theme";

export default function RootLayout() {
  return (
    <WordStoreProvider>
      <StoryProgressProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: Colors.primary },
            headerTintColor: Colors.textLight,
            headerTitleStyle: { fontWeight: 'bold' },
          }}
        >
          <Stack.Screen name="index" options={{ title: "ZhongguoReader" }} />
          <Stack.Screen name="story/[storyId]" options={{ title: "" }} />
        </Stack>
      </StoryProgressProvider>
    </WordStoreProvider>
  );
}
