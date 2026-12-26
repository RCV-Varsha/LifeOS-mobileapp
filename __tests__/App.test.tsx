/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import WorkspaceScreen from '../src/screens/WorkspaceScreen';
import ActionButton from '../src/components/ActionButton';
import { TextInput } from 'react-native';
import SignInScreen from '../src/screens/SignInScreen';
import OnboardingScreen from '../src/entry/OnboardingScreen';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-documents/picker', () => ({ pick: jest.fn() }));
jest.mock('react-native-keychain', () => ({
  getGenericPassword: async () => false,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/entry/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

test('first run reaches local account screen after onboarding', async () => {
  globalThis.lifeosPersonal = true;
  let app!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    app = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(async () => {
    await app.root.findByType(OnboardingScreen).props.onComplete();
  });
  expect(app.root.findAllByType(SignInScreen)).toHaveLength(1);
  await ReactTestRenderer.act(async () => {
    app.unmount();
  });
}, 30000);

test('Ask LifeOS clears the draft separately from closing the screen', async () => {
  const close = jest.fn();
  let app!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    app = ReactTestRenderer.create(
      <WorkspaceScreen
        area="assistant"
        onNavigate={jest.fn()}
        onClose={close}
      />,
    );
  });
  const action = (icon: string) =>
    app.root
      .findAllByType(ActionButton)
      .find(button => button.props.icon === icon)!.props;
  const input = () => app.root.findByType(TextInput).props;
  expect(action('clear').disabled).toBe(true);
  await ReactTestRenderer.act(async () => {
    input().onChangeText('Plan my week');
  });
  expect(action('clear').disabled).toBe(false);
  await ReactTestRenderer.act(async () => {
    action('clear').onPress();
  });
  expect(input().value).toBe('');
  expect(close).not.toHaveBeenCalled();
  action('close').onPress();
  expect(close).toHaveBeenCalledTimes(1);
  await ReactTestRenderer.act(async () => {
    app.unmount();
  });
}, 30000);
