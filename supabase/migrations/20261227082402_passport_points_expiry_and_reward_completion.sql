begin;
set local lock_timeout = '5s';

-- Rolling expiry for the server-authoritative redeemable balance only.
alter table public.profiles add column points_expires_at timestamptz;
update public.profiles p set points_expires_at = (
  coalesce((select max(t.created_at) from public.point_transactions t
    where t.user_id=p.id and t.points>0 and t.created_at<=now()
      and ((t.device_id in ('server:adjust_points','server:member_daily_checkin') and t.action ~ '^daily_checkin_day_[0-9]+$')
        or (t.device_id in ('shop-server','map-server') and t.action='order_completed')
        or (t.device_id='mbti-server' and t.action='mbti_first_save'))), now())
  at time zone 'Asia/Taipei' + interval '1 year') at time zone 'Asia/Taipei'
where p.points>0;
create index profiles_points_expiring_idx on public.profiles(points_expires_at) where points>0;

-- Runs after the existing server-managed-column guard. Any trusted credit refreshes
-- the surviving balance's deadline; if the old balance expired, only the new credit survives.
create function public.track_passport_points_expiry() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_now timestamptz := statement_timestamp();
  v_old integer;
  v_delta integer;
begin
  if current_user not in ('postgres','service_role','supabase_admin') then
    if tg_op='INSERT' then new.points_expires_at:=null;
    elsif new.points_expires_at is distinct from old.points_expires_at then
      raise exception 'points_expires_at is server-managed' using errcode='42501';
    end if;
    return new;
  end if;
  if tg_op='INSERT' then
    new.points_expires_at:=case when coalesce(new.points,0)>0 then (v_now at time zone 'Asia/Taipei'+interval '1 year') at time zone 'Asia/Taipei' end;
    return new;
  end if;
  v_old:=coalesce(old.points,0);
  v_delta:=coalesce(new.points,0)-v_old;
  if new.points_expires_at is distinct from old.points_expires_at then
    raise exception 'points_expires_at is derived from balance changes' using errcode='42501';
  end if;
  if v_old>0 and old.points_expires_at<=v_now then
    if v_delta<0 and coalesce(new.points,0)<>0 then
      raise exception 'points expired' using errcode='22023';
    end if;
    insert into public.point_transactions(user_id,device_id,points,action,description,source)
      values(old.id,'server:points_expiry',-v_old,'points_expired','會員點數一年未累積，餘額到期','passport');
    new.points:=greatest(v_delta,0);
  end if;
  if coalesce(new.points,0)<=0 then new.points_expires_at:=null;
  elsif v_delta>0 then new.points_expires_at:=(v_now at time zone 'Asia/Taipei'+interval '1 year') at time zone 'Asia/Taipei';
  end if;
  return new;
end $$;
revoke all on function public.track_passport_points_expiry() from public, anon, authenticated, service_role;
create trigger zz_passport_points_expiry before insert or update of points,points_expires_at on public.profiles
for each row execute function public.track_passport_points_expiry();

create function public._expire_member_points(p_user_id uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update public.profiles set points=0 where id=p_user_id and points>0 and points_expires_at<=statement_timestamp();
$$;
revoke all on function public._expire_member_points(uuid) from public, anon, authenticated, service_role;

create function public.get_my_points_status() returns jsonb
language plpgsql security definer set search_path = pg_catalog,public as $$
declare v_id uuid:=auth.uid(); v_row record;
begin
  if v_id is null then return jsonb_build_object('ok',false,'error','auth_required'); end if;
  perform public._expire_member_points(v_id);
  select points,points_expires_at into v_row from public.profiles where id=v_id;
  if not found then return jsonb_build_object('ok',false,'error','profile_not_found'); end if;
  return jsonb_build_object('ok',true,'balance',coalesce(v_row.points,0),'expires_at',v_row.points_expires_at);
end $$;
revoke all on function public.get_my_points_status() from public,anon,authenticated,service_role;
grant execute on function public.get_my_points_status() to authenticated;

-- Bounded, row-locked sweep; expiry is also enforced synchronously at earn/read/redeem.
create function public.sweep_passport_expiry() returns jsonb
language plpgsql security definer set search_path = pg_catalog,public as $$
declare v_points integer; v_coupons integer;
begin
  with due as (select id from public.profiles where points>0 and points_expires_at<=statement_timestamp()
    order by points_expires_at limit 500 for update skip locked)
  update public.profiles p set points=0 from due where p.id=due.id;
  get diagnostics v_points=row_count;
  with due as (select id from public.reward_redemptions where status='issued' and expires_at<=statement_timestamp()
    order by expires_at limit 500 for update skip locked)
  update public.reward_redemptions r set status='expired' from due where r.id=due.id;
  get diagnostics v_coupons=row_count;
  return jsonb_build_object('expired_accounts',v_points,'expired_coupons',v_coupons);
end $$;
revoke all on function public.sweep_passport_expiry() from public,anon,authenticated,service_role;
grant execute on function public.sweep_passport_expiry() to service_role;

-- Public catalog and both legacy/new RPCs share the same earliest launch guard.
create table public.passport_reward_program(id integer primary key check(id=1), opens_at timestamptz not null);
insert into public.passport_reward_program values(1,'2027-03-01 00:00:00+08');
alter table public.passport_reward_program enable row level security;
revoke all on public.passport_reward_program from public,anon,authenticated,service_role;
grant select,update on public.passport_reward_program to service_role;
create function public.passport_rewards_available() returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce((select now()>=opens_at from public.passport_reward_program where id=1),false);
$$;
revoke all on function public.passport_rewards_available() from public,anon,authenticated,service_role;
grant execute on function public.passport_rewards_available() to anon,authenticated,service_role;
alter policy reward_items_select_active on public.reward_items using (is_active and public.passport_rewards_available());
alter table public.reward_redemptions add column request_id uuid;
create unique index reward_redemptions_request_idx on public.reward_redemptions(user_id,request_id) where request_id is not null;

create or replace function public.member_daily_checkin()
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
  perform public._expire_member_points(v_user_id);
  select coalesce(points, 0) into v_balance from public.profiles where id = v_user_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'profile_not_found');
  end if;
  v_today := (statement_timestamp() at time zone 'Asia/Taipei')::date;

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

  IF NOT public.passport_rewards_available() THEN
    RETURN jsonb_build_object('ok',false,'error','reward_not_open');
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

  PERFORM public._expire_member_points(v_user_id);

  -- 先鎖自己的 profile，再數本月已兌換幾次：同時按兩次也不會超過上限。
  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'profile_not_found');
  END IF;

  PERFORM public._expire_member_points(v_user_id);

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
    AND points_expires_at > statement_timestamp()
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


