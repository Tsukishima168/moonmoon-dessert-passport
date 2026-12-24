-- 每日簽到紀錄只能由登入者讀寫本人。原本 allow_select_checkins／allow_insert_checkins 對所有人開放。
--
-- 會員的 device_id 就是 auth.uid()（前端登入時設定），舊資料的 user_id 全是空的，所以兩個欄位都認。
-- 五站只有 passport 使用這張表（2026-12-23 grep 其他四站 origin/main，資料庫函式與 view 也沒有引用）。
-- 訪客（隨機 device_id）的舊紀錄保留在表裡，但前端不再能讀；它們只是同一台裝置的備份，本機本來就有。
--
-- 新舊前端並存：
--   * 舊版會員：查詢與寫入都帶 device_id = 自己的 user id、不帶 user_id，符合下面的規則。
--     舊版用 ON CONFLICT DO UPDATE，需要 UPDATE 權限才能執行，所以 authenticated 的 UPDATE 保留；
--     沒有 UPDATE 規則，實際上改不了任何一列（和現在相同）。
--   * 舊版訪客：雲端讀寫會被拒絕，前端改用本機天數，簽到照常完成。
--   所以這支和新版前端誰先上線都可以。
-- 可重複執行。
--
-- 還原：
--   drop policy if exists daily_checkins_select_own on public.daily_checkins;
--   drop policy if exists daily_checkins_insert_own on public.daily_checkins;
--   create policy allow_select_checkins on public.daily_checkins for select using (true);
--   create policy allow_insert_checkins on public.daily_checkins for insert with check (true);
--   grant select, insert, update on table public.daily_checkins to anon;

begin;
set local lock_timeout = '5s';

alter table public.daily_checkins enable row level security;

drop policy if exists allow_select_checkins on public.daily_checkins;
drop policy if exists allow_insert_checkins on public.daily_checkins;
drop policy if exists daily_checkins_select_own on public.daily_checkins;
drop policy if exists daily_checkins_insert_own on public.daily_checkins;

create policy daily_checkins_select_own on public.daily_checkins
  for select to authenticated
  using (device_id = (select auth.uid())::text or user_id = (select auth.uid()));

-- device_id 一定要是本人：不然能用別人的 id 先占住當天那一列（device_id + 日期不可重複）
create policy daily_checkins_insert_own on public.daily_checkins
  for insert to authenticated
  with check (
    device_id = (select auth.uid())::text
    and (user_id is null or user_id = (select auth.uid()))
  );

revoke all on table public.daily_checkins from public, anon;
revoke delete, truncate, references, trigger on table public.daily_checkins from authenticated;

commit;
