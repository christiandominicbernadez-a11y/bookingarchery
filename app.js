/*
  CSU Archery Club Equipment Reservations
  Member side. Data lives in Supabase (see config.js), so every device sees the same bookings.
*/

// Bow pictures: the wooden bow is used for PVC bows and the metallic gold bow for Recurve bows.
// To give one bow its own picture, add an "image" field to it (and optionally "imageBg").
const BOW_IMAGES = {
  PVC:     { src: "pvc-bow.jpg",     bg: "#25332c" },
  Recurve: { src: "recurve-bow.jpg", bg: "#27352d" }
};
function bowPicture(bow) {
  const preset = BOW_IMAGES[bow && bow.type] || BOW_IMAGES.PVC;
  return { src: (bow && bow.image) || preset.src, bg: (bow && bow.imageBg) || preset.bg };
}
function bowImage(bow) {
  return bowPicture(bow).src;
}

const TIME_SLOTS = ["08:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00"];
// Time slots are stored in the database as 24-hour text; students always see AM/PM.
const SLOT_LABELS = {
  "08:00–10:00": "8:00 AM – 10:00 AM",
  "10:00–12:00": "10:00 AM – 12:00 PM",
  "12:00–14:00": "12:00 PM – 2:00 PM",
  "14:00–16:00": "2:00 PM – 4:00 PM",
  "16:00–18:00": "4:00 PM – 6:00 PM"
};
const slotLabel = slot => SLOT_LABELS[slot] || slot;
const MEMBER_KEY = "csuArcheryMember";
const TOKEN_KEY = "csuArcheryToken";
const NAME_KEY = "csuArcheryName";
const REFRESH_MS = 10000;                // how often availability is refreshed while the page is open

let BOWS = [];          // all bookable bows
let BOOKED = [];        // taken slots from everyone: { bowId, date, timeSlot }
let RESERVATIONS = [];  // the signed-in member's own reservations
let WAITLIST = [];      // slots the member is waiting for
let NOTES = [];         // unread "a slot opened" notices
let OPEN_DATES = new Set();  // dates officers have opened for booking (YYYY-MM-DD)
let activeFilter = "All";
let selectedBowId = null;
let viewYear = new Date().getFullYear();   // month shown in the booking calendar
let viewMonth = new Date().getMonth();

const byId = id => document.getElementById(id);

// ---------- Data (Supabase) ----------

function fromRow(row) {
  return {
    id: row.id,
    reference: row.reference,
    memberId: row.member_id,
    bowId: row.bow_id,
    bowName: row.bow_name,
    bowType: row.bow_type,
    date: row.date,
    timeSlot: row.time_slot,
    status: row.status,
    createdAt: row.created_at,
    creditRestored: !!row.credit_restored,
    passToken: row.pass_token,
    pickedUpAt: row.picked_up_at,
    returnedAt: row.returned_at
  };
}

async function loadBows() {
  let { data, error } = await sb.from("bows")
    .select("id, name, type, weight, location, description, created_at, equipment_code, condition, availability, bookable").order("id");
  if (error) ({ data, error } = await sb.from("bows").select("id, name, type, weight, location, description, created_at").order("id"));   // before SQL 12 is run
  if (error) throw error;
  BOWS = data;
}

async function loadBooked() {
  const { data, error } = await sb.rpc("booked_slots");
  if (error) throw error;
  BOOKED = (data || []).map(row => ({ bowId: Number(row.bow_id), date: row.date, timeSlot: row.time_slot }));
}

async function loadMine() {
  const memberId = currentMember();
  if (!memberId) { RESERVATIONS = []; return; }
  const { data, error } = await srpc("my_reservations");
  if (error) throw error;
  RESERVATIONS = (data || []).map(fromRow);
}

async function loadWaitlist() {
  const memberId = currentMember();
  if (!memberId) { WAITLIST = []; return; }
  const { data, error } = await srpc("my_waitlist");
  WAITLIST = error ? [] : (data || []).map(w => ({ id: w.id, bowId: w.bow_id, bowName: w.bow_name, date: w.date, timeSlot: w.time_slot, status: w.status, position: w.position }));
}

async function loadNotes() {
  const memberId = currentMember();
  if (!memberId) { NOTES = []; return; }
  const { data, error } = await srpc("my_notifications");
  NOTES = error ? [] : (data || []);
}

async function loadOpenDates() {
  const { data, error } = await sb.from("open_dates").select("date");
  if (error) throw error;
  OPEN_DATES = new Set((data || []).map(row => row.date));
}

async function refreshData() {
  await Promise.all([loadBows(), loadBooked(), loadMine(), loadOpenDates(), loadWaitlist(), loadNotes(), loadAnnouncements()]);
}

function renderAll() {
  renderDashboard();
  renderWaitlist();
  renderEquipment();
  if (!byId("reservation-modal").classList.contains("hidden")) renderBookingUI();
}

function currentMember() {
  try { return localStorage.getItem(MEMBER_KEY) || ""; } catch { return ""; }
}
function rememberMember(memberId) {
  try { localStorage.setItem(MEMBER_KEY, memberId); } catch {}
}
function forgetMember() {
  try { localStorage.removeItem(MEMBER_KEY); localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(NAME_KEY); } catch {}
}
function currentToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}
function saveSession(memberId, token, fullName) {
  try {
    localStorage.setItem(MEMBER_KEY, memberId);
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(NAME_KEY, fullName || "");
  } catch {}
}

// Every student action sends the session key. The database rejects it if it is missing or old.
async function srpc(fn, args = {}) {
  const res = await sb.rpc(fn, { p_member_id: currentMember(), ...args, p_token: currentToken() });
  if (res.error && /session_expired/.test(res.error.message || "")) {
    sessionEnded("Your session ended. Please sign in again.");
    const e = new Error("session_expired"); e.expired = true;
    return { data: null, error: e };
  }
  return res;
}

function sessionEnded(text) {
  forgetMember();
  RESERVATIONS = []; WAITLIST = []; NOTES = [];
  MY_NAME = "";
  byId("member-id").value = "";
  backToLogin();
  showScreen("login-screen");
  showMessage("login-message", text, "error");
}

// ---------- Dates ----------

function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatFriendlyDate(dateString) {
  return parseDate(dateString).toLocaleDateString("en-PH", {
    weekday: "long", month: "long", day: "numeric", year: "numeric"
  });
}

// ---------- Availability ----------

// True when the signed-in student already holds a bow at this date and time (one bow per slot).
// Where a reservation is in its life: Reserved, Picked up, Returned, Overdue, Missed or Cancelled.
const GRACE_MINUTES = 30;
function slotEndTime(date, slot) { return new Date(`${date}T${String(slot).split("–")[1]}:00+08:00`); }
function reservationState(item) {
  if (item.status === "Cancelled") return "Cancelled";
  if (item.returnedAt) return "Returned";
  const late = Date.now() > slotEndTime(item.date, item.timeSlot).getTime() + GRACE_MINUTES * 60000;
  if (item.pickedUpAt) return late ? "Overdue" : "Picked up";
  return late ? "Missed" : "Reserved";
}

function showPass(item) {
  const bow = BOWS.find(entry => entry.id === Number(item.bowId));
  byId("pass-title").textContent = bow ? bow.name : (item.bowName || "Bow");
  const qr = qrcode(0, "M");
  qr.addData(`CSUAC:${item.passToken}`);
  qr.make();
  byId("pass-qr").src = qr.createDataURL(8, 4);
  byId("pass-when").textContent = `${formatFriendlyDate(item.date)} · ${slotLabel(item.timeSlot)}`;
  byId("pass-who").textContent = MY_NAME ? `${MY_NAME} · ${item.memberId}` : item.memberId;
  byId("pass-ref").textContent = item.reference ? `Reference ${item.reference}` : "";
  byId("pass-modal").classList.remove("hidden");
}

function iHaveBookingAt(date, timeSlot) {
  return RESERVATIONS.some(r => r.status === "Reserved" && r.date === date && r.timeSlot === timeSlot);
}

// Green = available (3+ slots free), yellow = limited (1-2), red = fully booked, gray = closed or over.
function dayInfo(bowId, date) {
  const bookable = TIME_SLOTS.filter(slot => !slotHasPassed(date, slot));
  if (!bookable.length) return { kind: "over", free: 0 };
  const free = bookable.filter(slot => bowIsAvailable(bowId, date, slot) && !iHaveBookingAt(date, slot)).length;
  return { free, kind: free === 0 ? "full" : free <= 2 ? "limited" : "available" };
}

// Is at least one time slot still free on this date for the chosen bow (and for this student)?
function dateHasFreeSlot(bowId, date) {
  return TIME_SLOTS.some(slot => bowIsAvailable(bowId, date, slot) && !slotHasPassed(date, slot) && !iHaveBookingAt(date, slot));
}

