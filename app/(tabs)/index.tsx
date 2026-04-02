import { FlatList, View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { stories } from '@/data/storyIndex';
import { useStoryProgress } from '@/hooks/useStoryProgress';
import StoryCard from '@/components/StoryCard';
import { Colors } from '@/constants/theme';

export default function HomeScreen() {
  const { getProgress, hasProgress, isLoaded } = useStoryProgress();

  if (!isLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <FlatList
        data={stories}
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
    </SafeAreaView>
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
