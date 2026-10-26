// In development, requests are forwarded to the backend via the "proxy"
// entry in package.json, so relative paths reach it correctly regardless
// of whether the page itself is being viewed through a host/port the
// browser can otherwise reach directly (e.g. a preview environment that
// only exposes the frontend's own origin). REACT_APP_API_BASE remains
// available as an explicit override for anyone who does need to point at
// a different backend origin.
const API_BASE = process.env.REACT_APP_API_BASE || '';

async function request(path, options) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok || data === null) {
    const message = (data && data.error) || `Request to ${path} failed with ${res.status}`;
    throw new Error(message);
  }
  return data;
}

export function getBooks() {
  return request('/api/books');
}

export function addBook(title, fee) {
  return request('/api/books', { method: 'POST', body: JSON.stringify({ title, fee }) });
}

export function archiveBook(id) {
  return request(`/api/books/${id}`, { method: 'DELETE' });
}

export function getArchivedBooks() {
  return request('/api/books/archived');
}

export function restoreBook(id) {
  return request(`/api/books/${id}/restore`, { method: 'POST' });
}

export function checkoutBook(id, patron) {
  return request(`/api/books/${id}/checkout`, { method: 'POST', body: JSON.stringify({ patron }) });
}

export function returnBook(id) {
  return request(`/api/books/${id}/return`, { method: 'POST' });
}

export function placeHold(id, patron) {
  return request(`/api/books/${id}/hold`, { method: 'POST', body: JSON.stringify({ patron }) });
}

export function cancelHold(id, patron) {
  return request(`/api/books/${id}/hold/${encodeURIComponent(patron)}`, { method: 'DELETE' });
}