function bowIsAvailable(bowId, date, timeSlot) {
  return !BOOKED.some(item =>
    item.bowId === Number(bowId) && item.date === date && item.timeSlot === timeSlot
  );
}

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const SHORT_MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function shortDate(dateString) {
  const d = parseDate(dateString);
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

function isOpenDate(dateString) {
  return dateString >= localDateString() && OPEN_DATES.has(dateString);
}

// A slot for TODAY is no longer bookable once its end time has passed.
function slotHasPassed(dateString, slot) {
  if (dateString !== localDateString()) return false;
  const endHour = Number(slot.split("–")[1].split(":")[0]);
  return new Date().getHours() >= endHour;
}

function renderCalendar() {
  const grid = byId("cal-grid");
  grid.replaceChildren();
  ["S", "M", "T", "W", "T", "F", "S"].forEach(letter => {
    const cell = document.createElement("div");
    cell.className = "cal-dow";
    cell.textContent = letter;
    grid.appendChild(cell);
  });

  const picked = byId("reservation-date").value;
  const todayString = localDateString();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  for (let i = 0; i < firstWeekday; i++) {
    const blank = document.createElement("div");
    blank.className = "cal-empty";
    grid.appendChild(blank);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateString = localDateString(new Date(viewYear, viewMonth, day));
    const isOpen = isOpenDate(dateString);
    const info = isOpen ? dayInfo(selectedBowId, dateString) : { kind: "closed" };   // worked out for the selected bow
    const open = isOpen && info.kind !== "over";
    const full = info.kind === "full";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = day;
    button.className = "cal-day" + (open ? " open" : "") + (info.kind === "limited" ? " limited" : "") + (full ? " full" : "") + (dateString === todayString ? " today" : "") + (dateString === picked ? " picked" : "");
    button.disabled = !open;
    button.setAttribute("aria-label", `${formatFriendlyDate(dateString)}${!open ? ", closed" : full ? ", fully booked for this bow, you can join the waiting list" : info.kind === "limited" ? ", limited slots left" : ", available"}`);
    if (open) button.addEventListener("click", () => pickDate(dateString));
    grid.appendChild(button);
  }

  byId("cal-month").textContent = `${MONTH_NAMES[viewMonth]} ${viewYear}`;
  const now = new Date();
  byId("cal-prev").disabled = viewYear === now.getFullYear() && viewMonth === now.getMonth();
  byId("cal-next").disabled = (viewYear - now.getFullYear()) * 12 + (viewMonth - now.getMonth()) >= 12;
}

function renderSlots() {
  const date = byId("reservation-date").value;
  const picked = byId("time-slot").value;
  const list = byId("slot-list");
  const summary = byId("availability-summary");
  list.replaceChildren();

  const top = byId("cal-picked");
  if (!date) {
    byId("cal-year").textContent = "";
    top.textContent = "Pick a date";
    byId("slot-heading").textContent = "Available time slots";
    const anyFree = Array.from(OPEN_DATES).some(isOpenDate) && Array.from(OPEN_DATES).some(d => isOpenDate(d) && dateHasFreeSlot(selectedBowId, d));
    summary.textContent = !OPEN_DATES.size
      ? "No dates are open for booking yet. Please check again later or ask an officer."
      : anyFree ? "Choose a date marked with a dot to see the time slots."
      : "This bow is fully booked on every open date. Try another bow, or check again later.";
    summary.classList.toggle("sold-out", !OPEN_DATES.size || !anyFree);
    return;
  }

  const d = parseDate(date);
  byId("cal-year").textContent = String(d.getFullYear());
  top.textContent = d.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
  byId("slot-heading").textContent = `Available slots for ${shortDate(date)}`;

  let freeCount = 0;
  TIME_SLOTS.forEach(slot => {
    const mine = iHaveBookingAt(date, slot);
    const free = bowIsAvailable(selectedBowId, date, slot) && !slotHasPassed(date, slot) && !mine;
    if (free) freeCount++;
    const chip = document.createElement("button");
    chip.type = "button";
    const isPicked = free && slot === picked;
    chip.className = "slot-chip" + (isPicked ? " picked" : "");
    chip.disabled = !free;
    const label = document.createElement("span");
    label.textContent = slotLabel(slot);
    const state = document.createElement("small");
    state.textContent = !free ? (slotHasPassed(date, slot) ? "Passed" : mine ? "You have a bow" : "Taken") : (isPicked ? "Selected ✓" : "Available");
    chip.append(label, state);
    chip.addEventListener("click", () => {
      byId("time-slot").value = slot;
      showMessage("reservation-message", "");
      renderSlots();
    });
    const takenByOthers = !free && !mine && !slotHasPassed(date, slot);
    if (takenByOthers) {
      const row = document.createElement("div");
      row.className = "slot-row";
      const entry = WAITLIST.find(w => w.bowId === Number(selectedBowId) && w.date === date && w.timeSlot === slot);
      const wl = document.createElement("button");
      wl.type = "button";
      wl.className = "waitlist-button" + (entry ? " on" : "");
      wl.textContent = entry ? `On the list · #${entry.position}` : "Join waiting list";
      wl.addEventListener("click", () => entry ? leaveWaitlist(entry.id) : joinWaitlist(date, slot));
      row.append(chip, wl);
      list.appendChild(row);
    } else {
      list.appendChild(chip);
    }
  });

  if (picked && !list.querySelector(".slot-chip.picked")) byId("time-slot").value = "";
  summary.textContent = freeCount
    ? "Pick a time to continue."
    : "No time slots are left on this date for this bow. Choose another date or bow.";
  summary.classList.toggle("sold-out", !freeCount);
}

// ---------- Waiting list + notifications ----------

async function joinWaitlist(date, slot) {
  try {
    const { data: r, error } = await srpc("join_waitlist", { p_bow_id: selectedBowId, p_date: date, p_slot: slot });
    if (error) { if (error.expired) return; throw error; }
    const text = {
      slot_free: "That time just opened up. Pick it from the list and book it now.",
      same_slot: "You already have a bow booked for that time.",
      too_many: "You can be on up to 5 waiting lists at once. Leave one first.",
      already_listed: "You are already on the waiting list for this time.",
      closed_date: "This date is no longer open for booking.",
      bow_unavailable: "This bow is out of service right now.",
      not_member: "This ID is not on the CSU-AC member access list."
    }[r.code];
    if (!r.ok) { showMessage("reservation-message", text || "Could not join the waiting list.", "error"); if (r.code === "slot_free") await loadBooked(); }
    else showMessage("reservation-message", `You are #${r.position} in line. If someone cancels, we will tell you. It is not guaranteed: whoever books first gets the slot.${notifyHint()}`, "success");
    await Promise.all([loadWaitlist(), loadBooked()]);
    renderAll();
  } catch (err) { console.error(err); showMessage("reservation-message", OFFLINE_TEXT, "error"); }
}

async function leaveWaitlist(id) {
  try {
    await srpc("leave_waitlist", { p_id: id });
    await loadWaitlist();
    renderAll();
  } catch (err) { console.error(err); alert(OFFLINE_TEXT); }
}

const IN_APP_BROWSER = /FBAN|FBAV|FB_IAB|Messenger|Instagram|TikTok|Line\/|; wv\)/i.test(navigator.userAgent);
const PUSH_SUPPORTED = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let PUSH_ACTIVE = false;

function notifyHint() {
  if (IN_APP_BROWSER) return " Open this page in Chrome to get alerts.";
  if (!("Notification" in window)) return "";
  return Notification.permission === "granted" ? "" : " Turn on notifications below the waiting list so you get the alert.";
}

function b64ToBytes(b64) {
  const pad = "=".repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

// Subscribe this browser for push alerts (works even when the site is closed, once the optional setup is done).
async function ensurePush(askPermission) {
  if (!PUSH_SUPPORTED || !window.VAPID_PUBLIC_KEY || !currentMember()) return false;
  if (Notification.permission === "default" && askPermission) await Notification.requestPermission();
  if (Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(window.VAPID_PUBLIC_KEY) });
    const { data } = await srpc("save_push_subscription", { p_sub: sub.toJSON() });
    PUSH_ACTIVE = !!(data && data.ok);
  } catch (err) { console.error(err); PUSH_ACTIVE = false; }
  return PUSH_ACTIVE;
}

async function turnOnNotifications() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") await Notification.requestPermission();
  await ensurePush(false);
  renderWaitlist();
}

