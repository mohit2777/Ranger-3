-- ============================================================================
-- WhatsApp Session Storage Migration
-- ============================================================================
-- This migration adds persistent session storage to Supabase database
-- instead of filesystem, solving the Render.com ephemeral storage issue
-- ============================================================================

-- Add session_data column to whatsapp_accounts table
ALTER TABLE whatsapp_accounts 
ADD COLUMN IF NOT EXISTS session_data TEXT;

-- Add comment explaining the column
COMMENT ON COLUMN whatsapp_accounts.session_data IS 'Base64 encoded WhatsApp Web session data for persistent authentication';

-- Create index for faster session lookups
CREATE INDEX IF NOT EXISTS idx_whatsapp_accounts_session_data 
ON whatsapp_accounts(id) 
WHERE session_data IS NOT NULL;

-- Add last_session_saved column to track when session was last updated
ALTER TABLE whatsapp_accounts 
ADD COLUMN IF NOT EXISTS last_session_saved TIMESTAMP WITH TIME ZONE;

COMMENT ON COLUMN whatsapp_accounts.last_session_saved IS 'Timestamp of last session data save';

-- Update existing accounts to have NULL session_data (they will need to re-authenticate)
UPDATE whatsapp_accounts 
SET session_data = NULL, 
    last_session_saved = NULL 
WHERE session_data IS NULL;

-- ============================================================================
-- Session Data Functions
-- ============================================================================

-- Function to save session data
CREATE OR REPLACE FUNCTION save_session_data(
  p_account_id UUID,
  p_session_data TEXT
)
RETURNS BOOLEAN AS $$
BEGIN
  UPDATE whatsapp_accounts
  SET 
    session_data = p_session_data,
    last_session_saved = NOW(),
    updated_at = NOW()
  WHERE id = p_account_id;
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get session data
CREATE OR REPLACE FUNCTION get_session_data(p_account_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_session_data TEXT;
BEGIN
  SELECT session_data INTO v_session_data
  FROM whatsapp_accounts
  WHERE id = p_account_id;
  
  RETURN v_session_data;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to clear session data (for logout/disconnect)
CREATE OR REPLACE FUNCTION clear_session_data(p_account_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  UPDATE whatsapp_accounts
  SET 
    session_data = NULL,
    last_session_saved = NULL,
    status = 'disconnected',
    updated_at = NOW()
  WHERE id = p_account_id;
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- Grant permissions (if using RLS)
-- ============================================================================

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION save_session_data(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_session_data(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION clear_session_data(UUID) TO authenticated;

-- Grant execute to anon for service role access
GRANT EXECUTE ON FUNCTION save_session_data(UUID, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION get_session_data(UUID) TO anon;
GRANT EXECUTE ON FUNCTION clear_session_data(UUID) TO anon;

-- ============================================================================
-- Cleanup old session directories (informational - run manually if needed)
-- ============================================================================

-- This query shows accounts that may have old filesystem sessions
-- SELECT id, name, session_dir, created_at 
-- FROM whatsapp_accounts 
-- WHERE session_dir IS NOT NULL 
-- ORDER BY created_at DESC;

-- Optionally, you can clean up the session_dir column after migration
-- ALTER TABLE whatsapp_accounts DROP COLUMN IF EXISTS session_dir;

-- ============================================================================
-- Verification Queries
-- ============================================================================

-- Check accounts with session data
-- SELECT 
--   id, 
--   name, 
--   status, 
--   CASE 
--     WHEN session_data IS NOT NULL THEN 'Has Session'
--     ELSE 'No Session'
--   END as session_status,
--   last_session_saved,
--   last_active_at
-- FROM whatsapp_accounts
-- ORDER BY created_at DESC;

-- ============================================================================
-- Migration Complete
-- ============================================================================
-- Next Steps:
-- 1. Run this migration in Supabase SQL Editor
-- 2. Update your application code to use RemoteAuth
-- 3. Restart your Render service
-- 4. Re-scan QR codes for existing accounts (one-time)
-- 5. Sessions will now persist across restarts!
-- ============================================================================
