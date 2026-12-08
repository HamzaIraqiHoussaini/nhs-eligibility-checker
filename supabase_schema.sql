-- ==============================================================================
-- CAS NHS CHAPTER PORTAL - COMPLETE DATABASE SCHEMA & SECURITY POLICIES
-- Execute this script in your Supabase Project's SQL Editor:
-- https://supabase.com/dashboard/project/ipnbekxtachtodskthqg/sql/new
-- ==============================================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- 1. Create Roles Enum
do $$ begin
  create type user_role as enum ('leadership', 'supervisor', 'member');
exception
  when duplicate_object then null;
end $$;

-- 2. Allowlist Table (Guards who can register)
create table if not exists public.allowlist (
  email text primary key,
  role user_role default 'member'::user_role not null,
  first_name text,
  last_name text,
  full_name text,
  added_by text default 'system',
  created_at timestamp with time zone default now()
);

-- Pre-seed foundational Super Admin account
insert into public.allowlist (email, role, full_name, added_by)
values ('hiraqihoussaini@cas.ac.ma', 'leadership', 'Hamza Iraqi Houssaini', 'system')
on conflict (email) do update set role = 'leadership';

-- 3. Profiles Table (Linked 1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text unique not null,
  full_name text not null,
  grade_level integer,
  role user_role default 'member'::user_role not null,
  is_on_probation boolean default false,
  probation_count integer default 0,
  probation_reason text check (probation_reason in ('grades', 'behavior', 'attendance', 'inactivity', null)),
  probation_notes text,
  probation_updated_at timestamp with time zone,
  is_restricted boolean default false,
  restricted_reason text,
  restricted_at timestamp with time zone,
  created_at timestamp with time zone default now()
);

-- 4. Semesters Table (Controls the 2-projects-per-semester limit)
create table if not exists public.semesters (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  start_date date not null,
  end_date date not null,
  is_active boolean default false,
  created_at timestamp with time zone default now()
);

-- Seed current academic semester
insert into public.semesters (name, start_date, end_date, is_active)
values ('Semester 2 (2024-2025)', current_date - interval '30 days', current_date + interval '120 days', true)
on conflict do nothing;

-- 5. Project Proposals Table (Official CAS Proposal Template + Two-Stage Approval)
create table if not exists public.project_proposals (
  id uuid default gen_random_uuid() primary key,
  semester_id uuid references public.semesters(id) on delete set null,
  creator_id uuid references public.profiles(id) on delete cascade not null,
  creator_name text not null,
  creator_email text not null,
  project_title text not null,
  leaders text not null,
  co_leader_emails text[] default '{}',
  advisor_name text not null,
  event_date date not null,
  location text not null,
  awards text,
  background text not null,
  objectives text[] default '{}',
  event_details text[] default '{}',
  costs text[] default '{}',
  needs_from_school text[] default '{}',
  volunteers_needed integer default 0,
  status text default 'pending_leadership' check (
    status in ('pending_leadership', 'rejected_leadership', 'pending_supervisor', 'rejected_supervisor', 'approved', 'completed')
  ),
  leadership_decision text,
  leadership_notes text,
  leadership_reviewer_id uuid references public.profiles(id),
  leadership_reviewed_at timestamp with time zone,
  supervisor_decision text,
  supervisor_notes text,
  supervisor_reviewer_id uuid references public.profiles(id),
  supervisor_reviewed_at timestamp with time zone,
  is_completed boolean default false,
  completed_notes text,
  completed_at timestamp with time zone,
  created_at timestamp with time zone default now()
);

