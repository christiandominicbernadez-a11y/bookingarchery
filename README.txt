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
 2. In Supabase > SQL Editor, run 1-setup.sql, then 4-open-dates.sql, then 5-weekly-limit.sql (from the separate supabase-sql folder).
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

WEEKLY LIMIT
 - Each student can book at most 2 times per week (Monday to Sunday, by the date being booked).
   This replaces the old "2 days between bookings" rule.
 - Cancelled bookings still count, so cancelling does not free up a slot.
 - One student can book only ONE bow per time slot. Other students can still book the other bows at the same time.
 - Officers see every student's total bookings, this week and next week under Members.
 - If a student missed a booking for a valid reason, press "Reset weekly limit" (Members page or
   Reservations table). Their earlier bookings stay in the records but stop counting.
 - To change the limit, edit c_weekly_limit in 5-weekly-limit.sql (and WEEKLY_LIMIT in admin.js).

SECURITY NOTES
 - The anon key in config.js is meant to be public. Never use the service_role key.
 - Do NOT upload the supabase-sql folder: 1-setup.sql contains the member ID list.
 - Member IDs and the officer login are no longer stored in the website code.
 - Students sign in with their member ID only, so anyone who knows an ID can use it.
   If that becomes a problem, add a PIN per member.
