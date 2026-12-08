/*
  CSU Archery Club Equipment Reservations
  Member side. Data lives in Supabase (see config.js), so every device sees the same bookings.
*/

// Bow pictures: the wooden bow is used for PVC bows and the metallic gold bow for Recurve bows.
// To give one bow its own picture, add an "image" field to it (and optionally "imageBg").
const BOW_IMAGES = {
  PVC:     { src: "assets/pvc-bow.jpg",     bg: "#013306" },
  Recurve: { src: "assets/recurve-bow.jpg", bg: "#012c08" }
};
function bowPicture(bow) {
  const preset = BOW_IMAGES[bow && bow.type] || BOW_IMAGES.PVC;
  return { src: (bow && bow.image) || preset.src, bg: (bow && bow.imageBg) || preset.bg };
}
function bowImage(bow) {
  return bowPicture(bow).src;
}

const TIME_SLOTS = ["08:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00"];
const MEMBER_KEY = "csuArcheryMember";   // remembers who is signed in on THIS device only
const REFRESH_MS = 30000;                // how often availability is refreshed while the page is open

let BOWS = [];          // all bookable bows
let BOOKED = [];        // taken slots from everyone: { bowId, date, timeSlot }
let RESERVATIONS = [];  // the signed-in member's own reservations
let activeFilter = "All";
let selectedBowId = null;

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
    createdAt: row.created_at
  };
}

async function loadBows() {
  const { data, error } = await sb.from("bows").select("*").order("id");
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
  const { data, error } = await sb.rpc("my_reservations", { p_member_id: memberId });
  if (error) throw error;
  RESERVATIONS = (data || []).map(fromRow);
}

async function refreshData() {
  await Promise.all([loadBows(), loadBooked(), loadMine()]);
}

function renderAll() {
  renderDashboard();
  renderEquipment();
  if (!byId("reservation-modal").classList.contains("hidden")) updateAvailabilityDisplay();
}

