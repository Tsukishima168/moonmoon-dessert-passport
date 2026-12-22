// 月島的一天以台灣日期為準：不看裝置時區，也不用 UTC。台灣固定 UTC+8，沒有日光節約時間。
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 時間戳對應的台灣日期，格式 YYYY-MM-DD */
export function taipeiDateKey(timestamp: number = Date.now()): string {
    return new Date(timestamp + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 日期字串往前／往後推幾天（跨月、跨年都可以） */
export function shiftDateKey(dateKey: string, days: number): string {
    return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
