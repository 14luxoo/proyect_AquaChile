// Configuración central del portal AquaChile: roles, permisos, estados Kanban y archivos.

export const ROLES = {
  ADMIN: 'Administrador',
  ANALISTA: 'Analista',
  EVALUADOR: 'Evaluador',
  JEFATURA: 'Jefatura',
  // Alias heredados por compatibilidad con registros o pruebas previas
  RRHH: 'RRHH',
  RECLUTADOR: 'Reclutador',
  PSICOLOGO: 'Psicólogo',
};

const SIN_PERMISOS = {
  crearUsuarios: false,
  gestionarOfertas: false,
  evaluarCandidatos: false,
  cambiarEstado: false,
  agendarEntrevistas: false,
  subirDocumentos: false,
  verHistorial: false,
  verDashboardJefatura: false,
  soloLectura: false,
};

export const PERMISOS = {
  [ROLES.ADMIN]: {
    crearUsuarios: true,
    gestionarOfertas: true,
    evaluarCandidatos: true,
    cambiarEstado: true,
    agendarEntrevistas: true,
    subirDocumentos: true,
    verHistorial: true,
    verDashboardJefatura: true,
    soloLectura: false,
  },
  [ROLES.ANALISTA]: {
    ...SIN_PERMISOS,
    gestionarOfertas: true,
    evaluarCandidatos: true,
    cambiarEstado: true,
    agendarEntrevistas: true,
    subirDocumentos: true,
    verHistorial: true,
  },
  [ROLES.RRHH]: {
    ...SIN_PERMISOS,
    gestionarOfertas: true,
    evaluarCandidatos: true,
    cambiarEstado: true,
    agendarEntrevistas: true,
    subirDocumentos: true,
    verHistorial: true,
  },
  [ROLES.EVALUADOR]: {
    ...SIN_PERMISOS,
    evaluarCandidatos: true,
    cambiarEstado: true,
    agendarEntrevistas: true,
    subirDocumentos: true,
  },
  [ROLES.PSICOLOGO]: {
    ...SIN_PERMISOS,
    evaluarCandidatos: true,
    cambiarEstado: true,
    agendarEntrevistas: true,
    subirDocumentos: true,
  },
  [ROLES.JEFATURA]: {
    ...SIN_PERMISOS,
    verHistorial: true,
    verDashboardJefatura: true,
    soloLectura: true,
  },
  [ROLES.RECLUTADOR]: { ...SIN_PERMISOS },
};

export const permisosDe = (rol) => PERMISOS[rol] || { ...SIN_PERMISOS };

export const RUTA_POSTULAR = '#/postular';

export const FAMILIAS_CARGO = [
  'Operaciones y Cultivo',
  'Planta de Procesos',
  'Mantenimiento y Logística',
  'Calidad y Medio Ambiente',
  'Administración y Finanzas',
  'Jefaturas',
  'Operaciones',
  'Administrativos',
  'Profesionales y técnicos',
];

// Estados oficiales del flujo Kanban en server.js
export const ESTADOS = ['Pendiente', 'En proceso', 'Rechazado', 'Finalizada'];

// Mapeo de estados antiguos hacia el flujo Kanban vigente
export const ESTADOS_ANTIGUOS = {
  'En Revisión': 'En proceso',
  'En Revision': 'En proceso',
  Aprobado: 'Finalizada',
  'Informe enviado': 'Finalizada',
};

export const normalizarEstado = (estado) => {
  if (!estado) return 'Pendiente';
  return ESTADOS_ANTIGUOS[estado] || estado;
};

// Currículum: PDF o DOCX hasta 5 MB (alineado con Multer en server.js)
export const MAX_CV_BYTES = 5 * 1024 * 1024;
export const WEBHOOK_URL = '';