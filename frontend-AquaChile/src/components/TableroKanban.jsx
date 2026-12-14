// Tablero Kanban de solicitudes: una columna por estado.
// Las tarjetas se mueven arrastrándolas o con el selector "Mover a".
// En modo solo lectura (Jefatura) no se puede mover nada.
// Estilos con Tailwind CSS: 1 columna en celular, 2 en tablet y 4 en PC.

import { useState } from 'react';
import { ESTADOS, normalizarEstado } from '../config';
import { agruparPorEstado, diasAbierta, estaAtrasada } from '../dashboard/indicadores';

const claseEstado = (estado) =>
  normalizarEstado(estado)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '-');

// La primera clase identifica la recomendación; las demás le dan color.
const claseRecomendacion = (rec) => {
  const r = String(rec || '').toLowerCase();
  if (r === 'avanzar') return 'kb-ia-avanzar bg-green-100 text-green-800';
  if (r === 'descartar') return 'kb-ia-descartar bg-red-100 text-red-800';
  return 'kb-ia-revisar bg-amber-100 text-amber-800';
};

const ETIQUETA = 'rounded-full px-2 py-0.5 text-xs font-semibold';
const CONTROL =
  'cursor-pointer rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-100';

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
    <section
      className="kb-tablero grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-label="Tablero Kanban de solicitudes"
    >
      {estados.map((estado) => {
        const tarjetas = grupos[estado] || [];
        const resaltada = columnaDestino === estado && arrastrando !== null;
        return (
          <div
            key={estado}
            className={`kb-columna min-h-40 rounded-xl border p-4 transition-colors ${
              resaltada
                ? 'kb-columna-destino border-sky-400 bg-sky-100 ring-2 ring-sky-400'
                : 'border-slate-200 bg-slate-50'
            }`}
            data-testid={`columna-${estado}`}
            onDragOver={(e) => {
              if (soloLectura) return;
              e.preventDefault();
              if (columnaDestino !== estado) setColumnaDestino(estado);
            }}
            onDragLeave={() => setColumnaDestino(null)}
            onDrop={(e) => alSoltar(e, estado)}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className={`badge badge-${claseEstado(estado)}`}>{estado}</span>
              <strong
                className="rounded-full bg-white px-2.5 py-0.5 text-sm text-slate-700 shadow-sm"
                aria-label={`${tarjetas.length} solicitudes en ${estado}`}
              >
                {tarjetas.length}
              </strong>
            </div>

            <div className="flex flex-col gap-3">
              {tarjetas.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-400">Sin candidatos</p>
              ) : (
                tarjetas.map((item) => {
                  const atrasada = estaAtrasada(item);
                  const enMovimiento = String(arrastrando) === String(item.id);
                  return (
                    <article
                      key={item.id}
                      className={`kb-tarjeta rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm transition-opacity ${
                        soloLectura ? '' : 'cursor-grab active:cursor-grabbing'
                      } ${atrasada ? 'kb-atrasada border-l-4 border-l-red-500' : ''} ${
                        enMovimiento ? 'kb-arrastrando opacity-40' : ''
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
                      <strong className="block font-semibold text-aqua-navy">{item.nombre_candidato}</strong>
                      <small className="block text-sm text-slate-500">
                        {item.nombre_cargo}
                        {item.familia_cargo ? ` · ${item.familia_cargo}` : ''}
                      </small>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className={`${ETIQUETA} bg-slate-100 text-slate-600`}>{diasAbierta(item)} d</span>
                        {atrasada && <span className={`${ETIQUETA} bg-red-100 text-red-800`}>Atrasada</span>}
                        {item.analisis_ia && (
                          <span className={`${ETIQUETA} ${claseRecomendacion(item.analisis_ia.recomendacion)}`}>
                            IA: {item.analisis_ia.puntaje}/100
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {onAbrirCarpeta && (
                          <button type="button" className={CONTROL} onClick={() => onAbrirCarpeta(item)}>
                            Abrir carpeta
                          </button>
                        )}
                        {!soloLectura && (
                          <select
                            className={CONTROL}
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
