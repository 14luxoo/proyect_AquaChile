// Dashboard de Jefatura: indicadores reales, gráficos, carga por evaluador y
// casos atrasados. Es de SOLO LECTURA: no tiene ningún botón que modifique datos.

import { useState } from 'react';
import { ESTADOS } from '../config';
import {
  normalizarDashboard,
  distribucionPorEtapa,
  porcentaje,
  formatearFecha,
} from '../dashboard/indicadores';

const COLORES = { pendientes: '#f59e0b', enProceso: '#2563eb', finalizadas: '#16a34a' };

function Kpi({ titulo, valor, detalle, tono = '' }) {
  return (
    <div className={`stat-card dj-kpi ${tono}`}>
      <span>{titulo}</span>
      <strong>{valor}</strong>
      {detalle && <small className="muted">{detalle}</small>}
    </div>
  );
}

// Gráfico 1: barras horizontales con la distribución por etapa.
function GraficoEtapas({ resumen }) {
  const etapas = distribucionPorEtapa(resumen);
  const descripcion = etapas.map((e) => `${e.etiqueta}: ${e.valor}`).join(', ');
  return (
    <section className="card dj-card" aria-labelledby="dj-etapas">
      <h3 id="dj-etapas">Distribución por etapa</h3>
      {resumen.total === 0 ? (
        <p className="muted">Aún no hay postulaciones para graficar.</p>
      ) : (
        <div className="dj-barras" role="img" aria-label={`Distribución por etapa. ${descripcion}`}>
          {etapas.map((e) => (
            <div className="dj-barra-fila" key={e.clave}>
              <span className="dj-barra-etiqueta">{e.etiqueta}</span>
              <div className="dj-barra-pista">
                <div
                  className="dj-barra"
                  data-testid={`barra-${e.clave}`}
                  style={{ width: `${e.porcentaje}%`, background: e.color }}
                />
              </div>
              <span className="dj-barra-valor">
                {e.valor} <small>({e.porcentaje}%)</small>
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
    <section className="card dj-card" aria-labelledby="dj-carga">
      <h3 id="dj-carga">Carga por evaluador</h3>
      {carga.length === 0 ? (
        <p className="muted">Sin asignaciones registradas aún.</p>
      ) : (
        <>
          <ul className="dj-leyenda" aria-hidden="true">
            <li><i style={{ background: COLORES.pendientes }} /> Pendiente</li>
            <li><i style={{ background: COLORES.enProceso }} /> En proceso</li>
            <li><i style={{ background: COLORES.finalizadas }} /> Finalizada</li>
          </ul>
          <div className="dj-barras">
            {carga.map((c) => (
              <div
                className="dj-barra-fila"
                key={c.id}
                role="img"
                aria-label={`${c.nombre}: ${c.total} asignados, ${c.pendientes} pendientes, ${c.enProceso} en proceso, ${c.finalizadas} finalizados, ${c.atrasados} atrasados`}
              >
                <span className="dj-barra-etiqueta" title={c.nombre}>{c.nombre}</span>
                <div className="dj-barra-pista" style={{ width: `${porcentaje(c.total, maximo)}%` }}>
                  {['pendientes', 'enProceso', 'finalizadas'].map((k) =>
                    c[k] > 0 ? (
                      <div
                        key={k}
                        className="dj-barra dj-segmento"
                        style={{ width: `${porcentaje(c[k], c.total)}%`, background: COLORES[k] }}
                      />
                    ) : null
                  )}
                </div>
                <span className="dj-barra-valor">
                  {c.total}
                  {c.atrasados > 0 && <small className="dj-alerta"> · {c.atrasados} atrasados</small>}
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
    <div className="tab-content dashboard-jefatura">
      <header className="page-header">
        <h1>Dashboard de Jefatura</h1>
        <p className="muted">
          Seguimiento ejecutivo de procesos, carga por evaluador y casos atrasados.
        </p>
        {esSoloLectura && (
          <span className="dj-solo-lectura" role="note">
            🔒 Modo solo lectura: puedes consultar, pero no modificar datos.
          </span>
        )}
      </header>

      <div className="dj-filtros">
        <div className="dj-filtro">
          <label htmlFor="dj-filtro-evaluador">Evaluador</label>
          <select id="dj-filtro-evaluador" value={filtroEvaluador} onChange={(e) => cambiarEvaluador(e.target.value)}>
            <option value="">Todos los evaluadores</option>
            {evaluadores.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.nombre}
                {ev.rol ? ` (${ev.rol})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="dj-filtro">
          <label htmlFor="dj-filtro-estado">Estado</label>
          <select id="dj-filtro-estado" value={filtroEstado} onChange={(e) => cambiarEstado(e.target.value)}>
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
          className="btn btn-primary"
          onClick={() => onFiltrar?.(filtroEvaluador, filtroEstado)}
          disabled={cargando}
        >
          Actualizar indicadores
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {cargando ? (
        <p role="status">Cargando indicadores de jefatura...</p>
      ) : (
        <>
          <div className="stats dj-kpis">
            <Kpi titulo="Total postulaciones" valor={resumen.total} />
            <Kpi titulo="Pendientes" valor={resumen.pendientes} tono="stat-pendiente" />
            <Kpi titulo="En proceso" valor={resumen.enProceso} />
            <Kpi titulo="Finalizadas" valor={resumen.finalizadas} />
            <Kpi
              titulo="Casos atrasados"
              valor={resumen.atrasados}
              detalle={`${porcentaje(resumen.atrasados, resumen.total)}% del total`}
              tono="dj-kpi-alerta"
            />
            <Kpi titulo="Entrevistas agendadas" valor={resumen.entrevistas} />
            <Kpi
              titulo="Ofertas activas"
              valor={resumen.ofertasActivas}
              detalle={`${resumen.ofertasCerradas} cerradas`}
            />
          </div>

          <div className="dj-grid">
            <GraficoEtapas resumen={resumen} />
            <GraficoCarga carga={cargaPorEvaluador} />
          </div>

          <section className="card dj-card" aria-labelledby="dj-atrasados">
            <h3 id="dj-atrasados">Casos atrasados ({casosAtrasados.length})</h3>
            <p className="muted dj-nota">
              Solicitudes abiertas con fecha límite vencida o con más de 5 días sin cerrarse.
            </p>
            {casosAtrasados.length === 0 ? (
              <p className="muted">No hay casos atrasados. 🎉</p>
            ) : (
              <div className="table-wrap">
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
                        <td className="dj-dias">{caso.dias} d</td>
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
