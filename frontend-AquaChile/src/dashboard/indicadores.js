// Lógica del Dashboard de Jefatura y del tablero Kanban (sin React).
// Se separa de los componentes para poder probarla y explicarla fácilmente.

import { normalizarEstado } from '../config';

// Una solicitud abierta se considera atrasada si venció su fecha límite
// o si lleva más de DIAS_ALERTA días sin cerrarse (misma regla que el backend).
export const DIAS_ALERTA = 5;
const ESTADOS_CERRADOS = ['Finalizada', 'Rechazado'];
const MS_DIA = 1000 * 60 * 60 * 24;

const numero = (...valores) => {
  for (const v of valores) {
    const n = Number(v);
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(n)) return n;
  }
  return 0;
};

/** Días completos desde que se creó la solicitud (0 si no hay fecha válida). */
export function diasAbierta(solicitud, hoy = new Date()) {
  const creada = new Date(solicitud?.created_at);
  if (Number.isNaN(creada.getTime())) return 0;
  return Math.max(0, Math.floor((hoy - creada) / MS_DIA));
}

/** true si la solicitud sigue abierta y venció su plazo o superó DIAS_ALERTA días. */
export function estaAtrasada(solicitud, hoy = new Date()) {
  if (!solicitud || ESTADOS_CERRADOS.includes(normalizarEstado(solicitud.estado))) return false;
  const limite = solicitud.fecha_limite ? new Date(solicitud.fecha_limite) : null;
  const vencida = limite && !Number.isNaN(limite.getTime()) && hoy > limite;
  return Boolean(vencida) || diasAbierta(solicitud, hoy) > DIAS_ALERTA;
}

/** Porcentaje entero (0–100) de parte sobre total. */
export const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0);

/**
 * Convierte la respuesta de GET /api/dashboard/jefatura en un formato único.
 * El backend responde en snake_case (total_postulaciones, carga_por_evaluador...);
 * se aceptan también nombres en camelCase por compatibilidad.
 */
export function normalizarDashboard(data) {
  const r = data?.resumen || {};
  const carga = data?.carga_por_evaluador || data?.cargaPorEvaluador || [];
  const atrasados = data?.casos_atrasados || data?.casosAtrasados || [];

  const resumen = {
    total: numero(r.total_postulaciones, r.total),
    pendientes: numero(r.pendientes),
    enProceso: numero(r.en_proceso, r.enProceso),
    finalizadas: numero(r.finalizadas),
    atrasados: numero(r.casos_atrasados, r.atrasadas, atrasados.length),
    entrevistas: numero(r.entrevistas_agendadas, r.entrevistas),
    ofertasActivas: numero(r.ofertas_activas, r.ofertasActivas),
    ofertasCerradas: numero(r.ofertas_cerradas, r.ofertasCerradas),
  };

  const cargaPorEvaluador = carga
    .map((c, i) => ({
      id: String(c.responsable_id ?? c.evaluador_id ?? i),
      nombre: c.nombre || c.evaluador || 'Sin evaluador asignado',
      total: numero(c.total, c.asignados),
      pendientes: numero(c.pendientes),
      enProceso: numero(c.en_proceso, c.enProceso),
      finalizadas: numero(c.finalizadas, c.finalizados),
      atrasados: numero(c.atrasados),
    }))
    .sort((a, b) => b.total - a.total);

  const casosAtrasados = atrasados
    .map((c) => ({
      id: c.id,
      candidato: c.nombre_candidato || '—',
      cargo: c.nombre_cargo || '—',
      evaluador: c.evaluador || 'Sin evaluador asignado',
      estado: normalizarEstado(c.estado),
      dias: numero(c.dias_abierta, c.dias_transcurridos, c.diasSinAvance),
      fechaLimite: c.fecha_limite || null,
    }))
    .sort((a, b) => b.dias - a.dias);

  return {
    soloLectura: Boolean(data?.solo_lectura ?? data?.soloLectura),
    resumen,
    cargaPorEvaluador,
    casosAtrasados,
  };
}

/** Datos para el gráfico de distribución por etapa. */
export function distribucionPorEtapa(resumen) {
  const etapas = [
    { clave: 'pendientes', etiqueta: 'Pendiente', valor: resumen.pendientes, color: '#f59e0b' },
    { clave: 'enProceso', etiqueta: 'En proceso', valor: resumen.enProceso, color: '#2563eb' },
    { clave: 'finalizadas', etiqueta: 'Finalizada / cerrada', valor: resumen.finalizadas, color: '#16a34a' },
  ];
  return etapas.map((e) => ({ ...e, porcentaje: porcentaje(e.valor, resumen.total) }));
}

/** Agrupa solicitudes por columna del Kanban (en el orden de `estados`). */
export function agruparPorEstado(solicitudes, estados) {
  const grupos = Object.fromEntries(estados.map((e) => [e, []]));
  for (const s of solicitudes || []) {
    const estado = normalizarEstado(s.estado);
    if (grupos[estado]) grupos[estado].push(s);
  }
  return grupos;
}

/** Formatea una fecha ISO como dd-mm-aaaa (o "—"). */
export function formatearFecha(valor) {
  if (!valor) return '—';
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return '—';
  const dd = String(f.getUTCDate()).padStart(2, '0');
  const mm = String(f.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${f.getUTCFullYear()}`;
}
