import { useState } from 'react';
import logoAquaChile from './assets/AquaChile-Colour.png';
import { FAMILIAS_CARGO, MAX_CV_BYTES } from './config';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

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
  nombreCandidato: '',
  emailCandidato: '',
  familiaCargo: '',
  nombreCargo: '',
  cvFile: null,
};

export default function FormularioSolicitud({ onBack, onSubmitSolicitud }) {
  const [formData, setFormData] = useState(estadoInicial);
  const [enviado, setEnviado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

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
        dataToSend.append('cv', formData.cvFile);

        const response = await fetch(`${API_URL}/api/solicitudes`, {
          method: 'POST',
          body: dataToSend,
        });

        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'Error al enviar la solicitud.');
        }

        setEnviado({ codigo: result.codigo });
      }

      setFormData(estadoInicial);
      setFormKey((k) => k + 1);
    } catch (err) {
      setError(err.message || 'No se pudo enviar la solicitud.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="form-page">
      <div className="form-card-wrap">
        {onBack && (
          <button type="button" className="back-link" onClick={onBack}>
            ← Volver al inicio
          </button>
        )}

        {enviado ? (
          <section className="card solicitud-card-form confirmacion" role="status">
            <div className="logo-crop logo-center">
              <img src={logoAquaChile} alt="AquaChile" />
            </div>
            <div className="confirmacion-icono" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </div>
            <h1>¡Solicitud enviada con éxito!</h1>
            <p className="muted center">
              Recibimos tu solicitud y el equipo de Reclutamiento y Selección la revisará.
            </p>
            {enviado.codigo && (
              <p className="codigo-solicitud">
                N.º de solicitud <strong>{enviado.codigo}</strong>
              </p>
            )}
            {aviso && (
              <div className="alert alert-warning" role="alert">
                {aviso}
              </div>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setEnviado(null)}>
              Enviar otra solicitud
            </button>
          </section>
        ) : (
          <section className="card solicitud-card-form">
            <div className="logo-crop logo-center">
              <img src={logoAquaChile} alt="AquaChile" />
            </div>

            <h1>Solicitud de evaluación psicolaboral</h1>
            <p className="muted center">
              Completa los datos del candidato y adjunta su currículum en PDF.
            </p>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} key={formKey} className="form-content">
              <div className="field">
                <label htmlFor="nombreCandidato">Nombre del candidato</label>
                <input
                  id="nombreCandidato"
                  type="text"
                  name="nombreCandidato"
                  value={formData.nombreCandidato}
                  onChange={handleInputChange}
                  placeholder="Nombre y apellido"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="emailCandidato">Correo electrónico del candidato</label>
                <input
                  id="emailCandidato"
                  type="email"
                  name="emailCandidato"
                  value={formData.emailCandidato}
                  onChange={handleInputChange}
                  placeholder="candidato@correo.com"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="familiaCargo">Familia de cargo</label>
                {Array.isArray(FAMILIAS_CARGO) ? (
                  <select
                    id="familiaCargo"
                    name="familiaCargo"
                    value={formData.familiaCargo}
                    onChange={handleInputChange}
                    required
                  >
                    <option value="" disabled>
                      Selecciona una familia de cargo
                    </option>
                    {FAMILIAS_CARGO.map((familia) => (
                      <option key={familia} value={familia}>
                        {familia}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="familiaCargo"
                    type="text"
                    name="familiaCargo"
                    value={formData.familiaCargo}
                    onChange={handleInputChange}
                    placeholder="Familia de cargo"
                    required
                  />
                )}
              </div>

              <div className="field">
                <label htmlFor="nombreCargo">Nombre del cargo</label>
                <input
                  id="nombreCargo"
                  type="text"
                  name="nombreCargo"
                  value={formData.nombreCargo}
                  onChange={handleInputChange}
                  placeholder="Ej. Analista de Selección"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="cvFile">
                  Curriculum Vitae (solo PDF, máx. {MAX_CV_BYTES / 1024 / 1024} MB)
                </label>
                <input
                  id="cvFile"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleFileChange}
                  className="file-input"
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={enviando}>
                {enviando ? 'Enviando…' : 'Enviar solicitud'}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}