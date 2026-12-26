import { useEffect, useState } from 'react';
import { View, Text, TextInput, Alert } from 'react-native';
import { readTokens } from '../services/authStorage';
import Button from '../components/ActionButton';
import { input, surface, typography } from '../ui/theme';
import * as vault from 'react-native-keychain';
import { aiService } from './ai';
export default function AiSettings() {
  if (globalThis.lifeosBundledKey) {
    return null;
  }
  return <PersonalKeySettings />;
}
function PersonalKeySettings() {
  const [key, setKey] = useState(''),
    [model, setModel] = useState(''),
    [saved, setSaved] = useState(false);
  async function service() {
    const t = await readTokens();
    if (!t) throw Error();
    return aiService(t.user.id);
  }
  useEffect(() => {
    service()
      .then(s => vault.getGenericPassword({ service: s }))
      .then(v => {
        if (v) {
          setSaved(true);
          setModel(v.username === 'auto' ? '' : v.username);
        }
      })
      .catch(() => Alert.alert('Cannot open secure storage'));
  }, []);
  async function update(remove = false) {
    try {
      const options = { service: await service() };
      if (remove) await vault.resetGenericPassword(options);
      else if (
        !(await vault.setGenericPassword(
          model.trim() || 'auto',
          key.trim(),
          options,
        ))
      )
        throw Error();
      setSaved(!remove);
      setKey('');
      Alert.alert(remove ? 'Key removed' : 'Key saved on this device');
    } catch {
      Alert.alert('Could not update secure storage');
    }
  }
  return (
    <View style={[surface, { gap: 10 }]}>
      <Text style={typography.eyebrow}>
        GEMINI AI · {saved ? 'KEY SAVED' : 'OPTIONAL'}
      </Text>
      <Text style={typography.muted}>
        Use your own Google AI Studio key. AI requests send relevant records to
        Google with your confirmation. Your planner stays on this phone.
      </Text>
      <TextInput
        style={input}
        value={key}
        onChangeText={setKey}
        placeholder="Gemini API key"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextInput
        style={input}
        value={model}
        onChangeText={setModel}
        placeholder="Model ID (automatic if blank)"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button
        title="Save Gemini key"
        disabled={!key.trim()}
        onPress={() => update()}
      />
      {saved && <Button title="Remove key" onPress={() => update(true)} />}
    </View>
  );
}
