ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS deployment jsonb;
