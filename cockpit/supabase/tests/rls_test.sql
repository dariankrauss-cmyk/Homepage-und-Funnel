-- Prüft Zugriffsregeln und Abgleichsregeln der Migrationen.
-- Jeder Fehlschlag bricht mit einer Meldung ab (psql mit ON_ERROR_STOP).
\set ON_ERROR_STOP on
\set A '00000000-0000-4000-8000-00000000000a'
\set B '00000000-0000-4000-8000-00000000000b'
\set K1 '11111111-1111-4111-8111-111111111111'
\set K2 '22222222-2222-4222-8222-222222222222'

-- Zwei Konten. Der Trigger legt Profil und Gratis-Tarif an.
insert into auth.users (id, email) values (:'A', 'a@example.test'), (:'B', 'b@example.test');
do $$ begin
  assert (select count(*) from public.profiles) = 2, 'je Konto ein Profil';
  assert (select count(*) from public.subscriptions where tier = 'gratis') = 2, 'je Konto der Gratis-Tarif';
end $$;

-- ===== Person A =====
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false) \gset

insert into public.days (day, counts, appointments, revenue, note_key_id, note_iv, note_ct, updated_at, device_id)
values ('2026-12-06', '{"online": 3, "calls": 1}', '{"online": 1}', 1200,
        :'K1', 'BBBBBBBBBBBBBBBB', 'UvxjrWRJKqM=', '2026-12-06T10:00:00Z', 'gerät-a');

do $$ begin
  assert (select count(*) from public.days) = 1, 'A sieht den eigenen Tag';
  assert (select user_id from public.days) = auth.uid(), 'user_id kommt aus der Anmeldung';
end $$;

-- A darf nicht für B schreiben.
do $$ begin
  begin
    insert into public.days (user_id, day, updated_at, device_id)
    values ('00000000-0000-4000-8000-00000000000b', '2026-12-06', now(), 'gerät-a');
    raise exception 'FEHLER: A konnte eine Zeile für B anlegen';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Der neueste Stand gewinnt: älter und gleich alt ändern nichts, neuer schon.
insert into public.days (day, counts, updated_at, device_id)
values ('2026-12-06', '{"online": 1}', '2026-12-06T09:00:00Z', 'gerät-b')
on conflict (user_id, day) do update set counts = excluded.counts, updated_at = excluded.updated_at, device_id = excluded.device_id;
insert into public.days (day, counts, updated_at, device_id)
values ('2026-12-06', '{"online": 2}', '2026-12-06T10:00:00Z', 'gerät-b')
on conflict (user_id, day) do update set counts = excluded.counts, updated_at = excluded.updated_at, device_id = excluded.device_id;
do $$ begin
  assert (select counts ->> 'online' from public.days) = '3', 'ein älterer oder gleich alter Stand überschreibt nichts';
end $$;
insert into public.days (day, counts, updated_at, device_id)
values ('2026-12-06', '{"online": 5}', '2026-12-06T11:00:00Z', 'gerät-b')
on conflict (user_id, day) do update set counts = excluded.counts, updated_at = excluded.updated_at, device_id = excluded.device_id;
do $$ begin
  assert (select counts ->> 'online' from public.days) = '5', 'ein neuerer Stand gewinnt';
  assert (select device_id from public.days) = 'gerät-b', 'das schreibende Gerät wird vermerkt';
end $$;

-- Eine vorgehende Uhr wird gekappt, received_at lässt sich nicht fälschen.
insert into public.days (day, updated_at, device_id, received_at)
values ('2026-12-07', now() + interval '1 year', 'gerät-a', '2000-01-01');
do $$ begin
  assert (select updated_at from public.days where day = '2026-12-07') <= now() + interval '3 minutes',
    'Zeiten aus der Zukunft werden gekappt';
  assert (select received_at from public.days where day = '2026-12-07') > now() - interval '1 minute',
    'received_at setzt der Server';
end $$;

-- Zählerstände sind ganze Zahlen ab 0.
do $$
declare
  bad jsonb;
begin
  foreach bad in array array['{"online": -1}', '{"online": 1.5}', '{"online": "drei"}', '[1, 2]']::jsonb[] loop
    begin
      insert into public.days (day, counts, updated_at, device_id) values ('2026-12-08', bad, now(), 'gerät-a');
      raise exception 'FEHLER: ungültige Zähler angenommen: %', bad;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- Tagesnotizen nur als Chiffrat, und nur vollständig.
