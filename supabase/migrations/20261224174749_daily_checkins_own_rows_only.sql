-- 每日簽到舊紀錄（daily_checkins）只能由登入者讀寫本人。原本對所有人開放。2026-12-25 已套用正式庫。
--
-- 現行前端不用這張表（2026-12-24 起簽到改走 member_daily_checkin／member_checkins）。
-- 這裡的權限只為還沒更新的舊頁面保留；舊頁面的訪客被拒絕時只記警告，不會中斷。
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
