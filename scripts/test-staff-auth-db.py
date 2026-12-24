#!/usr/bin/env python3
"""店員核銷鎖定的 SQL 測試。自建一次性 PostgreSQL（只開 Unix socket），不接受連線字串，也不讀任何 env。"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json, os, shutil, subprocess, tempfile

migrations = Path(__file__).resolve().parents[1] / 'supabase/migrations'
previous = next(migrations.glob('*_fix_staff_auth_oracle.sql'))
current = next(migrations.glob('*_staff_auth_per_source_lock.sql'))
for name in ('initdb', 'pg_ctl', 'psql'):
    if not shutil.which(name): raise SystemExit(f'{name} unavailable: database verification NOT RUN')
env = {k: v for k, v in os.environ.items() if not k.startswith('PG')} | {'LC_ALL': 'en_US.UTF-8'}
passed = 0
def check(name, cond):
    global passed
    assert cond, f'FAIL: {name}'
    passed += 1; print('ok', name)

with tempfile.TemporaryDirectory(prefix='staff-', dir='/tmp') as directory:
    root = Path(directory); data = root / 'd'
    subprocess.run(['initdb', '-D', str(data), '-A', 'trust', '--locale=C', '--encoding=UTF8'], env=env, check=True, capture_output=True)
    subprocess.run(['pg_ctl', '-D', str(data), '-l', str(root / 'log'), '-o', f"-h '' -k {root} -p 55443", '-w', 'start'], env=env, check=True, capture_output=True)
    try:
        args = ['psql', '-X', '-h', str(root), '-p', '55443', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1']
        def sql(text):
            r = subprocess.run(args + ['-c', text], env=env, capture_output=True, text=True)
            if r.returncode: raise RuntimeError(r.stderr)
            return r.stdout.strip()
        def apply(path): subprocess.run(args + ['-f', str(path)], env=env, check=True, capture_output=True)
        # 正式庫的預設權限會把新函式開放給客戶端角色；照樣重現，才測得到收權有沒有生效。
        sql("""CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
          CREATE TABLE _app_config(key text PRIMARY KEY, value text NOT NULL); INSERT INTO _app_config VALUES ('staff_password', 'test-pass');
          CREATE TABLE staff_auth_attempts(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, bucket_key text NOT NULL, attempted_at timestamptz NOT NULL DEFAULT now(), success boolean NOT NULL);
          ALTER TABLE staff_auth_attempts ENABLE ROW LEVEL SECURITY; ALTER TABLE _app_config ENABLE ROW LEVEL SECURITY;
          CREATE TABLE passports(id uuid DEFAULT gen_random_uuid(), passport_number int, holder_name text, status text, invite_slots_total int, invite_slots_used int, pudding_claimed boolean DEFAULT false);
          INSERT INTO passports(passport_number, holder_name, invite_slots_total, invite_slots_used) VALUES (1, 't', 1, 1);
          CREATE TABLE redemptions(passport_id uuid, reward_type text, verified_by text, source text);
          CREATE TABLE reward_redemptions(id uuid DEFAULT gen_random_uuid(), reward_id text, reward_name text, reward_category text, points_cost int, redemption_code text, status text, issued_at timestamptz DEFAULT now(), expires_at timestamptz, fulfilled_at timestamptz, fulfilled_by text);
          INSERT INTO reward_redemptions(redemption_code, status, expires_at) VALUES ('AAAAAAAAAA', 'issued', now() + interval '1 day'), ('BBBBBBBBBB', 'issued', now() - interval '1 day'), ('CCCCCCCCCC', 'cancelled', now() + interval '1 day');
          CREATE FUNCTION _staff_auth_recent_failures(p_bucket_key text, p_window_minutes int) RETURNS int LANGUAGE sql STABLE SET search_path = public AS $$ SELECT count(*)::int FROM public.staff_auth_attempts WHERE bucket_key = p_bucket_key AND success = false AND attempted_at > now() - (p_window_minutes || ' minutes')::interval $$;""")
        apply(previous); apply(current); salt = sql("SELECT value FROM _app_config WHERE key = 'staff_auth_bucket_salt'")
        apply(current); check('重複套用不換鹽', len(salt) == 64 and salt == sql("SELECT value FROM _app_config WHERE key = 'staff_auth_bucket_salt'"))

        def as_ip(ip, extra=None):
            headers = ({'cf-connecting-ip': ip} if ip else {}) | (extra or {})
            return f"SET request.headers = '{json.dumps(headers)}'; SET ROLE anon; "
        def fulfil(code, password='test-pass', ip='203.0.113.1', extra=None):
            return json.loads(sql(as_ip(ip, extra) + f"SELECT public.fulfill_reward_redemption_staff('{code}', '{password}')"))
        def pudding(password='test-pass', ip='203.0.113.1'):
            return json.loads(sql(as_ip(ip) + f"SELECT public.redeem_pudding_staff(1, '{password}')"))
        def fill(ip, n):  # 直接補失敗列，桶名由正式函式算出
            sql(f"SET request.headers = '{json.dumps({'cf-connecting-ip': ip})}'; INSERT INTO staff_auth_attempts(bucket_key, success) SELECT public._staff_auth_source_bucket(), false FROM generate_series(1, {n})")
        reset = lambda: sql('DELETE FROM staff_auth_attempts')
        rows = lambda: int(sql('SELECT count(*) FROM staff_auth_attempts'))

        # 原本的核銷結果不變
        check('核銷成功', fulfil('aaaaaaaaaa')['ok'])
        for code, error in (('AAAAAAAAAA', 'already_fulfilled'), ('BBBBBBBBBB', 'expired'), ('CCCCCCCCCC', 'cancelled'), ('DDDDDDDDDD', 'not_found'), ('A', 'invalid_code')):
            check(f'核銷回 {error}', fulfil(code)['error'] == error)
        check('布丁核銷成功', pudding()['ok']); check('布丁不能重複核銷', pudding()['error'] == 'Already redeemed')
        check('密碼錯誤訊息不變', fulfil('DDDDDDDDDD', 'no')['error'] == 'invalid_password' and pudding('no')['error'] == 'Invalid password')
        check('NULL 密碼視為錯誤', json.loads(sql(as_ip('203.0.113.1') + "SELECT public.fulfill_reward_redemption_staff('DDDDDDDDDD', NULL)"))['error'] == 'invalid_password')

        # 每個來源各算各的
        reset(); fill('198.51.100.7', 20); n = rows()
        check('亂猜的來源被鎖，密碼對也不行', fulfil('DDDDDDDDDD', ip='198.51.100.7')['error'] == 'too_many_attempts_locked')
        check('兩支核銷共用同一個鎖', pudding(ip='198.51.100.7')['error'] == 'too_many_attempts_locked')
        check('鎖定中不寫入，不會無限延長', rows() == n)
        check('店裡的來源照常核銷', fulfil('DDDDDDDDDD', ip='203.0.113.1')['error'] == 'not_found')
        check('改 x-forwarded-for 逃不掉', fulfil('DDDDDDDDDD', ip='198.51.100.7', extra={'x-forwarded-for': '9.9.9.9', 'x-real-ip': '9.9.9.9'})['error'] == 'too_many_attempts_locked')
        sql("UPDATE staff_auth_attempts SET attempted_at = now() - interval '16 minutes' WHERE NOT success")
        check('15 分鐘後解鎖', fulfil('DDDDDDDDDD', ip='198.51.100.7')['error'] == 'not_found')

        # 同時大量送出也繞不過 20 次
        reset()
        with ThreadPoolExecutor(40) as pool: results = [r['error'] for r in pool.map(lambda _: fulfil('DDDDDDDDDD', 'no', ip='198.51.100.8'), range(40))]
        check('40 個同時猜，只有 20 次真的比對', results.count('invalid_password') == 20 and results.count('too_many_attempts_locked') == 20)

        # 換很多位址分散猜
        reset(); fulfil('DDDDDDDDDD', ip='203.0.113.1')
        for i in range(4): fill(f'198.51.100.{10 + i}', 15)
        check('合計 60 次後，陌生來源被擋', fulfil('DDDDDDDDDD', ip='198.51.100.99')['error'] == 'too_many_attempts_locked')
        check('最近成功核銷過的店裡不受影響', fulfil('DDDDDDDDDD', ip='203.0.113.1')['error'] == 'not_found')
        sql("UPDATE staff_auth_attempts SET attempted_at = now() - interval '31 days' WHERE success")
        check('超過 30 天沒核銷就不再豁免', fulfil('DDDDDDDDDD', ip='203.0.113.1')['error'] == 'too_many_attempts_locked')
        sql("UPDATE staff_auth_attempts SET bucket_key = 'store_staff:x' WHERE NOT success")
        check('扭蛋後台的錯誤次數不混進來', fulfil('DDDDDDDDDD', ip='198.51.100.99')['error'] == 'not_found')
        check('30 天前的舊紀錄會清掉，其他站的不動', sql("SELECT count(*) FILTER (WHERE bucket_key LIKE 'staff:%' AND attempted_at < now() - interval '30 days') || '/' || count(*) FILTER (WHERE bucket_key = 'store_staff:x') FROM staff_auth_attempts") == '0/60')

        # 來源辨識
        bucket = lambda headers: sql(f"SET request.headers = '{headers}'; SELECT public._staff_auth_source_bucket()")
        check('IPv6 同一個 /64 算同一來源', bucket('{"cf-connecting-ip":"2001:db8:1:2::1"}') == bucket('{"cf-connecting-ip":"2001:db8:1:2:ffff::9"}') != bucket('{"cf-connecting-ip":"2001:db8:1:3::1"}'))
        check('讀不到或格式壞掉的來源共用一格', {bucket(h) for h in ('', '{}', 'not json', '{"cf-connecting-ip":"abc"}')} == {'staff:unknown'})
        reset(); fulfil('DDDDDDDDDD', 'no', ip=None); check('沒有來源也照樣計次', sql('SELECT bucket_key FROM staff_auth_attempts') == 'staff:unknown')
        fulfil('DDDDDDDDDD', 'no', ip='203.0.113.77')
        check('資料庫不存原始位址', sql("SELECT count(*) FROM staff_auth_attempts WHERE bucket_key LIKE '%203.0%'") == '0')

        # 權限
        for role in ('anon', 'authenticated', 'service_role'):
            for call in ("public._staff_auth_gate('test-pass')", 'public._staff_auth_source_bucket()'):
                try: sql(f'SET ROLE {role}; SELECT {call}'); denied = False
                except RuntimeError as error: denied = 'permission denied for function' in str(error)
                check(f'{role} 不能直接呼叫 {call.split("(")[0]}', denied)
        sql("DELETE FROM _app_config WHERE key = 'staff_password'")
        check('沒設定密碼時回設定錯誤', fulfil('DDDDDDDDDD')['error'] == 'server_configuration_error' and pudding()['error'] == 'Server configuration error')
    finally:
        subprocess.run(['pg_ctl', '-D', str(data), '-m', 'immediate', 'stop'], env=env, capture_output=True)
print(f'staff auth: {passed} checks passed')