-- 6. Project Volunteers Table (Tracks who volunteered where)
create table if not exists public.project_volunteers (
  id uuid default gen_random_uuid() primary key,
  project_id uuid references public.project_proposals(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  student_name text not null,
  student_email text not null,
  role_description text,
  attended boolean default true,
  created_at timestamp with time zone default now(),
  unique (project_id, user_id)
);

-- 7. Chapter Meetings & Attendance Tables
create table if not exists public.meetings (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  meeting_date date not null default current_date,
  agenda text,
  created_by uuid references public.profiles(id),
  created_at timestamp with time zone default now()
);

create table if not exists public.meeting_attendance (
  id uuid default gen_random_uuid() primary key,
  meeting_id uuid references public.meetings(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  status text not null check (status in ('present', 'absent', 'excused', 'tardy')),
  notes text,
  created_at timestamp with time zone default now(),
  unique (meeting_id, user_id)
);

-- ==============================================================================
-- AUTOMATED ATTENDANCE -> PROBATION -> DISMISSAL TRIGGER
-- Effective Absences = direct absences + floor(tardies / tardies_per_absence)
-- Threshold reached -> Automatic Probation
-- 2 Probations -> Automatic Dismissal & Restricted Account
-- ==============================================================================
create or replace function public.check_attendance_and_probation()
returns trigger as $$
declare
  v_user_id uuid := coalesce(NEW.user_id, OLD.user_id);
  v_absences integer;
  v_tardies integer;
  v_effective_absences integer;
  v_tardies_per_absence integer := 3;
  v_absences_for_probation integer := 2;
  v_current_probation_count integer;
  v_is_on_probation boolean;
  v_probation_reason text;
begin
  -- Fetch active chapter rules thresholds
  select 
    coalesce(tardies_per_absence, 3),
    coalesce(absences_for_probation, 2)
  into v_tardies_per_absence, v_absences_for_probation
  from public.chapter_rules
  where id = 'current';

  if v_tardies_per_absence is null or v_tardies_per_absence <= 0 then
    v_tardies_per_absence := 3;
  end if;
  if v_absences_for_probation is null or v_absences_for_probation <= 0 then
    v_absences_for_probation := 2;
  end if;

  -- Count total unexcused absences and tardies for the student
  select count(*) into v_absences
  from public.meeting_attendance
  where user_id = v_user_id and status = 'absent';

  select count(*) into v_tardies
  from public.meeting_attendance
  where user_id = v_user_id and status = 'tardy';

  -- Calculate effective unexcused absences
  v_effective_absences := v_absences + floor(v_tardies / v_tardies_per_absence);

  -- Get current profile standing
  select is_on_probation, probation_count, probation_reason
  into v_is_on_probation, v_current_probation_count, v_probation_reason
  from public.profiles
  where id = v_user_id;

  -- Absences threshold reached: trigger probation if not already on probation
  if v_effective_absences >= v_absences_for_probation then
    update public.profiles
    set 
      is_on_probation = true,
      probation_count = coalesce(probation_count, 0) + 1,
      probation_reason = 'attendance',
      probation_notes = coalesce(probation_notes, '') || ' [Auto: Reached ' || v_effective_absences || ' unexcused meeting absences (' || v_absences || ' absences, ' || v_tardies || ' tardies; threshold: ' || v_absences_for_probation || ') on ' || current_date || ']',
      probation_updated_at = now()
    where id = v_user_id and (is_on_probation = false or probation_reason is null);
  elsif v_effective_absences < v_absences_for_probation and v_is_on_probation and v_probation_reason = 'attendance' then
    -- Restored below threshold: restore good standing
    update public.profiles
    set
      is_on_probation = false,
      probation_count = greatest(0, coalesce(probation_count, 1) - 1),
      probation_reason = null,
      probation_notes = null,
      probation_updated_at = now()
    where id = v_user_id;
  end if;

  -- 2 Probations rule: Trigger Dismissal and Account Restriction
  select probation_count into v_current_probation_count
  from public.profiles
  where id = v_user_id;

  if v_current_probation_count >= 2 then
    update public.profiles
    set 
      role = 'kicked_out',
      is_restricted = true,
      is_on_probation = true,
      restricted_reason = 'Dismissed from CAS NHS: Accumulated 2 probations. Account restricted.'
    where id = v_user_id;
  end if;

  return coalesce(NEW, OLD);
end;
$$ language plpgsql security definer;

drop trigger if exists tr_check_attendance on public.meeting_attendance;
create trigger tr_check_attendance
after insert or update or delete on public.meeting_attendance
for each row execute function public.check_attendance_and_probation();

-- ==============================================================================
-- AUTOMATED USER CREATION TRIGGER FROM AUTH.USERS
-- Checks allowlist, auto-assigns role, and creates public.profiles row
-- ==============================================================================
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_role user_role;
  v_name text;
begin
  -- Check allowlist
  select role, full_name into v_role, v_name
  from public.allowlist
  where lower(email) = lower(NEW.email);

  -- Fallback to member role if allowlisted without explicit role, or default
  if v_role is null then
    v_role := 'member'::user_role;
  end if;

  if v_name is null or v_name = '' then
    v_name := coalesce(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  end if;

  -- Insert profile
  insert into public.profiles (id, email, full_name, role)
  values (NEW.id, NEW.email, v_name, v_role)
  on conflict (id) do update set
    email = EXCLUDED.email,
    role = coalesce(v_role, profiles.role);

  return NEW;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
alter table public.allowlist enable row level security;
alter table public.profiles enable row level security;
alter table public.semesters enable row level security;
alter table public.project_proposals enable row level security;
alter table public.project_volunteers enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_attendance enable row level security;

-- Allowlist: readable by anyone (needed for signup verification), editable by leadership
create policy "Allowlist public read" on public.allowlist for select using (true);
create policy "Allowlist leadership manage" on public.allowlist for all using (
  exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role = 'leadership'
  )
);

-- Profiles: readable by all authenticated users; editable by owner or leadership
create policy "Profiles read all" on public.profiles for select using (true);
create policy "Profiles update owner or leadership" on public.profiles for update using (
  auth.uid() = id or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role = 'leadership'
  )
);

-- Semesters: readable by all, editable by leadership/supervisor
create policy "Semesters read all" on public.semesters for select using (true);
create policy "Semesters manage leadership" on public.semesters for all using (
  exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);

-- Project Proposals:
-- Members see approved projects and their own proposals; Leadership, Supervisors & Administrators see all
create policy "Proposals select" on public.project_proposals for select using (
  status in ('approved', 'completed')
  or creator_id = auth.uid()
  or auth.jwt()->>'email' = any(co_leader_emails)
  or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor', 'administrator')
  )
);

-- Active members (not restricted) can insert proposals
create policy "Proposals insert active members" on public.project_proposals for insert with check (
  creator_id = auth.uid() and not exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.is_restricted = true
  )
);

