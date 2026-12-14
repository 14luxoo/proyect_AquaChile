// Dashboard de Jefatura: indicadores reales, gráficos, carga por evaluador y
// casos atrasados. Es de SOLO LECTURA: no tiene ningún botón que modifique datos.
// Estilos con Tailwind CSS (tema AquaChile en src/tailwind.css), adaptable a celular, tablet y PC.

import { useState } from 'react';
import { ESTADOS } from '../config';
import {
  normalizarDashboard,
  distribucionPorEtapa,
  porcentaje,
  formatearFecha,
} from '../dashboard/indicadores';

const COLORES = { pendientes: '#f59e0b', enProceso: '#2563eb', finalizadas: '#16a34a' };

const TARJETA = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm';
const FILA_BARRA =
  'grid grid-cols-[110px_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[150px_1fr_auto]';
const SELECT =
  'min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-aqua-teal focus:outline-none focus:ring-2 focus:ring-aqua-teal/30';

function Kpi({ titulo, valor, detalle, tono = 'normal' }) {
  const acento =
    tono === 'alerta' ? 'border-t-red-500' : tono === 'pendiente' ? 'border-t-amber-400' : 'border-t-aqua-navy';
  return (
    <div className={`dj-kpi rounded-xl border border-slate-200 border-t-4 ${acento} bg-white p-4 shadow-sm`}>
      <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{titulo}</span>
      <strong className={`mt-2 block text-3xl font-bold ${tono === 'alerta' ? 'text-red-700' : 'text-aqua-navy'}`}>
        {valor}
      </strong>
      {detalle && <small className="mt-1 block text-xs text-slate-500">{detalle}</small>}
    </div>
  );
}

