// Pruebas unitarias de la lógica del Dashboard de Jefatura y del Kanban.
import { describe, it, expect } from 'vitest';
import {
  DIAS_ALERTA,
  diasAbierta,
  estaAtrasada,
  porcentaje,
  normalizarDashboard,
  distribucionPorEtapa,
  agruparPorEstado,
  formatearFecha,
} from '../dashboard/indicadores';
import { ESTADOS } from '../config';

const HOY = new Date('2026-12-14T12:00:00Z');

describe('diasAbierta', () => {
  it('cuenta los días completos desde la creación', () => {
    expect(diasAbierta({ created_at: '2026-12-04T12:00:00Z' }, HOY)).toBe(10);
  });

  it('devuelve 0 si la fecha no existe o es inválida', () => {
    expect(diasAbierta({}, HOY)).toBe(0);
    expect(diasAbierta({ created_at: 'no-es-fecha' }, HOY)).toBe(0);
    expect(diasAbierta(null, HOY)).toBe(0);
  });

  it('nunca devuelve días negativos', () => {
    expect(diasAbierta({ created_at: '2026-12-20T12:00:00Z' }, HOY)).toBe(0);
  });
});

describe('estaAtrasada', () => {
  const reciente = '2026-12-13T12:00:00Z';

  it(`marca como atrasada una solicitud abierta con más de ${DIAS_ALERTA} días`, () => {
    expect(estaAtrasada({ estado: 'Pendiente', created_at: '2026-12-01T12:00:00Z' }, HOY)).toBe(true);
  });

  it('marca como atrasada una solicitud con fecha límite vencida', () => {
    expect(
      estaAtrasada({ estado: 'En proceso', created_at: reciente, fecha_limite: '2026-12-13' }, HOY)
    ).toBe(true);
  });

  it('no marca solicitudes recientes, ni con fecha límite futura o inválida', () => {
    expect(estaAtrasada({ estado: 'Pendiente', created_at: reciente }, HOY)).toBe(false);
    expect(
      estaAtrasada({ estado: 'Pendiente', created_at: reciente, fecha_limite: '2026-12-30' }, HOY)
    ).toBe(false);
    expect(
      estaAtrasada({ estado: 'Pendiente', created_at: reciente, fecha_limite: 'xx' }, HOY)
    ).toBe(false);
  });

  it('nunca marca solicitudes cerradas (Finalizada, Aprobado o Rechazado)', () => {
    const antigua = '2026-11-01T12:00:00Z';
    expect(estaAtrasada({ estado: 'Finalizada', created_at: antigua }, HOY)).toBe(false);
    expect(estaAtrasada({ estado: 'Aprobado', created_at: antigua }, HOY)).toBe(false);
    expect(estaAtrasada({ estado: 'Rechazado', created_at: antigua }, HOY)).toBe(false);
    expect(estaAtrasada(null, HOY)).toBe(false);
  });
});

describe('porcentaje', () => {
  it('calcula el porcentaje redondeado', () => {
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(5, 12)).toBe(42);
  });

  it('devuelve 0 cuando el total es 0', () => {
    expect(porcentaje(4, 0)).toBe(0);
  });
});

