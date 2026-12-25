/*
  CSU Archery Club officer dashboard.
  Needs an officer account (see supabase-sql/2-add-officers.sql). New bookings appear live.
*/
const $ = id => document.getElementById(id);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

let ALL = [];     // every reservation
let BOWS = [];    // every bow
let MEMBER_TOTAL = 0;
let LOG = [];
let WAIT = [];          // students currently on a waiting list           // officer activity log, newest first
let MEMBERS = [];       // every authorized student: { member_id, cooldown_reset_at }
const nameOf = id => { const m = MEMBERS.find(x => x.member_id === id); return (m && m.full_name) || ''; };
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
  return { id: r.id, reference: r.reference, memberId: r.member_id, bowId: r.bow_id, bowName: r.bow_name, bowType: r.bow_type, date: r.date, timeSlot: r.time_slot, status: r.status, createdAt: r.created_at,
    passToken: r.pass_token, pickedUpAt: r.picked_up_at, pickedUpBy: r.picked_up_by, returnedAt: r.returned_at, returnedBy: r.returned_by,
    cancelledAt: r.cancelled_at, cancelledBy: r.cancelled_by, cancelledByRole: r.cancelled_by_role, creditRestored: r.credit_restored, cancelReason: r.cancel_reason };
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

// The database hands back at most 1000 rows per request, so read the reservations in pages.
async function fetchAllReservations() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('reservations').select('*').order('date', { ascending: true }).order('id', { ascending: true }).range(from, from + 999);
    if (error) return { data: null, error };
    out.push(...data);
    if (data.length < 1000) break;
  }
  return { data: out, error: null };
}

let MERCH = [], MERCH_MISSING = false;
let MAINT = [], EQUIP_MISSING = false;
let ANN = [], ANN_MISSING = false;
let WEB_SIGNUP = {}, WEB_MISSING = false;
let YEAR_MISSING = false, YEAR_LOCK_ALL = false, REQUESTS = [], RENEW = { start: '', end: '' }, RENEW_MISSING = false;

