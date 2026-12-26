import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import OfflineApp from '../src/OfflineApp';
import Button from '../src/components/ActionButton';
import Navigation from '../src/components/PrimaryNavigation';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
}));

test('linked tasks and completion survive reopening the offline app', async () => {
  let app!: ReactTestRenderer;
  const mount = () =>
    act(async () => {
      app = create(<OfflineApp />);
    });
  const close = () =>
    act(async () => {
      app.unmount();
    });
  const goals = () =>
    act(async () => {
      app.root.findByType(Navigation).props.onSelect('goals');
    });
  const type = (title: string) =>
    act(async () => {
      app.root.findByType(TextInput).props.onChangeText(title);
    });
  const press = (title: string) =>
    act(async () => {
      await app.root
        .findAllByType(Button)
        .find(b => b.props.title === title)!
        .props.onPress();
    });
  await mount();
  await goals();
  await type('Study');
  await press('Add goal');
  await press('+ Add linked task');
  await type('Read one chapter');
  await press('Add task');
  await act(async () => {
    app.root
      .findAllByProps({ accessibilityRole: 'checkbox' })[0]
      .props.onPress();
  });
  await close();
  await mount();
  expect(
    app.root.findAllByProps({ accessibilityRole: 'checkbox' })[0].props
      .accessibilityState.checked,
  ).toBe(true);
  await goals();
  expect(JSON.stringify(app.toJSON())).toContain('Study');
  await close();
}, 30000);
