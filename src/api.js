const API_ROOT = import.meta.env.VITE_API_URL || '/api';

export async function apiRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_ROOT}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

export function getDeals({ city, category, latitude, longitude, radiusKm } = {}) {
  const query = new URLSearchParams();
  if (city) query.set('city', city);
  if (category && category !== 'all') query.set('category', category);
  if (latitude != null && longitude != null) {
    query.set('latitude', String(latitude));
    query.set('longitude', String(longitude));
    query.set('radiusKm', String(radiusKm || 15));
  }
  return apiRequest(`/deals?${query.toString()}`);
}
