-- 1) 每日簽到改由伺服器計算：每 7 天一輪，連續第 3 天 1 點、第 7 天 2 點，其餘 0 點，斷簽從第 1 天重來。
--    以前點數由前端送、伺服器只擋 1–5 點；連續天數寫在客戶端可寫的 daily_checkins，不能信任。
--    新表 member_checkins 只有下面的函式能寫。已發出的點數不收回。
-- 2) 點數兌換加上「每人每月（台灣月份）最多 2 次」。兌換品項仍全部停用，開放日另用 migration 打開。

begin;
set local lock_timeout = '5s';

create table public.member_checkins (
  user_id uuid not null references auth.users(id) on delete cascade,
  checked_on date not null,
  streak integer not null check (streak > 0),
  points integer not null default 0 check (points between 0 and 5),
  created_at timestamptz not null default now(),
  primary key (user_id, checked_on)
);
comment on table public.member_checkins is '會員每日簽到（台灣日期）。只由 member_daily_checkin 寫入，客戶端不可直接讀寫。';
alter table public.member_checkins enable row level security;
revoke all on table public.member_checkins from public, anon, authenticated;
grant select, insert, update, delete on table public.member_checkins to service_role;

-- 接續既有會員的連續天數：取 adjust_points 寫入的列。會員技術上能自己新增這種列（最多提早拿 2 點），
-- 所以套用前以唯讀查詢核對過：2026-12-24 共 59 列，沒有早於帳號建立或早於該標記上線日的異常列。
insert into public.member_checkins (user_id, checked_on, streak, points)
select user_id, checked_on,
       row_number() over (partition by user_id, run order by checked_on)::integer,
       points
from (
  select user_id, checked_on, points,
         checked_on - (row_number() over (partition by user_id order by checked_on))::integer as run
  from (
    select user_id, (created_at at time zone 'Asia/Taipei')::date as checked_on, least(max(points), 5) as points
    from public.point_transactions
    where user_id is not null
      and device_id = 'server:adjust_points'
      and action ~ '^daily_checkin_day_[0-9]+$'
      and points > 0
      and created_at <= now()
    group by 1, 2
  ) days
) runs;

create function public.member_checkin_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_last public.member_checkins;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'auth_required');
  end if;

  select * into v_last from public.member_checkins
  where user_id = v_user_id order by checked_on desc limit 1;

  return jsonb_build_object(
    'ok', true,
    'today', v_today,
    'checked_today', coalesce(v_last.checked_on = v_today, false),
    'streak', case when v_last.checked_on >= v_today - 1 then v_last.streak else 0 end,
    'month_days', coalesce((
      select jsonb_agg(extract(day from checked_on)::integer order by checked_on)
      from public.member_checkins
      where user_id = v_user_id and checked_on >= date_trunc('month', v_today)::date
    ), '[]'::jsonb)
  );
end;
$function$;

create function public.member_daily_checkin()
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_today date;
  v_streak integer;
  v_points integer;
  v_balance integer;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'auth_required');
  end if;

  -- 鎖自己的 profile：同一人同時按兩次會在這裡排隊，第二次就會看到今天已簽到。
  select coalesce(points, 0) into v_balance from public.profiles where id = v_user_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'profile_not_found');
  end if;
  v_today := (clock_timestamp() at time zone 'Asia/Taipei')::date;

  select streak into v_streak from public.member_checkins
  where user_id = v_user_id and checked_on = v_today;
  if found then
    return jsonb_build_object('ok', true, 'already', true, 'points', 0, 'streak', v_streak, 'balance', v_balance);
  end if;

  select streak + 1 into v_streak from public.member_checkins
  where user_id = v_user_id and checked_on = v_today - 1;
  v_streak := coalesce(v_streak, 1);
  v_points := case (v_streak - 1) % 7 + 1 when 3 then 1 when 7 then 2 else 0 end;

  insert into public.member_checkins (user_id, checked_on, streak, points)
  values (v_user_id, v_today, v_streak, v_points);

  if v_points > 0 then
    update public.profiles set points = coalesce(points, 0) + v_points
    where id = v_user_id returning points into v_balance;
    insert into public.point_transactions (user_id, device_id, points, action, description, source)
    values (v_user_id, 'server:member_daily_checkin', v_points, 'daily_checkin_day_' || v_streak,
            '連續簽到第 ' || v_streak || ' 天', 'passport');
  end if;

  return jsonb_build_object('ok', true, 'already', false, 'points', v_points, 'streak', v_streak, 'balance', v_balance);