-- Creator, co-leader, or Leadership, Supervisor & Administrator can update proposals
create policy "Proposals update" on public.project_proposals for update using (
  creator_id = auth.uid()
  or lower(coalesce(creator_email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
  or exists (
    select 1 from unnest(coalesce(co_leader_emails, array[]::text[])) as e
    where lower(e) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
  or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor', 'administrator')
  )
);

-- Volunteers: readable by all, insertable by any active member or leadership/supervisor
create policy "Volunteers read all" on public.project_volunteers for select using (true);
create policy "Volunteers insert" on public.project_volunteers for insert with check (
  user_id = auth.uid() or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);
create policy "Volunteers update" on public.project_volunteers for update using (
  user_id = auth.uid() or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);
create policy "Volunteers delete" on public.project_volunteers for delete using (
  user_id = auth.uid() or exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);

-- Meetings & Attendance: readable by all authenticated; manageable by leadership & supervisor
create policy "Meetings read all" on public.meetings for select using (true);
create policy "Meetings manage" on public.meetings for all using (
  exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);

create policy "Attendance read all" on public.meeting_attendance for select using (true);
create policy "Attendance manage" on public.meeting_attendance for all using (
  exists (
    select 1 from public.profiles
    where profiles.id = auth.uid() and profiles.role in ('leadership', 'supervisor')
  )
);

-- ==============================================================================
-- 10. Provision Member Function (Used by AllowlistManager)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.provision_member(
  p_email text,
  p_full_name text,
  p_role text,
  p_password text,
  p_first_name text default null,
  p_last_name text default null
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller_email text;
  v_caller_role text;
  v_user_id uuid;
  v_clean_email text;
  v_clean_role public.user_role;
  v_existing_role text;
  v_encrypted_pw text;
  v_first_name text;
  v_last_name text;
  v_full_name text;
BEGIN
  v_caller_email := lower(auth.jwt() ->> 'email');

  -- Verify caller is leadership
  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'leadership' THEN
    RAISE EXCEPTION 'Forbidden: Only Leadership can provision or reset members.';
  END IF;

  v_clean_email := lower(trim(p_email));
  v_clean_role := p_role::public.user_role;

  -- Security check: Can only reset other leadership if caller is the superadmin
  SELECT role INTO v_existing_role FROM public.profiles WHERE lower(email) = v_clean_email;

  IF (v_existing_role = 'leadership' OR v_clean_role = 'leadership') AND v_clean_email <> v_caller_email THEN
    IF v_caller_email <> 'hiraqihoussaini@cas.ac.ma' AND v_clean_role = 'leadership' AND v_existing_role = 'leadership' THEN
      RAISE EXCEPTION 'Forbidden: Only the Chapter Superadmin (hiraqihoussaini@cas.ac.ma) can reset leadership credentials.';
    END IF;
  END IF;

  -- Determine names
  v_first_name := nullif(trim(p_first_name), '');
  v_last_name := nullif(trim(p_last_name), '');

  IF v_first_name IS NULL AND p_full_name IS NOT NULL THEN
    v_first_name := split_part(trim(p_full_name), ' ', 1);
    v_last_name := nullif(substr(trim(p_full_name), length(split_part(trim(p_full_name), ' ', 1)) + 2), '');
  END IF;

  v_full_name := trim(coalesce(v_first_name, '') || ' ' || coalesce(v_last_name, ''));
  IF v_full_name = '' THEN
    v_full_name := trim(coalesce(p_full_name, ''));
  END IF;

  -- 1. Insert/update allowlist
  INSERT INTO public.allowlist (email, first_name, last_name, full_name, role, added_by)
  VALUES (v_clean_email, v_first_name, v_last_name, v_full_name, v_clean_role, v_caller_email)
  ON CONFLICT (email) DO UPDATE
  SET first_name = EXCLUDED.first_name,
      last_name = EXCLUDED.last_name,
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role;

  -- Hash password using extensions.crypt and extensions.gen_salt
  v_encrypted_pw := extensions.crypt(p_password, extensions.gen_salt('bf'));

  -- 2. Check if user already exists in auth.users
  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = v_clean_email;

  IF v_user_id IS NOT NULL THEN
    UPDATE auth.users
    SET encrypted_password = v_encrypted_pw,
        raw_user_meta_data = jsonb_build_object('first_name', v_first_name, 'last_name', v_last_name, 'full_name', v_full_name, 'role', p_role, 'email_verified', true),
        confirmation_token = COALESCE(confirmation_token, ''),
        recovery_token = COALESCE(recovery_token, ''),
        email_change_token_new = COALESCE(email_change_token_new, ''),
        email_change = COALESCE(email_change, ''),
        email_change_token_current = COALESCE(email_change_token_current, ''),
        phone_change = COALESCE(phone_change, ''),
        phone_change_token = COALESCE(phone_change_token, ''),
        reauthentication_token = COALESCE(reauthentication_token, ''),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        updated_at = now()
    WHERE id = v_user_id;

    UPDATE public.profiles
    SET full_name = v_full_name,
        role = v_clean_role,
        grade_level = CASE WHEN v_clean_role IN ('supervisor', 'past_supervisor') THEN NULL ELSE COALESCE(public.profiles.grade_level, 11) END
    WHERE id = v_user_id;
  ELSE
    v_user_id := gen_random_uuid();
    INSERT INTO auth.users (
      id,
      instance_id,
      email,
      encrypted_password,
      email_confirmed_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change,
      email_change_token_current,
      phone_change,
      phone_change_token,
      reauthentication_token,
      raw_app_meta_data,
      raw_user_meta_data,
      role,
      aud,
      is_sso_user,
      is_anonymous,
      created_at,
      updated_at
    ) VALUES (
      v_user_id,
      '00000000-0000-0000-0000-000000000000'::uuid,
      v_clean_email,
      v_encrypted_pw,
      now(),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('first_name', v_first_name, 'last_name', v_last_name, 'full_name', v_full_name, 'role', p_role, 'email_verified', true),
      'authenticated',
      'authenticated',
      false,
      false,
      now(),
      now()
    );

    INSERT INTO public.profiles (id, email, full_name, role, grade_level)
    VALUES (v_user_id, v_clean_email, v_full_name, v_clean_role, CASE WHEN v_clean_role IN ('supervisor', 'past_supervisor') THEN NULL ELSE 11 END)
    ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        role = EXCLUDED.role,
        grade_level = CASE WHEN EXCLUDED.role IN ('supervisor', 'past_supervisor') THEN NULL ELSE COALESCE(public.profiles.grade_level, 11) END;
  END IF;

  -- 3. Ensure auth.identities record exists
  INSERT INTO auth.identities (
    id,
    provider_id,
    user_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id::text,
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_clean_email, 'email_verified', true, 'phone_verified', false),
    'email',
    now(),
    now(),
    now()
  )
  ON CONFLICT (provider, provider_id) DO UPDATE
  SET identity_data = EXCLUDED.identity_data,
      updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_user_id,
    'email', v_clean_email
  );
END;
$function$;

-- ============================================================================
-- 11. ANNUAL / YEARLY PROJECTS SCHEMA & IMMUTABILITY GUARD
-- ============================================================================

-- Add is_yearly and annual_project_id columns to project_proposals
ALTER TABLE public.project_proposals
ADD COLUMN IF NOT EXISTS is_yearly boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS annual_project_id uuid REFERENCES public.annual_projects(id) ON DELETE SET NULL;

-- Guard Yearly / Annual Projects from being deleted by members
CREATE OR REPLACE FUNCTION public.delete_project_proposal(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_email text;
  v_caller_id uuid;
  v_role user_role;
  v_prop project_proposals%ROWTYPE;
BEGIN
  v_caller_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_caller_id := auth.uid();

  SELECT role INTO v_role FROM profiles WHERE id = v_caller_id;
  SELECT * INTO v_prop FROM project_proposals WHERE id = p_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Proposal not found');
  END IF;

  -- Superadmin can delete anything
  IF v_caller_email = 'hiraqihoussaini@cas.ac.ma' THEN
    DELETE FROM project_volunteers WHERE project_id = p_id;
    DELETE FROM project_proposals WHERE id = p_id;
    RETURN jsonb_build_object('success', true, 'message', 'Proposal deleted by superadmin');
  END IF;

  -- Yearly / Annual Projects cannot be deleted by members or standard leadership
  IF v_prop.is_yearly THEN
    RETURN jsonb_build_object('success', false, 'message', 'Yearly projects are assigned by Chapter Leadership and cannot be deleted.');
  END IF;

  -- Approved or completed proposals cannot be deleted
  IF v_prop.status IN ('approved', 'completed') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Approved proposals cannot be deleted as they are finalized chapter projects.');
  END IF;

  -- Creator, co-leader, leadership, or supervisor can delete pending/rejected proposals
  IF v_prop.creator_id = v_caller_id 
     OR v_caller_email = ANY (v_prop.co_leader_emails) 
     OR v_role IN ('leadership', 'supervisor') THEN
    DELETE FROM project_volunteers WHERE project_id = p_id;
    DELETE FROM project_proposals WHERE id = p_id;
    RETURN jsonb_build_object('success', true, 'message', 'Proposal successfully deleted');
  ELSE
    RETURN jsonb_build_object('success', false, 'message', 'Permission denied: You do not have permission to delete this proposal.');
  END IF;
END;
$function$;

-- -------------------------------------------------------------
-- Semester Rollover and Transition Functions
-- -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.execute_semester_rollover(
  p_concluded_semester_id uuid,
  p_target_semester_id uuid
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  old_sem RECORD;
  new_sem RECORD;
  m RECORD;
  led_count integer;
  vol_count integer;
  sem_proposals uuid[];
  num_probated integer := 0;
  num_dismissed integer := 0;
  num_graduated integer := 0;
  num_passed integer := 0;
  num_promoted integer := 0;
  is_annual_rollover boolean := false;
BEGIN
  SELECT * INTO old_sem FROM semesters WHERE id = p_concluded_semester_id;
  SELECT * INTO new_sem FROM semesters WHERE id = p_target_semester_id;

  IF old_sem.id IS NULL OR new_sem.id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Invalid semester IDs');
  END IF;

  -- Detect if this is an academic year rollover
  IF old_sem.academic_year IS DISTINCT FROM new_sem.academic_year OR (old_sem.semester_number = 2 AND new_sem.semester_number = 1) THEN
    is_annual_rollover := true;
  END IF;

  SELECT array_agg(id) INTO sem_proposals
  FROM project_proposals
  WHERE (status = 'approved' OR status = 'completed')
    AND (semester_id = old_sem.id OR (event_date >= old_sem.start_date AND event_date <= old_sem.end_date));

  -- Loop through active members only (archived/graduated members are strictly excluded)
  FOR m IN 
    SELECT * FROM profiles 
    WHERE is_restricted = false 
      AND role NOT IN ('supervisor', 'past_supervisor', 'past_leadership', 'kicked_out', 'graduate')
  LOOP
    -- Leadership members are exempt from project participation & leadership quotas
    IF m.role = 'leadership' THEN
      num_passed := num_passed + 1;

      -- Check if graduating (Grade 12 during annual rollover or concluding senior semester)
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        UPDATE profiles
        SET role = 'past_leadership',
            is_on_probation = false,
            probation_notes = COALESCE(probation_notes || ' • ', '') || 'Successfully graduated NHS with honors (Transitioned to Past Leadership).'
        WHERE id = m.id;
        num_graduated := num_graduated + 1;
      ELSIF is_annual_rollover AND m.grade_level < 12 THEN
        -- Grade progression for annual rollover
        UPDATE profiles
        SET grade_level = m.grade_level + 1
        WHERE id = m.id;
        num_promoted := num_promoted + 1;
      END IF;

      CONTINUE;
    END IF;

    -- Count led projects
    SELECT COUNT(*) INTO led_count
    FROM project_proposals
    WHERE (status = 'approved' OR status = 'completed')
      AND (semester_id = old_sem.id OR (event_date >= old_sem.start_date AND event_date <= old_sem.end_date))
      AND (creator_id = m.id OR (creator_email IS NOT NULL AND LOWER(creator_email) = LOWER(m.email)) OR (co_leader_emails IS NOT NULL AND LOWER(m.email) = ANY(SELECT LOWER(unnest(co_leader_emails)))));

    IF sem_proposals IS NOT NULL AND array_length(sem_proposals, 1) > 0 THEN
      SELECT COUNT(*) INTO vol_count
      FROM project_volunteers
      WHERE project_id = ANY(sem_proposals)
        AND (user_id = m.id OR (student_email IS NOT NULL AND LOWER(student_email) = LOWER(m.email)))
        AND (attended = true OR status = 'confirmed');
    ELSE
      vol_count := 0;
    END IF;

    -- Evaluate Quota & Standing
    IF led_count >= 1 AND vol_count >= 2 THEN
      num_passed := num_passed + 1;
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        UPDATE profiles
        SET role = 'graduate',
            is_on_probation = false,
            probation_notes = COALESCE(probation_notes || ' • ', '') || 'Successfully graduated NHS with honors.'
        WHERE id = m.id;
        num_graduated := num_graduated + 1;
      ELSIF is_annual_rollover AND m.grade_level < 12 THEN
        UPDATE profiles
        SET grade_level = m.grade_level + 1
        WHERE id = m.id;
        num_promoted := num_promoted + 1;
      END IF;
    ELSE
      -- Deficit handling
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        IF m.probation_count >= 1 THEN
          UPDATE profiles
          SET is_restricted = true,
              is_on_probation = false,
              probation_count = m.probation_count + 1,
              restricted_reason = 'Two accumulated probations (Prior probation + failed Senior project quota)'
          WHERE id = m.id;
          num_dismissed := num_dismissed + 1;
        ELSE
          UPDATE profiles
          SET role = 'graduate',
              is_on_probation = false,
              probation_count = 1,
              probation_notes = 'First probation incurred in Grade 12 (project quota deficit). Graduated with honors per Chapter rules.'
          WHERE id = m.id;
          num_graduated := num_graduated + 1;
        END IF;
      ELSE
        -- Non-senior deficit
        IF m.probation_count >= 1 THEN
          UPDATE profiles
          SET is_restricted = true,
              is_on_probation = false,
              probation_count = m.probation_count + 1,
              restricted_reason = 'Two accumulated probations (failed semester project participation quotas)'
          WHERE id = m.id;
          num_dismissed := num_dismissed + 1;
        ELSE
          UPDATE profiles
          SET is_on_probation = true,
              probation_count = 1,
              probation_reason = 'project_quota',
              probation_notes = 'Placed on probation for failing semester project quota in ' || old_sem.name || ' (led: ' || led_count || '/1, vol: ' || vol_count || '/2)',
              probation_updated_at = now(),
              grade_level = CASE WHEN is_annual_rollover AND m.grade_level < 12 THEN m.grade_level + 1 ELSE m.grade_level END
          WHERE id = m.id;
          num_probated := num_probated + 1;
          IF is_annual_rollover AND m.grade_level < 12 THEN
            num_promoted := num_promoted + 1;
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Ensure any archived/graduated profiles have clean standing and no probation
  UPDATE profiles
  SET is_on_probation = false
  WHERE role IN ('graduate', 'past_leadership') AND is_on_probation = true;

  UPDATE semesters SET is_active = false WHERE id != p_target_semester_id;
  UPDATE semesters SET is_active = true WHERE id = p_target_semester_id;

  RETURN json_build_object(
    'success', true,
    'passed', num_passed,
    'probated', num_probated,
    'dismissed', num_dismissed,
    'graduated', num_graduated,
    'promoted', num_promoted,
    'is_annual_rollover', is_annual_rollover
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.preview_semester_rollover(
  p_concluded_semester_id uuid,
  p_target_semester_id uuid
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  old_sem RECORD;
  new_sem RECORD;
  m RECORD;
  led_count integer;
  vol_count integer;
  sem_proposals uuid[];
  results jsonb := '[]'::jsonb;
  action_type text;
  action_detail text;
  is_annual_rollover boolean := false;
  new_grade integer;
BEGIN
  SELECT * INTO old_sem FROM semesters WHERE id = p_concluded_semester_id;
  SELECT * INTO new_sem FROM semesters WHERE id = p_target_semester_id;

  IF old_sem.id IS NULL OR new_sem.id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Invalid semester IDs');
  END IF;

  IF old_sem.academic_year IS DISTINCT FROM new_sem.academic_year OR (old_sem.semester_number = 2 AND new_sem.semester_number = 1) THEN
    is_annual_rollover := true;
  END IF;

  SELECT array_agg(id) INTO sem_proposals
  FROM project_proposals
  WHERE (status = 'approved' OR status = 'completed')
    AND (semester_id = old_sem.id OR (event_date >= old_sem.start_date AND event_date <= old_sem.end_date));

  FOR m IN 
    SELECT * FROM profiles 
    WHERE is_restricted = false 
      AND role NOT IN ('supervisor', 'past_supervisor', 'past_leadership', 'kicked_out', 'graduate')
    ORDER BY full_name ASC
  LOOP
    new_grade := CASE WHEN is_annual_rollover AND m.grade_level < 12 THEN m.grade_level + 1 ELSE m.grade_level END;

    -- Leadership members are exempt from project participation & leadership quotas
    IF m.role = 'leadership' THEN
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        action_type := 'graduate_past_leadership';
        action_detail := 'Grade 12 Leadership graduating NHS. Will transition to Past Leadership with honors.';
      ELSE
        action_type := 'exempt';
        action_detail := 'Chapter Leadership Core (Exempt from project leadership & participation quotas per chapter rules).' || 
          CASE WHEN is_annual_rollover AND m.grade_level < 12 THEN ' Promoted to Grade ' || new_grade || '.' ELSE '' END;
      END IF;

      results := results || jsonb_build_object(
        'id', m.id,
        'full_name', m.full_name,
        'email', m.email,
        'grade_level', m.grade_level,
        'target_grade_level', new_grade,
        'role', m.role,
        'probation_count', m.probation_count,
        'led_count', 0,
        'vol_count', 0,
        'action_type', action_type,
        'action_detail', action_detail
      );
      CONTINUE;
    END IF;

    SELECT COUNT(*) INTO led_count
    FROM project_proposals
    WHERE (status = 'approved' OR status = 'completed')
      AND (semester_id = old_sem.id OR (event_date >= old_sem.start_date AND event_date <= old_sem.end_date))
      AND (creator_id = m.id OR (creator_email IS NOT NULL AND LOWER(creator_email) = LOWER(m.email)) OR (co_leader_emails IS NOT NULL AND LOWER(m.email) = ANY(SELECT LOWER(unnest(co_leader_emails)))));

    IF sem_proposals IS NOT NULL AND array_length(sem_proposals, 1) > 0 THEN
      SELECT COUNT(*) INTO vol_count
      FROM project_volunteers
      WHERE project_id = ANY(sem_proposals)
        AND (user_id = m.id OR (student_email IS NOT NULL AND LOWER(student_email) = LOWER(m.email)))
        AND (attended = true OR status = 'confirmed');
    ELSE
      vol_count := 0;
    END IF;

    IF led_count >= 1 AND vol_count >= 2 THEN
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        action_type := 'graduate';
        action_detail := 'Met all quotas and completed Grade 12. Will graduate with NHS Honors.';
      ELSE
        action_type := 'pass';
        action_detail := 'Met semester participation quotas (Led: ' || led_count || ', Vol: ' || vol_count || ').' ||
          CASE WHEN is_annual_rollover AND m.grade_level < 12 THEN ' Promoted to Grade ' || new_grade || '.' ELSE '' END;
      END IF;
    ELSE
      IF m.grade_level >= 12 AND (is_annual_rollover OR old_sem.semester_number = 1 OR old_sem.name ILIKE '%Semester 1%') THEN
        IF m.probation_count >= 1 THEN
          action_type := 'dismissal';
          action_detail := 'Prior probation + Senior deficit (Led: ' || led_count || '/1, Vol: ' || vol_count || '/2). Will be dismissed.';
        ELSE
          action_type := 'graduate_with_probation';
          action_detail := 'Quota deficit (Led: ' || led_count || '/1, Vol: ' || vol_count || '/2). First probation in Grade 12; still graduates with honors per chapter rules.';
        END IF;
      ELSE
        IF m.probation_count >= 1 THEN
          action_type := 'dismissal';
          action_detail := 'Second probation (Led: ' || led_count || '/1, Vol: ' || vol_count || '/2). Will be dismissed from society.';
        ELSE
          action_type := 'probation';
          action_detail := 'Quota deficit (Led: ' || led_count || '/1, Vol: ' || vol_count || '/2). Will be placed on first probation.' ||
            CASE WHEN is_annual_rollover AND m.grade_level < 12 THEN ' Promoted to Grade ' || new_grade || '.' ELSE '' END;
        END IF;
      END IF;
    END IF;

    results := results || jsonb_build_object(
      'id', m.id,
      'full_name', m.full_name,
      'email', m.email,
      'grade_level', m.grade_level,
      'target_grade_level', new_grade,
      'role', m.role,
      'probation_count', m.probation_count,
      'led_count', led_count,
      'vol_count', vol_count,
      'action_type', action_type,
      'action_detail', action_detail
    );
  END LOOP;

  RETURN json_build_object(
    'success', true,
    'concluded_semester', old_sem.name,
    'target_semester', new_sem.name,
    'is_annual_rollover', is_annual_rollover,
    'members', results
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- ANNUAL PROJECTS & CO-LEADERSHIP INVITATIONS
-- -----------------------------------------------------------------------------

-- 1. Add annual_projects_published to semesters
ALTER TABLE public.semesters ADD COLUMN IF NOT EXISTS annual_projects_published boolean DEFAULT false;

-- 2. Create project_co_leaders table
CREATE TABLE IF NOT EXISTS public.project_co_leaders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.project_proposals(id) ON DELETE CASCADE,
  inviter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  inviter_email text,
  inviter_name text,
  co_leader_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- 'pending', 'accepted', 'declined'
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (project_id, co_leader_email)
);

-- Enable RLS
ALTER TABLE public.project_co_leaders ENABLE ROW LEVEL SECURITY;

-- Co-leader RLS Policies
CREATE POLICY "Users can view co-leader invites"
  ON public.project_co_leaders
  FOR SELECT
  TO authenticated
  USING (
    lower(co_leader_email) = lower(auth.jwt() ->> 'email')
    OR inviter_id = auth.uid()
    OR lower(inviter_email) = lower(auth.jwt() ->> 'email')
    OR EXISTS (
      SELECT 1 FROM public.project_proposals p
      WHERE p.id = project_co_leaders.project_id
        AND (p.creator_id = auth.uid() OR lower(p.creator_email) = lower(auth.jwt() ->> 'email'))
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles prof
      WHERE prof.id = auth.uid() AND prof.role IN ('leadership', 'supervisor')
    )
  );

CREATE POLICY "Users can create co-leader invites"
  ON public.project_co_leaders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    inviter_id = auth.uid()
    OR lower(inviter_email) = lower(auth.jwt() ->> 'email')
    OR EXISTS (
      SELECT 1 FROM public.project_proposals p
      WHERE p.id = project_co_leaders.project_id
        AND (p.creator_id = auth.uid() OR lower(p.creator_email) = lower(auth.jwt() ->> 'email'))
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles prof
      WHERE prof.id = auth.uid() AND prof.role IN ('leadership', 'supervisor')
    )
  );

CREATE POLICY "Invited users can update invite status"
  ON public.project_co_leaders
  FOR UPDATE
  TO authenticated
  USING (
    lower(co_leader_email) = lower(auth.jwt() ->> 'email')
    OR inviter_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles prof
      WHERE prof.id = auth.uid() AND prof.role IN ('leadership', 'supervisor')
    )
  );

CREATE POLICY "Users can delete co-leader invites"
  ON public.project_co_leaders
  FOR DELETE
  TO authenticated
  USING (
    inviter_id = auth.uid()
    OR lower(co_leader_email) = lower(auth.jwt() ->> 'email')
    OR EXISTS (
      SELECT 1 FROM public.project_proposals p
      WHERE p.id = project_co_leaders.project_id
        AND (p.creator_id = auth.uid() OR lower(p.creator_email) = lower(auth.jwt() ->> 'email'))
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles prof
      WHERE prof.id = auth.uid() AND prof.role IN ('leadership', 'supervisor')
    )
  );

-- 3. Stored procedures for atomic accept and decline
CREATE OR REPLACE FUNCTION public.accept_co_leader_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller_email text;
  v_invite RECORD;
  v_project RECORD;
BEGIN
  v_caller_email := lower(auth.jwt() ->> 'email');
  
  SELECT * INTO v_invite FROM public.project_co_leaders WHERE id = p_invite_id;
  IF v_invite.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invitation not found');
  END IF;

  IF lower(v_invite.co_leader_email) != v_caller_email THEN
    RETURN jsonb_build_object('success', false, 'error', 'Permission denied: This invitation was not sent to your email.');
  END IF;

  SELECT * INTO v_project FROM public.project_proposals WHERE id = v_invite.project_id;
  IF v_project.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Associated project not found');
  END IF;

  -- Update invite status to accepted
  UPDATE public.project_co_leaders
  SET status = 'accepted', updated_at = now()
  WHERE id = p_invite_id;

  -- Ensure caller email is in project_proposals.co_leader_emails array
  IF v_project.co_leader_emails IS NULL OR NOT (v_caller_email = ANY(v_project.co_leader_emails)) THEN
    UPDATE public.project_proposals
    SET co_leader_emails = array_append(COALESCE(co_leader_emails, ARRAY[]::text[]), v_caller_email)
    WHERE id = v_invite.project_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'message', 'Co-leadership invitation accepted.');
END;
$function$;

CREATE OR REPLACE FUNCTION public.decline_co_leader_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller_email text;
  v_invite RECORD;
  v_project RECORD;
BEGIN
  v_caller_email := lower(auth.jwt() ->> 'email');
  
  SELECT * INTO v_invite FROM public.project_co_leaders WHERE id = p_invite_id;
  IF v_invite.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invitation not found');
  END IF;

  IF lower(v_invite.co_leader_email) != v_caller_email THEN
    RETURN jsonb_build_object('success', false, 'error', 'Permission denied: This invitation was not sent to your email.');
  END IF;

  -- Update invite status to declined
  UPDATE public.project_co_leaders
  SET status = 'declined', updated_at = now()
  WHERE id = p_invite_id;

  -- Remove caller email from project_proposals.co_leader_emails array if present
  UPDATE public.project_proposals
  SET co_leader_emails = array_remove(co_leader_emails, v_caller_email)
  WHERE id = v_invite.project_id;

  RETURN jsonb_build_object('success', true, 'message', 'Co-leadership invitation declined.');
END;
$function$;

-- ==============================================================================
-- 15. ANNUAL PROJECTS, DELETION TRIGGERS & SEMESTER INTEGRITY CONSTRAINTS
-- ==============================================================================

-- Unique index to prevent duplicate semesters
CREATE UNIQUE INDEX IF NOT EXISTS idx_semesters_academic_year_sem_num 
  ON public.semesters(academic_year, semester_number);

CREATE UNIQUE INDEX IF NOT EXISTS idx_semesters_name_unique 
  ON public.semesters(lower(trim(name)));

-- Annual Projects table
CREATE TABLE IF NOT EXISTS public.annual_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  academic_year text NOT NULL DEFAULT '2026-2027',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Annual Project Applications table
CREATE TABLE IF NOT EXISTS public.annual_project_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  academic_year text NOT NULL DEFAULT '2026-2027',
  pick_1 uuid REFERENCES public.annual_projects(id) ON DELETE SET NULL,
  pick_2 uuid REFERENCES public.annual_projects(id) ON DELETE SET NULL,
  pick_3 uuid REFERENCES public.annual_projects(id) ON DELETE SET NULL,
  essay text NOT NULL,
  assigned_project_id uuid REFERENCES public.annual_projects(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending',
  leadership_notes text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT annual_project_applications_user_year_key UNIQUE (user_id, academic_year)
);

-- Row Level Security for annual projects and applications
ALTER TABLE public.annual_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annual_project_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "annual_projects_read" ON public.annual_projects
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "annual_projects_leadership_all" ON public.annual_projects
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('leadership', 'supervisor')));

