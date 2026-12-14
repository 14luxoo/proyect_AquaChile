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

function SvgIcon({ children, size = 15 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const formatearCupos = (cupos) => {
  const n = Number(cupos) || 0;
  if (n <= 0) return 'Sin cupos';
  return n === 1 ? '1 cupo disponible' : `${n} cupos disponibles`;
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
        // El formulario sigue operativo aunque no haya ofertas cargadas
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
      setError('Adjunta tu currículum en formato PDF.');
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

  const inputStyle = {
    width: '100%',
    padding: '10px 13px',
    fontSize: '0.92rem',
    color: '#0f172a',
    background: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    outline: 'none',
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f4f6f9', color: '#0f172a', display: 'flex', flexDirection: 'column' }}>
      {/* BARRA CORPORATIVA SUPERIOR */}
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 30,
        }}
      >
        <div
          style={{
            maxWidth: '1080px',
            margin: '0 auto',
            padding: '0.75rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {onBack && (
              <button type="button" className="back-link" onClick={onBack} style={{ margin: 0 }}>
                Volver
              </button>
            )}
            <div className="logo-crop" style={{ width: '165px', height: '46px' }}>
              <img src={logoAquaChile} alt="AquaChile" />
            </div>
            <span
              style={{
                borderLeft: '1px solid #cbd5e1',
                paddingLeft: '1rem',
                fontSize: '0.88rem',
                fontWeight: 600,
                color: '#475569',
              }}
            >
              Portal de Empleos
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={() => formularioRef.current?.scrollIntoView({ behavior: 'smooth' })}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#334155',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '6px 10px',
              }}
            >
              Postulación general
            </button>
            <Link
              to="/login"
              style={{
                fontSize: '0.86rem',
                fontWeight: 600,
                color: '#0f294a',
                textDecoration: 'none',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                padding: '7px 14px',
                borderRadius: '8px',
              }}
            >
              Acceso interno
            </Link>
          </div>
        </div>
      </header>

      {/* ENCABEZADO DE SECCIÓN */}
      <section
        style={{
          background: '#0f294a',
          color: '#ffffff',
          padding: '2.5rem 1.5rem',
          borderBottom: '1px solid #1e3a5f',
        }}
      >
        <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
          <p
            style={{
              margin: 0,
              fontSize: '0.78rem',
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#93c5fd',
            }}
          >
            Reclutamiento y Selección
          </p>
          <h1
            style={{
              color: '#ffffff',
              fontSize: '1.95rem',
              fontWeight: 700,
              marginTop: '0.4rem',
              letterSpacing: '-0.02em',
            }}
          >
            Oportunidades laborales en AquaChile
          </h1>
          <p style={{ color: '#cbd5e1', marginTop: '0.5rem', maxWidth: '640px', fontSize: '0.96rem', lineHeight: 1.55 }}>
            Revisa las vacantes activas por área y modalidad, o envía tus antecedentes para futuros procesos de selección.
          </p>
        </div>
      </section>

      {/* CONTENIDO PRINCIPAL */}
      <main
        style={{
          maxWidth: '1080px',
          width: '100%',
          margin: '0 auto',
          padding: '2rem 1.5rem 3.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '2.25rem',
          flex: 1,
        }}
      >
        {/* CATÁLOGO DE VACANTES */}
        <section>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '1rem',
            }}
          >
            <h2 style={{ fontSize: '1.25rem', color: '#0f172a' }}>Vacantes vigentes</h2>
            {!cargandoOfertas && (
              <span style={{ fontSize: '0.86rem', color: '#64748b', fontWeight: 500 }}>
                {ofertasFiltradas.length}{' '}
                {ofertasFiltradas.length === 1 ? 'resultado' : 'resultados'}
              </span>
            )}
          </div>

          {/* BARRA DE FILTROS */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '0.9rem',
              display: 'grid',
              gridTemplateColumns: 'minmax(240px, 2fr) minmax(180px, 1fr) minmax(180px, 1fr)',
              gap: '0.75rem',
              marginBottom: '1.25rem',
            }}
          >
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: '11px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                  display: 'flex',
                }}
              >
                <SvgIcon size={16}>
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </SvgIcon>
              </span>
              <input
                type="search"
                placeholder="Buscar por cargo, ciudad o palabra clave"
                value={filtroTexto}
                onChange={(e) => setFiltroTexto(e.target.value)}
                style={{ ...inputStyle, paddingLeft: '36px' }}
              />
            </div>

            <select
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value)}
              style={inputStyle}
              aria-label="Filtrar por área"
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
              style={inputStyle}
              aria-label="Filtrar por modalidad"
            >
              <option value="Todas">Todas las modalidades</option>
              <option value="Presencial">Presencial</option>
              <option value="Híbrido">Híbrido</option>
              <option value="Remoto">Remoto</option>
            </select>
          </div>

          {cargandoOfertas ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '2rem',
                textAlign: 'center',
                color: '#64748b',
              }}
            >
              Cargando ofertas publicadas...
            </div>
          ) : ofertasFiltradas.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '1.75rem',
                textAlign: 'center',
                color: '#475569',
              }}
            >
              No se encontraron vacantes con los filtros seleccionados. Puedes enviar una postulación espontánea en el formulario inferior.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))',
                gap: '1rem',
              }}
            >
              {ofertasFiltradas.map((oferta) => {
                const sinCupos = Number(oferta.cupos) <= 0;
                const activa = ofertaSeleccionada?.id === oferta.id;

                return (
                  <article
                    key={oferta.id}
                    style={{
                      background: '#ffffff',
                      border: activa ? '1.5px solid #0f294a' : '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '1.35rem',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      boxShadow: activa
                        ? '0 4px 14px rgba(15, 41, 74, 0.1)'
                        : '0 1px 2px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                          marginBottom: '0.65rem',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            letterSpacing: '0.03em',
                            textTransform: 'uppercase',
                            color: '#1d4ed8',
                          }}
                        >
                          {oferta.categoria}
                        </span>
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 600,
                            color: sinCupos ? '#991b1b' : '#166534',
                            background: sinCupos ? '#fef2f2' : '#f0fdf4',
                            border: `1px solid ${sinCupos ? '#fecaca' : '#bbf7d0'}`,
                            padding: '2px 8px',
                            borderRadius: '6px',
                          }}
                        >
                          {formatearCupos(oferta.cupos)}
                        </span>
                      </div>

                      <h3 style={{ fontSize: '1.12rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                        {oferta.cargo}
                      </h3>

                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.35rem',
                          marginTop: '0.75rem',
                          fontSize: '0.86rem',
                          color: '#475569',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <SvgIcon>
                            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                            <circle cx="12" cy="10" r="3" />
                          </SvgIcon>
                          <span>
                            {oferta.ubicacion} · {oferta.modalidad}
                          </span>
                        </div>

                        {oferta.sueldo && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#1e293b', fontWeight: 500 }}>
                            <SvgIcon>
                              <rect x="2" y="6" width="20" height="12" rx="2" />
                              <circle cx="12" cy="12" r="2" />
                              <path d="M6 12h.01M18 12h.01" />
                            </SvgIcon>
                            <span>{oferta.sueldo}</span>
                          </div>
                        )}
                      </div>

                      {oferta.descripcion && (
                        <p
                          style={{
                            fontSize: '0.88rem',
                            color: '#64748b',
                            marginTop: '0.75rem',
                            marginBottom: 0,
                            lineHeight: 1.5,
                          }}
                        >
                          {String(oferta.descripcion).slice(0, 145)}
                          {String(oferta.descripcion).length > 145 ? '...' : ''}
                        </p>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: '0.6rem',
                        paddingTop: '0.85rem',
                        borderTop: '1px solid #f1f5f9',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOfertaDetalle(oferta)}
                        style={{
                          flex: 1,
                          padding: '9px 12px',
                          fontSize: '0.86rem',
                          fontWeight: 600,
                          color: '#334155',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '8px',
                          cursor: 'pointer',
                        }}
                      >
                        Ver detalles
                      </button>
                      <button
                        type="button"
                        disabled={sinCupos}
                        onClick={() => seleccionarOfertaParaPostular(oferta)}
                        style={{
                          flex: 1,
                          padding: '9px 12px',
                          fontSize: '0.86rem',
                          fontWeight: 600,
                          color: '#ffffff',
                          background: sinCupos ? '#94a3b8' : '#0f294a',
                          border: 'none',
                          borderRadius: '8px',
                          cursor: sinCupos ? 'not-allowed' : 'pointer',
                        }}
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
        <section
          ref={formularioRef}
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '2rem',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
          }}
        >
          <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '1.3rem', color: '#0f172a' }}>Formulario de postulación</h2>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '0.35rem 0 0' }}>
              Completa tus datos de contacto y adjunta tu currículum actualizado en formato PDF (máximo 5 MB).
            </p>
          </div>

          {ofertaSeleccionada && (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderLeft: '4px solid #0f294a',
                borderRadius: '8px',
                padding: '0.9rem 1rem',
                marginBottom: '1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', color: '#475569' }}>
                  Vacante seleccionada
                </span>
                <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                  {ofertaSeleccionada.cargo} — {ofertaSeleccionada.ubicacion} ({ofertaSeleccionada.modalidad})
                </div>
              </div>
              <button
                type="button"
                onClick={limpiarOfertaSeleccionada}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  borderRadius: '6px',
                  padding: '5px 12px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Quitar selección
              </button>
            </div>
          )}

          {enviado && (
            <div className="alert alert-success" role="status" style={{ marginBottom: '1.25rem' }}>
              <strong>Postulación registrada correctamente.</strong>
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
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '0 1.25rem',
              }}
            >
              <div className="field">
                <label htmlFor="nombreCandidato">Nombre completo</label>
                <input
                  id="nombreCandidato"
                  name="nombreCandidato"
                  type="text"
                  value={formData.nombreCandidato}
                  onChange={handleInputChange}
                  placeholder="Nombre y apellidos"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="emailCandidato">Correo electrónico</label>
                <input
                  id="emailCandidato"
                  name="emailCandidato"
                  type="email"
                  value={formData.emailCandidato}
                  onChange={handleInputChange}
                  placeholder="nombre@correo.cl"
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
                  <option value="">Selecciona un área</option>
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
            </div>

            <div className="field">
              <label htmlFor="cvFile">Currículum Vitae (formato PDF, máximo 5 MB)</label>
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="submit"
                disabled={enviando}
                style={{
                  background: '#0f294a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '11px 24px',
                  fontSize: '0.92rem',
                  fontWeight: 600,
                  cursor: enviando ? 'wait' : 'pointer',
                }}
              >
                {enviando ? 'Enviando postulación...' : 'Enviar postulación'}
              </button>
            </div>
          </form>
        </section>
      </main>

      <footer
        style={{
          borderTop: '1px solid #e2e8f0',
          background: '#ffffff',
          padding: '1.1rem 1.5rem',
          textAlign: 'center',
          fontSize: '0.82rem',
          color: '#64748b',
        }}
      >
        © AquaChile. Portal de Reclutamiento y Selección.
      </footer>

      {/* MODAL DETALLE DE OFERTA */}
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
            style={{
              maxWidth: '600px',
              width: '100%',
              maxHeight: '88vh',
              overflowY: 'auto',
              padding: '1.75rem',
              borderRadius: '12px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
              <div>
                <span
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: '#1d4ed8',
                  }}
                >
                  {ofertaDetalle.categoria}
                </span>
                <h2 style={{ marginTop: '0.35rem', fontSize: '1.35rem' }}>{ofertaDetalle.cargo}</h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar detalle"
                onClick={() => setOfertaDetalle(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                <SvgIcon size={20}>
                  <path d="M18 6 6 18M6 6l12 12" />
                </SvgIcon>
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.75rem 1.25rem',
                padding: '0.85rem 0',
                margin: '0.85rem 0 1.15rem',
                borderTop: '1px solid #e2e8f0',
                borderBottom: '1px solid #e2e8f0',
                fontSize: '0.88rem',
                color: '#334155',
              }}
            >
              <span>
                <strong>Ubicación:</strong> {ofertaDetalle.ubicacion}
              </span>
              <span>
                <strong>Modalidad:</strong> {ofertaDetalle.modalidad}
              </span>
              <span>
                <strong>Disponibilidad:</strong> {formatearCupos(ofertaDetalle.cupos)}
              </span>
              {ofertaDetalle.sueldo && (
                <span>
                  <strong>Renta referencial:</strong> {ofertaDetalle.sueldo}
                </span>
              )}
            </div>

            {ofertaDetalle.descripcion && (
              <div style={{ marginBottom: '1rem' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>Descripción del cargo</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.55, color: '#475569', fontSize: '0.92rem' }}>
                  {ofertaDetalle.descripcion}
                </p>
              </div>
            )}
            {ofertaDetalle.funciones && (
              <div style={{ marginBottom: '1rem' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>Funciones principales</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.55, color: '#475569', fontSize: '0.92rem' }}>
                  {ofertaDetalle.funciones}
                </p>
              </div>
            )}
            {ofertaDetalle.requisitos && (
              <div style={{ marginBottom: '1rem' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>Requisitos</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.55, color: '#475569', fontSize: '0.92rem' }}>
                  {ofertaDetalle.requisitos}
                </p>
              </div>
            )}
            {ofertaDetalle.beneficios && (
              <div style={{ marginBottom: '1.25rem' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>Beneficios</strong>
                <p style={{ marginTop: '0.3rem', lineHeight: 1.55, color: '#475569', fontSize: '0.92rem' }}>
                  {ofertaDetalle.beneficios}
                </p>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1.25rem' }}>
              <button
                type="button"
                onClick={() => setOfertaDetalle(null)}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={Number(ofertaDetalle.cupos) <= 0}
                onClick={() => seleccionarOfertaParaPostular(ofertaDetalle)}
                style={{
                  border: 'none',
                  background: Number(ofertaDetalle.cupos) <= 0 ? '#94a3b8' : '#0f294a',
                  color: '#ffffff',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: Number(ofertaDetalle.cupos) <= 0 ? 'not-allowed' : 'pointer',
                }}
              >
                Postular a esta vacante
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}