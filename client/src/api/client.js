import axios from 'axios';

/**
 * Single axios instance for the whole app.
 *
 * Base URL comes from VITE_API_URL. In development it is blank so requests go to
 * /api on the Vite dev server, which proxies to the backend — this avoids the
 * hardcoded `http://localhost:5001` string the audit flagged (FE2-2) and means
 * the same build works in every environment.
 */
const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL || ''}/api`,
  timeout: 20000,
});

const TOKEN_KEY = 'jp_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401 && tokenStore.get()) {
      tokenStore.clear();
      if (onUnauthorized) onUnauthorized();
    }
    return Promise.reject(error);
  }
);

/**
 * Normalises any axios failure into a readable sentence.
 * Audit FE2-1: the previous build had no consistent error surface, so failures
 * were silent. Every call site routes through this helper.
 */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.response?.data?.errors?.length) {
    return error.response.data.errors.map((e) => e.message).join(' · ');
  }
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === 'ECONNABORTED') return 'The request timed out. Check your connection.';
  if (error?.message === 'Network Error') return 'Cannot reach the server. Is the API running?';
  return error?.message || fallback;
}

/**
 * Download a résumé through the authenticated route.
 *
 * Audit SEC2-4: résumés are NOT public URLs any more, so an <a href> cannot
 * fetch them. We request the blob with the Authorization header attached and
 * hand it to the browser as a download.
 */
export async function downloadResume(applicationId, fallbackName = 'resume.pdf') {
  const res = await api.get(`/applications/${applicationId}/resume`, { responseType: 'blob' });

  const disposition = res.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match ? decodeURIComponent(match[1]) : fallbackName;

  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default api;
