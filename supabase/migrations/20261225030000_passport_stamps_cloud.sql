-- 印章存到會員帳號：以前只存在手機瀏覽器，換手機就不見、同機換人會看到前一人的。
-- 會員只能透過下面的函式「加入並讀回自己的印章」；沒有刪除路徑，前端送空清單不會清掉雲端。
-- 印章仍由前端回報（定位／QR／外部任務），不能當成兌換憑證；集章獎勵若要開放，需另做伺服器驗證。

begin;
set local lock_timeout = '5s';

create table public.passport_stamps (
  user_id uuid not null references auth.users(id) on delete cascade,
  stamp_id text not null check (stamp_id ~ '^[a-z0-9_]{1,40}$'),
  saved_at timestamptz not null default now(),
  primary key (user_id, stamp_id)
);
comment on table public.passport_stamps is '會員護照印章備份。只由 sync_my_passport_stamps 寫入；前端自報，不是兌換憑證。';
alter table public.passport_stamps enable row level security;
revoke all on table public.passport_stamps from public, anon, authenticated;
grant select, insert, update, delete on table public.passport_stamps to service_role;

create function public.sync_my_passport_stamps(p_stamps text[] default '{}')
returns text[]
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_room integer;
begin
  if v_user_id is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_stamps), 0) > 0 then
    -- 同一會員排隊執行，否則兩個請求會各自算到剩餘名額而超過上限
    perform pg_advisory_xact_lock(hashtextextended('passport_stamps:' || v_user_id::text, 0));
    -- 每人最多 60 枚，避免被灌資料
    select greatest(60 - count(*), 0)::integer into v_room
    from public.passport_stamps where user_id = v_user_id;

    insert into public.passport_stamps (user_id, stamp_id)
    select v_user_id, s.id
    from (select distinct u.id from unnest(p_stamps[1:200]) as u(id)) s
    where s.id ~ '^[a-z0-9_]{1,40}$'
      and not exists (
        select 1 from public.passport_stamps p where p.user_id = v_user_id and p.stamp_id = s.id
      )
    order by s.id
    limit v_room
    on conflict do nothing;
  end if;

  return coalesce(
    (select array_agg(stamp_id order by saved_at, stamp_id) from public.passport_stamps where user_id = v_user_id),
    '{}'::text[]
  );
end;
$function$;

revoke all on function public.sync_my_passport_stamps(text[]) from public, anon;
grant execute on function public.sync_my_passport_stamps(text[]) to authenticated, service_role;

commit;
