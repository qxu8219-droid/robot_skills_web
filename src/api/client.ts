export type Notice = (message: string, kind?: 'info' | 'success' | 'warn' | 'error') => void;
export const apiMode = import.meta.env.MODE === 'api';
export const base = (import.meta.env.VITE_API_BASE || 'http://127.0.0.1:18000/api/v1').replace(/\/$/, '');
export const observer = new URLSearchParams(location.search).get('role') === 'observer';

export class ApiError extends Error {
  constructor(public status: number, message: string, public details: Record<string, unknown> = {}, public code?: string) {
    super(message);
  }
}

export function headers() {
  const result = new Headers();
  if (observer) result.set('X-Role', 'observer');
  return result;
}

async function request(path: string, method: string, body?: unknown, key?: string, signal?: AbortSignal) {
  if (method !== 'GET' && observer) throw new ApiError(403, '只读会话不能修改数据');
  const h = headers();
  if (key) h.set('Idempotency-Key', key);
  if (body !== undefined && !(body instanceof FormData)) h.set('Content-Type', 'application/json');
  const url = path === '/health' ? new URL('/health', base) : base + path;
  const response = await fetch(url, {
    method, headers: h, redirect: 'error', cache: 'no-store',
    body: body instanceof FormData ? body : JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(body instanceof FormData ? 120000 : 30000),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new ApiError(response.status, problem.message || 'HTTP ' + response.status, problem.details, problem.code);
  }
  return response;
}

export async function session() {
  const health = await (await request('/health', 'GET', undefined, undefined, AbortSignal.timeout(5000))).json();
  if (health.mode !== 'offline' || health.version !== '0.4.0') {
    throw new Error('联调要求后端版本为 0.4.0，且真机访问已关闭。');
  }
  if (!health.worker_running) throw new Error('后端 worker 未启动，离线任务无法执行。');
  const account = await get<{role: 'operator' | 'observer'; active_runs: string[]; allowed_actions: string[]}>(
    '/session', AbortSignal.timeout(5000));
  if (account.allowed_actions.some(action => action === 'r1_control' || action === 'r1_connect')) {
    throw new Error('当前服务开启了真机权限，已退出联调。');
  }
  return account;
}

export async function get<T = any>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, 'GET', undefined, undefined, signal)).json();
}
export async function post<T = any>(path: string, body?: unknown, key?: string): Promise<T> {
  return (await request(path, 'POST', body, key)).json();
}
export async function patch<T = any>(path: string, body: unknown): Promise<T> {
  return (await request(path, 'PATCH', body)).json();
}
export async function waitJob<T = any>(id: string): Promise<T> {
  const deadline = Date.now() + 120000;
  do {
    const state = await get('/jobs/' + encodeURIComponent(id));
    if (state.status === 'completed') return state.result;
    if (state.status === 'failed') {
      throw new ApiError(422, state.error?.message || '任务失败 ' + id, state.error?.details, state.error?.code);
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  } while (Date.now() < deadline);
  throw new Error('任务仍未返回结果，请查询原任务 ' + id);
}
export async function job<T = any>(path: string, body: unknown): Promise<T> {
  const { job_id } = await post(path, body);
  return waitJob<T>(job_id);
}
export async function download(path: string, filename: string) {
  const blob = await (await request(path, 'GET')).blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