async function loadAll() {
  const [res, bows, members, od, log, wl, mer, mnt, ann] = await Promise.all([
    fetchAllReservations(),
    sb.from('bows').select('*').order('id'),
    sb.from('members').select('member_id, cooldown_reset_at, full_name, pw_set_at, locked_until, active, inactive_at, inactive_reason, year_level, year_locked, program, official_name').order('member_id'),
    sb.from('open_dates').select('date'),
    sb.from('activity_log').select('*').order('at', { ascending: false }).limit(500),
    sb.from('waitlist').select('*'),
    sb.from('merch_items').select('*').order('created_at', { ascending: false }),
    sb.from('maintenance_records').select('*').order('created_at', { ascending: false }),
    sb.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false })
  ]);
  ANN = ann.error ? [] : (ann.data || []);
  ANN_MISSING = !!ann.error;
  if (res.error) throw res.error;
  if (bows.error) throw bows.error;
  if (od.error) throw od.error;
  OPEN = new Set(od.data.map(r => r.date));
  ALL = res.data.map(fromRow);
  BOWS = bows.data;
  YEAR_MISSING = false;
  if (members.error) {   // new year/program columns not installed yet (15-year-level.sql): fall back to the older list
    const old = await sb.from('members').select('member_id, cooldown_reset_at, full_name, pw_set_at, locked_until, active, inactive_at, inactive_reason').order('member_id');
    if (old.error) throw old.error;
    members.data = old.data; YEAR_MISSING = true;
  }
  MEMBERS = members.data || [];
  try { const st = await sb.from('app_settings').select('value').eq('key', 'year_locked_all').maybeSingle(); YEAR_LOCK_ALL = !!(st.data && st.data.value === 'true'); } catch (e) { YEAR_LOCK_ALL = false; }
  MEMBERS = MEMBERS.filter(m => !(m.active === false && m.inactive_reason === 'Waiting for approval'));   // new sign-ups are shown in the approval list instead
  try {
    const rs = await sb.from('app_settings').select('key, value').in('key', ['renew_start', 'renew_end']);
    RENEW = { start: '', end: '' }; (rs.data || []).forEach(r => { RENEW[r.key.replace('renew_', '')] = r.value; });
    const ws = await sb.from('members').select('member_id, web_signup_at'); WEB_SIGNUP = {}; WEB_MISSING = !!ws.error;
    (ws.data || []).forEach(r => { if (r.web_signup_at) WEB_SIGNUP[r.member_id] = r.web_signup_at; });
    const rq = await sb.rpc('officer_list_requests'); RENEW_MISSING = !!rq.error; REQUESTS = rq.error ? [] : (rq.data || []);
  } catch (e) { RENEW_MISSING = true; REQUESTS = []; }
  MEMBER_TOTAL = MEMBERS.length;
  MAINT = mnt.error ? [] : (mnt.data || []);   // optional until 12-equipment-management.sql is run
  EQUIP_MISSING = !!mnt.error;
  MERCH = mer.error ? [] : (mer.data || []);
  MERCH_MISSING = !!mer.error;   // merch is optional until 11-merch.sql is run
  WAIT = wl.error ? [] : (wl.data || []).filter(w => w.status === 'Waiting' || w.status === 'Notified');
  LOG = log.error ? [] : (log.data || []);   // the log is optional until 8-activity-log-and-borrowing.sql is run
}
async function reloadAndRender() {
  try { await loadAll(); renderEquipment(); renderMerchAdmin(); renderAnnounceAdmin(); renderDates(); renderMembers(); renderCancellations(); renderBorrowing(); renderActivity(); if (currentView === 'reports') renderReports(); render(); } catch (e) { console.error(e); setLive('offline'); }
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
    const hay = [ref(item), item.memberId, nameOf(item.memberId), b.name, b.type, item.status, item.date].join(' ').toLowerCase();
    return (!search || hay.includes(search)) && (!date || item.date === date);
  }).sort((a,b) => a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot)));
  $('result-count').textContent = `${filtered.length} reservation${filtered.length === 1 ? '' : 's'}`;
  $('reservation-rows').replaceChildren();
  $('empty-state').classList.toggle('hidden', filtered.length > 0);
  filtered.forEach(item => {
    const b = bowFor(item.bowId, item), tr = document.createElement('tr');
    [ref(item), item.memberId, nameOf(item.memberId), b.name, b.type, item.date, slotLabel(item.timeSlot), b.location].forEach(value => { const td = document.createElement('td'); td.textContent = value || '—'; tr.appendChild(td); });
    const statusTd = document.createElement('td'); statusTd.appendChild(stateBadge(item)); tr.appendChild(statusTd);
    const actionTd = document.createElement('td'); actionTd.className = 'action-cell';
    actionButtons(item).forEach(btn => actionTd.appendChild(btn));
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

// ---------- Equipment: condition, maintenance, QR ----------
const addDaysTo = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const bowCode = b => b.equipment_code || `BOW-${String(b.id).padStart(3, '0')}`;
const bowUsage = b => ALL.filter(r => r.bowId === b.id && r.pickedUpAt).length;
const bowDown = b => b.bookable === false || b.condition === 'Damaged' || b.availability === 'Maintenance';
function inspectionState(b) {
  if (!b.next_inspection_due) return b.last_inspection ? { text: `Inspected ${b.last_inspection}`, cls: '' } : { text: 'No inspection recorded', cls: 'muted' };
  const late = b.next_inspection_due < today();
  return { text: late ? `Inspection overdue (was due ${b.next_inspection_due})` : `Next inspection ${b.next_inspection_due}`, cls: late ? 'bad' : '' };
}
const bowQrUrl = b => { const q = qrcode(0, 'M'); q.addData(`CSUAC-BOW:${bowCode(b)}`); q.make(); return q.createDataURL(8, 4); };

function renderEquipment() {
  const box = $('equipment-list'); box.replaceChildren();
  $('equipment-count-label').textContent = `${BOWS.length} bow${BOWS.length === 1 ? '' : 's'}`;
  $('equipment-setup-note').classList.toggle('hidden', !EQUIP_MISSING);
  if (!BOWS.length) { const empty = document.createElement('p'); empty.className = 'inventory-empty'; empty.textContent = 'No bows in the bookable inventory. Use the form above to add equipment.'; box.appendChild(empty); return; }
  BOWS.forEach(b => {
    const row = document.createElement('div'); row.className = 'equipment-row' + (bowDown(b) ? ' is-down' : '');
    const details = document.createElement('div'); details.className = 'equipment-details';
    const name = document.createElement('strong'); name.textContent = b.name;
    const code = document.createElement('span'); code.className = 'bow-code'; code.textContent = bowCode(b); name.append(' ', code);
    const detail = document.createElement('small'); detail.textContent = `${b.type} · ${b.weight} · ${b.location}`;
    const badges = document.createElement('span'); badges.className = 'bow-badges';
    const badge = (text, cls) => { const x = document.createElement('em'); x.textContent = text; if (cls) x.className = cls; badges.appendChild(x); };
    if (!EQUIP_MISSING) {
      badge(b.condition || 'Good', (b.condition || 'Good') === 'Good' ? 'live' : (b.condition === 'Damaged' ? 'bad' : 'warn'));
      badge(b.availability === 'Maintenance' ? 'Under maintenance' : 'Available', b.availability === 'Maintenance' ? 'bad' : 'live');
      const ins = inspectionState(b); badge(ins.text, ins.cls);
      badge(`Borrowed ${bowUsage(b)}×`, '');
    }
    details.append(name, detail, badges);
    const actions = document.createElement('div'); actions.className = 'equipment-actions';
    if (!EQUIP_MISSING) { const more = document.createElement('button'); more.className = 'row-action'; more.type = 'button'; more.textContent = 'Condition & maintenance'; more.addEventListener('click', () => openBow(b.id)); actions.appendChild(more); }
    const remove = document.createElement('button'); remove.className = 'remove-bow-button'; remove.textContent = 'Remove';
    remove.addEventListener('click', async () => {
      if (!confirm(`Remove “${b.name}” from the bookable equipment list? Existing reservation history will be kept, but members will no longer be able to book this bow.`)) return;
      const { error } = await sb.from('bows').delete().eq('id', b.id);
      if (error) return failed(error, 'Removing the bow');
      await reloadAndRender();
    });
    actions.appendChild(remove);
    row.append(details, actions); box.appendChild(row);
  });
}

let OPEN_BOW = null;
function openBow(id) {
  const b = BOWS.find(x => x.id === id); if (!b) return;
  OPEN_BOW = id;
  $('bow-modal-title').textContent = `${b.name} · ${bowCode(b)}`;
  $('bow-qr').src = bowQrUrl(b);
  $('bow-condition').value = b.condition || 'Good';
  $('bow-availability').value = b.availability || 'Available';
  $('bow-purchase').value = b.purchase_date || '';
  $('bow-notes').value = b.officer_notes || '';
  $('bow-save-message').textContent = '';
  $('rec-kind').value = 'Inspection'; $('rec-description').value = ''; $('rec-photo').value = '';
  $('rec-condition').value = ''; $('rec-availability').value = '';
  $('rec-date').value = today(); $('rec-next').value = addDaysTo(today(), 90);
  $('rec-message').textContent = '';
  syncRecordForm();
  renderBowRecords();
  $('bow-modal').classList.remove('hidden');
}
function closeBow() { $('bow-modal').classList.add('hidden'); OPEN_BOW = null; }
function syncRecordForm() {
  const ins = $('rec-kind').value === 'Inspection';
  $('rec-inspection-fields').classList.toggle('hidden', !ins);
  $('rec-photo-wrap').classList.toggle('hidden', ins);
}
function renderBowRecords() {
  const box = $('bow-records'); box.replaceChildren();
  const b = BOWS.find(x => x.id === OPEN_BOW); if (!b) return;
  const list = MAINT.filter(r => r.bow_id === b.id);
  $('bow-usage').textContent = `Borrowed ${bowUsage(b)} time${bowUsage(b) === 1 ? '' : 's'} · ${inspectionState(b).text}`;
  if (!list.length) { const p = document.createElement('p'); p.className = 'inventory-empty'; p.textContent = 'No maintenance records yet.'; box.appendChild(p); return; }
  list.forEach(r => {
    const item = document.createElement('div'); item.className = 'rec-item';
    const head = document.createElement('div'); head.className = 'rec-head';
    const kind = document.createElement('strong'); kind.textContent = r.kind;
    const when = document.createElement('small'); when.textContent = `${new Date(r.created_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })}${r.created_by ? ' · ' + r.created_by : ''}`;
    const st = document.createElement('em'); st.className = 'rec-status ' + (r.status === 'Done' ? 'live' : 'warn'); st.textContent = r.status;
    head.append(kind, st, when);
    const text = document.createElement('p'); text.textContent = r.description;
    item.append(head, text);
    if (r.image_path) { const a = document.createElement('a'); const url = sb.storage.from('equipment').getPublicUrl(r.image_path).data.publicUrl; a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; const img = document.createElement('img'); img.src = url; img.alt = 'Photo of the problem'; img.className = 'rec-photo'; a.appendChild(img); item.appendChild(a); }
    if (r.status !== 'Done') {
      const acts = document.createElement('div'); acts.className = 'merch-actions';
      [['In progress', 'Mark in progress'], ['Done', 'Mark done']].forEach(([s, label]) => { if (r.status === s) return; const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'row-action'; btn.textContent = label; btn.addEventListener('click', async () => { const { data, error } = await sb.rpc('officer_set_record_status', { p_id: r.id, p_status: s }); if (error || !data || !data.ok) return failed(error || new Error('Not allowed'), 'Updating the record'); await reloadAndRender(); renderBowRecords(); }); acts.appendChild(btn); });
      item.appendChild(acts);
    }
    box.appendChild(item);
  });
}

$('rec-kind').addEventListener('change', syncRecordForm);
$('rec-date').addEventListener('change', () => { if ($('rec-date').value) $('rec-next').value = addDaysTo($('rec-date').value, 90); });
$('close-bow').addEventListener('click', closeBow);
$('bow-modal').addEventListener('click', e => { if (e.target === $('bow-modal')) closeBow(); });

$('bow-details-form').addEventListener('submit', async event => {
  event.preventDefault();
  const msg = $('bow-save-message'); msg.textContent = '';
  const row = { condition: $('bow-condition').value, availability: $('bow-availability').value, purchase_date: $('bow-purchase').value || null, officer_notes: $('bow-notes').value.trim() || null };
  const { error } = await sb.from('bows').update(row).eq('id', OPEN_BOW);
  if (error) return failed(error, 'Saving the bow');
  const upcoming = ALL.filter(r => r.bowId === OPEN_BOW && r.status === 'Reserved' && r.date >= today()).length;
  await reloadAndRender(); renderBowRecords();
  const b = BOWS.find(x => x.id === OPEN_BOW);
  msg.textContent = bowDown(b) && upcoming ? `Saved. Students can no longer book this bow. ${upcoming} upcoming reservation${upcoming === 1 ? '' : 's'} on it stay in place: cancel them from Reservations if needed.` : 'Saved.';
});

$('bow-record-form').addEventListener('submit', async event => {
  event.preventDefault();
  const msg = $('rec-message'); msg.textContent = '';
  const kind = $('rec-kind').value, description = $('rec-description').value.trim();
  if (!description) { msg.textContent = 'Please describe what was found or done.'; return; }
  const button = $('rec-save'); button.disabled = true;
  let uploaded = null;
  try {
    const file = $('rec-photo').files[0];
    if (file && kind !== 'Inspection') {
      const blob = await shrinkImage(file, 1200);
      uploaded = `${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('equipment').upload(uploaded, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) { uploaded = null; throw up.error; }
    }
    const ins = kind === 'Inspection';
    const { data, error } = await sb.rpc('officer_add_maintenance', {
      p_bow_id: OPEN_BOW, p_kind: kind, p_description: description, p_image_path: uploaded,
      p_condition: $('rec-condition').value || null, p_availability: $('rec-availability').value || null,
      p_inspected_on: ins ? ($('rec-date').value || today()) : null, p_next_due: ins ? ($('rec-next').value || null) : null });
    if (error) throw error;
    if (!data || !data.ok) throw new Error('This record could not be saved.');
    const id = OPEN_BOW; await reloadAndRender(); OPEN_BOW = id; openBow(id);
    $('rec-message').textContent = data.upcoming && ($('rec-condition').value === 'Damaged' || $('rec-availability').value === 'Maintenance') ? `Saved. ${data.upcoming} upcoming reservation${data.upcoming === 1 ? '' : 's'} on this bow stay in place: cancel them from Reservations if needed.` : 'Saved.';
  } catch (err) {
    if (uploaded) sb.storage.from('equipment').remove([uploaded]).catch(() => {});
    console.error(err); msg.textContent = err && err.message ? err.message : 'Could not save. Try again.';
  } finally { button.disabled = false; }
});

// Printable QR labels: one per bow. Scanning one in "Scan QR" shows that bow's condition and history.
function printQrLabels(bows) {
  const box = $('qr-print'); box.replaceChildren();
  bows.forEach(b => {
    const label = document.createElement('div'); label.className = 'qr-label';
    const img = document.createElement('img'); img.src = bowQrUrl(b); img.alt = `QR code for ${b.name}`;
    const n = document.createElement('strong'); n.textContent = b.name;
    const c = document.createElement('span'); c.textContent = `${bowCode(b)} · ${b.type}`;
    label.append(img, n, c); box.appendChild(label);
  });
  document.body.classList.add('printing-qr');
  const done = () => document.body.classList.remove('printing-qr');
  window.addEventListener('afterprint', done, { once: true });
  window.print();
  setTimeout(done, 1500);
}
$('print-qr-all').addEventListener('click', () => printQrLabels(BOWS));
$('print-qr-one').addEventListener('click', () => { const b = BOWS.find(x => x.id === OPEN_BOW); if (b) printQrLabels([b]); });

// ---------- Merch ----------
let MERCH_EDIT = null;          // the item being edited, or null when adding
const MERCH_MAX_SIDE = 800;     // photos are shrunk to this many pixels before upload

const merchUrl = path => sb.storage.from('merch').getPublicUrl(path).data.publicUrl;
const merchPriceText = p => (p === null || p === undefined || p === '') ? 'No price' : '₱' + Number(p).toLocaleString('en-PH', { maximumFractionDigits: 2 });

// Shrinks a photo in the browser so phone pictures (5 MB+) upload as small files.
async function shrinkImage(file, maxSide = MERCH_MAX_SIDE) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Please choose a JPG, PNG or WebP photo.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('That photo could not be read.');
  if (blob.size > 2 * 1024 * 1024) throw new Error('That photo is still too large. Try a smaller one.');
  return blob;
}

function setMerchForm(item) {
  MERCH_EDIT = item || null;
  $('merch-form-title').textContent = item ? `Editing: ${item.name}` : 'Add a new item';
  $('merch-name').value = item ? item.name : '';
  $('merch-price').value = item && item.price !== null ? item.price : '';
  $('merch-link').value = item ? item.link : '';
  $('merch-description').value = item ? (item.description || '') : '';
  $('merch-photo').value = '';
  $('merch-soldout').checked = item ? item.sold_out : false;
  $('merch-hidden').checked = item ? item.hidden : false;
  $('merch-photo-note').textContent = item && item.image_path ? 'A photo is saved. Choose a new one only to replace it.' : 'Optional. JPG, PNG or WebP. It is shrunk automatically.';
  $('merch-save').textContent = item ? 'Save changes' : '＋ Add merch';
  $('merch-cancel-edit').classList.toggle('hidden', !item);
  $('merch-message').textContent = '';
}

function renderMerchAdmin() {
  const box = $('merch-list'); box.replaceChildren();
  $('merch-count-label').textContent = `${MERCH.length} item${MERCH.length === 1 ? '' : 's'}`;
  $('merch-setup-note').classList.toggle('hidden', !MERCH_MISSING);
  if (!MERCH.length) { const p = document.createElement('p'); p.className = 'inventory-empty'; p.textContent = MERCH_MISSING ? 'The merch table is not set up yet.' : 'No merch yet. Students see "No merch is available at the moment." Add an item above.'; box.appendChild(p); return; }
  MERCH.forEach(m => {
    const row = document.createElement('div'); row.className = 'merch-row';
    const pic = document.createElement('div'); pic.className = 'merch-thumb';
    if (m.image_path) { const img = document.createElement('img'); img.alt = ''; img.src = merchUrl(m.image_path); pic.appendChild(img); }
    const info = document.createElement('div'); info.className = 'merch-info';
    const name = document.createElement('strong'); name.textContent = m.name;
    const meta = document.createElement('small'); meta.textContent = `${merchPriceText(m.price)} · ${m.link}`;
    const badges = document.createElement('span'); badges.className = 'merch-badges';
    [[m.hidden, 'Hidden from students'], [m.sold_out, 'Sold out']].forEach(([on, text]) => { if (on) { const b = document.createElement('em'); b.textContent = text; badges.appendChild(b); } });
    if (!m.hidden && !m.sold_out) { const b = document.createElement('em'); b.className = 'live'; b.textContent = 'Visible'; badges.appendChild(b); }
    info.append(name, meta, badges);
    const actions = document.createElement('div'); actions.className = 'merch-actions';
    const mk = (label, fn, danger) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'row-action' + (danger ? ' danger' : ''); b.textContent = label; b.addEventListener('click', fn); actions.appendChild(b); };
    mk('Edit', () => { setMerchForm(m); $('merch-form').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    mk(m.hidden ? 'Show' : 'Hide', () => merchPatch(m, { hidden: !m.hidden }));
    mk(m.sold_out ? 'Back in stock' : 'Mark sold out', () => merchPatch(m, { sold_out: !m.sold_out }));
    mk('Delete', async () => {
      if (!confirm(`Delete “${m.name}”? Students will no longer see it. This cannot be undone.`)) return;
      const { error } = await sb.from('merch_items').delete().eq('id', m.id);
      if (error) return failed(error, 'Deleting the item');
      if (m.image_path) await sb.storage.from('merch').remove([m.image_path]);
      await reloadAndRender();
    }, true);
    row.append(pic, info, actions); box.appendChild(row);
  });
}

async function merchPatch(item, patch) {
  const { error } = await sb.from('merch_items').update(patch).eq('id', item.id);
  if (error) return failed(error, 'Updating the item');
  await reloadAndRender();
}

$('merch-cancel-edit').addEventListener('click', () => setMerchForm(null));

$('merch-form').addEventListener('submit', async event => {
  event.preventDefault();
  const msg = $('merch-message'); msg.textContent = '';
  const name = $('merch-name').value.trim();
  const link = $('merch-link').value.trim();
  const priceRaw = $('merch-price').value.trim();
  if (!name) { msg.textContent = 'Please type the item name.'; return; }
  if (!/^https:\/\/\S+$/i.test(link)) { msg.textContent = 'The order link must start with https:// (for example your Facebook page link).'; return; }
  if (priceRaw !== '' && !(Number(priceRaw) >= 0)) { msg.textContent = 'The price must be a number, or leave it empty.'; return; }
  const button = $('merch-save'); button.disabled = true;
  let uploaded = null;
  try {
    const file = $('merch-photo').files[0];
    if (file) {
      const blob = await shrinkImage(file);
      uploaded = `${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('merch').upload(uploaded, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) { uploaded = null; throw up.error; }
    }
    const row = { name, link, price: priceRaw === '' ? null : Number(priceRaw), description: $('merch-description').value.trim() || null, sold_out: $('merch-soldout').checked, hidden: $('merch-hidden').checked };
    if (uploaded) row.image_path = uploaded;
    const res = MERCH_EDIT ? await sb.from('merch_items').update(row).eq('id', MERCH_EDIT.id) : await sb.from('merch_items').insert(row);
    if (res.error) throw res.error;
    if (uploaded && MERCH_EDIT && MERCH_EDIT.image_path) await sb.storage.from('merch').remove([MERCH_EDIT.image_path]);
    const edited = !!MERCH_EDIT;
    setMerchForm(null);
    await reloadAndRender();
    toast(edited ? 'Merch item saved.' : 'Merch item added. Students can see it now.');
  } catch (err) {
    if (uploaded) sb.storage.from('merch').remove([uploaded]).catch(() => {});
    console.error(err);
    msg.textContent = err && err.message ? err.message : 'Could not save. Check your internet connection and try again.';
  } finally { button.disabled = false; }
});

// ---------- Borrowing tracker: states, buttons, QR scanning ----------

const GRACE_MINUTES = 30;   // how long after the slot ends before an unreturned bow counts as overdue
const slotEnd = (date, slot) => new Date(`${date}T${String(slot).split('–')[1]}:00+08:00`);
// Reserved -> Picked up -> Returned.  Overdue = picked up but not returned after the slot + grace.  Missed = never picked up.
function reservationState(x) {
  if (x.status === 'Cancelled') return 'Cancelled';
  if (x.returnedAt) return 'Returned';
  const late = Date.now() > slotEnd(x.date, x.timeSlot).getTime() + GRACE_MINUTES * 60000;
  if (x.pickedUpAt) return late ? 'Overdue' : 'Picked up';
  return late ? 'Missed' : 'Reserved';
}
function stateBadge(x) {
  const st = reservationState(x), b = document.createElement('span');
  b.className = 'status state-' + st.toLowerCase().replace(' ', '-') + (st === 'Cancelled' ? ' cancelled' : '');
  b.textContent = st; return b;
}
const timeOnly = iso => iso ? new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) : '';

function actionButtons(item) {
  const st = reservationState(item), out = [];
  const mk = (label, fn, cls = '') => { const b = document.createElement('button'); b.className = 'row-action ' + cls; b.textContent = label; b.addEventListener('click', fn); return b; };
  if (st === 'Reserved' || (st === 'Missed' && item.date === today())) out.push(mk('Mark picked up', () => borrowAction(item, 'pickup')));
  if (st === 'Picked up' || st === 'Overdue') { out.push(mk('Mark returned', () => borrowAction(item, 'return'))); out.push(mk('Undo pickup', () => borrowAction(item, 'undo_pickup'), 'ghost')); }
  if (st === 'Returned') out.push(mk('Undo return', () => borrowAction(item, 'undo_return'), 'ghost'));
  if (st === 'Reserved' || st === 'Missed') out.push(mk('Cancel', () => cancelBooking(item), 'ghost'));
  return out;
}

async function cancelBooking(item) {
  if (!confirm(`Cancel reservation for ${item.memberId}? The student gets their booking credit back, and this is saved in the Cancellations history.`)) return;
  const why = prompt('Reason for cancelling (optional, shown in the Cancellations history):', '');
  if (why === null) return;
  const { error } = await sb.from('reservations').update({ status: 'Cancelled', cancel_reason: why.trim().slice(0, 200) || null }).eq('id', item.id);
  if (error) return failed(error, 'Cancelling');
  await reloadAndRender();
}

const BORROW_ERRORS = {
  wrong_day: r => `This booking is for ${r.date}, not today. Bows can only be picked up on the booked day.`,
  already_picked_up: () => 'This bow was already marked as picked up.',
  already_returned: () => 'This bow was already marked as returned.',
  not_picked_up: () => 'This bow has not been picked up yet.',
  not_active: () => 'This reservation is cancelled.',
  not_officer: () => 'Only signed-in officers can do this.',
  not_found: () => 'Reservation not found.'
};
async function borrowAction(item, action) {
  const { data, error } = await sb.rpc('officer_borrow_action', { p_id: item.id, p_action: action });
  if (error) return failed(error, 'Updating the borrowing status');
  if (!data.ok) { alert((BORROW_ERRORS[data.code] || (() => 'That could not be done.'))(data)); await reloadAndRender(); return data; }
  await reloadAndRender();
  const who = nameOf(item.memberId) || item.memberId;
  toast({ pickup: `Picked up: ${who} · ${item.bowName}`, return: `Returned: ${who} · ${item.bowName}`, undo_pickup: `Pickup undone: ${who}`, undo_return: `Return undone: ${who}` }[action]);
  return data;
}

function renderBorrowing() {
  const body = $('borrow-rows'); if (!body) return;
  const t = today();
  const live = ALL.filter(x => x.status !== 'Cancelled' && (x.date === t || ['Picked up', 'Overdue'].includes(reservationState(x))));
  const order = { Overdue: 0, 'Picked up': 1, Reserved: 2, Missed: 3, Returned: 4 };
  live.sort((a, b) => order[reservationState(a)] - order[reservationState(b)] || a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot)));
  const n = st => ALL.filter(x => reservationState(x) === st).length;
  $('bw-waiting').textContent = ALL.filter(x => x.date === t && reservationState(x) === 'Reserved').length;
  $('bw-out').textContent = n('Picked up');
  $('bw-overdue').textContent = n('Overdue');
  $('bw-returned').textContent = ALL.filter(x => x.date === t && reservationState(x) === 'Returned').length;
  body.replaceChildren();
  $('borrow-empty').classList.toggle('hidden', live.length > 0);
  live.forEach(x => {
    const tr = document.createElement('tr');
    const who = document.createElement('td'); who.textContent = x.memberId; if (nameOf(x.memberId)) { const sm = document.createElement('small'); sm.className = 'reset-note'; sm.textContent = ' · ' + nameOf(x.memberId); who.appendChild(sm); }
    [`${shortDay(x.date)} · ${slotLabel(x.timeSlot)}`].forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    tr.appendChild(who);
    const bowTd = document.createElement('td'); bowTd.textContent = x.bowName; tr.appendChild(bowTd);
    const stTd = document.createElement('td'); stTd.appendChild(stateBadge(x));
    if (x.pickedUpAt) { const sm = document.createElement('small'); sm.className = 'reset-note'; sm.textContent = ` out ${timeOnly(x.pickedUpAt)}${x.returnedAt ? ', back ' + timeOnly(x.returnedAt) : ''}`; stTd.appendChild(sm); }
    tr.appendChild(stTd);
    const act = document.createElement('td'); act.className = 'action-cell'; actionButtons(x).forEach(b => act.appendChild(b)); tr.appendChild(act);
    body.appendChild(tr);
  });
}

