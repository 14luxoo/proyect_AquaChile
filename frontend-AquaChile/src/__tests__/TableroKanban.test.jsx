// Pruebas del tablero Kanban con React Testing Library + user-event.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TableroKanban from '../components/TableroKanban';

const haceDias = (d) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();

const solicitudes = [
  { id: 1, nombre_candidato: 'Pedro Soto', nombre_cargo: 'Operario', familia_cargo: 'Operaciones', estado: 'Pendiente', created_at: haceDias(12) },
  { id: 2, nombre_candidato: 'Lucía Pérez', nombre_cargo: 'Asistente', estado: 'Pendiente', created_at: haceDias(1), analisis_ia: { puntaje: 82, recomendacion: 'Avanzar' } },
  { id: 3, nombre_candidato: 'Camila Rojas', nombre_cargo: 'Técnico', estado: 'En Revisión', created_at: haceDias(2), analisis_ia: { puntaje: 64, recomendacion: 'Revisar' } },
  { id: 4, nombre_candidato: 'Jorge Muñoz', nombre_cargo: 'Mecánico', estado: 'Rechazado', created_at: haceDias(20), analisis_ia: { puntaje: 35, recomendacion: 'Descartar' } },
  { id: 5, nombre_candidato: 'Rita Díaz', nombre_cargo: 'Jefa de Turno', estado: 'Aprobado', created_at: haceDias(15) },
];

const columna = (estado) => screen.getByTestId(`columna-${estado}`);
const tarjeta = (nombre) => screen.getByRole('article', { name: new RegExp(`^${nombre}`) });

// Simula el objeto dataTransfer del navegador para arrastrar y soltar.
const crearDataTransfer = () => {
  const datos = {};
  return {
    setData: (tipo, valor) => {
      datos[tipo] = valor;
    },
    getData: (tipo) => datos[tipo] || '',
  };
};

