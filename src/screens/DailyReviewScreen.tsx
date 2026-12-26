import { displayError } from '../services/displayError';
import ScrollView from '../components/ScreenScroll';
import Button from '../components/ActionButton';
import { colors, surface, typography } from '../ui/theme';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { DailyReviewRequestError, generateDailyReview, getDailyReview, type DailyReview, type ReviewMetrics } from '../services/dailyReviewService';
import TextAction from '../components/TextAction';

type Props = { date: string; onBack: () => void; onReplan: () => void };

function Section({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{items.map((item, index) => <Text key={`${title}-${index}`} style={styles.item}>• {item}</Text>)}</View>;
}

export default function DailyReviewScreen({ date, onBack, onReplan }: Props) {
  const [metrics, setMetrics] = useState<ReviewMetrics | null>(null);
  const [review, setReview] = useState<DailyReview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    setIsLoading(true); setError('');
    void getDailyReview(date, controller.signal).then((result) => {
      if (active) { setMetrics(result.metrics); setReview(result.review); }
    }).catch(() => { if (active) setError('Could not load the review. Check your connection.'); })
      .finally(() => { clearTimeout(timeout); if (active) setIsLoading(false); });
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [date, reload]);

  async function generate() {
    if (isGenerating) return;
    setIsGenerating(true); setError('');
    try { const result = await generateDailyReview(date); setReview(result); setMetrics(result.metrics); }
    catch (requestError) {
      setError(requestError instanceof DailyReviewRequestError && requestError.code === 'ai_rate_limited'
        ? 'The AI request limit was reached. Please try again shortly.'
        : requestError instanceof DailyReviewRequestError ? displayError(requestError) : 'Could not reach the backend.');
    } finally { setIsGenerating(false); }
  }

  return <ScrollView contentContainerStyle={styles.container}>
    <TextAction label="Back to Today" onPress={onBack} disabled={isGenerating} />
    <Text style={styles.eyebrow}>DAILY REVIEW</Text><Text style={styles.heading}>A moment to reflect</Text><Text style={styles.date}>{date}</Text>
    {isLoading ? <ActivityIndicator style={styles.loading} size="large" /> : error && !metrics ? <View style={styles.message}><Text style={styles.error}>{error}</Text><Button title="Try again" onPress={() => setReload((value) => value + 1)} /></View> : metrics ? <>
      <View style={styles.summary}><Text style={styles.percent}>{metrics.completionRate}%</Text><Text style={styles.count}>{metrics.completedTasks} completed · {metrics.incompleteTasks} incomplete</Text><Text style={styles.muted}>{metrics.goals.length} goal{metrics.goals.length === 1 ? '' : 's'} represented</Text></View>
      {metrics.milestoneProgress.length>0?<View style={styles.milestones}><Text style={styles.sectionTitle}>Achievement progress</Text>{metrics.milestoneProgress.map((item)=><Text key={item.goalId} style={styles.item}>{item.goalTitle}: {item.completed}/{item.total} milestones ({item.percent}%){item.outcomeTitle?`\nOutcome: ${item.outcomeTitle}`:''}</Text>)}<Text style={styles.muted}>Milestones change only when you explicitly confirm them.</Text></View>:null}
      {metrics.totalTasks === 0 ? <View style={styles.message}><Text style={styles.sectionTitle}>No tasks to review</Text><Text style={styles.muted}>No tasks were scheduled for this day.</Text></View> : review ? <>
        <Text style={styles.aiSummary}>{review.insight.summary}</Text>
        <Section title="Observations" items={review.insight.observations} /><Section title="Strengths" items={review.insight.strengths} /><Section title="Areas to improve" items={review.insight.areasToImprove} />
        <View style={styles.next}><Text style={styles.sectionTitle}>Recommended next action</Text><Text style={styles.item}>{review.insight.recommendedNextAction}</Text><Text style={styles.muted}>Did your available time or priority change?</Text><Button title="Return to your day" onPress={onReplan} /></View>
      </> : <View style={styles.message}><Text style={styles.sectionTitle}>Insight not generated yet</Text><Text style={styles.muted}>Generate a review when you are ready. It will reflect on the progress shown above.</Text><Button title={isGenerating ? 'Generating…' : 'Generate AI insight'} onPress={() => void generate()} disabled={isGenerating} /></View>}
    </> : null}
    {error && metrics ? <Text style={styles.error}>{error}</Text> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 54, paddingBottom: 42, backgroundColor: colors.paper },
  eyebrow:{...typography.eyebrow,marginTop:16}, heading: { fontSize: 30, lineHeight:37, color:colors.ink, fontWeight: '700', marginTop: 8 }, date: { color: colors.subtle, marginTop: 6 }, loading: { marginTop: 48 },
  summary: { ...surface, paddingVertical: 24, marginTop: 24, borderTopWidth:2,borderBottomWidth:1,borderColor:colors.green }, percent: { fontSize: 36, fontWeight: '800', color: colors.green }, count: { fontSize: 17, color:colors.ink, fontWeight: '700', marginTop: 5 }, muted: { color: colors.muted, lineHeight: 21, marginTop: 6 },
  aiSummary: { fontSize: 19, color:colors.ink, lineHeight: 27, marginTop: 26 }, milestones:{marginTop:18,paddingVertical:16,borderBottomWidth:1,borderBottomColor:colors.line}, section: { marginTop: 24 }, sectionTitle: { fontSize: 18, color:colors.ink, fontWeight: '700', marginBottom: 8 }, item: { fontSize: 16, color:colors.ink, lineHeight: 23, marginBottom: 7 }, next: { marginTop: 26, padding: 17, borderLeftWidth:3,borderLeftColor:colors.green, backgroundColor: colors.greenSoft }, message: { gap: 14, marginTop: 32 }, error: { color: colors.danger, marginTop: 18 },
});
