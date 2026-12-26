import React, { useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import storage from '@react-native-async-storage/async-storage';
import Button from './components/ActionButton';
import Logo from './components/LifeOSLogo';
import Navigation, {
  type PrimaryDestination,
} from './components/PrimaryNavigation';
import { colors, input, screen, surface, typography } from './ui/theme';

type Kind = 'Task' | 'Habit' | 'Goal' | 'Note' | 'Review';
type Item = {
  id: string;
  kind: Kind;
  title: string;
  date: string;
  goal?: string;
  checks: string[];
};
const key = 'lifeos.offline.v1';
const day = () => new Date().toDateString();
const done = (item: Item, date: string) =>
  item.kind === 'Habit' ? item.checks.includes(date) : item.checks.length > 0;
const row = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: 10,
};

export default function OfflineApp() {
  return (
    <SafeAreaProvider>
      <Planner />
    </SafeAreaProvider>
  );
}

function Planner() {
  const [items, setItems] = useState<Item[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(day);
  const [tab, setTab] = useState<PrimaryDestination>('today');
  const [kind, setKind] = useState<Kind>('Task');
  const [goal, setGoal] = useState<string>();
  const [edit, setEdit] = useState<Item>();
  const [title, setTitle] = useState('');
  const lock = React.useRef(false);
  const scroll = React.useRef<ScrollView>(null);
  const field = React.useRef<TextInput>(null);
  async function load() {
    setError(false);
    try {
      const raw = await storage.getItem(key);
      const data = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(data)) throw Error();
      setItems(data);
      setReady(true);
    } catch {
      setError(true);
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => setDate(day()), 30000);
    const sub = AppState.addEventListener('change', () => setDate(day()));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  async function save(next: Item[]) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      await storage.setItem(key, JSON.stringify(next));
      setItems(next);
      return true;
    } catch {
      Alert.alert(
        'Could not save',
        'Check available phone storage and try again.',
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function open(
    destination: PrimaryDestination,
    selected?: Item,
    parent?: string,
  ) {
    if (lock.current) return;
    setTab(destination);
    setKind(
      selected?.kind ??
        (destination === 'today'
          ? 'Task'
          : destination === 'goals'
          ? 'Goal'
          : 'Note'),
    );
    setTitle(selected?.title ?? '');
    setGoal(selected?.goal ?? parent);
    setEdit(selected);
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (selected || parent) field.current?.focus();
    else field.current?.blur();
  }
  async function submit() {
    if (!title.trim()) return;
    const entry = edit
      ? { ...edit, title: title.trim() }
      : {
          id: String(Date.now()),
          title: title.trim(),
          kind,
          date: day(),
          goal,
          checks: [],
        };
    if (
      await save(
        edit
          ? items.map(i => (i.id === edit.id ? entry : i))
          : [entry, ...items],
      )
    ) {
      setTitle('');
      setEdit(undefined);
      field.current?.blur();
    }
  }
  function toggle(item: Item) {
    const today = day();
    const checks = done(item, today)
      ? item.kind === 'Habit'
        ? item.checks.filter(d => d !== today)
        : []
      : [...item.checks, today];
    void save(items.map(i => (i === item ? { ...i, checks } : i)));
  }
  function remove(item: Item) {
    Alert.alert(
      'Delete ' + item.kind.toLowerCase() + '?',
      item.kind === 'Goal' ? 'Linked tasks will stay in Today.' : item.title,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (
              await save(
                items
                  .filter(i => i !== item)
                  .map(i =>
                    i.goal === item.id ? { ...i, goal: undefined } : i,
                  ),
              )
            )
              open(tab);
          },
        },
      ],
    );
  }
  if (!ready)
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text style={typography.muted}>
          {error ? 'Could not read your planner.' : 'Opening LifeOS…'}
        </Text>
        {error && <Button title="Retry" onPress={load} />}
      </SafeAreaView>
    );
  const kinds: Kind[] =
    tab === 'today'
      ? ['Task', 'Habit']
      : tab === 'goals'
      ? ['Goal']
      : ['Note', 'Review'];
  const tasks = items.filter(i => i.kind === 'Task' || i.kind === 'Habit');
  const visible = items.filter(i => kinds.includes(i.kind));
  const count = tasks.filter(i => i.checks.includes(date)).length;
  const parent = items.find(i => i.id === goal);
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: colors.paper }}
    >
      <StatusBar barStyle="dark-content" />
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[screen, { gap: 14 }]}
      >
        <View style={row}>
          <Logo size={36} />
          <Text style={typography.eyebrow}>LIFEOS / OFFLINE</Text>
        </View>
        <View>
          <Text style={typography.heading}>
            {tab === 'today'
              ? 'Today'
              : tab === 'goals'
              ? 'My goals'
              : 'My journal'}
          </Text>
          <Text style={typography.muted}>
            {date} · {count} completed today
          </Text>
        </View>
        <View style={[surface, { gap: 10 }]}>
          {edit ? (
            <Text style={typography.eyebrow}>EDIT {kind.toUpperCase()}</Text>
          ) : !parent && kinds.length > 1 ? (
            <View style={row}>
              {kinds.map(k => (
                <Button
                  key={k}
                  title={k}
                  disabled={busy}
                  variant={kind === k ? 'primary' : 'secondary'}
                  onPress={() => setKind(k)}
                />
              ))}
            </View>
          ) : null}
          {parent && (
            <Text style={typography.muted}>Goal · {parent.title}</Text>
          )}
          <TextInput
            ref={field}
            style={input}
            editable={!busy}
            multiline
            maxLength={4000}
            placeholderTextColor={colors.subtle}
            value={title}
            onChangeText={setTitle}
            placeholder={
              kind === 'Review'
                ? 'What went well? What will you change?'
                : 'New ' + kind.toLowerCase()
            }
          />
          <Button
            title={edit ? 'Save changes' : 'Add ' + kind.toLowerCase()}
            variant="primary"
            onPress={submit}
            disabled={busy || !title.trim()}
          />
          {(edit || parent) && (
            <Button title="Cancel" onPress={() => open(tab)} />
          )}
        </View>
        {!visible.length && (
          <Text style={typography.muted}>
            Your{' '}
            {tab === 'today'
              ? 'tasks and habits'
              : tab === 'goals'
              ? 'goals'
              : 'notes and reviews'}{' '}
            will appear here.
          </Text>
        )}
        {visible.map(item => {
          const checked = done(item, date);
          const linked = tasks.filter(t => t.goal === item.id);
          const label = items.find(g => g.id === item.goal)?.title;
          const checkable = item.kind !== 'Note' && item.kind !== 'Review';
          return (
            <View key={item.id} style={[surface, { gap: 8 }]}>
              <Text style={typography.eyebrow}>
                {item.kind.toUpperCase()} ·{' '}
                {item.kind === 'Habit'
                  ? item.checks.length + ' days'
                  : item.date}
              </Text>
              {label && <Text style={typography.muted}>{label}</Text>}
              <View style={row}>
                {checkable && (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    accessibilityLabel={item.title}
                    disabled={busy}
                    hitSlop={7}
                    onPress={() => toggle(item)}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: colors.green,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: checked
                        ? colors.green
                        : colors.paperRaised,
                    }}
                  >
                    <Text style={{ color: 'white', fontSize: 20 }}>
                      {checked ? '✓' : ''}
                    </Text>
                  </Pressable>
                )}
                <Text
                  selectable
                  style={{
                    flex: 1,
                    fontSize: 18,
                    color: checked ? colors.muted : colors.ink,
                    textDecorationLine: checked ? 'line-through' : 'none',
                  }}
                >
                  {item.title}
                </Text>
              </View>
              {item.kind === 'Goal' && (
                <>
                  <Text style={typography.muted}>
                    {linked.filter(t => done(t, date)).length} of{' '}
                    {linked.length} tasks complete
                  </Text>
                  <Button
                    title="+ Add linked task"
                    disabled={busy}
                    onPress={() => open('today', undefined, item.id)}
                  />
                </>
              )}
              <View style={row}>
                <Button
                  title="Edit"
                  disabled={busy}
                  onPress={() => open(tab, item)}
                />
                <Button
                  title="Delete"
                  disabled={busy}
                  variant="danger"
                  onPress={() => remove(item)}
                />
              </View>
            </View>
          );
        })}
        <Text style={typography.muted}>
          Saved only on this phone. Uninstalling LifeOS Offline deletes this
          data.
        </Text>
      </ScrollView>
      <Navigation active={tab} onSelect={destination => open(destination)} />
    </SafeAreaView>
  );
}
