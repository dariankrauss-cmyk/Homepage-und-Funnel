-- =============================================================================
-- Cockpit: Grundschema (Meilenstein 1)
--
-- Regeln:
-- * Jede Zeile gehört genau einer Person (user_id). Row Level Security ist auf
--   allen Tabellen eingeschaltet. Ohne passende Policy sieht und ändert
--   niemand etwas. anon bekommt gar keine Rechte.
-- * Abgleich (Meilenstein 3): updated_at ist die Zeit der Änderung auf dem
--   Gerät. Ein Schreibvorgang mit gleichem oder älterem updated_at ändert
--   nichts (der neueste Stand gewinnt). received_at setzt der Server; es dient
--   als Lesezeiger für den Abgleich und lässt sich von außen nicht setzen.
-- * Gelöscht wird über deleted = true (Grabstein), damit andere Geräte davon
--   erfahren. Endgültig gelöscht wird nur mit dem ganzen Konto.
-- * Kontakte (NPL), Tagesnotizen und Rückblicke liegen nur verschlüsselt vor
--   (Weg B). Der Server kennt weder Namen noch Telefonnummern noch Notizen
--   noch den Schlüssel. Zahlen (Zähler, Termine, Umsatz, Ziele) bleiben lesbar,
--   damit Auswertungen und spätere Team-Kennzahlen ohne Schlüssel gehen.
-- * Teams (Meilenstein 7) und Grenzen je Tarif (Meilenstein 4) folgen in
--   eigenen Migrationen.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;

-- ---------- Hilfsfunktionen ----------

-- Stempelt received_at, verwirft ältere Stände und kappt Zeiten aus der Zukunft.
create or replace function private.sync_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Ein Gerät mit vorgehender Uhr darf Datensätze nicht auf Dauer sperren.
  if new.updated_at > clock_timestamp() + interval '2 minutes' then
    new.updated_at := clock_timestamp();
  end if;
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null; -- älterer oder gleich alter Stand: nichts ändern
  end if;
  new.received_at := clock_timestamp();
  return new;
end;
$$;

-- Der Datenschlüssel für Weg B darf nur neu verpackt, nie ersetzt werden.
-- Sonst wären alle damit verschlüsselten Kontakte und Notizen verloren.
create or replace function private.keep_key() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key_id <> old.key_id then
    raise exception 'Der Tresor-Schlüssel lässt sich nicht austauschen, nur neu verpacken.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Zählerstände: ganze Zahlen von 0 bis 100.000, sonst nichts.
