-- =============================================================================
-- Cockpit: Tarife, Abos, Freischaltungen, Verwaltung, Teams (Meilenstein 4)
--
-- Regeln:
-- * Was ein Tarif darf, steht in src/lib/plans/config.ts. Die Grenzen stehen
--   hier zusätzlich in plan_limits, damit die Datenbank sie selbst durchsetzt.
--   Ein Test (src/lib/plans/sql-limits.test.ts) prüft, dass beide gleich sind.
-- * Abos schreibt nur der Worker (Stripe-Webhook, service_role). Nutzer lesen
--   ihr eigenes Abo und ihre eigenen Freischaltungen, ändern aber nichts.
-- * Grenzen gelten beim Anlegen, nie beim Ändern: Nach einem Downgrade bleibt
--   alles erhalten und bearbeitbar, nur neue Einträge über der Grenze scheitern.
-- * Admins stehen in admins; jede ihrer Aktionen landet im Protokoll
--   admin_audit_log. Das Protokoll lässt sich weder ändern noch löschen.
-- * Stripe-Ereignisse werden genau einmal verarbeitet (stripe_events).
-- =============================================================================

-- ---------- Abo: Tarifnamen wie im Code, mehr Angaben aus Stripe ----------

alter table public.subscriptions drop constraint if exists subscriptions_tier_check;
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions rename column tier to plan;
update public.subscriptions set plan = 'free' where plan = 'gratis';
-- Ohne Stripe-Abo ist der Status "none" (vorher stand dort "active").
update public.subscriptions set status = 'none' where plan = 'free' and stripe_subscription_id is null;
alter table public.subscriptions
  alter column plan set default 'free',
  alter column status set default 'none',
  add constraint subscriptions_plan_check check (plan in ('free', 'plus', 'premium', 'team', 'enterprise')),
  add constraint subscriptions_status_check
    check (status in ('none', 'active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid')),
  add column billing_interval     text check (billing_interval in ('month', 'year')),
  add column cancel_at_period_end boolean not null default false,
  add column trial_end            timestamptz,
  add column stripe_price_id      text,
  add column started_at           timestamptz,
  add column canceled_at          timestamptz;

-- ---------- Tarife und Grenzen (null = unbegrenzt) ----------

create table public.plan_limits (
  plan         text primary key check (plan in ('free', 'plus', 'premium', 'team', 'enterprise')),
  rank         smallint not null unique,
  tasks        integer check (tasks > 0),
  contacts     integer check (contacts > 0),
  history_days integer check (history_days > 0),
  themes       integer check (themes > 0)
);

insert into public.plan_limits (plan, rank, tasks, contacts, history_days, themes) values
  ('free',       0, 5,    30,   30,   2),
  ('plus',       1, 25,   500,  365,  9),
  ('premium',    2, null, null, null, null),
  ('team',       3, null, null, null, null),
  ('enterprise', 4, null, null, null, null);

-- ---------- Freischaltungen und Ausnahmen (nur Admin, über den Worker) ----------

create table public.grants (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  plan       text references public.plan_limits (plan),
  features   text[] not null default '{}',
  until      timestamptz,
  reason     text not null check (char_length(reason) between 1 and 140),
  created_at timestamptz not null default now(),
  created_by uuid,
  constraint grants_inhalt check (plan is not null or cardinality(features) > 0)
);
create index grants_user on public.grants (user_id);

create table public.feature_overrides (
  user_id    uuid not null references auth.users (id) on delete cascade,
  feature    text not null check (feature ~ '^[a-z]+(\.[a-z]+)?$'),
  enabled    boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (user_id, feature)
);

