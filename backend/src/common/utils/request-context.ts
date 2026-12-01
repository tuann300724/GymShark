import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Ngữ cảnh của request hiện tại (AsyncLocalStorage) — để các helper phạm vi dữ liệu
 * (vd cơ sở đối tác đang chọn qua header `X-Branch-Id`) đọc được request mà không
 * phải truyền tham số qua mọi controller/service.
 *
 * Giữ THAM CHIẾU tới request: `req.user` do JwtAuthGuard gán sau middleware vẫn đọc được.
 */
interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
  user?: { id?: string; role?: string };
}

interface RequestStore {
  req: RequestLike;
  /** Cache kết quả tra cứu trong 1 request (key → promise) */
  cache: Map<string, Promise<unknown>>;
}

export const requestContext = new AsyncLocalStorage<RequestStore>();

export function runWithRequest(req: RequestLike, next: () => void) {
  requestContext.run({ req, cache: new Map() }, next);
}

export function currentRequest(): RequestLike | undefined {
  return requestContext.getStore()?.req;
}

/** Ghi nhớ kết quả theo key trong phạm vi request hiện tại (ngoài request → không cache) */
export function memoInRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const store = requestContext.getStore();
  if (!store) return load();
  const hit = store.cache.get(key) as Promise<T> | undefined;
  if (hit) return hit;
  const value = load();
  store.cache.set(key, value);
  return value;
}