describe('normalizarDashboard', () => {
  const respuestaBackend = {
    solo_lectura: true,
    resumen: {
      total_postulaciones: 12,
      pendientes: 4,
      en_proceso: 5,
      finalizadas: 3,
      entrevistas_agendadas: 2,
      ofertas_activas: 4,
      ofertas_cerradas: 1,
      casos_atrasados: 3,
    },
    carga_por_evaluador: [
      { responsable_id: '3', nombre: 'Marco', total: 2, pendientes: 1, en_proceso: 1, finalizadas: 0, atrasados: 0 },
      { responsable_id: '2', nombre: 'Paula', total: 5, pendientes: 1, en_proceso: 3, finalizadas: 1, atrasados: 2 },
    ],
    casos_atrasados: [
      { id: 1, nombre_candidato: 'Ana', nombre_cargo: 'Operaria', estado: 'En Revisión', evaluador: 'Paula', dias_abierta: 7 },
      { id: 2, nombre_candidato: 'Pedro', nombre_cargo: 'Operario', estado: 'Pendiente', evaluador: 'Marco', dias_abierta: 12, fecha_limite: '2026-12-10' },
    ],
  };

  it('lee la respuesta del backend en snake_case', () => {
    const d = normalizarDashboard(respuestaBackend);
    expect(d.soloLectura).toBe(true);
    expect(d.resumen).toEqual({
      total: 12,
      pendientes: 4,
      enProceso: 5,
      finalizadas: 3,
      atrasados: 3,
      entrevistas: 2,
      ofertasActivas: 4,
      ofertasCerradas: 1,
    });
  });

  it('ordena la carga por evaluador de mayor a menor', () => {
    const d = normalizarDashboard(respuestaBackend);
    expect(d.cargaPorEvaluador.map((c) => c.nombre)).toEqual(['Paula', 'Marco']);
    expect(d.cargaPorEvaluador[0]).toMatchObject({ id: '2', enProceso: 3, atrasados: 2 });
  });

  it('ordena los casos atrasados por días y normaliza el estado', () => {
    const d = normalizarDashboard(respuestaBackend);
    expect(d.casosAtrasados.map((c) => c.candidato)).toEqual(['Pedro', 'Ana']);
    expect(d.casosAtrasados[1].estado).toBe('En proceso');
    expect(d.casosAtrasados[0].fechaLimite).toBe('2026-12-10');
    expect(d.casosAtrasados[1].fechaLimite).toBeNull();
  });

  it('acepta también nombres en camelCase', () => {
    const d = normalizarDashboard({
      soloLectura: false,
      resumen: { total: 2, enProceso: 1, atrasadas: 1, ofertasActivas: 3 },
      cargaPorEvaluador: [{ evaluador_id: 9, evaluador: 'Luis', asignados: '2', finalizados: 1 }],
      casosAtrasados: [{ id: 5, diasSinAvance: 6 }],
    });
    expect(d.resumen).toMatchObject({ total: 2, enProceso: 1, atrasados: 1, ofertasActivas: 3 });
    expect(d.cargaPorEvaluador[0]).toMatchObject({ id: '9', nombre: 'Luis', total: 2, finalizadas: 1 });
    expect(d.casosAtrasados[0]).toMatchObject({ candidato: '—', cargo: '—', dias: 6 });
  });

  it('usa valores por defecto cuando faltan datos', () => {
    const d = normalizarDashboard(undefined);
    expect(d.soloLectura).toBe(false);
    expect(d.resumen.total).toBe(0);
    expect(d.cargaPorEvaluador).toEqual([]);
    expect(d.casosAtrasados).toEqual([]);

    const sinNombre = normalizarDashboard({
      resumen: { total_postulaciones: '', pendientes: null },
      carga_por_evaluador: [{ total: 1 }],
      casos_atrasados: [{ id: 1, dias_transcurridos: 4 }],
    });
    expect(sinNombre.resumen.total).toBe(0);
    expect(sinNombre.resumen.atrasados).toBe(1); // se cuenta la lista si no viene el número
    expect(sinNombre.cargaPorEvaluador[0]).toMatchObject({ id: '0', nombre: 'Sin evaluador asignado' });
    expect(sinNombre.casosAtrasados[0]).toMatchObject({ evaluador: 'Sin evaluador asignado', dias: 4 });
  });
});

describe('distribucionPorEtapa', () => {
  it('entrega valor y porcentaje por etapa', () => {
    const etapas = distribucionPorEtapa({ total: 12, pendientes: 4, enProceso: 5, finalizadas: 3 });
    expect(etapas.map((e) => [e.etiqueta, e.valor, e.porcentaje])).toEqual([
      ['Pendiente', 4, 33],
      ['En proceso', 5, 42],
      ['Finalizada / cerrada', 3, 25],
    ]);
  });
});

describe('agruparPorEstado', () => {
  it('agrupa por columna y convierte estados antiguos', () => {
    const grupos = agruparPorEstado(
      [
        { id: 1, estado: 'Pendiente' },
        { id: 2, estado: 'En Revisión' },
        { id: 3, estado: 'Aprobado' },
        { id: 4, estado: 'Rechazado' },
        { id: 5, estado: 'Archivada' }, // estado desconocido: se ignora
        { id: 6 }, // sin estado: Pendiente
      ],
      ESTADOS
    );
    expect(grupos.Pendiente.map((s) => s.id)).toEqual([1, 6]);
    expect(grupos['En proceso'].map((s) => s.id)).toEqual([2]);
    expect(grupos.Finalizada.map((s) => s.id)).toEqual([3]);
    expect(grupos.Rechazado.map((s) => s.id)).toEqual([4]);
  });

  it('acepta una lista vacía o nula', () => {
    expect(agruparPorEstado(null, ESTADOS).Pendiente).toEqual([]);
  });
});

describe('formatearFecha', () => {
  it('formatea como dd-mm-aaaa', () => {
    expect(formatearFecha('2026-12-10')).toBe('10-12-2026');
  });

  it('devuelve "—" si no hay fecha o es inválida', () => {
    expect(formatearFecha(null)).toBe('—');
    expect(formatearFecha('abc')).toBe('—');
  });
});