function renderNotifyBox() {
  const box = byId("notify-box"); if (!box) return;
  box.replaceChildren();
  const line = (text, cls) => { const p = document.createElement("p"); p.className = "notify-line " + (cls || ""); p.textContent = text; box.appendChild(p); return p; };
  if (IN_APP_BROWSER) return void line("Open this page in Chrome (not inside Messenger or Facebook) to get slot alerts.", "warn");
  if (!("Notification" in window)) return void line("This browser cannot show notifications. Keep this page open to see alerts here.", "warn");
  if (Notification.permission === "granted") return void line(PUSH_ACTIVE ? "✓ Notifications are on. We will alert you even when the site is closed." : "✓ Notifications are on. Alerts show while this page is open.", "ok");
  if (Notification.permission === "denied") return void line("Notifications are blocked for this site. Turn them on in your browser's site settings to get alerts.", "warn");
  line("Turn on notifications so we can tell you the moment a slot opens up.");
  const b = document.createElement("button"); b.type = "button"; b.className = "pass-button"; b.textContent = "Turn on notifications";
  b.addEventListener("click", turnOnNotifications); box.appendChild(b);
}

const SHOWN_NOTES = new Set();
function renderWaitlist() {
  const section = byId("waitlist-section"); if (!section) return;
  section.classList.toggle("hidden", !WAITLIST.length);
  const list = byId("my-waitlist"); list.replaceChildren();
  WAITLIST.forEach(w => {
    const card = document.createElement("article"); card.className = "reservation-card";
    const t = document.createElement("strong"); t.textContent = w.bowName || "Bow";
    const d = document.createElement("p"); d.textContent = shortDate(w.date);
    const sl = document.createElement("p"); sl.textContent = slotLabel(w.timeSlot);
    const st = document.createElement("p"); st.className = "res-state res-reserved";
    st.textContent = w.status === "Notified" ? "Slot may be open: book now!" : `#${w.position} in line`;
    const leave = document.createElement("button"); leave.type = "button"; leave.textContent = "Leave list";
    leave.addEventListener("click", () => leaveWaitlist(w.id));
    card.append(t, d, sl, st, leave); list.appendChild(card);
  });
  if (WAITLIST.length) renderNotifyBox();

  // "A slot opened" alert banner
  const banner = byId("notice-banner"); banner.replaceChildren();
  banner.classList.toggle("hidden", !NOTES.length);
  NOTES.slice(0, 3).forEach(n => {
    const row = document.createElement("div"); row.className = "notice-row";
    const msg = document.createElement("p"); msg.textContent = n.body;
    const go = document.createElement("button"); go.type = "button"; go.className = "pass-button"; go.textContent = "Book it now";
    go.addEventListener("click", () => bookFromNote(n));
    row.append(msg, go); banner.appendChild(row);
    // while the page is open and push is not handling it, show a browser notification too
    if (!SHOWN_NOTES.has(n.id)) {
      SHOWN_NOTES.add(n.id);
      if (!PUSH_ACTIVE && "Notification" in window && Notification.permission === "granted") { try { new Notification(n.title, { body: n.body, icon: "CSU_-_AC_Emblem.png" }); } catch {} }
    }
  });
  if (NOTES.length) {
    const dismiss = document.createElement("button"); dismiss.type = "button"; dismiss.className = "text-button"; dismiss.textContent = "Dismiss";
    dismiss.addEventListener("click", async () => { await srpc("mark_notifications_read"); NOTES = []; renderWaitlist(); });
    banner.appendChild(dismiss);
  }
}

async function bookFromNote(n) {
  const d = n.data || {};
  await srpc("mark_notifications_read");
  NOTES = [];
  await Promise.all([loadBooked(), loadWaitlist()]);
  showPage("equipment");
  openReservation(d.bow_id);
  pickDate(d.date);
  if (d.slot && bowIsAvailable(d.bow_id, d.date, d.slot)) { byId("time-slot").value = d.slot; renderSlots(); }
  renderWaitlist();
}

function pickDate(dateString) {
  byId("reservation-date").value = dateString;
  byId("time-slot").value = "";
  const d = parseDate(dateString);
  viewYear = d.getFullYear();
  viewMonth = d.getMonth();
  showMessage("reservation-message", "");
  renderBookingUI();
}

function renderBookingUI() {
  const date = byId("reservation-date").value;
  if (date && !isOpenDate(date)) {   // an officer closed this date while the window was open
    byId("reservation-date").value = "";
    byId("time-slot").value = "";
  }
  renderCalendar();
  renderSlots();
}

// ---------- Screens ----------

function showMessage(id, text, type = "") {
  const element = byId(id);
  if (!element) return;
  element.textContent = text;
  element.className = `form-message ${type}`.trim();
}

const SPLASH_START = Date.now();
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("splash")?.classList.add("go")));
function hideSplash() {
  const s = document.getElementById("splash");
  if (!s || s.dataset.done) return;
  s.dataset.done = "1";
  // show the loading screen for at least 1.6 s so the bar can be seen, then fill it up and fade out
  const wait = Math.max(0, 1600 - (Date.now() - SPLASH_START));
  setTimeout(() => {
    s.classList.add("is-full");
    setTimeout(() => { s.classList.add("is-done"); setTimeout(() => s.remove(), 450); }, 380);
  }, wait);
}
setTimeout(hideSplash, 8000);   // never leave the loading screen up if something is slow

function showScreen(screenId) {
  hideSplash();
  byId("login-screen").classList.toggle("hidden", screenId !== "login-screen");
  byId("app-screen").classList.toggle("hidden", screenId !== "app-screen");
}

function showPage(pageName) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.toggle("hidden", page.id !== `${pageName}-page`);
  });
  document.querySelectorAll(".nav-link[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === pageName);
  });
  if (pageName === "equipment") renderEquipment();
  if (pageName === "announcements") { renderAnnouncements(); loadAnnouncements().then(renderAnnouncements); }
  if (pageName === "merch") { renderMerch(); loadMerch().then(renderMerch); }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- Merch ----------
let MERCH = [];

async function loadMerch() {
  if (!sb) return;
  const { data, error } = await sb.from("merch_items")
    .select("id, name, price, description, image_path, link, sold_out, created_at")
    .eq("hidden", false).order("created_at", { ascending: false });
  MERCH = error ? [] : (data || []);
}

function merchPrice(p) {
  if (p === null || p === undefined || p === "") return "";
  const n = Number(p);
  return Number.isFinite(n) ? "₱" + n.toLocaleString("en-PH", { maximumFractionDigits: 2 }) : "";
}

function renderMerch() {
  const grid = byId("merch-grid");
  grid.replaceChildren();
  byId("merch-empty").classList.toggle("hidden", MERCH.length > 0);
  MERCH.forEach(item => {
    const card = document.createElement("article");
    card.className = "merch-card" + (item.sold_out ? " is-sold-out" : "");
    const pic = document.createElement("div");
    pic.className = "merch-photo";
    if (item.image_path && sb) {
      const img = document.createElement("img");
      img.alt = item.name;
      img.loading = "lazy";
      img.src = sb.storage.from("merch").getPublicUrl(item.image_path).data.publicUrl;
      img.onerror = () => { img.remove(); pic.classList.add("no-photo"); };
      pic.appendChild(img);
    } else pic.classList.add("no-photo");
    if (item.sold_out) { const tag = document.createElement("span"); tag.className = "merch-tag"; tag.textContent = "SOLD OUT"; pic.appendChild(tag); }
    const body = document.createElement("div");
    body.className = "merch-body";
    const title = document.createElement("h3"); title.textContent = item.name;
    const price = document.createElement("p"); price.className = "merch-price"; price.textContent = merchPrice(item.price);
    const desc = document.createElement("p"); desc.className = "merch-desc"; desc.textContent = item.description || "";
    body.append(title, price, desc);
    if (item.sold_out || !/^https:\/\//i.test(item.link || "")) {
      const off = document.createElement("span"); off.className = "button merch-order disabled"; off.textContent = item.sold_out ? "Sold out" : "Unavailable"; body.appendChild(off);
    } else {
      const link = document.createElement("a");
      link.className = "button button-gold merch-order";
      link.href = item.link; link.target = "_blank"; link.rel = "noopener noreferrer";
      link.textContent = "Order on Facebook →";
      body.appendChild(link);
    }
    card.append(pic, body);
    grid.appendChild(card);
  });
}

// ---------- Install as an app ----------
let installEvent = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const installHidden = () => { try { return localStorage.getItem("csuacInstallHidden") === "1"; } catch { return false; } };

function showInstallBar() {
  if (isStandalone() || installHidden()) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!installEvent && !ios) return;
  byId("install-bar").classList.remove("hidden");
  byId("install-app").classList.toggle("hidden", !installEvent);
  byId("install-text").textContent = installEvent
    ? "Install the CSUAC app on your phone for quick access to your reservation pass."
    : "To install the app: tap the Share button, then “Add to Home Screen”.";
}