CREATE POLICY "apps_own_read" ON public.annual_project_applications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('leadership', 'supervisor')));

CREATE POLICY "apps_own_insert" ON public.annual_project_applications
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "apps_own_update" ON public.annual_project_applications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "apps_leadership_all" ON public.annual_project_applications
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('leadership', 'supervisor')));

-- Cascade trigger: When an annual project is deleted, unassign all applications and clean up generated proposals
CREATE OR REPLACE FUNCTION public.handle_annual_project_deleted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.annual_project_applications
  SET assigned_project_id = NULL,
      status = 'pending',
      leadership_notes = 'Previously assigned annual project was removed by chapter leadership.'
  WHERE assigned_project_id = OLD.id;

  DELETE FROM public.project_proposals
  WHERE annual_project_id = OLD.id
     OR (is_yearly = true AND project_title = 'Annual Project: ' || OLD.title);

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS tr_annual_project_deleted ON public.annual_projects;
CREATE TRIGGER tr_annual_project_deleted
BEFORE DELETE ON public.annual_projects
FOR EACH ROW
EXECUTE FUNCTION public.handle_annual_project_deleted();

-- ==============================================================================
-- 14. Chapter Rules & Quotas Table
-- Allows leadership to configure participation quotas (volunteering & projects led)
-- and customize chapter bylaws / rules text.
-- ==============================================================================
create table if not exists public.chapter_rules (
  id text primary key default 'current',
  required_volunteering integer not null default 2,
  no_volunteering_required boolean not null default false,
  required_projects_led integer not null default 1,
  no_projects_led_required boolean not null default false,
  max_projects_per_semester integer not null default 2,
  tardies_per_absence integer not null default 3,
  absences_for_probation integer not null default 2,
  academic_rules_summary text default 'Grade 10: 5.80+ average across academic courses (excluding PE & Design Tech). Grade 11-12: 5.80+ average across assessed IB courses (5.60+ for 4 IB HL candidates). Conduct: Zero Approaching Expectations (AE) or Beginning Expectations (BE) marks.',
  participation_rules_summary text default 'Members are required to lead approved projects and volunteer in chapter initiatives per semester according to active quotas. At least one project per year must be service-based.',
  probation_rules_summary text default 'Probation is triggered by: academic deficiency below GPA standards; conduct flags (AE/BE in more than 1 course); unexcused meeting absences (2 absences); or semester participation deficit.',
  dismissal_rules_summary text default 'Grounds for immediate dismissal and restricted account status: incurring multiple probations (more than once); major code of conduct or academic integrity violations (cheating, plagiarism, substance possession).',
  custom_bylaws text default '',
  custom_sections jsonb default '[]'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamp with time zone default now()
);

