import { request } from '../src/services/request';
import { API_URL } from '../src/config/api';
import { saveTokens } from '../src/services/authStorage';
import { api } from '../src/services/apiFetch';
import { saveGoal, getGoals } from '../src/services/goalService';
import {
  getGoalPlan,
  generateGoalPlan,
  acceptGoalPlan,
} from '../src/services/goalPlanService';
import {
  getTodayTasks,
  completeTask,
  getGoalTasks,
} from '../src/services/taskService';
import {
  enqueueTask,
  synchronizeWorkspace,
} from '../src/services/workspaceOffline';
import { generate } from '../src/personal/ai';
import {
  getDailyReview,
  generateDailyReview,
} from '../src/services/dailyReviewService';
import { getNow } from '../src/services/nowService';
import {
  createMemory,
  correctMemory,
  getMemoryHistory,
} from '../src/services/memoryService';
import {
  createPreference,
  getPreferences,
} from '../src/services/preferenceService';
import {
  saveDailyContext,
  createAdaptiveProposal,
  acceptAdaptiveProposal,
  undoAdaptiveChange,
} from '../src/services/adaptivePlanningService';
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-keychain', () => {
  const entries = new Map();
  return {
    getGenericPassword: async ({ service }: any) =>
      entries.get(service) || false,
    setGenericPassword: async (
      username: string,
      password: string,
      { service }: any,
    ) => entries.set(service, { username, password }),
    resetGenericPassword: async ({ service }: any) => entries.delete(service),
  };
});
jest.mock('../src/personal/ai', () => ({ generate: jest.fn() }));
const signal = new AbortController().signal;
async function login(email: string, register = true) {
  const r = await request(
    API_URL + '/auth/' + (register ? 'register' : 'login'),
    {
      method: 'POST',
      body: JSON.stringify({ email, password: 'test-only-password' }),
    },
  );
  expect(r.ok).toBeTruthy();
  await saveTokens(await r.json());
}
beforeAll(async () => {
  globalThis.lifeosPersonal = true;
  await login('a@test.local');
});
test('local session, goal, reviewed seven day plan and task completion', async () => {
  const id = await saveGoal({
    goal: 'Study',
    reason: 'Learn',
    minutesPerDay: 20,
  });
  expect(await getGoalPlan(id, signal)).toBeNull();
  (generate as jest.Mock).mockResolvedValueOnce({
    model: 'test',
    value: {
      summary: 'Study',
      days: Array.from({ length: 7 }, (_, i) => ({
        day: i + 1,
        title: 'Lesson',
        actions: [{ instruction: 'Read', minutes: 15 }],
      })),
    },
  });
  await generateGoalPlan(id);
  expect((await getTodayTasks(signal)).tasks).toHaveLength(0);
  await acceptGoalPlan(id);
  await acceptGoalPlan(id);
  const today = await getTodayTasks(signal);
  expect(today.tasks).toHaveLength(1);
  await completeTask(today.tasks[0].id);
  expect((await getGoalTasks(id, signal)).progress.activity).toMatchObject({
    completed: 1,
    total: 7,
  });
});
test('workspace, profile and local account isolation', async () => {
  await enqueueTask({ title: 'Walk', minutes: 15 });
  const t = await synchronizeWorkspace();
  expect(t.tasks.some(i => i.instruction === 'Walk')).toBe(true);
  await api('/profile', 'PUT', { profile: { name: 'Test' }, revision: 0 });
  await login('b@test.local');
  expect(await getGoals(signal)).toHaveLength(0);
  await login('a@test.local', false);
  expect(await api('/profile')).toMatchObject({ profile: { name: 'Test' } });
  expect(await api('/briefing')).toMatchObject({ pending: 7 });
});
test('assistant proposals require review and can be undone', async () => {
  (generate as jest.Mock).mockResolvedValueOnce({
    value: { answer: 'Go', tasks: [{ title: 'Read', minutes: 10 }] },
  });
  const { proposal } = await api<any>('/ai/assistant', 'POST', {
    input: 'Plan',
  });
  const review = (decision: string) =>
    api('/ai/actions/' + proposal.id + '/' + decision, 'POST', {
      confirmed: true,
    });
  await review('apply');
  expect(await api('/analytics')).toMatchObject({ total: 9 });
  await review('undo');
  expect(await api('/analytics')).toMatchObject({ total: 8 });
});
test('daily review and time budget changes', async () => {
  const { date } = await getNow(signal);
  const { metrics } = await getDailyReview(date, signal);
  expect(metrics.completedTasks).toBe(1);
  (generate as jest.Mock).mockResolvedValueOnce({
    value: {
      summary: 'Review',
      observations: [],
      strengths: [],
      areasToImprove: [],
      recommendedNextAction: 'Walk',
    },
  });
  expect((await generateDailyReview(date)).insight.summary).toBe('Review');
  await saveDailyContext(date, {
    availableMinutes: 5,
    priorityTaskId: null,
    blocker: '',
    note: '',
  });
  const result = await createAdaptiveProposal(date, 'first');
  if (result.kind !== 'proposal') throw Error('Expected a proposal');
  const { change } = await acceptAdaptiveProposal(result.proposal.id, 'second');
  expect((await getTodayTasks(signal)).tasks).toHaveLength(1);
  await undoAdaptiveChange(change.id);
  expect((await getTodayTasks(signal)).tasks).toHaveLength(2);
});
test('routine and reviewed calendar scheduling', async () => {
  const day = new Date(Date.now() + 172800000).toISOString().slice(0, 10);
  await api('/planner/routine', 'PUT', {
    routine: {
      timeZone: 'UTC',
      wake: '07:00',
      sleep: '23:00',
      place: 'Office',
      start: '09:00',
      end: '17:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      allows: 'both',
      breaks: [],
    },
    revision: 0,
  });
  const setup = await api<any>('/planner/routine');
  const task = setup.tasks[0];
  await api('/planner/tasks/' + task.id + '/context', 'PUT', {
    context: 'work',
    revision: task.revision,
  });
  const plan = await api<any>('/planner/day', 'POST', { day });
  expect(plan.selected.length).toBeGreaterThan(0);
  await api('/ai/actions/' + plan.proposal.id + '/apply', 'POST', {
    confirmed: true,
  });
  const cal = await api<any>('/calendar?start=' + day + '&end=2099-12-31');
  expect(cal.items.length).toBe(plan.selected.length);
});
test('notes, preferences and history', async () => {
  await api('/knowledge', 'POST', {
    kind: 'note',
    title: 'Camping',
    content: 'Bring tents',
  });
  expect((await api<any>('/search?q=tents&mode=keyword')).items[0].title).toBe(
    'Camping',
  );
  const m = await createMemory(20);
  await correctMemory(m, 15);
  expect((await getMemoryHistory(m.id)).versions).toHaveLength(2);
  await createPreference('planning.max_major_tasks', 'PLANNING', 2);
  expect((await getPreferences(signal))[0].value).toBe(2);
});
test('new profile has a goal prompt and completed days have a review action', async () => {
  await login('review@test.local');
  expect((await getNow(signal)).recommendation?.action).toBe('SET_DIRECTION');
  await enqueueTask({ title: 'Read', minutes: 20 });
  const { tasks } = await synchronizeWorkspace();
  await completeTask(tasks[0].id);
  expect((await getNow(signal)).recommendation?.action).toBe('REVIEW_DAY');
});
test('project, milestones, graph and local export', async () => {
  const goalId = await saveGoal({
    goal: 'Read',
    reason: 'Learn',
    minutesPerDay: 10,
    desiredOutcome: {
      title: 'One book',
      description: '',
      targetDate: null,
      targetValue: null,
      targetUnit: null,
    },
    milestones: [
      {
        title: 'Chapter one',
        description: '',
        targetDate: null,
        targetValue: null,
        targetUnit: null,
      },
    ],
  });
  const { item } = await api<any>('/projects', 'POST', {
    title: 'Club',
    description: 'Book club',
    goalId,
  });
  const detail = await api<any>('/projects/' + item.id);
  expect(detail.milestones[0].title).toBe('Chapter one');
  expect((await api<any>('/graph?root=' + item.id)).edges[0].target_id).toBe(
    goalId,
  );
  const data = await api<any>('/privacy/export');
  expect(data.projects[0].title).toBe('Club');
  expect(JSON.stringify(data)).not.toContain('test-only-password');
});
test('unconfirmed actions and invalid account deletion cannot mutate data', async () => {
  await expect(
    api('/privacy/delete-account', 'POST', {
      confirmation: 'DELETE MY ACCOUNT',
      password: 'wrong',
    }),
  ).rejects.toThrow();
  expect((await getGoals(signal))[0].goal).toBe('Read');
  (generate as jest.Mock).mockResolvedValueOnce({
    value: { answer: 'Next', tasks: [{ title: 'Review', minutes: 10 }] },
  });
  const { proposal } = await api<any>('/ai/assistant', 'POST', {
    input: 'Break down',
  });
  await expect(
    api('/ai/actions/' + proposal.id + '/apply', 'POST', { confirmed: false }),
  ).rejects.toThrow();
  expect((await api<any>('/analytics')).total).toBe(1);
});