window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); installEvent = event; showInstallBar(); });
window.addEventListener("appinstalled", () => { installEvent = null; byId("install-bar").classList.add("hidden"); });

const OFFLINE_TEXT = "Could not reach the server. Check your internet connection and try again.";
const NOT_SET_UP_TEXT = "The site is not connected to its database yet. An officer needs to finish the setup in config.js.";

let MY_NAME = "";

let PENDING_ID = "";
let NAME_ONLY = false;

function hideAuthForms() {
  ["login-form", "name-form", "pw-form", "renew-form", "signup-form", "pending-box", "login-alt"].forEach(id => byId(id).classList.add("hidden"));
}

// First time: make a password (and type the full name if nobody has yet).
function showNameStep(memberId, needsName, nameOnly = false) {
  hideAuthForms();
  PENDING_ID = memberId;
  NAME_ONLY = nameOnly;
  byId("pw-fields").classList.toggle("hidden", nameOnly);
  byId("new-password").required = !nameOnly;
  byId("new-password2").required = !nameOnly;
  byId("name-form").querySelector("button[type=submit]").firstChild.textContent = nameOnly ? "Save and continue " : "Create account and continue ";
  byId("name-form").classList.remove("hidden");
  byId("name-for").textContent = memberId;
  byId("name-field").classList.toggle("hidden", !needsName);
  byId("full-name").required = !!needsName;
  byId("full-name").value = "";
  byId("new-password").value = "";
  byId("new-password2").value = "";
  showMessage("name-message", "");
  (needsName ? byId("full-name") : byId("new-password")).focus();
}

// Already has a password.
function showPasswordStep(memberId) {
  hideAuthForms();
  PENDING_ID = memberId;
  byId("pw-form").classList.remove("hidden");
  byId("pw-for").textContent = memberId;
  byId("login-password").value = "";
  showMessage("pw-message", "");
  byId("login-password").focus();
}

function backToLogin() {
  hideAuthForms();
  byId("login-form").classList.remove("hidden");
  byId("login-alt").classList.remove("hidden");
  byId("login-password").value = "";
  byId("new-password").value = "";
  byId("new-password2").value = "";
  showMessage("name-message", "");
  showMessage("pw-message", "");
}

async function finishSignIn(memberId, fullName, token) {
  saveSession(memberId, token, fullName);
  const pickedYear = (byId("login-year") || {}).value || "";
  if (pickedYear && !byId("login-year").disabled) {
    try { await srpc("student_set_year", { p_year: pickedYear }); } catch (e) { /* optional, never blocks sign-in */ }
  }
  if (byId("login-year")) { byId("login-year").value = ""; byId("login-year").disabled = false; byId("login-year").classList.remove("has-year"); }
  if (!fullName) {   // an officer cleared the name: type it once more
    showScreen("login-screen");
    showNameStep(memberId, true, true);
    return;
  }
  MY_NAME = fullName || "";
  showMessage("login-message", "", "");
  await refreshData();
  byId("welcome-id").textContent = MY_NAME || memberId;
  ensurePush(false);
  backToLogin();
  showScreen("app-screen");
  showPage("dashboard");
  renderAll();
}

let YEAR_LOOKUP = 0;
function setupYearBox() {
  const idBox = byId("member-id"), sel = byId("login-year");
  if (!idBox || !sel) return;
  const paint = () => sel.classList.toggle("has-year", !!sel.value);
  sel.addEventListener("change", paint);
  idBox.addEventListener("input", () => {
    const v = idBox.value.trim();
    if (!/^\d{3}-\d{5}$/.test(v)) { sel.disabled = false; return; }
    const n = ++YEAR_LOOKUP;
    sb.rpc("member_status", { p_member_id: v }).then(({ data }) => {
      if (n !== YEAR_LOOKUP || !data || !data.ok) return;
      if (data.year_level) sel.value = data.year_level;
      sel.disabled = !!data.year_locked;
      paint();
    }).catch(() => {});
  });
}
setupYearBox();

async function signIn(memberId) {
  const cleaned = memberId.trim().toUpperCase();
  const button = byId("login-form").querySelector("button[type=submit]");
  if (!sb) {
    showMessage("login-message", NOT_SET_UP_TEXT, "error");
    return;
  }
  if (button) button.disabled = true;
  try {
    const { data: st, error } = await sb.rpc("member_status", { p_member_id: cleaned });
    if (error) throw error;
    if (st && st.code === "pending") { showPending("Waiting for approval", "Your request was sent. An officer will review it. You can sign in once you are approved."); return; }
    if (st && st.code === "inactive") {
      if (st.has_password) { openRenew(true); return; }   // old member who did not renew: go straight to the renewal form
      showMessage("login-message", "Your membership is not active. Please PM the club officers.", "error");
      return;
    }
    if (!st || !st.ok) {
      showMessage("login-message", "This ID is not registered yet. New member? Tap Sign up below. Otherwise check the ID.", "error");
      return;
    }
    showMessage("login-message", "", "");
    if (st.has_password) showPasswordStep(cleaned);
    else showNameStep(cleaned, st.needs_name);
  } catch (err) {
    console.error(err);
    showMessage("login-message", OFFLINE_TEXT, "error");
  } finally {
    if (button) button.disabled = false;
  }
}

async function loginWithPassword(event) {
  event.preventDefault();
  const button = byId("pw-form").querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const { data: r, error } = await sb.rpc("student_login", { p_member_id: PENDING_ID, p_password: byId("login-password").value });
    if (error) throw error;
    if (r.ok) {
      await finishSignIn(PENDING_ID, r.full_name, r.token);
    } else if (r.code === "wrong_password") {
      showMessage("pw-message", `Wrong password. ${r.tries_left} ${r.tries_left === 1 ? "try" : "tries"} left before this ID is locked for a few minutes.`, "error");
    } else if (r.code === "locked") {
      showMessage("pw-message", `Too many wrong tries. This ID is locked for ${r.minutes} more ${r.minutes === 1 ? "minute" : "minutes"}. If you forgot your password, ask an officer to reset it.`, "error");
    } else if (r.code === "inactive") {
      showMessage("pw-message", "Your membership is not active. Please PM the club officers.", "error");
    } else if (r.code === "pending") {
      showPending("Waiting for approval", "Your request was sent. An officer will review it. You can sign in once you are approved.");
    } else if (r.code === "no_password") {
      showNameStep(PENDING_ID, false);
    } else {
      showMessage("pw-message", "This ID is not on the CSU-AC member access list.", "error");
    }
  } catch (err) {
    console.error(err);
    showMessage("pw-message", OFFLINE_TEXT, "error");
  } finally {
    button.disabled = false;
  }
}

async function saveName(event) {
  event.preventDefault();
  const button = byId("name-form").querySelector("button[type=submit]");
  if (NAME_ONLY) {
    button.disabled = true;
    try {
      const { data: r, error } = await srpc("set_my_name", { p_name: byId("full-name").value });
      if (error) { if (error.expired) return; throw error; }
      if (r.ok || r.code === "already_set") await finishSignIn(PENDING_ID, r.full_name, currentToken());
      else showMessage("name-message", "Please type your full name: first and last name, letters only (no numbers or symbols).", "error");
    } catch (err) { console.error(err); showMessage("name-message", OFFLINE_TEXT, "error"); }
    finally { button.disabled = false; }
    return;
  }
  const p1 = byId("new-password").value, p2 = byId("new-password2").value;
  if (p1.length < 3) { showMessage("name-message", "Your password needs at least 3 characters.", "error"); return; }
  if (p1 !== p2) { showMessage("name-message", "The two passwords do not match. Type them again.", "error"); return; }
  button.disabled = true;
  try {
    const { data: r, error } = await sb.rpc("student_signup", { p_member_id: PENDING_ID, p_name: byId("full-name").value, p_password: p1 });
    if (error) throw error;
    if (r.ok) {
      await finishSignIn(PENDING_ID, r.full_name, r.token);
    } else if (r.code === "invalid_name") {
      showMessage("name-message", "Please type your full name: first and last name, letters only (no numbers or symbols).", "error");
    } else if (r.code === "invalid_password") {
      showMessage("name-message", "Your password needs 3 to 72 characters.", "error");
    } else if (r.code === "inactive") {
      showMessage("name-message", "Your membership is not active. Please PM the club officers.", "error");
    } else if (r.code === "already_set") {
      showPasswordStep(PENDING_ID);
      showMessage("pw-message", "This ID already has a password. Type it here.", "error");
    } else {
      showMessage("name-message", "This ID is not on the CSU-AC member access list.", "error");
    }
  } catch (err) {
    console.error(err);
    showMessage("name-message", OFFLINE_TEXT, "error");
  } finally {
    button.disabled = false;
  }
}