// Gráfico 1: barras horizontales con la distribución por etapa.
function GraficoEtapas({ resumen }) {
  const etapas = distribucionPorEtapa(resumen);
  const descripcion = etapas.map((e) => `${e.etiqueta}: ${e.valor}`).join(', ');
  return (
    <section className={TARJETA} aria-labelledby="dj-etapas">
      <h3 id="dj-etapas" className="mb-4 text-lg">Distribución por etapa</h3>
      {resumen.total === 0 ? (
        <p className="text-sm text-slate-500">Aún no hay postulaciones para graficar.</p>
      ) : (
        <div className="flex flex-col gap-3" role="img" aria-label={`Distribución por etapa. ${descripcion}`}>
          {etapas.map((e) => (
            <div className={FILA_BARRA} key={e.clave}>
              <span className="truncate text-slate-700">{e.etiqueta}</span>
              <div className="flex h-3.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full transition-[width] duration-500"
                  data-testid={`barra-${e.clave}`}
                  style={{ width: `${e.porcentaje}%`, background: e.color }}
                />
              </div>
              <span className="whitespace-nowrap font-bold text-slate-900">
                {e.valor} <small className="font-normal text-slate-500">({e.porcentaje}%)</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// Gráfico 2: barras apiladas con la carga de cada evaluador.
function GraficoCarga({ carga }) {
  const maximo = Math.max(1, ...carga.map((c) => c.total));
  return (
    <section className={TARJETA} aria-labelledby="dj-carga">
      <h3 id="dj-carga" className="mb-4 text-lg">Carga por evaluador</h3>
      {carga.length === 0 ? (
        <p className="text-sm text-slate-500">Sin asignaciones registradas aún.</p>
      ) : (
        <>
          <ul className="mb-4 flex list-none flex-wrap gap-4 p-0 text-xs text-slate-600" aria-hidden="true">
            <li><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COLORES.pendientes }} /> Pendiente</li>
            <li><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COLORES.enProceso }} /> En proceso</li>
            <li><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COLORES.finalizadas }} /> Finalizada</li>
          </ul>
          <div className="flex flex-col gap-3">
            {carga.map((c) => (
              <div
                className={FILA_BARRA}
                key={c.id}
                role="img"
                aria-label={`${c.nombre}: ${c.total} asignados, ${c.pendientes} pendientes, ${c.enProceso} en proceso, ${c.finalizadas} finalizados, ${c.atrasados} atrasados`}
              >
                <span className="truncate text-slate-700" title={c.nombre}>{c.nombre}</span>
                <div
                  className="flex h-3.5 min-w-1.5 overflow-hidden rounded-full bg-slate-100"
                  style={{ width: `${porcentaje(c.total, maximo)}%` }}
                >
                  {['pendientes', 'enProceso', 'finalizadas'].map((k) =>
                    c[k] > 0 ? (
                      <div
                        key={k}
                        className="h-full"
                        style={{ width: `${porcentaje(c[k], c.total)}%`, background: COLORES[k] }}
                      />
                    ) : null
                  )}
                </div>
                <span className="whitespace-nowrap font-bold text-slate-900">
                  {c.total}
                  {c.atrasados > 0 && <small className="font-semibold text-red-700"> · {c.atrasados} atrasados</small>}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default function DashboardJefatura({
  data,
  cargando = false,
  error = '',
  evaluadores = [],
  soloLectura = false,
  onFiltrar,
}) {
  const [filtroEvaluador, setFiltroEvaluador] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');

  const { resumen, cargaPorEvaluador, casosAtrasados, soloLectura: soloLecturaApi } =
    normalizarDashboard(data);
  const esSoloLectura = soloLectura || soloLecturaApi;

  const cambiarEvaluador = (valor) => {
    setFiltroEvaluador(valor);
    onFiltrar?.(valor, filtroEstado);
  };
  const cambiarEstado = (valor) => {
    setFiltroEstado(valor);
    onFiltrar?.(filtroEvaluador, valor);
  };

  return (
    <div className="tab-content dashboard-jefatura flex flex-col gap-6">
      <header className="page-header">
        <h1>Dashboard de Jefatura</h1>
        <p className="muted">Seguimiento ejecutivo de procesos, carga por evaluador y casos atrasados.</p>
        {esSoloLectura && (
          <span
            className="mt-2 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-sm font-semibold text-indigo-800"
            role="note"
          >
            🔒 Modo solo lectura: puedes consultar, pero no modificar datos.
          </span>
        )}
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="flex flex-col gap-1">
          <label htmlFor="dj-filtro-evaluador" className="text-xs font-medium text-slate-600">Evaluador</label>
          <select
            id="dj-filtro-evaluador"
            className={SELECT}
            value={filtroEvaluador}
            onChange={(e) => cambiarEvaluador(e.target.value)}
          >
            <option value="">Todos los evaluadores</option>
            {evaluadores.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.nombre}
                {ev.rol ? ` (${ev.rol})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="dj-filtro-estado" className="text-xs font-medium text-slate-600">Estado</label>
          <select
            id="dj-filtro-estado"
            className={SELECT}
            value={filtroEstado}
            onChange={(e) => cambiarEstado(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {ESTADOS.map((est) => (
              <option key={est} value={est}>
                {est}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="rounded-lg bg-aqua-navy px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-aqua-teal disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => onFiltrar?.(filtroEvaluador, filtroEstado)}
          disabled={cargando}
        >
          Actualizar indicadores
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}

      {cargando ? (
        <p role="status" className="text-slate-500">Cargando indicadores de jefatura...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
            <Kpi titulo="Total postulaciones" valor={resumen.total} />
            <Kpi titulo="Pendientes" valor={resumen.pendientes} tono="pendiente" />
            <Kpi titulo="En proceso" valor={resumen.enProceso} />
            <Kpi titulo="Finalizadas" valor={resumen.finalizadas} />
            <Kpi
              titulo="Casos atrasados"
              valor={resumen.atrasados}
              detalle={`${porcentaje(resumen.atrasados, resumen.total)}% del total`}
              tono="alerta"
            />
            <Kpi titulo="Entrevistas agendadas" valor={resumen.entrevistas} />
            <Kpi
              titulo="Ofertas activas"
              valor={resumen.ofertasActivas}
              detalle={`${resumen.ofertasCerradas} cerradas`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GraficoEtapas resumen={resumen} />
            <GraficoCarga carga={cargaPorEvaluador} />
          </div>

          <section className={TARJETA} aria-labelledby="dj-atrasados">
            <h3 id="dj-atrasados" className="text-lg">Casos atrasados ({casosAtrasados.length})</h3>
            <p className="mb-3 mt-1 text-sm text-slate-500">
              Solicitudes abiertas con fecha límite vencida o con más de 5 días sin cerrarse.
            </p>
            {casosAtrasados.length === 0 ? (
              <p className="text-sm text-slate-500">No hay casos atrasados. 🎉</p>
            ) : (
              <div className="table-wrap overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Candidato</th>
                      <th>Cargo</th>
                      <th>Evaluador</th>
                      <th>Estado</th>
                      <th>Días abierta</th>
                      <th>Fecha límite</th>
                    </tr>
                  </thead>
                  <tbody>
                    {casosAtrasados.map((caso) => (
                      <tr key={caso.id}>
                        <td className="strong">{caso.candidato}</td>
                        <td>{caso.cargo}</td>
                        <td>{caso.evaluador}</td>
                        <td>{caso.estado}</td>
                        <td className="font-bold text-red-700">{caso.dias} d</td>
                        <td>{formatearFecha(caso.fechaLimite)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