-- Globale Schalter: false nimmt eine Funktion für alle heraus.
create table public.feature_flags (
  feature    text primary key check (feature ~ '^[a-z]+(\.[a-z]+)?$'),
  enabled    boolean not null default true,
  note       text check (char_length(note) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Eine einzige Zeile mit Betriebseinstellungen.
create table public.app_settings (
  id          boolean primary key default true check (id),
  maintenance boolean not null default false,
  message     text check (char_length(message) <= 200),
  beta_all    boolean not null default false,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
insert into public.app_settings (id) values (true);

-- ---------- Verwaltung ----------

create table public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);

-- Ohne Fremdschlüssel auf auth.users: Das Protokoll überlebt gelöschte Konten.
create table public.admin_audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       uuid not null,
  actor_email text,
  action      text not null check (char_length(action) between 1 and 64),
  target      text,
  detail      jsonb not null default '{}'
);
create index admin_audit_log_at on public.admin_audit_log (at desc);

create or replace function private.append_only() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Das Protokoll lässt sich nicht ändern oder löschen.' using errcode = '42501';
end;
$$;

create trigger admin_audit_log_append_only
  before update or delete on public.admin_audit_log
  for each row execute function private.append_only();

-- Stripe schickt Ereignisse mitunter doppelt: jedes zählt genau einmal.
create table public.stripe_events (
  id           text primary key check (id ~ '^evt_'),
  type         text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------- Teams (vorbereitet, noch nicht buchbar) ----------

create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id     uuid not null references public.teams (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null default 'member' check (role in ('owner', 'admin', 'member')),
  -- Ohne Zustimmung sieht das Team keine Zahlen dieses Mitglieds.
  share_stats boolean not null default false,
  joined_at   timestamptz not null default now(),
  primary key (team_id, user_id)
);

create or replace function private.is_team_member(t uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members m where m.team_id = t and m.user_id = (select auth.uid()));
$$;

-- ---------- Tarif einer Person, wie in entitlements.ts ----------

create or replace function private.effective_plan(uid uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  with paid as (
    select case
      when s.status in ('active', 'trialing') then s.plan
      -- Zahlung fehlgeschlagen: sieben Tage Kulanz ab Periodenende (GRACE_DAYS).
      when s.status = 'past_due' and s.current_period_end + interval '7 days' > now() then s.plan
      -- Gekündigt: bis zum Ende der bezahlten Zeit.
      when s.status = 'canceled' and s.current_period_end > now() then s.plan
      else 'free'
    end as plan
    from public.subscriptions s where s.user_id = uid
  ),
  candidates as (
    select plan from paid
    union all
    select g.plan from public.grants g where g.user_id = uid and g.plan is not null and (g.until is null or g.until > now())
    union all
    select 'premium' from public.app_settings where beta_all
    union all
    select 'free'
  )
  select c.plan from candidates c join public.plan_limits l on l.plan = c.plan order by l.rank desc limit 1;
$$;

create or replace function private.plan_limit(uid uuid, resource text) returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case resource
    when 'tasks' then l.tasks
    when 'contacts' then l.contacts
    when 'history_days' then l.history_days
    when 'themes' then l.themes
  end
  from public.plan_limits l where l.plan = private.effective_plan(uid);
$$;

-- ---------- Grenzen beim Anlegen durchsetzen ----------

create or replace function private.enforce_contact_limit() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
begin
  if new.deleted then
    return new;
  end if;
  -- Ein bekannter Kontakt (wieder hergestellt oder Abgleich) ist keine Neuanlage.
  if exists (select 1 from public.contacts c where c.user_id = new.user_id and c.id = new.id) then
    return new;
  end if;
  lim := private.plan_limit(new.user_id, 'contacts');
  if lim is null then
    return new;
  end if;
  select count(*) into used from public.contacts c where c.user_id = new.user_id and not c.deleted;
  if used >= lim then
    raise exception 'Grenze erreicht: % Kontakte in deinem Tarif.', lim using errcode = 'P0001', hint = 'plan_limit:contacts';
  end if;
  return new;
end;
$$;

create trigger contacts_plan_limit
  before insert on public.contacts
  for each row execute function private.enforce_contact_limit();

create or replace function private.enforce_task_limit() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
begin
  -- Nur eine neue, aktive Aufgabe zählt. Neue Fassungen bestehender Aufgaben
  -- (umbenennen, Ziel ändern, archivieren) gehen immer.
  if new.archived or exists (
    select 1 from public.task_versions t where t.user_id = new.user_id and t.task_id = new.task_id
  ) then
    return new;
  end if;
  lim := private.plan_limit(new.user_id, 'tasks');
  if lim is null then
    return new;
  end if;
  -- Aktiv ist eine Aufgabe, deren jüngste Fassung nicht archiviert ist.
  select count(*) into used from (
    select distinct on (t.task_id) t.archived
    from public.task_versions t
    where t.user_id = new.user_id
    order by t.task_id, t.valid_from desc
  ) latest where not latest.archived;
  if used >= lim then
    raise exception 'Grenze erreicht: % Aufgaben in deinem Tarif.', lim using errcode = 'P0001', hint = 'plan_limit:tasks';
  end if;
  return new;
end;
$$;

create trigger task_versions_plan_limit
  before insert on public.task_versions
  for each row execute function private.enforce_task_limit();

-- ---------- Verwaltung: Konten suchen und zählen (nur der Worker) ----------
-- auth.users ist über die Schnittstelle nicht erreichbar; diese zwei
-- Funktionen geben dem Worker genau das, was die Verwaltung braucht.

create or replace function public.admin_find_users(q text, max integer default 50)
returns table (
  id uuid, email text, created_at timestamptz, plan text, status text,
  period_end timestamptz, cancel_at_period_end boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text, u.created_at, coalesce(s.plan, 'free'), coalesce(s.status, 'none'),
         s.current_period_end, coalesce(s.cancel_at_period_end, false)
  from auth.users u
  left join public.subscriptions s on s.user_id = u.id
  where coalesce(q, '') = ''
     or u.id::text = lower(q)
     or u.email::text ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by u.created_at desc
  limit least(greatest(coalesce(max, 50), 1), 200);
$$;

create or replace function public.admin_account_counts()
returns table (accounts bigint, new30 bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*), count(*) filter (where u.created_at > now() - interval '30 days') from auth.users u;
$$;

revoke all on function
  private.effective_plan(uuid), private.plan_limit(uuid, text), private.is_team_member(uuid),
  private.enforce_contact_limit(), private.enforce_task_limit(), private.append_only()
from public;

revoke all on function public.admin_find_users(text, integer), public.admin_account_counts() from public, anon, authenticated;
grant execute on function public.admin_find_users(text, integer), public.admin_account_counts() to service_role;

-- ---------- Rechte ----------

revoke all on table
  public.plan_limits, public.grants, public.feature_overrides, public.feature_flags, public.app_settings,
  public.admins, public.admin_audit_log, public.stripe_events, public.teams, public.team_members
from anon, authenticated;

-- Lesen dürfen angemeldete Nutzer nur, was sie selbst betrifft.
grant select on table public.plan_limits, public.grants, public.feature_overrides, public.teams, public.team_members to authenticated;

-- Das Protokoll ist auch für den Server nur zum Anhängen da.
revoke update, delete, truncate on table public.admin_audit_log from service_role;

alter table public.plan_limits enable row level security;
alter table public.grants enable row level security;
alter table public.feature_overrides enable row level security;
alter table public.feature_flags enable row level security;
alter table public.app_settings enable row level security;
alter table public.admins enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.stripe_events enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;

create policy "plan_limits: alle lesen" on public.plan_limits for select to authenticated using (true);
create policy "grants: eigene lesen" on public.grants for select to authenticated using (user_id = (select auth.uid()));
create policy "feature_overrides: eigene lesen" on public.feature_overrides for select to authenticated using (user_id = (select auth.uid()));
create policy "teams: Mitglieder lesen" on public.teams for select to authenticated using (private.is_team_member(id));
create policy "team_members: Mitglieder lesen" on public.team_members for select to authenticated using (private.is_team_member(team_id));
-- feature_flags, app_settings, admins, admin_audit_log, stripe_events: keine
-- Policy. Nur der Worker liest und schreibt sie (service_role).

grant execute on function private.is_team_member(uuid) to authenticated;
