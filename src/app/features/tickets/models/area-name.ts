export const AREA_NAME_MAX = 80;

export const areaNameError = (name: string): string => {
  const value = name.trim();
  if (value.length < 3) return 'Escribe el nombre del área.';
  if (value.length > AREA_NAME_MAX) return 'El nombre del área admite hasta 80 caracteres.';
  return '';
};
