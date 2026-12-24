-- 店員核銷密碼的鎖定改成「每個來源各算各的」。
--
-- 背景：20261224134046 全店共用一個計數，任何人連錯 20 次，持有正確密碼的店員也會被鎖 15 分鐘。
-- 規則：
--   1. 同一來源 15 分鐘內錯 20 次：只鎖那個來源。
--   2. 全部來源 15 分鐘內合計錯 60 次：只鎖「30 天內沒有成功核銷過」的來源。
--      這道是防有人換很多網路位址分散猜；店裡平常核銷用的網路不受影響。
--   3. 鎖定一律先於密碼比對，鎖定中不寫入失敗列，所以不會被無限延長，也問不出密碼對不對。
-- 來源＝Cloudflare 標記的 cf-connecting-ip（客戶端自己帶這個標頭會被 Cloudflare 以 403 擋下，不能偽造）；
-- 不用可偽造的 x-forwarded-for。讀不到來源時共用 staff:unknown，等同原本的全店計數。
-- 不存原始位址，只存加鹽雜湊；IPv6 以 /64 計。
-- 同一來源的嘗試以 advisory lock 排隊，同時大量送出也繞不過 20 次；因此不再需要 pg_sleep 佔住連線。

BEGIN;
SET LOCAL lock_timeout = '5s';

INSERT INTO public._app_config (key, value)
SELECT 'staff_auth_bucket_salt', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
WHERE NOT EXISTS (SELECT 1 FROM public._app_config WHERE key = 'staff_auth_bucket_salt');

CREATE OR REPLACE FUNCTION public._staff_auth_source_bucket()
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_ip inet;
  v_salt text;
BEGIN
  BEGIN
    v_ip := (NULLIF(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip')::inet;
    IF family(v_ip) = 6 THEN
      v_ip := network(set_masklen(v_ip, 64));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  SELECT value INTO v_salt FROM public._app_config WHERE key = 'staff_auth_bucket_salt';
  IF v_ip IS NULL OR v_salt IS NULL THEN
    RETURN 'staff:unknown';
  END IF;
  RETURN 'staff:' || encode(sha256(convert_to(v_salt || ':' || v_ip::text, 'UTF8')), 'hex');
END;
$function$;

-- 回傳 ok／invalid／locked／config。兩支核銷函式共用，鎖定規則只寫在這裡。
CREATE OR REPLACE FUNCTION public._staff_auth_gate(p_staff_password text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_password text;
  v_bucket text := public._staff_auth_source_bucket();
BEGIN
  SELECT value INTO v_password FROM public._app_config WHERE key = 'staff_password';
  IF v_password IS NULL THEN
    RETURN 'config';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_bucket, 0));

  IF public._staff_auth_recent_failures(v_bucket, 15) >= 20 THEN
    RETURN 'locked';
  END IF;

  IF (SELECT count(*) FROM public.staff_auth_attempts
      WHERE bucket_key LIKE 'staff:%' AND NOT success AND attempted_at > now() - interval '15 minutes') >= 60
     AND NOT EXISTS (SELECT 1 FROM public.staff_auth_attempts
      WHERE bucket_key = v_bucket AND success AND attempted_at > now() - interval '30 days') THEN
    RETURN 'locked';
  END IF;

  IF p_staff_password IS NULL
     OR sha256(convert_to(p_staff_password, 'UTF8')) <> sha256(convert_to(v_password, 'UTF8')) THEN
    INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, false);
    RETURN 'invalid';
  END IF;

  INSERT INTO public.staff_auth_attempts (bucket_key, success) VALUES (v_bucket, true);
  DELETE FROM public.staff_auth_attempts
  WHERE bucket_key LIKE 'staff:%' AND attempted_at < now() - interval '30 days';
  RETURN 'ok';
END;
$function$;

REVOKE ALL ON FUNCTION public._staff_auth_source_bucket() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._staff_auth_gate(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.redeem_pudding_staff(p_passport_number integer, p_staff_password text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_gate TEXT;
  v_passport RECORD;
BEGIN
  v_gate := public._staff_auth_gate(p_staff_password);
  IF v_gate = 'config' THEN
    RETURN json_build_object('ok', false, 'error', 'Server configuration error');
  ELSIF v_gate = 'locked' THEN
    RETURN json_build_object('ok', false, 'error', 'too_many_attempts_locked');
  ELSIF v_gate IS DISTINCT FROM 'ok' THEN
    RETURN json_build_object('ok', false, 'error', 'Invalid password');
  END IF;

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
  v_gate TEXT;
  v_code TEXT := upper(btrim(coalesce(p_redemption_code, '')));
  v_redemption RECORD;
BEGIN
  v_gate := public._staff_auth_gate(p_staff_password);
  IF v_gate = 'config' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'server_configuration_error');
  ELSIF v_gate = 'locked' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_attempts_locked');
  ELSIF v_gate IS DISTINCT FROM 'ok' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;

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

-- 自我檢查：內部函式不能被客戶端直接呼叫，否則整筆回滾
DO $check$
BEGIN
  IF has_function_privilege('anon', 'public._staff_auth_gate(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._staff_auth_gate(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public._staff_auth_source_bucket()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._staff_auth_source_bucket()', 'EXECUTE') THEN
    RAISE EXCEPTION 'staff auth helpers are still callable by clients';
  END IF;
END;
$check$;

COMMIT;
