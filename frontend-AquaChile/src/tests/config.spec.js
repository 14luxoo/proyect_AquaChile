import {
  permisosDe,
  ROLES,
  ESTADOS,
  ESTADOS_ANTIGUOS,
  FAMILIAS_CARGO,
  normalizarEstado,
} from '../config';

describe('config: permisosDe', () => {
  it('el Administrador tiene todos los permisos y no es solo lectura', () => {
    const p = permisosDe(ROLES.ADMIN);
    expect(p.crearUsuarios).toBeTrue();
    expect(p.gestionarOfertas).toBeTrue();
    expect(p.cambiarEstado).toBeTrue();
    expect(p.verHistorial).toBeTrue();
    expect(p.verDashboardJefatura).toBeTrue();
    expect(p.soloLectura).toBeFalse();
  });

  it('el Analista puede gestionar ofertas y candidatos, pero no crear usuarios', () => {
    const p = permisosDe(ROLES.ANALISTA);
    expect(p.gestionarOfertas).toBeTrue();
    expect(p.cambiarEstado).toBeTrue();
    expect(p.verHistorial).toBeTrue();
    expect(p.crearUsuarios).toBeFalse();
  });

  it('el Evaluador puede evaluar y cambiar estados, pero no gestionar ofertas ni usuarios', () => {
    const p = permisosDe(ROLES.EVALUADOR);
    expect(p.evaluarCandidatos).toBeTrue();
    expect(p.cambiarEstado).toBeTrue();
    expect(p.gestionarOfertas).toBeFalse();
    expect(p.crearUsuarios).toBeFalse();
  });

  it('Jefatura tiene acceso de solo lectura al dashboard e historial', () => {
    const p = permisosDe(ROLES.JEFATURA);
    expect(p.soloLectura).toBeTrue();
    expect(p.verDashboardJefatura).toBeTrue();
    expect(p.verHistorial).toBeTrue();
    expect(p.cambiarEstado).toBeFalse();
    expect(p.crearUsuarios).toBeFalse();
  });

  it('un rol desconocido no tiene ningún permiso', () => {
    const p = permisosDe('Hacker');
    expect(p.crearUsuarios).toBeFalse();
    expect(p.cambiarEstado).toBeFalse();
    expect(p.verHistorial).toBeFalse();
  });
});

describe('config: estados Kanban y normalización', () => {
  it('los estados son Pendiente, En proceso, Rechazado y Finalizada, en ese orden', () => {
    expect(ESTADOS).toEqual(['Pendiente', 'En proceso', 'Rechazado', 'Finalizada']);
  });

  it('el primer estado de una solicitud es Pendiente', () => {
    expect(ESTADOS[0]).toBe('Pendiente');
  });

  it('normaliza estados antiguos hacia el flujo Kanban vigente', () => {
    expect(ESTADOS_ANTIGUOS['En Revisión']).toBe('En proceso');
    expect(ESTADOS_ANTIGUOS['Aprobado']).toBe('Finalizada');
    expect(normalizarEstado('En Revisión')).toBe('En proceso');
    expect(normalizarEstado('Aprobado')).toBe('Finalizada');
    expect(normalizarEstado('Informe enviado')).toBe('Finalizada');
  });

  it('hay familias de cargo definidas para el formulario', () => {
    expect(FAMILIAS_CARGO.length).toBeGreaterThan(0);
  });
});