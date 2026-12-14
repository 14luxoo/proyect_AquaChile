import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import logoAquaChile from './assets/AquaChile-Colour.png';
import { FAMILIAS_CARGO, MAX_CV_BYTES } from './config';
import { API_URL } from './auth';

const leerComoDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });

const esPdfReal = async (file) => {
  const inicio = await file.slice(0, 5).text();
  return inicio === '%PDF-';
};

const estadoInicial = {
  ofertaId: '',
  nombreCandidato: '',
  emailCandidato: '',
  familiaCargo: '',
  nombreCargo: '',
  cvFile: null,
};

export default function FormularioSolicitud({ onBack, onSubmitSolicitud }) {
  const [ofertas, setOfertas] = useState([]);
  const [cargandoOfertas, setCargandoOfertas] = useState(true);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('Todas');
  const [filtroModalidad, setFiltroModalidad] = useState('Todas');
  const [ofertaDetalle, setOfertaDetalle] = useState(null);
  const [ofertaSeleccionada, setOfertaSeleccionada] = useState(null);

  const [formData, setFormData] = useState(estadoInicial);
  const [enviado, setEnviado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const formularioRef = useRef(null);

  useEffect(() => {
    let activo = true;
    const cargarOfertas = async () => {
      try {
        setCargandoOfertas(true);
        const res = await fetch(`${API_URL}/api/ofertas/publicas`);
        const data = await res.json();
        if (activo && res.ok && Array.isArray(data)) {
          setOfertas(data);
        }
      } catch {
        // Si el backend no responde aún, el formulario sigue disponible
      } finally {
        if (activo) setCargandoOfertas(false);
      }
    };
    cargarOfertas();
    return () => {
      activo = false;
    };
  }, []);

  const seleccionarOfertaParaPostular = (oferta) => {
    setOfertaDetalle(null);
    setOfertaSeleccionada(oferta);
    setError('');
    setEnviado(null);
    setFormData((prev) => ({
      ...prev,
      ofertaId: String(oferta.id),
      familiaCargo: oferta.categoria || prev.familiaCargo,
      nombreCargo: oferta.cargo || prev.nombreCargo,
    }));
    formularioRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const limpiarOfertaSeleccionada = () => {
    setOfertaSeleccionada(null);
    setFormData((prev) => ({
      ...prev,
      ofertaId: '',
      familiaCargo: '',
      nombreCargo: '',
    }));
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const rechazarArchivo = (input, mensaje) => {
    setError(mensaje);
    input.value = '';
    setFormData((prev) => ({ ...prev, cvFile: null }));
  };

  const handleFileChange = async (e) => {
    const input = e.target;
    const file = input.files[0] || null;
    setError('');

    if (file) {
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        rechazarArchivo(input, 'El currículum debe ser un archivo PDF (.pdf). No se aceptan archivos Word.');
        return;
      }
      if (file.size > MAX_CV_BYTES) {
        rechazarArchivo(input, `El currículum no puede superar los ${MAX_CV_BYTES / 1024 / 1024} MB.`);
        return;
      }
      if (!(await esPdfReal(file))) {
        rechazarArchivo(input, 'El archivo no es un PDF válido. Expórtalo como PDF desde tu editor.');
        return;
      }
    }

    setFormData((prev) => ({ ...prev, cvFile: file }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviando) return;

    if (!formData.cvFile) {
      setError('Adjunta el currículum en formato PDF.');
      return;
    }

    setError('');
    setAviso('');
    setEnviado(null);
    setEnviando(true);

    try {
      if (onSubmitSolicitud) {
        const cv = {
          nombre: formData.cvFile.name,
          tipo: 'application/pdf',
          data: await leerComoDataUrl(formData.cvFile),
        };

        const resultado = await onSubmitSolicitud({ ...formData, cv });
        if (resultado && !resultado.ok) {
          setError(resultado.error);
          return;
        }

        setAviso(resultado?.aviso || '');
        setEnviado({ codigo: resultado?.codigo });
      } else {
        const dataToSend = new FormData();
        dataToSend.append('nombreCandidato', formData.nombreCandidato);
        dataToSend.append('emailCandidato', formData.emailCandidato);
        dataToSend.append('familiaCargo', formData.familiaCargo);
        dataToSend.append('nombreCargo', formData.nombreCargo);
        if (formData.ofertaId) {
          dataToSend.append('ofertaId', String(formData.ofertaId));
        }
        dataToSend.append('cv', formData.cvFile);

        const response = await fetch(`${API_URL}/api/solicitudes`, {
          method: 'POST',
          body: dataToSend,
        });

        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'Error al enviar la solicitud.');
        }

        setEnviado({ codigo: result.codigo || result.carpeta });
      }

      setOfertaSeleccionada(null);
      setFormData(estadoInicial);
      setFormKey((k) => k + 1);
    } catch (err) {
      setError(err.message || 'No se pudo enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  };

  const categoriasDisponibles = [
    'Todas',
    ...Array.from(new Set(ofertas.map((o) => o.categoria).filter(Boolean))),
  ];

  const ofertasFiltradas = ofertas.filter((o) => {
    const texto = `${o.cargo || ''} ${o.categoria || ''} ${o.ubicacion || ''} ${o.descripcion || ''}`.toLowerCase();
    const okTexto = texto.includes(filtroTexto.trim().toLowerCase());
    const okCat = filtroCategoria === 'Todas' || o.categoria === filtroCategoria;
    const okMod = filtroModalidad === 'Todas' || o.modalidad === filtroModalidad;
    return okTexto && okCat && okMod;
  });

  return (
    <div className="form-page" style={{ flexDirection: 'column', alignItems: 'center', gap: '1.5rem' }}>
      <div style={{ width: '100%', maxWidth: '980px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        {onBack ? (
          <button type="button" className="back-link" onClick={onBack}>
            ← Volver
          </button>
        ) : (
          <span className="muted" style={{ fontSize: '0.9rem' }}>
            Portal de Empleos y Reclutamiento · AquaChile
          </span>
        )}
        <Link
          to="/login"
          style={{
            fontSize: '0.88rem',
            fontWeight: 600,
            color: '#0369a1',
            textDecoration: 'none',
            background: '#e0f2fe',
            padding: '6px 14px',
            borderRadius: '999px',
          }}
        >
          Acceso equipo interno →
        </Link>
      </div>

      {/* VITRINA PÚBLICA DE OFERTAS LABORALES */}
      <section className="card" style={{ width: '100%', maxWidth: '980px', padding: '1.75rem' }}>
        <div className="logo-crop logo-center">
          <img src={logoAquaChile} alt="AquaChile" />
        </div>

        <h1 style={{ textAlign: 'center', marginBottom: '0.35rem' }}>Oportunidades Laborales</h1>
        <p className="muted center" style={{ marginBottom: '1.25rem' }}>
          Explora nuestras vacantes vigentes o envíanos tu postulación directamente.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <input
            type="search"
            placeholder="Buscar cargo, ciudad o palabra clave..."
            value={filtroTexto}
            onChange={(e) => setFiltroTexto(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1' }}
          />
          <select
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1' }}
          >
            {categoriasDisponibles.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Todas' ? 'Todas las áreas' : cat}
              </option>
            ))}
          </select>
          <select
            value={filtroModalidad}
            onChange={(e) => setFiltroModalidad(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1' }}
          >
            <option value="Todas">Todas las modalidades</option>
            <option value="Presencial">Presencial</option>
            <option value="Híbrido">Híbrido</option>
            <option value="Remoto">Remoto</option>
          </select>
        </div>

        {cargandoOfertas ? (
          <p className="muted center">Cargando ofertas publicadas...</p>
        ) : ofertasFiltradas.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1rem', background: '#f8fafc', borderRadius: '10px' }}>
            <p className="muted" style={{ margin: 0 }}>
              No hay ofertas que coincidan con tu búsqueda actual. Puedes postular en el formulario inferior.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            {ofertasFiltradas.map((oferta) => {
              const sinCupos = Number(oferta.cupos) <= 0;
              return (
                <article
                  key={oferta.id}
                  style={{
                    border: ofertaSeleccionada?.id === oferta.id ? '2px solid #0284c7' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '1.1rem',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '3px 9px', borderRadius: '999px' }}>
                        {oferta.categoria}
                      </span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: sinCupos ? '#991b1b' : '#166534', background: sinCupos ? '#fee2e2' : '#dcfce7', padding: '3px 9px', borderRadius: '999px' }}>
                        {sinCupos ? 'Sin cupos' : `${oferta.cupos} cupo(s)`}
                      </span>
                    </div>

                    <h3 style={{ marginTop: '0.6rem', fontSize: '1.1rem' }}>{oferta.cargo}</h3>
                    <p className="muted" style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
                      📍 {oferta.ubicacion} · {oferta.modalidad}
                    </p>
                    {oferta.sueldo && (
                      <p style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', margin: '0.35rem 0 0' }}>
                        💰 {oferta.sueldo}
                      </p>
                    )}
                    <p style={{ fontSize: '0.9rem', color: '#475569', marginTop: '0.5rem', lineHeight: 1.45 }}>
                      {String(oferta.descripcion || '').slice(0, 130)}
                      {String(oferta.descripcion || '').length > 130 ? '…' : ''}
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1, padding: '8px 10px', fontSize: '0.85rem', border: '1px solid #cbd5e1', background: '#f8fafc', borderRadius: '8px', cursor: 'pointer' }}
                      onClick={() => setOfertaDetalle(oferta)}
                    >
                      Ver detalle
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1, padding: '8px 10px', fontSize: '0.85rem' }}
                      disabled={sinCupos}
                      onClick={() => seleccionarOfertaParaPostular(oferta)}
                    >
                      {sinCupos ? 'Cerrada' : 'Postular'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* FORMULARIO DE POSTULACIÓN */}
      <div ref={formularioRef} className="form-card-wrap" style={{ width: '100%', maxWidth: '640px' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <h2 style={{ textAlign: 'center', marginBottom: '0.35rem' }}>Formulario de Postulación</h2>
          <p className="muted center" style={{ marginBottom: '1.25rem' }}>
            Completa tus datos y adjunta tu currículum en formato PDF (máx. 5 MB).
          </p>

          {ofertaSeleccionada && (
            <div
              style={{
                background: '#e0f2fe',
                border: '1px solid #7dd3fc',
                borderRadius: '10px',
                padding: '0.85rem 1rem',
                marginBottom: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <div>
                <small style={{ color: '#0369a1', fontWeight: 700, display: 'block' }}>
                  Postulando a vacante oficial:
                </small>
                <strong>{ofertaSeleccionada.cargo}</strong> · {ofertaSeleccionada.ubicacion}
              </div>
              <button
                type="button"
                onClick={limpiarOfertaSeleccionada}
                style={{
                  background: 'transparent',
                  border: '1px solid #0284c7',
                  color: '#0369a1',
                  borderRadius: '8px',
                  padding: '4px 10px',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                Cambiar
              </button>
            </div>
          )}

          {enviado && (
            <div className="alert alert-success" role="status" style={{ marginBottom: '1.25rem' }}>
              <strong>¡Postulación recibida con éxito!</strong>
              {enviado.codigo && (
                <div style={{ marginTop: '0.35rem' }}>
                  Código de seguimiento: <code>{enviado.codigo}</code>
                </div>
              )}
              {aviso && <div style={{ marginTop: '0.35rem', fontSize: '0.88rem' }}>{aviso}</div>}
            </div>
          )}

          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '1.25rem' }}>
              {error}
            </div>
          )}

          <form key={formKey} onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="nombreCandidato">Nombre completo</label>
              <input
                id="nombreCandidato"
                name="nombreCandidato"
                type="text"
                value={formData.nombreCandidato}
                onChange={handleInputChange}
                placeholder="Ej. Javiera Contreras Muñoz"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="emailCandidato">Correo electrónico de contacto</label>
              <input
                id="emailCandidato"
                name="emailCandidato"
                type="email"
                value={formData.emailCandidato}
                onChange={handleInputChange}
                placeholder="javiera@correo.cl"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="familiaCargo">Área o familia de cargo</label>
              <select
                id="familiaCargo"
                name="familiaCargo"
                value={formData.familiaCargo}
                onChange={handleInputChange}
                disabled={Boolean(ofertaSeleccionada)}
                required
              >
                <option value="">Selecciona un área...</option>
                {FAMILIAS_CARGO.map((fam) => (
                  <option key={fam} value={fam}>
                    {fam}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="nombreCargo">Cargo al que postulas</label>
              <input
                id="nombreCargo"
                name="nombreCargo"
                type="text"
                value={formData.nombreCargo}
                onChange={handleInputChange}
                placeholder="Ej. Jefe de Centro de Cultivo"
                readOnly={Boolean(ofertaSeleccionada)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="cvFile">Currículum Vitae (PDF, máx. 5 MB)</label>
              <input
                id="cvFile"
                name="cvFile"
                type="file"
                accept=".pdf,application/pdf"
                className="file-input"
                onChange={handleFileChange}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={enviando}>
              {enviando ? 'Enviando postulación...' : 'Enviar postulación'}
            </button>
          </form>
        </div>

        <small className="public-footer" style={{ display: 'block', textAlign: 'center', marginTop: '1rem' }}>
          © AquaChile. Todos los derechos reservados.
        </small>
      </div>

      {/* MODAL DE DETALLE DE OFERTA */}
      {ofertaDetalle && (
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
          onClick={() => setOfertaDetalle(null)}
        >
          <div
            className="card"
            style={{ maxWidth: '580px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '1.75rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '4px 10px', borderRadius: '999px' }}>
              {ofertaDetalle.categoria}
            </span>
            <h2 style={{ marginTop: '0.65rem' }}>{ofertaDetalle.cargo}</h2>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              📍 {ofertaDetalle.ubicacion} · {ofertaDetalle.modalidad} · Cupos: {ofertaDetalle.cupos}
              {ofertaDetalle.sueldo ? ` · 💰 ${ofertaDetalle.sueldo}` : ''}
            </p>

            {ofertaDetalle.descripcion && (
              <div style={{ marginBottom: '0.9rem' }}>
                <strong>Descripción del cargo:</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.5 }}>{ofertaDetalle.descripcion}</p>
              </div>
            )}
            {ofertaDetalle.funciones && (
              <div style={{ marginBottom: '0.9rem' }}>
                <strong>Principales funciones:</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.5 }}>{ofertaDetalle.funciones}</p>
              </div>
            )}
            {ofertaDetalle.requisitos && (
              <div style={{ marginBottom: '0.9rem' }}>
                <strong>Requisitos:</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.5 }}>{ofertaDetalle.requisitos}</p>
              </div>
            )}
            {ofertaDetalle.beneficios && (
              <div style={{ marginBottom: '1.25rem' }}>
                <strong>Beneficios:</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.5 }}>{ofertaDetalle.beneficios}</p>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn"
                style={{ border: '1px solid #cbd5e1', background: '#f8fafc', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer' }}
                onClick={() => setOfertaDetalle(null)}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={Number(ofertaDetalle.cupos) <= 0}
                onClick={() => seleccionarOfertaParaPostular(ofertaDetalle)}
              >
                Postular a esta oferta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}