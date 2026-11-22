// Manejo de sesión y peticiones autenticadas contra el backend

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

// Ruta del login. Cámbiala si tu login vive en otra dirección.
export const LOGIN_PATH = '/login';

const KEY = 'aquachile_session';
const USER_KEY = 'aquachile_user'; // el que usa App.jsx para recordar al usuario

export function saveSession(token, usuario) {
  localStorage.setItem(KEY, JSON.stringify({ token, usuario }));
}

export function getSession() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(KEY);
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(USER_KEY);
}

// Úsala en el panel en vez de fetch(): agrega el token automáticamente.
// Ejemplo: const res = await authFetch('/api/solicitudes');
export async function authFetch(path, options = {}) {
  const session = getSession();
  const headers = { ...(options.headers || {}) };

  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  // Token vencido o inválido: cerrar sesión y volver al login
  if (res.status === 401) {
    clearSession();
    window.location.href = LOGIN_PATH;
  }

  return res;
}