-- APPLY LAST: only after waitlist-signup is deployed and the live form uses it.
-- Before that, this breaks every signup on txtradar.com.
begin;
drop policy if exists waitlist_insert_anon on public.waitlist;
revoke all on public.waitlist from anon, authenticated;
-- Superadmins still read it, through the existing waitlist_select_admin policy.
grant select on public.waitlist to authenticated;
commit;