// ---- QR scanning (camera) ----
let scanStream = null, scanTimer = null;
function stopScan() {
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
  const v = $('scan-video'); if (v) v.srcObject = null;
}
function openScan() { $('scan-modal').classList.remove('hidden'); $('scan-result').replaceChildren(); $('scan-code').value = ''; startScan(); }
function closeScan() { stopScan(); $('scan-modal').classList.add('hidden'); }
async function startScan() {
  const note = $('scan-note'); note.textContent = '';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { note.textContent = 'This browser cannot use the camera here. Type the reference number below instead.'; return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const v = $('scan-video'); v.srcObject = scanStream; await v.play();
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    note.textContent = 'Point the camera at the QR on the student\'s school ID, or at their booking QR pass.';
    scanTimer = setInterval(() => {
      if (!v.videoWidth) return;
      canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR && jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) { stopScan(); checkPass(code.data); }
    }, 250);
  } catch (e) {
    note.textContent = 'Camera is blocked or unavailable. Allow camera access for this site, or type the reference number below.';
  }
}

// Look a pass up by its QR text, its secret code or its reference number, and show what the officer should do.
async function checkPass(text) {
  const raw = String(text || '').trim(); if (!raw) return;
  const box = $('scan-result'); box.replaceChildren();
  const card = (cls, title, lines, buttons) => {
    const d = document.createElement('div'); d.className = 'scan-card ' + cls;
    const h = document.createElement('strong'); h.textContent = title; d.appendChild(h);
    lines.filter(Boolean).forEach(l => { const p = document.createElement('p'); p.textContent = l; d.appendChild(p); });
    (buttons || []).forEach(b => d.appendChild(b)); box.appendChild(d);
  };
  if (/^CSUAC-BOW:/i.test(raw)) {
    const code = raw.replace(/^CSUAC-BOW:/i, '').trim().toUpperCase();
    const b = BOWS.find(x => bowCode(x).toUpperCase() === code);
    if (!b) return card('bad', '✗ Unknown bow', [`No bow has the ID ${code}.`]);
    const down = bowDown(b), recs = MAINT.filter(r => r.bow_id === b.id), open = recs.filter(r => r.status !== 'Done').length;
    return card(down ? 'bad' : 'good', `${down ? '⚠' : '✓'} ${b.name} · ${bowCode(b)}`,
      [`${b.type} · ${b.weight} · ${b.location}`, `Condition: ${b.condition || 'Good'} · ${b.availability === 'Maintenance' ? 'Under maintenance (not bookable)' : 'Available'}`,
       inspectionState(b).text, `Borrowed ${bowUsage(b)} time${bowUsage(b) === 1 ? '' : 's'}`, open ? `${open} open maintenance item${open === 1 ? '' : 's'}` : 'No open maintenance items'],
      [(() => { const x = document.createElement('button'); x.className = 'scan-act'; x.textContent = 'Open condition & maintenance'; x.addEventListener('click', () => { closeScan(); show('equipment'); openBow(b.id); }); return x; })()]);
  }
  // The QR on the school ID holds the plain student ID number (e.g. 251-03182)
  if (/^\d{3}-\d{5}$/.test(raw)) {
    const member = MEMBERS.find(m => m.member_id === raw);
    if (!member) return card('bad', '✗ This ID is not on the club list', [`${raw} is not an authorized member.`, 'They need to be added to the member list before they can book.']);
    const who = nameOf(raw), t = today(), nowIdx = new Date().getHours() * 60 + new Date().getMinutes();
    const startMin = x => { const m = /^(\d{2}):(\d{2})/.exec(String(x.timeSlot)); return m ? (+m[1]) * 60 + (+m[2]) : 0; };
    const mine = ALL.filter(x => x.memberId === raw && reservationState(x) !== 'Cancelled');
    const out = mine.filter(x => ['Picked up', 'Overdue'].includes(reservationState(x)));            // still holding a bow
    const todays = mine.filter(x => x.date === t && !out.includes(x) && reservationState(x) !== 'Returned')
      .sort((p, q) => Math.abs(startMin(p) - nowIdx) - Math.abs(startMin(q) - nowIdx));
    const list = [...out, ...todays];
    const head = who ? `${who} · ${raw}` : raw;
    if (!list.length) {
      const next = mine.filter(x => x.date > t && reservationState(x) === 'Reserved').sort((p, q) => p.date.localeCompare(q.date) || String(p.timeSlot).localeCompare(String(q.timeSlot)))[0];
      return card('bad', '✗ No booking for today', [head, next ? `Next booking: ${next.bowName} on ${next.date} · ${slotLabel(next.timeSlot)}` : 'This student has no upcoming bookings.']);
    }
    card('good', `✓ ID matches: ${head}`, [list.length === 1 ? 'This student has 1 booking to handle:' : `This student has ${list.length} bookings to handle:`]);
    list.forEach(item => renderItem(item, box, card));
    return;
  }
  const token = raw.replace(/^CSUAC:/i, '').trim();
  let item = ALL.find(x => x.reference && x.reference.toLowerCase() === token.toLowerCase());
  if (!item) { const { data } = await sb.from('reservations').select('*').eq('pass_token', token); if (data && data[0]) item = fromRow(data[0]); }
  if (!item) return card('bad', '✗ Not a valid pass', ['No reservation matches this code.']);
  renderItem(item, box, card);
}

