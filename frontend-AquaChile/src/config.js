// Configuración central del portal: roles, permisos, familias de cargo y estados.

export const ROLES = {
  ADMIN: 'Administrador',
  RECLUTADOR: 'Reclutador', // analista de reclutamiento: solicita las evaluaciones
  PSICOLOGO: 'Psicólogo', // realiza la evaluación y avanza el estado
};

// Qué puede hacer cada rol.
export const PERMISOS = {
  [ROLES.ADMIN]: { crearUsuarios: true, cambiarEstado: true, verHistorial: true },
  [ROLES.RECLUTADOR]: { crearUsuarios: false, cambiarEstado: false, verHistorial: false },
  [ROLES.PSICOLOGO]: { crearUsuarios: false, cambiarEstado: true, verHistorial: false },
};

export const permisosDe = (rol) =>
  PERMISOS[rol] || { crearUsuarios: false, cambiarEstado: false, verHistorial: false };

// Dirección (hash) de la vista pública del formulario.
export const RUTA_POSTULAR = '#/postular';

// Familias de cargo reales.
export const FAMILIAS_CARGO = [
  'Jefaturas',
  'Operaciones',
  'Administrativos',
  'Profesionales y técnicos',
];

// Estados por los que avanza una solicitud. Toda solicitud nueva entra como "Pendiente".
export const ESTADOS = ['Pendiente', 'En Revisión', 'Aprobado', 'Rechazado'];

// Estados antiguos que se convierten automáticamente.
export const ESTADOS_ANTIGUOS = { 'Informe enviado': 'Aprobado' };

// Currículum: solo PDF. Límite ajustado a 5 MB para tu servidor con Multer.
export const MAX_CV_BYTES = 5 * 1024 * 1024;

// Se mantiene la constante vacía para que App.jsx no arroje error de importación,
// ya que ahora usas tu propio backend (server.js) conectado a Supabase.
export const WEBHOOK_URL = '';