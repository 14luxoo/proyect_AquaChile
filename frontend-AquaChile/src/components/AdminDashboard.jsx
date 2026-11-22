import { useState, useEffect } from 'react';
import logoAquaChile from '../assets/AquaChile-Colour.png';
import { authFetch, clearSession } from '../auth';

function Icon({ children }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const claseEstado = (estado = 'Pendiente') =>
  estado
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');

const ESTADOS = ['Pendiente', 'En Revisión', 'Aprobado', 'Rechazado'];

const estiloRecomendacion = (rec) => {
  const r = String(rec || '').toLowerCase();
  if (r === 'avanzar') return { background: '#dcfce7', color: '#166534' };
  if (r === 'descartar') return { background: '#fee2e2', color: '#991b1b' };
  return { background: '#fef3c7', color: '#92400e' };
};

export default function AdminDashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('solicitudes');
  const [mensaje, setMensaje] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [solicitudes, setSolicitudes] = useState([]);
  const [cargandoSolicitudes, setCargandoSolicitudes] = useState(true);

  // Historial de cambios
  const [historial, setHistorial] = useState([]);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  const [errorHistorial, setErrorHistorial] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');

  // Filtros de la lista de solicitudes
  const [busquedaSolicitudes, setBusquedaSolicitudes] = useState('');
  const [filtroSolicitudes, setFiltroSolicitudes] = useState('Todos');
  const [enlaceCopiado, setEnlaceCopiado] = useState(false);

  // Modal detalle análisis IA (Gemini)
  const [analisisSeleccionado, setAnalisisSeleccionado] = useState(null);

  // Modal agendar entrevista (Google Calendar)
  const [modalEntrevista, setModalEntrevista] = useState(null);
  const [formEntrevista, setFormEntrevista] = useState({
    fecha: '',
    horaInicio: '10:00',
    duracionMin: '45',
    emailCandidato: '',
    notas: '',
  });
  const [agendando, setAgendando] = useState(false);
  const [errorEntrevista, setErrorEntrevista] = useState('');

  const [newUser, setNewUser] = useState({
    nombre: '',
    email: '',
    rol: 'Evaluador',
    password: '',
  });

  const fetchSolicitudes = async () => {
    try {
      setCargandoSolicitudes(true);
      const res = await authFetch('/api/solicitudes');
      const data = await res.json();
      if (res.ok) {
        setSolicitudes(Array.isArray(data) ? data : []);
      } else {
        throw new Error(data.error || 'No se pudieron cargar las solicitudes.');
      }
    } catch (err) {
      console.error('Error al cargar solicitudes:', err);
    } finally {
      setCargandoSolicitudes(false);
    }
  };

  const fetchHistorial = async () => {
    try {
      setCargandoHistorial(true);
      setErrorHistorial('');
      const res = await authFetch('/api/historial');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo cargar el historial.');
      }
      setHistorial(Array.isArray(data) ? data : []);
    } catch (err) {
      setErrorHistorial(err.message);
    } finally {
      setCargandoHistorial(false);
    }
  };

  useEffect(() => {
    fetchSolicitudes();
  }, []);

  const handleCambiarEstado = async (id, nuevoEstado) => {
    try {
      const res = await authFetch(`/api/solicitudes/${id}/estado`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: nuevoEstado }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo actualizar el estado.');
      }

      setSolicitudes((prev) =>
        prev.map((sol) => (sol.id === id ? { ...sol, estado: nuevoEstado } : sol))
      );
    } catch (err) {
      console.error('Error:', err);
      alert(err.message || 'Error al actualizar el estado');
    }
  };

  const abrirModalEntrevista = (solicitud) => {
    setErrorEntrevista('');
    setFormEntrevista({
      fecha: '',
      horaInicio: '10:00',
      duracionMin: '45',
      emailCandidato: solicitud.email_candidato || '',
      notas: '',
    });
    setModalEntrevista(solicitud);
  };

  const handleAgendarEntrevista = async (e) => {
    e.preventDefault();
    if (!modalEntrevista || agendando) return;

    setErrorEntrevista('');
    setAgendando(true);

    try {
      const inicio = new Date(`${formEntrevista.fecha}T${formEntrevista.horaInicio}:00`);
      if (Number.isNaN(inicio.getTime())) {
        throw new Error('Selecciona una fecha y hora válidas.');
      }
      const fin = new Date(
        inicio.getTime() + Number(formEntrevista.duracionMin || 45) * 60000
      );

      const res = await authFetch(`/api/solicitudes/${modalEntrevista.id}/entrevista`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechaInicio: inicio.toISOString(),
          fechaFin: fin.toISOString(),
          emailCandidato: formEntrevista.emailCandidato.trim(),
          notas: formEntrevista.notas.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo agendar la entrevista.');
      }

      setSolicitudes((prev) =>
        prev.map((sol) =>
          sol.id === modalEntrevista.id
            ? {
                ...sol,
                entrevista_link: data.eventLink,
                entrevista_fecha: inicio.toISOString(),
                estado: 'En Revisión',
              }
            : sol
        )
      );
      setModalEntrevista(null);
    } catch (err) {
      setErrorEntrevista(err.message);
    } finally {
      setAgendando(false);
    }
  };

  const total = solicitudes.length;
  const conteo = (estado) =>
    solicitudes.filter((s) => (s.estado || 'Pendiente') === estado).length;

  const solicitudesFiltradas = solicitudes.filter((s) => {
    const estado = s.estado || 'Pendiente';
    const texto = `${s.nombre_candidato || ''} ${s.email_candidato || ''} ${s.nombre_cargo || ''} ${s.familia_cargo || ''}`.toLowerCase();
    return (
      (filtroSolicitudes === 'Todos' || estado === filtroSolicitudes) &&
      texto.includes(busquedaSolicitudes.trim().toLowerCase())
    );
  });

  const enlaceFormulario = () => `${window.location.origin}/postular`;

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(enlaceFormulario());
      setEnlaceCopiado(true);
      setTimeout(() => setEnlaceCopiado(false), 2200);
    } catch {
      window.prompt('Copia este enlace:', enlaceFormulario());
    }
  };

  const cambiarTab = (tab) => {
    setActiveTab(tab);
    setMensaje('');
    setErrorMsg('');
    if (tab === 'historial') {
      fetchHistorial();
    } else if (tab === 'solicitudes') {
      fetchSolicitudes();
    }
  };

  const cerrarSesion = () => {
    clearSession();
    onLogout();
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setMensaje('');
    setErrorMsg('');

    try {
      const res = await authFetch('/api/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Error al crear usuario.');
      }

      setMensaje(`Usuario "${newUser.nombre}" creado con éxito.`);
      setNewUser({ nombre: '', email: '', rol: 'Evaluador', password: '' });
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const historialFiltrado = historial.filter((h) => {
    const texto = `${h.solicitudes?.nombre_candidato || ''} ${h.solicitudes?.nombre_cargo || ''} ${
      h.usuarios?.nombre || ''
    }`.toLowerCase();
    const coincideTexto = texto.includes(busqueda.trim().toLowerCase());
    const coincideEstado = filtroEstado === 'Todos' || h.estado_nuevo === filtroEstado;
    return coincideTexto && coincideEstado;
  });

  return (
    <div className="admin-layout">
      <aside className="sidebar">
        <div className="logo-crop">
          <img src={logoAquaChile} alt="AquaChile" />
        </div>

        <nav className="sidebar-nav" aria-label="Navegación principal">
          <button
            type="button"
            className={`nav-item ${activeTab === 'solicitudes' ? 'active' : ''}`}
            onClick={() => cambiarTab('solicitudes')}
          >
            <Icon>
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
            </Icon>
            Solicitudes de postulantes
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'historial' ? 'active' : ''}`}
            onClick={() => cambiarTab('historial')}
          >
            <Icon>
              <circle cx="12" cy="12" r="10" />
              <path d="M12 6v6l4 2" />
            </Icon>
            Historial de cambios
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'crear-usuario' ? 'active' : ''}`}
            onClick={() => cambiarTab('crear-usuario')}
          >
            <Icon>
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M19 8v6M22 11h-6" />
            </Icon>
            Crear usuarios
          </button>
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="nav-item copiar-enlace" onClick={copiarEnlace}>
            <Icon>
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
              <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
            </Icon>
            {enlaceCopiado ? '¡Enlace copiado!' : 'Copiar enlace del formulario'}
          </button>

          <div className="user-chip">
            <span className="avatar">{(user?.nombre || user?.email || 'U')[0].toUpperCase()}</span>
            <div className="user-info">
              <strong>{user?.nombre || 'Usuario'}</strong>
              <span>{user?.email}</span>
            </div>
          </div>

          <button type="button" className="nav-item logout" onClick={cerrarSesion}>
            <Icon>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="M16 17l5-5-5-5M21 12H9" />
            </Icon>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="admin-main">
        {activeTab === 'solicitudes' && (
          <div className="tab-content">
            <header className="page-header">
              <h1>Solicitudes de postulantes</h1>
              <p className="muted">
                Listado de evaluaciones psicolaborales, análisis de CV con IA y agendamiento.
              </p>
            </header>

            <div className="stats">
              <div className="stat-card">
                <span>Total de solicitudes</span>
                <strong>{total}</strong>
              </div>
              {ESTADOS.map((estado) => (
                <div key={estado} className={`stat-card stat-${claseEstado(estado)}`}>
                  <span>{estado}</span>
                  <strong>{conteo(estado)}</strong>
                </div>
              ))}
            </div>

            <div className="filtros">
              <input
                type="search"
                className="buscador"
                placeholder="Buscar por candidato, correo o cargo…"
                value={busquedaSolicitudes}
                onChange={(e) => setBusquedaSolicitudes(e.target.value)}
                aria-label="Buscar solicitudes"
              />
              <div className="chips" role="group" aria-label="Filtrar por estado">
                {['Todos', ...ESTADOS].map((estado) => (
                  <button
                    key={estado}
                    type="button"
                    className={`chip ${filtroSolicitudes === estado ? 'active' : ''} chip-${
                      estado === 'Todos' ? 'todos' : claseEstado(estado)
                    }`}
                    onClick={() => setFiltroSolicitudes(estado)}
                    aria-pressed={filtroSolicitudes === estado}
                  >
                    {estado}
                    {estado !== 'Todos' && ` (${conteo(estado)})`}
                  </button>
                ))}
              </div>
            </div>

            <section className="card table-card">
              <div className="table-wrap">
                {cargandoSolicitudes ? (
                  <p style={{ padding: '1rem' }}>Cargando solicitudes...</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Candidato</th>
                        <th>Cargo / Área</th>
                        <th>Análisis IA (Gemini)</th>
                        <th>Fecha</th>
                        <th>Estado</th>
                        <th>CV</th>
                        <th>Entrevista</th>
                      </tr>
                    </thead>
                    <tbody>
                      {solicitudesFiltradas.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '1rem' }}>
                            {solicitudes.length === 0
                              ? 'No hay solicitudes registradas aún.'
                              : 'No hay solicitudes que coincidan con el filtro.'}
                          </td>
                        </tr>
                      ) : (
                        solicitudesFiltradas.map((item) => {
                          const ia = item.analisis_ia;
                          return (
                            <tr key={item.id}>
                              <td>
                                <div className="strong">{item.nombre_candidato}</div>
                                {item.email_candidato && (
                                  <small className="muted">{item.email_candidato}</small>
                                )}
                              </td>
                              <td>
                                <div>{item.nombre_cargo || '—'}</div>
                                <small className="muted">{item.familia_cargo || '—'}</small>
                              </td>
                              <td>
                                {ia ? (
                                  <button
                                    type="button"
                                    onClick={() => setAnalisisSeleccionado(item)}
                                    style={{
                                      ...estiloRecomendacion(ia.recomendacion),
                                      border: 'none',
                                      borderRadius: '12px',
                                      padding: '4px 10px',
                                      fontWeight: 600,
                                      fontSize: '0.82rem',
                                      cursor: 'pointer',
                                    }}
                                    title="Haz clic para ver el resumen completo de Gemini"
                                  >
                                    ✨ {ia.puntaje}/100 · {ia.recomendacion}
                                  </button>
                                ) : (
                                  <span className="muted" style={{ fontSize: '0.82rem' }}>
                                    Sin análisis
                                  </span>
                                )}
                              </td>
                              <td>
                                {item.created_at
                                  ? new Date(item.created_at).toLocaleDateString('es-CL')
                                  : '—'}
                              </td>
                              <td>
                                <select
                                  className={`badge badge-${claseEstado(item.estado || 'Pendiente')}`}
                                  value={item.estado || 'Pendiente'}
                                  onChange={(e) => handleCambiarEstado(item.id, e.target.value)}
                                  style={{
                                    border: 'none',
                                    cursor: 'pointer',
                                    padding: '4px 8px',
                                    borderRadius: '12px',
                                  }}
                                >
                                  {ESTADOS.map((estado) => (
                                    <option key={estado} value={estado}>
                                      {estado}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                {item.cv_url ? (
                                  <a
                                    href={item.cv_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn-link"
                                    style={{ color: '#0284c7', fontWeight: 'bold' }}
                                  >
                                    📄 Ver CV
                                  </a>
                                ) : (
                                  <span className="muted">Sin archivo</span>
                                )}
                              </td>
                              <td>
                                {item.entrevista_link ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <a
                                      href={item.entrevista_link}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: '#15803d', fontWeight: 600, fontSize: '0.85rem' }}
                                    >
                                      📅 Ver en Calendar
                                    </a>
                                    {item.entrevista_fecha && (
                                      <small className="muted">
                                        {new Date(item.entrevista_fecha).toLocaleString('es-CL', {
                                          dateStyle: 'short',
                                          timeStyle: 'short',
                                        })}
                                      </small>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    style={{ padding: '4px 10px', fontSize: '0.82rem' }}
                                    onClick={() => abrirModalEntrevista(item)}
                                  >
                                    📅 Agendar
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'historial' && (
          <div className="tab-content">
            <header className="page-header">
              <h1>Historial de cambios</h1>
              <p className="muted">
                Registro de cada cambio de estado realizado sobre las solicitudes.
              </p>
            </header>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <input
                type="search"
                placeholder="Buscar por candidato, cargo o usuario..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                style={{ flex: '1 1 260px', padding: '0.5rem 0.75rem' }}
              />
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                style={{ padding: '0.5rem 0.75rem' }}
              >
                <option value="Todos">Todos los estados</option>
                {ESTADOS.map((estado) => (
                  <option key={estado} value={estado}>
                    {estado}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-primary" onClick={fetchHistorial}>
                Actualizar
              </button>
            </div>

            <section className="card table-card">
              <div className="table-wrap">
                {cargandoHistorial ? (
                  <p style={{ padding: '1rem' }}>Cargando historial...</p>
                ) : errorHistorial ? (
                  <p className="alert alert-error" style={{ padding: '1rem' }}>
                    {errorHistorial}
                  </p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Fecha y hora</th>
                        <th>Candidato</th>
                        <th>Cargo</th>
                        <th>Cambio de estado</th>
                        <th>Realizado por</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historialFiltrado.length === 0 ? (
                        <tr>
                          <td colSpan="5" style={{ textAlign: 'center', padding: '1rem' }}>
                            No hay cambios registrados.
                          </td>
                        </tr>
                      ) : (
                        historialFiltrado.map((h) => (
                          <tr key={h.id}>
                            <td>
                              {h.created_at
                                ? new Date(h.created_at).toLocaleString('es-CL')
                                : '—'}
                            </td>
                            <td className="strong">{h.solicitudes?.nombre_candidato || '—'}</td>
                            <td>{h.solicitudes?.nombre_cargo || '—'}</td>
                            <td>
                              <span
                                className={`badge badge-${claseEstado(
                                  h.estado_anterior || 'Pendiente'
                                )}`}
                              >
                                {h.estado_anterior || 'Pendiente'}
                              </span>
                              {' → '}
                              <span
                                className={`badge badge-${claseEstado(
                                  h.estado_nuevo || 'Pendiente'
                                )}`}
                              >
                                {h.estado_nuevo || 'Pendiente'}
                              </span>
                            </td>
                            <td>{h.usuarios?.nombre || h.usuarios?.email || 'Sistema'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'crear-usuario' && (
          <div className="tab-content">
            <header className="page-header">
              <h1>Crear usuarios</h1>
              <p className="muted">Otorga accesos a evaluadores y personal interno.</p>
            </header>

            <section className="card form-card">
              {mensaje && <div className="alert alert-success">{mensaje}</div>}
              {errorMsg && (
                <div className="alert alert-error" style={{ color: 'red' }}>
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleCreateUser} className="user-form">
                <div className="field">
                  <label htmlFor="nu-nombre">Nombre completo</label>
                  <input
                    id="nu-nombre"
                    type="text"
                    value={newUser.nombre}
                    onChange={(e) => setNewUser({ ...newUser, nombre: e.target.value })}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="nu-email">Correo corporativo</label>
                  <input
                    id="nu-email"
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="nu-rol">Rol de usuario</label>
                  <select
                    id="nu-rol"
                    value={newUser.rol}
                    onChange={(e) => setNewUser({ ...newUser, rol: e.target.value })}
                  >
                    <option value="Evaluador">Evaluador</option>
                    <option value="Administrador">Administrador</option>
                    <option value="RRHH">RRHH</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="nu-pass">Contraseña temporal</label>
                  <input
                    id="nu-pass"
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    minLength={8}
                    required
                  />
                </div>

                <div className="form-actions">
                  <button type="submit" className="btn btn-primary">
                    Guardar usuario
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      {/* MODAL 1: DETALLE DE ANÁLISIS IA (GEMINI) */}
      {analisisSeleccionado && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 50,
          }}
          onClick={() => setAnalisisSeleccionado(null)}
        >
          <div
            className="card"
            style={{ maxWidth: '520px', width: '100%', padding: '1.5rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ marginBottom: '0.25rem' }}>
              Análisis IA · {analisisSeleccionado.nombre_candidato}
            </h2>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Cargo: {analisisSeleccionado.nombre_cargo}
            </p>

            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  ...estiloRecomendacion(analisisSeleccionado.analisis_ia?.recomendacion),
                  padding: '4px 12px',
                  borderRadius: '12px',
                  fontWeight: 700,
                }}
              >
                Puntaje: {analisisSeleccionado.analisis_ia?.puntaje}/100 ·{' '}
                {analisisSeleccionado.analisis_ia?.recomendacion}
              </span>
              <span
                style={{
                  background: '#e0f2fe',
                  color: '#0369a1',
                  padding: '4px 12px',
                  borderRadius: '12px',
                  fontWeight: 600,
                }}
              >
                {analisisSeleccionado.analisis_ia?.experiencia_rubro
                  ? '✓ Experiencia en rubro acuícola'
                  : 'Sin experiencia previa en el rubro'}
              </span>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <strong>Resumen del perfil:</strong>
              <p style={{ marginTop: '0.35rem', lineHeight: 1.5 }}>
                {analisisSeleccionado.analisis_ia?.resumen}
              </p>
            </div>

            {Array.isArray(analisisSeleccionado.analisis_ia?.fortalezas) &&
              analisisSeleccionado.analisis_ia.fortalezas.length > 0 && (
                <div style={{ marginBottom: '1.25rem' }}>
                  <strong>Fortalezas detectadas:</strong>
                  <ul style={{ marginTop: '0.35rem', paddingLeft: '1.25rem' }}>
                    {analisisSeleccionado.analisis_ia.fortalezas.map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAnalisisSeleccionado(null)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: AGENDAR ENTREVISTA (GOOGLE CALENDAR) */}
      {modalEntrevista && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 50,
          }}
          onClick={() => !agendando && setModalEntrevista(null)}
        >
          <div
            className="card"
            style={{ maxWidth: '480px', width: '100%', padding: '1.5rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ marginBottom: '0.25rem' }}>Agendar entrevista</h2>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Candidato: <strong>{modalEntrevista.nombre_candidato}</strong> ·{' '}
              {modalEntrevista.nombre_cargo}
            </p>

            {errorEntrevista && (
              <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
                {errorEntrevista}
              </div>
            )}

            <form onSubmit={handleAgendarEntrevista} className="user-form">
              <div className="field">
                <label htmlFor="ent-email">Correo del candidato (recibirá invitación)</label>
                <input
                  id="ent-email"
                  type="email"
                  value={formEntrevista.emailCandidato}
                  onChange={(e) =>
                    setFormEntrevista({ ...formEntrevista, emailCandidato: e.target.value })
                  }
                  placeholder="candidato@correo.com"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="ent-fecha">Fecha de la entrevista</label>
                <input
                  id="ent-fecha"
                  type="date"
                  value={formEntrevista.fecha}
                  onChange={(e) =>
                    setFormEntrevista({ ...formEntrevista, fecha: e.target.value })
                  }
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="ent-hora">Hora de inicio</label>
                  <input
                    id="ent-hora"
                    type="time"
                    value={formEntrevista.horaInicio}
                    onChange={(e) =>
                      setFormEntrevista({ ...formEntrevista, horaInicio: e.target.value })
                    }
                    required
                  />
                </div>

                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="ent-duracion">Duración</label>
                  <select
                    id="ent-duracion"
                    value={formEntrevista.duracionMin}
                    onChange={(e) =>
                      setFormEntrevista({ ...formEntrevista, duracionMin: e.target.value })
                    }
                  >
                    <option value="30">30 minutos</option>
                    <option value="45">45 minutos</option>
                    <option value="60">1 hora</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="ent-notas">Notas o enlace de videollamada</label>
                <input
                  id="ent-notas"
                  type="text"
                  value={formEntrevista.notas}
                  onChange={(e) =>
                    setFormEntrevista({ ...formEntrevista, notas: e.target.value })
                  }
                  placeholder="Ej. Entrevista psicolaboral vía Google Meet / Teams"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setModalEntrevista(null)}
                  disabled={agendando}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={agendando}>
                  {agendando ? 'Agendando…' : 'Confirmar en Calendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}