// Show one reservation to the officer with the right button (pick up / return).
function renderItem(item, box, card) {
  const st = reservationState(item), who = nameOf(item.memberId);
  const info = [who ? `${who} · ${item.memberId}` : item.memberId, `${item.bowName} (${item.bowType})`, `${item.date} · ${slotLabel(item.timeSlot)}`, item.reference ? `Reference ${item.reference}` : ''];
  const done = async action => { const r = await borrowAction(item, action); if (r && r.ok) { box.replaceChildren(); card('ok', action === 'pickup' ? '✓ Marked as picked up' : '✓ Marked as returned', [who || item.memberId, `${item.bowName}`]); } };
  const btn = (label, action) => { const b = document.createElement('button'); b.className = 'scan-act'; b.textContent = label; b.addEventListener('click', () => done(action)); return b; };
  const remind = 'Check their physical ID before handing over the bow.';
  if (st === 'Cancelled') return card('bad', '✗ This reservation was cancelled', info);
  if (st === 'Returned') return card('warn', 'Already returned', [...info, `Returned at ${timeOnly(item.returnedAt)}`]);
  if (st === 'Picked up' || st === 'Overdue') return card(st === 'Overdue' ? 'bad' : 'warn', st === 'Overdue' ? '⚠ Overdue: picked up, not returned' : 'Already picked up', [...info, `Picked up at ${timeOnly(item.pickedUpAt)}`], [btn('Mark returned', 'return')]);
  if (item.date !== today()) return card('bad', `✗ This booking is for ${item.date}, not today`, info);
  return card('good', st === 'Missed' ? '✓ Valid for today (slot already ended)' : '✓ Valid for today', [...info, remind], [btn('Mark picked up', 'pickup')]);
}

// ---------- Activity log ----------

const ACTION_TEXT = {
  cancel_reservation: d => `Cancelled ${who(d.member_id)}'s booking: ${d.bow} · ${d.date} · ${slotLabel(d.slot)}${d.credit_restored === false ? ' (credit not restored)' : ' (credit restored)'}`,
  reset_weekly_limit: d => `Reset the weekly limit for ${who(d.member_id)}`,
  reset_password: d => `Reset the password of ${who(d.member_id)}`,
  edit_name: d => `Changed the name of ${d.member_id}: "${d.old || 'none'}" to "${d.new}"`,
  bow_record: d => `${d.kind} on ${d.name}: now ${d.condition}, ${d.availability === 'Maintenance' ? 'under maintenance' : 'available'}`,
  ann_add: d => `Posted announcement: ${d.title}`,
  ann_edit: d => `Edited announcement: ${d.title}${d.pinned ? ' (pinned)' : ''}`,
  ann_remove: d => `Deleted announcement: ${d.title}`,
  merch_add: d => `Added merch: ${d.name}`,
  merch_edit: d => `Edited merch: ${d.name}${d.hidden ? ' (hidden)' : ''}${d.sold_out ? ' (sold out)' : ''}`,
  merch_remove: d => `Removed merch: ${d.name}`,
  add_bow: d => `Added equipment: ${d.name} (${d.type})`,
  edit_bow: d => `Edited equipment: ${d.name} (${d.type})`,
  remove_bow: d => `Removed equipment: ${d.name} (${d.type})`,
  edit_year: d => `Set the year of ${d.member_id}: ${d.old || 'none'} to ${d.new || 'none'}`,
  renewal_dates: d => `Set the renewal period: ${d.start} to ${d.end}`,
  request_approve: d => `Approved the ${d.kind === 'new' ? 'new sign-up' : 'renewal'} of ${d.member_id}`,
  request_reject: d => `Rejected the ${d.kind === 'new' ? 'new sign-up' : 'renewal'} of ${d.member_id}`,
  edit_program: d => `Set the program of ${d.member_id} to ${d.new || 'none'}`,
  year_lock: d => `${d.locked ? 'Locked' : 'Unlocked'} the year of ${d.member_id}`,
  year_lock_all: d => d.locked ? 'Locked year editing for everyone' : 'Unlocked year editing for everyone',
  member_deactivate: d => `Made ${d.member_id} inactive (${d.cancelled || 0} upcoming bookings cancelled)`,
  member_reactivate: d => `Reactivated ${d.member_id}`,
  semester_renewal: d => `Semester renewal: ${d.listed} IDs listed, ${d.new} added, ${d.reactivated} reactivated, ${d.deactivated} made inactive, ${d.cancelled} bookings cancelled`,
  delete_reservations: d => `Deleted all reservation records (${d.count})`,
  borrow_pickup: d => `Marked picked up: ${who(d.member_id)} · ${d.bow} · ${d.date} · ${slotLabel(d.slot)}`,
  borrow_return: d => `Marked returned: ${who(d.member_id)} · ${d.bow} · ${d.date} · ${slotLabel(d.slot)}`,
  borrow_undo_pickup: d => `Undid a pickup: ${who(d.member_id)} · ${d.bow} · ${d.date}`,
  borrow_undo_return: d => `Undid a return: ${who(d.member_id)} · ${d.bow} · ${d.date}`
};
const ACTION_LABEL = { renewal_dates: 'Renewal period', request_approve: 'Approved request', request_reject: 'Rejected request', edit_year: 'Changed year', edit_program: 'Changed program', year_lock: 'Year lock', year_lock_all: 'Year lock (everyone)', member_deactivate: 'Made inactive', member_reactivate: 'Reactivated member', semester_renewal: 'Semester renewal', cancel_reservation: 'Cancelled booking', reset_weekly_limit: 'Reset weekly limit', edit_name: 'Changed name', reset_password: 'Reset password', open_date: 'Opened date', close_date: 'Closed date', bow_record: 'Maintenance record', ann_add: 'Posted announcement', ann_edit: 'Edited announcement', ann_remove: 'Deleted announcement', merch_add: 'Added merch', merch_edit: 'Edited merch', merch_remove: 'Removed merch', add_bow: 'Added equipment', edit_bow: 'Edited equipment', remove_bow: 'Removed equipment', delete_reservations: 'Deleted data', borrow_pickup: 'Picked up', borrow_return: 'Returned', borrow_undo_pickup: 'Undid pickup', borrow_undo_return: 'Undid return' };
function who(id) { const n = nameOf(id); return n ? `${n} (${id})` : id; }

// Opening or closing many dates at once becomes one line.
function groupedLog() {
  const out = [];
  LOG.forEach(e => {
    const prev = out[out.length - 1];
    if (prev && (e.action === 'open_date' || e.action === 'close_date') && prev.action === e.action && prev.actor === e.actor && Math.abs(new Date(prev.at) - new Date(e.at)) < 15000) { prev.dates.push(e.details.date); prev.kept += (e.details.bookings_kept || 0); return; }
    out.push({ ...e, dates: e.details && e.details.date ? [e.details.date] : [], kept: (e.details && e.details.bookings_kept) || 0 });
  });
  return out;
}
function describe(e) {
  if (e.action === 'open_date' || e.action === 'close_date') {
    const ds = e.dates.slice().sort(), verb = e.action === 'open_date' ? 'Opened' : 'Closed';
    const kept = e.kept ? ` (${e.kept} existing booking${e.kept === 1 ? '' : 's'} kept)` : '';
    return ds.length === 1 ? `${verb} ${ds[0]} for booking${kept}` : `${verb} ${ds.length} dates for booking: ${ds[0]} to ${ds[ds.length - 1]}${kept}`;
  }
  return (ACTION_TEXT[e.action] || (() => e.action))(e.details || {});
}
function renderActivity() {
  const body = $('activity-rows'); if (!body) return;
  const q = $('activity-search').value.trim().toLowerCase();
  const rows = groupedLog().map(e => ({ e, text: describe(e) })).filter(r => !q || (r.e.actor + ' ' + r.text + ' ' + (ACTION_LABEL[r.e.action] || '')).toLowerCase().includes(q));
  body.replaceChildren();
  $('activity-empty').classList.toggle('hidden', rows.length > 0);
  $('activity-summary').textContent = `${LOG.length} recorded action${LOG.length === 1 ? '' : 's'}`;
  rows.forEach(({ e, text }) => {
    const tr = document.createElement('tr');
    [stamp(e.at), e.actor, ACTION_LABEL[e.action] || e.action, text].forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    body.appendChild(tr);
  });
}


// ---------- Reports ----------

