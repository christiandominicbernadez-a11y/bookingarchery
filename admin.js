/*
  CSU Archery Club officer dashboard.
  Needs an officer account (see supabase-sql/2-add-officers.sql). New bookings appear live.
*/
const $ = id => document.getElementById(id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

let ALL = [];     // every reservation
let BOWS = [];    // every bow
let MEMBER_TOTAL = 0;
let MEMBERS = [];       // every authorized student: { member_id, cooldown_reset_at }
const WEEKLY_LIMIT = 2; // keep in sync with 5-weekly-limit.sql
let currentView = 'dashboard';
let OPEN = new Set();   // dates opened for booking
let datesYear = new Date().getFullYear(), datesMonth = new Date().getMonth(), selectedDate = '';

// Time slots are stored as 24-hour text in the database; officers see AM/PM like students do.
const SLOT_LABELS = { '08:00–10:00': '8:00 AM – 10:00 AM', '10:00–12:00': '10:00 AM – 12:00 PM', '12:00–14:00': '12:00 PM – 2:00 PM', '14:00–16:00': '2:00 PM – 4:00 PM', '16:00–18:00': '4:00 PM – 6:00 PM' };
const slotLabel = slot => SLOT_LABELS[slot] || slot;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
function prettyDate(ds) { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); }

function fromRow(r) {
  return { id: r.id, reference: r.reference, memberId: r.member_id, bowId: r.bow_id, bowName: r.bow_name, bowType: r.bow_type, date: r.date, timeSlot: r.time_slot, status: r.status, createdAt: r.created_at };
}
const read = () => ALL;
const readBows = () => BOWS;

function bowFor(id, item) {
  const bow = BOWS.find(b => b.id === Number(id));
  if (bow) return bow;
  return { name: (item && item.bowName) || 'Removed bow', type: (item && item.bowType) || '—', weight: '—', location: '—' };
}
function ref(item) { return item.reference || ('CSU-' + String(item.id || '').replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()); }

function toast(text) {
  const stack = $('toast-stack'); if (!stack) return;
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}
function failed(error, what) { console.error(error); alert(`${what} did not work. ${error && error.message ? error.message : 'Check your internet connection and try again.'}`); }

async function loadAll() {
  const [res, bows, members, od] = await Promise.all([
    sb.from('reservations').select('*').order('date', { ascending: true }),
    sb.from('bows').select('*').order('id'),
    sb.from('members').select('member_id, cooldown_reset_at').order('member_id'),
    sb.from('open_dates').select('date')
  ]);
  if (res.error) throw res.error;
  if (bows.error) throw bows.error;
  if (od.error) throw od.error;
  OPEN = new Set(od.data.map(r => r.date));
  ALL = res.data.map(fromRow);
  BOWS = bows.data;
  if (members.error) throw members.error;
  MEMBERS = members.data || [];
  MEMBER_TOTAL = MEMBERS.length;
}
async function reloadAndRender() {
  try { await loadAll(); renderEquipment(); renderDates(); renderMembers(); render(); } catch (e) { console.error(e); setLive('offline'); }
}

