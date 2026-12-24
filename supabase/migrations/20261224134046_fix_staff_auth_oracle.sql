-- 2026-12-24 修復 /redeem 店員核銷密碼暴力破解 Oracle：
-- 先前 20260704160000 先比對密碼再檢查失敗次數，導致故意錯 20 次後可跳過 pg_sleep 變成零延遲全速猜測。
-- 本檔修正：
--   1. 先檢查 15 分鐘內失敗次數，達 20 次一律延遲並直接拒絕（不再寫入失敗列、不進入密碼比對）。
--   2. 改用內建 pg_catalog.sha256 等長雜湊比對，並統一 SET search_path TO 'pg_catalog', 'public'。

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.redeem_pudding_staff(p_passport_number integer, p_staff_password text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_password TEXT;
  v_passport RECORD;
  v_bucket TEXT := 'global';
  v_fail_count INT;
  v_delay_seconds NUMERIC;
BEGIN
  SELECT value INTO v_password FROM public._app_config WHERE key = 'staff_password';
  IF v_password IS NULL THEN
    RETURN json_build_object('ok', false, 'error', 'Server configuration error');
  END IF;

  -- 先檢查鎖定閘門：達上限時固定延遲並拒絕，絕不進入密碼比對，也不再延長 15 分鐘鎖定期
  v_fail_count := public._staff_auth_recent_failures(v_bucket, 15);
  IF v_fail_count >= 20 THEN
    PERFORM pg_catalog.pg_sleep(2);
    RETURN json_build_object('ok', false, 'error', 'too_many_attempts_locked');
  END IF;

  IF p_staff_password IS NULL
     OR pg_catalog.sha256(pg_catalog.convert_to(p_staff_password, 'UTF8'))
        <> pg_catalog.sha256(pg_catalog.convert_to(v_password, 'UTF8')) THEN
    INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, false);
    IF v_fail_count >= 5 THEN
      v_delay_seconds := LEAST(5, (v_fail_count - 4) * 0.5);
      PERFORM pg_catalog.pg_sleep(v_delay_seconds);
    END IF;
    RETURN json_build_object('ok', false, 'error', 'Invalid password');
  END IF;

  INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, true);

  SELECT id, passport_number, holder_name, status,
         invite_slots_total, invite_slots_used, pudding_claimed
  INTO v_passport
  FROM public.passports
  WHERE passport_number = p_passport_number;

  IF v_passport IS NULL THEN
    RETURN json_build_object('ok', false, 'error', 'Passport not found');
  END IF;

  IF v_passport.invite_slots_used < v_passport.invite_slots_total THEN
    RETURN json_build_object('ok', false, 'error', 'Invite slots not full');
  END IF;

  IF v_passport.pudding_claimed THEN
    RETURN json_build_object('ok', false, 'error', 'Already redeemed');
  END IF;

  INSERT INTO public.redemptions (passport_id, reward_type, verified_by, source)
  VALUES (v_passport.id, 'pudding', 'staff', 'passport');

  UPDATE public.passports SET pudding_claimed = true WHERE id = v_passport.id;

  RETURN json_build_object(
    'ok', true,
    'passport_number', v_passport.passport_number,
    'holder_name', v_passport.holder_name
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fulfill_reward_redemption_staff(p_redemption_code text, p_staff_password text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_password TEXT;
  v_code TEXT := upper(btrim(coalesce(p_redemption_code, '')));
  v_redemption RECORD;
  v_bucket TEXT := 'global';
  v_fail_count INT;
  v_delay_seconds NUMERIC;
BEGIN
  SELECT value INTO v_password FROM public._app_config WHERE key = 'staff_password';
  IF v_password IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'server_configuration_error');
  END IF;

  v_fail_count := public._staff_auth_recent_failures(v_bucket, 15);
  IF v_fail_count >= 20 THEN
    PERFORM pg_catalog.pg_sleep(2);
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_attempts_locked');
  END IF;

  IF p_staff_password IS NULL
     OR pg_catalog.sha256(pg_catalog.convert_to(p_staff_password, 'UTF8'))
        <> pg_catalog.sha256(pg_catalog.convert_to(v_password, 'UTF8')) THEN
    INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, false);
    IF v_fail_count >= 5 THEN
      v_delay_seconds := LEAST(5, (v_fail_count - 4) * 0.5);
      PERFORM pg_catalog.pg_sleep(v_delay_seconds);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;

  INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, true);

  IF char_length(v_code) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  UPDATE public.reward_redemptions
  SET status = 'fulfilled',
      fulfilled_at = now(),
      fulfilled_by = 'staff'
  WHERE redemption_code = v_code
    AND status = 'issued'
    AND expires_at > now()
  RETURNING
    id, reward_id, reward_name, reward_category, points_cost,
    redemption_code, status, issued_at, expires_at, fulfilled_at
  INTO v_redemption;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'redemption', jsonb_build_object(
        'id', v_redemption.id,
        'reward_id', v_redemption.reward_id,
        'reward_name', v_redemption.reward_name,
        'reward_category', v_redemption.reward_category,
        'points_cost', v_redemption.points_cost,
        'redemption_code', v_redemption.redemption_code,
        'status', v_redemption.status,
        'issued_at', v_redemption.issued_at,
        'expires_at', v_redemption.expires_at,
        'fulfilled_at', v_redemption.fulfilled_at
      )
    );
  END IF;

  SELECT status, expires_at
  INTO v_redemption
  FROM public.reward_redemptions
  WHERE redemption_code = v_code;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_redemption.status = 'fulfilled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_fulfilled');
  END IF;

  IF v_redemption.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'cancelled');
  END IF;

  IF v_redemption.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'expired');
  END IF;

  RETURN jsonb_build_object('ok', false, 'error', 'cannot_fulfill');
END;
$function$;

COMMIT;
