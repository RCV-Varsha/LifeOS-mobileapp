import storage from '@react-native-async-storage/async-storage';
import * as vault from 'react-native-keychain';
import { readTokens } from '../services/authStorage';
import { API_URL } from '../config/api';
import { aiService, generate } from './ai';
import {
  projectInsights,
  schedule,
  correction,
} from '../planning/planning';
import {
  routineBlocks,
  localInstant,
  suggestContext,
  validateRoutine,
} from '../planning/routinePlanning';
import { parseGoalPlan } from '../services/goalPlanService';

type Row = Record<string, any>;
type Data = Record<string, Row[]>;
const uid = () =>
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const response = (body: any, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
function dateKey(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
const progress = (rows: Row[]) => {
  const total = rows.length,
    completed = rows.filter(t => t.status === 'completed').length;
  return {
    completed,
    total,
    percent: total ? Math.round((completed * 100) / total) : 0,
  };
};
// One serialized writer keeps sync receipts and local edits atomic.
let queue = Promise.resolve();
export function localRequest(input: string, init: RequestInit = {}) {
  const run = queue
    .then(() => handle(input, init))
    .catch(e =>
      response({ error: e.message || 'Could not save on device.' }, 400),
    );
  queue = run.then(() => {});
  return run;
}
async function chunks(key: string, value: string) {
  const parts = Array.from(
    { length: Math.ceil(value.length / 120000) },
    (_, i) => value.slice(i * 120000, (i + 1) * 120000),
  );
  await storage.multiSet(
    parts.map((s, i) => [key + '.' + i, s] as [string, string]),
  );
  return parts.length;
}
async function read(key: string, n: number) {
  const entries = await storage.multiGet(
    Array.from({ length: n }, (_, i) => key + '.' + i),
  );
  if (entries.some(([, v]) => v === null))
    throw Error('Incomplete local record.');
  return entries.map(([, v]) => v).join('');
}
async function handle(input: string, init: RequestInit) {
  const [path, query = ''] = input.slice(API_URL.length).split('?');
  const params = Object.fromEntries(
    query.split('&').map(s => s.split('=').map(decodeURIComponent)),
  );
  const [, group, id, action, detail] = path.split('/');
  const method = init.method || 'GET',
    write = method !== 'GET';
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
  const now = new Date().toISOString(),
    date = dateKey(),
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  if (group === 'health' || path === '/auth/logout')
    return response({ status: 'ok' });
  if (group === 'auth') {
    const email = body.email?.trim().toLowerCase(),
      password = body.password;
    if (!email?.includes('@') || !password)
      throw Error('Enter your local email and password.');
    const service = 'lifeos.local.' + email,
      old = await vault.getGenericPassword({ service });
    let userId = old && old.username;
    if (id === 'register') {
      if (old)
        throw Error('This account exists on this phone. Sign in instead.');
      if (password.length < 12) throw Error('Choose at least 12 characters.');
      userId = uid();
      if (!(await vault.setGenericPassword(userId, password, { service })))
        throw Error('Secure storage unavailable.');
      await storage.setItem('email.' + userId, email);
    } else if (!old || old.password !== password) return response({}, 401);
    return response({
      user: { id: userId, status: 'ACTIVE' },
      accessToken: uid(),
      refreshToken: uid(),
    });
  }
  const tokens = await readTokens();
  if (!tokens) throw Error('Sign in on this phone.');
  const auth = new Headers(init.headers).get('Authorization');
  if (auth && auth !== 'Bearer ' + tokens.accessToken) throw Error('Account changed. Retry.');
  const user = tokens.user.id,
    key = 'personal.' + user;
  if (group === 'me') return response({ user: tokens.user });
  const meta = JSON.parse((await storage.getItem(key)) || 'null');
  const db: Data = meta
    ? JSON.parse(await read(key + '.' + meta.slot, meta.count))
    : {};
  const list = (name: string) => db[name] ?? (db[name] = []);
  const find = (name: string, itemId: string) => {
    const item = list(name).find(i => i.id === itemId);
    if (!item) throw Error('Record no longer available.');
    return item;
  };
  function add(name: string, fields: Row) {
    const item: Row = {
      ...fields,
      id: uid(),
      revision: 1,
      created_at: now,
      createdAt: now,
      updated_at: now,
    };
    list(name).unshift(item);
    return item;
  }
  function update(item: Row, fields: Row) {
    const expected = fields.expectedRevision ?? fields.revision;
    if (expected != null && item.revision !== expected)
      throw Error('Record changed. Refresh and retry.');
    Object.assign(item, fields, {
      revision: item.revision + 1,
      updated_at: now,
    });
    return item;
  }
  const drop = (name: string, item: Row) => {
    db[name] = list(name).filter(t => t !== item);
  };
  if (group === 'privacy') {
    if (!write) return response(db);
    const email = await storage.getItem('email.' + user),
      service = 'lifeos.local.' + email;
    const account = await vault.getGenericPassword({ service });
    if (
      body.confirmation !== 'DELETE MY ACCOUNT' ||
      !account ||
      account.username !== user ||
      account.password !== body.password
    )
      throw Error('Incorrect confirmation or password.');
    await storage.multiRemove(
      (
        await storage.getAllKeys()
      ).filter(
        k => k === key || k.startsWith(key + '.') || k === 'email.' + user,
      ),
    );
    await vault.resetGenericPassword({ service: aiService(user) });
    await vault.resetGenericPassword({ service });
    return response({});
  }
  const tasks = list('tasks'),
    goals = list('goals'),
    projects = list('projects'),
    notes = list('knowledge'),
    events = list('calendar');
  const profile = list('profile')[0] ?? {
    profile: {
      name: '',
      role: '',
      focus: '',
      routine: '',
      start: '',
      end: '',
      sessionMinutes: null,
    },
    revision: 0,
  };
  const pending = tasks
    .filter(t => t.status === 'pending')
    .sort((a, b) => b.priority - a.priority);
  const today = tasks.filter(
    t =>
      t.date <= date &&
      (t.status === 'pending' ||
        (t.completedAt && dateKey(new Date(t.completedAt)) === date)),
  );
  const active = (name: string, k: string) =>
    list(name).find(p => p.key === k && p.status === 'ACTIVE')?.value;
  const buffer = active('memories', 'planning.daily_buffer_minutes') ?? 0,
    limit = active('preferences', 'planning.max_major_tasks') ?? null;
  const ai = async (
    format: string,
    data: unknown,
    file?: { mimeType: string; data: string },
  ) => generate(user, format, data, init.signal, file);
  const personal = {
    profile: profile.profile,
    buffer,
    limit,
    style: active('preferences', 'interaction.explanation_length'),
  };
  function taskFields(p: Row) {
    return {
      instruction: p.title,
      description: p.description || '',
      planned_minutes: p.minutes || 15,
      plannedMinutes: p.minutes || 15,
      actual_minutes: p.actualMinutes ?? null,
      project_id: p.projectId ?? null,
      priority: p.priority ?? 2,
      category: p.category || 'General',
      deadline: p.deadline ?? null,
    };
  }
  function createTask(p: Row, extra: Row = {}) {
    return add('tasks', {
      ...taskFields(p),
      goalId: 'local',
      goalTitle: 'My tasks',
      goalPlanId: 'local',
      date,
      dayNumber: 1,
      position: 1,
      allocatedMinutes: null,
      completedAt: null,
      milestoneId: null,
      milestoneTitle: null,
      outcomeTitle: null,
      status: 'pending',
      dependencies: [],
      parent_task_id: p.parentTaskId ?? null,
      ...extra,
    });
  }
  function status(t: Row, s: string) {
    return update(t, {
      status: s,
      completedAt: s === 'completed' ? now : null,
    });
  }
  const milestones = (goalId: string) =>
    list('milestones')
      .filter(m => m.goalId === goalId)
      .sort((a, b) => a.sequence - b.sequence);
  const outcome = (goalId: string) =>
    list('outcome').find(o => o.goalId === goalId);
  const addOutcome = (goalId: string, p: Row) =>
    add('outcome', {
      ...p,
      goalId,
      outcomeType: p.targetValue == null ? 'qualitative' : 'measurable',
      status: 'in_progress',
    });
  const addMilestone = (goalId: string, p: Row) =>
    add('milestones', {
      ...p,
      goalId,
      outcomeId: outcome(goalId)?.id,
      sequence: milestones(goalId).length + 1,
      status: 'not_started',
    });
  const proposal = (changes: Row[], summary: string, source: string) =>
    changes.length
      ? add('actions', {
          changes,
          summary,
          source,
          status: 'pending',
          result: null,
        })
      : null;
  const taskSuggestions = (items: Row[] = []) =>
    items
      .filter(t => typeof t.title === 'string' && t.title.trim())
      .slice(0, 20)
      .map(t => ({
        kind: 'create_task',
        title: t.title,
        minutes: Math.min(
          240,
          Math.max(1, Math.round(Number(t.minutes) || 15)),
        ),
        description: typeof t.description === 'string' ? t.description : '',
        projectId: body.projectId ?? null,
        parentTaskId: body.parentTaskId ?? null,
        deadline: null,
      }));
  const sources = [...notes, ...projects, ...tasks, ...goals]
    .filter(
      t =>
        (!body.projectId && !params.projectId) ||
        t.project_id === (body.projectId || params.projectId) ||
        t.id === (body.projectId || params.projectId),
    )
    .map(t => ({
      id: t.id,
      kind: t.kind || (t.instruction ? 'task' : t.goal ? 'goal' : 'project'),
      title: t.title || t.instruction || t.goal,
      excerpt: (t.content || t.description || t.reason || '').slice(0, 700),
      score: 1,
      reason: 'Local record',
    }));
  async function route(): Promise<any> {
    switch (group) {
      case 'profile':
        if (write) {
          if (body.revision !== profile.revision)
            throw Error('Refresh your profile.');
          db.profile = [
            { profile: body.profile, revision: profile.revision + 1 },
          ];
        }
        return list('profile')[0] ?? profile;
      case 'briefing':
        return {
          pending: pending.length,
          projects,
          focus: pending[0] ?? null,
          focusReason: pending.length
            ? 'Highest priority pending task.'
            : 'Add your first task or goal.',
          capacityExplanation: 'Your next 24 hours',
          insights: projectInsights(tasks as any),
          events: events.filter(
            e =>
              Date.parse(e.ends_at) > Date.now() &&
              Date.parse(e.starts_at) < Date.now() + 86400000,
          ),
        };
      case 'workspace':
        return {
          items: tasks.map(t => ({
            ...t,
            subtask_progress: progress(
              tasks.filter(child => child.parent_task_id === t.id),
            ),
          })),
        };
      case 'sync': {
        if (list('receipts').some(r => r.operationId === body.operationId))
          return {};
        const p = body.payload;
        if (body.kind === 'create_task') createTask(p);
        else {
          const t = find('tasks', body.entityId);
          if (body.kind === 'set_task_status') status(t, p.status);
          else
            update(t, { ...taskFields(p), revision: p.revision ?? t.revision });
        }
        add('receipts', { operationId: body.operationId });
        return {};
      }
      case 'goals': {
        if (!id) {
          if (!write) return { goals };
          const goal = add(group, body);
          if (body.desiredOutcome) addOutcome(goal.id, body.desiredOutcome);
          for (const m of body.milestones || []) addMilestone(goal.id, m);
          return { goal };
        }
        const g = find(group, id),
          o = outcome(id),
          ms = milestones(id);
        if (action === 'tasks') {
          const items = tasks.filter(t => t.goalId === id);
          const activity = progress(items);
          return {
            tasks: items,
            progress: {
              activity,
              milestone: ms.length ? progress(ms) : null,
              legacyPercent: activity.percent,
            },
          };
        }
        if (action === 'outcome-suggestions')
          return {
            suggestion: (
              await ai(
                'Suggest {outcome:{title:string,description:string},milestones:[{title:string,description:string,sequence:number}]}',
                g,
              )
            ).value,
          };
        if (action === 'outcome') {
          if (!write) return { outcome: o ?? null };
          if (method === 'DELETE' && o) {
            drop('outcome', o);
            ms.forEach(m => drop('milestones', m));
            return {};
          }
          return { outcome: o ? update(o, body) : addOutcome(id, body) };
        }
        if (action === 'milestones') {
          if (detail === 'order')
            body.ids.forEach((mid: string, i: number) =>
              update(find('milestones', mid), { sequence: i + 1 }),
            );
          else if (write) return { milestone: addMilestone(id, body) };
          return { milestones: milestones(id) };
        }
        if (action === 'plan') {
          let plan = list('plans').find(p => p.goalId === id);
          if (!write) return plan ? { goalPlan: plan } : response({}, 404);
          if (detail === 'accept') {
            if (!plan) throw Error('Generate your plan first.');
            if (plan.status !== 'accepted') {
              update(plan, { status: 'accepted', acceptedAt: now });
              for (const d of plan.plan.days) {
                const when = new Date();
                when.setDate(when.getDate() + d.day - 1);
                d.actions.forEach((a: Row, i: number) =>
                  createTask(
                    { title: a.instruction, minutes: a.minutes },
                    {
                      goalId: id,
                      goalTitle: g.goal,
                      goalPlanId: plan?.id,
                      dayNumber: d.day,
                      position: i + 1,
                      date: dateKey(when),
                      outcomeTitle: o?.title ?? null,
                    },
                  ),
                );
              }
            }
            return { goalPlan: plan };
          }
          if (plan?.status === 'accepted')
            throw Error('Plan already accepted.');
          const result = await ai(
            'Create {summary:string,days:[{day:number,title:string,actions:[{instruction:string,minutes:integer}]}]}. Exactly 7 days numbered 1 through 7, 1 to 3 actions per day. Positive integer minutes, daily sum at most ' +
              g.minutesPerDay,
            { goal: g, personal },
          );
          plan = add('plans', {
            goalId: id,
            goalTitle: g.goal,
            goalReason: g.reason || '',
            minutesPerDay: g.minutesPerDay,
            provider: 'Gemini',
            model: result.model,
            plan: result.value,
            status: 'proposed',
            generatedAt: now,
            acceptedAt: null,
          });
          parseGoalPlan(plan);
          return { goalPlan: plan };
        }
        break;
      }
      case 'milestones': {
        const m = find(group, id);
        if (method === 'DELETE') {
          drop(group, m);
          return {};
        }
        return { milestone: update(m, body) };
      }
      case 'tasks': {
        if (id === 'today')
          return { date, timeZone, tasks: today, progress: progress(today) };
        const t = find(group, id);
        if (action === 'milestone')
          return {
            task: update(t, {
              milestoneId: body.milestoneId,
              milestoneTitle:
                list('milestones').find(m => m.id === body.milestoneId)
                  ?.title ?? null,
            }),
          };
        return {
          task: status(t, action === 'complete' ? 'completed' : 'pending'),
        };
      }

      case 'projects':
      case 'knowledge':
      case 'objectives':
      case 'evidence-memories': {
        const item = id ? find(group, id) : null;
        if (!write)
          return item
            ? {
                project: item,
                objectives: list('objectives').filter(
                  o => o.goalId === item.goal_id,
                ),
                milestones: milestones(item.goal_id),
              }
            : { items: list(group) };
        if (method === 'DELETE' && item) {
          drop(group, item);
          if (item.fileCount)
            await storage.multiRemove(
              Array.from(
                { length: item.fileCount },
                (_, i) => key + '.file.' + id + '.' + i,
              ),
            );
          return {};
        }
        if (action === 'archive' && item)
          return { item: update(item, { status: 'ARCHIVED' }) };
        if (action === 'index' && item) {
          const result = await ai(
            'Return {keywords:string[]} with related concepts and synonyms for search.',
            { title: item.title, content: item.content },
          );
          return { item: update(item, { keywords: result.value.keywords }) };
        }
        const fields = {
          ...body,
          project_id: body.projectId ?? null,
          goal_id: body.goalId ?? null,
          objective_id: body.objectiveId ?? null,
          sourceTitle: body.sourceId
            ? find('knowledge', body.sourceId).title
            : null,
        };
        return {
          item: item
            ? update(item, fields)
            : add(group, {
                status: group === 'evidence-memories' ? 'ACTIVE' : 'active',
                confidence: 'confirmed',
                deadline: null,
                source_url: null,
                ...fields,
              }),
        };
      }
      case 'documents': {
        if (id === 'upload') {
          const blob = init.body as Blob;
          const readFile = (asText: boolean) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(Error('Cannot read file.'));
              if (asText) reader.readAsText(blob);
              else reader.readAsDataURL(blob);
            });
          const mimeType =
            new Headers(init.headers).get('Content-Type') || blob.type;
          const item = add('knowledge', {
            kind: 'document',
            project_id: null,
            title: params.filename,
            mimeType,
            content: mimeType.startsWith('text/') ? await readFile(true) : '',
          });
          item.fileCount = await chunks(
            key + '.file.' + item.id,
            (await readFile(false)).split(',')[1] || '',
          );
          return { item };
        }
        const doc = find('knowledge', id);
        const data = await read(key + '.file.' + id, doc.fileCount);
        const { value } = await ai(
          'Summarize the attached document. Return {summary:string,extractedText:string,tasks:[{title:string,description:string,minutes:number}]}. Only actionable tasks from the document.',
          { name: doc.title },
          {
            mimeType:
              doc.mimeType === 'text/markdown' ? 'text/plain' : doc.mimeType,
            data,
          },
        );
        if (typeof value.summary !== 'string')
          throw Error('No summary returned.');
        update(doc, {
          content: value.summary + '\n' + (value.extractedText || ''),
        });
        return {
          ...value,
          proposal: proposal(
            taskSuggestions(value.tasks),
            value.summary,
            'document',
          ),
        };
      }
      case 'search': {
        const q = params.q.toLowerCase();
        if (params.mode === 'semantic' && sources.length) {
          const { value } = await ai(
            'Rank relevant records for this query. Return {ids:string[]} using supplied IDs only.',
            { q, sources: sources.slice(0, 60) },
          );
          return {
            items: value.ids
              .map((s: string) => sources.find(t => t.id === s))
              .filter(Boolean),
          };
        }
        return {
          items: sources.filter(t =>
            (
              t.title +
              ' ' +
              t.excerpt +
              ' ' +
              (notes.find(n => n.id === t.id)?.content || '') +
              ' ' +
              (notes.find(n => n.id === t.id)?.keywords || [])
            )
              .toLowerCase()
              .includes(q),
          ),
        };
      }
      case 'graph': {
        const edges: Row[] = [];
        for (const t of [...tasks, ...notes, ...projects])
          for (const target of [
            t.project_id,
            t.parent_task_id,
            t.goal_id,
            t.goalId,
          ])
            if (target && target !== 'local')
              edges.push({
                id: t.id + target,
                source_id: t.id,
                target_id: target,
                type: 'related_to',
              });
        const selected = edges.filter(
          e => !params.root || [e.source_id, e.target_id].includes(params.root),
        );
        return {
          nodes: sources.filter(
            s =>
              !params.root ||
              s.id === params.root ||
              selected.some(e => [e.source_id, e.target_id].includes(s.id)),
          ),
          edges: selected,
        };
      }
      case 'activity':
      case 'notifications':
        if (write) update(find(group, id), { read_at: now });
        return { items: list(group) };
      case 'intelligence':
        return { items: projectInsights(tasks as any) };
      case 'analytics': {
        const p = progress(tasks),
          days = [
            ...new Set(
              tasks
                .filter(t => t.completedAt)
                .map(t => dateKey(new Date(t.completedAt))),
            ),
          ].sort();
        return {
          ...p,
          pending: pending.length,
          corrections: [...new Set(tasks.map(t => t.category))].map(
            category => ({ category, ...correction(tasks as any, category) }),
          ),
          trends: days.map(day => {
            const entries = tasks.filter(
              t => t.completedAt && dateKey(new Date(t.completedAt)) === day,
            );
            return {
              date: day,
              completed: entries.length,
              actual_minutes: entries.reduce(
                (n, t) => n + (t.actual_minutes || 0),
                0,
              ),
            };
          }),
        };
      }
      case 'calendar': {
        if (!write)
          return {
            items: events
              .filter(e => e.starts_at < params.end && e.ends_at > params.start)
              .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
          };
        if (method === 'DELETE') {
          drop(group, find(group, id));
          return {};
        }
        return {
          item: add(group, {
            title: body.title,
            starts_at: body.startsAt,
            ends_at: body.endsAt,
            task_id: null,
          }),
        };
      }
      case 'planner': {
        const config = list('routine')[0] || { routine: null, revision: 0 },
          context = (t: Row) => t.context || suggestContext(t as any);
        if (id === 'routine') {
          if (write) {
            if (config.revision !== body.revision)
              throw Error('Refresh your routine.');
            db.routine = [
              {
                routine: validateRoutine(body.routine),
                revision: config.revision + 1,
              },
            ];
          }
          return {
            ...(list('routine')[0] || config),
            tasks: pending.map(t => ({
              id: t.id,
              title: t.instruction,
              minutes: t.planned_minutes,
              revision: t.revision,
              context: t.context || null,
              suggestion: suggestContext(t as any),
            })),
          };
        }
        if (id === 'tasks')
          return { item: update(find('tasks', action), body) };
        const r = config.routine;
        if (!r) throw Error('Save your routine first.');
        const at = (s: string) =>
          new Date(localInstant(body.day, s, r.timeZone)).toISOString();
        const breaks = r.breaks.map((b: Row) => ({
          starts_at: at(b.start),
          ends_at: at(b.end),
        }));
        const labels = Object.fromEntries(tasks.map(t => [t.id, context(t)]));
        const from = at(r.wake) > now ? at(r.wake) : now;
        if (from >= at(r.sleep)) throw Error('Choose a later day.');
        const plan = schedule(
          tasks as any,
          from,
          at(r.sleep),
          [...events, ...breaks] as any,
          limit,
          buffer,
          profile.profile.sessionMinutes,
          { blocks: routineBlocks(r, body.day), labels },
        );
        const title = (t: { taskId: string }) => ({
          ...t,
          title: find('tasks', t.taskId).instruction,
          context: labels[t.taskId],
        });
        return {
          selected: plan.selected.map(title),
          skipped: plan.skipped.map(title),
          proposal: proposal(
            plan.selected.map(t => ({
              ...t,
              kind: 'schedule_task',
              routineRevision: config.revision,
            })),
            'Schedule tasks on ' + body.day,
            'planner',
          ),
        };
      }
      case 'ai': {
        if (id === 'assistant') {
          const { value } = await ai(
            'Answer the user and cite relevant IDs. Suggest new tasks only for planning, creation or breakdown requests. Return {answer:string,sourceIds:string[],tasks:[{title:string,description:string,minutes:number}]}.',
            {
              question: body.input,
              parent: body.parentTaskId
                ? find('tasks', body.parentTaskId).instruction
                : null,
              personal,
              sources: sources.slice(0, 40),
              memories: list('evidence-memories')
                .filter(m => m.status === 'ACTIVE')
                .map(m => m.content),
            },
          );
          if (typeof value.answer !== 'string')
            throw Error('Try your question again.');
          return {
            answer: value.answer,
            sources: sources.filter(s => value.sourceIds?.includes(s.id)),
            intent: 'assistant',
            proposal: proposal(
              taskSuggestions(value.tasks),
              value.answer,
              'assistant',
            ),
          };
        }
        if (!write) return { items: list('actions') };
        const p = find('actions', action);
        if (
          !body.confirmed ||
          p.status !== (detail === 'undo' ? 'applied' : 'pending')
        )
          throw Error('Action already reviewed.');
        if (detail === 'apply') {
          for (const change of p.changes) {
            if (change.kind === 'create_task')
              createTask(change, { origin: p.id });
            else {
              const t = find('tasks', change.taskId);
              if (
                t.revision !== change.revision ||
                list('routine')[0]?.revision !== change.routineRevision ||
                events.some(
                  e =>
                    e.starts_at < change.endsAt && e.ends_at > change.startsAt,
                )
              )
                throw Error('Schedule changed. Plan again.');
              add('calendar', {
                title: t.instruction,
                task_id: t.id,
                starts_at: change.startsAt,
                ends_at: change.endsAt,
                origin: p.id,
              });
            }
          }
          p.status = 'applied';
        } else if (detail === 'undo') {
          for (const name of ['tasks', 'calendar']) {
            if (list(name).some(t => t.origin === p.id && t.revision > 1))
              throw Error('An item changed after you applied this action.');
            db[name] = list(name).filter(t => t.origin !== p.id);
          }
          p.status = 'undone';
        } else p.status = 'rejected';
        add('notifications', {
          title: 'Action ' + p.status,
          detail: p.summary,
          read_at: null,
        });
        return { item: p };
      }
      case 'preferences':
      case 'memories':
      case 'memory-suggestions':
      case 'preference-suggestions': {
        const memory = group.startsWith('mem'),
          name = memory ? 'memories' : 'preferences',
          single = memory ? 'memory' : 'preference';
        if (group.endsWith('suggestions') && !id) {
          const { value } = await ai(
            memory
              ? 'Extract {value:number,reason:string} as daily buffer minutes 0-240.'
              : 'Return {key:"planning.max_major_tasks" or "interaction.explanation_length",value:integer or "concise" or "standard",reason:string}',
            body,
          );
          return {
            persisted: false,
            suggestion: {
              ...value,
              key: memory ? 'planning.daily_buffer_minutes' : value.key,
              category: memory
                ? 'CONSTRAINT'
                : value.key === 'planning.max_major_tasks'
                ? 'PLANNING'
                : 'INTERACTION',
            },
          };
        }
        const fields = body.suggestion || body;
        const old =
          id && id !== 'accept'
            ? find(name, id)
            : list(name).find(m => m.key === fields.key);
        if (!write)
          return action === 'history'
            ? {
                history: {
                  versions: list('versions').filter(v => v.id === id),
                  corrections: list('corrections').filter(c => c.record === id),
                },
              }
            : { [name]: list(name) };
        const setting = old?.key ?? fields.key;
        if (fields.value !== undefined && (setting === 'interaction.explanation_length'
          ? !['concise','standard'].includes(fields.value)
          : !Number.isInteger(fields.value) || fields.value < (memory?0:1) || fields.value > (memory?1440:10))) {
          throw Error('Choose a valid setting.');
        }
        const changes = {
          ...fields,
          status: method === 'DELETE' ? 'ARCHIVED' : 'ACTIVE',
          versionId: uid(),
          updatedAt: now,
          source:
            action === 'correct'
              ? 'USER_CORRECTION'
              : memory && body.suggestion
              ? 'USER_CONFIRMED_AI_SUGGESTION'
              : 'USER_EXPLICIT',
        };
        const prev = old?.versionId;
        const record = old ? update(old, changes) : add(name, changes);
        list('versions').unshift({ ...record });
        if (action === 'correct')
          add('corrections', {
            record: record.id,
            previousVersionId: prev,
            newVersionId: record.versionId,
            note: body.note,
            revision: record.revision,
          });
        return { [single]: record };
      }

      case 'now': {
        const t = today.find(t => t.status === 'pending'),
          ctx = list('contexts').find(c => c.date === date);
        const unavailable = {
          state: 'UNAVAILABLE',
          observedAt: now,
          influenced: false,
        };
        return {
          now: {
            date,
            timeZone,
            state: t ? 'NEXT_TASK' : today.length ? 'DAY_COMPLETE' : 'EMPTY',
            direction: t
              ? {
                  goalId: t.goalId,
                  goalTitle: t.goalTitle,
                  outcomeTitle: t.outcomeTitle,
                  milestoneTitle: t.milestoneTitle,
                }
              : null,
            execution: progress(today),
            capacity: {
              availableMinutes: ctx?.availableMinutes ?? null,
              source: ctx ? 'USER_PROVIDED' : 'UNKNOWN',
            },
            adaptive: {
              readyProposalId:
                list('adaptive').find(
                  a => a.date === date && a.status === 'ready',
                )?.id ?? null,
              currentPlanWorks: null,
            },
            personalization: {
              maxMajorTasks: limit,
              dailyBufferMinutes: buffer,
            },
            recommendation: t
              ? {
                  title: t.instruction,
                  reason: 'Next pending task',
                  action: 'START_TASK',
                  taskId: t.id,
                  trust: 'INFERRED_FROM_AUTHORIZED_STATE',
                }
              : {
                  title: today.length ? 'Your tasks are complete' : 'Choose a goal',
                  reason: today.length
                    ? 'Review your progress and decide what to do next.'
                    : 'Pick a goal to start planning your day.',
                  action: today.length ? 'REVIEW_DAY' : 'SET_DIRECTION',
                  taskId: null,
                  trust: 'INFERRED_FROM_AUTHORIZED_STATE',
                },
            external: {
              calendar: {
                ...unavailable,
                source: 'ICAL',
                minutesBeforeNext: null,
                nextCommitmentStartsAt: null,
              },
              weather: {
                ...unavailable,
                source: 'OPEN_METEO',
                location: null,
                precipitationProbability: null,
              },
            },
            uncertainty: [],
          },
        };
      }
      case 'daily-contexts': {
        const c = list('contexts').find(t => t.date === id);
        return {
          context: write
            ? c
              ? update(c, body)
              : add('contexts', { ...body, date: id, timeZone })
            : c ?? null,
        };
      }
      case 'daily-plans': {
        const c = list('contexts').find(t => t.date === id);
        if (!c) throw Error('Set your available minutes first.');
        const eligibleTasks = today
          .filter(t => t.status === 'pending')
          .map((t): Row => ({ ...t, estimatedMinutes: t.planned_minutes }))
          .sort(
            (a, b) =>
              Number(b.id === c.priorityTaskId) -
              Number(a.id === c.priorityTaskId),
          );
        let remainingMinutes = Math.max(0, c.availableMinutes - buffer);
        const selected: Row[] = [],
          omittedTaskIds: string[] = [];
        for (const t of eligibleTasks) {
          if (
            remainingMinutes >= t.estimatedMinutes &&
            (limit === null || selected.length < limit)
          ) {
            selected.push({
              taskId: t.id,
              allocationMinutes: t.estimatedMinutes,
            });
            remainingMinutes -= t.estimatedMinutes;
          } else omittedTaskIds.push(t.id);
        }
        const evaluation = {
          selected,
          omittedTaskIds,
          remainingMinutes,
          availableMinutes: c.availableMinutes,
          reservedBufferMinutes: buffer,
          requiredMinutes: eligibleTasks.reduce(
            (s, t) => s + t.estimatedMinutes,
            0,
          ),
          currentPlanFits: !omittedTaskIds.length,
          conflicts: [],
          uncertainty: [],
        };
        if (!omittedTaskIds.length)
          return { kind: 'no_change', evaluation, tasks: eligibleTasks };
        return {
          kind: 'proposal',
          proposal: add('adaptive', {
            ...evaluation,
            status: 'ready',
            date: id,
            timeZone,
            eligibleTasks,
            explanation: null,
          }),
          reused: false,
          aiFallback: true,
        };
      }
      case 'plan-proposals': {
        const p = find('adaptive', id);
        if (p.status !== 'ready') throw Error('Plan no longer available.');
        if (action === 'accept') {
          const previous = p.eligibleTasks.map((e: Row) => {
            const t = find('tasks', e.id),
              s = p.selected.find((v: Row) => v.taskId === t.id);
            if (t.revision !== e.revision)
              throw Error('Tasks changed. Replan first.');
            const before = {
              id: t.id,
              date: t.date,
              allocatedMinutes: t.allocatedMinutes,
              revision: t.revision + 1,
            };
            const next = new Date();
            next.setDate(next.getDate() + 1);
            update(t, {
              date: s ? date : dateKey(next),
              allocatedMinutes: s?.allocationMinutes ?? null,
            });
            return before;
          });
          p.status = 'accepted';
          return {
            proposal: p,
            change: add('changes', { previous, newVersion: 1 }),
            reused: false,
          };
        }
        if (action === 'reject') p.status = 'rejected';
        else {
          const used = body.selected.reduce(
            (sum: number, t: Row) => sum + t.allocationMinutes,
            0,
          );
          if (used > p.availableMinutes - p.reservedBufferMinutes)
            throw Error('Exceeds your available time.');
          p.selected = body.selected;
          p.remainingMinutes =
            p.availableMinutes - p.reservedBufferMinutes - used;
          p.omittedTaskIds = p.eligibleTasks
            .filter((t: Row) => !p.selected.some((s: Row) => s.taskId === t.id))
            .map((t: Row) => t.id);
        }
        return { proposal: p };
      }
      case 'plan-changes': {
        const change = find('changes', id);
        for (const t of change.previous) update(find('tasks', t.id), t);
        drop('changes', change);
        return {};
      }
      case 'daily-reviews': {
        const day = tasks.filter(
          t =>
            t.date === id ||
            (t.completedAt && dateKey(new Date(t.completedAt)) === id),
        );
        const p = progress(day);
        const metrics = {
          totalTasks: p.total,
          completedTasks: p.completed,
          incompleteTasks: p.total - p.completed,
          completionRate: p.percent,
          goals: goals.map(g => ({ id: g.id, title: g.goal })),
          milestoneProgress: goals.map(g => ({
            goalId: g.id,
            goalTitle: g.goal,
            outcomeTitle: outcome(g.id)?.title ?? null,
            ...progress(milestones(g.id)),
          })),
        };
        if (!write)
          return {
            metrics,
            review: list('reviews').find(r => r.reviewDate === id) ?? null,
          };
        const { value } = await ai(
          'Review this day. Return {summary:string,observations:string[],strengths:string[],areasToImprove:string[],recommendedNextAction:string}',
          { metrics, personal, tasks: day.map(t => [t.instruction, t.status]) },
        );
        return {
          review: add('reviews', {
            reviewDate: id,
            timeZone,
            metrics,
            insight: value,
          }),
        };
      }
    }
    throw Error('Unavailable in personal mode: ' + path);
  }
  const result = await route();
  if ((await readTokens())?.user.id !== user) throw Error('Account changed. Retry.');
  if (result instanceof Response) return result;
  if (write) {
    if (init.signal?.aborted) throw Error('Request expired.');
    add('activity', {
      title: group.replace(/-/g, ' '),
      detail:
        body.title || body.payload?.title || body.goal || action || method,
      origin: 'On this phone',
    });
    const slot = meta?.slot === 1 ? 0 : 1;
    const count = await chunks(key + '.' + slot, JSON.stringify(db));
    await storage.setItem(key, JSON.stringify({ slot, count }));
    if (meta)
      await storage
        .multiRemove(
          Array.from(
            { length: meta.count },
            (_, i) => key + '.' + meta.slot + '.' + i,
          ),
        )
        .catch(() => {});
  }
  return response(result, method === 'POST' ? 201 : 200);
}