do $$ begin
  begin
    insert into public.days (day, note_key_id, note_iv, note_ct, updated_at, device_id)
    values ('2026-12-09', '11111111-1111-4111-8111-111111111111', 'Rückruf Montag', 'bei Erika', now(), 'gerät-a');
    raise exception 'FEHLER: Tagesnotiz im Klartext angenommen';
  exception when check_violation then null;
  end;
  begin
    insert into public.days (day, note_iv, note_ct, updated_at, device_id)
    values ('2026-12-09', 'BBBBBBBBBBBBBBBB', 'UvxjrWRJKqM=', now(), 'gerät-a');
    raise exception 'FEHLER: Tagesnotiz ohne Schlüsselkennung angenommen';
  exception when check_violation then null;
  end;
end $$;

-- Löschen ist für Nutzer nicht vorgesehen, nur Grabsteine.
do $$ begin
  begin
    delete from public.days;
    raise exception 'FEHLER: A konnte hart löschen';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Tarif: lesen ja, ändern nein.
do $$ begin
  assert (select tier from public.subscriptions) = 'gratis', 'A sieht den eigenen Tarif';
  assert (select count(*) from public.subscriptions) = 1, 'A sieht nur den eigenen Tarif';
  begin
    update public.subscriptions set tier = 'premium';
    raise exception 'FEHLER: A konnte den eigenen Tarif ändern';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Kontakte nur als Chiffrat, Grabsteine ohne Inhalt.
insert into public.key_vault (key_id, vault, updated_at, device_id)
values (:'K1', jsonb_build_object('v', 1, 'keyId', :'K1'), '2026-12-06T10:00:00Z', 'gerät-a');
insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
values ('c1', :'K1', 'AAAAAAAAAAAAAAAA', 'q83vEjRWeJA=', '2026-12-06T10:00:00Z', 'gerät-a');
do $$ begin
  begin
    insert into public.contacts (id, key_id, iv, ciphertext, updated_at, device_id)
    values ('c2', '11111111-1111-4111-8111-111111111111', 'Max Mustermann', 'Tel 0170', now(), 'gerät-a');
    raise exception 'FEHLER: Klartext statt Chiffrat angenommen';
  exception when check_violation then null;
  end;
  begin
    insert into public.contacts (id, key_id, updated_at, device_id)
    values ('c3', '11111111-1111-4111-8111-111111111111', now(), 'gerät-a');
    raise exception 'FEHLER: lebender Kontakt ohne Inhalt angenommen';
  exception when check_violation then null;
  end;
end $$;
update public.contacts set deleted = true, iv = null, ciphertext = null, updated_at = '2026-12-06T12:00:00Z' where id = 'c1';
do $$ begin
  assert (select deleted and ciphertext is null from public.contacts where id = 'c1'), 'Grabstein ohne Inhalt';
end $$;

-- Der Datenschlüssel lässt sich neu verpacken, aber nicht austauschen.
update public.key_vault set vault = vault || '{"salt": "neu"}', updated_at = '2026-12-06T11:00:00Z';
do $$ begin
  assert (select vault ->> 'salt' from public.key_vault) = 'neu', 'neu verpacken geht';
  begin
    update public.key_vault
    set key_id = '22222222-2222-4222-8222-222222222222',
        vault = jsonb_build_object('v', 1, 'keyId', '22222222-2222-4222-8222-222222222222'),
        updated_at = '2026-12-06T13:00:00Z';
    raise exception 'FEHLER: Datenschlüssel ausgetauscht';
  exception when check_violation then null;
  end;
end $$;

-- Ziele für Monat und Jahr, Rückblicke nur als Chiffrat, Aufgaben: eigene Zeilen gehen.
insert into public.goals (period, appointments, updated_at, device_id)
values ('2026-12', 20, now(), 'gerät-a'), ('2026', 200, now(), 'gerät-a');
insert into public.reflections (period, key_id, iv, ciphertext, updated_at, device_id)
values ('2026-W49', :'K1', 'CCCCCCCCCCCCCCCC', 'R3V0ZSBXb2NoZQ==', now(), 'gerät-a'),
       ('M2026-12', :'K1', 'DDDDDDDDDDDDDDDD', 'TW9uYXQ=', now(), 'gerät-a');