const SLOTS_PER_DAY = 5;
const dayStr = d => ymd(d.getFullYear(), d.getMonth(), d.getDate());
function renderReports() {
  const box = $('reports-body'); if (!box) return;
  const days = $('rep-period').value === 'all' ? null : Number($('rep-period').value);
  const todayStr = today(), end = days ? todayStr : '9999-12-31', start = days ? addDays(todayStr, -(days - 1)) : '0000-00-00';
  const inPeriod = ALL.filter(x => x.date >= start && x.date <= end);
  const booked = inPeriod.filter(x => x.status !== 'Cancelled');
  const cancelled = inPeriod.filter(x => x.status === 'Cancelled');
  const active = new Set(booked.map(x => x.memberId)).size;
  const serviceDays = new Set([...OPEN, ...booked.map(x => x.date)].filter(d => d >= start && d <= end));
  const capacity = serviceDays.size * BOWS.length * SLOTS_PER_DAY;
  const util = capacity ? Math.round(booked.length / capacity * 100) : 0;
  const state = st => inPeriod.filter(x => reservationState(x) === st).length;
  const cards = [
    [inPeriod.length, 'RESERVATIONS', `${ALL.length} all time`],
    [booked.length, 'ACTUAL BOOKINGS', 'not cancelled'],
    [active, 'ACTIVE MEMBERS', 'booked in this period'],
    [cancelled.length, 'CANCELLED', inPeriod.length ? `${Math.round(cancelled.length / inPeriod.length * 100)}% of reservations` : '—'],
    [util + '%', 'EQUIPMENT UTILIZATION', `${booked.length} of ${capacity} slots`],
    [state('Returned') + state('Picked up'), 'BORROWED', `${state('Returned')} returned · ${state('Overdue')} overdue · ${state('Missed')} missed`]
  ];
  box.replaceChildren();
  const grid = document.createElement('div'); grid.className = 'rep-cards';
  cards.forEach(([n, l, sub]) => { const d = document.createElement('div'); d.innerHTML = '<strong></strong><small></small><em></em>'; d.children[0].textContent = n; d.children[1].textContent = l; d.children[2].textContent = sub; grid.appendChild(d); });
  box.appendChild(grid);

  const bars = (title, items, note) => {
    const sec = document.createElement('section'); sec.className = 'rep-block';
    const h = document.createElement('h3'); h.textContent = title; sec.appendChild(h);
    const max = Math.max(1, ...items.map(i => i.value));
    const chart = document.createElement('div'); chart.className = 'rep-chart';
    items.forEach(i => { const c = document.createElement('div'); c.className = 'rep-col'; c.innerHTML = '<div class="rep-barwrap"><span class="rep-val"></span><div class="rep-bar"></div></div><span class="rep-lbl"></span>'; c.querySelector('.rep-val').textContent = i.value; c.querySelector('.rep-bar').style.height = Math.max(i.value ? 4 : 0, Math.round(i.value / max * 110)) + 'px'; c.querySelector('.rep-lbl').textContent = i.label; chart.appendChild(c); });
    sec.appendChild(chart); if (note) { const p = document.createElement('p'); p.className = 'members-note'; p.textContent = note; sec.appendChild(p); }
    box.appendChild(sec);
  };
  const real = ALL.filter(x => x.status !== 'Cancelled');
  // weekly usage: last 8 weeks (Monday to Sunday)
  const thisMon = weekStartOf(todayStr), weeks = [];
  for (let i = 7; i >= 0; i--) { const ws = addDays(thisMon, -7 * i); weeks.push({ label: shortDay(ws), value: real.filter(x => x.date >= ws && x.date < addDays(ws, 7)).length }); }
  bars('Weekly usage (last 8 weeks)', weeks, 'Bookings per week, by the booked date. The label is the Monday of each week.');
  // monthly usage: last 6 months
  const [ey, em] = todayStr.split('-').map(Number), months = [];
  for (let i = 5; i >= 0; i--) { const dt = new Date(ey, em - 1 - i, 1), key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; months.push({ label: dt.toLocaleDateString('en-PH', { month: 'short' }), value: real.filter(x => x.date.startsWith(key)).length }); }
  bars('Monthly usage (last 6 months)', months);

  // most borrowed + utilization per bow
  const per = BOWS.map(b => { const n = booked.filter(x => x.bowId === b.id).length; return { name: b.name, n, pct: serviceDays.size ? Math.round(n / (serviceDays.size * SLOTS_PER_DAY) * 100) : 0 }; }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const sec = document.createElement('section'); sec.className = 'rep-block';
  sec.innerHTML = '<h3>Most borrowed bows and utilization</h3>';
  const tbl = document.createElement('div'); tbl.className = 'table-scroll'; tbl.innerHTML = '<table class="members-table"><thead><tr><th>#</th><th>BOW</th><th>BOOKINGS</th><th>UTILIZATION</th></tr></thead><tbody></tbody></table>';
  const tb = tbl.querySelector('tbody'), top = Math.max(1, ...per.map(p => p.n));
  per.forEach((p, i) => { const tr = document.createElement('tr'); [i + 1, p.name, p.n].forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    const td = document.createElement('td'); td.innerHTML = '<div class="rep-meter"><i></i></div><span></span>'; td.querySelector('i').style.width = Math.round(p.n / top * 100) + '%'; td.querySelector('span').textContent = p.pct + '%'; tr.appendChild(td); tb.appendChild(tr); });
  sec.appendChild(tbl);
  const n = document.createElement('p'); n.className = 'members-note'; n.textContent = 'Utilization = booked time slots ÷ available time slots (5 per bow per day) on days that were open for booking or had bookings.'; sec.appendChild(n);
  box.appendChild(sec);

  // waiting list right now
  const wsec = document.createElement('section'); wsec.className = 'rep-block';
  wsec.innerHTML = '<h3>Waiting list right now</h3>';
  const groups = new Map(); WAIT.forEach(w => { const k = `${w.bow_name}|${w.date}|${w.time_slot}`; groups.set(k, (groups.get(k) || 0) + 1); });
  if (!groups.size) { const p = document.createElement('p'); p.className = 'members-note'; p.textContent = 'Nobody is waiting for a slot.'; wsec.appendChild(p); }
  else { const ul = document.createElement('ul'); ul.className = 'rep-list'; [...groups.entries()].sort().forEach(([k, c]) => { const [b, d, sl] = k.split('|'); const li = document.createElement('li'); li.textContent = `${b} · ${d} · ${slotLabel(sl)}: ${c} student${c === 1 ? '' : 's'} waiting`; ul.appendChild(li); }); wsec.appendChild(ul); }
  box.appendChild(wsec);
}

function downloadXlsx() {
  const stamp = iso => iso ? new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) : '';
  const fills = { Returned: 'E1F3E6', 'Picked up': 'DDEBFA', Overdue: 'FDE2E0', Missed: 'FDE2E0', Cancelled: 'E7E9E8', Reserved: 'FFF6DA' };
  const head = ['Reference', 'Student ID', 'Name', 'Bow', 'Type', 'Date', 'Time slot', 'Status', 'Picked up at', 'Returned at', 'Cancelled by', 'Credit restored', 'Booked at'];
  const rows = ALL.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot))).map(x => {
    const st = reservationState(x);
    return [ref(x), x.memberId, nameOf(x.memberId), x.bowName, x.bowType, { t: 'date', v: x.date }, slotLabel(x.timeSlot), { v: st, fill: fills[st], bold: true },
      stamp(x.pickedUpAt), stamp(x.returnedAt), x.cancelledBy || '',
      x.status === 'Cancelled' ? (x.creditRestored === true ? 'Yes' : x.creditRestored === false ? 'No' : '') : '', stamp(x.createdAt)];
  });
  const bytes = buildXlsx('Reservations', head, rows, { widths: [14, 13, 34, 14, 11, 13, 22, 12, 24, 24, 14, 15, 24] });
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = document.createElement('a'); link.href = URL.createObjectURL(blob);
  link.download = `csuac-reservations-${today()}.xlsx`; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function downloadCsv() {
  const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const head = ['Reference', 'Student ID', 'Name', 'Bow', 'Type', 'Date', 'Time slot', 'Status', 'Picked up at', 'Returned at', 'Cancelled by', 'Credit restored', 'Booked at'];
  const rows = ALL.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.timeSlot).localeCompare(String(b.timeSlot))).map(x => [
    ref(x), x.memberId, nameOf(x.memberId), x.bowName, x.bowType, x.date, slotLabel(x.timeSlot), reservationState(x), x.pickedUpAt || '', x.returnedAt || '', x.cancelledBy || '',
    x.status === 'Cancelled' ? (x.creditRestored === true ? 'Yes' : x.creditRestored === false ? 'No' : '') : '', x.createdAt || '']);
  const csv = '﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `csuac-reservations-${today()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Cancellation history ----------

const stamp = iso => iso ? new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not recorded';

function renderCancellations() {
  const body = $('cancel-rows'); if (!body) return;
  const q = $('cancel-search').value.trim().toLowerCase();
  const all = ALL.filter(x => x.status === 'Cancelled');
  const byId = new Map(BOWS.map(b => [b.id, b]));
  const rows = all.filter(x => !q || [x.memberId, nameOf(x.memberId), x.cancelledBy, x.bowName, x.date, x.cancelReason, ref(x)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.cancelledAt || '').localeCompare(a.cancelledAt || ''));
  body.replaceChildren();
  $('cancels-empty').classList.toggle('hidden', rows.length > 0);
  const restored = all.filter(x => x.creditRestored === true).length;
  $('cancels-summary').textContent = `${all.length} cancellation${all.length === 1 ? '' : 's'} · ${restored} credit${restored === 1 ? '' : 's'} restored · ${all.filter(x => x.creditRestored === false).length} not restored`;
  rows.forEach(x => {
    const tr = document.createElement('tr');
    const who = x.cancelledByRole === 'student' ? `Student · ${x.cancelledBy}` : x.cancelledByRole === 'officer' ? `Officer · ${x.cancelledBy}` : 'Not recorded';
    const cells = [stamp(x.cancelledAt), who, x.memberId + (nameOf(x.memberId) ? ' · ' + nameOf(x.memberId) : ''), x.bowName || (byId.get(x.bowId) || {}).name || '—', `${x.date} · ${slotLabel(x.timeSlot)}`, x.cancelReason || '—'];
    cells.forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    const td = document.createElement('td'); const pill = document.createElement('span');
    pill.className = 'limit-pill ' + (x.creditRestored === true ? 'some' : x.creditRestored === false ? 'full' : '');
    pill.textContent = x.creditRestored === true ? 'Yes, restored' : x.creditRestored === false ? 'No, still counts' : 'Not recorded';
    td.appendChild(pill); tr.appendChild(td); body.appendChild(tr);
  });
}

// ---------- Members: how many times each student booked + weekly limit reset ----------

const addDays = (ds, n) => { const [y, m, d] = ds.split('-').map(Number); const dt = new Date(y, m - 1, d + n); return ymd(dt.getFullYear(), dt.getMonth(), dt.getDate()); };
// Monday of the week that contains the date (weeks run Monday to Sunday, same as the database).
function weekStartOf(ds) { const [y, m, d] = ds.split('-').map(Number); return addDays(ds, -((new Date(y, m - 1, d).getDay() + 6) % 7)); }
function shortDay(ds) { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }); }

// Bookings that count toward the limit for one student in one week (a cancelled one only stops counting if its credit was restored; bookings before an officer reset do not count).
function weekCount(memberId, weekStart, resetAt) {
  const end = addDays(weekStart, 7);
  return ALL.filter(x => x.memberId === memberId && !(x.status === 'Cancelled' && x.creditRestored) && x.date >= weekStart && x.date < end && (!resetAt || new Date(x.createdAt) > new Date(resetAt))).length;
}

