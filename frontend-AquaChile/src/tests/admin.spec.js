import AdminDashboard from '../components/AdminDashboard';
import { render, click, esperar, respuestaJson } from './render';

const solicitudes = [
  { id: 1, nombre_candidato: 'Ana Rojas', familia_cargo: 'Jefaturas', nombre_cargo: 'Jefa de Planta', estado: 'Pendiente', created_at: '2026-10-01T12:00:00Z' },
  { id: 2, nombre_candidato: 'Luis Pino', familia_cargo: 'Operaciones', nombre_cargo: 'Operador', estado: 'Finalizada', created_at: '2026-10-02T12:00:00Z' },
  { id: 3, nombre_candidato: 'Eva Soto', familia_cargo: 'Operaciones', nombre_cargo: 'Operadora', estado: 'Rechazado', created_at: '2026-10-03T12:00:00Z' },
  { id: 4, nombre_candidato: 'Tomás Vega', familia_cargo: 'Administrativos', nombre_cargo: 'Asistente', estado: 'En Revisión', created_at: '2026-10-04T12:00:00Z' },
  { id: 5, nombre_candidato: 'Rita Díaz', familia_cargo: 'Administrativos', nombre_cargo: 'Secretaria', estado: 'Aprobado', created_at: '2026-10-05T12:00:00Z' },
];

describe('AdminDashboard: solicitudes y Kanban', () => {
  let vista;

  beforeEach(async () => {
    spyOn(window, 'fetch').and.callFake(async (url) => {
      if (String(url).includes('/api/solicitudes')) return respuestaJson(solicitudes);
      return respuestaJson([]);
    });
    vista = render(
      <AdminDashboard
        user={{ nombre: 'Admin', email: 'a@aquachile.cl', rol: 'Administrador' }}
        onLogout={() => {}}
      />
    );
    await esperar();
  });

  afterEach(() => vista.limpiar());

  const candidatos = () =>
    [...vista.contenedor.querySelectorAll('tbody .strong')].map((el) => el.textContent);

  const chip = (texto) =>
    [...vista.contenedor.querySelectorAll('.chip')].find((c) => c.textContent.startsWith(texto));

  it('muestra todas las solicitudes al comienzo', () => {
    expect(candidatos().length).toBe(5);
  });

  it('hay un filtro por cada estado Kanban, más "Todos"', () => {
    const textos = [...vista.contenedor.querySelectorAll('.chip')].map((c) => c.textContent);
    expect(textos.length).toBe(5);
    ['Todos', 'Pendiente', 'En proceso', 'Rechazado', 'Finalizada'].forEach((estado) =>
      expect(textos.some((t) => t.startsWith(estado))).toBeTrue()
    );
  });

  it('filtrar por Finalizada incluye las finalizadas y estados heredados equivalentes', () => {
    click(chip('Finalizada'));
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
    expect(tarjetas.some((t) => t.includes('Finalizada') && t.includes('2'))).toBeTrue();
    expect(tarjetas.some((t) => t.includes('Total') && t.includes('5'))).toBeTrue();
  });

  it('permite alternar hacia el Tablero Kanban de 4 columnas', () => {
    const btnKanban = [...vista.contenedor.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Tablero Kanban')
    );
    click(btnKanban);
    expect(vista.contenedor.querySelector('.kanban-board')).not.toBeNull();
  });

  it('permite navegar a la pestaña de Ofertas laborales', async () => {
    const btnOfertas = [...vista.contenedor.querySelectorAll('.nav-item')].find((b) =>
      b.textContent.includes('Ofertas laborales')
    );
    click(btnOfertas);
    await esperar();
    expect(vista.contenedor.textContent).toContain('Gestión de Ofertas Laborales');
  });
});

describe('AdminDashboard: roles y enlace de postulación', () => {
  it('Jefatura inicia en Dashboard Jefatura en solo lectura y sin acceso a Crear usuarios', async () => {
    spyOn(window, 'fetch').and.callFake(async (url) => {
      if (String(url).includes('/api/dashboard/jefatura')) {
        return respuestaJson({
          resumen: { total: 5, enProceso: 2, finalizadas: 2, atrasadas: 1 },
          cargaPorEvaluador: [],
          casosAtrasados: [],
        });
      }
      return respuestaJson([]);
    });

    const vista = render(
      <AdminDashboard
        user={{ nombre: 'Jefe Área', email: 'jefatura@aquachile.cl', rol: 'Jefatura' }}
        onLogout={() => {}}
      />
    );
    await esperar();

    expect(vista.contenedor.textContent).toContain('Dashboard de Jefatura');
    expect(vista.contenedor.textContent).toContain('Solo lectura');
    expect(vista.contenedor.textContent).not.toContain('Crear usuarios');
    vista.limpiar();
  });

  it('el botón copia el enlace público /postular', async () => {
    spyOn(window, 'fetch').and.returnValue(respuestaJson([]));
    const vista = render(
      <AdminDashboard
        user={{ nombre: 'Admin', email: 'a@aquachile.cl', rol: 'Administrador' }}
        onLogout={() => {}}
      />
    );
    await esperar();

    const escribirPortapapeles = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    spyOnProperty(navigator, 'clipboard', 'get').and.returnValue({ writeText: escribirPortapapeles });

    click(vista.contenedor.querySelector('.copiar-enlace'));
    await esperar();

    expect(escribirPortapapeles).toHaveBeenCalledWith(`${window.location.origin}/postular`);
    expect(vista.contenedor.querySelector('.copiar-enlace').textContent).toContain('¡Enlace copiado!');
    vista.limpiar();
  });
});