// ----- Renew membership / new member sign-up -----
function showPending(title, text) {
  hideAuthForms();
  byId("pending-title").textContent = title; byId("pending-text").textContent = text;
  byId("pending-box").classList.remove("hidden");
}
async function openRenew(fromInactive) {
  if (fromInactive !== true) fromInactive = false;
  hideAuthForms(); byId("renew-form").classList.remove("hidden");
  showMessage("rn-message", "");
  byId("rn-id").value = byId("member-id").value.trim(); byId("rn-pw").value = "";
  byId("rn-note").textContent = "";
  if (!sb) return;
  try {
    const { data } = await sb.rpc("renewal_status");
    if (data && data.open) byId("rn-note").textContent = `Renewal is open until ${data.end}. You will be approved right away.`;
    else if (fromInactive) byId("rn-note").textContent = "Your renewal is late. Type your password, program and year level. An officer will approve it before you can book.";
    else byId("rn-note").textContent = "Renewal is not open right now. Your request will be sent to an officer for approval.";
  } catch (e) { /* the note is optional */ }
}
function openSignup() {
  hideAuthForms(); byId("signup-form").classList.remove("hidden");
  showMessage("su-message", ""); byId("su-id").value = byId("member-id").value.trim();
}
async function submitRenew(e) {
  e.preventDefault();
  const btn = byId("renew-form").querySelector("button[type=submit]"); btn.disabled = true;
  try {
    const { data: r, error } = await sb.rpc("student_request_renewal", { p_member_id: byId("rn-id").value, p_password: byId("rn-pw").value, p_program: byId("rn-program").value, p_year: byId("rn-year").value });
    if (error) throw error;
    if (r.ok && r.status === "approved") { showPending("You are renewed", "Your membership is active again. You can sign in now."); }
    else if (r.ok) showPending("Waiting for approval", "Renewal sent. An officer will approve it. You can sign in once you are approved.");
    else if (r.code === "wrong_password") showMessage("rn-message", `Wrong password. ${r.tries_left} ${r.tries_left === 1 ? "try" : "tries"} left.`, "error");
    else if (r.code === "locked") showMessage("rn-message", `Too many wrong tries. Try again in ${r.minutes} ${r.minutes === 1 ? "minute" : "minutes"}.`, "error");
    else if (r.code === "no_password") showMessage("rn-message", "This ID has no account yet. Go back and sign in to create one.", "error");
    else if (r.code === "already_active") showMessage("rn-message", "Your membership is already active. Just sign in.", "error");
    else if (r.code === "not_member") showMessage("rn-message", "This ID is not registered. New member? Go back and tap Sign up.", "error");
    else showMessage("rn-message", "Please fill in your program and year level.", "error");
  } catch (err) { console.error(err); showMessage("rn-message", OFFLINE_TEXT, "error"); }
  finally { btn.disabled = false; }
}
async function submitSignup(e) {
  e.preventDefault();
  const p1 = byId("su-pw").value, p2 = byId("su-pw2").value;
  if (p1.length < 3) { showMessage("su-message", "Your password needs at least 3 characters.", "error"); return; }
  if (p1 !== p2) { showMessage("su-message", "The two passwords do not match.", "error"); return; }
  const btn = byId("signup-form").querySelector("button[type=submit]"); btn.disabled = true;
  try {
    const { data: r, error } = await sb.rpc("student_request_signup", { p_member_id: byId("su-id").value, p_name: byId("su-name").value, p_program: byId("su-program").value, p_year: byId("su-year").value, p_password: p1 });
    if (error) throw error;
    if (r.ok) showPending("Waiting for approval", "Sign-up sent. An officer will check your ID and approve you. You can sign in once you are approved.");
    else if (r.code === "pending") showPending("Waiting for approval", "This ID already sent a request. Please wait for an officer.");
    else if (r.code === "exists") showMessage("su-message", "This ID is already registered. Go back and sign in, or tap Renew membership.", "error");
    else if (r.code === "invalid_id") showMessage("su-message", "Type your ID like 261-00000.", "error");
    else if (r.code === "invalid_name") showMessage("su-message", "Type your full name: first and last name, letters only.", "error");
    else if (r.code === "busy") showMessage("su-message", "Too many requests are waiting. Please ask an officer.", "error");
    else showMessage("su-message", "Please fill in every box, including program and year level.", "error");
  } catch (err) { console.error(err); showMessage("su-message", OFFLINE_TEXT, "error"); }
  finally { btn.disabled = false; }
}
function setupRenewSignup() {
  byId("open-renew").addEventListener("click", openRenew);
  byId("open-signup").addEventListener("click", openSignup);
  ["rn-back", "su-back", "pending-back"].forEach(id => byId(id).addEventListener("click", backToLogin));
  byId("renew-form").addEventListener("submit", submitRenew);
  byId("signup-form").addEventListener("submit", submitSignup);
  // "Renew membership" is shown only on the renewal dates the officers set
  byId("open-renew").classList.add("hidden");
  refreshRenewButton();
  setInterval(refreshRenewButton, 60000);
}
async function refreshRenewButton() {
  if (!sb) return;
  try {
    const { data } = await sb.rpc("renewal_status");
    byId("open-renew").classList.toggle("hidden", !(data && data.open));
  } catch (e) { /* stays hidden if we cannot tell */ }
}
setupRenewSignup();

function signOut() {
  const id = currentMember(), token = currentToken();
  if (sb && id && token) sb.rpc("student_logout", { p_member_id: id, p_token: token }).then(() => {}, () => {});
  forgetMember();
  RESERVATIONS = []; WAITLIST = []; NOTES = [];
  byId("member-id").value = "";
  MY_NAME = "";
  backToLogin();
  showScreen("login-screen");
}

// A bow is unavailable only when SQL 12 says so (older databases have no such column).
const bowUnavailable = bow => bow && bow.bookable === false;
const bowUnavailableText = bow => bow.condition === "Damaged" ? "Damaged. Not bookable" : "Under maintenance. Not bookable";

function openReservation(bowId) {
  const bow = BOWS.find(item => item.id === Number(bowId));
  if (bow && bowUnavailable(bow)) { alert(`${bow.name} cannot be booked right now (${bowUnavailableText(bow).toLowerCase()}). Please choose another bow.`); return; }
  if (!bow) { alert("This bow is no longer available. Refresh the page and choose another bow."); renderEquipment(); return; }
  selectedBowId = bow.id;
  byId("selected-bow-id").value = bow.id;
  byId("modal-title").textContent = `Reserve ${bow.name}.`;
  const modalImage = byId("modal-bow-image");
  const pic = bowPicture(bow);
  modalImage.src = pic.src;
  modalImage.parentElement.style.background = pic.bg;
  modalImage.alt = `${bow.name} (${bow.type} bow)`;
  byId("modal-bow-description").textContent = `${bow.type} • ${bow.weight} • ${bow.location}`;
  byId("reservation-date").value = "";
  byId("time-slot").value = "";
  showMessage("reservation-message", "");
  // Start on the first open date, so most students only need to pick a time.
  const firstOpen = Array.from(OPEN_DATES).filter(d => isOpenDate(d) && dateHasFreeSlot(bow.id, d)).sort()[0];
  const anyOpen = Array.from(OPEN_DATES).filter(isOpenDate).sort()[0];
  const startDate = firstOpen ? parseDate(firstOpen) : anyOpen ? parseDate(anyOpen) : new Date();
  viewYear = startDate.getFullYear();
  viewMonth = startDate.getMonth();
  byId("reservation-modal").classList.remove("hidden");
  if (firstOpen) byId("reservation-date").value = firstOpen;
  renderBookingUI();
  // Make sure the numbers are fresh, in case someone booked or an officer changed the dates a moment ago.
  Promise.all([loadBooked(), loadOpenDates()]).then(renderBookingUI).catch(() => {});
}

function closeReservation() {
  byId("reservation-modal").classList.add("hidden");
}

