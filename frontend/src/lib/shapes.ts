/**
 * Formatos aproximados de caixa d'água mostrados no cadastro (em cartões numerados).
 * O formato só define como o volume cresce com a altura; a capacidade é informada à parte.
 * Mantenha os ids em sincronia com backend/src/lib/shapes.ts.
 */
export const SHAPES = [
  { id: 'caixa_tradicional', name: 'Caixa tradicional', hint: 'Boca um pouco mais larga que o fundo, com tampa. Polietileno de 500 a 2.000 L.' },
  { id: 'tanque_cilindrico', name: 'Tanque cilíndrico', hint: 'Em pé, mesma largura de cima a baixo, tampa em cúpula. Tanques de 3.000 a 20.000 L.' },
  { id: 'fibra_conica', name: 'Caixa cônica', hint: 'Bem mais larga em cima. Comum em caixas de fibra de vidro.' },
  { id: 'retangular', name: 'Retangular', hint: 'Reservatório de concreto ou caixa retangular.' },
  { id: 'slim', name: 'Slim / modular', hint: 'Alta e estreita, para espaços apertados.' },
  { id: 'cilindro_deitado', name: 'Cilindro deitado', hint: 'Tanque horizontal ou cisterna deitada.' },
  { id: 'base_larga', name: 'Mais larga embaixo', hint: 'Fundo mais largo que a boca, como algumas cisternas.' },
  { id: 'taca', name: 'Tipo taça', hint: 'Elevada, com fundo em cone. Comum em condomínios horizontais.' },
  { id: 'esferica', name: 'Esférica', hint: 'Reservatório em forma de bola.' },
  { id: 'outro', name: 'Outro / não sei', hint: 'Considera o volume proporcional à altura.' },
] as const;

export type ShapeId = (typeof SHAPES)[number]['id'];

export const DEFAULT_SHAPE: ShapeId = 'tanque_cilindrico';

export const shapeName = (id: string | null | undefined) => SHAPES.find((s) => s.id === id)?.name ?? 'Tanque cilíndrico';
