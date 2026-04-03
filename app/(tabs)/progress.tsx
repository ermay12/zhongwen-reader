import { Colors } from '@/constants/theme';
import { useWordStore } from '@/hooks/useWordStore';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

/** Returns the last `count` dates as YYYY-MM-DD strings, oldest first. */
function getLastNDays(count: number): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    );
  }
  return days;
}

/** Format "2026-04-01" as "Apr 1" */
function formatDateLabel(dateStr: string): string {
  const [, month, day] = dateStr.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(month, 10) - 1]} ${parseInt(day, 10)}`;
}

const MIN_CHART_DAYS = 14;
const X_LABEL_COUNT = 7;
const BAR_MAX_HEIGHT = 160;

/** Number of days between two YYYY-MM-DD strings (inclusive of both endpoints = diff + 1). */
function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00');
  const db = new Date(b + 'T00:00:00');
  return Math.round((db.getTime() - da.getTime()) / (86400 * 1000)) + 1;
}

export default function ProgressScreen() {
  const { learnedCount, seenCount, dailyProgress, isLoaded } = useWordStore();

  if (!isLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  // Determine chart range: from earliest tracked date to today, minimum 14 days
  const allDates = Object.keys(dailyProgress).sort();
  const todayKey = getLastNDays(1)[0];
  let chartDays = MIN_CHART_DAYS;
  if (allDates.length > 0 && allDates[0] < todayKey) {
    chartDays = Math.max(MIN_CHART_DAYS, daysBetween(allDates[0], todayKey));
  }

  const days = getLastNDays(chartDays);
  const values = days.map((d) => dailyProgress[d] ?? 0);

  // Fill gaps: carry forward the previous known value
  const filled: number[] = [];
  let lastKnown = 0;
  for (let i = 0; i < days.length; i++) {
    if (values[i] > 0) {
      lastKnown = values[i];
    }
    filled.push(lastKnown);
  }

  const maxValue = Math.max(...filled, 1);
  const learningCount = seenCount - learnedCount;

  // Pick ~7 evenly spaced indices for x-axis labels
  const labelIndices = new Set<number>();
  for (let i = 0; i < X_LABEL_COUNT; i++) {
    labelIndices.add(Math.round((i * (days.length - 1)) / (X_LABEL_COUNT - 1)));
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Stats cards */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="checkmark-circle" size={28} color={Colors.primary} />
            <Text style={styles.statNumber}>{learnedCount}</Text>
            <Text style={styles.statLabel}>Learned</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="eye" size={28} color="#F5C842" />
            <Text style={styles.statNumber}>{learningCount}</Text>
            <Text style={styles.statLabel}>Learning</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="library" size={28} color={Colors.textSecondary} />
            <Text style={styles.statNumber}>{seenCount}</Text>
            <Text style={styles.statLabel}>Total Seen</Text>
          </View>
        </View>

        {/* Chart */}
        <Text style={styles.sectionHeader}>Words Learned (Last {chartDays} Days)</Text>
        <View style={styles.chartCard}>
          {maxValue === 0 ? (
            <View style={styles.emptyChart}>
              <Ionicons name="bar-chart-outline" size={48} color={Colors.border} />
              <Text style={styles.emptyText}>Learn some words to see your progress!</Text>
            </View>
          ) : (
            <>
              {/* Y-axis labels */}
              <View style={styles.yAxis}>
                <Text style={styles.yLabel}>{maxValue}</Text>
                <Text style={styles.yLabel}>{Math.round(maxValue / 2)}</Text>
                <Text style={styles.yLabel}>0</Text>
              </View>
              {/* Bars */}
              <View style={styles.chartArea}>
                <View style={styles.barsContainer}>
                  {filled.map((val, i) => {
                    const height = (val / maxValue) * BAR_MAX_HEIGHT;
                    return (
                      <View key={days[i]} style={styles.barColumn}>
                        <View style={styles.barWrapper}>
                          <View
                            style={[
                              styles.bar,
                              {
                                height: Math.max(height, val > 0 ? 4 : 0),
                                backgroundColor: i === days.length - 1 ? Colors.primary : Colors.primaryLight,
                              },
                            ]}
                          />
                        </View>
                        <Text style={[styles.xLabel, !labelIndices.has(i) && styles.xLabelHidden]}>
                          {labelIndices.has(i) ? formatDateLabel(days[i]) : ' '}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  statNumber: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.text,
  },
  statLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingTop: 24,
    paddingBottom: 8,
  },
  chartCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    flexDirection: 'row',
  },
  emptyChart: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  yAxis: {
    width: 32,
    height: BAR_MAX_HEIGHT,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginRight: 8,
  },
  yLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  chartArea: {
    flex: 1,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barWrapper: {
    height: BAR_MAX_HEIGHT,
    justifyContent: 'flex-end',
    width: '100%',
  },
  bar: {
    borderRadius: 3,
    width: '100%',
    minWidth: 6,
  },
  xLabel: {
    fontSize: 9,
    height: 30,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  xLabelHidden: {
    opacity: 0,
  },
});