async function makeReservation(event) {
  event.preventDefault();
  const memberId = currentMember();
  const bowId = Number(byId("selected-bow-id").value);
  const date = byId("reservation-date").value;
  const timeSlot = byId("time-slot").value;
  const submit = byId("reservation-form").querySelector("button[type=submit]");

  if (!memberId) {
    showMessage("reservation-message", "Please sign in first.", "error");
    return;
  }
  if (!date) {
    showMessage("reservation-message", "Choose a date marked with a dot.", "error");
    return;
  }
  if (!TIME_SLOTS.includes(timeSlot)) {
    showMessage("reservation-message", "Choose a time slot.", "error");
    return;
  }
  if (!bowIsAvailable(bowId, date, timeSlot)) {
    renderBookingUI();
    showMessage("reservation-message", "This bow is already reserved for that date and time. Choose another slot or bow.", "error");
    return;
  }

  if (submit) submit.disabled = true;
  try {
    // The database makes the final decision (member check, cooldown, double booking).
    const { data: result, error } = await srpc("make_reservation", {
      p_bow_id: bowId, p_date: date, p_slot: timeSlot
    });
    if (error) { if (error.expired) return; throw error; }

    if (!result.ok) {
      if (result.code === "weekly_limit") {
        showMessage("reservation-message", `You already have ${result.limit} bookings for the week of ${formatFriendlyDate(result.week_start)} to ${formatFriendlyDate(result.week_end)}. That is the limit. You can book again from ${formatFriendlyDate(result.next_week_start)}. If you missed a booking for a valid reason, ask an officer to reset your limit.`, "error");
      } else if (result.code === "same_slot") {
        showMessage("reservation-message", "You already have a bow booked for that date and time. You can only book one bow per time slot. Pick a different time.", "error");
      } else if (result.code === "taken") {
        showMessage("reservation-message", "Someone just reserved this bow for that time. Choose another slot or bow.", "error");
      } else if (result.code === "not_member") {
        showMessage("reservation-message", "This ID is not on the member list anymore. Please sign in again.", "error");
      } else if (result.code === "bow_unavailable") {
        showMessage("reservation-message", "This bow was just taken out of service (damaged or under maintenance). Please choose another bow.", "error");
      } else if (result.code === "past_date" || result.code === "closed_date") {
        showMessage("reservation-message", "That date is not open for booking. Choose a date marked with a dot.", "error");
      } else {
        showMessage("reservation-message", "This reservation could not be made. Refresh the page and try again.", "error");
      }
      await Promise.all([loadBooked(), loadMine(), loadOpenDates()]).catch(() => {});
      renderAll();
      return;
    }

    showMessage("reservation-message", `Reservation confirmed! That is booking ${result.week_count} of ${result.week_limit} for that week.`, "success");
    await Promise.all([loadBooked(), loadMine()]);
    renderAll();
    setTimeout(closeReservation, 700);
  } catch (err) {
    console.error(err);
    showMessage("reservation-message", OFFLINE_TEXT, "error");
  } finally {
    if (submit) submit.disabled = false;
  }
}

let CANCEL_ID = null;

function cancelReservation(id) {
  const item = RESERVATIONS.find(reservation => reservation.id === id);
  if (!item || item.memberId !== currentMember()) return;
  if (item.date < localDateString()) {
    alert("Past reservations can no longer be cancelled.");
    return;
  }
  CANCEL_ID = id;
  byId("cancel-reason").value = "";
  showMessage("cancel-message", "");
  byId("cancel-what").textContent = `${item.bowName}, ${item.date}, ${slotLabel(item.timeSlot)}`;
  byId("cancel-modal").classList.remove("hidden");
  byId("cancel-reason").focus();
}

async function confirmCancel(event) {
  event.preventDefault();
  const reason = byId("cancel-reason").value.trim();
  if (reason.length < 3) { showMessage("cancel-message", "Please tell us why you are cancelling (a few words is enough).", "error"); return; }
  const button = byId("cancel-form").querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const { data: result, error } = await srpc("cancel_reservation", { p_id: CANCEL_ID, p_reason: reason });
    if (error) { if (error.expired) return; throw error; }
    byId("cancel-modal").classList.add("hidden");
    if (!result.ok) {
      alert(result.code === "reason_required" ? "Please give a reason for cancelling." : "This reservation can no longer be cancelled.");
    } else alert(result.credit_restored
      ? "Reservation cancelled. Your booking credit for that week was given back."
      : `Reservation cancelled. Because it was less than ${result.restore_hours} hours before the time slot, it still counts toward your weekly limit. If you had a valid reason, ask an officer.`);
    await Promise.all([loadBooked(), loadMine()]);
    renderAll();
  } catch (err) {
    console.error(err);
    showMessage("cancel-message", OFFLINE_TEXT, "error");
  } finally {
    button.disabled = false;
  }
}

// ---------- Rendering ----------

// Monday to Sunday of the week that contains `d`, as YYYY-MM-DD strings.
function weekRange(d) {
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return [localDateString(mon), localDateString(sun)];
}

function renderDashboard() {
  renderAnnouncements();
  const memberId = currentMember();
  byId("welcome-id").textContent = MY_NAME || memberId || "Archer";
  const all = RESERVATIONS.slice();
  const active = all.filter(item => item.status === "Reserved");
  const wk = weekRange(new Date());
  const used = all.filter(item => item.date >= wk[0] && item.date <= wk[1]
    && !(item.status === "Cancelled" && item.creditRestored)).length;
  byId("rule-count").textContent = String(Math.min(used, 2));
  byId("rule-progress").style.width = Math.min(100, used / 2 * 100) + "%";

  const upcoming = active
    .filter(item => item.date >= localDateString())
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot))[0];

  const next = byId("next-booking");
  next.replaceChildren();
  if (!upcoming) {
    const icon = document.createElement("div");
    icon.className = "booking-icon";
    icon.textContent = "◇";
    const info = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = "No booking yet";
    const description = document.createElement("p");
    description.textContent = "Choose a bow and reserve your next practice.";
    info.append(title, description);
    const button = document.createElement("button");
    button.className = "text-button";
    button.textContent = "Explore  ›";
    button.dataset.page = "equipment";
    button.addEventListener("click", () => showPage("equipment"));
    next.append(icon, info, button);
  } else {
    const bow = BOWS.find(item => item.id === Number(upcoming.bowId));
    const icon = document.createElement("div");
    icon.className = "booking-icon";
    icon.textContent = "▦";
    const info = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = bow ? bow.name : (upcoming.bowName || "Removed bow");
    const description = document.createElement("p");
    description.textContent = `${shortDate(upcoming.date)} · ${slotLabel(upcoming.timeSlot)}`;
    info.append(title, description);
    next.append(icon, info);
  }

  const list = byId("my-reservations");
  list.replaceChildren();
  // Only current bookings stay on the dashboard: soonest first. Everything else lives in "Booking history".
  const current = all.filter(item => ["Reserved", "Picked up", "Overdue"].includes(reservationState(item)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));
  if (!current.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = all.length ? "No upcoming bookings. Your past bookings are in Booking history." : "Your reservations will appear here once you book equipment.";
    list.appendChild(empty);
    return;
  }
  current.forEach(item => list.appendChild(reservationCard(item)));
}

function reservationCard(item) {
  const bow = BOWS.find(entry => entry.id === Number(item.bowId));
  const card = document.createElement("article");
  card.className = "reservation-card";
  const title = document.createElement("strong");
  title.textContent = bow ? bow.name : (item.bowName || "Removed bow");
  const date = document.createElement("p");
  date.textContent = shortDate(item.date);
  const slot = document.createElement("p");
  slot.textContent = slotLabel(item.timeSlot);
  const status = document.createElement("p");
  const state = reservationState(item);
  status.textContent = state;
  status.className = "res-state res-" + state.toLowerCase().replace(" ", "-");
  card.append(title, date, slot, status);
  if ((state === "Reserved" || state === "Picked up") && item.passToken) {
    const pass = document.createElement("button");
    pass.textContent = "Show QR pass";
    pass.type = "button";
    pass.className = "pass-button";
    pass.addEventListener("click", () => showPass(item));
    card.appendChild(pass);
  }
  if (state === "Reserved" && item.date >= localDateString()) {
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.type = "button";
    cancel.addEventListener("click", () => cancelReservation(item.id));
    card.appendChild(cancel);
  }
  return card;
}

// ---------- Booking history ----------
let historyFilter = "All";
function renderHistory() {
  const chips = byId("history-filters");
  chips.replaceChildren();
  ["All", "Completed", "Cancelled", "Missed", "Upcoming"].forEach(name => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = name; b.className = "chip" + (historyFilter === name ? " active" : "");
    b.addEventListener("click", () => { historyFilter = name; renderHistory(); });
    chips.appendChild(b);
  });
  const group = state => ({ Returned: "Completed", "Picked up": "Completed", Cancelled: "Cancelled", Missed: "Missed", Overdue: "Completed", Reserved: "Upcoming" }[state]);
  const rows = RESERVATIONS.slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.timeSlot.localeCompare(a.timeSlot))
    .filter(item => historyFilter === "All" || group(reservationState(item)) === historyFilter);
  const list = byId("history-list");
  list.replaceChildren();
  if (!rows.length) { const p = document.createElement("p"); p.className = "muted"; p.textContent = "Nothing here yet."; list.appendChild(p); return; }
  rows.forEach(item => list.appendChild(reservationCard(item)));
}