-- request_id is stable for retries; the member profile lock serializes duplicate calls.
create function public.redeem_reward_item_v2(p_reward_id text,p_expected_points_cost integer,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_user uuid:=auth.uid(); v_row public.reward_redemptions; v_result jsonb; v_balance integer;
begin
  if v_user is null then return jsonb_build_object('ok',false,'error','auth_required'); end if;
  if p_request_id is null then return jsonb_build_object('ok',false,'error','invalid_request'); end if;
  perform 1 from public.profiles where id=v_user for update;
  if not found then return jsonb_build_object('ok',false,'error','profile_not_found'); end if;
  perform public._expire_member_points(v_user);
  select * into v_row from public.reward_redemptions where user_id=v_user and request_id=p_request_id;
  if found then
    if v_row.reward_id is distinct from p_reward_id or v_row.points_cost is distinct from p_expected_points_cost then
      return jsonb_build_object('ok',false,'error','request_conflict');
    end if;
    select coalesce(points,0) into v_balance from public.profiles where id=v_user;
    return jsonb_build_object('ok',true,'balance',v_balance,'redemption',to_jsonb(v_row)-'user_id'-'metadata'-'request_id');
  end if;
  v_result:=public.redeem_reward_item(p_reward_id,p_expected_points_cost);
  if (v_result->>'ok')::boolean then
    update public.reward_redemptions set request_id=p_request_id where id=(v_result->'redemption'->>'id')::uuid;
  end if;
  return v_result;
end $$;
revoke all on function public.redeem_reward_item_v2(text,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.redeem_reward_item_v2(text,integer,uuid) to authenticated;

-- Staff preflight: use the existing lockout gate before looking up the coupon.
create function public.inspect_reward_redemption_staff(p_redemption_code text,p_staff_password text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_gate text; v_code text:=upper(btrim(coalesce(p_redemption_code,''))); v_row public.reward_redemptions;
begin
  v_gate:=public._staff_auth_gate(p_staff_password);
  if v_gate is distinct from 'ok' then
    return jsonb_build_object('ok',false,'error',case v_gate when 'config' then 'server_configuration_error' when 'locked' then 'too_many_attempts_locked' else 'invalid_password' end);
  end if;
  if char_length(v_code)<10 then return jsonb_build_object('ok',false,'error','invalid_code'); end if;
  select * into v_row from public.reward_redemptions where redemption_code=v_code;
  if not found then return jsonb_build_object('ok',false,'error','not_found'); end if;
  if v_row.status='fulfilled' then return jsonb_build_object('ok',false,'error','already_fulfilled'); end if;
  if v_row.status='cancelled' then return jsonb_build_object('ok',false,'error','cancelled'); end if;
  if v_row.status='expired' or v_row.expires_at<=statement_timestamp() then return jsonb_build_object('ok',false,'error','expired'); end if;
  if v_row.status<>'issued' then return jsonb_build_object('ok',false,'error','cannot_fulfill'); end if;
  return jsonb_build_object('ok',true,'redemption',to_jsonb(v_row)-'user_id'-'metadata'-'request_id');
end $$;
revoke all on function public.inspect_reward_redemption_staff(text,text) from public,anon,authenticated,service_role;
grant execute on function public.inspect_reward_redemption_staff(text,text) to anon,authenticated;

create function public.fulfill_reward_redemption_staff_v2(p_redemption_code text,p_staff_password text,p_purchase_confirmed boolean,p_no_other_discount boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_result jsonb;
begin
  if p_purchase_confirmed is distinct from true or p_no_other_discount is distinct from true then
    return jsonb_build_object('ok',false,'error','staff_confirmation_required');
  end if;
  v_result:=public.fulfill_reward_redemption_staff(p_redemption_code,p_staff_password);
  if (v_result->>'ok')::boolean then
    update public.reward_redemptions set metadata=metadata||jsonb_build_object('staff_purchase_confirmed',true,'staff_no_other_discount',true)
    where id=(v_result->'redemption'->>'id')::uuid;
  end if;
  return v_result;
end $$;
revoke all on function public.fulfill_reward_redemption_staff_v2(text,text,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.fulfill_reward_redemption_staff_v2(text,text,boolean,boolean) to anon,authenticated;
-- Only the new guarded entry points are client-callable.
revoke execute on function public.redeem_reward_item(text,integer) from public,anon,authenticated;
revoke execute on function public.fulfill_reward_redemption_staff(text,text) from public,anon,authenticated;
commit;
