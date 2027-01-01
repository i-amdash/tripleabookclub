-- Apply after monthly_hosts_migration.sql. Existing draws and plans are retained.
begin;

alter table public.monthly_hosts
  add column if not exists selection_locked boolean not null default false,
  add column if not exists revision integer not null default 1;

-- Use the same fairness rules for automatic draws, replacements and reshuffles.
-- Keep anyone who has already voted on this month's ballot out of its host team.
create or replace function public.draw_club_hosts(target date, excluded_ids uuid[], seats integer)
returns uuid[] language sql volatile set search_path = public, pg_temp as $$
  select array(
    select c.id from host_candidates c
    left join monthly_hosts h on c.id = any(h.hosts) and h.period <> target
    where not (c.id = any(excluded_ids)) and not exists (
      select from votes v join suggestions s on s.id = v.suggestion_id
      where v.user_id = c.id and s.month = extract(month from target)
        and s.year = extract(year from target)
    )
    group by c.id
    order by count(h.period), coalesce(bool_or(abs(h.period - target) <= 31), false), random()
    limit seats
  )
$$;

create or replace function public.manage_club_hosts(
  viewer uuid, target date, action text, expected_revision integer, slot integer default null
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  plan monthly_hosts%rowtype;
  replacements uuid[];
  seats integer;
begin
  if not exists (
    select from host_candidates c join profiles p on p.id = c.id
    where c.id = viewer and p.role in ('admin', 'super_admin')
  ) then
    raise insufficient_privilege using message = 'Active administrator required.';
  end if;
  if target is null or target < date '2027-01-01' or
     target not in (club_month(), (club_month() + interval '1 month')::date) then
    raise exception 'Only this month and next month can be managed.';
  end if;
  if action is null or action not in ('replace', 'reshuffle', 'lock', 'unlock')
     or (action = 'replace' and (slot is null or slot not between 1 and 3))
     or (action <> 'replace' and slot is not null) then
    raise exception 'Invalid selection action.';
  end if;

  -- Serialize with club_rotation and check the exact team displayed to the
  -- admin. A stale tab must never replace the new occupant of the same seat.
  perform pg_advisory_xact_lock(734217021);
  select * into plan from monthly_hosts where period = target for update;
  if not found or plan.revision is distinct from expected_revision then
    raise exception 'The team has changed. Review the current selection and try again.';
  end if;
  if plan.selection_locked and action <> 'unlock' then
    raise exception 'Unlock the selection before changing hosts.';
  end if;
  if action in ('lock', 'unlock') then
    update monthly_hosts set selection_locked = (action = 'lock'), revision = revision + 1
    where period = target;
    return;
  end if;

  seats := case when action = 'replace' then 1 else 3 end;
  replacements := draw_club_hosts(target, plan.hosts, seats);
  if cardinality(replacements) < seats then
    if seats = 3 then
      raise exception 'A full reshuffle needs three other eligible members. Try replacing one host.';
    end if;
    raise exception 'No other eligible member is available for this month.';
  end if;
  if action = 'replace' then
    plan.hosts[slot] := replacements[1];
  else
    plan.hosts := replacements;
  end if;
  update monthly_hosts set hosts = plan.hosts, revision = revision + 1 where period = target;
end $$;

create or replace function public.club_rotation(viewer uuid) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  first_month date := public.club_month();
  target date;
  keepers uuid[];
  team uuid[];
  locked boolean;
  ready boolean;
  is_admin boolean;
  result jsonb := '[]';
begin
  select p.role in ('admin', 'super_admin') into is_admin
    from host_candidates c join profiles p on p.id = c.id where c.id = viewer;
  if not found then
    raise insufficient_privilege using message = 'Active membership required';
  end if;
  perform pg_advisory_xact_lock(734217021);
  for i in 0..1 loop
    target := (first_month + make_interval(months => i))::date;
    if target < date '2027-01-01' then continue; end if;
    select hosts, selection_locked into team, locked from monthly_hosts where period = target;
    keepers := array(
      select c.id from unnest(team) with ordinality as u(id, pos)
      join host_candidates c on c.id = u.id order by u.pos
    );
    ready := cardinality(keepers) = 3;
    if not coalesce(locked, false) and not ready then
      team := keepers || draw_club_hosts(target, keepers, 3 - cardinality(keepers));
      if cardinality(team) < 3 then
        result := result || jsonb_build_object('period', target, 'names', '[]'::jsonb, 'isHost', false);
        continue;
      end if;
      insert into monthly_hosts(period, hosts) values (target, team)
        on conflict (period) do update set hosts = excluded.hosts, revision = monthly_hosts.revision + 1;
      ready := true;
    end if;

    result := result || (
      select jsonb_build_object(
        'period', target, 'isHost', viewer = any(team), 'unavailable', not ready,
        'names', array(select coalesce(c.name, 'Host unavailable')
          from unnest(team) with ordinality u(id, pos)
          left join host_candidates c on c.id = u.id order by u.pos),
        'channel', h.channel, 'venue', h.venue,
        'nominations', ready and coalesce(p.nomination_open, false),
        'voting', ready and coalesce(p.voting_open, false) and h.channel is not null
      ) || case when is_admin then jsonb_build_object('management',
        jsonb_build_object('locked', h.selection_locked, 'revision', h.revision))
        else '{}'::jsonb end
      from monthly_hosts h left join portal_status p on
        p.month = extract(month from target) and p.year = extract(year from target) and p.category = 'fiction'
      where h.period = target
    );
  end loop;
  return result;
end $$;

revoke execute on function public.draw_club_hosts(date,uuid[],integer),
  public.manage_club_hosts(uuid,date,text,integer,integer), public.club_rotation(uuid)
  from public, anon, authenticated;
grant execute on function public.draw_club_hosts(date,uuid[],integer),
  public.manage_club_hosts(uuid,date,text,integer,integer), public.club_rotation(uuid)
  to service_role;

commit;