// ---------- Three-line menu: Your Info, Booking History, Theme, Sign out ----------
function applyTheme(name) {
  const root = document.documentElement;
  if (!name || name === "green") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", name);
  try { localStorage.setItem("csuac-theme", name || "green"); } catch (e) { /* private mode: just not remembered */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", name === "light" ? "#f3f6f4" : name === "red" ? "#0a0306" : name === "purple" ? "#06030d" : "#030906");
  document.querySelectorAll("[data-theme-pick]").forEach(b => b.classList.toggle("on", b.dataset.themePick === (name || "green")));
}
function currentThemeName() { return document.documentElement.getAttribute("data-theme") || "green"; }

function setupUserMenu() {
  const menu = byId("user-menu"), btn = byId("menu-btn");
  document.body.appendChild(menu);   // outside the header so the header's effects cannot clip it
  const close = () => { menu.classList.add("hidden"); btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", e => { e.stopPropagation(); const open = menu.classList.contains("hidden"); if (open) menu.style.top = Math.round(btn.getBoundingClientRect().bottom + 8) + "px"; menu.classList.toggle("hidden", !open); btn.setAttribute("aria-expanded", String(open)); });
  document.addEventListener("click", e => { if (!menu.contains(e.target) && e.target !== btn) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  byId("menu-info").addEventListener("click", () => { close(); openInfo(); });
  byId("menu-history").addEventListener("click", () => { close(); openHistory(); });
  byId("menu-theme").addEventListener("click", () => { close(); applyTheme(currentThemeName()); byId("theme-modal").classList.remove("hidden"); });
  byId("sign-out").addEventListener("click", () => { close(); signOut(); });
  byId("close-info").addEventListener("click", () => byId("info-modal").classList.add("hidden"));
  byId("close-theme").addEventListener("click", () => byId("theme-modal").classList.add("hidden"));
  ["info-modal", "theme-modal"].forEach(id => byId(id).addEventListener("click", e => { if (e.target === byId(id)) byId(id).classList.add("hidden"); }));
  document.querySelectorAll("[data-theme-pick]").forEach(b => b.addEventListener("click", () => applyTheme(b.dataset.themePick)));
  byId("info-year").addEventListener("change", saveInfoYear);
  byId("info-program").addEventListener("change", saveInfoProgram);
  byId("info-program").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
  byId("info-pw-toggle").addEventListener("click", () => byId("info-pw-form").classList.toggle("hidden"));
  byId("info-pw-form").addEventListener("submit", changePassword);
  applyTheme(currentThemeName());
}

async function openInfo() {
  byId("info-modal").classList.remove("hidden");
  byId("info-message").textContent = ""; byId("pw-change-message").textContent = "";
  byId("info-pw-form").classList.add("hidden"); byId("info-pw-form").reset();
  byId("info-name").textContent = MY_NAME || "…"; byId("info-id").textContent = currentMember() || "";
  byId("info-program").value = "";
  const { data } = await srpc("student_my_info");
  if (!data || !data.ok) return;
  byId("info-name").textContent = data.full_name || MY_NAME || "—";
  byId("info-program").value = data.program || "";
  byId("info-year").value = data.year_level || "";
  byId("info-year").disabled = !!data.year_locked;          // locked: greyed out, no message
  byId("info-program").disabled = !!data.year_locked;
  INFO_SAVED_PROGRAM = data.program || "";
}

let INFO_SAVED_PROGRAM = "";
async function saveInfoYear() {            // saves automatically when the year is picked
  const y = byId("info-year").value; if (!y) return;
  const { data, error } = await srpc("student_set_year", { p_year: y });
  if (error) { if (!error.expired) showMessage("info-message", "Could not save. Check your internet and try again.", "error"); return; }
  if (data && data.ok) showMessage("info-message", "Saved.", "success"); else showMessage("info-message", "Could not save your year level.", "error");
}
async function saveInfoProgram() {         // saves automatically when they leave the box or press Enter
  const el = byId("info-program"), p = el.value.trim().toUpperCase();
  if (!p || p === INFO_SAVED_PROGRAM.toUpperCase()) { if (!p) el.value = INFO_SAVED_PROGRAM; return; }
  const { data, error } = await srpc("student_set_program", { p_program: p });
  if (error) { if (!error.expired) showMessage("info-message", "Could not save. Check your internet and try again.", "error"); return; }
  if (data && data.ok) { INFO_SAVED_PROGRAM = data.program; el.value = data.program; showMessage("info-message", "Saved.", "success"); }
  else showMessage("info-message", "Could not save your program.", "error");
}

async function changePassword(e) {
  e.preventDefault();
  const o = byId("pw-old").value, n = byId("pw-new").value, n2 = byId("pw-new2").value;
  if (!o) return showMessage("pw-change-message", "Type your current password.", "error");
  if (n.length < 3) return showMessage("pw-change-message", "The new password needs at least 3 characters.", "error");
  if (n !== n2) return showMessage("pw-change-message", "The two new passwords do not match.", "error");
  const { data, error } = await srpc("student_change_password", { p_old: o, p_new: n });
  if (error) { if (!error.expired) showMessage("pw-change-message", "Could not change it. Check your internet and try again.", "error"); return; }
  if (data && data.ok) { byId("info-pw-form").reset(); byId("info-pw-form").classList.add("hidden"); showMessage("info-message", "Password changed. Other devices were signed out.", "success"); return; }
  if (data && data.code === "wrong_password") return showMessage("pw-change-message", `Current password is wrong. ${data.tries_left} ${data.tries_left === 1 ? "try" : "tries"} left.`, "error");
  if (data && data.code === "locked") return showMessage("pw-change-message", `Too many wrong tries. Try again in ${data.minutes} minute${data.minutes === 1 ? "" : "s"}.`, "error");
  showMessage("pw-change-message", "That password is not allowed. Use 3 to 72 characters.", "error");
}

function openHistory() { historyFilter = "All"; renderHistory(); byId("history-modal").classList.remove("hidden"); }
function closeHistory() { byId("history-modal").classList.add("hidden"); }

// ---------- Announcements ----------
let ANNOUNCEMENTS = [], announceAll = false;
async function loadAnnouncements() {
  if (!sb) return;
  const { data, error } = await sb.from("announcements")
    .select("id, title, body, image_paths, pinned, placement, created_at")
    .order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(50);
  ANNOUNCEMENTS = error ? [] : (data || []);
}
function openPhoto(url, alt) {
  const box = byId("photo-viewer");
  const img = byId("photo-viewer-img");
  img.src = url; img.alt = alt || "";
  box.classList.remove("hidden");
}
function closePhoto() { byId("photo-viewer").classList.add("hidden"); byId("photo-viewer-img").removeAttribute("src"); }

function announceCards(list, items) {
  list.replaceChildren();
  items.forEach(item => {
    const card = document.createElement("article");
    card.className = "announce-card" + (item.pinned ? " is-pinned" : "");
    const head = document.createElement("div"); head.className = "announce-head";
    const title = document.createElement("h3"); title.textContent = item.title;
    if (item.pinned) { const pin = document.createElement("span"); pin.className = "announce-pin"; pin.textContent = "PINNED"; head.appendChild(pin); }
    head.appendChild(title);
    const when = document.createElement("small");
    when.textContent = new Date(item.created_at).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
    const body = document.createElement("p"); body.className = "announce-body"; body.textContent = item.body;
    card.append(head, when, body);
    if ((item.image_paths || []).length && sb) {
      const pics = document.createElement("div"); pics.className = "announce-pics";
      item.image_paths.forEach(path => {
        const url = sb.storage.from("announcements").getPublicUrl(path).data.publicUrl;
        const a = document.createElement("a"); a.href = url; a.className = "announce-pic"; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.style.setProperty("--pic", `url("${url}")`);
        const img = document.createElement("img"); img.src = url; img.alt = "Photo for " + item.title; img.loading = "lazy";
        img.onerror = () => a.remove();
        a.addEventListener("click", event => { event.preventDefault(); openPhoto(url, img.alt); });
        a.appendChild(img); pics.appendChild(a);
      });
      card.appendChild(pics);
    }
    list.appendChild(card);
  });
}
function renderAnnouncements() {
  const section = byId("announce-section");
  if (!section) return;
  const forDash = ANNOUNCEMENTS.filter(n => n.placement !== "tab");
  const forTab = ANNOUNCEMENTS.filter(n => n.placement !== "dashboard");
  section.classList.toggle("hidden", !forDash.length);
  announceCards(byId("announce-list"), announceAll ? forDash : forDash.slice(0, 3));
  const more = byId("announce-more");
  more.classList.toggle("hidden", forDash.length <= 3);
  more.textContent = announceAll ? "Show fewer" : `Show all (${forDash.length}) →`;
  announceCards(byId("announce-tab-list"), forTab);
  byId("announce-tab-empty").classList.toggle("hidden", forTab.length > 0);
}

function renderEquipment() {
  const list = byId("equipment-list");
  if (!list) return;
  list.replaceChildren();
  const filtered = BOWS.filter(bow => activeFilter === "All" || bow.type === activeFilter);
  byId("bow-count").textContent = `${filtered.length} bow${filtered.length === 1 ? "" : "s"} in collection`;

  filtered.forEach(bow => {
    const card = document.createElement("article");
    card.className = "equipment-card";

    const art = document.createElement("div");
    art.className = "bow-art";
    const label = document.createElement("span");
    label.className = "bow-label";
    label.textContent = `${bow.type.toUpperCase()} BOW`;
    const picture = document.createElement("img");
    picture.className = "bow-photo";
    const pic = bowPicture(bow);
    picture.src = pic.src;
    art.style.background = pic.bg;
    picture.alt = `${bow.name} (${bow.type} bow)`;
    picture.loading = "lazy";
    art.append(label, picture);

    const info = document.createElement("div");
    info.className = "equipment-info";
    const isReservedNow = BOOKED.some(item =>
      item.bowId === Number(bow.id) && item.date === localDateString()
    );
    const availability = document.createElement("div");
    availability.className = "availability";
    const dot = document.createElement("i");
    dot.className = `dot ${isReservedNow ? "reserved-dot" : "available-dot"}`;
    const status = document.createElement("span");
    const down = bowUnavailable(bow);
    if (down) dot.className = "dot reserved-dot";
    status.textContent = down ? bowUnavailableText(bow) : (isReservedNow ? "Reserved today" : "Available");
    availability.append(dot, status);

    const title = document.createElement("h3");
    title.textContent = bow.name;
    if (bow.equipment_code) { const code = document.createElement("small"); code.className = "equipment-code"; code.textContent = bow.equipment_code; title.appendChild(code); }
    const description = document.createElement("p");
    description.textContent = bow.description;

    const meta = document.createElement("div");
    meta.className = "equipment-meta";
    const weight = document.createElement("div");
    const weightLabel = document.createElement("small");
    weightLabel.textContent = "DRAW WEIGHT";
    const weightValue = document.createElement("span");
    weightValue.textContent = bow.weight;
    weight.append(weightLabel, weightValue);
    const location = document.createElement("div");
    const locationLabel = document.createElement("small");
    locationLabel.textContent = "LOCATION";
    const locationValue = document.createElement("span");
    locationValue.textContent = bow.location;
    location.append(locationLabel, locationValue);
    meta.append(weight, location);

    const button = document.createElement("button");
    button.className = "button button-outline";
    button.type = "button";
    button.textContent = bowUnavailable(bow) ? "Not available right now" : "Reserve this bow  →";
    if (bowUnavailable(bow)) { button.disabled = true; card.classList.add("is-down"); }
    button.addEventListener("click", () => openReservation(bow.id));

    info.append(availability, title, description, meta, button);
    card.append(art, info);
    list.appendChild(card);
  });
}

// ---------- Start-up ----------

function dataSignature() {
  try { return JSON.stringify([BOWS, BOOKED, RESERVATIONS, WAITLIST, NOTES, [...OPEN_DATES], ANNOUNCEMENTS, new Date().toDateString()]); } catch { return String(Math.random()); }
}

async function periodicRefresh() {
  if (!sb || !currentMember() || document.hidden) return;
  try {
    const before = dataSignature();
    await refreshData();
    if (dataSignature() !== before) renderAll();   // only redraw when something actually changed (no flicker / re-animation)
  } catch (err) {
    console.error(err);
  }
}

async function startUp() {
  if (!sb) {
    showScreen("login-screen");
    showMessage("login-message", NOT_SET_UP_TEXT, "error");
    return;
  }
  const savedMember = currentMember();
  try {
    await loadBows();
    if (savedMember && currentToken()) {
      MY_NAME = (() => { try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; } })();
      await Promise.all([loadBooked(), loadMine(), loadOpenDates()]);
      if (!currentMember()) return;   // the session had ended; sessionEnded() already showed the sign-in screen
      if (!MY_NAME) { showScreen("login-screen"); showNameStep(savedMember, true, true); return; }
      byId("welcome-id").textContent = MY_NAME || savedMember;
      showScreen("app-screen");
      showPage("dashboard");
      renderAll();
      return;
    }
    if (savedMember) forgetMember();
  } catch (err) {
    if (err && err.expired) return;
    console.error(err);
    showMessage("login-message", OFFLINE_TEXT, "error");
  }
  showScreen("login-screen");
}

document.addEventListener("DOMContentLoaded", () => {
  byId("login-form").addEventListener("submit", event => {
    event.preventDefault();
    signIn(byId("member-id").value);
  });

  byId("close-pass").addEventListener("click", () => byId("pass-modal").classList.add("hidden"));
  byId("pass-modal").addEventListener("click", event => { if (event.target === byId("pass-modal")) byId("pass-modal").classList.add("hidden"); });
  byId("name-form").addEventListener("submit", saveName);
  byId("pw-form").addEventListener("submit", loginWithPassword);
  byId("install-app").addEventListener("click", async () => {
    if (!installEvent) return;
    installEvent.prompt();
    try { await installEvent.userChoice; } catch {}
    installEvent = null;
    byId("install-bar").classList.add("hidden");
  });
  byId("install-dismiss").addEventListener("click", () => {
    byId("install-bar").classList.add("hidden");
    try { localStorage.setItem("csuacInstallHidden", "1"); } catch {}
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  showInstallBar();
  byId("pw-back").addEventListener("click", backToLogin);
  byId("cancel-form").addEventListener("submit", confirmCancel);
  byId("cancel-close").addEventListener("click", () => byId("cancel-modal").classList.add("hidden"));
  document.querySelectorAll(".reason-chip").forEach(chip => chip.addEventListener("click", () => { byId("cancel-reason").value = chip.textContent; }));
  document.querySelectorAll(".show-pw").forEach(box => box.addEventListener("change", () => {
    box.closest("form").querySelectorAll("input[data-pw]").forEach(inp => { inp.type = box.checked ? "text" : "password"; });
  }));

  byId("name-back").addEventListener("click", backToLogin);
  byId("reservation-form").addEventListener("submit", makeReservation);
  byId("cal-prev").addEventListener("click", () => {
    viewMonth--; if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderCalendar();
  });
  byId("cal-next").addEventListener("click", () => {
    viewMonth++; if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    renderCalendar();
  });
  byId("close-modal").addEventListener("click", closeReservation);
  byId("reservation-modal").addEventListener("click", event => {
    if (event.target === byId("reservation-modal")) closeReservation();
  });

  byId("photo-viewer").addEventListener("click", closePhoto);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closePhoto(); });
  setupUserMenu();
  byId("open-history").addEventListener("click", openHistory);
  byId("close-history").addEventListener("click", closeHistory);
  byId("history-modal").addEventListener("click", e => { if (e.target === byId("history-modal")) closeHistory(); });
  byId("announce-more").addEventListener("click", () => { announceAll = !announceAll; renderAnnouncements(); });
  document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      const page = button.dataset.page;
      if (page) showPage(page);
    });
  });

  document.querySelectorAll(".filter-button").forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      document.querySelectorAll(".filter-button").forEach(item => item.classList.toggle("active", item === button));
      renderEquipment();
    });
  });

  // Officer sign-in uses a real account (email + password) checked by Supabase.
  byId("officer-access").addEventListener("click", () => {
    byId("officer-password").value = "";
    showMessage("officer-message", "");
    byId("officer-modal").classList.remove("hidden");
  });
  byId("close-officer-modal").addEventListener("click", () => byId("officer-modal").classList.add("hidden"));
  byId("officer-modal").addEventListener("click", event => {
    if (event.target === byId("officer-modal")) byId("officer-modal").classList.add("hidden");
  });

  byId("officer-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!sb) {
      showMessage("officer-message", NOT_SET_UP_TEXT, "error");
      return;
    }
    const button = byId("officer-form").querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({
        email: byId("officer-email").value.trim(),
        password: byId("officer-password").value
      });
      if (error) {
        showMessage("officer-message", "Incorrect email or password. Please try again.", "error");
        return;
      }
      window.location.href = "admin.html";
    } catch (err) {
      console.error(err);
      showMessage("officer-message", OFFLINE_TEXT, "error");
    } finally {
      button.disabled = false;
    }
  });

  startUp();
  setInterval(periodicRefresh, REFRESH_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) periodicRefresh(); });
});
