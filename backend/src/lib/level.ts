import { shapeFraction } from './shapes.js';

export interface TankDimensions {
  total_height_cm: number;
  top_margin_cm: number;
  max_volume_liters: number;
  /** Formato aproximado (ver lib/shapes.ts). Ausente = cilíndrico (volume proporcional à altura). */
  shape?: string | null;
}

export interface LevelResult {
  water_height_cm: number;
  level_percent: number;
  volume_liters: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const round = (value: number, decimals = 1) => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

/**
 * Distância que pode virar o nível 100% (caixa cheia): precisa estar entre o sensor e o
 * fundo. Uma leitura maior ou igual à distância até o fundo indica medida errada no
 * cadastro ou sensor com problema, e não deve calibrar nada.
 */
export function fullDistanceFor(distanceCm: number, dims: Pick<TankDimensions, 'total_height_cm'>): number | null {
  const d = round(distanceCm);
  return d > 0 && d < dims.total_height_cm ? d : null;
}

/** Altura útil: do fundo da caixa até o nível "cheio" (abaixo da zona morta do sensor). */
export function usableHeightCm(dims: TankDimensions): number {
  return dims.total_height_cm - dims.top_margin_cm;
}

/** Fração do volume útil ocupada por uma lâmina d'água de `waterCm`, conforme o formato. */
export function volumeFraction(waterCm: number, dims: TankDimensions): number {
  const usable = usableHeightCm(dims);
  if (usable <= 0) return 0;
  return shapeFraction(dims.shape, clamp(waterCm, 0, usable) / usable);
}

/**
 * Converte uma altura de lâmina d'água (cm) em percentual e litros.
 * O percentual é do VOLUME (o que interessa ao usuário), não da altura.
 */
export function levelFromWaterHeight(waterHeightCm: number, dims: TankDimensions): LevelResult {
  const usable = usableHeightCm(dims);
  const water = clamp(waterHeightCm, 0, Math.max(usable, 0));
  const ratio = volumeFraction(water, dims);

  return {
    water_height_cm: round(water),
    level_percent: round(ratio * 100),
    volume_liters: round(ratio * dims.max_volume_liters),
  };
}

/** Converte a distância crua do sensor até a água em percentual e litros. */
export function computeLevel(distanceCm: number, dims: TankDimensions): LevelResult {
  return levelFromWaterHeight(dims.total_height_cm - distanceCm, dims);
}

export type SignalQuality = 'excelente' | 'bom' | 'regular' | 'fraco';

/** Classificação do RSSI do Wi-Fi (dBm) em 4 faixas, com "barras" de 1 a 4 para a UI. */
export function signalQuality(rssi: number): { quality: SignalQuality; bars: 1 | 2 | 3 | 4 } {
  if (rssi >= -55) return { quality: 'excelente', bars: 4 };
  if (rssi >= -67) return { quality: 'bom', bars: 3 };
  if (rssi >= -75) return { quality: 'regular', bars: 2 };
  return { quality: 'fraco', bars: 1 };
}
