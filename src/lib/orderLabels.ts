// 訂單狀態／來源的顯示文案與樣式，ShopOrderHistory 與 PassportHomeDashboard 共用。
// 此檔刻意只用 `import type`（編譯後零 import），讓回歸測試能直接轉譯後實跑。
import type { ShopOrderRecord } from '../api/orders';

// pending 刻意不寫「待付款」：shop 的 orders.status 沒人維護（實際付款在 LINE@／現場），
// 已付款的客人也會停在 pending。所以只說「已收到訂單」，付款與取貨以店家通知為準（見 ORDER_STATUS_NOTE）。
// 其他狀態由 shop 後台／LINE Pay 確認流程實際寫入：paid、ready、completed、cancelled；confirmed／preparing 為舊流程值，照原本顯示。
const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: '已收到訂單',
  paid: '已付款',
  confirmed: '已確認',
  preparing: '製作中',
  ready: '可取貨',
  completed: '完成',
  cancelled: '已取消',
};

const ORDER_STATUS_STYLE: Record<string, string> = {
  // pending 不再用黃色警示色（不代表欠款），改中性灰。
  pending: 'bg-gray-100 text-gray-700 border-gray-200',
  paid: 'bg-[#E6E8D9] text-[#304F2F] border-[#D8D7C4]',
  // confirmed／preparing 沿用 paid 色票；ready（可取貨）維持獨立的綠色，避免製作中被誤讀成可取貨。
  confirmed: 'bg-[#E6E8D9] text-[#304F2F] border-[#D8D7C4]',
  preparing: 'bg-[#E6E8D9] text-[#304F2F] border-[#D8D7C4]',
  ready: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  completed: 'bg-gray-100 text-gray-700 border-gray-200',
  cancelled: 'bg-red-100 text-red-700 border-red-200',
};

const ORDER_STATUS_STYLE_FALLBACK = 'bg-gray-100 text-gray-700 border-gray-200';

const ORDER_SOURCE_LABEL: Record<string, string> = {
  shop: '月島甜點商店',
  map: '月島地圖',
  moon_map: '月島地圖',
};

export const ORDER_STATUS_FALLBACK_LABEL = '請向門市確認';
// 顯示訂單狀態的地方旁邊要附上這句，避免客人把 pending 誤讀成未付款／已付款。
export const ORDER_STATUS_NOTE = '付款與取貨以店家通知為準。';
export const ORDER_SOURCE_FALLBACK_LABEL = '月島甜點';

// 一律用 Object.hasOwn 查表：`__proto__`、`constructor` 等原型鍵不能變成顯示值。
function lookup(table: Record<string, string>, key: unknown): string | null {
  return typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null;
}

// 已成立、尚未取貨的訂單狀態（paid 已付款、confirmed 已確認、preparing 製作中、ready 可取貨）。
const PENDING_PICKUP_STATUSES: readonly string[] = ['paid', 'confirmed', 'preparing', 'ready'];

export function isPendingPickupStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && PENDING_PICKUP_STATUSES.includes(status);
}

export function getOrderStatusLabel(status: string | null | undefined): string {
  return lookup(ORDER_STATUS_LABEL, status) ?? ORDER_STATUS_FALLBACK_LABEL;
}

export function getOrderStatusStyle(status: string | null | undefined): string {
  return lookup(ORDER_STATUS_STYLE, status) ?? ORDER_STATUS_STYLE_FALLBACK;
}

// 來源以 checkout_site（訂單成立的站）為準；source_from 在 shop 端是「站間歸因」
// （passport、gacha、mbti、direct、map…），不是來源站，所以只在 checkout_site 查不到時才退而求其次。
export function getOrderSourceLabel(
  order: Pick<ShopOrderRecord, 'checkout_site' | 'source_from'>,
): string {
  return (
    lookup(ORDER_SOURCE_LABEL, order.checkout_site) ??
    lookup(ORDER_SOURCE_LABEL, order.source_from) ??
    ORDER_SOURCE_FALLBACK_LABEL
  );
}

/**
 * 取貨時間。orders.pickup_time 是台灣時間的文字：「2026-12-25」「2026-12-25 16:00」「2026-12-25 16:00-17:00」。
 * 不能用 new Date() 解析：時段後半的「-17:00」會被當成時區，連日期都會跑掉。
 * 地圖單獨的 13:00 是客人沒選時間時的系統預填，不是約定時間。
 */
export function formatPickupTime(order: Pick<ShopOrderRecord, 'pickup_time' | 'checkout_site'>): string {
  const value = order.pickup_time ?? '';
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2})(?:-(\d{2}:\d{2}))?)?/.exec(value);
  if (!match) return value || '請向門市確認';
  const [, year, month, day, start, end] = match;
  const date = `${year}/${Number(month)}/${Number(day)}`;
  if (!start || (order.checkout_site === 'map' && start === '13:00' && !end)) return `${date}（時間以門市約定為準）`;
  return `${date} ${start}${end ? `–${end}` : ''}`;
}
