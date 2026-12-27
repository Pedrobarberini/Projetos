// Estatura opcional em centímetros. O valor nulo remove a preferência.
export const minHeight = 90;
export const maxHeight = 240;
export const validHeight = (cm) =>
  Number.isInteger(cm) && cm >= minHeight && cm <= maxHeight;
