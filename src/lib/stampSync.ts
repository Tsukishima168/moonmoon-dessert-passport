/**
 * 印章與會員帳號雙向同步：送出本機有的，拿回雲端合併後的完整清單。
 * 只增不減；失敗時本機不變，下次登入、開頁、恢復連線或蓋章時會再試。
 */
import { supabase } from './supabase';
import { getActiveAccount } from './accountStorage';
import { getPassportState, restoreStamps } from '../../passportUtils';

let running = false;
let again = false;

export async function syncStamps(): Promise<boolean> {
  if (!supabase || !getActiveAccount()) return false;
  if (running) {
    again = true;
    return false;
  }
  running = true;
  let ok = false;
  try {
    do {
      again = false;
      ok = await syncOnce();
    } while (again);
  } finally {
    running = false;
  }
  return ok;
}

async function syncOnce(): Promise<boolean> {
  const account = getActiveAccount();
  if (!supabase || !account) return false;
  try {
    // 別的分頁可能已換人登入：session 與這一頁的帳號不同時，不能把印章送進別人的帳號
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user?.id !== account || getActiveAccount() !== account) return false;
    const { data, error } = await supabase.rpc('sync_my_passport_stamps', {
      p_stamps: getPassportState(true).unlockedStamps,
    });
    if (error) throw error;
    // 等待期間換人就不寫入
    if (getActiveAccount() !== account || !Array.isArray(data)) return false;
    if (restoreStamps(data)) document.dispatchEvent(new CustomEvent('kiwimu:passport_migrated'));
    return true;
  } catch (error) {
    console.warn('[stampSync] postponed:', error);
    return false;
  }
}

/** 掛上重試時機，回傳解除函式。 */
export function startStampSync(): () => void {
  const run = () => { void syncStamps(); };
  document.addEventListener('stamp-unlocked', run);
  window.addEventListener('online', run);
  return () => {
    document.removeEventListener('stamp-unlocked', run);
    window.removeEventListener('online', run);
  };
}