do $$ begin
  begin
    insert into public.goals (period, updated_at, device_id) values ('Dezember', now(), 'gerät-a');
    raise exception 'FEHLER: Ziel mit unbekanntem Zeitraum angenommen';
  exception when check_violation then null;
  end;
  begin
    insert into public.reflections (period, key_id, iv, ciphertext, updated_at, device_id)
    values ('2026-W50', '11111111-1111-4111-8111-111111111111', 'Gute Woche', 'viel geschafft', now(), 'gerät-a');
    raise exception 'FEHLER: Rückblick im Klartext angenommen';
  exception when check_violation then null;
  end;
  begin
    insert into public.reflections (period, key_id, iv, ciphertext, updated_at, device_id)
    values ('2026-W54', '11111111-1111-4111-8111-111111111111', 'CCCCCCCCCCCCCCCC', 'eA==', now(), 'gerät-a');
    raise exception 'FEHLER: Rückblick für eine Woche 54 angenommen';
  exception when check_violation then null;
  end;
end $$;
update public.reflections set deleted = true, iv = null, ciphertext = null, updated_at = now() + interval '1 second'
where period = 'M2026-12';
do $$ begin
  assert (select deleted and ciphertext is null from public.reflections where period = 'M2026-12'), 'Grabstein für einen Rückblick';
end $$;
insert into public.task_versions (task_id, valid_from, position, name, kind, target, category, area, weight, updated_at, device_id)
values ('online', '1900-01-01', 0, 'Online-Akquise', 'count', 10, 'business', 'input', 2, now(), 'gerät-a'),
       ('online', '2026-12-06', 0, 'Online-Akquise', 'count', 5, 'business', 'input', 2, now(), 'gerät-a');
do $$ begin
  assert (select count(*) from public.task_versions where task_id = 'online') = 2, 'zwei Fassungen derselben Aufgabe';
end $$;

-- ===== Person B =====
select set_config('request.jwt.claim.sub', :'B', false) \gset
do $$ begin
  assert (select count(*) from public.days) = 0, 'B sieht keine Tage von A';
  assert (select count(*) from public.contacts) = 0, 'B sieht keine Kontakte von A';
  assert (select count(*) from public.key_vault) = 0, 'B sieht den Tresor von A nicht';
  assert (select count(*) from public.goals) + (select count(*) from public.reflections) + (select count(*) from public.task_versions) = 0,
    'B sieht keine Ziele, Reflexionen oder Aufgaben von A';
  assert (select count(*) from public.profiles) = 1, 'B sieht nur das eigene Profil';
end $$;
update public.days set note_ct = 'AAAA', updated_at = now() where true;
update public.profiles set display_name = 'B', updated_at = now() where user_id = '00000000-0000-4000-8000-00000000000a';

-- ===== nicht angemeldet =====
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false) \gset
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'subscriptions', 'task_versions', 'days', 'contacts', 'key_vault', 'goals', 'reflections'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      raise exception 'FEHLER: anon kann % lesen', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

-- ===== Server (Stripe-Webhook) =====
reset role;
set role service_role;
update public.subscriptions set tier = 'plus' where user_id = :'A';

-- ===== Nachkontrolle als Superuser =====
reset role;
do $$ begin
  assert (select note_ct from public.days where day = '2026-12-06') = 'UvxjrWRJKqM=', 'B konnte den Tag von A nicht ändern';
  assert (select display_name from public.profiles where user_id = '00000000-0000-4000-8000-00000000000a') is null,
    'B konnte das Profil von A nicht ändern';
  assert (select tier from public.subscriptions where user_id = '00000000-0000-4000-8000-00000000000a') = 'plus',
    'der Server kann den Tarif setzen';
  assert (select relrowsecurity from pg_class where oid = 'public.days'::regclass), 'RLS ist an';
end $$;

-- Konto löschen entfernt alles.
delete from auth.users where id = :'A';
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['profiles', 'subscriptions', 'task_versions', 'days', 'contacts', 'key_vault', 'goals', 'reflections'] loop
    execute format('select count(*) from public.%I where user_id = %L', t, '00000000-0000-4000-8000-00000000000a') into n;
    assert n = 0, format('nach dem Löschen des Kontos bleibt nichts in %s', t);
  end loop;
end $$;

-- Jede Tabelle in public hat RLS (auch künftige: dieser Test schlägt dann an).
do $$ begin
  assert not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  ), 'eine Tabelle in public hat keine Row Level Security';
end $$;

\echo 'Alle RLS- und Abgleichstests bestanden.'
