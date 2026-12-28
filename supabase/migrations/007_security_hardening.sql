-- ================================================================
-- Mini CTF Platform — Open-Source Security Hardening
-- Migration: 007_security_hardening.sql
-- ================================================================
-- NOTE: Before running on an existing production database, check for
-- duplicate correct submissions:
--   SELECT challenge_id, player_id, count(*)
--   FROM submissions
--   WHERE is_correct = true
--   GROUP BY challenge_id, player_id
--   HAVING count(*) > 1;
-- Deduplicate any existing rows before creating idx_submissions_unique_solve.
-- ================================================================

-- 1. Restrict public.challenges_public view to active/closed events only
--    (Previously exposed challenges from draft/paused events to anon key holders.)
--    Note: View intentionally executes with owner privileges so anon can read
--    only safe public columns without direct SELECT on challenges/challenge_files.
create or replace view public.challenges_public as
  select
    c.id,
    c.event_id,
    c.category_id,
    cat.name as category_name,
    c.title,
    c.description,
    c.points,
    c.difficulty,
    c.visible,
    c.max_attempts,
    c.created_at,
    coalesce(
      json_agg(
        json_build_object(
          'id', cf.id,
          'file_type', cf.file_type,
          'label', cf.label,
          'external_url', cf.external_url
        )
      ) filter (where cf.id is not null),
      '[]'
    ) as files
  from challenges c
  inner join events e on e.id = c.event_id
  left join categories cat on cat.id = c.category_id
  left join challenge_files cf on cf.challenge_id = c.id
  where c.visible = true
    and e.status in ('active', 'closed')
  group by c.id, cat.name;

grant select on public.challenges_public to anon;

-- 2. Respect scoreboard_frozen_at in scoreboard_cache RLS policy
--    Prevents direct PostgREST/Realtime reads from leaking post-freeze updates.
drop policy if exists "Scoreboard readable by anyone" on scoreboard_cache;
create policy "Scoreboard readable by anyone"
  on scoreboard_cache for select
  using (
    exists (
      select 1 from events e
      where e.id = scoreboard_cache.event_id
        and e.scoreboard_visible = true
        and e.status in ('active', 'closed')
        and (
          e.scoreboard_frozen_at is null
          or scoreboard_cache.updated_at <= e.scoreboard_frozen_at
        )
    )
  );

-- 3. Stop exposing individual player_id voting records via anon key
drop policy if exists "Players can read their own reactions" on challenge_reactions;
revoke all on challenge_reactions from anon;

-- 4. Defense-in-depth: revoke direct anon access on remaining server-only tables
revoke all on players from anon;
revoke all on events from anon;
revoke all on challenges from anon;
revoke all on challenge_files from anon;
revoke all on support_tickets from anon;
revoke all on ticket_replies from anon;

-- 5. Prevent duplicate correct submissions under concurrent requests
create unique index if not exists idx_submissions_unique_solve
  on submissions (challenge_id, player_id)
  where is_correct = true;