function render() {
  const all = read();
  const search = $('search').value.trim().toLowerCase();
  const date = $('date-filter').value;
  const upcoming = all.filter(x => x.status !== 'Cancelled' && x.date >= today());
  const members = new Set(all.map(x => x.memberId));
  $('total-count').textContent = all.length;
  $('upcoming-count').textContent = upcoming.length;
  $('bow-count').textContent = BOWS.length;
  $('member-count').textContent = members.size;
  $('members-result').textContent = `${MEMBER_TOTAL} authorized member${MEMBER_TOTAL === 1 ? '' : 's'}`;
  let filtered = all.filter(item => {
    const b = bowFor(item.bowId, item);
    const hay = [ref(item), item.memberId, b.name, b.type, item.status, item.date].join(' ').toLowerCase();
    return (!search || hay.includes(search)) && (!date || item.date === date);
  }).sort((a,b) => a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot)));
  $('result-count').textContent = `${filtered.length} reservation${filtered.length === 1 ? '' : 's'}`;
  $('reservation-rows').replaceChildren();
  $('empty-state').classList.toggle('hidden', filtered.length > 0);
  filtered.forEach(item => {
    const b = bowFor(item.bowId, item), tr = document.createElement('tr');
    [ref(item), item.memberId, b.name, b.type, item.date, slotLabel(item.timeSlot), b.location].forEach(value => { const td = document.createElement('td'); td.textContent = value || '—'; tr.appendChild(td); });
    const statusTd = document.createElement('td'), badge = document.createElement('span');
    badge.className = 'status' + (item.status === 'Cancelled' ? ' cancelled' : '');
    badge.textContent = item.status === 'Cancelled' ? 'Cancelled' : item.status === 'Completed' ? 'Completed' : 'Confirmed';
    statusTd.appendChild(badge); tr.appendChild(statusTd);
    const actionTd = document.createElement('td');
    if (item.status !== 'Cancelled') {
      const button = document.createElement('button'); button.className = 'row-action'; button.textContent = 'Cancel';
      button.addEventListener('click', async () => {
        if (!confirm(`Cancel reservation for ${item.memberId}? A cancelled booking still counts toward their weekly limit unless an officer resets it.`)) return;
        const { error } = await sb.from('reservations').update({ status: 'Cancelled' }).eq('id', item.id);
        if (error) return failed(error, 'Cancelling');
        await reloadAndRender();
      });
      actionTd.appendChild(button);
    }
    const resetButton = document.createElement('button'); resetButton.className = 'row-action'; resetButton.textContent = 'Reset weekly limit';
    resetButton.title = 'Use when the student had a valid reason for missing a booking';
    resetButton.addEventListener('click', () => resetWeeklyLimit(item.memberId));
    actionTd.appendChild(resetButton);
    const deleteButton = document.createElement('button'); deleteButton.className = 'row-action'; deleteButton.textContent = 'Delete booking';
    deleteButton.title = 'Permanently remove this reservation record';
    deleteButton.addEventListener('click', async () => {
      if (!confirm(`Permanently delete this reservation for ${item.memberId}? This cannot be undone.`)) return;
      const { error } = await sb.from('reservations').delete().eq('id', item.id);
      if (error) return failed(error, 'Deleting');
      await reloadAndRender();
    });
    actionTd.appendChild(deleteButton);
    tr.appendChild(actionTd); $('reservation-rows').appendChild(tr);
  });
}

function renderEquipment() {
  const box = $('equipment-list'); box.replaceChildren();
  $('equipment-count-label').textContent = `${BOWS.length} bow${BOWS.length === 1 ? '' : 's'}`;
  if (!BOWS.length) { const empty = document.createElement('p'); empty.className = 'inventory-empty'; empty.textContent = 'No bows in the bookable inventory. Use the form above to add equipment.'; box.appendChild(empty); return; }
  BOWS.forEach(b => {
    const row = document.createElement('div'); row.className = 'equipment-row';
    const details = document.createElement('div'); details.className = 'equipment-details';
    const name = document.createElement('strong'); name.textContent = b.name;
    const detail = document.createElement('small'); detail.textContent = `${b.type} · ${b.weight} · ${b.location}`;
    details.append(name, detail);
    const remove = document.createElement('button'); remove.className = 'remove-bow-button'; remove.textContent = 'Remove';
    remove.addEventListener('click', async () => {
      if (!confirm(`Remove “${b.name}” from the bookable equipment list? Existing reservation history will be kept, but members will no longer be able to book this bow.`)) return;
      const { error } = await sb.from('bows').delete().eq('id', b.id);
      if (error) return failed(error, 'Removing the bow');
      await reloadAndRender();
    });
    row.append(details, remove); box.appendChild(row);
  });
}

// ---------- Members: how many times each student booked + weekly limit reset ----------

const addDays = (ds, n) => { const [y, m, d] = ds.split('-').map(Number); const dt = new Date(y, m - 1, d + n); return ymd(dt.getFullYear(), dt.getMonth(), dt.getDate()); };
// Monday of the week that contains the date (weeks run Monday to Sunday, same as the database).
function weekStartOf(ds) { const [y, m, d] = ds.split('-').map(Number); return addDays(ds, -((new Date(y, m - 1, d).getDay() + 6) % 7)); }
function shortDay(ds) { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }); }

