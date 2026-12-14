import Login from '../components/Login';
import { render, escribir, click, act, esperar, respuestaJson } from './render';

const usuarioApi = {
  id: 7,
  email: 'admin@aquachile.cl',
  nombre: 'Admin',
  rol: 'Administrador',
  authProvider: 'local',
};

describe('Login', () => {
  let vista;
  let onLoginSuccess;
  let fetchSpy;

  beforeEach(() => {
    localStorage.clear();
    onLoginSuccess = jasmine.createSpy('onLoginSuccess');
    fetchSpy = spyOn(window, 'fetch');
    vista = render(<Login onLoginSuccess={onLoginSuccess} />);
  });

  afterEach(() => {
    vista.limpiar();
    localStorage.clear();
  });

  const enviar = async (email, password) => {
    escribir(vista.contenedor.querySelector('#email'), email);
    escribir(vista.contenedor.querySelector('#password'), password);
    act(() => vista.contenedor.querySelector('form').requestSubmit());
    await esperar();
  };

  it('muestra el error del servidor con credenciales incorrectas', async () => {
    fetchSpy.and.returnValue(respuestaJson({ error: 'Correo o contraseña incorrectos.' }, false, 401));
    await enviar('admin@aquachile.cl', 'malaclave');
    expect(vista.contenedor.textContent).toContain('Correo o contraseña incorrectos.');
    expect(onLoginSuccess).not.toHaveBeenCalled();
  });

  it('inicia sesión, guarda el token y no entrega la contraseña', async () => {
    fetchSpy.and.returnValue(respuestaJson({ success: true, token: 'tok123', usuario: usuarioApi }));
    await enviar('admin@aquachile.cl', 'admin123');

    expect(onLoginSuccess).toHaveBeenCalledWith(usuarioApi);
    const sesion = JSON.parse(localStorage.getItem('aquachile_session'));
    expect(sesion.token).toBe('tok123');
    expect(JSON.stringify(sesion)).not.toContain('admin123');
  });

  it('envía el correo y la contraseña al endpoint /api/login', async () => {
    fetchSpy.and.returnValue(respuestaJson({ success: true, token: 't', usuario: usuarioApi }));
    await enviar('admin@aquachile.cl', 'admin123');

    const [url, opciones] = fetchSpy.calls.mostRecent().args;
    expect(url).toContain('/api/login');
    expect(opciones.method).toBe('POST');
    expect(JSON.parse(opciones.body)).toEqual({ email: 'admin@aquachile.cl', password: 'admin123' });
  });

  it('autentica mediante simulación Microsoft Entra ID en /api/auth/entra-simulado', async () => {
    fetchSpy.and.returnValue(
      respuestaJson({
        success: true,
        token: 'tok-entra',
        usuario: { ...usuarioApi, authProvider: 'entra-id-simulado' },
      })
    );

    escribir(vista.contenedor.querySelector('#email'), 'admin@aquachile.cl');
    click(vista.contenedor.querySelector('.btn-entra'));
    await esperar();

    const [url, opciones] = fetchSpy.calls.mostRecent().args;
    expect(url).toContain('/api/auth/entra-simulado');
    expect(JSON.parse(opciones.body)).toEqual({ email: 'admin@aquachile.cl' });
    expect(onLoginSuccess).toHaveBeenCalled();
  });

  it('muestra un error si no se puede conectar con el servidor', async () => {
    fetchSpy.and.returnValue(Promise.reject(new Error('Failed to fetch')));
    await enviar('admin@aquachile.cl', 'admin123');
    expect(vista.contenedor.textContent).toContain('Failed to fetch');
    expect(onLoginSuccess).not.toHaveBeenCalled();
  });

  it('el botón Mostrar deja ver la contraseña', () => {
    const input = vista.contenedor.querySelector('#password');
    expect(input.type).toBe('password');
    click(vista.contenedor.querySelector('.toggle-password'));
    expect(input.type).toBe('text');
  });
});