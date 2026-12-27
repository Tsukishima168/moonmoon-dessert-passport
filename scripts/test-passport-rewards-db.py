#!/usr/bin/env python3
"""Run the reward migration against a disposable, local PostgreSQL cluster."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json
import os
import subprocess
import tempfile

migrations = Path(__file__).resolve().parents[1] / 'supabase/migrations'
env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
uid = '00000000-0000-4000-8000-000000000041'
old = '00000000-0000-4000-8000-000000000042'
earn_after_expiry = '00000000-0000-4000-8000-000000000043'
with tempfile.TemporaryDirectory(prefix='passport-reward-', dir='/tmp') as directory:
    root = Path(directory)
    data = root / 'db'
    subprocess.run(['initdb', '-D', str(data), '-U', 'postgres', '-A', 'trust', '--locale=C', '--encoding=UTF8'], env=env, check=True, capture_output=True)
    subprocess.run(['pg_ctl', '-D', str(data), '-l', str(root / 'log'), '-o', f"-h '' -k {root} -p 55445", '-w', 'start'], env=env, check=True, capture_output=True)
    try:
        args = ['psql', '-X', '-h', str(root), '-p', '55445', '-U', 'postgres', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1']
        def sql(query):
            result = subprocess.run(args + ['-c', query], env=env, capture_output=True, text=True)
            if result.returncode: raise RuntimeError(result.stderr)
            return result.stdout.strip()
        def apply(pattern):
            path = next(migrations.glob(pattern))
            result = subprocess.run(args + ['-f', str(path)], env=env, capture_output=True, text=True)
            if result.returncode: raise RuntimeError(result.stderr)
        sql(f"""
          CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
          ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
          CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
          GRANT USAGE ON SCHEMA auth TO anon, authenticated;
          CREATE TABLE profiles(id uuid primary key, points int default 0, total_points int default 0, tier text default 'New', v2_unlocked_at timestamptz);
          GRANT SELECT,UPDATE ON profiles TO authenticated;
          CREATE TABLE point_transactions(user_id uuid,device_id text,points int,action text,description text,source text,created_at timestamptz default now());
          CREATE TABLE _app_config(key text primary key,value text not null);
          INSERT INTO _app_config VALUES ('staff_password','test-pass');
          CREATE TABLE staff_auth_attempts(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,bucket_key text NOT NULL,attempted_at timestamptz DEFAULT now(),success boolean NOT NULL);
          CREATE TABLE passports(id uuid,passport_number int,holder_name text,status text,invite_slots_total int,invite_slots_used int,pudding_claimed boolean);
          CREATE TABLE redemptions(passport_id uuid,reward_type text,verified_by text,source text);
          CREATE FUNCTION _staff_auth_recent_failures(p_bucket_key text,p_window_minutes int) RETURNS int LANGUAGE sql STABLE AS $$ SELECT count(*)::int FROM staff_auth_attempts WHERE bucket_key=p_bucket_key AND NOT success AND attempted_at>now()-make_interval(mins=>p_window_minutes) $$;
          INSERT INTO auth.users VALUES ('{uid}'),('{old}'),('{earn_after_expiry}');
          INSERT INTO profiles(id,points) VALUES ('{uid}',100),('{old}',40),('{earn_after_expiry}',30);
          INSERT INTO point_transactions(user_id,device_id,points,action,created_at) VALUES ('{old}','shop-server',40,'order_completed',now()-interval '2 years'),('{earn_after_expiry}','map-server',30,'order_completed',now()-interval '2 years');
        """)
        for pattern in ['*_reward_redemption_ledger.sql','*_profiles_server_managed_columns_guard.sql','*_reward_catalog_v2.sql','*_member_checkin_and_redeem_limit.sql','*_fix_staff_auth_oracle.sql','*_staff_auth_per_source_lock.sql','*_passport_points_expiry_and_reward_completion.sql']:
            apply(pattern)
        def member(call, who=uid):
            return json.loads(sql(f"SET request.jwt.claim.sub='{who}'; SET ROLE authenticated; SELECT {call}"))
        def redeem(request, item='drink_hundred', cost=10):
            return member(f"redeem_reward_item_v2('{item}',{cost},'{request}')")
        def staff(code, confirm=None, password='test-pass'):
            call = f"inspect_reward_redemption_staff('{code}','{password}')" if confirm is None else f"fulfill_reward_redemption_staff_v2('{code}','{password}',{str(confirm).lower()},true)"
            return json.loads(sql(f"""SET request.headers='{{"cf-connecting-ip":"203.0.113.9"}}'; SET ROLE anon; SELECT {call}"""))
        first = '00000000-0000-4000-8000-000000000101'
        second = '00000000-0000-4000-8000-000000000102'
        third = '00000000-0000-4000-8000-000000000103'
        sql("UPDATE reward_items SET is_active=true WHERE reward_id IN ('drink_hundred','pudding_classic','crepe_slice')")
        assert redeem(first)['error']=='reward_not_open'
        assert sql('SET ROLE anon; SELECT count(*) FROM reward_items')=='0'
        assert member('get_my_points_status()',old)['balance']==0
        assert sql(f"SELECT count(*) FROM point_transactions WHERE user_id='{old}' AND action='points_expired' AND points=-40")=='1'
        sql(f"UPDATE profiles SET points=points+5 WHERE id='{old}'")
        assert member('get_my_points_status()',old)['balance']==5
        sql(f"UPDATE profiles SET points=points+5 WHERE id='{earn_after_expiry}'")
        assert member('get_my_points_status()',earn_after_expiry)['balance']==5
        assert sql(f"SELECT count(*) FROM point_transactions WHERE user_id='{earn_after_expiry}' AND action='points_expired' AND points=-30")=='1'
        try:
            sql(f"SET ROLE authenticated; UPDATE profiles SET points_expires_at=now()+interval '2 years' WHERE id='{uid}'")
            raise AssertionError('client modified expiry')
        except RuntimeError as error:
            assert 'server-managed' in str(error)
        expiry=member('get_my_points_status()')['expires_at']
        assert member('member_daily_checkin()')['points']==0
        assert member('get_my_points_status()')['expires_at']==expiry
        sql(f"UPDATE member_checkins SET checked_on=checked_on-1,streak=2 WHERE user_id='{uid}'")
        assert member('member_daily_checkin()')['points']==1
        assert member('member_daily_checkin()')['already']
        sql("UPDATE passport_reward_program SET opens_at=now()-interval '1 day'")
        assert sql('SET ROLE anon; SELECT count(*) FROM reward_items')=='3'
        assert member(f"redeem_reward_item_v2('drink_hundred',10,'{first}')", old)['error']=='insufficient_points'
        assert redeem(first,cost=1)['error']=='reward_price_changed'
        with ThreadPoolExecutor(4) as pool:
            results=list(pool.map(lambda _:redeem(first),range(4)))
        assert all(r['ok'] and r['balance']==91 for r in results)
        code=results[0]['redemption']['redemption_code']
        assert len({r['redemption']['id'] for r in results})==1
        assert staff(code,password='wrong')['error']=='invalid_password'
        assert staff(code)['redemption']['status']=='issued'
        assert staff(code,False)['error']=='staff_confirmation_required'
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(lambda _:staff(code,True),range(2)))
        assert sum(r['ok'] for r in results)==1
        assert staff(code)['error']=='already_fulfilled'
        r=redeem(second,'pudding_classic',20)
        assert r['ok'] and r['balance']==71
        assert redeem(third)['error']=='monthly_limit_reached'
        code2=r['redemption']['redemption_code']
        sql(f"UPDATE reward_redemptions SET expires_at=now()-interval '1 sec' WHERE redemption_code='{code2}'")
        assert staff(code2)['error']=='expired'
        assert json.loads(sql('SELECT sweep_passport_expiry()'))['expired_coupons']==1
        assert sql(f"SELECT count(*) FROM point_transactions WHERE user_id='{uid}' AND action='reward_redeem'")=='2'
        assert sql("SELECT has_function_privilege('anon','fulfill_reward_redemption_staff(text,text)','EXECUTE')")=='f'
        assert sql("SELECT has_function_privilege('authenticated','redeem_reward_item(text,integer)','EXECUTE')")=='f'
        print('PASS: launch gate, expiry, check-in, duplicate requests, staff confirmation/concurrency, expired coupon, monthly cap and ledger')
    finally:
        subprocess.run(['pg_ctl','-D',str(data),'-m','immediate','stop'],env=env,capture_output=True)
