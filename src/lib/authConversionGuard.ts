// GA4 sign_up／login 去重：同一個帳號在同一台裝置上
//   - sign_up 只記一次（重新整理或回到同一個登入連結，不再算成新註冊）
//   - login 30 分鐘內只記一次
// 2026-12-17 追蹤報告：16 人註冊被記成 44 次 sign_up，原因是重新進入帶 code 的登入網址時，
// 新帳號的 created_at 與 last_sign_in_at 仍相同，又被判定成新註冊。
export type AuthConversionKind = 'sign_up' | 'login';

const STORAGE_KEY = 'kw_auth_conversion_v1';
const NEW_USER_WINDOW_MS = 30 * 60 * 1000;
const LOGIN_DEDUPE_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 20;

type Entry = { signUpAt?: number; lastAt?: number };
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const readEntries = (storage: StorageLike | null): Record<string, Entry> => {
  try {
    const parsed = JSON.parse(storage?.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export function decideAuthConversion(input: {
  userId: string;
  createdAt: number;
  lastSignInAt: number;
  now?: number;
  storage?: StorageLike | null;
}): AuthConversionKind | null {
  const now = input.now ?? Date.now();
  let storage: StorageLike | null = null;
  try {
    storage = input.storage === undefined ? window.localStorage : input.storage;
  } catch {
    storage = null;
  }
  const looksNew =
    Number.isFinite(input.createdAt) &&
    Number.isFinite(input.lastSignInAt) &&
    Math.abs(input.lastSignInAt - input.createdAt) < 10_000 &&
    now - input.createdAt < NEW_USER_WINDOW_MS;

  const entries = readEntries(storage);
  const entry: Entry = entries[input.userId] || {};
  const kind: AuthConversionKind = looksNew && !entry.signUpAt ? 'sign_up' : 'login';
  if (entry.lastAt && now - entry.lastAt < LOGIN_DEDUPE_MS && kind === 'login') return null;

  entries[input.userId] = { ...entry, lastAt: now, ...(kind === 'sign_up' ? { signUpAt: now } : {}) };
  const trimmed = Object.entries(entries)
    .sort((a, b) => (b[1].lastAt || 0) - (a[1].lastAt || 0))
    .slice(0, MAX_ENTRIES);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // 無痕模式等無法寫入時照常送出，只是不能去重
  }
  return kind;
}
