/** 看完哪幾篇，只記在這台裝置。純紀念，不算積分、不算集章，也不會送到後端。 */
const KEY = 'kiwimu_guide_done';

export function readDone(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((slug): slug is string => typeof slug === 'string') : [];
  } catch {
    return [];
  }
}

export function markDone(slug: string) {
  const done = readDone();
  if (done.includes(slug)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...done, slug]));
  } catch {
    // 無痕模式等情況存不了，不影響教學。
  }
}
