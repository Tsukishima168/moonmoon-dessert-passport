-- 僅供隔離 PostgreSQL 沙盒：驗證每日簽到與每月兌換上限。不連正式站；全部在交易內回滾。
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000051'),('00000000-0000-4000-8000-000000000052');
insert into public.profiles(id,points) values
 ('00000000-0000-4000-8000-000000000051',0),('00000000-0000-4000-8000-000000000052',100);
insert into public.reward_items(reward_id,name,points_cost,category) values ('qa_checkin','隔離測試',10,'drink');
do $$ begin
 if has_function_privilege('anon','public.member_daily_checkin()','EXECUTE')
  or has_function_privilege('anon','public.member_checkin_status()','EXECUTE')
  or has_function_privilege('anon','public.adjust_points(integer,text)','EXECUTE') then raise exception 'anon can execute'; end if;
 if has_table_privilege('authenticated','public.member_checkins','INSERT,UPDATE,DELETE,SELECT')
  or has_table_privilege('anon','public.member_checkins','INSERT,UPDATE,DELETE,SELECT') then raise exception 'client can touch member_checkins'; end if;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if public.member_daily_checkin()->>'error' is distinct from 'auth_required' then raise exception 'missing identity accepted'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000051',true);

-- 連簽 15 天：每次簽到後把紀錄往前推一天，模擬隔天再來。
do $$ declare r jsonb; got int[]:='{}'; total int:=0; begin
 for i in 1..15 loop
  r:=public.member_daily_checkin();
  got:=got||(r->>'points')::int; total:=total+(r->>'points')::int;
  if (r->>'streak')::int<>i or (r->>'balance')::int<>total then raise exception 'day % wrong: %',i,r; end if;
  if (public.member_daily_checkin()->>'already')::boolean is distinct from true then raise exception 'second check-in same day accepted'; end if;
  if (public.member_checkin_status()->>'checked_today')::boolean is distinct from true then raise exception 'status wrong'; end if;
  update public.member_checkins set checked_on=checked_on-1000;
  update public.member_checkins set checked_on=checked_on+999;
  if (public.member_checkin_status()->>'checked_today')::boolean or (public.member_checkin_status()->>'streak')::int<>i then raise exception 'yesterday status wrong'; end if;
 end loop;
 if got<>array[0,0,1,0,0,0,2,0,0,1,0,0,0,2,0] then raise exception 'cycle wrong %',got; end if;
 if (select sum(points) from public.point_transactions where user_id='00000000-0000-4000-8000-000000000051')<>6 then raise exception 'ledger mismatch'; end if;
 -- 斷一天：從第 1 天重來
 update public.member_checkins set checked_on=checked_on-1000;
 update public.member_checkins set checked_on=checked_on+999;
 if (public.member_checkin_status()->>'streak')::int<>0 then raise exception 'broken streak still alive'; end if;
 -- 舊版前端：送 5 點也只照新規則給
 if public.adjust_points(5,'gift')->>'ok' is distinct from 'false' then raise exception 'bad reason accepted'; end if;
 if (public.adjust_points(5,'daily_checkin_day_7')->>'balance')::int<>6 then raise exception 'legacy call still trusts client'; end if;
 if public.adjust_points(5,'daily_checkin_day_7')->>'error' is distinct from 'Already awarded today' then raise exception 'legacy double award'; end if;
 if (select streak from public.member_checkins where user_id='00000000-0000-4000-8000-000000000051' order by checked_on desc limit 1)<>1 then raise exception 'streak did not reset'; end if;
end $$;

-- 偽造舊簽到紀錄或點數流水，都不會變成連續天數
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000052',true);
insert into public.point_transactions(user_id,device_id,points,action) values ('00000000-0000-4000-8000-000000000052','server:adjust_points',5,'daily_checkin_day_6');
do $$ declare r jsonb; begin
 r:=public.member_daily_checkin();
 if (r->>'streak')::int<>1 or (r->>'points')::int<>0 then raise exception 'forged history counted: %',r; end if;
 -- 每月 2 次
 if public.redeem_reward_item('qa_checkin',10)->>'ok'<>'true' or public.redeem_reward_item('qa_checkin',10)->>'ok'<>'true' then raise exception 'redeem failed'; end if;
 r:=public.redeem_reward_item('qa_checkin',10);
 if r->>'error' is distinct from 'monthly_limit_reached' then raise exception 'third redemption accepted: %',r; end if;
 if (select points from public.profiles where id='00000000-0000-4000-8000-000000000052')<>80 then raise exception 'limit still charged points'; end if;
end $$;
reset role;
update public.reward_redemptions set issued_at=date_trunc('month', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei' - interval '1 second' where user_id='00000000-0000-4000-8000-000000000052';
do $$ begin
 if public.redeem_reward_item('qa_checkin',10)->>'ok'<>'true' then raise exception 'last month redemptions still counted'; end if;
end $$;
rollback;
\echo 'PASS: check-in cycle, same-day, reset, legacy client, forged history, ACL, monthly redeem limit'
