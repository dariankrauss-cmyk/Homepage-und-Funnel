-- Prüft Migration 0002: Tarifgrenzen, Abo-Status, Freischaltungen, offene
-- Beta, Rechte auf Verwaltungstabellen, unveränderliches Protokoll,
-- einmalige Stripe-Ereignisse und die Team-Vorbereitung.
\set ON_ERROR_STOP on
\set C '00000000-0000-4000-8000-00000000000c'
\set D '00000000-0000-4000-8000-00000000000d'
\set K1 '11111111-1111-4111-8111-111111111111'

reset role;
insert into auth.users (id, email) values (:'C', 'c@example.test'), (:'D', 'd@example.test');

do $$ begin
  assert (select plan from public.subscriptions where user_id = '00000000-0000-4000-8000-00000000000c') = 'free', 'neues Konto: FREE';
  assert (select status from public.subscriptions where user_id = '00000000-0000-4000-8000-00000000000c') = 'none', 'neues Konto: kein Abo';
  assert private.effective_plan('00000000-0000-4000-8000-00000000000c') = 'free', 'wirksamer Tarif: FREE';
  assert private.plan_limit('00000000-0000-4000-8000-00000000000c', 'contacts') = 30, 'FREE: 30 Kontakte';
  assert private.plan_limit('00000000-0000-4000-8000-00000000000c', 'tasks') = 10, 'FREE: 10 Aufgaben';
end $$;

-- ===== Kontakte: Grenze beim Anlegen =====
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset

insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
select 'k' || n, :'K1', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', '2026-12-06T10:00:00Z', 'gerät-c'
from generate_series(1, 30) n;

