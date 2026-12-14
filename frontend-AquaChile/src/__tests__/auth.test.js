// Pruebas de la sesión JWT del frontend (auth.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { API_URL, saveSession, getSession, clearSession, authFetch } from '../auth';

const usuario = { id: 1, nombre: 'Jefa', rol: 'Jefatura' };

describe('sesión', () => {
  it('guarda y recupera el token y el usuario', () => {
    saveSession('abc.def.ghi', usuario);
    expect(getSession()).toEqual({ token: 'abc.def.ghi', usuario });
  });

  it('devuelve null si no hay sesión', () => {
    expect(getSession()).toBeNull();
  });

  it('descarta una sesión dañada', () => {
    localStorage.setItem('aquachile_session', '{no es json');
    expect(getSession()).toBeNull();
    expect(localStorage.getItem('aquachile_session')).toBeNull();
  });

  it('cerrar sesión borra el token y el usuario recordado', () => {
    saveSession('abc', usuario);
    localStorage.setItem('aquachile_user', JSON.stringify(usuario));
    clearSession();
    expect(getSession()).toBeNull();
    expect(localStorage.getItem('aquachile_user')).toBeNull();
  });
});

describe('authFetch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    // jsdom no implementa la navegación al cambiar location.href: se silencia su aviso.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('agrega el token JWT en la cabecera Authorization', async () => {
    fetch.mockResolvedValue({ status: 200 });
    saveSession('token-123', usuario);

    await authFetch('/api/dashboard/jefatura', { headers: { Accept: 'application/json' } });

    expect(fetch).toHaveBeenCalledWith(`${API_URL}/api/dashboard/jefatura`, {
      headers: { Accept: 'application/json', Authorization: 'Bearer token-123' },
    });
  });

  it('no agrega cabecera si no hay sesión', async () => {
    fetch.mockResolvedValue({ status: 200 });
    await authFetch('/api/ofertas/publicas');
    expect(fetch).toHaveBeenCalledWith(`${API_URL}/api/ofertas/publicas`, { headers: {} });
  });

  it('cierra la sesión si el backend responde 401 (token vencido)', async () => {
    fetch.mockResolvedValue({ status: 401 });
    saveSession('vencido', usuario);

    const res = await authFetch('/api/solicitudes');

    expect(res.status).toBe(401);
    expect(getSession()).toBeNull();
  });
});
