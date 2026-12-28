-- ================================================================
-- Mini CTF Platform — Add 'paused' status to events
-- Migration: 004_event_paused_status.sql
-- ================================================================

-- 1. Drop existing status check constraint on events
alter table events drop constraint if exists events_status_check;

-- 2. Re-add check constraint allowing 'draft', 'active', 'paused', 'closed'
alter table events add constraint events_status_check 
  check (status in ('draft', 'active', 'paused', 'closed'));
