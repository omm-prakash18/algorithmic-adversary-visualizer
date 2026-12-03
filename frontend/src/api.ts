import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1/',
  timeout: 60000,
});

/** Turn an axios/network error into a short, human-readable message. */
export function describeError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (err.response) {
      const d = err.response.data as Record<string, unknown> | undefined;
      const details =
        d && typeof d === 'object' && d.details && typeof d.details === 'object'
          ? Object.values(d.details as Record<string, unknown>).flat().join(' ')
          : '';
      if (err.response.status === 429) return 'Rate limit reached — wait a moment and try again.';
      return `${err.response.status}: ${details || (d && (d.error as string)) || err.message}`;
    }
    if (err.code === 'ECONNABORTED') return 'The request timed out.';
    return 'Cannot reach the backend. Is the Django server running?';
  }
  return err instanceof Error ? err.message : String(err);
}

export default api;