// Bookings that count toward the limit for one student in one week (cancelled ones count; bookings before an officer reset do not).
function weekCount(memberId, weekStart, resetAt) {
  const end = addDays(weekStart, 7);
  return ALL.filter(x => x.memberId === memberId && x.date >= weekStart && x.date < end && (!resetAt || new Date(x.createdAt) > new Date(resetAt))).length;
}

async function resetWeeklyLimit(memberId) {
  if (!confirm(`Reset the weekly limit for ${memberId}?\n\nUse this when the student had a valid reason for missing a booking. Their earlier bookings stay in the records, but stop counting, so they can book up to ${WEEKLY_LIMIT} times again.`)) return;
  const { error } = await sb.from('members').update({ cooldown_reset_at: new Date().toISOString() }).eq('member_id', memberId);
  if (error) return failed(error, 'Resetting the weekly limit');
  await reloadAndRender();
  toast(`Weekly limit reset for ${memberId}. They can book again.`);
}

function renderMembers() {
  const body = $('member-rows'); if (!body) return;
  const q = $('member-search').value.trim().toLowerCase();
  const thisWeek = weekStartOf(today()), nextWeek = addDays(thisWeek, 7);
  const bookedBy = new Map();
  ALL.forEach(x => { (bookedBy.get(x.memberId) || bookedBy.set(x.memberId, []).get(x.memberId)).push(x); });
  const rows = MEMBERS.filter(m => q ? m.member_id.toLowerCase().includes(q) : bookedBy.has(m.member_id)).map(m => {
    const list = bookedBy.get(m.member_id) || [];
    return { id: m.member_id, resetAt: m.cooldown_reset_at, total: list.length,
      now: weekCount(m.member_id, thisWeek, m.cooldown_reset_at), next: weekCount(m.member_id, nextWeek, m.cooldown_reset_at),
      last: list.reduce((a, x) => (x.date > a ? x.date : a), '') };
  }).sort((a, b) => b.now - a.now || b.total - a.total || a.id.localeCompare(b.id));
  const shown = rows.slice(0, 100);
  body.replaceChildren();
  $('members-empty').classList.toggle('hidden', shown.length > 0);
  $('members-shown').textContent = q ? `${rows.length} match${rows.length === 1 ? '' : 'es'}${rows.length > 100 ? ' (showing the first 100)' : ''}` : `${rows.length} student${rows.length === 1 ? '' : 's'} with bookings · search to find anyone else`;
  shown.forEach(r => {
    const tr = document.createElement('tr');
    const idTd = document.createElement('td'); idTd.textContent = r.id;
    if (r.resetAt) { const s = document.createElement('small'); s.className = 'reset-note'; s.textContent = ` · limit reset ${new Date(r.resetAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}`; idTd.appendChild(s); }
    const totalTd = document.createElement('td'); totalTd.textContent = r.total;
    const weekTd = (n) => { const td = document.createElement('td'); const b = document.createElement('span'); b.className = 'limit-pill' + (n >= WEEKLY_LIMIT ? ' full' : n ? ' some' : ''); b.textContent = `${n} / ${WEEKLY_LIMIT}`; td.appendChild(b); if (n >= WEEKLY_LIMIT) { const f = document.createElement('small'); f.className = 'reset-note'; f.textContent = ' limit reached'; td.appendChild(f); } return td; };
    const lastTd = document.createElement('td'); lastTd.textContent = r.last ? shortDay(r.last) : '—';
    const actTd = document.createElement('td'); const btn = document.createElement('button'); btn.className = 'row-action'; btn.textContent = 'Reset weekly limit';
    btn.title = 'Use when the student had a valid reason for missing a booking';
    btn.addEventListener('click', () => resetWeeklyLimit(r.id)); actTd.appendChild(btn);
    tr.append(idTd, totalTd, weekTd(r.now), weekTd(r.next), lastTd, actTd); body.appendChild(tr);
  });
}

