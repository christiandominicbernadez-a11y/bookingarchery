/*
  CSU Archery Club Equipment Reservations
  Frontend demo using localStorage.
  This is not yet connected to Supabase.
*/

const DEFAULT_BOWS = [
  { id: 1, name: "Recurve 01", type: "Recurve", weight: "28–40 lbs", location: "Room A", description: "A recurve bow for archers practicing with club equipment." },
  { id: 2, name: "PVC Bow 02", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 3, name: "PVC Bow 03", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 4, name: "PVC Bow 04", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 5, name: "PVC Bow 05", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 6, name: "PVC Bow 06", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 7, name: "PVC Bow 07", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 8, name: "PVC Bow 08", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 9, name: "PVC Bow 09", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." },
  { id: 10, name: "PVC Bow 10", type: "PVC", weight: "18 lbs", location: "Room A", description: "A lightweight PVC training bow, ideal for beginners learning basic form." }
];

const BOWS_KEY = "csuArcheryBows";
function loadBows() {
  try {
    const saved = JSON.parse(localStorage.getItem(BOWS_KEY));
    if (Array.isArray(saved)) return saved;
  } catch {}
  localStorage.setItem(BOWS_KEY, JSON.stringify(DEFAULT_BOWS));
  return DEFAULT_BOWS.map(bow => ({ ...bow }));
}
let BOWS = loadBows();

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
const DEMO_MEMBER_IDS = ["191-01717","191-01872","211-01474","211-02196","221-01159","221-01904","221-02050","221-02258","221-02342","221-02440","221-02534","221-02689","231-00041","231-00108","231-00111","231-00216","231-00263","231-00265","231-00280","231-00291","231-00319","231-00325","231-00327","231-00370","231-00381","231-00431","231-00438","231-00462","231-00467","231-00528","231-00530","231-00538","231-00543","231-00544","231-00578","231-00611","231-00667","231-00721","231-00735","231-00738","231-00765","231-00790","231-00795","231-00806","231-00878","231-00905","231-00937","231-00946","231-00952","231-01022","231-01062","231-01089","231-01138","231-01175","231-01207","231-01266","231-01344","231-01349","231-01416","231-01433","231-01449","231-01452","231-01488","231-01516","231-01519","231-01522","231-01530","231-01536","231-01552","231-01557","231-01612","231-01643","231-01645","231-01682","231-01690","231-01703","231-01705","231-01729","231-01746","231-01837","231-01885","231-01901","231-01915","231-01922","231-01923","231-01927","231-01950","231-01980","231-02013","231-02019","231-02038","231-02127","231-02144","231-02145","231-02174","231-02177","231-02181","231-02208","231-02212","231-02259","231-02304","231-02319","231-02343","231-02367","231-02369","231-02374","231-02418","231-02427","231-02444","231-02496","231-02541","231-02559","231-02563","231-02572","231-02577","231-02625","231-02672","231-02675","231-02688","231-02784","231-02815","231-02858","231-02875","231-0907","241-00005","241-00015","241-00028","241-00032","241-00048","241-00131","241-00132","241-001614","241-00164","241-00168","241-00178","241-00184","241-00188","241-00202","241-00207","241-00212","241-00224","241-00234","241-00236","241-00282","241-00347","241-00362","241-00376","241-00379","241-00386","241-00388","241-00389","241-00390","241-00394","241-00401","241-00414","241-00420","241-00438","241-00445","241-00467","241-00508","241-00511","241-00512","241-00513","241-00542","241-00546","241-00553","241-00562","241-00582","241-00617","241-00647","241-00652","241-00674","241-00680","241-00697","241-00716","241-00724","241-00727","241-00765","241-00772","241-00786","241-00793","241-00808","241-00819","241-00828","241-00834","241-00856","241-00872","241-00881","241-00883","241-00902","241-00914","241-00920","241-00972","241-00988","241-00995","241-00997","241-01014","241-01017","241-01019","241-01042","241-01044","241-01072","241-01076","241-01090","241-01094","241-01099","241-01100","241-01108","241-01109","241-01121","241-01127","241-01128","241-01131","241-01158","241-01170","241-01192","241-01200","241-01228","241-01248","241-01266","241-01306","241-01337","241-01347","241-01351","241-01352","241-01386","241-01402","241-01404","241-01406","241-01441","241-01442","241-01445","241-01465","241-01480","241-01483","241-01503","241-01513","241-01540","241-01543","241-01561","241-01567","241-01607","241-01616","241-01623","241-01637","241-01644","241-01666","241-01671","241-01683","241-01696","241-01702","241-01706","241-01716","241-01727","241-01772","241-01824","241-01826","241-01835","241-01845","241-01860","241-01886","241-01897","241-01905","241-01913","241-01929","241-01931","241-01943","241-01945","241-01978","241-01987","241-01997","241-02012","241-02025","241-02032","241-02046","241-02048","241-02055","241-02145","241-02150","241-02156","241-02157","241-02164","241-02171","241-02176","241-02183","241-02260","241-02270","241-02272","241-02284","241-02287","241-02301","241-02319","241-02323","241-02329","241-02341","241-02346","241-02359","241-02361","241-02365","241-02390","241-02429","241-02431","241-02435","241-02450","241-02452","241-02477","241-02483","241-02484","241-02496","241-02555","241-02566","241-02567","241-02584","241-02594","241-02608","241-02615","241-02617","241-02629","241-02657","241-02667","241-02670","241-02674","241-02709","241-02747","241-02752","241-02785","241-02788","241-02795","241-02806","241-02822","241-02853","241-02862","241-02866","241-02877","241-02915","241-02932","241-02962","241-02973","241-03024","241-03025","241-03026","241-03031","241-03044","241-03100","241-03113","241-03126","241-03147","241-03182","241-03190","241-03206","241-03220","241-03227","241-03244","241-03245","241-03248","241-03264","241-03276","241-03293","241-03294","241-03328","241-03329","241-03336","241-03360","241-03374","241-03472","241-03473","241-03476","241-03510","241-03520","241-03524","241-03526","241-092090","251-00004","251-00007","251-00027","251-00037","251-00052","251-00053","251-00055","251-00056","251-00061","251-00062","251-00066","251-00072","251-00074","251-00092","251-00107","251-00141","251-00149","251-00150","251-00176","251-00178","251-00183","251-00184","251-00192","251-00221","251-00259","251-00271","251-00272","251-00280","251-00284","251-00293","251-00295","251-00297","251-00313","251-00314","251-00320","251-00338","251-00348","251-00361","251-00364","251-00400","251-00405","251-00411","251-00426","251-00449","251-00460","251-00465","251-00468","251-00479","251-00482","251-00500","251-00502","251-00505","251-00510","251-00543","251-00552","251-00560","251-00563","251-00564","251-00576","251-00589","251-00630","251-00632","251-00653","251-00658","251-00712","251-00732","251-00745","251-00750","251-00768","251-00775","251-00783","251-00789","251-00810","251-00817","251-00834","251-00835","251-00838","251-00846","251-00857","251-00867","251-00868","251-00876","251-00882","251-00891","251-00897","251-00900","251-00902","251-00912","251-00931","251-00933","251-00955","251-00958","251-00962","251-00964","251-00973","251-00987","251-00990","251-00996","251-01007","251-01012","251-01013","251-01025","251-01035","251-01036","251-01047","251-01057","251-01059","251-01064","251-01074","251-01082","251-01097","251-01105","251-01108","251-01119","251-01131","251-01146","251-01152","251-01184","251-01197","251-01202","251-01239","251-01261","251-01268","251-01270","251-01273","251-01274","251-01293","251-01299","251-01305","251-01307","251-01312","251-01316","251-01354","251-01359","251-01369","251-01372","251-01376","251-01383","251-01414","251-01453","251-01476","251-01513","251-01517","251-01532","251-01590","251-01591","251-01598","251-01600","251-01605","251-01652","251-01654","251-01666","251-01669","251-01688","251-01702","251-01704","251-01708","251-01711","251-01718","251-01720","251-01755","251-01759","251-01783","251-01793","251-01798","251-01829","251-01841","251-01878","251-01884","251-01915","251-01921","251-01924","251-01927","251-01932","251-01982","251-01991","251-01992","251-02032","251-02035","251-02038","251-02049","251-02061","251-02063","251-02086","251-02097","251-02100","251-02116","251-02117","251-02121","251-02139","251-02146","251-02156","251-02169","251-02188","251-02197","251-02219","251-02222","251-02243","251-02255","251-02270","251-02286","251-02295","251-02309","251-02318","251-02330","251-02336","251-02359","251-02374","251-02383","251-02385","251-02387","251-02394","251-02410","251-02448","251-02451","251-02456","251-02499","251-02501","251-02509","251-02512","251-02514","251-02520","251-02536","251-02540","251-02589","251-02590","251-02591","251-02600","251-02607","251-02613","251-02635","251-02643","251-02647","251-02711","251-02715","251-02733","251-02760","251-02764","251-02769","251-02778","251-02822","251-02856","251-02864","251-02868","251-02873","251-02895","251-02990","251-03016","251-03020","251-03085","251-03101","251-03171","251-03182","251-03192","251-03216","251-03219","251-03220","251-03242","251-03271","251-03291","251-03307","251-03315","251-03319","251-03347","251-03376","251-03379","251-03404","251-03491","251-03505","251-03520","251-03522","251-03536","251-03568","251-03571","251-03587","251-03612","251-03707","251-03715","251-03720","251-03745","251-03748","251-03761","251-03764","251-03765","251-03781","251-03807","251-03821","251-03904","261-00037","261-00058","261-00134","261-00164","261-00201","261-00246","261-00394","261-00399","261-00412","261-00468","261-00486","261-00488","261-00578","261-00611","261-00669","261-00706","261-00866","261-00868","261-00883","261-00896","261-00952","261-01097","261-01127","261-01233","261-01243","261-01249","261-01524","261-01545","261-01676","261-01753","261-01797","261-01798","261-01831","261-01844","261-01949","261-02070","261-02108","261-02151","261-02185","261-02301","261-02324","261-02328","261-02365","261-02372","261-02411","261-02442","261-02451","261-02590","261-02641","261-02697","261-02744","261-02852","261-02861","261-02877","261-03005","261-03011","261-03036","261-03081","261-03090","261-03146","261-03156","261-03279","261-03288","261-03292","261-03297","261-03384","261-03579","261-03644","261-23913","261-60189","261-60992"];
const RESERVATIONS_KEY = "csuArcheryReservations";
const MEMBER_KEY = "csuArcheryMember";
const DEMO_OFFICER_PASSWORD = "2026-277";
let activeFilter = "All";
let selectedBowId = null;

const byId = id => document.getElementById(id);

function getReservations() {
  try {
    return JSON.parse(localStorage.getItem(RESERVATIONS_KEY)) || [];
  } catch {
    return [];
  }
}

function saveReservations(reservations) {
  localStorage.setItem(RESERVATIONS_KEY, JSON.stringify(reservations));
}

function currentMember() {
  return localStorage.getItem(MEMBER_KEY) || "";
}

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

function daysBetween(a, b) {
  return Math.round(Math.abs(parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);
}

function nextAllowedBookingDate(bookingDate) {
  const nextDate = parseDate(bookingDate);
  nextDate.setDate(nextDate.getDate() + 2);
  return localDateString(nextDate);
}

function formatFriendlyDate(dateString) {
  return parseDate(dateString).toLocaleDateString("en-PH", {
    weekday: "long", month: "long", day: "numeric", year: "numeric"
  });
}

function isCooldownActive(memberId, requestedDate) {
  // Ignore booking history made before an officer-approved cooldown reset.
  let resets = {};
  try { resets = JSON.parse(localStorage.getItem("csuArcheryCooldownResets")) || {}; } catch {}
  const resetAt = resets[memberId] ? new Date(resets[memberId]).getTime() : 0;
  return getReservations().some(item => {
    const createdAt = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    return item.memberId === memberId && createdAt > resetAt && daysBetween(item.date, requestedDate) < 2;
  });
}

function bowIsAvailable(bowId, date, timeSlot) {
  return !getReservations().some(item =>
    Number(item.bowId) === Number(bowId) &&
    item.date === date &&
    item.timeSlot === timeSlot &&
    item.status === "Reserved"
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

function signIn(memberId) {
  const cleaned = memberId.trim().toUpperCase();
  if (!DEMO_MEMBER_IDS.includes(cleaned)) {
    showMessage("login-message", "This ID is not on the CSU-AC member access list. Check the ID and try again.", "error");
    return;
  }
  localStorage.setItem(MEMBER_KEY, cleaned);
  showMessage("login-message", "", "");
  byId("welcome-id").textContent = cleaned;
  showScreen("app-screen");
  showPage("dashboard");
  renderDashboard();
}

function signOut() {
  localStorage.removeItem(MEMBER_KEY);
  byId("member-id").value = "";
  showScreen("login-screen");
}

function openReservation(bowId) {
  BOWS = loadBows();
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
  byId("modal-bow-description").textContent = `${bow.type} • ${bow.weight} • Equipment Room ${bow.location}`;
  byId("reservation-date").min = localDateString();
  byId("reservation-date").value = "";
  showMessage("reservation-message", "");
  byId("reservation-modal").classList.remove("hidden");
  updateAvailabilityDisplay();
}

function closeReservation() {
  byId("reservation-modal").classList.add("hidden");
}

function makeReservation(event) {
  event.preventDefault();
  const memberId = currentMember();
  const bowId = Number(byId("selected-bow-id").value);
  const date = byId("reservation-date").value;
  const timeSlot = byId("time-slot").value;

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
  if (isCooldownActive(memberId, date)) {
    const relatedBooking = getReservations()
      .filter(item => item.memberId === memberId && daysBetween(item.date, date) < 2)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const allowedDate = relatedBooking ? nextAllowedBookingDate(relatedBooking.date) : date;
    showMessage("reservation-message", `You can book again on ${formatFriendlyDate(allowedDate)}. The next booking must be at least two calendar days after your previous booking.`, "error");
    return;
  }
  if (!bowIsAvailable(bowId, date, timeSlot)) {
    updateAvailabilityDisplay();
    showMessage("reservation-message", "This bow is already reserved for that date and time. Choose another slot or bow.", "error");
    return;
  }
  if (availableBowCount(date, timeSlot) === 0) {
    updateAvailabilityDisplay();
    showMessage("reservation-message", "No bows are available for this date and time. Choose another time slot.", "error");
    return;
  }

  const reservations = getReservations();
  reservations.push({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    memberId,
    bowId,
    bowName: BOWS.find(bow => bow.id === bowId)?.name || "Unknown bow",
    bowType: BOWS.find(bow => bow.id === bowId)?.type || "Unknown",
    date,
    timeSlot,
    status: "Reserved",
    createdAt: new Date().toISOString()
  });
  saveReservations(reservations);
  const nextDate = nextAllowedBookingDate(date);
  showMessage("reservation-message", `Reservation confirmed! You can book again on ${formatFriendlyDate(nextDate)}.`, "success");
  renderDashboard();
  renderEquipment();
  setTimeout(closeReservation, 700);
}

function cancelReservation(id) {
  const reservations = getReservations();
  const item = reservations.find(reservation => reservation.id === id);
  if (!item || item.memberId !== currentMember()) return;
  if (item.date < localDateString()) {
    alert("Past reservations can no longer be cancelled.");
    return;
  }
  item.status = "Cancelled";
  saveReservations(reservations);
  renderDashboard();
  renderEquipment();
}

function renderDashboard() {
  const memberId = currentMember();
  byId("welcome-id").textContent = memberId || "Archer";
  const all = getReservations().filter(item => item.memberId === memberId);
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
  BOWS = loadBows();
  const list = byId("equipment-list");
  if (!list) return;
  list.replaceChildren();
  const reservations = getReservations();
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
    const isReservedNow = reservations.some(item =>
      Number(item.bowId) === bow.id &&
      item.date === localDateString() &&
      item.status === "Reserved"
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

function renderOfficerReservations() {
  const container = byId("admin-reservations");
  container.replaceChildren();
  const reservations = getReservations().slice().sort((a, b) => a.date.localeCompare(b.date));
  if (!reservations.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No demo reservations yet.";
    container.appendChild(empty);
    return;
  }
  reservations.forEach(item => {
    const bow = BOWS.find(entry => entry.id === Number(item.bowId));
    const card = document.createElement("div");
    card.className = "reservation-card";
    const title = document.createElement("strong");
    title.textContent = bow ? bow.name : (item.bowName || "Removed bow");
    const member = document.createElement("p");
    member.textContent = item.memberId;
    const details = document.createElement("p");
    details.textContent = `${item.date} · ${item.timeSlot} · ${item.status}`;
    card.append(title, member, details);
    container.appendChild(card);
  });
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

  byId("officer-access").addEventListener("click", () => {
    byId("officer-password").value = "";
    showMessage("officer-message", "");
    byId("officer-dashboard").classList.add("hidden");
    byId("officer-modal").classList.remove("hidden");
  });
  byId("close-officer-modal").addEventListener("click", () => byId("officer-modal").classList.add("hidden"));
  byId("officer-modal").addEventListener("click", event => {
    if (event.target === byId("officer-modal")) byId("officer-modal").classList.add("hidden");
  });

  byId("officer-form").addEventListener("submit", event => {
    event.preventDefault();
    if (byId("officer-password").value !== DEMO_OFFICER_PASSWORD) {
      showMessage("officer-message", "Incorrect password. Please try again.", "error");
      return;
    }
    window.location.href = "admin.html";
  });

  byId("clear-demo-button").addEventListener("click", () => {
    if (!confirm("Delete all reservations saved in this browser?")) return;
    saveReservations([]);
    renderDashboard();
    renderEquipment();
    renderOfficerReservations();
  });

  const savedMember = currentMember();
  if (savedMember && DEMO_MEMBER_IDS.includes(savedMember)) {
    byId("welcome-id").textContent = savedMember;
    showScreen("app-screen");
    showPage("dashboard");
    renderDashboard();
  } else {
    showScreen("login-screen");
  }
  renderEquipment();
});

window.addEventListener("storage", event => {
  if (event.key === BOWS_KEY) {
    BOWS = loadBows();
    if (!byId("equipment-page")?.classList.contains("hidden")) renderEquipment();
    renderDashboard();
    if (!byId("reservation-modal")?.classList.contains("hidden")) updateAvailabilityDisplay();
  }
  if (event.key === RESERVATIONS_KEY) {
    if (!byId("equipment-page")?.classList.contains("hidden")) renderEquipment();
    renderDashboard();
    if (!byId("reservation-modal")?.classList.contains("hidden")) updateAvailabilityDisplay();
  }
});
