/**
 * 護照（印章、徽章、遊戲積分、足跡）依帳號分開存放。
 *
 * - 訪客用原本的 key；登入後用 `<key>:<user id>`，登出或換人就看不到前一人的資料。
 * - 訪客紀錄在登入時搬進該帳號，搬完即清空，不會再帶給下一個人。
 * - 舊版不分帳號。這台裝置若有登入過的痕跡，舊資料先封存，只還給登入過的那些帳號；
 *   沒有痕跡才當成訪客紀錄，由第一個登入的人帶走。
 *
 * 每個步驟都可以中途失敗再重跑：搬過的紀錄留有編號，不會重複加積分。
 * 測驗結果、個人設定、裝置編號由 SupabaseAuthContext 在登出時清除，不在這裡處理。
 */
import type { PassportState } from '../../types';

const PASSPORT_KEY = 'moonmoon_passport';
const VERSION_KEY = 'moonmoon_account_storage_v1';
const LEGACY_KEY = 'moonmoon_legacy_archive';
const DEVICE_ID_KEY = 'moonmoon_device_id';
const FOOTPRINT_SYNC_PREFIX = 'kiwimu_passport_footprints_synced:';
const AUTH_CONVERSION_KEY = 'kw_auth_conversion_v1';
const MAX_HISTORY = 200;

type Raw = Partial<PassportState>;
/** device：升級當時的裝置編號。舊版登入後它就是 user id，訪客則是隨機碼，兩者外觀相同無法分辨。 */
interface LegacyArchive { owners: string[]; claimed: string[]; data: string; device: string | null }

let activeAccount: string | null = null;
let ready = false;
let waiting: Array<() => void> = [];

export const getActiveAccount = (): string | null => activeAccount;

const keyFor = (account: string | null) => (account ? `${PASSPORT_KEY}:${account}` : PASSPORT_KEY);

function parse<T>(raw: string | null): T | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    return value && typeof value === 'object' ? value as T : null;
  } catch {
    return null;
  }
}

function storedKeys(): string[] {
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
}

/** 舊版留下的登入痕跡：足跡同步紀錄與登入統計紀錄都以 user id 為 key。 */
function knownAccounts(): string[] {
  const ids = new Set(Object.keys(parse<Record<string, unknown>>(localStorage.getItem(AUTH_CONVERSION_KEY)) ?? {}));
  for (const key of storedKeys()) {
    if (key.startsWith(FOOTPRINT_SYNC_PREFIX)) ids.add(key.slice(FOOTPRINT_SYNC_PREFIX.length));
  }
  return [...ids].filter(Boolean);
}

