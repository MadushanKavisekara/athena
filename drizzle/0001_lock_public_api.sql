-- Row-level security with no policies on every table. Supabase's public data
-- API can then read nothing; the app connects as the table owner, which RLS
-- does not restrict. Tables added later need the same line in their migration.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
