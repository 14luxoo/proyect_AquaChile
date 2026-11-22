import { useState } from 'react';
import logoAquaChile from '../assets/AquaChile-Colour.png';
import HeroIlustracion from './HeroIlustracion';
import { saveSession } from '../auth';

export default function Login({ onLoginSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setCargando(true);

    try {
      const response = await fetch('http://localhost:5000/api/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Correo o contraseña incorrectos.');
      }

      // Guarda el token para que el panel lo envíe en cada petición
      saveSession(data.token, data.usuario);

      onLoginSuccess({
        id: data.usuario.id,
        email: data.usuario.email,
        nombre: data.usuario.nombre,
        rol: data.usuario.rol,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="login-page">
      {/* Columna izquierda: marca */}
      <section className="brand-column">
        <div className="logo-crop logo-chip">
          <img src={logoAquaChile} alt="AquaChile" />
        </div>

        <div className="brand-illustration">
          <HeroIlustracion />
        </div>

        <div className="brand-text">
          <h2>Portal de Gestión y Selección</h2>
          <p>Alimentando el futuro de forma sostenible e innovadora.</p>
        </div>

        <small className="brand-footer">© AquaChile. Todos los derechos reservados.</small>
      </section>

      {/* Columna derecha: inicio de sesión */}
      <section className="form-column">
        <div className="form-box">
          <h1>Iniciar sesión</h1>
          <p className="muted">Ingresa tus credenciales corporativas</p>

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Correo electrónico</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@aquachile.cl"
                autoComplete="username"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">Contraseña</label>
              <div className="password-wrap">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </div>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={cargando}>
              {cargando ? 'Ingresando...' : 'Ingresar'}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}