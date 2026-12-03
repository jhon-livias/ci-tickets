import { areaNameError } from './area-name';

describe('area name', () => {
  it('requires a name of at most 80 characters', () => {
    expect(areaNameError('TI')).toMatch(/nombre del área/);
    expect(areaNameError('Tecnologías de la Información')).toBe('');
    expect(areaNameError('A'.repeat(81))).toMatch(/80 caracteres/);
  });
});