describe('TableroKanban', () => {
  it('muestra una columna por estado con su contador', () => {
    render(<TableroKanban solicitudes={solicitudes} />);

    expect(within(columna('Pendiente')).getAllByRole('article')).toHaveLength(2);
    expect(within(columna('En proceso')).getAllByRole('article')).toHaveLength(1);
    expect(within(columna('Rechazado')).getAllByRole('article')).toHaveLength(1);
    // "Aprobado" (estado antiguo) se muestra como Finalizada
    expect(within(columna('Finalizada')).getByText('Rita Díaz')).toBeInTheDocument();
    expect(screen.getByLabelText('2 solicitudes en Pendiente')).toHaveTextContent('2');
  });

  it('muestra "Sin candidatos" en las columnas vacías', () => {
    render(<TableroKanban solicitudes={[solicitudes[0]]} />);
    expect(within(columna('Finalizada')).getByText('Sin candidatos')).toBeInTheDocument();
  });

  it('marca las tarjetas atrasadas y muestra los días abiertos', () => {
    render(<TableroKanban solicitudes={solicitudes} />);

    expect(within(tarjeta('Pedro Soto')).getByText('Atrasada')).toBeInTheDocument();
    expect(within(tarjeta('Pedro Soto')).getByText('12 d')).toBeInTheDocument();
    expect(within(tarjeta('Lucía Pérez')).queryByText('Atrasada')).not.toBeInTheDocument();
    // Una solicitud rechazada no se considera atrasada aunque sea antigua.
    expect(within(tarjeta('Jorge Muñoz')).queryByText('Atrasada')).not.toBeInTheDocument();
  });

  it('colorea el puntaje de la IA según la recomendación', () => {
    render(<TableroKanban solicitudes={solicitudes} />);
    expect(screen.getByText('IA: 82/100')).toHaveClass('kb-ia-avanzar');
    expect(screen.getByText('IA: 64/100')).toHaveClass('kb-ia-revisar');
    expect(screen.getByText('IA: 35/100')).toHaveClass('kb-ia-descartar');
  });

  it('mueve una tarjeta con el selector "Mover"', async () => {
    const user = userEvent.setup();
    const onMover = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onMover={onMover} />);

    await user.selectOptions(screen.getByLabelText('Mover Lucía Pérez'), 'En proceso');
    expect(onMover).toHaveBeenCalledWith(2, 'En proceso');
  });

  it('mueve una tarjeta arrastrándola a otra columna', () => {
    const onMover = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onMover={onMover} />);
    const dataTransfer = crearDataTransfer();

    fireEvent.dragStart(tarjeta('Pedro Soto'), { dataTransfer });
    expect(tarjeta('Pedro Soto')).toHaveClass('kb-arrastrando');

    fireEvent.dragOver(columna('Finalizada'), { dataTransfer });
    expect(columna('Finalizada')).toHaveClass('kb-columna-destino');

    fireEvent.drop(columna('Finalizada'), { dataTransfer });
    expect(onMover).toHaveBeenCalledWith(1, 'Finalizada');
    expect(columna('Finalizada')).not.toHaveClass('kb-columna-destino');
  });

  it('usa la tarjeta en movimiento si el navegador no entrega datos al soltar', () => {
    const onMover = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onMover={onMover} />);

    fireEvent.dragStart(tarjeta('Camila Rojas'), { dataTransfer: crearDataTransfer() });
    fireEvent.drop(columna('Rechazado'), { dataTransfer: crearDataTransfer() });
    expect(onMover).toHaveBeenCalledWith(3, 'Rechazado');
  });

  it('no llama al backend si se suelta en la misma columna', () => {
    const onMover = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onMover={onMover} />);
    const dataTransfer = crearDataTransfer();

    fireEvent.dragStart(tarjeta('Rita Díaz'), { dataTransfer });
    fireEvent.drop(columna('Finalizada'), { dataTransfer });
    expect(onMover).not.toHaveBeenCalled();
  });

  it('ignora un soltar sin tarjeta y limpia el resaltado al salir o terminar', () => {
    const onMover = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onMover={onMover} />);

    fireEvent.drop(columna('Pendiente'), { dataTransfer: crearDataTransfer() });
    expect(onMover).not.toHaveBeenCalled();

    const dataTransfer = crearDataTransfer();
    fireEvent.dragStart(tarjeta('Lucía Pérez'), { dataTransfer });
    fireEvent.dragOver(columna('En proceso'), { dataTransfer });
    fireEvent.dragLeave(columna('En proceso'));
    expect(columna('En proceso')).not.toHaveClass('kb-columna-destino');

    fireEvent.dragEnd(tarjeta('Lucía Pérez'));
    expect(tarjeta('Lucía Pérez')).not.toHaveClass('kb-arrastrando');
  });

  it('abre la carpeta privada de la tarjeta', async () => {
    const user = userEvent.setup();
    const onAbrirCarpeta = vi.fn();
    render(<TableroKanban solicitudes={solicitudes} onAbrirCarpeta={onAbrirCarpeta} />);

    await user.click(within(tarjeta('Camila Rojas')).getByRole('button', { name: 'Abrir carpeta' }));
    expect(onAbrirCarpeta).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
  });

  it('no muestra "Abrir carpeta" si no se entrega la acción', () => {
    render(<TableroKanban solicitudes={solicitudes} />);
    expect(screen.queryByRole('button', { name: 'Abrir carpeta' })).not.toBeInTheDocument();
  });

  describe('en modo solo lectura (Jefatura)', () => {
    it('no permite mover ni arrastrar tarjetas', () => {
      const onMover = vi.fn();
      render(<TableroKanban solicitudes={solicitudes} soloLectura onMover={onMover} />);

      expect(screen.queryAllByRole('combobox')).toHaveLength(0);
      expect(tarjeta('Pedro Soto')).toHaveAttribute('draggable', 'false');

      const dataTransfer = crearDataTransfer();
      dataTransfer.setData('text/plain', '1');
      fireEvent.dragOver(columna('Finalizada'), { dataTransfer });
      fireEvent.drop(columna('Finalizada'), { dataTransfer });

      expect(onMover).not.toHaveBeenCalled();
      expect(columna('Finalizada')).not.toHaveClass('kb-columna-destino');
    });
  });
});
