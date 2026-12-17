-- Adds an independent verification state for regular properties.
-- Run manually after review. This migration does not alter listing status or RLS.
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'unverified';
