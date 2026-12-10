/*
  Database connection (Supabase).
  Paste your Project URL and your anon (public) key between the quotes.
  Find both in Supabase: Project Settings > API.
  The anon key is meant to be public. NEVER paste the "service_role" key here.
*/
window.SUPABASE_URL = "https://wxfgfmukznkwvoltqylh.supabase.co";
window.SUPABASE_ANON_KEY = "sb_publishable_NEqxmxRda33gZkbLjTw5cQ_99gQZmPn";
// Public key for phone notifications (safe to be public). Matches the private key you add to the Edge Function.
window.VAPID_PUBLIC_KEY = "BL94pn4l6rCM2_-kYgWL7sz9SbWfHVR40p1qqTqf3t1nKXuNV69LztykAtYQUh63C7hlwrjCJXBvBxil8gs105o";

(function () {
  const ready = window.supabase &&
    /^https:\/\/.+\.supabase\.co/i.test(window.SUPABASE_URL) &&
    window.SUPABASE_ANON_KEY && !/PASTE_/.test(window.SUPABASE_ANON_KEY);
  window.sb = ready
    ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY)
    : null;
})();
