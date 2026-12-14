import { useState, useEffect, useCallback } from 'react';
import logoAquaChile from '../assets/AquaChile-Colour.png';
import { authFetch, clearSession } from '../auth';
import {
  ROLES,
  ESTADOS,
  FAMILIAS_CARGO,
  permisosDe,
  normalizarEstado,
} from '../config';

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
  normalizarEstado(estado)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');

const estiloRecomendacion = (rec) => {
  const r = String(rec || '').toLowerCase();
  if (r === 'avanzar') return { background: '#dcfce7', color: '#166534' };
  if (r === 'descartar') return { background: '#fee2e2', color: '#991b1b' };
  return { background: '#fef3c7', color: '#92400e' };
};

const ofertaVacia = {
  cargo: '',
  categoria: FAMILIAS_CARGO[0],
  ubicacion: '',
  modalidad: 'Presencial',
  cupos: 1,
  sueldo: '',
  descripcion: '',
  funciones: '',
  requisitos: '',
  beneficios: '',
  estado: 'Publicada',
};

export default function AdminDashboard({ user, onLogout }) {
  const rolActual = user?.rol || ROLES.ADMIN;
  const permisos = permisosDe(rolActual);
  const esSoloLectura = Boolean(permisos.soloLectura);

  const [activeTab, setActiveTab] = useState(
    rolActual === ROLES.JEFATURA ? 'dashboard-jefatura' : 'solicitudes'
  );
  const [vistaSolicitudes, setVistaSolicitudes] = useState('tabla'); // 'tabla' | 'kanban'
  const [mensaje, setMensaje] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Solicitudes, entrevistas y evaluadores
  const [solicitudes, setSolicitudes] = useState([]);
  const [entrevistas, setEntrevistas] = useState([]);
  const [evaluadores, setEvaluadores] = useState([]);
  const [cargandoSolicitudes, setCargandoSolicitudes] = useState(true);

  // Filtros de solicitudes
  const [busquedaSolicitudes, setBusquedaSolicitudes] = useState('');
  const [filtroSolicitudes, setFiltroSolicitudes] = useState('Todos');
  const [enlaceCopiado, setEnlaceCopiado] = useState(false);

  // Modal detalle análisis IA (Gemini)
  const [analisisSeleccionado, setAnalisisSeleccionado] = useState(null);

  // Modal Carpeta Privada + Evaluación Psicolaboral
  const [carpetaModal, setCarpetaModal] = useState(null);
  const [docsCarpeta, setDocsCarpeta] = useState([]);
  const [cargandoDocs, setCargandoDocs] = useState(false);
  const [evalForm, setEvalForm] = useState({
    observaciones: '',
    puntaje: '',
    responsable_id: '',
  });
  const [docUpload, setDocUpload] = useState({
    tipo: 'informe',
    autorizado: false,
    archivo: null,
  });
  const [guardandoCarpeta, setGuardandoCarpeta] = useState(false);
  const [errorCarpeta, setErrorCarpeta] = useState('');
  const [exitoCarpeta, setExitoCarpeta] = useState('');

  // Modal Agendar / Reprogramar Entrevista (Google Calendar + Meet)
  const [modalEntrevista, setModalEntrevista] = useState(null);
  const [entrevistaExistente, setEntrevistaExistente] = useState(null);
  const [formEntrevista, setFormEntrevista] = useState({
    fecha: '',
    horaInicio: '10:00',
    duracionMin: '45',
    emailCandidato: '',
    notas: '',
  });
  const [agendando, setAgendando] = useState(false);
  const [errorEntrevista, setErrorEntrevista] = useState('');

  // CRUD de Ofertas Laborales
  const [ofertas, setOfertas] = useState([]);
  const [cargandoOfertas, setCargandoOfertas] = useState(false);
  const [modalOferta, setModalOferta] = useState(false);
  const [ofertaEditandoId, setOfertaEditandoId] = useState(null);
  const [formOferta, setFormOferta] = useState(ofertaVacia);
  const [guardandoOferta, setGuardandoOferta] = useState(false);

  // Dashboard Jefatura
  const [dashboardData, setDashboardData] = useState(null);
  const [cargandoDashboard, setCargandoDashboard] = useState(false);
  const [filtroDashEvaluador, setFiltroDashEvaluador] = useState('');
  const [filtroDashEstado, setFiltroDashEstado] = useState('');

  // Historial y Bitácora de Correos (Resend)
  const [subTabAuditoria, setSubTabAuditoria] = useState('historial');
  const [historial, setHistorial] = useState([]);
  const [logsCorreos, setLogsCorreos] = useState([]);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  const [errorHistorial, setErrorHistorial] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');

  // Formulario de creación de usuarios
  const [newUser, setNewUser] = useState({
    nombre: '',
    email: '',
    rol: 'Evaluador',
    password: '',
  });

  const fetchSolicitudes = useCallback(async () => {
    try {
      setCargandoSolicitudes(true);
      const res = await authFetch('/api/solicitudes');
      const data = await res.json();
      if (res.ok) {
        const lista = Array.isArray(data)
          ? data.map((s) => ({ ...s, estado: normalizarEstado(s.estado) }))
          : [];
        setSolicitudes(lista);
      } else {
        throw new Error(data.error || 'No se pudieron cargar las solicitudes.');
      }
    } catch (err) {
      console.error('Error al cargar solicitudes:', err);
    } finally {
      setCargandoSolicitudes(false);
    }
  }, []);

  const fetchApoyoSolicitudes = useCallback(async () => {
    try {
      const [resEnt, resEval] = await Promise.all([
        authFetch('/api/entrevistas'),
        authFetch('/api/usuarios/evaluadores'),
      ]);
      if (resEnt.ok) {
        const dataEnt = await resEnt.json();
        if (Array.isArray(dataEnt)) setEntrevistas(dataEnt);
      }
      if (resEval.ok) {
        const dataEval = await resEval.json();
        if (Array.isArray(dataEval)) setEvaluadores(dataEval);
      }
    } catch {
      // Mantiene compatibilidad si los endpoints auxiliares no responden
    }
  }, []);

  const fetchOfertas = useCallback(async () => {
    try {
      setCargandoOfertas(true);
      const res = await authFetch('/api/ofertas');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las ofertas.');
      setOfertas(Array.isArray(data) ? data : []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setCargandoOfertas(false);
    }
  }, []);

  const fetchDashboardJefatura = useCallback(
    async (respId = filtroDashEvaluador, est = filtroDashEstado) => {
      try {
        setCargandoDashboard(true);
        const params = new URLSearchParams();
        if (respId) params.set('responsable_id', respId);
        if (est) params.set('estado', est);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await authFetch(`/api/dashboard/jefatura${query}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo cargar el dashboard.');
        setDashboardData(data);
      } catch (err) {
        setErrorMsg(err.message);
      } finally {
        setCargandoDashboard(false);
      }
    },
    [filtroDashEvaluador, filtroDashEstado]
  );

  const fetchHistorialYCorreos = useCallback(async () => {
    try {
      setCargandoHistorial(true);
      setErrorHistorial('');
      const [resHist, resLogs] = await Promise.all([
        authFetch('/api/historial'),
        authFetch('/api/logs-correos'),
      ]);
      const dataHist = await resHist.json();
      if (!resHist.ok) {
        throw new Error(dataHist.error || 'No se pudo cargar el historial.');
      }
      setHistorial(Array.isArray(dataHist) ? dataHist : []);

      if (resLogs.ok) {
        const dataLogs = await resLogs.json();
        setLogsCorreos(Array.isArray(dataLogs) ? dataLogs : []);
      }
    } catch (err) {
      setErrorHistorial(err.message);
    } finally {
      setCargandoHistorial(false);
    }
  }, []);

  useEffect(() => {
    fetchSolicitudes();
    fetchApoyoSolicitudes();
    if (rolActual === ROLES.JEFATURA) {
      fetchDashboardJefatura('', '');
    }
  }, [fetchSolicitudes, fetchApoyoSolicitudes, fetchDashboardJefatura, rolActual]);

  const buscarEntrevistaDeSolicitud = (solicitudId) =>
    entrevistas.find((e) => String(e.solicitud_id) === String(solicitudId)) || null;

  const handleCambiarEstado = async (id, nuevoEstado) => {
    if (esSoloLectura || !permisos.cambiarEstado) return;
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
        prev.map((sol) => (String(sol.id) === String(id) ? { ...sol, estado: nuevoEstado } : sol))
      );
    } catch (err) {
      alert(err.message || 'Error al actualizar el estado');
    }
  };

  // --- CARPETA PRIVADA Y EVALUACIÓN ---
  const abrirCarpetaPrivada = async (solicitud) => {
    setCarpetaModal(solicitud);
    setErrorCarpeta('');
    setExitoCarpeta('');
    setDocUpload({ tipo: 'informe', autorizado: false, archivo: null });
    setEvalForm({
      observaciones: solicitud.observaciones || '',
      puntaje: solicitud.puntaje_evaluacion ?? '',
      responsable_id: solicitud.responsable_id ? String(solicitud.responsable_id) : '',
    });

    try {
      setCargandoDocs(true);
      const res = await authFetch(`/api/solicitudes/${solicitud.id}/documentos`);
      const data = await res.json();
      if (res.ok) {
        const lista = Array.isArray(data) ? data : data.documentos || [];
        setDocsCarpeta(lista);
      } else {
        setDocsCarpeta([]);
      }
    } catch {
      setDocsCarpeta([]);
    } finally {
      setCargandoDocs(false);
    }
  };

  const handleVerCvFirmado = async (solicitud) => {
    try {
      const res = await authFetch(`/api/solicitudes/${solicitud.id}/cv`);
      const data = await res.json();
      const url = data.url || data.signedUrl || solicitud.cv_url;
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        alert('No hay CV disponible para esta solicitud.');
      }
    } catch {
      if (solicitud.cv_url) {
        window.open(solicitud.cv_url, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handleGuardarEvaluacion = async (e) => {
    e.preventDefault();
    if (!carpetaModal || esSoloLectura) return;
    setErrorCarpeta('');
    setExitoCarpeta('');
    setGuardandoCarpeta(true);

    try {
      const payload = {
        observaciones: evalForm.observaciones,
        puntaje: evalForm.puntaje !== '' ? Number(evalForm.puntaje) : null,
        responsable_id: evalForm.responsable_id || null,
      };
      const res = await authFetch(`/api/solicitudes/${carpetaModal.id}/evaluacion`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la evaluación.');

      setSolicitudes((prev) =>
        prev.map((s) =>
          String(s.id) === String(carpetaModal.id)
            ? {
                ...s,
                observaciones: payload.observaciones,
                puntaje_evaluacion: payload.puntaje,
                responsable_id: payload.responsable_id,
              }
            : s
        )
      );
      setExitoCarpeta('Evaluación psicolaboral actualizada.');
    } catch (err) {
      setErrorCarpeta(err.message);
    } finally {
      setGuardandoCarpeta(false);
    }
  };

  const handleSubirDocumento = async (e) => {
    e.preventDefault();
    if (!carpetaModal || esSoloLectura) return;
    if (!docUpload.archivo) {
      setErrorCarpeta('Selecciona un archivo PDF, DOCX o TXT para subir.');
      return;
    }
    if (docUpload.tipo === 'transcripcion' && !docUpload.autorizado) {
      setErrorCarpeta('Debes confirmar la autorización explícita del candidato para transcripciones.');
      return;
    }

    setErrorCarpeta('');
    setExitoCarpeta('');
    setGuardandoCarpeta(true);

    try {
      const fd = new FormData();
      fd.append('tipo', docUpload.tipo);
      if (docUpload.tipo === 'transcripcion') {
        fd.append('autorizado', 'true');
      }
      fd.append('archivo', docUpload.archivo);

      const res = await authFetch(`/api/solicitudes/${carpetaModal.id}/documentos`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al subir documento.');

      setExitoCarpeta('Documento guardado en la carpeta privada.');
      setDocUpload({ tipo: 'informe', autorizado: false, archivo: null });
      await abrirCarpetaPrivada(carpetaModal);
    } catch (err) {
      setErrorCarpeta(err.message);
    } finally {
      setGuardandoCarpeta(false);
    }
  };

  // --- ENTREVISTAS (AGENDAR Y REPROGRAMAR) ---
  const abrirModalEntrevista = (solicitud) => {
    if (esSoloLectura) return;
    const existente = buscarEntrevistaDeSolicitud(solicitud.id);
    setEntrevistaExistente(existente);
    setErrorEntrevista('');

    let fechaDef = '';
    let horaDef = '10:00';
    if (existente?.fecha_inicio || solicitud.entrevista_fecha) {
      const dt = new Date(existente?.fecha_inicio || solicitud.entrevista_fecha);
      if (!Number.isNaN(dt.getTime())) {
        fechaDef = dt.toISOString().slice(0, 10);
        horaDef = dt.toTimeString().slice(0, 5);
      }
    }

    setFormEntrevista({
      fecha: fechaDef,
      horaInicio: horaDef,
      duracionMin: '45',
      emailCandidato: solicitud.email_candidato || '',
      notas: existente?.notas || '',
    });
    setModalEntrevista(solicitud);
  };

  const handleAgendarOReprogramarEntrevista = async (e) => {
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

      const esReprogramacion = Boolean(entrevistaExistente?.id);
      const endpoint = esReprogramacion
        ? `/api/entrevistas/${entrevistaExistente.id}/reprogramar`
        : `/api/solicitudes/${modalEntrevista.id}/entrevista`;

      const res = await authFetch(endpoint, {
        method: esReprogramacion ? 'PATCH' : 'POST',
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
        throw new Error(data.error || 'No se pudo procesar la entrevista.');
      }

      const enlaceFinal = data.meetUrl || data.calendarUrl || data.eventLink || '';

      setSolicitudes((prev) =>
        prev.map((sol) =>
          String(sol.id) === String(modalEntrevista.id)
            ? {
                ...sol,
                entrevista_link: enlaceFinal || sol.entrevista_link,
                entrevista_fecha: inicio.toISOString(),
                estado: 'En proceso',
              }
            : sol
        )
      );
      await fetchApoyoSolicitudes();
      setModalEntrevista(null);
    } catch (err) {
      setErrorEntrevista(err.message);
    } finally {
      setAgendando(false);
    }
  };

  // --- CRUD OFERTAS LABORALES ---
  const abrirNuevaOferta = () => {
    setOfertaEditandoId(null);
    setFormOferta(ofertaVacia);
    setModalOferta(true);
  };

  const abrirEditarOferta = (oferta) => {
    setOfertaEditandoId(oferta.id);
    setFormOferta({
      cargo: oferta.cargo || '',
      categoria: oferta.categoria || FAMILIAS_CARGO[0],
      ubicacion: oferta.ubicacion || '',
      modalidad: oferta.modalidad || 'Presencial',
      cupos: oferta.cupos ?? 1,
      sueldo: oferta.sueldo || '',
      descripcion: oferta.descripcion || '',
      funciones: oferta.funciones || '',
      requisitos: oferta.requisitos || '',
      beneficios: oferta.beneficios || '',
      estado: oferta.estado || 'Borrador',
    });
    setModalOferta(true);
  };

  const handleGuardarOferta = async (e) => {
    e.preventDefault();
    if (esSoloLectura || guardandoOferta) return;
    setGuardandoOferta(true);
    setErrorMsg('');

    try {
      const url = ofertaEditandoId ? `/api/ofertas/${ofertaEditandoId}` : '/api/ofertas';
      const method = ofertaEditandoId ? 'PUT' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formOferta, cupos: Number(formOferta.cupos) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar la oferta.');

      setModalOferta(false);
      setMensaje(ofertaEditandoId ? 'Oferta actualizada.' : 'Oferta creada correctamente.');
      await fetchOfertas();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGuardandoOferta(false);
    }
  };

  const handleCambiarEstadoOferta = async (id, nuevoEstado) => {
    if (esSoloLectura) return;
    try {
      const body = { estado: nuevoEstado };
      if (nuevoEstado === 'Cerrada') {
        body.motivo_cierre = 'Proceso cerrado desde panel interno';
      }
      const res = await authFetch(`/api/ofertas/${id}/estado`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar el estado de la oferta.');
      await fetchOfertas();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleEliminarOferta = async (id) => {
    if (esSoloLectura || !window.confirm('¿Eliminar esta oferta laboral?')) return;
    try {
      const res = await authFetch(`/api/ofertas/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la oferta.');
      await fetchOfertas();
    } catch (err) {
      alert(err.message);
    }
  };

  // --- CÁLCULOS DE SOLICITUDES ---
  const total = solicitudes.length;
  const conteo = (estado) =>
    solicitudes.filter((s) => normalizarEstado(s.estado) === estado).length;

  const solicitudesFiltradas = solicitudes.filter((s) => {
    const estado = normalizarEstado(s.estado);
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
      fetchHistorialYCorreos();
    } else if (tab === 'solicitudes') {
      fetchSolicitudes();
      fetchApoyoSolicitudes();
    } else if (tab === 'ofertas') {
      fetchOfertas();
    } else if (tab === 'dashboard-jefatura') {
      fetchDashboardJefatura();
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
    const coincideEstado =
      filtroEstado === 'Todos' || normalizarEstado(h.estado_nuevo) === filtroEstado;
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
            Solicitudes y Kanban
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'ofertas' ? 'active' : ''}`}
            onClick={() => cambiarTab('ofertas')}
          >
            <Icon>
              <rect x="2" y="7" width="20" height="14" rx="2" />
              <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
            </Icon>
            Ofertas laborales
          </button>

          {permisos.verDashboardJefatura && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'dashboard-jefatura' ? 'active' : ''}`}
              onClick={() => cambiarTab('dashboard-jefatura')}
            >
              <Icon>
                <path d="M3 3v18h18" />
                <path d="M18 17V9M13 17V5M8 17v-3" />
              </Icon>
              Dashboard Jefatura
            </button>
          )}

          {permisos.verHistorial && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'historial' ? 'active' : ''}`}
              onClick={() => cambiarTab('historial')}
            >
              <Icon>
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </Icon>
              Historial y correos
            </button>
          )}

          {permisos.crearUsuarios && (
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
          )}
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
              <small style={{ display: 'block', opacity: 0.85 }}>
                Rol: {rolActual} {esSoloLectura ? '(Solo lectura)' : ''}
              </small>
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
        {/* ==================== TAB 1: SOLICITUDES Y KANBAN ==================== */}
        {activeTab === 'solicitudes' && (
          <div className="tab-content">
            <header
              className="page-header"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}
            >
              <div>
                <h1>Solicitudes de postulantes</h1>
                <p className="muted">
                  Evaluaciones psicolaborales, carpeta privada, análisis IA (Gemini) y entrevistas Google Meet.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className={`btn ${vistaSolicitudes === 'tabla' ? 'btn-primary' : ''}`}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  onClick={() => setVistaSolicitudes('tabla')}
                >
                  Vista Tabla
                </button>
                <button
                  type="button"
                  className={`btn ${vistaSolicitudes === 'kanban' ? 'btn-primary' : ''}`}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  onClick={() => setVistaSolicitudes('kanban')}
                >
                  Tablero Kanban
                </button>
              </div>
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

            {vistaSolicitudes === 'tabla' ? (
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
                          <th>Carpeta Privada</th>
                          <th>Entrevista / Meet</th>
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
                            const estadoActual = normalizarEstado(item.estado);
                            const ent = buscarEntrevistaDeSolicitud(item.id);
                            const enlaceMeet = ent?.meet_url || ent?.calendar_url || item.entrevista_link;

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
                                    className={`badge badge-${claseEstado(estadoActual)}`}
                                    value={estadoActual}
                                    disabled={esSoloLectura}
                                    onChange={(e) => handleCambiarEstado(item.id, e.target.value)}
                                    style={{
                                      border: 'none',
                                      cursor: esSoloLectura ? 'not-allowed' : 'pointer',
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
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleVerCvFirmado(item)}
                                      style={{
                                        background: 'none',
                                        border: 'none',
                                        padding: 0,
                                        textAlign: 'left',
                                        color: '#0284c7',
                                        fontWeight: 600,
                                        fontSize: '0.84rem',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      📄 Ver CV
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => abrirCarpetaPrivada(item)}
                                      style={{
                                        background: '#f1f5f9',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: '6px',
                                        padding: '3px 8px',
                                        fontSize: '0.8rem',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                      }}
                                    >
                                      🗂️ Carpeta y Eval.
                                    </button>
                                  </div>
                                </td>
                                <td>
                                  {enlaceMeet ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                      <a
                                        href={enlaceMeet}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{ color: '#15803d', fontWeight: 600, fontSize: '0.84rem' }}
                                      >
                                        🎥 Unirse / Calendar
                                      </a>
                                      {(ent?.fecha_inicio || item.entrevista_fecha) && (
                                        <small className="muted">
                                          {new Date(
                                            ent?.fecha_inicio || item.entrevista_fecha
                                          ).toLocaleString('es-CL', {
                                            dateStyle: 'short',
                                            timeStyle: 'short',
                                          })}
                                        </small>
                                      )}
                                      {!esSoloLectura && (
                                        <button
                                          type="button"
                                          onClick={() => abrirModalEntrevista(item)}
                                          style={{
                                            background: 'none',
                                            border: '1px solid #cbd5e1',
                                            borderRadius: '6px',
                                            padding: '2px 6px',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          Reprogramar
                                        </button>
                                      )}
                                    </div>
                                  ) : !esSoloLectura ? (
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      style={{ padding: '4px 10px', fontSize: '0.82rem' }}
                                      onClick={() => abrirModalEntrevista(item)}
                                    >
                                      📅 Agendar
                                    </button>
                                  ) : (
                                    <span className="muted" style={{ fontSize: '0.82rem' }}>
                                      Sin agendar
                                    </span>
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
            ) : (
              /* VISTA TABLERO KANBAN (4 COLUMNAS) */
              <section
                className="kanban-board"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                  gap: '1rem',
                  alignItems: 'start',
                }}
              >
                {ESTADOS.map((columnaEstado) => {
                  const tarjetas = solicitudesFiltradas.filter(
                    (s) => normalizarEstado(s.estado) === columnaEstado
                  );
                  return (
                    <div
                      key={columnaEstado}
                      className="card"
                      style={{ padding: '1rem', background: '#f8fafc' }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '0.75rem',
                        }}
                      >
                        <span className={`badge badge-${claseEstado(columnaEstado)}`}>
                          {columnaEstado}
                        </span>
                        <strong>{tarjetas.length}</strong>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {tarjetas.length === 0 ? (
                          <p className="muted" style={{ fontSize: '0.85rem', textAlign: 'center' }}>
                            Sin candidatos
                          </p>
                        ) : (
                          tarjetas.map((item) => (
                            <article
                              key={item.id}
                              style={{
                                background: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '10px',
                                padding: '0.85rem',
                                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
                              }}
                            >
                              <strong style={{ display: 'block' }}>{item.nombre_candidato}</strong>
                              <small className="muted" style={{ display: 'block' }}>
                                {item.nombre_cargo} · {item.familia_cargo}
                              </small>

                              {item.analisis_ia && (
                                <div style={{ marginTop: '0.45rem' }}>
                                  <span
                                    style={{
                                      ...estiloRecomendacion(item.analisis_ia.recomendacion),
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontSize: '0.76rem',
                                      fontWeight: 600,
                                    }}
                                  >
                                    IA: {item.analisis_ia.puntaje}/100
                                  </span>
                                </div>
                              )}

                              <div
                                style={{
                                  display: 'flex',
                                  gap: '0.4rem',
                                  flexWrap: 'wrap',
                                  marginTop: '0.65rem',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => abrirCarpetaPrivada(item)}
                                  style={{
                                    fontSize: '0.78rem',
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    background: '#f8fafc',
                                    cursor: 'pointer',
                                  }}
                                >
                                  🗂️ Carpeta
                                </button>
                                {!esSoloLectura && (
                                  <select
                                    aria-label={`Mover ${item.nombre_candidato}`}
                                    value={columnaEstado}
                                    onChange={(e) => handleCambiarEstado(item.id, e.target.value)}
                                    style={{
                                      fontSize: '0.78rem',
                                      padding: '3px 6px',
                                      borderRadius: '6px',
                                      border: '1px solid #cbd5e1',
                                    }}
                                  >
                                    {ESTADOS.map((est) => (
                                      <option key={est} value={est}>
                                        → {est}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </article>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}

        {/* ==================== TAB 2: OFERTAS LABORALES ==================== */}
        {activeTab === 'ofertas' && (
          <div className="tab-content">
            <header
              className="page-header"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}
            >
              <div>
                <h1>Gestión de Ofertas Laborales</h1>
                <p className="muted">
                  Publica, edita, despublica o cierra vacantes visibles en el portal público.
                </p>
              </div>
              {!esSoloLectura && (
                <button type="button" className="btn btn-primary" onClick={abrirNuevaOferta}>
                  + Nueva oferta
                </button>
              )}
            </header>

            {mensaje && <div className="alert alert-success">{mensaje}</div>}
            {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

            <section className="card table-card">
              <div className="table-wrap">
                {cargandoOfertas ? (
                  <p style={{ padding: '1rem' }}>Cargando ofertas...</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Cargo / Área</th>
                        <th>Ubicación / Modalidad</th>
                        <th>Cupos</th>
                        <th>Estado</th>
                        {!esSoloLectura && <th>Acciones</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {ofertas.length === 0 ? (
                        <tr>
                          <td colSpan={esSoloLectura ? 4 : 5} style={{ textAlign: 'center', padding: '1rem' }}>
                            No hay ofertas registradas.
                          </td>
                        </tr>
                      ) : (
                        ofertas.map((of) => (
                          <tr key={of.id}>
                            <td>
                              <div className="strong">{of.cargo}</div>
                              <small className="muted">{of.categoria}</small>
                            </td>
                            <td>
                              <div>{of.ubicacion}</div>
                              <small className="muted">{of.modalidad}</small>
                            </td>
                            <td>{of.cupos}</td>
                            <td>
                              {esSoloLectura ? (
                                <span className="badge">{of.estado}</span>
                              ) : (
                                <select
                                  value={of.estado || 'Borrador'}
                                  onChange={(e) => handleCambiarEstadoOferta(of.id, e.target.value)}
                                  style={{ padding: '4px 8px', borderRadius: '8px' }}
                                >
                                  <option value="Borrador">Borrador</option>
                                  <option value="Publicada">Publicada</option>
                                  <option value="Despublicada">Despublicada</option>
                                  <option value="Cerrada">Cerrada</option>
                                </select>
                              )}
                            </td>
                            {!esSoloLectura && (
                              <td>
                                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    onClick={() => abrirEditarOferta(of)}
                                    style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleEliminarOferta(of.id)}
                                    style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #fecaca', background: '#fee2e2', color: '#991b1b', cursor: 'pointer' }}
                                  >
                                    Eliminar
                                  </button>
                                </div>
                              </td>
                            )}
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

        {/* ==================== TAB 3: DASHBOARD DE JEFATURA ==================== */}
        {activeTab === 'dashboard-jefatura' && (
          <div className="tab-content">
            <header className="page-header">
              <h1>Dashboard de Jefatura</h1>
              <p className="muted">
                Seguimiento ejecutivo de procesos, carga por evaluador y casos atrasados (solo lectura).
              </p>
            </header>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <select
                value={filtroDashEvaluador}
                onChange={(e) => {
                  setFiltroDashEvaluador(e.target.value);
                  fetchDashboardJefatura(e.target.value, filtroDashEstado);
                }}
                style={{ padding: '0.5rem 0.75rem', borderRadius: '8px' }}
              >
                <option value="">Todos los evaluadores</option>
                {evaluadores.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.nombre} ({ev.rol})
                  </option>
                ))}
              </select>

              <select
                value={filtroDashEstado}
                onChange={(e) => {
                  setFiltroDashEstado(e.target.value);
                  fetchDashboardJefatura(filtroDashEvaluador, e.target.value);
                }}
                style={{ padding: '0.5rem 0.75rem', borderRadius: '8px' }}
              >
                <option value="">Todos los estados</option>
                {ESTADOS.map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => fetchDashboardJefatura()}
              >
                Actualizar indicadores
              </button>
            </div>

            {cargandoDashboard ? (
              <p>Cargando indicadores de jefatura...</p>
            ) : (
              <>
                <div className="stats">
                  <div className="stat-card">
                    <span>Total Procesos</span>
                    <strong>{dashboardData?.resumen?.total ?? total}</strong>
                  </div>
                  <div className="stat-card">
                    <span>En proceso</span>
                    <strong>{dashboardData?.resumen?.enProceso ?? conteo('En proceso')}</strong>
                  </div>
                  <div className="stat-card">
                    <span>Finalizadas</span>
                    <strong>{dashboardData?.resumen?.finalizadas ?? conteo('Finalizada')}</strong>
                  </div>
                  <div className="stat-card" style={{ borderColor: '#fecaca' }}>
                    <span>Casos atrasados</span>
                    <strong style={{ color: '#b91c1c' }}>
                      {dashboardData?.resumen?.atrasadas ??
                        (dashboardData?.casosAtrasados?.length || 0)}
                    </strong>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                    gap: '1rem',
                    marginTop: '1rem',
                  }}
                >
                  <section className="card" style={{ padding: '1.25rem' }}>
                    <h3 style={{ marginBottom: '0.75rem' }}>Carga por Evaluador</h3>
                    {(dashboardData?.cargaPorEvaluador || []).length === 0 ? (
                      <p className="muted">Sin asignaciones registradas aún.</p>
                    ) : (
                      <table>
                        <thead>
                          <tr>
                            <th>Evaluador</th>
                            <th>Asignados</th>
                            <th>En proceso</th>
                            <th>Finalizados</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboardData.cargaPorEvaluador.map((c, idx) => (
                            <tr key={c.evaluador_id || idx}>
                              <td className="strong">{c.nombre || c.evaluador || 'Sin asignar'}</td>
                              <td>{c.total ?? c.asignados ?? 0}</td>
                              <td>{c.enProceso ?? c.en_proceso ?? 0}</td>
                              <td>{c.finalizadas ?? c.finalizados ?? 0}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>

                  <section className="card" style={{ padding: '1.25rem' }}>
                    <h3 style={{ marginBottom: '0.75rem' }}>Casos Atrasados</h3>
                    {(dashboardData?.casosAtrasados || []).length === 0 ? (
                      <p className="muted">No hay casos con atraso crítico.</p>
                    ) : (
                      <table>
                        <thead>
                          <tr>
                            <th>Candidato</th>
                            <th>Cargo</th>
                            <th>Estado</th>
                            <th>Días</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboardData.casosAtrasados.map((caso) => (
                            <tr key={caso.id}>
                              <td className="strong">{caso.nombre_candidato}</td>
                              <td>{caso.nombre_cargo}</td>
                              <td>{normalizarEstado(caso.estado)}</td>
                              <td style={{ color: '#b91c1c', fontWeight: 700 }}>
                                {caso.dias_transcurridos ?? caso.diasSinAvance ?? '—'} d
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 4: HISTORIAL Y CORREOS RESEND ==================== */}
        {activeTab === 'historial' && (
          <div className="tab-content">
            <header
              className="page-header"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}
            >
              <div>
                <h1>Auditoría y Notificaciones</h1>
                <p className="muted">
                  Trazabilidad de cambios de estado y bitácora de correos enviados vía Resend.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className={`btn ${subTabAuditoria === 'historial' ? 'btn-primary' : ''}`}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  onClick={() => setSubTabAuditoria('historial')}
                >
                  Historial de estados
                </button>
                <button
                  type="button"
                  className={`btn ${subTabAuditoria === 'correos' ? 'btn-primary' : ''}`}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  onClick={() => setSubTabAuditoria('correos')}
                >
                  Logs de correos ({logsCorreos.length})
                </button>
              </div>
            </header>

            {subTabAuditoria === 'historial' ? (
              <>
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
                  <button type="button" className="btn btn-primary" onClick={fetchHistorialYCorreos}>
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
                                    {normalizarEstado(h.estado_anterior)}
                                  </span>
                                  {' → '}
                                  <span
                                    className={`badge badge-${claseEstado(
                                      h.estado_nuevo || 'Pendiente'
                                    )}`}
                                  >
                                    {normalizarEstado(h.estado_nuevo)}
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
              </>
            ) : (
              <section className="card table-card">
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Destinatario</th>
                        <th>Asunto</th>
                        <th>Tipo</th>
                        <th>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logsCorreos.length === 0 ? (
                        <tr>
                          <td colSpan="5" style={{ textAlign: 'center', padding: '1rem' }}>
                            No hay registros de correos aún.
                          </td>
                        </tr>
                      ) : (
                        logsCorreos.map((log) => (
                          <tr key={log.id}>
                            <td>
                              {log.created_at
                                ? new Date(log.created_at).toLocaleString('es-CL')
                                : '—'}
                            </td>
                            <td>{log.destinatario}</td>
                            <td>{log.asunto}</td>
                            <td>{log.tipo || 'notificacion'}</td>
                            <td>
                              <span
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '10px',
                                  fontWeight: 600,
                                  fontSize: '0.8rem',
                                  background: log.estado === 'error' ? '#fee2e2' : '#dcfce7',
                                  color: log.estado === 'error' ? '#991b1b' : '#166534',
                                }}
                              >
                                {log.estado || 'enviado'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

        {/* ==================== TAB 5: CREAR USUARIOS ==================== */}
        {activeTab === 'crear-usuario' && permisos.crearUsuarios && (
          <div className="tab-content">
            <header className="page-header">
              <h1>Crear usuarios</h1>
              <p className="muted">Otorga accesos internos por rol en AquaChile.</p>
            </header>

            <section className="card form-card">
              {mensaje && <div className="alert alert-success">{mensaje}</div>}
              {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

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
                    <option value="Analista">Analista</option>
                    <option value="Jefatura">Jefatura</option>
                    <option value="Administrador">Administrador</option>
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

      {/* ==================== MODAL 1: ANÁLISIS IA (GEMINI) ==================== */}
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

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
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

      {/* ==================== MODAL 2: CARPETA PRIVADA Y EVALUACIÓN ==================== */}
      {carpetaModal && (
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
          onClick={() => setCarpetaModal(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '640px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Carpeta Privada · {carpetaModal.nombre_candidato}</h2>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              {carpetaModal.nombre_cargo} · {carpetaModal.familia_cargo}
            </p>

            {errorCarpeta && <div className="alert alert-error">{errorCarpeta}</div>}
            {exitoCarpeta && <div className="alert alert-success">{exitoCarpeta}</div>}

            <div style={{ marginBottom: '1.25rem' }}>
              <strong>Documentos respaldados en carpeta:</strong>
              {cargandoDocs ? (
                <p className="muted">Cargando documentos...</p>
              ) : docsCarpeta.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.9rem' }}>
                  Aún no hay informes ni transcripciones adicionales cargados.
                </p>
              ) : (
                <ul style={{ marginTop: '0.5rem', paddingLeft: '1.25rem' }}>
                  {docsCarpeta.map((doc, idx) => (
                    <li key={doc.id || idx} style={{ marginBottom: '0.35rem' }}>
                      <strong>{doc.tipo || doc.categoria || 'Documento'}:</strong>{' '}
                      {doc.url || doc.signedUrl ? (
                        <a
                          href={doc.url || doc.signedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#0284c7', fontWeight: 600 }}
                        >
                          {doc.nombre_archivo || doc.nombre || 'Abrir enlace firmado'}
                        </a>
                      ) : (
                        <span>{doc.nombre_archivo || 'Registrado'}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {!esSoloLectura && (
              <>
                <form
                  onSubmit={handleSubirDocumento}
                  style={{
                    borderTop: '1px solid #e2e8f0',
                    paddingTop: '1rem',
                    marginBottom: '1.25rem',
                  }}
                >
                  <h3 style={{ fontSize: '1rem', marginBottom: '0.65rem' }}>
                    Subir Informe Psicolaboral o Transcripción
                  </h3>
                  <div className="field">
                    <label htmlFor="doc-tipo">Tipo de documento</label>
                    <select
                      id="doc-tipo"
                      value={docUpload.tipo}
                      onChange={(e) => setDocUpload({ ...docUpload, tipo: e.target.value })}
                    >
                      <option value="informe">Informe Psicolaboral</option>
                      <option value="transcripcion">Transcripción de Entrevista</option>
                    </select>
                  </div>

                  {docUpload.tipo === 'transcripcion' && (
                    <label
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        alignItems: 'center',
                        marginBottom: '0.75rem',
                        fontSize: '0.88rem',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={docUpload.autorizado}
                        onChange={(e) =>
                          setDocUpload({ ...docUpload, autorizado: e.target.checked })
                        }
                      />
                      Confirmo autorización explícita del candidato para almacenar la transcripción.
                    </label>
                  )}

                  <div className="field">
                    <label htmlFor="doc-archivo">Archivo (PDF, DOCX o TXT)</label>
                    <input
                      id="doc-archivo"
                      type="file"
                      accept=".pdf,.doc,.docx,.txt"
                      onChange={(e) =>
                        setDocUpload({ ...docUpload, archivo: e.target.files[0] || null })
                      }
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={guardandoCarpeta}>
                    Subir a carpeta privada
                  </button>
                </form>

                <form
                  onSubmit={handleGuardarEvaluacion}
                  style={{ borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}
                >
                  <h3 style={{ fontSize: '1rem', marginBottom: '0.65rem' }}>
                    Evaluación y Asignación de Responsable
                  </h3>

                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div className="field" style={{ flex: 1 }}>
                      <label htmlFor="eval-resp">Evaluador responsable</label>
                      <select
                        id="eval-resp"
                        value={evalForm.responsable_id}
                        onChange={(e) =>
                          setEvalForm({ ...evalForm, responsable_id: e.target.value })
                        }
                      >
                        <option value="">Sin asignar</option>
                        {evaluadores.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.nombre} ({ev.rol})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field" style={{ width: '140px' }}>
                      <label htmlFor="eval-puntaje">Puntaje (0-100)</label>
                      <input
                        id="eval-puntaje"
                        type="number"
                        min="0"
                        max="100"
                        value={evalForm.puntaje}
                        onChange={(e) => setEvalForm({ ...evalForm, puntaje: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="eval-obs">Observaciones psicolaborales</label>
                    <textarea
                      id="eval-obs"
                      rows={3}
                      value={evalForm.observaciones}
                      onChange={(e) =>
                        setEvalForm({ ...evalForm, observaciones: e.target.value })
                      }
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setCarpetaModal(null)}
                    >
                      Cerrar
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={guardandoCarpeta}>
                      Guardar evaluación
                    </button>
                  </div>
                </form>
              </>
            )}

            {esSoloLectura && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" className="btn btn-primary" onClick={() => setCarpetaModal(null)}>
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: AGENDAR / REPROGRAMAR ENTREVISTA ==================== */}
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
            <h2 style={{ marginBottom: '0.25rem' }}>
              {entrevistaExistente ? 'Reprogramar entrevista' : 'Agendar entrevista Meet'}
            </h2>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Candidato: <strong>{modalEntrevista.nombre_candidato}</strong> ·{' '}
              {modalEntrevista.nombre_cargo}
            </p>

            {errorEntrevista && (
              <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
                {errorEntrevista}
              </div>
            )}

            <form onSubmit={handleAgendarOReprogramarEntrevista} className="user-form">
              {!entrevistaExistente && (
                <div className="field">
                  <label htmlFor="ent-email">Correo del candidato (invitación Google Calendar)</label>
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
              )}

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
                <label htmlFor="ent-notas">Notas de la entrevista</label>
                <input
                  id="ent-notas"
                  type="text"
                  value={formEntrevista.notas}
                  onChange={(e) =>
                    setFormEntrevista({ ...formEntrevista, notas: e.target.value })
                  }
                  placeholder="Ej. Entrevista psicolaboral vía Google Meet"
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
                  {agendando
                    ? 'Guardando…'
                    : entrevistaExistente
                    ? 'Confirmar reprogramación'
                    : 'Agendar en Calendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: CREAR / EDITAR OFERTA ==================== */}
      {modalOferta && (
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
          onClick={() => !guardandoOferta && setModalOferta(false)}
        >
          <div
            className="card"
            style={{
              maxWidth: '580px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{ofertaEditandoId ? 'Editar oferta laboral' : 'Nueva oferta laboral'}</h2>

            <form onSubmit={handleGuardarOferta} style={{ marginTop: '1rem' }}>
              <div className="field">
                <label htmlFor="of-cargo">Nombre del cargo</label>
                <input
                  id="of-cargo"
                  type="text"
                  value={formOferta.cargo}
                  onChange={(e) => setFormOferta({ ...formOferta, cargo: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="of-cat">Categoría / Área</label>
                  <select
                    id="of-cat"
                    value={formOferta.categoria}
                    onChange={(e) => setFormOferta({ ...formOferta, categoria: e.target.value })}
                  >
                    {FAMILIAS_CARGO.map((fam) => (
                      <option key={fam} value={fam}>
                        {fam}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="of-mod">Modalidad</label>
                  <select
                    id="of-mod"
                    value={formOferta.modalidad}
                    onChange={(e) => setFormOferta({ ...formOferta, modalidad: e.target.value })}
                  >
                    <option value="Presencial">Presencial</option>
                    <option value="Híbrido">Híbrido</option>
                    <option value="Remoto">Remoto</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div className="field" style={{ flex: 2 }}>
                  <label htmlFor="of-ubi">Ubicación</label>
                  <input
                    id="of-ubi"
                    type="text"
                    value={formOferta.ubicacion}
                    onChange={(e) => setFormOferta({ ...formOferta, ubicacion: e.target.value })}
                    placeholder="Ej. Puerto Montt, Región de Los Lagos"
                    required
                  />
                </div>

                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="of-cupos">Cupos</label>
                  <input
                    id="of-cupos"
                    type="number"
                    min="0"
                    value={formOferta.cupos}
                    onChange={(e) => setFormOferta({ ...formOferta, cupos: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="of-sueldo">Renta referencial</label>
                <input
                  id="of-sueldo"
                  type="text"
                  value={formOferta.sueldo}
                  onChange={(e) => setFormOferta({ ...formOferta, sueldo: e.target.value })}
                  placeholder="Ej. $1.400.000 líquido"
                />
              </div>

              <div className="field">
                <label htmlFor="of-desc">Descripción</label>
                <textarea
                  id="of-desc"
                  rows={2}
                  value={formOferta.descripcion}
                  onChange={(e) => setFormOferta({ ...formOferta, descripcion: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div className="field">
                <label htmlFor="of-func">Funciones principales</label>
                <textarea
                  id="of-func"
                  rows={2}
                  value={formOferta.funciones}
                  onChange={(e) => setFormOferta({ ...formOferta, funciones: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div className="field">
                <label htmlFor="of-req">Requisitos</label>
                <textarea
                  id="of-req"
                  rows={2}
                  value={formOferta.requisitos}
                  onChange={(e) => setFormOferta({ ...formOferta, requisitos: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div className="field">
                <label htmlFor="of-ben">Beneficios</label>
                <input
                  id="of-ben"
                  type="text"
                  value={formOferta.beneficios}
                  onChange={(e) => setFormOferta({ ...formOferta, beneficios: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="of-est">Estado inicial</label>
                <select
                  id="of-est"
                  value={formOferta.estado}
                  onChange={(e) => setFormOferta({ ...formOferta, estado: e.target.value })}
                >
                  <option value="Publicada">Publicada</option>
                  <option value="Borrador">Borrador</option>
                  <option value="Despublicada">Despublicada</option>
                  <option value="Cerrada">Cerrada</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setModalOferta(false)}
                  disabled={guardandoOferta}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={guardandoOferta}>
                  {guardandoOferta ? 'Guardando…' : 'Guardar oferta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}