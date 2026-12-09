CSU ARCHERY CLUB WEBSITE (connected version)

All devices share one database (Supabase), so bookings made on any phone show up for everyone
and on the officer dashboard immediately.

Files in this folder (this is what goes on GitHub / Vercel):
  index.html, style.css, app.js      member login, equipment, booking
  admin.html, admin.css, admin.js    officer dashboard (live updates, new-booking alerts)
  config.js                          your Supabase Project URL and anon key (edit this one)
  assets/                            club emblem, logo and bow pictures
  vercel.json                        Vercel settings

SETUP (once)
 1. Create a free project at supabase.com.
 2. In Supabase > SQL Editor, run 1-setup.sql, then 4-open-dates.sql (from the separate supabase-sql folder).
 3. In Supabase > Authentication > Users, create one account per officer (tick "Auto Confirm User").
    Then edit and run 2-add-officers.sql with those same emails.
 4. In Supabase > Authentication > Sign In / Providers (or Settings), turn OFF "Allow new users to sign up".
 5. In Supabase > Project Settings > API, copy the Project URL and the anon public key into config.js.
 6. Upload the files in this folder to GitHub (replace the old ones). Vercel redeploys by itself.

OPEN DATES
 - Students can only book on dates an officer has opened (dates with a dot in the booking calendar).
 - Officers manage them in the dashboard under Open Dates. All dates start closed.
 - Closing a date keeps bookings already made on it; it only stops new bookings.
 - Time slots are shown as AM/PM (8:00 AM - 6:00 PM, five 2-hour slots).

SECURITY NOTES
 - The anon key in config.js is meant to be public. Never use the service_role key.
 - Do NOT upload the supabase-sql folder: 1-setup.sql contains the member ID list.
 - Member IDs and the officer login are no longer stored in the website code.
 - Students sign in with their member ID only, so anyone who knows an ID can use it.
   If that becomes a problem, add a PIN per member.
