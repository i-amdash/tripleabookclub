-- Apply after member_archiving_migration.sql. NextAuth identifies the caller
-- in the API; these tables and functions are never accessible to browser keys.
begin;

-- Older snapshots predate the app's invitation/password setup.
alter table public.profiles add column if not exists password_hash text;

create table if not exists public.monthly_hosts (
  period date primary key check (extract(day from period) = 1),
  hosts uuid[] not null check (cardinality(hosts) = 3),
  channel text check (channel in ('website', 'whatsapp')),
  venue text check (length(venue) <= 200)
);
alter table public.monthly_hosts enable row level security;
revoke all on public.monthly_hosts from public, anon, authenticated;
grant select, insert, update on public.monthly_hosts to service_role;

-- Invitations without a completed login cannot host. The public directory
-- is optional; archiving a member also deactivates their linked profile.
create or replace view public.host_candidates with (security_invoker = true) as
select id, case when full_name like '%@%' or coalesce(trim(full_name),'') = '' then 'Member ' || left(id::text, 6) else trim(full_name) end as name
from public.profiles
where is_active and nullif(password_hash, '') is not null
  and role in ('member','moderator','admin','super_admin');
revoke all on public.host_candidates from public, anon, authenticated;
grant select on public.host_candidates to service_role;

create or replace function public.club_month() returns date
language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Africa/Lagos')::date
$$;

-- One transaction for both months. Keep existing draws, including any
-- already announced next month, and replace only departed members.
create or replace function public.club_rotation(viewer uuid) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  first_month date := public.club_month();
  target date;
  keepers uuid[];
  additions uuid[];
  team uuid[];
  result jsonb := '[]';
begin
  if not exists (select from host_candidates where id = viewer) then
    raise insufficient_privilege using message = 'Active membership required';
  end if;
  perform pg_advisory_xact_lock(734217021);
  for i in 0..1 loop
    target := (first_month + make_interval(months => i))::date;
    if target < date '2027-01-01' then continue; end if;
    keepers := array(
      select c.id from monthly_hosts h, unnest(h.hosts) with ordinality as u(id, pos)
      join host_candidates c on c.id = u.id
      where h.period = target order by u.pos
    );
    -- First give everyone a turn. Break ties randomly, avoiding adjacent
    -- months where possible, even when a round ends halfway through a team.
    additions := array(
      select c.id from host_candidates c
      left join monthly_hosts h on c.id = any(h.hosts) and h.period <> target
      where not (c.id = any(keepers))
      group by c.id
      order by count(h.period),
        coalesce(bool_or(abs(h.period - target) <= 31), false), random()
      limit 3 - cardinality(keepers)
    );
    team := keepers || additions;
    if cardinality(team) < 3 then
      result := result || jsonb_build_object('period', target, 'names', '[]'::jsonb, 'isHost', false);
      continue;
    end if;
    if cardinality(keepers) < 3 then
      insert into monthly_hosts(period, hosts) values (target, team)
        on conflict (period) do update set hosts = excluded.hosts;
    end if;
    result := result || (
      select jsonb_build_object(
        'period', target, 'isHost', viewer = any(team),
        'names', array(select name from host_candidates where id = any(team) order by array_position(team,id)),
        'channel', h.channel, 'venue', h.venue,
        'nominations', coalesce(p.nomination_open, false),
        'voting', coalesce(p.voting_open, false) and h.channel is not null
      ) from monthly_hosts h left join portal_status p on
        p.month = extract(month from target) and p.year = extract(year from target) and p.category = 'fiction'
      where h.period = target
    );
  end loop;
  return result;
end $$;

create or replace function public.save_host_plan(viewer uuid, target date, method text, location text)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  current_team monthly_hosts%rowtype;
begin
  select * into current_team from monthly_hosts where period = target for update;
  if not found or not (viewer = any(current_team.hosts))
     or not exists (select from host_candidates where id = viewer)
     or target not in (club_month(), (club_month() + interval '1 month')::date) then
    raise insufficient_privilege using message = 'Only this month’s hosts can edit the plan';
  end if;
  if method is distinct from current_team.channel and exists (
    select from suggestions s join votes v on v.suggestion_id = s.id
    where s.year = extract(year from target) and s.month = extract(month from target)
      and s.category = 'fiction'
  ) then
    raise exception 'Voting has started. The voting channel is locked.';
  end if;
  update monthly_hosts set channel = method, venue = nullif(trim(location),'') where period = target;
end $$;

-- Guard actual writes, including simultaneous submissions, regardless of
-- which UI sent them. Admins still open/close the existing portal windows.
create or replace function public.check_club_ballot() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  book suggestions%rowtype;
  target date;
  plan monthly_hosts%rowtype;
  portal portal_status%rowtype;
begin
  if tg_table_name = 'votes' then
    select * into strict book from suggestions where id = new.suggestion_id;
  else
    book := new;
  end if;
  target := make_date(book.year, book.month, 1);
  if target not in (club_month(), (club_month() + interval '1 month')::date)
     or not exists (select from host_candidates where id = new.user_id) then
    raise insufficient_privilege using message = 'An active membership and an open month are required.';
  end if;
  select * into plan from monthly_hosts where period = target for update;
  if not found or (select count(*) from host_candidates where id = any(plan.hosts)) <> 3 then
    raise insufficient_privilege using message = 'The hosting team is not ready yet.';
  end if;
  select * into portal from portal_status where month = book.month and year = book.year
    and category = book.category for share;
  if tg_table_name = 'suggestions' then
    if portal.nomination_open is not true or not (new.user_id = any(plan.hosts)) then
      raise insufficient_privilege using message = 'Only the selected hosts can nominate while nominations are open.';
    end if;
    if (select count(*) from suggestions where user_id = new.user_id and month = book.month
        and year = book.year and category = book.category) >= 3 then
      raise exception 'You have reached the limit of three nominations.';
    end if;
  elsif portal.voting_open is not true or plan.channel is distinct from 'website'
      or new.user_id = any(plan.hosts) then
    raise insufficient_privilege using message = 'Website voting is not available to you for this month.';
  end if;
  return new;
end $$;

drop trigger if exists guard_nomination on public.suggestions;
create trigger guard_nomination before insert on public.suggestions
for each row execute function public.check_club_ballot();
drop trigger if exists guard_vote on public.votes;
create trigger guard_vote before insert on public.votes
for each row execute function public.check_club_ballot();

-- Public joins to suggestions would expose the identity of each host.
revoke all on public.suggestions, public.votes from anon, authenticated, public;
grant select, insert, update, delete on public.suggestions, public.votes to service_role;
revoke execute on function public.club_rotation(uuid), public.save_host_plan(uuid,date,text,text),
  public.club_month(), public.check_club_ballot() from public, anon, authenticated;
grant execute on function public.club_rotation(uuid), public.save_host_plan(uuid,date,text,text),
  public.club_month(), public.check_club_ballot() to service_role;
commit;