alter table public.chapter_rules enable row level security;

create policy "Anyone can read chapter rules"
  on public.chapter_rules
  for select
  using (true);

create policy "Leadership can update chapter rules"
  on public.chapter_rules
  for update
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
      and profiles.role in ('leadership', 'supervisor')
    )
  );

create policy "Leadership can insert chapter rules"
  on public.chapter_rules
  for insert
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
      and profiles.role in ('leadership', 'supervisor')
    )
  );

insert into public.chapter_rules (
  id,
  required_volunteering,
  no_volunteering_required,
  required_projects_led,
  no_projects_led_required,
  max_projects_per_semester
) values (
  'current',
  2,
  false,
  1,
  false,
  2
) on conflict (id) do nothing;-- -----------------------------------------------------------------------------
-- Member Login Telemetry & Account Analytics Tracking
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS last_login_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS login_count integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS restricted_at timestamp with time zone;

CREATE TABLE IF NOT EXISTS public.member_login_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  logged_in_at timestamp with time zone DEFAULT now() NOT NULL,
  user_agent text,
  device_type text,
  browser text
);

CREATE INDEX IF NOT EXISTS idx_member_login_logs_user_id ON public.member_login_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_member_login_logs_logged_in_at ON public.member_login_logs(logged_in_at DESC);

