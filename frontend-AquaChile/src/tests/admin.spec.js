import AdminDashboard from '../components/AdminDashboard';
import { render, click, esperar, respuestaJson } from './render';

const solicitudes = [
  { id: 1, nombre_candidato: 'Ana Rojas', familia_cargo: 'Jefaturas', nombre_cargo: 'Jefa de Planta', estado: 'Pendiente', created_at: '2026-10-01T12:00:00Z' },
  { id: 2, nombre_candidato: 'Luis Pino', familia_cargo: 'Operaciones', nombre_cargo: 'Operador', estado: 'Aprobado', created_at: '2026-10-02T12:00:00Z' },
  { id: 3, nombre_candidato: 'Eva Soto', familia_cargo: 'Operaciones', nombre_cargo: 'Operadora', estado: 'Rechazado', created_at: '2026-10-03T12:00:00Z' },
  { id: 4, nombre_candidato: 'Tomás Vega', familia_cargo: 'Administrativos', nombre_cargo: 'Asistente', estado: 'En Revisión', created_at: '2026-10-04T12:00:00Z' },
  { id: 5, nombre_candidato: 'Rita Díaz', familia_cargo: 'Administrativos', nombre_cargo: 'Secretaria', estado: 'Aprobado', created_at: '2026-10-05T12:00:00Z' },
];

describe('AdminDashboard: solicitudes', () => {
  let vista;

  beforeEach(async () => {
    spyOn(window, 'fetch').and.returnValue(respuestaJson(solicitudes));
    vista = render(<AdminDashboard user={{ nombre: 'Admin', email: 'a@aquachile.cl' }} onLogout={() => {}} />);
    await esperar();
  });

  afterEach(() => vista.limpiar());

  const candidatos = () =>
    [...vista.contenedor.querySelectorAll('tbody td.strong')].map((td) => td.textContent);

  const chip = (texto) =>
    [...vista.contenedor.querySelectorAll('.chip')].find((c) => c.textContent.startsWith(texto));

  it('muestra todas las solicitudes al comienzo', () => {
    expect(candidatos().length).toBe(5);
  });

  it('hay un filtro por cada estado, más "Todos"', () => {
    const textos = [...vista.contenedor.querySelectorAll('.chip')].map((c) => c.textContent);
    expect(textos.length).toBe(5);
    ['Todos', 'Pendiente', 'En Revisión', 'Aprobado', 'Rechazado'].forEach((estado) =>
      expect(textos.some((t) => t.startsWith(estado))).toBeTrue()
    );
  });

  it('filtrar por Aprobado muestra solo las aprobadas', () => {
    click(chip('Aprobado'));
    expect(candidatos()).toEqual(['Luis Pino', 'Rita Díaz']);
  });

  it('filtrar por Rechazado muestra solo las rechazadas y Todos las vuelve a mostrar', () => {
    click(chip('Rechazado'));
    expect(candidatos()).toEqual(['Eva Soto']);
    click(chip('Todos'));
    expect(candidatos().length).toBe(5);
  });

  it('las tarjetas de resumen cuentan cada estado', () => {
    const tarjetas = [...vista.contenedor.querySelectorAll('.stat-card')].map((t) => t.textContent);
    expect(tarjetas.some((t) => t.includes('Aprobado') && t.includes('2'))).toBeTrue();
    expect(tarjetas.some((t) => t.includes('Total') && t.includes('5'))).toBeTrue();
  });
});

describe('AdminDashboard: enlace de postulación', () => {
  let vista;

  beforeEach(async () => {
    spyOn(window, 'fetch').and.returnValue(respuestaJson([]));
    vista = render(<AdminDashboard user={{ nombre: 'Admin', email: 'a@aquachile.cl' }} onLogout={() => {}} />);
    await esperar();
  });

  afterEach(() => vista.limpiar());

  it('el botón copia el enlace público /postular', async () => {
    const escribirPortapapeles = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    spyOnProperty(navigator, 'clipboard', 'get').and.returnValue({ writeText: escribirPortapapeles });

    click(vista.contenedor.querySelector('.copiar-enlace'));
    await esperar();

    expect(escribirPortapapeles).toHaveBeenCalledWith(`${window.location.origin}/postular`);
    expect(vista.contenedor.querySelector('.copiar-enlace').textContent).toContain('¡Enlace copiado!');
  });
});
