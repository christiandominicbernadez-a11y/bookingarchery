/*
  CSU Archery Club officer dashboard.
  Needs an officer account (see supabase-sql/2-add-officers.sql). New bookings appear live.
*/
const $ = id => document.getElementById(id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

let ALL = [];     // every reservation
let BOWS = [];    // every bow
let MEMBER_TOTAL = 0;
let currentView = 'dashboard';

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
  const [res, bows, members] = await Promise.all([
    sb.from('reservations').select('*').order('date', { ascending: true }),
    sb.from('bows').select('*').order('id'),
    sb.from('members').select('member_id', { count: 'exact', head: true })
  ]);
  if (res.error) throw res.error;
  if (bows.error) throw bows.error;
  ALL = res.data.map(fromRow);
  BOWS = bows.data;
  MEMBER_TOTAL = members.count || 0;
}
async function reloadAndRender() {
  try { await loadAll(); renderEquipment(); render(); } catch (e) { console.error(e); setLive('offline'); }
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
    [ref(item), item.memberId, b.name, b.type, item.date, item.timeSlot, b.location].forEach(value => { const td = document.createElement('td'); td.textContent = value || '—'; tr.appendChild(td); });
    const statusTd = document.createElement('td'), badge = document.createElement('span');
    badge.className = 'status' + (item.status === 'Cancelled' ? ' cancelled' : '');
    badge.textContent = item.status === 'Cancelled' ? 'Cancelled' : item.status === 'Completed' ? 'Completed' : 'Confirmed';
    statusTd.appendChild(badge); tr.appendChild(statusTd);
    const actionTd = document.createElement('td');
    if (item.status !== 'Cancelled') {
      const button = document.createElement('button'); button.className = 'row-action'; button.textContent = 'Cancel';
      button.addEventListener('click', async () => {
        if (!confirm(`Cancel reservation for ${item.memberId}? The booking history will still count toward the cooldown unless an officer resets it.`)) return;
        const { error } = await sb.from('reservations').update({ status: 'Cancelled' }).eq('id', item.id);
        if (error) return failed(error, 'Cancelling');
        await reloadAndRender();
      });
      actionTd.appendChild(button);
    }
    const resetButton = document.createElement('button'); resetButton.className = 'row-action'; resetButton.textContent = 'Reset cooldown';
    resetButton.title = 'Allow this member to book again by resetting their borrowing cooldown';
    resetButton.addEventListener('click', async () => {
      if (!confirm(`Reset the borrowing cooldown for member ${item.memberId}? This will let them make a new booking immediately. Their reservation records will be kept.`)) return;
      const { error } = await sb.from('members').update({ cooldown_reset_at: new Date().toISOString() }).eq('member_id', item.memberId);
      if (error) return failed(error, 'Resetting the cooldown');
      alert(`Cooldown reset for ${item.memberId}. They can book again now.`);
    });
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

function show(view) {
  currentView = view;
  document.querySelectorAll('.side-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('table-title').textContent = view === 'dashboard' ? 'Recent Reservations' : view === 'reservations' ? 'All Reservations' : view === 'equipment' ? 'Equipment Overview' : 'Member Access';
  document.querySelector('.table-panel').classList.toggle('hidden', view === 'equipment' || view === 'members');
  $('equipment-panel').classList.toggle('hidden', view !== 'equipment'); $('members-panel').classList.toggle('hidden', view !== 'members');
  $('welcome-title').innerHTML = view === 'dashboard' ? 'All <em>reservations.</em>' : view === 'reservations' ? 'All <em>reservations.</em>' : view === 'equipment' ? 'Club <em>equipment.</em>' : 'Member <em>access.</em>';
  if (view === 'equipment') renderEquipment(); render();
}

// ---------- Live updates and alerts ----------

function setLive(state) {
  const pill = $('live-status'); if (!pill) return;
  pill.textContent = state === 'live' ? '● Live' : state === 'offline' ? '○ Offline — retrying' : '○ Connecting…';
  pill.classList.toggle('offline', state !== 'live');
}

function describeBooking(row) {
  return `${row.member_id} booked ${row.bow_name} · ${row.date} · ${row.time_slot}`;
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
        toast(`Cancelled: ${payload.new.member_id} · ${payload.new.bow_name} · ${payload.new.date} · ${payload.new.time_slot}`);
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
  if (!confirm('Reset all booking data? This permanently removes every reservation and all cooldown history. Member IDs, login settings, and bow inventory will remain unchanged.')) return;
  const confirmation = prompt('To confirm, type RESET in capital letters.');
  if (confirmation !== 'RESET') { if (confirmation !== null) alert('Reset cancelled. Please type RESET exactly to continue.'); return; }
  const a = await sb.from('reservations').delete().not('id', 'is', null);
  if (a.error) return failed(a.error, 'Resetting');
  const b = await sb.from('members').update({ cooldown_reset_at: null }).not('member_id', 'is', null);
  if (b.error) return failed(b.error, 'Resetting the cooldowns');
  $('search').value = ''; $('date-filter').value = ''; await reloadAndRender();
  alert('All booking data, cooldown history, and cooldown reset overrides have been reset. Member accounts, login settings, and bow inventory were preserved.');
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
    await loadAll(); renderEquipment(); render();
    subscribeLive();
  } catch (e) {
    console.error(e);
    $('page-content').classList.remove('hidden');
    setLive('offline');
  }
}
start();