end;
$function$;

-- 還沒更新頁面的舊版前端仍會呼叫 adjust_points：不再採用它送來的點數，一律走新規則。
create or replace function public.adjust_points(p_amount integer, p_reason text)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_result jsonb;
begin
  if p_reason is null or p_reason !~ '^daily_checkin_day_[0-9]+$' then
    return json_build_object('ok', false, 'error', 'Invalid reason');
  end if;
  v_result := public.member_daily_checkin();
  if not (v_result->>'ok')::boolean then
    return json_build_object('ok', false, 'error', v_result->>'error');
  end if;
  if (v_result->>'already')::boolean then
    return json_build_object('ok', false, 'error', 'Already awarded today');
  end if;
  return json_build_object('ok', true, 'balance', (v_result->>'balance')::integer);
end;
$function$;

revoke execute on function public.member_checkin_status() from public, anon;
revoke execute on function public.member_daily_checkin() from public, anon;
revoke execute on function public.adjust_points(integer, text) from public, anon;
grant execute on function public.member_checkin_status() to authenticated, service_role;
grant execute on function public.member_daily_checkin() to authenticated, service_role;
grant execute on function public.adjust_points(integer, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.redeem_reward_item(p_reward_id text, p_expected_points_cost integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_user_id UUID := auth.uid();
  v_reward_id TEXT := btrim(coalesce(p_reward_id, ''));
  v_item RECORD;
  v_current_points INTEGER;
  v_new_balance INTEGER;
  v_redemption_id UUID;
  v_redemption_code TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'auth_required');
  END IF;

  SELECT reward_id, name, description, points_cost, category, redemption_method
  INTO v_item
  FROM public.reward_items
  WHERE reward_id = v_reward_id
    AND is_active = TRUE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'reward_unavailable');
  END IF;

  IF p_expected_points_cost IS NOT NULL AND p_expected_points_cost <> v_item.points_cost THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'reward_price_changed',
      'points_cost', v_item.points_cost
    );
  END IF;

  -- 先鎖自己的 profile，再數本月已兌換幾次：同時按兩次也不會超過上限。
  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'profile_not_found');
  END IF;

  IF (
    SELECT count(*) FROM public.reward_redemptions
    WHERE user_id = v_user_id
      AND status <> 'cancelled'
      AND issued_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Taipei') AT TIME ZONE 'Asia/Taipei'
  ) >= 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'monthly_limit_reached');
  END IF;

  UPDATE public.profiles
  SET points = COALESCE(points, 0) - v_item.points_cost
  WHERE id = v_user_id
    AND COALESCE(points, 0) >= v_item.points_cost
  RETURNING points INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    SELECT COALESCE(points, 0)
    INTO v_current_points
    FROM public.profiles
    WHERE id = v_user_id;

    IF v_current_points IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'profile_not_found');
    END IF;

    RETURN jsonb_build_object(
      'ok', false,
      'error', 'insufficient_points',
      'balance', v_current_points,
      'points_cost', v_item.points_cost
    );
  END IF;

  FOR v_attempt IN 1..5 LOOP
    v_redemption_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

    BEGIN
      INSERT INTO public.reward_redemptions (
        user_id,
        reward_id,
        reward_name,
        reward_category,
        points_cost,
        redemption_code,
        metadata
      )
      VALUES (
        v_user_id,
        v_item.reward_id,
        v_item.name,
        v_item.category,
        v_item.points_cost,
        v_redemption_code,
        jsonb_build_object('redemption_method', v_item.redemption_method)
      )
      RETURNING id INTO v_redemption_id;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt = 5 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  INSERT INTO public.point_transactions (user_id, device_id, points, action, description, source)
  VALUES (
    v_user_id,
    'server:reward_redeem:' || v_redemption_id::text,
    -v_item.points_cost,
    'reward_redeem',
    '兌換 ' || v_item.name,
    'passport'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'balance', v_new_balance,
    'redemption', jsonb_build_object(
      'id', v_redemption_id,
      'reward_id', v_item.reward_id,
      'reward_name', v_item.name,
      'reward_category', v_item.category,
      'points_cost', v_item.points_cost,
      'redemption_code', v_redemption_code,
      'status', 'issued',
      'issued_at', now(),
      'expires_at', now() + interval '30 days'
    )
  );
END;
$function$
;

revoke all on function public.redeem_reward_item(text, integer) from public, anon;
grant execute on function public.redeem_reward_item(text, integer) to authenticated, service_role;

commit;
