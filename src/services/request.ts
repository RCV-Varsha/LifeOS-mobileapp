export async function request(
  input: string,
  init: RequestInit = {},
  _timeoutMs: number | null = null,
): Promise<Response> {
  // Load lazily because local planning also uses the goal service parser.
  const {localRequest}: typeof import('../personal/local') = require('../personal/local');
  return localRequest(input, init);
}
