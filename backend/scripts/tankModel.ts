/**
 * Modelo simples de uma caixa d'água para gerar dados realistas antes do hardware
 * chegar: consumo varia pela hora do dia e a rua só abastece à noite, o que gera
 * o "dente de serra" no gráfico.
 */
import type { TankDimensions } from '../src/lib/level.js';

/** Caixa usada pelo simulador (`npm run simulate`). Criada pelo `npm run seed`. */
export const DEMO_DEVICE = {
  device_id: 'caixa-demo',
  name: 'Superior 1',
  tower: 'Torre A',
  total_height_cm: 205,
  top_margin_cm: 30,
  max_volume_liters: 10000,
  // Chave fixa apenas para desenvolvimento local.
  api_key: 'demo-key-somente-desenvolvimento',
} as const;

/** Consumo médio em litros/minuto de uma torre, por hora do dia (0h–23h). */
const LITERS_PER_MIN_BY_HOUR = [
  1, 0.5, 0.5, 0.5, 1, 4, 12.5, 15, 10, 6, 5, 9, 11, 7.5, 5, 5, 6, 9, 14, 15, 12.5, 7.5, 4, 2,
];

/** Abastecimento disponível das 19h às 6h. */
export const streetSupplyOn = (at: Date) => at.getHours() >= 19 || at.getHours() < 6;

export class TankSimulator {
  liters: number;
  private rssiValue = -60;

  /** `scale` ajusta o consumo (torres maiores/menores) em relação a uma caixa de 10.000 L. */
  constructor(
    private readonly dims: TankDimensions,
    initialPercent = 90,
    private readonly scale = 1,
  ) {
    this.liters = (dims.max_volume_liters * initialPercent) / 100;
  }

  advance(at: Date, minutes: number): void {
    const base = (LITERS_PER_MIN_BY_HOUR[at.getHours()] ?? 5) * this.scale * (this.dims.max_volume_liters / 10_000);
    const used = base * minutes * (0.6 + Math.random() * 0.8);
    const boiaOpen = this.liters < this.dims.max_volume_liters * 0.98;
    const refillPerMin = this.dims.max_volume_liters * 0.006;
    const refill = streetSupplyOn(at) && boiaOpen ? refillPerMin * minutes : 0;
    this.liters = Math.min(Math.max(this.liters - used + refill, 0), this.dims.max_volume_liters);
  }

  /** Distância que o sensor leria (modelo linear), com ruído de ±0,5 cm. */
  distanceCm(): number {
    const usable = this.dims.total_height_cm - this.dims.top_margin_cm;
    const waterCm = (this.liters / this.dims.max_volume_liters) * usable;
    const noise = (Math.random() - 0.5) * 1;
    const d = this.dims.total_height_cm - waterCm + noise;
    return Math.round(Math.max(d, this.dims.top_margin_cm - 1) * 10) / 10;
  }

  /** RSSI em passeio aleatório entre -82 e -45 dBm. */
  rssi(): number {
    this.rssiValue += Math.round((Math.random() - 0.5) * 6);
    this.rssiValue = Math.min(Math.max(this.rssiValue, -82), -45);
    return this.rssiValue;
  }
}
