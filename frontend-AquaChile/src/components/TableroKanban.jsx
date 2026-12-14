// Tablero Kanban de solicitudes: una columna por estado.
// Las tarjetas se mueven arrastrándolas o con el selector "Mover a".
// En modo solo lectura (Jefatura) no se puede mover nada.

import { useState } from 'react';
import { ESTADOS, normalizarEstado } from '../config';
import { agruparPorEstado, diasAbierta, estaAtrasada } from '../dashboard/indicadores';

const claseEstado = (estado) =>
  normalizarEstado(estado)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '-');

const claseRecomendacion = (rec) => {
  const r = String(rec || '').toLowerCase();
  if (r === 'avanzar') return 'kb-ia-avanzar';
  if (r === 'descartar') return 'kb-ia-descartar';
  return 'kb-ia-revisar';
};

export default function TableroKanban({
  solicitudes = [],
  estados = ESTADOS,
  soloLectura = false,
  onMover,
  onAbrirCarpeta,
}) {
  const [arrastrando, setArrastrando] = useState(null); // id de la tarjeta en movimiento
  const [columnaDestino, setColumnaDestino] = useState(null);

  const grupos = agruparPorEstado(solicitudes, estados);

  const mover = (id, nuevoEstado) => {
    const tarjeta = solicitudes.find((s) => String(s.id) === String(id));
    if (soloLectura || !tarjeta || normalizarEstado(tarjeta.estado) === nuevoEstado) return;
    onMover?.(tarjeta.id, nuevoEstado);
  };

  const alSoltar = (e, estado) => {
    e.preventDefault();
    const id = e.dataTransfer?.getData('text/plain') || arrastrando;
    setArrastrando(null);
    setColumnaDestino(null);
    if (id) mover(id, estado);
  };

  return (
    <section className="kanban-board kb-tablero" aria-label="Tablero Kanban de solicitudes">
      {estados.map((estado) => {
        const tarjetas = grupos[estado] || [];
        const resaltada = columnaDestino === estado && arrastrando !== null;
        return (
          <div
            key={estado}
            className={`card kb-columna ${resaltada ? 'kb-columna-destino' : ''}`}
            data-testid={`columna-${estado}`}
            onDragOver={(e) => {
              if (soloLectura) return;
              e.preventDefault();
              if (columnaDestino !== estado) setColumnaDestino(estado);
            }}
            onDragLeave={() => setColumnaDestino(null)}
            onDrop={(e) => alSoltar(e, estado)}
          >
            <div className="kb-columna-cabecera">
              <span className={`badge badge-${claseEstado(estado)}`}>{estado}</span>
              <strong aria-label={`${tarjetas.length} solicitudes en ${estado}`}>
                {tarjetas.length}
              </strong>
            </div>

            <div className="kb-tarjetas">
              {tarjetas.length === 0 ? (
                <p className="muted kb-vacia">Sin candidatos</p>
              ) : (
                tarjetas.map((item) => {
                  const atrasada = estaAtrasada(item);
                  return (
                    <article
                      key={item.id}
                      className={`kb-tarjeta ${atrasada ? 'kb-atrasada' : ''} ${
                        String(arrastrando) === String(item.id) ? 'kb-arrastrando' : ''
                      }`}
                      draggable={!soloLectura}
                      onDragStart={(e) => {
                        e.dataTransfer?.setData('text/plain', String(item.id));
                        setArrastrando(item.id);
                      }}
                      onDragEnd={() => {
                        setArrastrando(null);
                        setColumnaDestino(null);
                      }}
                      aria-label={`${item.nombre_candidato}, ${item.nombre_cargo}`}
                    >
                      <strong className="kb-nombre">{item.nombre_candidato}</strong>
                      <small className="muted kb-cargo">
                        {item.nombre_cargo}
                        {item.familia_cargo ? ` · ${item.familia_cargo}` : ''}
                      </small>

                      <div className="kb-etiquetas">
                        <span className="kb-dias">{diasAbierta(item)} d</span>
                        {atrasada && <span className="kb-tag-atrasada">Atrasada</span>}
                        {item.analisis_ia && (
                          <span className={`kb-ia ${claseRecomendacion(item.analisis_ia.recomendacion)}`}>
                            IA: {item.analisis_ia.puntaje}/100
                          </span>
                        )}
                      </div>

                      <div className="kb-acciones">
                        {onAbrirCarpeta && (
                          <button type="button" className="kb-boton" onClick={() => onAbrirCarpeta(item)}>
                            Abrir carpeta
                          </button>
                        )}
                        {!soloLectura && (
                          <select
                            className="kb-mover"
                            aria-label={`Mover ${item.nombre_candidato}`}
                            value={estado}
                            onChange={(e) => mover(item.id, e.target.value)}
                          >
                            {estados.map((est) => (
                              <option key={est} value={est}>
                                → {est}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
