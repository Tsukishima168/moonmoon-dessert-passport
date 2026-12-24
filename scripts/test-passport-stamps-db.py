#!/usr/bin/env python3
"""護照印章雲端備份的 SQL 測試。自建一次性 PostgreSQL（只開 Unix socket），不接受連線字串，也不讀任何 env。"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os, shutil, subprocess, tempfile

migration = next((Path(__file__).resolve().parents[1] / 'supabase/migrations').glob('*_passport_stamps_cloud.sql'))
for name in ('initdb', 'pg_ctl', 'psql'):
    if not shutil.which(name): raise SystemExit(f'{name} unavailable: database verification NOT RUN')
env = {k: v for k, v in os.environ.items() if not k.startswith('PG')} | {'LC_ALL': 'en_US.UTF-8'}
A, B = 'aaaaaaaa-1111-4111-8111-111111111111', 'bbbbbbbb-2222-4222-8222-222222222222'
passed = 0
def check(name, cond):
    global passed
    assert cond, f'FAIL: {name}'
    passed += 1; print('ok', name)

with tempfile.TemporaryDirectory(prefix='stamps-', dir='/tmp') as directory:
    root = Path(directory); data = root / 'd'
    subprocess.run(['initdb', '-D', str(data), '-A', 'trust', '--locale=C', '--encoding=UTF8'], env=env, check=True, capture_output=True)
    subprocess.run(['pg_ctl', '-D', str(data), '-l', str(root / 'log'), '-o', f"-h '' -k {root} -p 55444", '-w', 'start'], env=env, check=True, capture_output=True)
    try:
        args = ['psql', '-X', '-h', str(root), '-p', '55444', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1']
        def run(text): return subprocess.run(args + ['-c', text], env=env, capture_output=True, text=True)
        def sql(text):
            r = run(text)
            if r.returncode: raise RuntimeError(r.stderr)
            return r.stdout.strip()
        # 正式庫的預設權限會把新表和新函式開放給客戶端角色；照樣重現，才測得到收權有沒有生效。
        sql(f"""CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
          CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon, authenticated;
          CREATE TABLE auth.users(id uuid PRIMARY KEY); INSERT INTO auth.users VALUES ('{A}'), ('{B}');
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.uid', true), '')::uuid $$;""")
        subprocess.run(args + ['-f', str(migration)], env=env, check=True, capture_output=True)
        as_user = lambda uid: f"SET request.uid = '{uid}'; SET ROLE authenticated; "
        def sync(uid, stamps): return set(filter(None, sql(as_user(uid) + f"SELECT unnest(public.sync_my_passport_stamps({stamps}))").split('\n')))

        check('存入並讀回', sync(A, "'{shop_checkin,ig_followed}'") == {'shop_checkin', 'ig_followed'})
        check('空清單不會清掉雲端', sync(A, "'{}'") == {'shop_checkin', 'ig_followed'})
        check('NULL 也不會清掉', sync(A, 'NULL') == {'shop_checkin', 'ig_followed'})
        check('兩支手機合併、重複送不出錯', sync(A, "'{shop_checkin,line_joined,line_joined}'") == {'shop_checkin', 'ig_followed', 'line_joined'})
        check('別人讀不到', sync(B, "'{}'") == set())
        check('格式不對的略過', sync(B, "ARRAY['ok_1', 'BAD', '<b>', '', NULL, repeat('a', 41)]") == {'ok_1'})
        check('未登入不能呼叫', run("SET ROLE anon; SELECT public.sync_my_passport_stamps('{x}')").returncode != 0)
        check('沒有會員身分會被拒絕', 'auth_required' in run("SET ROLE authenticated; SELECT public.sync_my_passport_stamps('{x}')").stderr)
        for role in ('anon', 'authenticated'):
            for op in ('SELECT * FROM public.passport_stamps', 'DELETE FROM public.passport_stamps', f"INSERT INTO public.passport_stamps(user_id, stamp_id) VALUES ('{A}', 'x')"):
                check(f'{role} 不能直接 {op.split()[0]}', 'permission denied' in run(f"SET request.uid = '{A}'; SET ROLE {role}; {op}").stderr)
        many = lambda k: f"(SELECT array_agg('s{k}_' || g) FROM generate_series(1, 50) g)"
        with ThreadPoolExecutor(6) as pool: list(pool.map(lambda k: sync(B, many(k)), range(6)))
        check('同時大量送出也不超過 60 枚', int(sql(f"SELECT count(*) FROM passport_stamps WHERE user_id = '{B}'")) == 60)
        sync(B, "'{ok_1}'"); check('滿了之後仍可讀回', len(sync(B, "'{}'")) == 60)
        sql(f"DELETE FROM auth.users WHERE id = '{A}'"); check('刪除會員時一併刪除', sql(f"SELECT count(*) FROM passport_stamps WHERE user_id = '{A}'") == '0')
        print(f'Passport stamps database: {passed} checks passed')
    finally:
        subprocess.run(['pg_ctl', '-D', str(data), '-m', 'immediate', 'stop'], env=env, capture_output=True)