create or replace function private.is_count_map(j jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(j) = 'object' and not exists (
    select 1
    from jsonb_each(j) as e(k, v)
    where jsonb_typeof(e.v) <> 'number'
       or e.v::numeric < 0
       or e.v::numeric > 100000
       or e.v::numeric <> trunc(e.v::numeric)
  );
$$;

-- Verschlüsselter Inhalt: 12 Byte Startwert (16 Zeichen Base64) und Chiffrat in Base64.
create or replace function private.is_iv(t text) returns boolean
language sql
immutable
set search_path = ''
as $$ select t ~ '^[A-Za-z0-9+/]{16}$' $$;

create or replace function private.is_ciphertext(t text, max_len integer) returns boolean
language sql
immutable
set search_path = ''
as $$ select t ~ '^[A-Za-z0-9+/]+={0,2}$' and char_length(t) <= max_len $$;

revoke all on function private.sync_guard(), private.keep_key() from public;

-- ---------- Profil ----------

create table public.profiles (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  updated_at   timestamptz not null default now(),
  device_id    text not null default 'server' check (char_length(device_id) <= 64),
  received_at  timestamptz not null default now()
);

-- ---------- Abo: schreibt nur der Server (Stripe-Webhook mit service_role) ----------

create table public.subscriptions (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  tier                   text not null default 'gratis' check (tier in ('gratis', 'plus', 'premium')),
  status                 text not null default 'active'
                           check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  current_period_end     timestamptz,
  updated_at             timestamptz not null default now()
);

-- ---------- Aufgaben mit Fassungen ab Datum (Fehler 5: Vergangenheit bleibt) ----------

create table public.task_versions (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id     text not null check (char_length(task_id) between 1 and 64),
  valid_from  date not null,
  position    smallint not null default 0 check (position >= 0),
  name        text not null check (char_length(name) between 1 and 120),
  kind        text not null check (kind in ('check', 'count')),
  target      integer not null check (target between 1 and 100000),
  category    text not null check (category in ('business', 'gesundheit', 'entwicklung', 'routine')),
  area        text not null check (area in ('input', 'output', 'personal')),
  weight      numeric(6, 2) not null check (weight between 0 and 100),
  archived    boolean not null default false,
  updated_at  timestamptz not null,
  device_id   text not null check (char_length(device_id) <= 64),
  received_at timestamptz not null default now(),
  primary key (user_id, task_id, valid_from)
);

-- ---------- Tage ----------

create table public.days (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day          date not null,
  counts       jsonb not null default '{}' check (private.is_count_map(counts)),
  appointments jsonb not null default '{}' check (private.is_count_map(appointments)),
  clients      integer not null default 0 check (clients >= 0),
  partners     integer not null default 0 check (partners >= 0),
  revenue      numeric(14, 2) not null default 0 check (revenue >= 0),
  rest         boolean not null default false,
  -- Tagesnotiz, verschlüsselt wie die Kontakte. Ohne Notiz sind alle drei leer.
  note_key_id  uuid,
  note_iv      text check (private.is_iv(note_iv)),
  note_ct      text check (private.is_ciphertext(note_ct, 120000)),
  deleted      boolean not null default false,
  updated_at   timestamptz not null,
  device_id    text not null check (char_length(device_id) <= 64),
  received_at  timestamptz not null default now(),
  primary key (user_id, day),
  constraint days_notiz check (
    (note_key_id is null and note_iv is null and note_ct is null)
    or (note_key_id is not null and note_iv is not null and note_ct is not null)
  )
);

-- ---------- Kontakte, nur verschlüsselt (Weg B) ----------

create table public.contacts (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  -- Mit welchem Datenschlüssel verschlüsselt wurde (siehe key_vault).
  key_id      uuid not null,
  -- AES-GCM: 12 Byte Startwert und Chiffrat, beides Base64.
  iv          text check (private.is_iv(iv)),
  ciphertext  text check (private.is_ciphertext(ciphertext, 200000)),
  deleted     boolean not null default false,
  updated_at  timestamptz not null,
  device_id   text not null check (char_length(device_id) <= 64),
  received_at timestamptz not null default now(),
  primary key (user_id, id),
  -- Ein Grabstein trägt keinen Inhalt mehr, ein lebender Kontakt immer.
  constraint contacts_inhalt check (
    (deleted and iv is null and ciphertext is null)
    or (not deleted and iv is not null and ciphertext is not null)
  )
);

-- ---------- Schlüsselablage für Weg B ----------
-- Enthält den Datenschlüssel nur verpackt: einmal mit dem Tresor-Passwort,
-- einmal mit dem Wiederherstellungsschlüssel. Ohne eins von beiden ist er wertlos.

create table public.key_vault (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key_id      uuid not null,
  vault       jsonb not null check (jsonb_typeof(vault) = 'object' and vault ->> 'keyId' = key_id::text),
  updated_at  timestamptz not null,
  device_id   text not null check (char_length(device_id) <= 64),
  received_at timestamptz not null default now()
);

-- ---------- Ziele und Rückblicke ----------

create table public.goals (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- "2026-12" für einen Monat, "2026" für ein Jahr.
  period       text not null check (period ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$'),
  appointments integer not null default 0 check (appointments >= 0),
  clients      integer not null default 0 check (clients >= 0),
  partners     integer not null default 0 check (partners >= 0),
  revenue      numeric(14, 2) not null default 0 check (revenue >= 0),
  updated_at   timestamptz not null,
  device_id    text not null check (char_length(device_id) <= 64),
  received_at  timestamptz not null default now(),
  primary key (user_id, period)
);

-- Wochen- und Monatsrückblicke, verschlüsselt wie die Kontakte.
create table public.reflections (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- "2026-W49" für eine Woche, "M2026-12" für einen Monat.
  period      text not null check (period ~ '^([0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3])|M[0-9]{4}-(0[1-9]|1[0-2]))$'),
  key_id      uuid not null,
  iv          text check (private.is_iv(iv)),
  ciphertext  text check (private.is_ciphertext(ciphertext, 120000)),
  deleted     boolean not null default false,
  updated_at  timestamptz not null,
  device_id   text not null check (char_length(device_id) <= 64),
  received_at timestamptz not null default now(),
  primary key (user_id, period),
  constraint reflections_inhalt check (
    (deleted and iv is null and ciphertext is null)
    or (not deleted and iv is not null and ciphertext is not null)
  )
);

-- ---------- Abgleich: Stempel, Reihenfolge, Lesezeiger ----------

create trigger keep_key before update on public.key_vault
  for each row execute function private.keep_key();

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'task_versions', 'days', 'contacts', 'key_vault', 'goals', 'reflections'] loop
    execute format(
      'create trigger sync_guard before insert or update on public.%I for each row execute function private.sync_guard()', t);
    execute format('create index %I on public.%I (user_id, received_at)', t || '_received', t);
  end loop;
end;
$$;

-- ---------- Rechte ----------
-- Supabase gibt neue Tabellen standardmäßig allen API-Rollen frei. Hier wird
-- auf das Nötige zurückgeschnitten: anon nichts, authenticated lesen, anlegen,
-- ändern (kein Löschen, dafür gibt es Grabsteine), subscriptions nur lesen.

revoke all on table
  public.profiles, public.subscriptions, public.task_versions, public.days,
  public.contacts, public.key_vault, public.goals, public.reflections
from anon, authenticated;

grant select, insert, update on table
  public.profiles, public.task_versions, public.days,
  public.contacts, public.key_vault, public.goals, public.reflections
to authenticated;

grant select on table public.subscriptions to authenticated;

-- ---------- Row Level Security ----------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'subscriptions', 'task_versions', 'days', 'contacts', 'key_vault', 'goals', 'reflections'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || ': eigene Zeilen lesen', t);
  end loop;

  -- subscriptions bekommt bewusst keine Policy zum Schreiben.
  foreach t in array array['profiles', 'task_versions', 'days', 'contacts', 'key_vault', 'goals', 'reflections'] loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || ': eigene Zeilen anlegen', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || ': eigene Zeilen ändern', t);
  end loop;
end;
$$;

-- ---------- Neues Konto: Profil und Gratis-Tarif anlegen ----------

create or replace function private.on_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end;
$$;

revoke all on function private.on_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.on_new_user();
