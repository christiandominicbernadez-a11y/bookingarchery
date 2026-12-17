CSU ARCHERY CLUB WEBSITE (connected version)

All devices share one database (Supabase), so bookings made on any phone show up for everyone
and on the officer dashboard immediately.

Files in this folder (this is what goes on GitHub / Vercel):
  index.html, style.css, app.js      member login, equipment, booking
  admin.html, admin.css, admin.js    officer dashboard (live updates, new-booking alerts)
  config.js                          your Supabase Project URL and anon key (edit this one)
                              club emblem, logo and bow pictures
  vercel.json                        Vercel settings

SETUP (once)
 1. Create a free project at supabase.com.
 2. In Supabase > SQL Editor, run 1-setup.sql, then 4-open-dates.sql, then 5-weekly-limit.sql, then 6-cancellation-history.sql, then 7-member-names.sql, then 8-activity-log-and-borrowing.sql, then 9-waitlist-and-notifications.sql, then 10-student-passwords.sql, then 11-merch.sql (from the separate supabase-sql folder).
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

CANCELLATIONS AND BOOKING CREDIT
 - Officers: the Cancellations page lists who cancelled, the bow, the original date and time,
   when it was cancelled, and whether the booking credit was restored.
 - Officer cancels always restore the credit. A student who cancels 24 or more hours before the
   time slot gets it back; later than that it still counts toward their 2 per week.
 - To change the 24 hours, edit c_restore_hours in 6-cancellation-history.sql.
 - The booking calendar works out availability for the bow the student picked: a day that is full
   for that bow shows "Full" and cannot be tapped.

STUDENT NAMES
 - On a student's first login they type their full name once. They cannot change it afterwards.
 - Officers see the name beside the ID everywhere and can correct it: Members page > Edit name.
 - Students who already booked are asked for their name the next time they sign in.

BORROWING TRACKER AND QR PASS
 - Every booking has a QR pass (student: Dashboard > My reservations > Show QR pass).
 - Officer: Borrowing > Scan QR pass opens the phone camera (allow camera access once). Scanning shows
   the student, bow and time. If valid for today, one tap marks it Picked up; later, Mark returned.
 - A bow that is not returned 30 minutes after its time slot ends shows as Overdue.
 - A pass only works on the booked day, and not if the booking was cancelled.
 - If the camera does not work, type the reference number (CSU-XXXXXXXX) in the scan window.

OFFICER ACTIVITY LOG
 - Activity log page: who cancelled a booking, reset a weekly limit, changed a name, opened or closed
   a date, added/edited/removed equipment, picked up / returned a bow. Recorded by the database,
   so entries cannot be skipped, edited or deleted.

CALENDAR COLOURS, WAITING LIST, REPORTS
 - Calendar for the chosen bow: green = available (3+ slots free), yellow = limited (1-2 left),
   red = fully booked, gray = closed. It refreshes by itself every 10 seconds.
 - A fully booked slot has "Join waiting list". When someone cancels, the first eligible student is told
   (not guaranteed: whoever books first gets it). After 30 minutes without action, the next student is told.
 - Alerts show in the site and as browser notifications. For phone alerts when the site is closed, follow
   supabase-edge/SETUP-PUSH.txt (optional).
 - Officers: Reports page (totals, active members, cancellations, weekly/monthly usage, most borrowed bows,
   utilization %, waiting list) and Download CSV.

STUDENT PASSWORDS (SQL 10)
 - First sign-in: the student types their full name (once) and makes their own password (any password, 3+ characters).
   After that they sign in with ID + password.
 - Passwords are stored scrambled. Nobody can read them, officers included.
 - 5 wrong tries lock that ID for 5 minutes.
 - Students stay signed in on their phone until they tap Sign out (like Facebook). The sign-in key renews
   itself while they use the site and only expires after a year of not opening it. Every student action is
   checked against that key, so knowing someone's ID is no longer enough.
 - Forgot password: Officer dashboard > Members > Reset password. The student makes a new one next time.
 - Cancelling now asks for a reason, which officers see on the Cancellations page.
 - If you ever re-run SQL 6, 8 or 9, run 10 again afterwards.

INSTALLABLE APP
 - Students open the site in Chrome on Android and tap "Install app" (the bar at the top of the dashboard),
   or Chrome menu > Install app / Add to Home Screen. On iPhone: Share > Add to Home Screen.
 - No store, no fee. Updates reach everyone automatically when you upload new files to GitHub.

