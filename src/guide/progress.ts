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

/** 計算互動教學過關後的下一步：只計入可玩關卡（排除 start），並將剛完成的當關納入判斷。 */
export function resolveGuideCompletion(
  playableSlugs: string[],
  currentSlug: string,
  doneSlugs: string[],
): { allDone: boolean; nextSlug: string | null } {
  const completed = new Set(doneSlugs.filter((slug) => playableSlugs.includes(slug)));
  if (playableSlugs.includes(currentSlug)) completed.add(currentSlug);
  const allDone = playableSlugs.length > 0 && completed.size >= playableSlugs.length;
  if (allDone) return { allDone: true, nextSlug: null };

  const index = playableSlugs.indexOf(currentSlug);
  for (let offset = 1; offset <= playableSlugs.length; offset += 1) {
    const candidate = playableSlugs[(index + offset) % playableSlugs.length];
    if (!completed.has(candidate)) return { allDone: false, nextSlug: candidate };
  }
  return { allDone: true, nextSlug: null };
}
