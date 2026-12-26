export function displayError(error: unknown): string {
  const fallback = 'Something went wrong. Please try again.';
  if (!(error instanceof Error) || !error.message) return fallback;
  const status = 'status' in error ? error.status : undefined;
  if (status === 502 || status === 503 || status === 504)
    return 'LifeOS is temporarily unavailable. Try again in a moment.';
  if (error.name === 'AbortError' || error.name === 'TimeoutError')
    return 'This took longer than expected. Please try again.';
  if (/failed to fetch|network request failed|load failed|networkerror/i.test(error.message))
    return 'Couldn’t reach LifeOS. Check your connection and try again.';
  if (error instanceof SyntaxError || /JSON|unexpected token|request failed \(\d+\)|internal server error|failed to execute|ECONN\w+|ENOTFOUND|SQLSTATE|duplicate key value|violates .*constraint|cannot read properties|<!doctype|<html/i.test(error.message))
    return 'LifeOS couldn’t complete your request. Please try again in a moment.';
  if (error instanceof TypeError || error instanceof ReferenceError) return fallback;
  return error.message;
}
