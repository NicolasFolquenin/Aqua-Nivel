/**
 * Formatos aproximados de caixa d'água. O formato só define COMO o volume cresce
 * com a altura da água; a capacidade em litros vem do cadastro. Assim não é preciso
 * saber medidas exatas do fabricante.
 *
 * Cada função recebe x = altura da água / altura útil (0..1) e devolve a fração
 * do volume útil ocupada (0..1). Mantenha os ids em sincronia com frontend/src/lib/shapes.ts.
 */

/** Tronco de cone: raio relativo vai de `k` (fundo) a 1 (topo). k < 1 = mais larga em cima. */
const frustum = (k: number) => {
  const v = (x: number) => (Math.abs(1 - k) < 1e-9 ? x : ((k + (1 - k) * x) ** 3 - k ** 3) / (3 * (1 - k)));
  return (x: number) => v(x) / v(1);
};

/** Cilindro deitado: área do segmento circular até a altura x (diâmetro = 1). */
const horizontalCylinder = (x: number) => {
  const R = 0.5;
  const h = x;
  const area = R * R * Math.acos((R - h) / R) - (R - h) * Math.sqrt(Math.max(2 * R * h - h * h, 0));
  return area / (Math.PI * R * R);
};

/** Tipo taça: fundo cônico ocupando a fração `c` da altura, cilindro acima. */
const coneBottom = (c: number) => (x: number) => {
  const total = c / 3 + (1 - c);
  const v = x < c ? x ** 3 / (3 * c * c) : c / 3 + (x - c);
  return v / total;
};

/** Esfera: V(x)/V(1) = 3x² − 2x³. */
const sphere = (x: number) => 3 * x * x - 2 * x ** 3;

const linear = (x: number) => x;

export const SHAPES = {
  caixa_tradicional: frustum(0.87),
  tanque_cilindrico: linear,
  fibra_conica: frustum(0.7),
  retangular: linear,
  slim: linear,
  cilindro_deitado: horizontalCylinder,
  base_larga: frustum(1.2),
  taca: coneBottom(0.3),
  esferica: sphere,
  outro: linear,
} satisfies Record<string, (x: number) => number>;

export type ShapeId = keyof typeof SHAPES;
export const SHAPE_IDS = Object.keys(SHAPES) as [ShapeId, ...ShapeId[]];
export const DEFAULT_SHAPE: ShapeId = 'tanque_cilindrico';

export function shapeFraction(shape: string | null | undefined, x: number): number {
  const fn = SHAPES[(shape ?? DEFAULT_SHAPE) as ShapeId] ?? linear;
  const clamped = Math.min(Math.max(x, 0), 1);
  return Math.min(Math.max(fn(clamped), 0), 1);
}
