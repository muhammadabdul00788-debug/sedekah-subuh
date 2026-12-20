const SUPABASE_URL = 'https://eqpucormceacjxcfpwfk.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_WDpWFeL9s8OqgRoCTNAcug_OonWW8Ju';
const $ = selector => document.querySelector(selector);
const rupiah = n => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0
}).format(n);
const formatDate = date => new Intl.DateTimeFormat('id-ID', {
  day: '2-digit', month: 'short', year: 'numeric'
}).format(new Date(date));

async function api(path, {token, method = 'GET', body} = {}) {
  const headers = {apikey: PUBLISHABLE_KEY};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(SUPABASE_URL + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || data?.msg || data?.error_description || 'Permintaan gagal.');
  return data;
}

const toggle = $('.menu-toggle');
const menu = $('.mobile-menu');
toggle.addEventListener('click', () => {
  const open = menu.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? '×' : '☰';
});
menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  menu.classList.remove('open');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.textContent = '☰';
}));
const navLinks = [...document.querySelectorAll('.links a')];
const navSections = navLinks.map(a => document.querySelector(a.getAttribute('href')));
function updateNavigation() {
  let active = 0;
  const threshold = $('.top').offsetHeight + 32;
  navSections.forEach((section, i) => {
    if (section && section.getBoundingClientRect().top <= threshold) active = i;
  });
  navLinks.forEach((a, i) => i === active
    ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current'));
}
let frame = 0;
window.addEventListener('scroll', () => {
  if (!frame) frame = requestAnimationFrame(() => { updateNavigation(); frame = 0; });
}, {passive: true});
window.addEventListener('resize', updateNavigation);
updateNavigation();

const amountInput = $('#donation-amount');
const methodInput = $('#donation-method');
const otherBank = $('#other-bank');
function syncOtherBank() {
  const show = methodInput.value === 'Bank lainnya';
  otherBank.hidden = !show;
  otherBank.disabled = !show;
  otherBank.required = show;
  if (!show) otherBank.value = '';
}
methodInput.addEventListener('change', syncOtherBank);
syncOtherBank();
function syncPublicConsent() {
  const consent = $('#public-name-consent');
  const available = !$('#donor-anonymous').checked && Boolean($('#donor-name').value.trim());
  consent.disabled = !available;
  if (!available) consent.checked = false;
}
$('#donor-name').addEventListener('input', syncPublicConsent);
$('#donor-anonymous').addEventListener('change', e => {
  $('#donor-name').disabled = e.target.checked;
  if (e.target.checked) $('#donor-name').value = '';
  syncPublicConsent();
});
function updateEstimate() {
  const amount = Number(amountInput.value) || 0;
  const boxes = Math.floor(amount / 70000), rest = amount % 70000;
  $('#box-estimate').textContent = boxes
    ? `Setara ${boxes} box${rest ? ' + ' + rupiah(rest) + ' untuk box berikutnya' : ''} (patokan Rp70.000 per box).`
    : 'Belum mencapai patokan 1 box (Rp70.000).';
}
amountInput.addEventListener('input', updateEstimate);

async function loadSummary() {
  try {
    const rows = await api('/rest/v1/rpc/donation_summary', {method: 'POST', body: {}});
    const s = rows[0];
    $('#public-total').textContent = rupiah(s.confirmed_total);
    $('#public-boxes').textContent = s.supported_boxes + ' box';
    $('#public-delivered').textContent = s.delivered_boxes + ' box';
  } catch {
    ['#public-total', '#public-boxes', '#public-delivered'].forEach(id => $(id).textContent = '—');
  }
}

async function loadPublicFeed() {
  const feed = $('#public-donations');
  try {
    const rows = await api('/rest/v1/rpc/recent_public_donations', {method: 'POST', body: {}});
    feed.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Belum ada donasi terkonfirmasi untuk ditampilkan.';
      feed.appendChild(empty);
    }
    for (const row of rows) {
      const card = document.createElement('article');
      card.className = 'public-donation';
      const name = document.createElement('b');
      name.textContent = row.donor_label;
      const amount = document.createElement('strong');
      amount.textContent = rupiah(row.amount);
      const date = document.createElement('span');
      date.textContent = formatDate(row.donation_date + 'T12:00:00') + ' · ' + row.status;
      card.append(name, amount, date);
      feed.appendChild(card);
    }
  } catch {
    const error = document.createElement('p');
    error.textContent = 'Daftar donasi belum dapat dimuat.';
    feed.replaceChildren(error);
  }
}

$('#donation-form').addEventListener('submit', async e => {
  e.preventDefault();
  const button = e.target.querySelector('[type=submit]');
  const toast = $('#donation-success');
  button.disabled = true;
  toast.hidden = false;
  toast.textContent = 'Menyimpan donasi…';
  const anonymous = $('#donor-anonymous').checked;
  try {
    await api('/rest/v1/donations', {
      method: 'POST',
      body: {
        donor_name: anonymous ? null : $('#donor-name').value.trim() || null,
        anonymous,
        public_name_consent: !anonymous && Boolean($('#donor-name').value.trim()) && $('#public-name-consent').checked,
        amount: Number(amountInput.value),
        method: methodInput.value === 'Bank lainnya' ? otherBank.value.trim() : methodInput.value,
        purpose: $('#donation-purpose').value
      }
    });
    toast.textContent = 'Donasi berhasil dicatat. Menunggu verifikasi.';
    e.target.reset();
    $('#donor-name').disabled = false;
    syncPublicConsent();
    syncOtherBank();
    updateEstimate();
    loadSummary();
    if (adminToken) loadAdmin();
  } catch (error) {
    toast.textContent = 'Donasi belum tersimpan. ' + error.message;
  } finally {
    button.disabled = false;
  }
});