/** 舊版資料只整理一次。回傳 false＝這次存不了，下次再試。 */
function migrateLegacy(): boolean {
  try {
    if (localStorage.getItem(VERSION_KEY)) return true;
    const owners = knownAccounts();
    const data = localStorage.getItem(PASSPORT_KEY);
    if (owners.length > 0 && data !== null) {
      // 已有封存＝上次做到一半，內容以封存為準
      if (localStorage.getItem(LEGACY_KEY) === null) {
        localStorage.setItem(LEGACY_KEY, JSON.stringify({
          owners, claimed: [], data, device: localStorage.getItem(DEVICE_ID_KEY),
        } satisfies LegacyArchive));
      }
      localStorage.removeItem(PASSPORT_KEY);
    }
    localStorage.setItem(VERSION_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** 目前帳號的護照 key。讀寫前先確定舊資料已整理好。 */
export function passportKey(): string {
  migrateLegacy();
  return keyFor(activeAccount);
}

const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];

export function mergePassportData(accountRaw: string | null, incomingRaw: string): string {
  const incoming = parse<Raw>(incomingRaw);
  if (!incoming) return accountRaw ?? '{}';
  // 帳號資料讀不懂時以帶入的為準（原文由 mergeInto 另存）
  const account = parse<Raw>(accountRaw) ?? {};
  const mergeId = `${incoming.createdAt ?? 0}:${incoming.lastUpdatedAt ?? 0}:${incoming.points ?? 0}`;
  if (account.mergedFrom?.includes(mergeId)) return accountRaw!;

  const history = new Map([...(account.pointsHistory ?? []), ...(incoming.pointsHistory ?? [])]
    .map(tx => [tx.id ?? `${tx.type}:${tx.timestamp}`, tx]));
  return JSON.stringify({
    ...account,
    unlockedStamps: union(account.unlockedStamps, incoming.unlockedStamps),
    unlockedAchievements: union(account.unlockedAchievements, incoming.unlockedAchievements),
    redeemedRewards: union(account.redeemedRewards, incoming.redeemedRewards),
    visitedSites: union(account.visitedSites, incoming.visitedSites),
    lastCheckinAt: Math.max(account.lastCheckinAt ?? 0, incoming.lastCheckinAt ?? 0),
    points: (account.points ?? 0) + (incoming.points ?? 0),
    pointsHistory: [...history.values()].sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_HISTORY),
    createdAt: Math.min(account.createdAt ?? Date.now(), incoming.createdAt ?? Date.now()),
    lastUpdatedAt: Date.now(),
    mergedFrom: [...(account.mergedFrom ?? []), mergeId].slice(-20),
  } satisfies Raw);
}

function mergeInto(account: string, raw: string) {
  const key = keyFor(account);
  const current = localStorage.getItem(key);
  // 讀不懂的原文另存，不寫進會員的 key，否則之後都存不了新印章
  if (!parse(raw)) {
    localStorage.setItem(`${key}:broken`, raw);
    return;
  }
  if (current !== null && !parse(current)) localStorage.setItem(`${key}:broken`, current);
  localStorage.setItem(key, mergePassportData(current, raw));
}

function claimLegacy(account: string) {
  const archive = parse<LegacyArchive>(localStorage.getItem(LEGACY_KEY));
  if (!archive || archive.claimed.includes(account)) return;
  // 升級當時正登入、但沒留下其他痕跡的人也是擁有者
  const owners = archive.device === account ? union(archive.owners, [account]) : archive.owners;
  if (!owners.includes(account)) return;
  // 裝置編號不屬於已知帳號時，可能是另一位還沒回來領的會員：當成共用，封存也留著
  const unresolved = Boolean(archive.device) && !owners.includes(archive.device!);
  // 多人共用過的裝置：印章與積分早已混在一起，無法拆開，各自保留一份；
  // 足跡會寫回雲端且雲端已有各人的，所以不分給任何人。
  const legacy = parse<Raw>(archive.data);
  if (legacy) mergeInto(account, owners.length === 1 && !unresolved ? archive.data : JSON.stringify({ ...legacy, visitedSites: [] }));
  const claimed = [...archive.claimed, account];
  if (!unresolved && owners.every(owner => claimed.includes(owner))) localStorage.removeItem(LEGACY_KEY);
  else localStorage.setItem(LEGACY_KEY, JSON.stringify({ ...archive, owners, claimed }));
}

/** 登入狀態確定或改變時呼叫，必須在更新畫面的 user 之前。 */
export function switchAccount(account: string | null): void {
  const changed = activeAccount !== account;
  activeAccount = account;
  if (account && migrateLegacy()) {
    try {
      claimLegacy(account);
      const guest = localStorage.getItem(PASSPORT_KEY);
      if (guest !== null) {
        mergeInto(account, guest);
        localStorage.removeItem(PASSPORT_KEY);
      }
    } catch (error) {
      // 訪客資料還在原處，下次登入再搬
      console.warn('[accountStorage] merge postponed:', error);
    }
  }
  ready = true;
  waiting.forEach(resolve => resolve());
  waiting = [];
  if (changed) document.dispatchEvent(new CustomEvent('kiwimu:passport_migrated'));
}

/** 等登入狀態確定，最多等 2 秒；逾時就先記在訪客，登入確定後會搬過去。 */
export function whenAccountReady(timeoutMs = 2000): Promise<void> {
  if (ready) return Promise.resolve();
  return new Promise(resolve => {
    waiting.push(resolve);
    setTimeout(resolve, timeoutMs);
  });
}

/** 未登入時，這台裝置是否收著某位會員的護照（用來提示「登入後就看得到」）。 */
export function hasStoredMemberPassport(): boolean {
  if (!ready || activeAccount) return false;
  try {
    migrateLegacy();
    return storedKeys().some(key => key === LEGACY_KEY || key.startsWith(`${PASSPORT_KEY}:`));
  } catch {
    return false;
  }
}
