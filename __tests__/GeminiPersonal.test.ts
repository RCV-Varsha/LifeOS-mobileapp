import { Alert } from 'react-native';
import { generate } from '../src/personal/ai';
jest.mock('react-native-keychain', () => ({
  getGenericPassword: async () => ({
    username: 'auto',
    password: 'test-only-key',
  }),
}));
afterEach(() => {
  globalThis.lifeosBundledKey = undefined;
  jest.restoreAllMocks();
});
test('shared build works on a fresh phone without a saved key', async () => {
  globalThis.lifeosBundledKey = 'synthetic-shared-key';
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_, __, buttons) => buttons?.[1].onPress?.());
  const network = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"answer":"OK"}' }] } }],
        }),
      ),
    );
  const result = await generate('new-local-user', '{answer:string}', {
    question: 'Hello',
  });
  expect(result.value.answer).toBe('OK');
  for (const [url, init] of network.mock.calls) {
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(
      'synthetic-shared-key',
    );
    expect(String(url) + init?.body).not.toContain('synthetic-shared-key');
  }
});
test('cancel avoids all network access', async () => {
  const network = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(Error('Unexpected request'));
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_, __, buttons) => buttons?.[0].onPress?.());
  await expect(generate('test', '{}', {})).rejects.toThrow('cancelled');
  expect(network).not.toHaveBeenCalled();
});
test('approved AI request uses Gemini model discovery and passes key only in header', async () => {
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_, __, buttons) => buttons?.[1].onPress?.());
  const network = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"answer":"Done"}' }] } }],
        }),
      ),
    );
  expect(
    (await generate('test', '{answer:string}', { question: 'Hi' })).value
      .answer,
  ).toBe('Done');
  expect(network).toHaveBeenCalledTimes(2);
  expect(String(network.mock.calls[1][0])).toContain(
    'gemini-3.5-flash-lite:generateContent',
  );
  for (const [url, init] of network.mock.calls) {
    expect(String(url)).toMatch(
      /^https:\/\/generativelanguage\.googleapis\.com\//,
    );
    expect(String(url) + init?.body).not.toContain('test-only-key');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(
      'test-only-key',
    );
  }
});