ALTER TABLE public.member_login_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert their own login logs"
  ON public.member_login_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Members can view their own login logs"
  ON public.member_login_logs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Leadership and supervisors can view all login logs"
  ON public.member_login_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('leadership', 'supervisor')
    )
  );

CREATE OR REPLACE FUNCTION public.record_member_login(
  p_user_agent text DEFAULT NULL,
  p_device_type text DEFAULT NULL,
  p_browser text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_new_count integer;
  v_now timestamp with time zone := now();
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthenticated');
  END IF;

  SELECT email, COALESCE(login_count, 0) + 1 INTO v_email, v_new_count
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_email IS NULL THEN
    v_email := lower(auth.jwt() ->> 'email');
    v_new_count := 1;
  END IF;

  UPDATE public.profiles
  SET last_login_at = v_now,
      login_count = v_new_count
  WHERE id = v_user_id;

  INSERT INTO public.member_login_logs (
    user_id,
    email,
    logged_in_at,
    user_agent,
    device_type,
    browser
  ) VALUES (
    v_user_id,
    v_email,
    v_now,
    p_user_agent,
    p_device_type,
    p_browser
  );

  RETURN jsonb_build_object(
    'success', true,
    'last_login_at', v_now,
    'login_count', v_new_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_member_login(text, text, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- Project In-App Notifications & Outbound Email Logs
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.project_proposals(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  link_tab text DEFAULT 'projects',
  read boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON public.notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own notifications"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can insert notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email text NOT NULL,
  recipient_name text,
  event_type text NOT NULL,
  project_id uuid REFERENCES public.project_proposals(id) ON DELETE CASCADE,
  project_title text NOT NULL,
  subject text NOT NULL,
  html_body text NOT NULL,
  status text DEFAULT 'queued' NOT NULL,
  error_message text,
  sent_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_logs_recipient ON public.email_logs(recipient_email);
CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON public.email_logs(created_at DESC);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Leadership and supervisors can view all email logs"
  ON public.email_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('leadership', 'supervisor')
    )
  );

CREATE POLICY "Recipients can view their own email logs"
  ON public.email_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND lower(profiles.email) = lower(recipient_email)
    )
  );

