const KEY = 'csuArcheryReservations';
const BOWS_KEY = 'csuArcheryBows';
const DEFAULT_BOWS = [
  { id: 1, name: 'Recurve 01', type: 'Recurve', weight: '28–40 lbs', location: 'Equipment Room A', description: 'A recurve bow for archers practicing with club equipment.' },
  ...Array.from({ length: 9 }, (_, i) => ({ id: i + 2, name: `PVC Bow ${String(i + 2).padStart(2, '0')}`, type: 'PVC', weight: '18 lbs', location: 'Equipment Room A', description: 'A lightweight PVC training bow, ideal for beginners learning basic form.' }))
];
const $ = id => document.getElementById(id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
function read() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
function readBows() {
  try { const saved = JSON.parse(localStorage.getItem(BOWS_KEY)); if (Array.isArray(saved)) return saved; } catch {}
  localStorage.setItem(BOWS_KEY, JSON.stringify(DEFAULT_BOWS));
  return DEFAULT_BOWS.map(bow => ({ ...bow }));
}
let BOWS = readBows();
function bowFor(id) {
  const bow = BOWS.find(b => b.id === Number(id));
  if (bow) return bow;
  const oldReservation = read().find(item => Number(item.bowId) === Number(id) && item.bowName);
  return { name: oldReservation?.bowName || 'Removed bow', type: oldReservation?.bowType || '—', weight: '—', location: '—' };
}
function ref(item) { return item.reference || item.referenceNumber || ('CSU-' + String(item.id || '').replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()); }
function render() {
  BOWS = readBows();
  const all = read();
  const search = $('search').value.trim().toLowerCase();
  const date = $('date-filter').value;
  const upcoming = all.filter(x => x.status !== 'Cancelled' && x.date >= today());
  const members = new Set(all.map(x => x.memberId));
  $('total-count').textContent = all.length;
  $('upcoming-count').textContent = upcoming.length;
  $('bow-count').textContent = BOWS.length;
  $('member-count').textContent = members.size;
  let filtered = all.filter(item => {
    const b = bowFor(item.bowId);
    const hay = [ref(item), item.memberId, b.name, b.type, item.status, item.date].join(' ').toLowerCase();
    return (!search || hay.includes(search)) && (!date || item.date === date);
  }).sort((a,b) => a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot)));
  $('result-count').textContent = `${filtered.length} reservation${filtered.length === 1 ? '' : 's'}`;
  $('reservation-rows').replaceChildren();
  $('empty-state').classList.toggle('hidden', filtered.length > 0);
  filtered.forEach(item => {
    const b = bowFor(item.bowId), tr = document.createElement('tr');
    [ref(item), item.memberId, b.name, b.type, item.date, item.timeSlot, b.location].forEach(value => { const td = document.createElement('td'); td.textContent = value || '—'; tr.appendChild(td); });
    const statusTd = document.createElement('td'), badge = document.createElement('span');
    badge.className = 'status' + (item.status === 'Cancelled' ? ' cancelled' : '');
    badge.textContent = item.status === 'Cancelled' ? 'Cancelled' : item.status === 'Completed' ? 'Completed' : 'Confirmed';
    statusTd.appendChild(badge); tr.appendChild(statusTd);
    const actionTd = document.createElement('td');
    if (item.status !== 'Cancelled') {
      const button = document.createElement('button'); button.className = 'row-action'; button.textContent = 'Cancel';
      button.addEventListener('click', () => { if (!confirm(`Cancel reservation for ${item.memberId}? The booking history will still count toward the cooldown unless an officer resets it.`)) return; const list = read(); const found = list.find(x => x.id === item.id); if (found) found.status = 'Cancelled'; localStorage.setItem(KEY, JSON.stringify(list)); render(); });
      actionTd.appendChild(button);
    }
    const resetButton = document.createElement('button'); resetButton.className = 'row-action'; resetButton.textContent = 'Reset cooldown';
    resetButton.title = 'Allow this member to book again by resetting their borrowing cooldown';
    resetButton.addEventListener('click', () => {
      if (!confirm(`Reset the borrowing cooldown for member ${item.memberId}? This will let them make a new booking immediately. Their reservation records will be kept.`)) return;
      let resets = {};
      try { resets = JSON.parse(localStorage.getItem('csuArcheryCooldownResets')) || {}; } catch {}
      resets[item.memberId] = new Date().toISOString();
      localStorage.setItem('csuArcheryCooldownResets', JSON.stringify(resets));
      alert(`Cooldown reset for ${item.memberId}. They can book again now.`);
      render();
    });
    actionTd.appendChild(resetButton);
    const deleteButton = document.createElement('button'); deleteButton.className = 'row-action'; deleteButton.textContent = 'Delete booking';
    deleteButton.title = 'Permanently remove this reservation record';
    deleteButton.addEventListener('click', () => {
      if (!confirm(`Permanently delete this reservation for ${item.memberId}? This cannot be undone.`)) return;
      localStorage.setItem(KEY, JSON.stringify(read().filter(x => x.id !== item.id)));
      render();
    });
    actionTd.appendChild(deleteButton);
    tr.appendChild(actionTd); $('reservation-rows').appendChild(tr);
  });
}
function renderEquipment() {
  BOWS = readBows();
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
    remove.addEventListener('click', () => {
      if (!confirm(`Remove “${b.name}” from the bookable equipment list? Existing reservation history will be kept, but members will no longer be able to book this bow.`)) return;
      const next = readBows().filter(item => item.id !== b.id);
      localStorage.setItem(BOWS_KEY, JSON.stringify(next));
      BOWS = next; renderEquipment(); render();
    });
    row.append(details, remove); box.appendChild(row);
  });
}
function show(view) {
  document.querySelectorAll('.side-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('table-title').textContent = view === 'dashboard' ? 'Recent Reservations' : view === 'reservations' ? 'All Reservations' : view === 'equipment' ? 'Equipment Overview' : 'Member Access';
  document.querySelector('.table-panel').classList.toggle('hidden', view === 'equipment' || view === 'members');
  $('equipment-panel').classList.toggle('hidden', view !== 'equipment'); $('members-panel').classList.toggle('hidden', view !== 'members');
  $('welcome-title').innerHTML = view === 'dashboard' ? 'All <em>reservations.</em>' : view === 'reservations' ? 'All <em>reservations.</em>' : view === 'equipment' ? 'Club <em>equipment.</em>' : 'Member <em>access.</em>';
  if (view === 'equipment') renderEquipment(); render();
}
document.querySelectorAll('.side-link').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
$('search').addEventListener('input', render); $('date-filter').addEventListener('change', render);
$('clear-filter').addEventListener('click', () => { $('search').value = ''; $('date-filter').value = ''; render(); });
$('refresh').addEventListener('click', () => { BOWS = readBows(); renderEquipment(); render(); });
$('add-bow-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('bow-name').value.trim(), type = $('bow-type').value.trim(), weight = $('bow-weight').value.trim(), location = $('bow-location').value.trim(), description = $('bow-description').value.trim();
  if (!name || !type || !weight || !location) { alert('Please complete the bow name, type, draw weight, and location.'); return; }
  const bows = readBows();
  if (bows.some(b => b.name.toLowerCase() === name.toLowerCase())) { alert('A bow with that name already exists. Please use a unique name.'); return; }
  const newId = Math.max(0, ...bows.map(b => Number(b.id) || 0), ...read().map(item => Number(item.bowId) || 0)) + 1;
  bows.push({ id: newId, name, type, weight, location, description: description || `${type} bow available for club practice.` });
  localStorage.setItem(BOWS_KEY, JSON.stringify(bows));
  $('add-bow-form').reset(); BOWS = bows; renderEquipment(); render();
  alert(`${name} has been added to the bookable equipment list.`);
});
$('reset-data').addEventListener('click', () => {
  if (!confirm('Reset all booking data? This permanently removes every reservation and all cooldown history. Member IDs, login settings, and bow inventory will remain unchanged.')) return;
  const confirmation = prompt('To confirm, type RESET in capital letters.');
  if (confirmation !== 'RESET') { if (confirmation !== null) alert('Reset cancelled. Please type RESET exactly to continue.'); return; }
  localStorage.removeItem(KEY); localStorage.removeItem('csuArcheryCooldownHistory'); localStorage.removeItem('csuArcheryCooldownResets');
  $('search').value = ''; $('date-filter').value = ''; render();
  alert('All booking data, cooldown history, and cooldown reset overrides have been reset. Member accounts, login settings, and bow inventory were preserved.');
});
$('exit').addEventListener('click', () => { window.location.href = 'index.html'; });
window.addEventListener('storage', event => { if (event.key === BOWS_KEY) { BOWS = readBows(); renderEquipment(); render(); } });
render();
