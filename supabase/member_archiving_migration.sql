-- Member archiving support.
-- Run this migration in the Supabase SQL Editor before deploying the matching app changes.

ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

UPDATE profiles SET is_active = true WHERE is_active IS NULL;
ALTER TABLE profiles ALTER COLUMN is_active SET DEFAULT true;
ALTER TABLE profiles ALTER COLUMN is_active SET NOT NULL;

ALTER TABLE members
ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

UPDATE members SET is_archived = false WHERE is_archived IS NULL;
ALTER TABLE members ALTER COLUMN is_archived SET DEFAULT false;
ALTER TABLE members ALTER COLUMN is_archived SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_is_active
ON profiles(is_active);

CREATE INDEX IF NOT EXISTS idx_members_is_archived
ON members(is_archived);

-- Archived public profiles must remain hidden even when is_visible was previously true.
DROP POLICY IF EXISTS "Visible members are viewable by everyone" ON members;
CREATE POLICY "Visible members are viewable by everyone"
ON members FOR SELECT
USING (
  (is_visible = true AND is_archived = false)
  OR EXISTS (
    SELECT 1
    FROM profiles
    WHERE id = auth.uid() AND role IN ('admin', 'super_admin')
  )
);
