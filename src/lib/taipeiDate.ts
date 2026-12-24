// 月島的一天以台灣日期為準：不看裝置時區，也不用 UTC。台灣固定 UTC+8，沒有日光節約時間。
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 時間戳對應的台灣日期，格式 YYYY-MM-DD */
export function taipeiDateKey(timestamp: number = Date.now()): string {
    return new Date(timestamp + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 距離下一個台灣午夜還有幾毫秒 */
export function msUntilTaipeiMidnight(timestamp: number = Date.now()): number {
    return 86_400_000 - ((timestamp + TAIPEI_OFFSET_MS) % 86_400_000);
}
