import { Stack } from "expo-router";
import { WordStoreProvider } from "@/hooks/useWordStore";
import { Colors } from "@/constants/theme";

export default function RootLayout() {
  return (
    <WordStoreProvider>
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
    </WordStoreProvider>
  );
}