function currentMember() {
  try { return localStorage.getItem(MEMBER_KEY) || ""; } catch { return ""; }
}
function rememberMember(memberId) {
  try { localStorage.setItem(MEMBER_KEY, memberId); } catch {}
}
function forgetMember() {
  try { localStorage.removeItem(MEMBER_KEY); } catch {}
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

function bowIsAvailable(bowId, date, timeSlot) {
  return !BOOKED.some(item =>
    item.bowId === Number(bowId) && item.date === date && item.timeSlot === timeSlot
  );
}

// Count the bows that are still free for the chosen date and time.
function availableBowCount(date, timeSlot) {
  if (!date || !timeSlot) return BOWS.length;
  return BOWS.filter(bow => bowIsAvailable(bow.id, date, timeSlot)).length;
}

// Update each time option so members can see availability before booking.
function updateAvailabilityDisplay() {
  const date = byId("reservation-date").value;
  const timeSelect = byId("time-slot");
  const summary = byId("availability-summary");
  const currentValue = timeSelect.value;
  let selectedStillAvailable = false;

  Array.from(timeSelect.options).forEach(option => {
    const slot = option.value;
    if (!TIME_SLOTS.includes(slot)) return;
    const available = availableBowCount(date, slot);
    option.textContent = `${slot} — ${available} of ${BOWS.length} bows available`;
    option.disabled = Boolean(date) && available === 0;
    if (slot === currentValue && available > 0) selectedStillAvailable = true;
  });

  if (date && !selectedStillAvailable) {
    const firstAvailable = Array.from(timeSelect.options).find(option =>
      TIME_SLOTS.includes(option.value) && !option.disabled
    );
    if (firstAvailable) timeSelect.value = firstAvailable.value;
  }

  const available = availableBowCount(date, timeSelect.value);
  if (!date) {
    summary.textContent = "Choose a date to see how many bows are available for each time slot.";
    summary.classList.remove("sold-out");
  } else if (available === 0) {
    summary.textContent = "No bows available for this time slot. Choose another time or date.";
    summary.classList.add("sold-out");
  } else {
    summary.textContent = `${available} of ${BOWS.length} bows available for ${timeSelect.value} on ${formatFriendlyDate(date)}.`;
    summary.classList.remove("sold-out");
  }
}

// ---------- Screens ----------

function showMessage(id, text, type = "") {
  const element = byId(id);
  if (!element) return;
  element.textContent = text;
  element.className = `form-message ${type}`.trim();
}

function showScreen(screenId) {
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
  window.scrollTo({ top: 0, behavior: "smooth" });
}

const OFFLINE_TEXT = "Could not reach the server. Check your internet connection and try again.";
const NOT_SET_UP_TEXT = "The site is not connected to its database yet. An officer needs to finish the setup in config.js.";

async function signIn(memberId) {
  const cleaned = memberId.trim().toUpperCase();
  const button = byId("login-form").querySelector("button[type=submit]");
  if (!sb) {
    showMessage("login-message", NOT_SET_UP_TEXT, "error");
    return;
  }
  if (button) button.disabled = true;
  try {
    const { data: isMember, error } = await sb.rpc("is_member", { p_member_id: cleaned });
    if (error) throw error;
    if (!isMember) {
      showMessage("login-message", "This ID is not on the CSU-AC member access list. Check the ID and try again.", "error");
      return;
    }
    rememberMember(cleaned);
    showMessage("login-message", "", "");
    await refreshData();
    byId("welcome-id").textContent = cleaned;
    showScreen("app-screen");
    showPage("dashboard");
    renderAll();
  } catch (err) {
    console.error(err);
    showMessage("login-message", OFFLINE_TEXT, "error");
  } finally {
    if (button) button.disabled = false;
  }
}

function signOut() {
  forgetMember();
  RESERVATIONS = [];
  byId("member-id").value = "";
  showScreen("login-screen");
}

function openReservation(bowId) {
  const bow = BOWS.find(item => item.id === Number(bowId));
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
  byId("reservation-date").min = localDateString();
  byId("reservation-date").value = "";
  showMessage("reservation-message", "");
  byId("reservation-modal").classList.remove("hidden");
  updateAvailabilityDisplay();
  // Make sure the numbers are fresh, in case someone booked a moment ago.
  loadBooked().then(updateAvailabilityDisplay).catch(() => {});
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
  if (!date || date < localDateString()) {
    showMessage("reservation-message", "Choose today or a future date.", "error");
    return;
  }
  if (!TIME_SLOTS.includes(timeSlot)) {
    showMessage("reservation-message", "Choose a valid time slot.", "error");
    return;
  }
  if (!bowIsAvailable(bowId, date, timeSlot)) {
    updateAvailabilityDisplay();
    showMessage("reservation-message", "This bow is already reserved for that date and time. Choose another slot or bow.", "error");
    return;
  }

  if (submit) submit.disabled = true;
  try {
    // The database makes the final decision (member check, cooldown, double booking).
    const { data: result, error } = await sb.rpc("make_reservation", {
      p_member_id: memberId, p_bow_id: bowId, p_date: date, p_slot: timeSlot
    });
    if (error) throw error;

    if (!result.ok) {
      if (result.code === "cooldown") {
        showMessage("reservation-message", `You can book again on ${formatFriendlyDate(result.allowed_date)}. The next booking must be at least two calendar days after your previous booking.`, "error");
      } else if (result.code === "taken") {
        showMessage("reservation-message", "Someone just reserved this bow for that time. Choose another slot or bow.", "error");
      } else if (result.code === "not_member") {
        showMessage("reservation-message", "This ID is not on the member list anymore. Please sign in again.", "error");
      } else if (result.code === "past_date") {
        showMessage("reservation-message", "Choose today or a future date.", "error");
      } else {
        showMessage("reservation-message", "This reservation could not be made. Refresh the page and try again.", "error");
      }
      await Promise.all([loadBooked(), loadMine()]).catch(() => {});
      renderAll();
      return;
    }

    showMessage("reservation-message", `Reservation confirmed! You can book again on ${formatFriendlyDate(result.next_allowed_date)}.`, "success");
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

async function cancelReservation(id) {
  const item = RESERVATIONS.find(reservation => reservation.id === id);
  if (!item || item.memberId !== currentMember()) return;
  if (item.date < localDateString()) {
    alert("Past reservations can no longer be cancelled.");
    return;
  }
  try {
    const { data: result, error } = await sb.rpc("cancel_reservation", { p_member_id: currentMember(), p_id: id });
    if (error) throw error;
    if (!result.ok) alert("This reservation can no longer be cancelled.");
    await Promise.all([loadBooked(), loadMine()]);
    renderAll();
  } catch (err) {
    console.error(err);
    alert(OFFLINE_TEXT);
  }
}

// ---------- Rendering ----------

function renderDashboard() {
  const memberId = currentMember();
  byId("welcome-id").textContent = memberId || "Archer";
  const all = RESERVATIONS.slice();
  const active = all.filter(item => item.status === "Reserved");
  byId("rule-count").textContent = active.length ? "1" : "0";
  byId("rule-progress").style.width = active.length ? "100%" : "0%";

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
    description.textContent = `${upcoming.date} · ${upcoming.timeSlot}`;
    info.append(title, description);
    next.append(icon, info);
  }

  const list = byId("my-reservations");
  list.replaceChildren();
  if (!all.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Your reservations will appear here once you book equipment.";
    list.appendChild(empty);
    return;
  }

  all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).forEach(item => {
    const bow = BOWS.find(entry => entry.id === Number(item.bowId));
    const card = document.createElement("article");
    card.className = "reservation-card";
    const title = document.createElement("strong");
    title.textContent = bow ? bow.name : (item.bowName || "Removed bow");
    const date = document.createElement("p");
    date.textContent = item.date;
    const slot = document.createElement("p");
    slot.textContent = item.timeSlot;
    const status = document.createElement("p");
    status.textContent = item.status;
    card.append(title, date, slot, status);
    if (item.status === "Reserved" && item.date >= localDateString()) {
      const cancel = document.createElement("button");
      cancel.textContent = "Cancel";
      cancel.type = "button";
      cancel.addEventListener("click", () => cancelReservation(item.id));
      card.appendChild(cancel);
    }
    list.appendChild(card);
  });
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
    status.textContent = isReservedNow ? "Reserved today" : "Available";
    availability.append(dot, status);

    const title = document.createElement("h3");
    title.textContent = bow.name;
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
    button.textContent = "Reserve this bow  →";
    button.addEventListener("click", () => openReservation(bow.id));

    info.append(availability, title, description, meta, button);
    card.append(art, info);
    list.appendChild(card);
  });
}

// ---------- Start-up ----------

async function periodicRefresh() {
  if (!sb || !currentMember() || document.hidden) return;
  try {
    await refreshData();
    renderAll();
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
    if (savedMember) {
      const { data: stillMember, error } = await sb.rpc("is_member", { p_member_id: savedMember });
      if (error) throw error;
      if (stillMember) {
        await Promise.all([loadBooked(), loadMine()]);
        byId("welcome-id").textContent = savedMember;
        showScreen("app-screen");
        showPage("dashboard");
        renderAll();
        return;
      }
      forgetMember();
    }
  } catch (err) {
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

  byId("sign-out").addEventListener("click", signOut);
  byId("reservation-form").addEventListener("submit", makeReservation);
  byId("reservation-date").addEventListener("change", updateAvailabilityDisplay);
  byId("time-slot").addEventListener("change", updateAvailabilityDisplay);
  byId("close-modal").addEventListener("click", closeReservation);
  byId("reservation-modal").addEventListener("click", event => {
    if (event.target === byId("reservation-modal")) closeReservation();
  });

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
