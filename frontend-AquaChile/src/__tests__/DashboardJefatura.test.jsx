// Pruebas del Dashboard de Jefatura con React Testing Library + user-event.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DashboardJefatura from '../components/DashboardJefatura';

// Misma forma que responde GET /api/dashboard/jefatura en server.js
const respuesta = {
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
    { responsable_id: '2', nombre: 'Paula Evaluadora', total: 5, pendientes: 1, en_proceso: 3, finalizadas: 1, atrasados: 2 },
    { responsable_id: '3', nombre: 'Marco Evaluador', total: 4, pendientes: 0, en_proceso: 2, finalizadas: 2, atrasados: 0 },
  ],
  casos_atrasados: [
    { id: 11, nombre_candidato: 'Camila Rojas', nombre_cargo: 'Técnico de Smolt', estado: 'En proceso', evaluador: 'Paula Evaluadora', dias_abierta: 9, fecha_limite: '2026-12-10' },
    { id: 12, nombre_candidato: 'Pedro Soto', nombre_cargo: 'Operario', estado: 'Pendiente', evaluador: 'Marco Evaluador', dias_abierta: 12 },
  ],
};

const evaluadores = [
  { id: 2, nombre: 'Paula Evaluadora', rol: 'Evaluador' },
  { id: 3, nombre: 'Marco Evaluador' },
];

// Busca la tarjeta del indicador por su título (solo dentro de las tarjetas KPI,
// porque textos como "En proceso" también aparecen en filtros y gráficos).
const kpi = (titulo) => screen.getByText(titulo, { selector: '.stat-card span' }).closest('.stat-card');

describe('DashboardJefatura', () => {
  it('muestra los indicadores reales que entrega el backend', () => {
    render(<DashboardJefatura data={respuesta} evaluadores={evaluadores} />);

    expect(kpi('Total postulaciones')).toHaveTextContent('12');
    expect(kpi('Pendientes')).toHaveTextContent('4');
    expect(kpi('En proceso')).toHaveTextContent('5');
    expect(kpi('Finalizadas')).toHaveTextContent('3');
    expect(kpi('Casos atrasados')).toHaveTextContent('3');
    expect(kpi('Casos atrasados')).toHaveTextContent('25% del total');
    expect(kpi('Entrevistas agendadas')).toHaveTextContent('2');
    expect(kpi('Ofertas activas')).toHaveTextContent('1 cerradas');
  });

  it('dibuja el gráfico de distribución por etapa', () => {
    render(<DashboardJefatura data={respuesta} />);

    expect(screen.getByRole('img', { name: /Distribución por etapa/ })).toBeInTheDocument();
    expect(screen.getByTestId('barra-pendientes')).toHaveStyle({ width: '33%' });
    expect(screen.getByTestId('barra-enProceso')).toHaveStyle({ width: '42%' });
    expect(screen.getByTestId('barra-finalizadas')).toHaveStyle({ width: '25%' });
  });

  it('muestra la carga por evaluador con sus casos atrasados', () => {
    render(<DashboardJefatura data={respuesta} />);

    const paula = screen.getByRole('img', { name: /^Paula Evaluadora: 5 asignados/ });
    expect(paula).toHaveTextContent('2 atrasados');
    const marco = screen.getByRole('img', { name: /^Marco Evaluador: 4 asignados/ });
    expect(marco).not.toHaveTextContent('atrasados');
  });

  it('lista los casos atrasados, del más antiguo al más reciente', () => {
    render(<DashboardJefatura data={respuesta} />);

    expect(screen.getByRole('heading', { name: 'Casos atrasados (2)' })).toBeInTheDocument();
    const filas = screen.getAllByRole('row');
    expect(within(filas[1]).getByText('Pedro Soto')).toBeInTheDocument();
    expect(filas[1]).toHaveTextContent('12 d');
    expect(within(filas[2]).getByText('Camila Rojas')).toBeInTheDocument();
    expect(filas[2]).toHaveTextContent('10-12-2026');
  });

  it('indica el modo solo lectura y no ofrece acciones que modifiquen datos', () => {
    render(<DashboardJefatura data={respuesta} />);

    expect(screen.getByRole('note')).toHaveTextContent('Modo solo lectura');
    // El único botón es para volver a consultar los indicadores.
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button')).toHaveTextContent('Actualizar indicadores');
  });

  it('también respeta el modo solo lectura indicado por el panel', () => {
    render(<DashboardJefatura data={{ ...respuesta, solo_lectura: false }} soloLectura />);
    expect(screen.getByRole('note')).toBeInTheDocument();
  });

  it('no muestra el aviso de solo lectura a un administrador', () => {
    render(<DashboardJefatura data={{ ...respuesta, solo_lectura: false }} />);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('filtra por evaluador y por estado consultando de nuevo al backend', async () => {
    const user = userEvent.setup();
    const onFiltrar = vi.fn();
    render(<DashboardJefatura data={respuesta} evaluadores={evaluadores} onFiltrar={onFiltrar} />);

    expect(screen.getByRole('option', { name: 'Paula Evaluadora (Evaluador)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Marco Evaluador' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Evaluador'), '2');
    expect(onFiltrar).toHaveBeenLastCalledWith('2', '');

    await user.selectOptions(screen.getByLabelText('Estado'), 'En proceso');
    expect(onFiltrar).toHaveBeenLastCalledWith('2', 'En proceso');

    await user.click(screen.getByRole('button', { name: 'Actualizar indicadores' }));
    expect(onFiltrar).toHaveBeenCalledTimes(3);
    expect(onFiltrar).toHaveBeenLastCalledWith('2', 'En proceso');
  });

  it('no falla si no recibe la función de filtrado', async () => {
    const user = userEvent.setup();
    render(<DashboardJefatura data={respuesta} evaluadores={evaluadores} />);
    await user.selectOptions(screen.getByLabelText('Evaluador'), '3');
    await user.selectOptions(screen.getByLabelText('Estado'), 'Pendiente');
    await user.click(screen.getByRole('button', { name: 'Actualizar indicadores' }));
    expect(screen.getByLabelText('Evaluador')).toHaveValue('3');
  });

  it('muestra un mensaje mientras carga y deshabilita el botón', () => {
    render(<DashboardJefatura data={null} cargando />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando indicadores');
    expect(screen.getByRole('button', { name: 'Actualizar indicadores' })).toBeDisabled();
    expect(screen.queryByText('Total postulaciones')).not.toBeInTheDocument();
  });

  it('muestra el error del backend', () => {
    render(<DashboardJefatura data={null} error="No se pudieron calcular los indicadores." />);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron calcular los indicadores.');
  });

  it('muestra estados vacíos cuando no hay datos', () => {
    render(<DashboardJefatura />);
    expect(screen.getByText('Aún no hay postulaciones para graficar.')).toBeInTheDocument();
    expect(screen.getByText('Sin asignaciones registradas aún.')).toBeInTheDocument();
    expect(screen.getByText(/No hay casos atrasados/)).toBeInTheDocument();
    expect(kpi('Total postulaciones')).toHaveTextContent('0');
  });
});