let adminToken = null;
let adminRows = [];
function setAdminView(signedIn) {
  $('#admin-login').hidden = signedIn;
  $('#admin-data').hidden = !signedIn;
  $('#admin-tools').hidden = !signedIn;
}
function signOut() {
  adminToken = null;
  adminRows = [];
  $('#donation-rows').replaceChildren();
  $('#pending-donations').replaceChildren();
  $('#approval-message').textContent = '';
  setAdminView(false);
}
async function confirmDonation(id, button) {
  if (!adminToken || !confirm('Pastikan dana sudah masuk ke rekening. Konfirmasi donasi ini?')) return;
  const message = $('#approval-message');
  button.disabled = true;
  message.textContent = 'Memproses konfirmasi…';
  try {
    const updated = await api('/rest/v1/rpc/confirm_donation', {
      token: adminToken, method: 'POST', body: {donation_id: id}
    });
    message.textContent = updated
      ? 'Donasi berhasil dikonfirmasi.'
      : 'Status donasi sudah berubah atau catatan tidak ditemukan.';
    await loadAdmin();
    await loadSummary();
    await loadPublicFeed();
  } catch (error) {
    message.textContent = 'Konfirmasi gagal. ' + error.message;
    button.disabled = false;
  }
}
async function loadAdmin() {
  try {
    const rows = await api('/rest/v1/donations?select=id,donor_name,anonymous,amount,method,status,created_at&order=created_at.desc', {token: adminToken});
    adminRows = rows;
    const queue = $('#pending-donations');
    queue.replaceChildren();
    const pendingRows = rows.filter(d => d.status === 'Menunggu verifikasi');
    if (!pendingRows.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Tidak ada donasi yang menunggu verifikasi.';
      queue.appendChild(empty);
    }
    for (const d of pendingRows) {
      const item = document.createElement('div');
      item.className = 'pending-item';
      const detail = document.createElement('span');
      detail.textContent = (d.anonymous ? 'Donatur anonim' : d.donor_name || 'Donatur tanpa nama')
        + ' · ' + rupiah(d.amount) + ' · ' + d.method;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary approve-button';
      button.textContent = 'Konfirmasi';
      button.addEventListener('click', () => confirmDonation(d.id, button));
      item.append(detail, button);
      queue.appendChild(item);
    }
    const tbody = $('#donation-rows');
    tbody.replaceChildren();
    for (const d of rows) {
      const tr = document.createElement('tr');
      const values = [
        d.anonymous ? 'Donatur anonim' : d.donor_name || 'Donatur tanpa nama',
        formatDate(d.created_at), rupiah(d.amount), Math.floor(d.amount / 70000),
        d.method, d.status
      ];
      values.forEach(value => {
        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      });
      const action = document.createElement('td');
      if (d.status === 'Menunggu verifikasi') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-soft approve-button';
        button.textContent = 'Konfirmasi';
        button.addEventListener('click', () => confirmDonation(d.id, button));
        action.appendChild(button);
      } else {
        action.textContent = '—';
      }
      tr.appendChild(action);
      tbody.appendChild(tr);
    }
    $('#record-count').textContent = rows.length + ' catatan';
    $('#empty-records').hidden = rows.length > 0;
    const confirmed = rows.filter(d => ['Terkonfirmasi', 'Tersalurkan'].includes(d.status))
      .reduce((sum, d) => sum + Number(d.amount), 0);
    $('#admin-total').textContent = rupiah(confirmed);
    $('#admin-boxes').textContent = Math.floor(confirmed / 70000);
    $('#admin-delivered').textContent = rows.filter(d => d.status === 'Tersalurkan')
      .reduce((sum, d) => sum + Math.floor(d.amount / 70000), 0);
    $('#admin-pending').textContent = rows.filter(d => d.status === 'Menunggu verifikasi').length;
  } catch {
    signOut();
    $('#login-message').textContent = 'Sesi berakhir atau akses gagal. Silakan login kembali.';
  }
}
$('#refresh-pending').addEventListener('click', () => {
  if (adminToken) loadAdmin();
});
$('#admin-login').addEventListener('submit', async e => {
  e.preventDefault();
  const message = $('#login-message');
  message.textContent = 'Memeriksa akses…';
  try {
    const session = await api('/auth/v1/token?grant_type=password', {
      method: 'POST', body: {email: $('#admin-email').value, password: $('#admin-password').value}
    });
    const allowed = await api('/rest/v1/rpc/is_donation_admin', {
      token: session.access_token, method: 'POST', body: {}
    });
    if (!allowed) throw new Error('Akun ini belum terdaftar sebagai pengelola.');
    adminToken = session.access_token;
    e.target.reset();
    message.textContent = '';
    setAdminView(true);
    await loadAdmin();
  } catch (error) {
    message.textContent = error.message;
  }
});
$('#logout-admin').addEventListener('click', () => {
  signOut();
  $('#login-message').textContent = 'Anda sudah keluar.';
});
$('#export-csv').addEventListener('click', () => {
  if (!adminToken) return;
  const rows = [['ID', 'Donatur', 'Nominal', 'Metode', 'Tanggal', 'Status'],
    ...adminRows.map(d => [d.id, d.anonymous ? 'Anonim' : d.donor_name || '', d.amount, d.method, d.created_at, d.status])];
  const csv = rows.map(row => row.map(value => {
    let s = String(value);
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url; a.download = 'sedekah-subuh-donasi.csv'; a.click();
  URL.revokeObjectURL(url);
});
setAdminView(false);
loadSummary();
syncPublicConsent();
loadPublicFeed();