function show(view) {
  currentView = view;
  document.querySelectorAll('.side-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('table-title').textContent = view === 'dashboard' ? 'Recent Reservations' : view === 'reservations' ? 'All Reservations' : view === 'equipment' ? 'Equipment Overview' : view === 'dates' ? 'Open Dates' : 'Member Access';
  const tableView = view === 'dashboard' || view === 'reservations';
  document.querySelector('.table-panel').classList.toggle('hidden', !tableView);
  document.querySelector('.toolbar').classList.toggle('hidden', !tableView);
  $('equipment-panel').classList.toggle('hidden', view !== 'equipment'); $('members-panel').classList.toggle('hidden', view !== 'members'); $('dates-panel').classList.toggle('hidden', view !== 'dates');
  $('welcome-title').innerHTML = view === 'equipment' ? 'Club <em>equipment.</em>' : view === 'members' ? 'Member <em>access.</em>' : view === 'dates' ? 'Open <em>dates.</em>' : 'All <em>reservations.</em>';
  if (view === 'equipment') renderEquipment();
  if (view === 'dates') renderDates();
  if (view === 'members') renderMembers();
  render();
}

// ---------- Open dates ----------

function bookingsOn(ds) { return ALL.filter(x => x.date === ds && x.status === 'Reserved'); }

function renderDates() {
  const grid = $('dates-grid'); if (!grid) return;
  grid.replaceChildren();
  ['SUN','MON','TUE','WED','THU','FRI','SAT'].forEach(n => { const c = document.createElement('div'); c.className = 'dates-dow'; c.textContent = n; grid.appendChild(c); });
  const first = new Date(datesYear, datesMonth, 1).getDay(), days = new Date(datesYear, datesMonth + 1, 0).getDate(), t = today();
  for (let i = 0; i < first; i++) { const b = document.createElement('div'); b.className = 'dates-blank'; grid.appendChild(b); }
  for (let d = 1; d <= days; d++) {
    const ds = ymd(datesYear, datesMonth, d), past = ds < t, open = OPEN.has(ds), n = bookingsOn(ds).length;
    const cell = document.createElement('button'); cell.type = 'button';
    cell.className = 'dates-cell' + (open ? ' open' : '') + (ds === t ? ' today' : '') + (ds === selectedDate ? ' selected' : '') + (past ? ' past' : '');
    cell.disabled = past;
    const num = document.createElement('span'); num.className = 'dates-num'; num.textContent = d; cell.appendChild(num);
    if (n) { const badge = document.createElement('span'); badge.className = 'dates-count'; badge.append(String(n)); const word = document.createElement('span'); word.className = 'dates-count-word'; word.textContent = ` booking${n === 1 ? '' : 's'}`; badge.appendChild(word); cell.appendChild(badge); }
    cell.setAttribute('aria-label', `${prettyDate(ds)}, ${open ? 'open' : 'closed'}${n ? ', ' + n + ' bookings' : ''}`);
    cell.addEventListener('click', () => toggleDate(ds));
    grid.appendChild(cell);
  }
  $('dates-month').textContent = `${MONTHS[datesMonth]} ${datesYear}`;
  const now = new Date(); $('dates-prev').disabled = datesYear === now.getFullYear() && datesMonth === now.getMonth();
  const openCount = [...OPEN].filter(d => d >= t).length;
  $('dates-result').textContent = `${openCount} open date${openCount === 1 ? '' : 's'}`;
  renderDateDetail();
}

function renderDateDetail() {
  const box = $('dates-detail'); box.replaceChildren();
  const cap = document.createElement('span'); cap.className = 'dates-cap'; cap.textContent = selectedDate ? prettyDate(selectedDate).toUpperCase() : 'SELECTED DATE'; box.appendChild(cap);
  if (!selectedDate) { const p = document.createElement('p'); p.className = 'dates-muted'; p.textContent = 'Click a date to open or close it and see its bookings.'; box.appendChild(p); return; }
  const list = bookingsOn(selectedDate).sort((a, b) => String(a.timeSlot).localeCompare(String(b.timeSlot)));
  const h = document.createElement('h3'); h.textContent = `${OPEN.has(selectedDate) ? 'Open' : 'Closed'} · ${list.length} booking${list.length === 1 ? '' : 's'}`; box.appendChild(h);
  list.forEach(x => { const row = document.createElement('p'); row.className = 'dates-booking'; row.textContent = `${slotLabel(x.timeSlot)} · ${x.bowName} · ${x.memberId}`; box.appendChild(row); });
  if (!list.length) { const p = document.createElement('p'); p.className = 'dates-muted'; p.textContent = 'No bookings on this date.'; box.appendChild(p); }
}

async function toggleDate(ds) {
  selectedDate = ds;
  const wasOpen = OPEN.has(ds), n = bookingsOn(ds).length;
  if (wasOpen && n && !confirm(`${prettyDate(ds)} has ${n} booking${n === 1 ? '' : 's'}. Closing it keeps them, but students will not be able to make new bookings on this date. Close it?`)) { renderDates(); return; }
  const { error } = wasOpen ? await sb.from('open_dates').delete().eq('date', ds) : await sb.from('open_dates').upsert({ date: ds }, { onConflict: 'date', ignoreDuplicates: true });
  if (error) return failed(error, wasOpen ? 'Closing the date' : 'Opening the date');
  await reloadAndRender();
}

async function openDates(list, what) {
  if (!list.length) { alert('There are no upcoming dates to open in that range.'); return; }
  const { error } = await sb.from('open_dates').upsert(list.map(date => ({ date })), { onConflict: 'date', ignoreDuplicates: true });
  if (error) return failed(error, what);
  await reloadAndRender();
}

// ---------- Live updates and alerts ----------

function setLive(state) {
  const pill = $('live-status'); if (!pill) return;
  pill.textContent = state === 'live' ? '● Live' : state === 'offline' ? '○ Offline — retrying' : '○ Connecting…';
  pill.classList.toggle('offline', state !== 'live');
}

function describeBooking(row) {
  return `${row.member_id} booked ${row.bow_name} · ${row.date} · ${slotLabel(row.time_slot)}`;
}

function alertNewBooking(row) {
  const text = `New booking: ${describeBooking(row)}`;
  toast(text);
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification('New archery booking', { body: describeBooking(row) });
    }
  } catch {}
}

