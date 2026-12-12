// Store that talks to the real Express API. The session cookie is httpOnly, so this code never sees it:
// the browser attaches it automatically to same-origin requests.
import { ApiError } from './errors.js';

function query(params = {}) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
}

export function createRemoteStore({ base = 'api/' } = {}) {
  async function request(method, path, body) {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, 'NETWORK', 'Network error');
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const e = data?.error ?? {};
      throw new ApiError(res.status, e.code ?? 'INTERNAL', e.message ?? res.statusText, e.details);
    }
    return data;
  }
  const get = (p, params) => request('GET', p + query(params));

  return {
    mode: 'remote',
    async me() {
      try {
        return (await get('auth/me')).user;
      } catch (err) {
        if (err.status === 401) return null;
        throw err;
      }
    },
    login: async (input) => (await request('POST', 'auth/login', input)).user,
    register: async (input) => (await request('POST', 'auth/register', input)).user,
    logout: () => request('POST', 'auth/logout', {}),
    updateProfile: async (input) => (await request('PATCH', 'auth/me', input)).user,
    changePassword: (input) => request('POST', 'auth/me/password', input),

    listResources: async (params) => (await get('resources', params)).items,
    getResource: async (id) => (await get(`resources/${id}`)).resource,
    createResource: async (input) => (await request('POST', 'resources', input)).resource,
    updateResource: async (id, input) => (await request('PATCH', `resources/${id}`, input)).resource,
    deleteResource: (id) => request('DELETE', `resources/${id}`),
    availability: async (params) => (await get('availability', params)).items,

    calendar: async (params) => (await get('bookings', params)).items,
    myBookings: async (scope) => (await get('bookings/mine', { scope })).items,
    getBooking: async (id) => (await get(`bookings/${id}`)).booking,
    createBooking: async (input) => (await request('POST', 'bookings', input)).items,
    updateBooking: async (id, input) => (await request('PATCH', `bookings/${id}`, input)).booking,
    cancelBooking: (id, { series = false } = {}) => request('DELETE', `bookings/${id}${series ? '?series=true' : ''}`),

    adminUsers: async () => (await get('admin/users')).items,
    updateUser: async (id, input) => (await request('PATCH', `admin/users/${id}`, input)).user,
    adminBookings: async (params) => (await get('admin/bookings', params)).items,
    stats: (params) => get('admin/stats', params),
    audit: (params) => get('admin/audit', params),
  };
}
