import { createClient } from '@supabase/supabase-js'

// Supabase publishable key is intended for browser clients.
// Keep Row Level Security enabled on every exposed table.
const url = 'https://pmfoeqminohymjouxdck.supabase.co'
const publishableKey = 'sb_publishable_fEi0zwFS5m_GgWOwaig-Ew_oH4HdugT'

export const supabase = createClient(url, publishableKey)
