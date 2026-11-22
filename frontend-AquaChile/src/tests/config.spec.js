import { permisosDe, ROLES, ESTADOS, ESTADOS_ANTIGUOS, FAMILIAS_CARGO } from '../config';

describe('config: permisosDe', () => {
  it('el Administrador tiene todos los permisos', () => {
    expect(permisosDe(ROLES.ADMIN)).toEqual({
      crearUsuarios: true,
      cambiarEstado: true,
      verHistorial: true,
    });
  });

  it('el Reclutador no puede crear usuarios, cambiar estados ni ver el historial', () => {
    expect(permisosDe(ROLES.RECLUTADOR)).toEqual({
      crearUsuarios: false,
      cambiarEstado: false,
      verHistorial: false,
    });
  });

  it('el Psicólogo solo puede cambiar el estado', () => {
    const p = permisosDe(ROLES.PSICOLOGO);
    expect(p.cambiarEstado).toBeTrue();
    expect(p.crearUsuarios).toBeFalse();
    expect(p.verHistorial).toBeFalse();
  });

  it('un rol desconocido no tiene ningún permiso', () => {
    expect(permisosDe('Hacker')).toEqual({
      crearUsuarios: false,
      cambiarEstado: false,
      verHistorial: false,
    });
  });
});

describe('config: estados y cargos', () => {
  it('los estados son Pendiente, En Revisión, Aprobado y Rechazado, en ese orden', () => {
    expect(ESTADOS).toEqual(['Pendiente', 'En Revisión', 'Aprobado', 'Rechazado']);
  });

  it('el primer estado de una solicitud es Pendiente', () => {
    expect(ESTADOS[0]).toBe('Pendiente');
  });

  it('el estado antiguo "Informe enviado" se convierte en Aprobado', () => {
    expect(ESTADOS_ANTIGUOS['Informe enviado']).toBe('Aprobado');
  });

  it('hay familias de cargo definidas para el formulario', () => {
    expect(FAMILIAS_CARGO.length).toBeGreaterThan(0);
  });
});
