import { AlertTriangle, CheckCircle2, Loader2, Radio, Target } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { fmtDateTime, fmtNumber, fmtPercent } from '../lib/format';
import type { Device } from '../lib/types';
import { Button, ErrorNote } from './ui';

/** Mesmo limite do backend (OFFLINE_AFTER_MINUTES padrão). */
const STALE_MS = 10 * 60_000;
/** Abaixo disso o AJ-SR04M não mede com confiança (zona cega). */
const BLIND_ZONE_CM = 20;

const calibrationKey = (d: Pick<Device, 'top_margin_cm' | 'calibration_pending' | 'calibrated_at'>) =>
  `${d.top_margin_cm}|${d.calibration_pending}|${d.calibrated_at}`;

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  return `há ${Math.floor(s / 3600)} h`;
}

interface Props {
  device: Device;
  /** Distância até o fundo digitada no formulário (pode ainda não estar salva). */
  totalHeightCm?: number;
  /** Chamado quando a calibração muda no servidor (pela primeira leitura ou pelo botão). */
  onCalibrationChange?: (device: Device) => void;
}

/**
 * Leitura crua do sensor em cm, atualizada a cada 5 s, para o instalador conferir a
 * instalação. Também mostra a calibração do nível 100% e permite refazê-la na hora.
 */
export function LiveReading({ device, totalHeightCm, onCalibrationChange }: Props) {
  const latest = usePolling(() => api.latest(device.device_id), 5_000, [device.device_id]);
  const [now, setNow] = useState(Date.now());
  const [calibrating, setCalibrating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  // Avisa o formulário quando a calibração mudar no servidor (ex.: primeira leitura chegou).
  const known = useRef(calibrationKey(device));
  const server = latest.data?.device;
  useEffect(() => {
    if (!server) return;
    const key = calibrationKey(server);
    if (key !== known.current) {
      known.current = key;
      onCalibrationChange?.(server);
    }
  }, [server, onCalibrationChange]);

  const current = server ?? device;
  const reading = latest.data?.reading ?? null;
  const total = totalHeightCm && totalHeightCm > 0 ? totalHeightCm : current.total_height_cm;
  const stale = !!reading && now - Date.parse(reading.timestamp) > STALE_MS;
  const beyondBottom = !!reading && reading.distance_cm >= total;
  const tooClose = !!reading && reading.distance_cm < BLIND_ZONE_CM;
  const canCalibrate = !!reading && !stale && !beyondBottom && reading.distance_cm > 0;

  const calibrate = async () => {
    setCalibrating(true);
    setError(null);
    try {
      const updated = await api.calibrateFull(device.device_id);
      known.current = calibrationKey(updated);
      onCalibrationChange?.(updated);
      await latest.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível calibrar');
    } finally {
      setCalibrating(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 ring-inset">
      <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        <Radio className="size-3.5" /> Leitura do sensor agora
      </div>

      {latest.loading && !latest.data ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Consultando…
        </p>
      ) : !reading ? (
        <div className="mt-3">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Loader2 className="size-4 animate-spin text-sky-600" /> Aguardando a primeira leitura do sensor…
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ligue o ESP32 configurado com o identificador <span className="font-mono">{device.device_id}</span> e a chave
            desta caixa. A leitura aparece aqui sozinha.
          </p>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span data-testid="live-distance" className={`text-4xl font-bold tabular-nums ${beyondBottom ? 'text-rose-600' : 'text-slate-900'}`}>
                {fmtNumber(reading.distance_cm)}
              </span>
              <span className="text-lg font-semibold text-slate-500">cm</span>
            </div>
            <p className="text-xs text-slate-500">
              do sensor até a água · {ago(reading.timestamp, now)} · sinal {reading.signal.quality} ({reading.rssi} dBm)
            </p>
          </div>
          {!current.calibration_pending && !beyondBottom && (
            <div className="text-right">
              <div className="text-2xl font-bold text-sky-700 tabular-nums">{fmtPercent(reading.level_percent)}</div>
              <p className="text-xs text-slate-500">nível com a calibração atual</p>
            </div>
          )}
        </div>
      )}

      {reading && (
        <ul className="mt-3 space-y-1.5 text-xs">
          {stale && <Warn>A última leitura é antiga: o sensor parece desligado ou sem Wi-Fi.</Warn>}
          {beyondBottom && (
            <Warn danger>
              O sensor mediu mais que a distância até o fundo ({fmtNumber(total)} cm). Confira essa medida, se o sensor
              está apontado para a água e se não há obstáculo no caminho.
            </Warn>
          )}
          {tooClose && (
            <Warn>
              Abaixo de {BLIND_ZONE_CM} cm o sensor não mede com confiança (zona cega). Se a caixa estiver cheia, suba o
              sensor alguns centímetros.
            </Warn>
          )}
        </ul>
      )}

      <div className="mt-4 border-t border-slate-200 pt-3 text-sm">
        {current.calibration_pending ? (
          <p className="flex items-start gap-1.5 text-sky-800">
            <Target className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong>Nível 100%:</strong> a próxima leitura do sensor será usada como caixa cheia.
            </span>
          </p>
        ) : (
          <p className="flex items-start gap-1.5 text-slate-700">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <span>
              <strong>Nível 100%</strong> quando o sensor mede {fmtNumber(current.top_margin_cm)} cm
              {current.calibrated_at
                ? ` (leitura de ${fmtDateTime(Date.parse(current.calibrated_at))}).`
                : ' (valor informado manualmente).'}
            </span>
          </p>
        )}

        {reading && (
          <Button variant="secondary" className="mt-3 w-full sm:w-auto" onClick={calibrate} disabled={!canCalibrate || calibrating}>
            {calibrating ? <Loader2 className="size-4 animate-spin" /> : <Target className="size-4" />}
            Caixa cheia agora: usar {fmtNumber(reading.distance_cm)} cm como 100%
          </Button>
        )}
        {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
      </div>
    </div>
  );
}

function Warn({ children, danger }: { children: ReactNode; danger?: boolean }) {
  return (
    <li className={`flex items-start gap-1.5 ${danger ? 'text-rose-700' : 'text-amber-700'}`}>
      <AlertTriangle className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </li>
  );
}