do $$ begin
  assert (select count(*) from public.contacts) = 30, 'FREE: 30 Kontakte gehen';
  begin
    insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
    values ('k31', '11111111-1111-4111-8111-111111111111', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', now(), 'gerät-c');
    raise exception 'FEHLER: 31. Kontakt in FREE angelegt';
  exception when raise_exception then
    null;
  end;
  -- Ändern geht immer.
  update public.contacts set ciphertext = 'UvxjrWRJKqM=', updated_at = '2026-12-06T11:00:00Z' where id = 'k1';
  assert (select ciphertext from public.contacts where id = 'k1') = 'UvxjrWRJKqM=', 'bestehender Kontakt bleibt änderbar';
end $$;

-- Ein gelöschter Kontakt (Grabstein) gibt den Platz frei.
update public.contacts set deleted = true, iv = null, ciphertext = null, updated_at = '2026-12-06T12:00:00Z' where id = 'k30';
insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
values ('k31', :'K1', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', now(), 'gerät-c');

-- ===== Upgrade, Downgrade und Abo-Status (schreibt nur der Server) =====
reset role;
set role service_role;
update public.subscriptions set plan = 'plus', status = 'active', current_period_end = now() + interval '20 days'
where user_id = :'C';

set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset
insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
select 'p' || n, :'K1', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', now(), 'gerät-c' from generate_series(1, 10) n;
do $$ begin
  assert (select count(*) from public.contacts where not deleted) = 40, 'PLUS: mehr als 30 Kontakte';
end $$;

-- Downgrade: Daten bleiben, Neuanlage ruht.
reset role;
set role service_role;
update public.subscriptions set plan = 'free' where user_id = :'C';
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset
do $$ begin
  assert (select count(*) from public.contacts where not deleted) = 40, 'nach dem Downgrade ist nichts gelöscht';
  update public.contacts set ciphertext = 'q83vEjRWeJA=', updated_at = now() where id = 'p1';
  begin
    insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
    values ('neu', '11111111-1111-4111-8111-111111111111', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', now(), 'gerät-c');
    raise exception 'FEHLER: Neuanlage über der Grenze nach dem Downgrade';
  exception when raise_exception then
    null;
  end;
end $$;

reset role;
do $$
declare
  c uuid := '00000000-0000-4000-8000-00000000000c';
begin
  -- Zahlung fehlgeschlagen: sieben Tage Kulanz ab Periodenende.
  update public.subscriptions set plan = 'plus', status = 'past_due', current_period_end = now() - interval '3 days' where user_id = c;
  assert private.effective_plan(c) = 'plus', 'past_due in der Kulanzzeit: PLUS bleibt';
  update public.subscriptions set current_period_end = now() - interval '8 days' where user_id = c;
  assert private.effective_plan(c) = 'free', 'past_due nach der Kulanzzeit: FREE';
  -- Gekündigt: bis Periodenende frei, danach FREE.
  update public.subscriptions set status = 'canceled', current_period_end = now() + interval '5 days' where user_id = c;
  assert private.effective_plan(c) = 'plus', 'gekündigt bis Periodenende: PLUS';
  update public.subscriptions set current_period_end = now() - interval '1 day' where user_id = c;
  assert private.effective_plan(c) = 'free', 'gekündigt nach Periodenende: FREE';
  update public.subscriptions set status = 'unpaid' where user_id = c;
  assert private.effective_plan(c) = 'free', 'unbezahlt: FREE';

  -- Freischaltung durch den Admin: befristet und abgelaufen.
  insert into public.grants (user_id, plan, until, reason) values (c, 'premium', now() + interval '30 days', 'Beta-Zugang');
  assert private.effective_plan(c) = 'premium', 'Freischaltung hebt auf PREMIUM';
  assert private.plan_limit(c, 'contacts') is null, 'PREMIUM: unbegrenzt';
  update public.grants set until = now() - interval '1 second' where user_id = c;
  assert private.effective_plan(c) = 'free', 'abgelaufene Freischaltung zählt nicht';

  -- Offene Beta für alle.
  update public.app_settings set beta_all = true;
  assert private.effective_plan(c) = 'premium', 'offene Beta: PREMIUM';
  update public.app_settings set beta_all = false;
  assert private.effective_plan(c) = 'free', 'Beta aus: wieder FREE';

  -- Freischaltung ohne Tarif und ohne Funktion ist sinnlos.
  begin
    insert into public.grants (user_id, reason) values (c, 'leer');
    raise exception 'FEHLER: leere Freischaltung angenommen';
  exception when check_violation then null;
  end;
end $$;

-- ===== Aufgaben: Grenze für aktive Aufgaben =====
set role authenticated;
select set_config('request.jwt.claim.sub', :'D', false) \gset
insert into public.task_versions (task_id, valid_from, position, name, kind, target, category, area, weight, updated_at, device_id)
select 't' || n, '1900-01-01', n, 'Aufgabe ' || n, 'count', 5, 'business', 'input', 1, now(), 'gerät-d'
from generate_series(1, 10) n;
do $$ begin
  begin
    insert into public.task_versions (task_id, valid_from, position, name, kind, target, category, area, weight, updated_at, device_id)
    values ('t11', '1900-01-01', 11, 'Aufgabe 11', 'count', 5, 'business', 'input', 1, now(), 'gerät-d');
    raise exception 'FEHLER: 11. Aufgabe in FREE angelegt';
  exception when raise_exception then null;
  end;
end $$;
-- Neue Fassung einer bestehenden Aufgabe geht immer; Archivieren gibt Platz frei.
insert into public.task_versions (task_id, valid_from, position, name, kind, target, category, area, weight, archived, updated_at, device_id)
values ('t1', '2026-12-06', 1, 'Aufgabe 1', 'count', 5, 'business', 'input', 1, true, now(), 'gerät-d');
insert into public.task_versions (task_id, valid_from, position, name, kind, target, category, area, weight, updated_at, device_id)
values ('t11', '2026-12-06', 11, 'Aufgabe 11', 'count', 5, 'business', 'input', 1, now(), 'gerät-d');

-- ===== Rechte: Nutzer sehen nur Eigenes, Verwaltung gar nicht =====
reset role;
insert into public.grants (user_id, plan, reason) values (:'D', 'plus', 'Kulanz');
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset
do $$
declare
  t text;
begin
  assert (select count(*) from public.grants) = 1, 'C sieht nur die eigene Freischaltung';
  assert (select count(*) from public.plan_limits) = 5, 'Tarifgrenzen sind lesbar';
  begin
    insert into public.grants (user_id, plan, reason) values (auth.uid(), 'premium', 'selbst');
    raise exception 'FEHLER: C konnte sich selbst freischalten';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.plan_limits set contacts = 100000 where plan = 'free';
    raise exception 'FEHLER: C konnte Grenzen ändern';
  exception when insufficient_privilege then null;
  end;
  foreach t in array array['feature_flags', 'app_settings', 'admins', 'admin_audit_log', 'stripe_events'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      raise exception 'FEHLER: angemeldete Nutzer können % lesen', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

reset role;
set role anon;
do $$
declare
  t text;
begin
  foreach t in array array['plan_limits', 'grants', 'feature_overrides', 'feature_flags', 'app_settings', 'admins',
                           'admin_audit_log', 'stripe_events', 'teams', 'team_members'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      raise exception 'FEHLER: anon kann % lesen', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

-- ===== Protokoll: nur anhängen, auch für den Server =====
reset role;
set role service_role;
insert into public.admin_audit_log (actor, actor_email, action, target, detail)
values (:'D', 'd@example.test', 'grant.add', :'C', '{"plan": "premium"}');
do $$ begin
  begin
    update public.admin_audit_log set action = 'verwischt';
    raise exception 'FEHLER: Protokoll ließ sich ändern';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.admin_audit_log;
    raise exception 'FEHLER: Protokoll ließ sich löschen';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  -- Selbst der Eigentümer scheitert am Trigger.
  begin
    delete from public.admin_audit_log;
    raise exception 'FEHLER: Protokoll ließ sich als Eigentümer löschen';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.admin_audit_log) = 1, 'Protokolleintrag bleibt';
end $$;

-- ===== Stripe-Ereignisse genau einmal =====
set role service_role;
insert into public.stripe_events (id, type) values ('evt_123', 'customer.subscription.updated');
do $$ begin
  begin
    insert into public.stripe_events (id, type) values ('evt_123', 'customer.subscription.updated');
    raise exception 'FEHLER: doppeltes Stripe-Ereignis angenommen';
  exception when unique_violation then null;
  end;
end $$;

-- ===== Teams: nur Mitglieder sehen ihr Team =====
reset role;
insert into public.teams (id, name, owner_id) values ('33333333-3333-4333-8333-333333333333', 'Team C', :'C');
insert into public.team_members (team_id, user_id, role) values ('33333333-3333-4333-8333-333333333333', :'C', 'owner');
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset
do $$ begin
  assert (select count(*) from public.teams) = 1, 'C sieht das eigene Team';
  assert (select share_stats from public.team_members) = false, 'Zahlen teilen ist aus, bis das Mitglied zustimmt';
end $$;
select set_config('request.jwt.claim.sub', :'D', false) \gset
do $$ begin
  assert (select count(*) from public.teams) = 0, 'D sieht fremde Teams nicht';
  assert (select count(*) from public.team_members) = 0, 'D sieht fremde Mitglieder nicht';
end $$;

-- ===== Verwaltung: Konten suchen und zählen, nur für den Server =====
reset role;
update auth.users set created_at = now() - interval '40 days' where id = :'D';
set role service_role;
do $$ begin
  -- Der Server darf beide Funktionen aufrufen.
  perform public.admin_find_users('', 50);
  perform public.admin_account_counts();
end $$;
reset role;
do $$
declare
  r record;
begin
  assert (select count(*) from public.admin_find_users('', 200)) = (select count(*) from auth.users), 'leere Suche: alle Konten';
  select * into r from public.admin_find_users('C@EXAMPLE', 50);
  assert r.id = '00000000-0000-4000-8000-00000000000c' and r.email = 'c@example.test', 'Suche nach E-Mail, ohne Groß- und Kleinschreibung';
  assert r.plan = 'premium' or r.plan = 'free' or r.plan = 'plus', 'Tarif aus dem Abo';
  assert (select count(*) from public.admin_find_users('00000000-0000-4000-8000-00000000000d', 50)) = 1, 'Suche nach Konto-ID';
  -- % und _ sind keine Platzhalter.
  assert (select count(*) from public.admin_find_users('%', 50)) = 0, '% sucht wörtlich';
  assert (select count(*) from public.admin_find_users('_', 50)) = 0, '_ sucht wörtlich';
  assert (select count(*) from public.admin_find_users('', 1)) = 1, 'Höchstzahl gilt';
  assert (select accounts from public.admin_account_counts()) = (select count(*) from auth.users), 'alle Konten gezählt';
  assert (select new30 from public.admin_account_counts())
    = (select count(*) from auth.users where created_at > now() - interval '30 days'), 'neue Konten der letzten 30 Tage';
  assert (select new30 from public.admin_account_counts()) < (select accounts from public.admin_account_counts()), 'D ist älter als 30 Tage';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false) \gset
do $$ begin
  begin
    perform public.admin_find_users('', 50);
    raise exception 'FEHLER: angemeldeter Nutzer durfte Konten suchen';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_account_counts();
    raise exception 'FEHLER: angemeldeter Nutzer durfte Konten zählen';
  exception when insufficient_privilege then null;
  end;
end $$;
set role anon;
do $$ begin
  begin
    perform public.admin_find_users('', 50);
    raise exception 'FEHLER: anonym durfte Konten suchen';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== Konto löschen: Freischaltungen weg, Protokoll bleibt =====
reset role;
delete from auth.users where id = :'C';
do $$ begin
  assert (select count(*) from public.grants where user_id = '00000000-0000-4000-8000-00000000000c') = 0, 'Freischaltungen gelöscht';
  assert (select count(*) from public.teams where owner_id = '00000000-0000-4000-8000-00000000000c') = 0, 'eigenes Team gelöscht';
  assert (select count(*) from public.admin_audit_log) = 1, 'das Protokoll überlebt gelöschte Konten';
end $$;

\echo 'Alle Tarif-, Rechte- und Verwaltungstests bestanden.'