function subscribeLive() {
  sb.channel('officer-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, payload => {
      if (payload.eventType === 'INSERT' && payload.new) alertNewBooking(payload.new);
      if (payload.eventType === 'UPDATE' && payload.new && payload.new.status === 'Cancelled' && payload.old && payload.old.status === 'Reserved') {
        toast(`Cancelled: ${payload.new.member_id} · ${payload.new.bow_name} · ${payload.new.date} · ${slotLabel(payload.new.time_slot)}`);
      }
      reloadAndRender();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bows' }, () => reloadAndRender())
    .subscribe(status => {
      if (status === 'SUBSCRIBED') { setLive('live'); reloadAndRender(); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setLive('offline');
    });
  // Safety net in case the live connection drops quietly.
  setInterval(() => { if (!document.hidden) reloadAndRender(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadAndRender(); });
}

// ---------- Buttons ----------

document.querySelectorAll('.side-link').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
$('search').addEventListener('input', render); $('date-filter').addEventListener('change', render);
$('clear-filter').addEventListener('click', () => { $('search').value = ''; $('date-filter').value = ''; render(); });
$('refresh').addEventListener('click', () => reloadAndRender());
$('member-search').addEventListener('input', renderMembers);
$('dates-prev').addEventListener('click', () => { datesMonth--; if (datesMonth < 0) { datesMonth = 11; datesYear--; } renderDates(); });
$('dates-next').addEventListener('click', () => { datesMonth++; if (datesMonth > 11) { datesMonth = 0; datesYear++; } renderDates(); });
$('dates-open-month').addEventListener('click', () => {
  const t = today(), days = new Date(datesYear, datesMonth + 1, 0).getDate(), list = [];
  for (let d = 1; d <= days; d++) { const ds = ymd(datesYear, datesMonth, d); if (ds >= t && new Date(datesYear, datesMonth, d).getDay() !== 0) list.push(ds); }
  openDates(list, 'Opening the dates');
});
$('dates-open-14').addEventListener('click', () => {
  const list = []; for (let i = 0; i < 14; i++) { const d = new Date(); d.setDate(d.getDate() + i); list.push(ymd(d.getFullYear(), d.getMonth(), d.getDate())); }
  openDates(list, 'Opening the dates');
});
$('dates-close-month').addEventListener('click', async () => {
  const from = ymd(datesYear, datesMonth, 1), to = ymd(datesYear, datesMonth, new Date(datesYear, datesMonth + 1, 0).getDate());
  const withBookings = ALL.filter(x => x.status === 'Reserved' && x.date >= from && x.date <= to).length;
  if (!confirm(`Close every open date in ${MONTHS[datesMonth]} ${datesYear}?${withBookings ? ` The ${withBookings} existing booking${withBookings === 1 ? '' : 's'} will be kept.` : ''} Students will not be able to book this month until you open dates again.`)) return;
  const { error } = await sb.from('open_dates').delete().gte('date', from).lte('date', to);
  if (error) return failed(error, 'Closing the dates');
  await reloadAndRender();
});
$('enable-alerts').addEventListener('click', async () => {
  if (!('Notification' in window)) { alert('This browser does not support desktop alerts. New bookings still appear on this page instantly.'); return; }
  const result = await Notification.requestPermission();
  alert(result === 'granted' ? 'Alerts are on. While this dashboard is open in a background tab, a pop-up will appear for each new booking.' : 'Alerts are off. New bookings still appear on this page instantly.');
});
$('add-bow-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('bow-name').value.trim(), type = $('bow-type').value.trim(), weight = $('bow-weight').value.trim(), location = $('bow-location').value.trim(), description = $('bow-description').value.trim();
  if (!name || !type || !weight || !location) { alert('Please complete the bow name, type, draw weight, and location.'); return; }
  if (readBows().some(b => b.name.toLowerCase() === name.toLowerCase())) { alert('A bow with that name already exists. Please use a unique name.'); return; }
  const { error } = await sb.from('bows').insert({ name, type, weight, location, description: description || `${type} bow available for club practice.` });
  if (error) return failed(error, 'Adding the bow');
  $('add-bow-form').reset(); await reloadAndRender();
  alert(`${name} has been added to the bookable equipment list.`);
});
$('reset-data').addEventListener('click', async () => {
  if (!confirm('Reset all booking data? This permanently removes every reservation and all weekly-limit history. Member IDs, login settings, and bow inventory will remain unchanged.')) return;
  const confirmation = prompt('To confirm, type RESET in capital letters.');
  if (confirmation !== 'RESET') { if (confirmation !== null) alert('Reset cancelled. Please type RESET exactly to continue.'); return; }
  const a = await sb.from('reservations').delete().not('id', 'is', null);
  if (a.error) return failed(a.error, 'Resetting');
  const b = await sb.from('members').update({ cooldown_reset_at: null }).not('member_id', 'is', null);
  if (b.error) return failed(b.error, 'Resetting the weekly limits');
  $('search').value = ''; $('date-filter').value = ''; await reloadAndRender();
  alert('All booking data and weekly-limit resets have been cleared. Member accounts, login settings, and bow inventory were preserved.');
});
$('exit').addEventListener('click', async () => { try { await sb.auth.signOut(); } catch {} window.location.href = 'index.html'; });

// ---------- Start-up: only signed-in officers get in ----------

async function start() {
  if (!sb) { $('setup-banner').classList.remove('hidden'); return; }
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { window.location.href = 'index.html'; return; }
    const { data: isOfficer, error } = await sb.rpc('am_i_officer');
    if (error) throw error;
    if (!isOfficer) {
      await sb.auth.signOut();
      alert('This account is not on the officer list. Ask an admin to add your email in Supabase.');
      window.location.href = 'index.html';
      return;
    }
    $('page-content').classList.remove('hidden');
    await loadAll(); renderEquipment(); renderDates(); renderMembers(); render();
    subscribeLive();
  } catch (e) {
    console.error(e);
    $('page-content').classList.remove('hidden');
    setLive('offline');
  }
}
start();