CREATE POLICY "Authenticated users can insert email logs"
  ON public.email_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- Level 3 Approval Queue: Administrator Role & Three-Stage Review Pipeline
-- -----------------------------------------------------------------------------

-- 1. Extend user_role enum to include 'administrator'
DO $$ BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'administrator';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Add Administrator review audit columns to project_proposals
ALTER TABLE public.project_proposals
  ADD COLUMN IF NOT EXISTS administrator_decision text,
  ADD COLUMN IF NOT EXISTS administrator_notes text,
  ADD COLUMN IF NOT EXISTS administrator_reviewer_id uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS administrator_reviewed_at timestamp with time zone;

-- 3. Update project_proposals status check constraint to support 3-stage lifecycle:
-- Stage 1: pending_leadership / rejected_leadership
-- Stage 2: pending_supervisor / rejected_supervisor
-- Stage 3: pending_administrator / rejected_administrator
-- Finalized: approved / completed
ALTER TABLE public.project_proposals DROP CONSTRAINT IF EXISTS project_proposals_status_check;
ALTER TABLE public.project_proposals ADD CONSTRAINT project_proposals_status_check CHECK (
  status IN (
    'pending_leadership', 'rejected_leadership',
    'pending_supervisor', 'rejected_supervisor',
    'pending_administrator', 'rejected_administrator',
    'approved', 'completed'
  )
);

-- 4. Update email_logs select policy to include administrators
DROP POLICY IF EXISTS "Leadership and supervisors can view all email logs" ON public.email_logs;
CREATE POLICY "Leadership, supervisors and administrators can view all email logs"
  ON public.email_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role IN ('leadership', 'supervisor', 'administrator')
    )
  );