async function editName(memberId, current) {
  const input = prompt(`Full name for ${memberId} (first and last name):`, current || '');
  if (input === null) return;
  const name = input.replace(/\s+/g, ' ').trim();
  if (name.length < 5 || name.length > 80 || !name.includes(' ') || /[0-9<>@#$%^&*()=+/\\|{}\[\]_;:"!?~`]/.test(name)) { alert('Please type a full name: first and last name, letters only.'); return; }
  const { error } = await sb.from('members').update({ full_name: name, name_set_at: new Date().toISOString() }).eq('member_id', memberId);
  if (error) return failed(error, 'Saving the name');
  await reloadAndRender();
  toast(`Name saved for ${memberId}: ${name}`);
}

async function resetPassword(memberId, name) {
  if (!confirm(`Reset the password for ${memberId}${name ? ' (' + name + ')' : ''}?\n\nThey will be signed out everywhere and make a new password the next time they sign in. Only do this once you are sure it is really that student.`)) return;
  const { data, error } = await sb.rpc('officer_reset_password', { p_member_id: memberId });
  if (error) return failed(error, 'Resetting the password');
  if (!data || !data.ok) { alert('Could not reset the password.'); return; }
  await reloadAndRender();
  toast(`Password reset for ${memberId}. They can create a new one when they sign in.`);
}

async function resetWeeklyLimit(memberId) {
  if (!confirm(`Reset the weekly limit for ${memberId}?\n\nUse this when the student had a valid reason for missing a booking. Their earlier bookings stay in the records, but stop counting, so they can book up to ${WEEKLY_LIMIT} times again.`)) return;
  const { error } = await sb.from('members').update({ cooldown_reset_at: new Date().toISOString() }).eq('member_id', memberId);
  if (error) return failed(error, 'Resetting the weekly limit');
  await reloadAndRender();
  toast(`Weekly limit reset for ${memberId}. They can book again.`);
}

let MEMBER_FILTER = 'signed';
function renderMembers() {
  const body = $('member-rows'); if (!body) return;
  renderRequests();
  const q = $('member-search').value.trim().toLowerCase();
  const thisWeek = weekStartOf(today()), nextWeek = addDays(thisWeek, 7);
  const bookedBy = new Map();
  ALL.forEach(x => { (bookedBy.get(x.memberId) || bookedBy.set(x.memberId, []).get(x.memberId)).push(x); });
  const isOn = m => m.active !== false;
  const counts = { noyear: MEMBERS.filter(m => isOn(m) && !m.year_level).length, all: MEMBERS.length, signed: MEMBERS.filter(m => m.pw_set_at && isOn(m)).length, not: MEMBERS.filter(m => !m.pw_set_at && isOn(m)).length, off: MEMBERS.filter(m => !isOn(m)).length };
  $('year-lock-all').checked = YEAR_LOCK_ALL; $('year-tools').classList.toggle('hidden', YEAR_MISSING);
  const chips = $('member-chips'); chips.replaceChildren();
  [['signed', 'Signed up'], ['not', 'Not signed up yet'], ['off', 'Inactive'], ...(YEAR_MISSING ? [] : [['noyear', 'Missing year']]), ['all', 'All']].forEach(([k, label]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mchip' + (MEMBER_FILTER === k ? ' on' : ''); b.textContent = `${label} ${counts[k]}`;
    b.addEventListener('click', () => { MEMBER_FILTER = k; renderMembers(); }); chips.appendChild(b);
  });
  const pass = m => MEMBER_FILTER === 'all' || (MEMBER_FILTER === 'signed' && m.pw_set_at && isOn(m)) || (MEMBER_FILTER === 'not' && !m.pw_set_at && isOn(m)) || (MEMBER_FILTER === 'off' && !isOn(m)) || (MEMBER_FILTER === 'noyear' && isOn(m) && !m.year_level);
  const rows = MEMBERS.filter(m => pass(m) && (!q || (m.member_id + ' ' + (m.full_name || '')).toLowerCase().includes(q))).map(m => {
    const list = bookedBy.get(m.member_id) || [];
    return { id: m.member_id, name: m.full_name || '', program: m.program || '', year: m.year_level || '', yLocked: !!m.year_locked,  resetAt: m.cooldown_reset_at, hasPw: !!m.pw_set_at, signedAt: m.pw_set_at, active: isOn(m), locked: m.locked_until && new Date(m.locked_until) > new Date(), total: list.length,
      now: weekCount(m.member_id, thisWeek, m.cooldown_reset_at), next: weekCount(m.member_id, nextWeek, m.cooldown_reset_at),
      last: list.reduce((a, x) => (x.date > a ? x.date : a), '') };
  }).sort((a, b) => (MEMBER_FILTER === 'signed' ? (b.signedAt || '').localeCompare(a.signedAt || '') : 0) || b.now - a.now || b.total - a.total || a.id.localeCompare(b.id));
  const shown = rows.slice(0, 100);
  body.replaceChildren();
  $('members-empty').classList.toggle('hidden', shown.length > 0);
  $('members-named').textContent = `${counts.signed} of ${MEMBERS.length} students have signed up (made a password)${counts.off ? ` · ${counts.off} inactive` : ''}.`;
  $('members-shown').textContent = `${rows.length} shown${rows.length > 100 ? ' (first 100, use search to find others)' : ''}`;
  shown.forEach(r => {
    const tr = document.createElement('tr'); if (!r.active) tr.style.opacity = '.7';
    const idTd = document.createElement('td'); idTd.textContent = r.id;
    { const t = document.createElement('span'); t.className = 'mtag ' + (!r.active ? 'off' : !r.name ? 'need' : 'act'); t.textContent = !r.active ? 'Inactive' : !r.name ? 'Needs name' : 'Active'; idTd.appendChild(t); }
    if (r.resetAt) { const s = document.createElement('small'); s.className = 'reset-note'; s.textContent = ` · limit reset ${new Date(r.resetAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}`; idTd.appendChild(s); }
    if (r.locked) { const s = document.createElement('small'); s.className = 'reset-note'; s.textContent = ' · LOCKED (too many wrong tries)'; idTd.appendChild(s); }
    const nameTd = document.createElement('td');
    if (r.name) nameTd.textContent = r.name; else { const e = document.createElement('em'); e.className = 'reset-note'; e.textContent = 'Name not set yet'; nameTd.appendChild(e); }
    const signTd = document.createElement('td'); signTd.textContent = r.signedAt ? new Date(r.signedAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
    const progTd = document.createElement('td'); progTd.textContent = r.program || '—';
    const yrTd = document.createElement('td');
    if (r.year) yrTd.textContent = r.year; else { const t = document.createElement('span'); t.className = 'mtag need'; t.textContent = 'not set'; t.style.marginLeft = '0'; yrTd.appendChild(t); }
    if (r.yLocked) { const t = document.createElement('span'); t.className = 'mtag off'; t.textContent = '🔒 locked'; yrTd.appendChild(t); }
    const totalTd = document.createElement('td'); totalTd.textContent = r.total;
    const weekTd = (n) => { const td = document.createElement('td'); const b = document.createElement('span'); b.className = 'limit-pill' + (n >= WEEKLY_LIMIT ? ' full' : n ? ' some' : ''); b.textContent = `${n} / ${WEEKLY_LIMIT}`; td.appendChild(b); if (n >= WEEKLY_LIMIT) { const f = document.createElement('small'); f.className = 'reset-note'; f.textContent = ' limit reached'; td.appendChild(f); } return td; };
    const lastTd = document.createElement('td'); lastTd.textContent = r.last ? shortDay(r.last) : '—';
    const actTd = document.createElement('td');
    const add = (label, title, fn) => { const b = document.createElement('button'); b.className = 'row-action'; b.textContent = label; b.title = title; if (actTd.childNodes.length) b.style.marginLeft = '6px'; b.addEventListener('click', fn); actTd.appendChild(b); };
    if (r.active) {
      add('Reset weekly limit', 'Use when the student had a valid reason for missing a booking', () => resetWeeklyLimit(r.id));
      add(r.name ? 'Edit name' : 'Set name', "Correct the spelling of this student's name", () => editName(r.id, r.name));
      if (r.hasPw || r.locked) add('Reset password', 'Use when the student forgot their password.', () => resetPassword(r.id, r.name));
      if (!YEAR_MISSING) {
        add('Edit year', "Set or fix this student's year level (works even when locked)", () => editYear(r.id, r.year));
        add('Program', "Set or fix this student's program", () => editProgram(r.id, r.program));
        add(r.yLocked ? 'Unlock year' : 'Lock year', r.yLocked ? 'Let this student change their own year again' : 'Stop this student from changing their own year', () => setYearLock(r.id, !r.yLocked));
      }
      add('Deactivate', 'Membership not renewed: blocks sign-in and cancels upcoming bookings', () => setActive(r.id, r.name, false));
    } else add('Reactivate', 'Membership renewed: lets them sign in again with the same password', () => setActive(r.id, r.name, true));
    tr.append(idTd, nameTd, progTd, yrTd, signTd, totalTd, weekTd(r.now), weekTd(r.next), lastTd, actTd); body.appendChild(tr);
  });
}

async function editYear(id, cur) {
  const v = prompt(`Year level for ${id}: type I, II, III or IV (leave empty to clear).`, cur || '');
  if (v === null) return;
  const y = v.trim().toUpperCase().replace(/^([1-4])$/, n => ['', 'I', 'II', 'III', 'IV'][n]);
  if (y && !['I', 'II', 'III', 'IV'].includes(y)) { alert('Please type I, II, III or IV.'); return; }
  const { data, error } = await sb.rpc('officer_set_year', { p_member_id: id, p_year: y });
  if (error) return failed(error, 'Saving the year');
  if (!data || !data.ok) { alert('Could not save the year.'); return; }
  await reloadAndRender(); toast(y ? `${id} is now year ${y}.` : `Year cleared for ${id}.`);
}
async function editProgram(id, cur) {
  const v = prompt(`Program for ${id} (for example BSIT, BSA, BS Psych):`, cur || '');
  if (v === null) return;
  const { data, error } = await sb.rpc('officer_set_program', { p_member_id: id, p_program: v });
  if (error) return failed(error, 'Saving the program');
  if (!data || !data.ok) { alert('Could not save the program.'); return; }
  await reloadAndRender(); toast(`Program saved for ${id}.`);
}
async function setYearLock(id, on) {
  const { data, error } = await sb.rpc('officer_set_year_lock', { p_member_id: id, p_locked: on });
  if (error) return failed(error, 'Changing the lock');
  if (!data || !data.ok) { alert('Could not change the lock.'); return; }
  await reloadAndRender(); toast(on ? `${id}'s year is locked.` : `${id}'s year can be edited again.`);
}
async function setYearLockAll(on) {
  const { data, error } = await sb.rpc('officer_set_year_lock_all', { p_locked: on });
  if (error) { $('year-lock-all').checked = !on; return failed(error, 'Changing the lock'); }
  if (!data || !data.ok) { $('year-lock-all').checked = !on; alert('Could not change the lock.'); return; }
  YEAR_LOCK_ALL = on; toast(on ? 'Year editing is locked for everyone.' : 'Students can edit their year again.');
}

// ----- Printable members list -----
function academicYear() { const d = new Date(), y = d.getFullYear(); return d.getMonth() >= 5 ? `${y} – ${y + 1}` : `${y - 1} – ${y}`; }
function listRows(only) {
  const nm = m => (m.official_name || m.full_name || '').trim();
  return MEMBERS.filter(m => m.active !== false && (!only || only(m))).map(m => ({ id: m.member_id, name: nm(m), program: m.program || '', year: m.year_level || '' }))
    .sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function printMembersList(only, title, empty) {
  const all = listRows(only), rows = all.filter(r => r.name);   // members with no name yet are left out
  const noName = all.length - rows.length;
  if (!rows.length) { alert(empty || (noName ? `${noName} member${noName === 1 ? ' has' : 's have'} no name yet, so nobody can be printed.` : 'There are no active members to print.')); return; }
  if (noName && !confirm(`${noName} member${noName === 1 ? ' has' : 's have'} no name yet and will NOT be printed.\n\nPrint the other ${rows.length}?`)) return;
  const noYear = rows.filter(r => !r.year).length, noProg = rows.filter(r => !r.program).length;
  if ((noYear || noProg) && !confirm(`${noYear} member${noYear === 1 ? ' has' : 's have'} no year level and ${noProg} ${noProg === 1 ? 'has' : 'have'} no program.\n\nTheir cells will be blank on the printed list. Print anyway?\n\n(Press Cancel, then use the "Missing year" filter to fill them in.)`)) return;
  const sign = $('print-sign') && $('print-sign').checked;
  const cols = sign ? 6 : 5, base = new URL('.', location.href).href;
  const body = rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td class="c">${esc(r.id)}</td><td>${esc(r.name) || '<i>(name not entered yet)</i>'}</td><td>${esc(r.program)}</td><td class="c">${esc(r.year)}</td>${sign ? '<td></td>' : ''}</tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title || 'List of Members'}</title><style>
    @page { size: A4; margin: 8mm 10mm 20mm; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5pt; }
    thead { display: table-header-group; }
    .lh td { padding: 0 0 6px; border: 0; } .lh img { width: 100%; display: block; }
    .ttl td { border: 0; text-align: center; font-weight: bold; font-size: 14pt; padding: 8px 0 12px; line-height: 1.5; }
    th { background: #6aa84f; border: 1px solid #000; padding: 3px 4px; font-size: 11pt; }
    th small { font-weight: normal; }
    td { border: 1px solid #000; padding: 2px 5px; } td.c { text-align: center; } tr { page-break-inside: avoid; }
    .foot { position: fixed; bottom: 0; left: 0; right: 0; text-align: center; font-size: 9pt; }
  </style></head><body>
  <table><thead>
    <tr class="lh"><td colspan="${cols}"><img src="${base}letterhead.jpg"></td></tr>
    <tr class="ttl"><td colspan="${cols}">${title || 'LIST OF MEMBERS'}<br>A.Y. ${academicYear()}</td></tr>
    <tr><th style="width:9%">NO.</th><th style="width:16%">ID NUMBER</th><th>FULL NAME<br><small>(Last Name, First Name, Middle Initial)</small></th><th style="width:17%">PROGRAM</th><th style="width:8%">YEAR</th>${sign ? '<th style="width:20%">SIGNATURE</th>' : ''}</tr>
  </thead><tbody>${body}</tbody></table>
  <div class="foot">CSU Archery Club | csuarcheryclubmaincampus@gmail.com | List of Members</div></body></html>`;
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f); f.srcdoc = html;
  f.onload = () => { const img = f.contentDocument.images[0]; const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
    if (img && !img.complete) { img.onload = go; img.onerror = go; } else go(); };
}
function downloadMembersXlsx() {
  const rows = listRows();
  const bytes = buildXlsx('Members', ['No.', 'Student ID', 'Full name', 'Program', 'Year'], rows.map((r, i) => [i + 1, r.id, r.name, r.program, r.year]), { widths: [6, 13, 40, 18, 8] });
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = `csuac-members-${today()}.xlsx`; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
$('print-members').addEventListener('click', () => printMembersList());
// Only people who signed up on the website this semester (the semester starts on the renewal start date)
$('print-websignups').addEventListener('click', () => {
  if (WEB_MISSING) { alert('Run SQL file 19 in Supabase first (see the steps), then reload this page.'); return; }
  const start = RENEW.start ? new Date(RENEW.start + 'T00:00:00+08:00') : null;
  if (!start && !confirm('No semester start date is set in "Semester renewal". This will print ALL website sign-ups so far. Continue?')) return;
  const from = start ? RENEW.start : 'the beginning';
  printMembersList(m => WEB_SIGNUP[m.member_id] && (!start || new Date(WEB_SIGNUP[m.member_id]) >= start),
    'LIST OF NEW MEMBERS (WEBSITE SIGN-UPS)', `No approved website sign-ups since ${from}.`);
});
$('print-members-xlsx').addEventListener('click', downloadMembersXlsx);
$('year-lock-all').addEventListener('change', e => setYearLockAll(e.target.checked));

async function setActive(id, name, on) {
  const label = `${id}${name ? ' (' + name + ')' : ''}`;
  if (!confirm(on ? `Reactivate ${label}?\n\nThey can sign in again with their old password.` : `Deactivate ${label}?\n\nThey will be signed out and cannot sign in until you reactivate them. Their upcoming bookings are cancelled and they leave all waiting lists. Their account, name and history are kept.`)) return;
  const { data, error } = await sb.rpc('officer_set_member_active', { p_member_id: id, p_active: on, p_reason: on ? null : 'Did not renew' });
  if (error) return failed(error, on ? 'Reactivating' : 'Deactivating');
  if (!data || !data.ok) { alert('Could not change that member.'); return; }
  await reloadAndRender();
  toast(on ? `${id} is active again.` : `${id} is now inactive${data.cancelled ? `; ${data.cancelled} upcoming booking${data.cancelled === 1 ? '' : 's'} cancelled` : ''}.`);
}

// ----- Semester renewal -----
function renewOpen() { $('renew-text').value = ''; $('renew-error').textContent = ''; $('renew-step1').classList.remove('hidden'); $('renew-step2').classList.add('hidden'); $('renew-modal').classList.remove('hidden'); $('renew-text').focus(); }
function renewClose() { $('renew-modal').classList.add('hidden'); }
async function renewCheck() {
  $('renew-error').textContent = '';
  const { data, error } = await sb.rpc('officer_semester_preview', { p_text: $('renew-text').value });
  if (error) { $('renew-error').textContent = 'Could not check the list. Check your internet and try again.'; return; }
  if (!data || !data.ok) { $('renew-error').textContent = 'No student IDs found. IDs look like 251-03182.'; return; }
  const box = (n, label, bg, fg) => `<div style="background:${bg};color:${fg}"><b>${n}</b>${label}</div>`;
  $('renew-sum').innerHTML = box(data.stay + data.back.length, 'will be Active', '#143d24', '#9be9b0') + box(data.new.length, 'new IDs to add', '#4d4216', '#ffd978') + box(data.drop.length, 'will become Inactive', '#4a1d22', '#ffb3b8');
  const names = data.drop.slice(0, 30).map(d => d.id + (d.name ? ' ' + d.name : '')).join(' · ');
  $('renew-detail').textContent = `${data.listed} IDs found in your list.` + (data.back.length ? ` ${data.back.length} inactive member(s) will be reactivated.` : '') + (data.drop.length ? ` Becoming inactive: ${names}${data.drop.length > 30 ? ` … and ${data.drop.length - 30} more` : ''}.` : '');
  $('renew-warn').textContent = data.drop.length ? `Their ${data.bookings} upcoming booking${data.bookings === 1 ? '' : 's'} will be cancelled and cannot be restored automatically. You can reactivate any member later.` : 'No one will become inactive.';
  $('renew-warn').classList.toggle('hidden', false);
  $('renew-step1').classList.add('hidden'); $('renew-step2').classList.remove('hidden');
}
async function renewConfirm() {
  if (!(await confirmWithPassword('Apply this semester renewal? Everyone not in your list becomes inactive.'))) return;
  const { data, error } = await sb.rpc('officer_semester_apply', { p_text: $('renew-text').value, p_label: 'Did not renew' });
  if (error || !data || !data.ok) return failed(error || new Error('failed'), 'Semester renewal');
  renewClose(); await reloadAndRender();
  toast(`Renewal applied: ${data.new} added, ${data.back} reactivated, ${data.drop} made inactive, ${data.cancelled} bookings cancelled.`);
}
$('renew-open').addEventListener('click', renewOpen);
['renew-close', 'renew-cancel'].forEach(id => $(id).addEventListener('click', renewClose));
$('renew-check').addEventListener('click', renewCheck);
$('renew-back').addEventListener('click', () => { $('renew-step1').classList.remove('hidden'); $('renew-step2').classList.add('hidden'); });
$('renew-confirm').addEventListener('click', renewConfirm);

function show(view) {
  currentView = view;
  document.querySelectorAll('.side-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('table-title').textContent = view === 'dashboard' ? 'Recent Reservations' : view === 'reservations' ? 'All Reservations' : view === 'equipment' ? 'Equipment Overview' : view === 'merch' ? 'Merch' : view === 'dates' ? 'Open Dates' : view === 'cancels' ? 'Cancellation History' : view === 'borrowing' ? 'Borrowing' : view === 'activity' ? 'Activity Log' : view === 'reports' ? 'Reports' : 'Member Access';
  const tableView = view === 'dashboard' || view === 'reservations';
  document.querySelector('.table-panel').classList.toggle('hidden', !tableView);
  document.querySelector('.toolbar').classList.toggle('hidden', !tableView);
  $('equipment-panel').classList.toggle('hidden', view !== 'equipment'); $('merch-panel').classList.toggle('hidden', view !== 'merch'); $('announce-panel').classList.toggle('hidden', view !== 'announce'); $('members-panel').classList.toggle('hidden', view !== 'members'); $('dates-panel').classList.toggle('hidden', view !== 'dates'); $('cancels-panel').classList.toggle('hidden', view !== 'cancels'); $('borrowing-panel').classList.toggle('hidden', view !== 'borrowing'); $('activity-panel').classList.toggle('hidden', view !== 'activity'); $('reports-panel').classList.toggle('hidden', view !== 'reports');
  $('welcome-title').innerHTML = view === 'equipment' ? 'Club <em>equipment.</em>' : view === 'merch' ? 'Club <em>merch.</em>' : view === 'announce' ? 'Club <em>announcements.</em>' : view === 'members' ? 'Member <em>access.</em>' : view === 'dates' ? 'Open <em>dates.</em>' : view === 'cancels' ? 'Cancellation <em>history.</em>' : view === 'borrowing' ? 'Borrowing <em>tracker.</em>' : view === 'activity' ? 'Officer <em>activity.</em>' : view === 'reports' ? 'Club <em>reports.</em>' : 'All <em>reservations.</em>';
  if (view === 'equipment') renderEquipment();
  if (view === 'merch') renderMerchAdmin();
  if (view === 'announce') renderAnnounceAdmin();
  if (view === 'dates') renderDates();
  if (view === 'members') renderMembers();
  if (view === 'cancels') renderCancellations();
  if (view === 'borrowing') renderBorrowing();
  if (view === 'activity') renderActivity();
  if (view === 'reports') renderReports();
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
  list.forEach(x => { const row = document.createElement('p'); row.className = 'dates-booking'; row.textContent = `${slotLabel(x.timeSlot)} · ${x.bowName} · ${x.memberId}${nameOf(x.memberId) ? ' (' + nameOf(x.memberId) + ')' : ''}`; box.appendChild(row); });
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
  return `${row.member_id}${nameOf(row.member_id) ? ' (' + nameOf(row.member_id) + ')' : ''} booked ${row.bow_name} · ${row.date} · ${slotLabel(row.time_slot)}`;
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
        toast(`Cancelled: ${payload.new.member_id}${nameOf(payload.new.member_id) ? ' (' + nameOf(payload.new.member_id) + ')' : ''} · ${payload.new.bow_name} · ${payload.new.date} · ${slotLabel(payload.new.time_slot)}`);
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
$('cancel-search').addEventListener('input', renderCancellations);
$('activity-search').addEventListener('input', renderActivity);
$('rep-period').addEventListener('change', renderReports);
$('rep-csv').addEventListener('click', downloadCsv);
$('rep-xlsx').addEventListener('click', downloadXlsx);
$('open-scan').addEventListener('click', openScan);
$('close-scan').addEventListener('click', closeScan);
$('scan-form').addEventListener('submit', e => { e.preventDefault(); stopScan(); checkPass($('scan-code').value); });
$('scan-again').addEventListener('click', () => { $('scan-result').replaceChildren(); $('scan-code').value = ''; startScan(); });
setInterval(() => { if (currentView === 'borrowing') renderBorrowing(); if (currentView === 'reservations' || currentView === 'dashboard') render(); }, 60000);   // Overdue appears by itself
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
  const extra = {}; const codeIn = $('bow-code').value.trim().toUpperCase(); if (codeIn) extra.equipment_code = codeIn; if ($('bow-purchase-new').value) extra.purchase_date = $('bow-purchase-new').value;
  const { error } = await sb.from('bows').insert({ name, type, weight, location, description: description || `${type} bow available for club practice.`, ...extra });
  if (error) return failed(error, 'Adding the bow');
  $('add-bow-form').reset(); await reloadAndRender();
  alert(`${name} has been added to the bookable equipment list.`);
});
// Asks the officer for their own login password (typed hidden). Resolves true only if Supabase accepts it.
function confirmWithPassword(message) {
  return new Promise(resolve => {
    const modal = $('pw-modal'), form = $('pw-modal-form'), input = $('pw-modal-input'), err = $('pw-modal-error'), ok = $('pw-modal-ok');
    $('pw-modal-text').textContent = message; input.value = ''; err.textContent = ''; ok.disabled = false;
    modal.classList.remove('hidden'); setTimeout(() => input.focus(), 50);
    const close = result => { modal.classList.add('hidden'); input.value = ''; form.onsubmit = null; $('pw-modal-cancel').onclick = null; resolve(result); };
    $('pw-modal-cancel').onclick = () => close(false);
    form.onsubmit = async event => {
      event.preventDefault(); err.textContent = ''; ok.disabled = true;
      try {
        const { data: { session } } = await sb.auth.getSession();
        const email = session && (session.user ? session.user.email : session.email);
        if (!email) { err.textContent = 'You are signed out. Please sign in again.'; ok.disabled = false; return; }
        const { error } = await sb.auth.signInWithPassword({ email, password: input.value });
        if (error) { err.textContent = 'Wrong password. Nothing was deleted.'; ok.disabled = false; input.select(); return; }
        close(true);
      } catch (e) { err.textContent = 'Could not check the password. Check your connection and try again.'; ok.disabled = false; }
    };
  });
}

$('reset-data').addEventListener('click', async () => {
  if (!confirm('Reset all booking data? This permanently removes every reservation and all weekly-limit history. Member IDs, login settings, and bow inventory will remain unchanged.')) return;
  const confirmation = prompt('To confirm, type RESET in capital letters.');
  if (confirmation !== 'RESET') { if (confirmation !== null) alert('Reset cancelled. Please type RESET exactly to continue.'); return; }
  if (!(await confirmWithPassword('Last step. Enter your officer password to permanently delete all reservations and weekly-limit history.'))) return;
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
    await loadAll(); renderEquipment(); renderDates(); renderMembers(); renderCancellations(); renderBorrowing(); renderActivity(); render();
    subscribeLive();
  } catch (e) {
    console.error(e);
    $('page-content').classList.remove('hidden');
    setLive('offline');
  }
}
start();


// ---------- Announcements ----------
function renderAnnounceAdmin() {
  const box = $('announce-list'); if (!box) return;
  box.replaceChildren();
  $('announce-count-label').textContent = `${ANN.length} post${ANN.length === 1 ? '' : 's'}`;
  $('announce-setup-note').classList.toggle('hidden', !ANN_MISSING);
  if (!ANN.length) { const p = document.createElement('p'); p.className = 'inventory-empty'; p.textContent = ANN_MISSING ? 'The announcements table is not set up yet.' : 'No announcements yet. Post one above.'; box.appendChild(p); return; }
  ANN.forEach(n => {
    const row = document.createElement('div'); row.className = 'equipment-row';
    const d = document.createElement('div'); d.className = 'equipment-details';
    const t = document.createElement('strong'); t.textContent = n.title;
    if (n.pinned) { const e = document.createElement('em'); e.className = 'live'; e.textContent = 'Pinned'; t.append(' ', e); }
    { const e = document.createElement('em'); e.className = 'warn'; e.textContent = ({ dashboard: 'Dashboard', tab: 'Announcements tab', both: 'Dashboard + tab' })[n.placement] || 'Dashboard + tab'; t.append(' ', e); }
    const meta = document.createElement('small'); meta.textContent = `${new Date(n.created_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })}${n.created_by ? ' · ' + n.created_by : ''}${(n.image_paths || []).length ? ` · ${n.image_paths.length} photo${n.image_paths.length === 1 ? '' : 's'}` : ''}`;
    const body = document.createElement('p'); body.className = 'announce-preview'; body.textContent = n.body;
    d.append(t, meta, body);
    if ((n.image_paths || []).length) { const pics = document.createElement('div'); pics.className = 'announce-thumbs'; n.image_paths.forEach(p => { const i = document.createElement('img'); i.src = sb.storage.from('announcements').getPublicUrl(p).data.publicUrl; i.alt = ''; pics.appendChild(i); }); d.appendChild(pics); }
    const acts = document.createElement('div'); acts.className = 'equipment-actions';
    const pin = document.createElement('button'); pin.className = 'row-action'; pin.type = 'button'; pin.textContent = n.pinned ? 'Unpin' : 'Pin';
    pin.addEventListener('click', async () => { const { error } = await sb.from('announcements').update({ pinned: !n.pinned }).eq('id', n.id); if (error) return failed(error, 'Updating the announcement'); await reloadAndRender(); });
    const del = document.createElement('button'); del.className = 'remove-bow-button'; del.type = 'button'; del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      if (!confirm(`Delete the announcement “${n.title}”? Students will no longer see it. This cannot be undone.`)) return;
      const { error } = await sb.from('announcements').delete().eq('id', n.id);
      if (error) return failed(error, 'Deleting the announcement');
      if ((n.image_paths || []).length) await sb.storage.from('announcements').remove(n.image_paths).catch(() => {});
      await reloadAndRender(); toast('Announcement deleted.');
    });
    acts.append(pin, del);
    row.append(d, acts); box.appendChild(row);
  });
}

$('announce-form').addEventListener('submit', async event => {
  event.preventDefault();
  const msg = $('announce-message'); msg.textContent = '';
  const title = $('announce-title').value.trim(), body = $('announce-body').value.trim();
  if (!title || !body) { msg.textContent = 'Please type a title and a message.'; return; }
  const files = [...$('announce-photos').files];
  if (files.length > 4) { msg.textContent = 'You can add up to 4 photos.'; return; }
  const button = $('announce-save'); button.disabled = true;
  const uploaded = [];
  try {
    for (const f of files) {
      const blob = await shrinkImage(f, 1200);
      const path = `${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('announcements').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
      uploaded.push(path);
    }
    const { error } = await sb.from('announcements').insert({ title, body, image_paths: uploaded, pinned: $('announce-pinned').checked, placement: $('announce-placement').value });
    if (error) throw error;
    $('announce-form').reset();
    await reloadAndRender(); toast('Announcement posted. Students can see it now.');
  } catch (err) {
    if (uploaded.length) sb.storage.from('announcements').remove(uploaded).catch(() => {});
    console.error(err); msg.textContent = err && err.message ? err.message : 'Could not post. Check your connection and try again.';
  } finally { button.disabled = false; }
});


// ----- Theme (shared with the member site) -----
(function () {
  const sel = document.getElementById('admin-theme'); if (!sel) return;
  const cur = document.documentElement.getAttribute('data-theme') || 'green'; sel.value = cur;
  sel.addEventListener('change', () => {
    const v = sel.value; if (v === 'green') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', v);
    try { localStorage.setItem('csuac-theme', v); } catch (e) { /* not remembered */ }
  });
})();


// ----- Renewal period and approval list -----
function renderRequests() {
  const box = $('renewal-box'); if (!box) return;
  box.classList.toggle('hidden', RENEW_MISSING);
  if (RENEW_MISSING) return;
  $('renew-start').value = RENEW.start || ''; $('renew-end').value = RENEW.end || '';
  $('req-count').textContent = `${REQUESTS.length} waiting`;
  const body = $('req-rows'); body.replaceChildren();
  $('req-empty').classList.toggle('hidden', REQUESTS.length > 0);
  REQUESTS.forEach(r => {
    const tr = document.createElement('tr');
    const cell = t => { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); return td; };
    cell(r.member_id); cell(r.name || '—'); cell(r.kind === 'new' ? 'New member' : 'Renewal'); cell(r.program || '—'); cell(r.year || '—');
    cell(r.at ? new Date(r.at).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
    const act = document.createElement('td'); act.className = 'row-actions';
    const mk = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'row-action'; b.textContent = label; b.addEventListener('click', fn); act.appendChild(b); };
    mk('Approve', () => decideRequest(r, true));
    mk('Reject', () => { if (confirm(`Reject ${r.member_id}${r.kind === 'new' ? '? Their sign-up will be removed.' : '?'}`)) decideRequest(r, false); });
    tr.appendChild(act); body.appendChild(tr);
  });
}
async function decideRequest(r, approve) {
  const { data, error } = await sb.rpc('officer_decide_request', { p_member_id: r.member_id, p_approve: approve });
  if (error || !data || !data.ok) { toast('Could not save. Try again.'); return; }
  toast(approve ? `${r.member_id} approved.` : `${r.member_id} rejected.`);
  await reloadAndRender();
}
$('renew-save').addEventListener('click', async () => {
  const s = $('renew-start').value, e = $('renew-end').value;
  if (!s || !e || e < s) { toast('Pick a start date and an end date that is not before it.'); return; }
  const { data, error } = await sb.rpc('officer_set_renewal', { p_start: s, p_end: e });
  if (error || !data || !data.ok) { toast('Could not save the dates.'); return; }
  toast('Renewal period saved.'); await reloadAndRender();
});


// ----- Phone: three-line menu holds the pages and the settings -----
(function () {
  const burger = document.getElementById('a-burger'); if (!burger) return;
  const menu = document.createElement('div'); menu.id = 'a-menu'; menu.className = 'a-menu hidden';
  let html = '<h6>PAGES</h6>';
  document.querySelectorAll('.side-link').forEach(b => {
    const ic = b.querySelector('span'); const label = b.textContent.replace(ic ? ic.textContent : '', '').trim();
    html += `<button type="button" data-go="${b.dataset.view}"><span class="am-ic">${ic ? ic.textContent : ''}</span>${label}</button>`;
  });
  html += '<hr><h6>SETTINGS</h6><div class="am-themes">' + [['green', 'Green'], ['red', 'Red'], ['purple', 'Purple'], ['light', 'Light']].map(t => `<button type="button" data-theme="${t[0]}">${t[1]}</button>`).join('') + '</div>' +
    '<button type="button" data-act="enable-alerts"><span class="am-ic">🔔</span>Alerts</button>' +
    '<button type="button" data-act="refresh"><span class="am-ic">↻</span>Refresh</button>' +
    '<button type="button" class="am-danger" data-act="reset-data"><span class="am-ic">⚠</span>Reset Data</button>' +
    '<hr><button type="button" class="am-danger" data-act="exit"><span class="am-ic">⇥</span>Lock &amp; exit</button><div class="am-status" id="am-status"></div>';
  menu.innerHTML = html; document.body.appendChild(menu);
  const close = () => { menu.classList.add('hidden'); burger.setAttribute('aria-expanded', 'false'); };
  const open = () => {
    const act = document.querySelector('.side-link.active'); const cur = act ? act.dataset.view : '';
    menu.querySelectorAll('[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === cur));
    const t = document.documentElement.getAttribute('data-theme') || 'green';
    menu.querySelectorAll('[data-theme]').forEach(b => b.classList.toggle('on', b.dataset.theme === t));
    const st = document.getElementById('live-status'); document.getElementById('am-status').textContent = st ? st.textContent : '';
    menu.classList.remove('hidden'); burger.setAttribute('aria-expanded', 'true');
  };
  burger.addEventListener('click', e => { e.stopPropagation(); menu.classList.contains('hidden') ? open() : close(); });
  menu.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) { show(b.dataset.go); close(); window.scrollTo(0, 0); }
    else if (b.dataset.theme) {
      const sel = document.getElementById('admin-theme'); if (sel) { sel.value = b.dataset.theme; sel.dispatchEvent(new Event('change')); }
      menu.querySelectorAll('[data-theme]').forEach(x => x.classList.toggle('on', x === b));
    } else if (b.dataset.act) { close(); document.getElementById(b.dataset.act).click(); }
  });
  document.addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();
