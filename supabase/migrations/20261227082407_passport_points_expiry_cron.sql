begin;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule('passport-points-and-coupon-expiry','15 * * * *','select public.sweep_passport_expiry()');
commit;