MERCH (SQL 11)
 - Students: a Merch tab beside Equipment. No items = "No merch is available at the moment."
   Each item has an "Order on Facebook" button that opens that item's own link.
 - Officers: Merch page in the sidebar. Add item (name, price, https:// Facebook link, description, photo),
   Hide/Show, Mark sold out, Edit, Delete. Photos are shrunk automatically to 800px before upload.
 - The site takes no orders or payments. Ordering happens on Facebook.

SECURITY NOTES
 - The anon key in config.js is meant to be public. Never use the service_role key.
 - Do NOT upload the supabase-sql folder: 1-setup.sql contains the member ID list.
 - Member IDs and the officer login are no longer stored in the website code.
 - Students sign in with their member ID only, so anyone who knows an ID can use it.
   If that becomes a problem, add a PIN per member.

EQUIPMENT MANAGEMENT (needs 12-equipment-management.sql)
- Every bow has an ID (BOW-001...), a condition (Good/Fair/Damaged), availability (Available/Under maintenance), inspection dates, a borrow counter and maintenance records with photos.
- A Damaged or Under maintenance bow cannot be booked or joined on the waiting list. Existing reservations stay: cancel them from Reservations.
- Officer > Equipment > "Condition & maintenance". "Print QR labels" prints a QR for each bow; scanning it in Borrowing > Scan shows its condition and history.

ANNOUNCEMENTS (needs 13-announcements.sql)
- Officers: Officer dashboard > Announcements. Post a title, message and up to 4 photos; pin, unpin or delete posts. Deleting also removes the photos.
- Students see announcements on their dashboard (pinned first, newest next). Only officers can post or delete.

MY RESERVATIONS / BOOKING HISTORY
- The dashboard shows only current and upcoming bookings, soonest first.
- Past, missed, cancelled and returned bookings are under "Booking history" (filters: All, Completed, Cancelled, Missed, Upcoming).

ANNOUNCEMENTS PLACEMENT: when posting, the officer chooses "Dashboard and Announcements tab", "Dashboard only" or "Announcements tab only". Students also have an Announcements tab in the top navigation bar. (Re-run 13-announcements.sql if you ran an earlier version: it adds the placement option.)

LOADING SCREEN: the club logo shows while the app checks whether you are already signed in. Signed-in members go straight to the dashboard; others see the sign-in page.

MEMBERSHIP / SEMESTER RENEWAL (needs 14-membership.sql, run it in the Supabase SQL Editor)
Members page: filter chips (Signed up / Not signed up yet / Inactive / All), a signed-up date, and an Active / Inactive / Needs name tag.
Each semester press "Semester renewal", paste the IDs that renewed, check the preview, then Confirm (asks for your password). Everyone not listed becomes Inactive.
Inactive = cannot sign in ("Your membership is not active. Please PM the club officers to renew."), upcoming bookings are cancelled, removed from waiting lists. Their account, name, password and history are kept. Reactivate (button, or include them in the next list) and they sign in with the same password.

YEAR LEVEL, PROGRAM AND PRINTABLE MEMBERS LIST (needs 15-year-level.sql, then 16-import-members-pdf.sql)
Sign-in screen: an optional "Year level" box at the right of the ID box. Students can skip it. It is saved after they sign in and shows next time.
Members page: Program and Year columns, a "Missing year" filter, Edit year / Program / Lock year / Unlock year per student, and "Lock year editing for everyone". Officers can always edit a year, even when locked.
Print members list: opens the club's List of Members layout (letterhead, A.Y., green table) for printing or "Save as PDF". Warns first if some members have no year or program. Optional signature column. "Excel" downloads the same list. Needs letterhead.jpg in the site root.
16-import-members-pdf.sql: imports 719 members from the club PDF (official name, program, year). Skipped 3 IDs with typos in the PDF: 241-092090, 231-0907, 241-001614.

MENU, YOUR INFO AND THEMES
- Students: the three-line button (top right) holds Your Info, Booking History, Theme and Sign out.
- Your Info: shows name, ID, program; edit year level (unless locked); change password. Passwords are stored hashed, so they cannot be shown. Needs 17-your-info.sql run in Supabase.
- Theme: Green, Red, Purple or Light, saved on that device. Officers have a Theme box in the top bar.

RENEWAL AND NEW MEMBER SIGN-UP (needs 18-renewal-signup.sql)
- Sign-in page has "Renew membership" and "New member? Sign up".
- Renew: ID + current password + program + year. Inside the renewal period (set in Officer > Members > Renewal period) they are approved at once; after it, an officer approves.
- New member: any ID, name, program, year, password. Stays "waiting for approval" until an officer approves (Officer > Members > Waiting for approval). Reject removes a new sign-up.
- When the renewal period ends, members who did not renew become inactive automatically (checked whenever someone opens the site, plus daily if pg_cron is available). Inactive members renew from the sign-in page (needs approval) or PM an officer.
- Only active members can book and appear in Print members list.
