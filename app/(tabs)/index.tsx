import StoryCard from '@/components/StoryCard';
import { Colors } from '@/constants/theme';
import { stories } from '@/data/storyIndex';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded } = useStoryProgress();

  const sortedStories = useMemo(() => {
    return [...stories].sort((a, b) => {
      const aStarted = hasProgress(a.id);
      const bStarted = hasProgress(b.id);
      const aCompleted = aStarted && getProgress(a.id) >= a.sentences.length - 1;
      const bCompleted = bStarted && getProgress(b.id) >= b.sentences.length - 1;

      // In-progress first, not-started middle, completed last
      const rank = (started: boolean, completed: boolean) =>
        completed ? 2 : started ? 0 : 1;
      return rank(aStarted, aCompleted) - rank(bStarted, bCompleted);
    });
  }, [getProgress, hasProgress]);

  if (!isLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={sortedStories}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <Text style={styles.header}>Choose a story</Text>
        }
        renderItem={({ item }) => (
          <StoryCard
            story={item}
            progress={getProgress(item.id)}
            started={hasProgress(item.id)}
            onPress={() => router.push(`/story/${item.id}` as any)}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 16,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 16,
  },
});
