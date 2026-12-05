const int = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });

export const fmtLiters = (v: number) => `${int.format(v)} L`;
export const fmtPercent = (v: number) => `${dec1.format(v)}%`;
export const fmtNumber = (v: number) => dec1.format(v);

export function timeAgo(isoDate: string | null, now = Date.now()): string {
  if (!isoDate) return 'nunca';
  const diffS = Math.round((Date.parse(isoDate) - now) / 1000);
  const abs = Math.abs(diffS);
  if (abs < 45) return 'agora mesmo';
  if (abs < 3600) return rtf.format(Math.round(diffS / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(diffS / 3600), 'hour');
  return rtf.format(Math.round(diffS / 86_400), 'day');
}

export const fmtHour = (ts: number) =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const fmtWeekday = (ts: number) =>
  new Date(ts).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '');

export const fmtDateTime = (ts: number) =>
  new Date(ts).toLocaleString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export interface LevelTone {
  label: string;
  /** Cores da água (topo → fundo). */
  from: string;
  to: string;
  badge: string;
}

export function levelTone(percent: number | null | undefined): LevelTone {
  if (percent == null) {
    return { label: 'Sem leitura', from: '#cbd5e1', to: '#94a3b8', badge: 'bg-slate-100 text-slate-600' };
  }
  if (percent <= 20) {
    return { label: 'Nível crítico', from: '#fb7185', to: '#e11d48', badge: 'bg-rose-50 text-rose-700 ring-rose-200' };
  }
  if (percent <= 40) {
    return { label: 'Nível baixo', from: '#fbbf24', to: '#d97706', badge: 'bg-amber-50 text-amber-700 ring-amber-200' };
  }
  return { label: 'Nível normal', from: '#38bdf8', to: '#0369a1', badge: 'bg-sky-50 text-sky-700 ring-sky-200' };
}

/** Sugere um device_id a partir do nome: "Caixa do Sítio" → "caixa-do-sitio". */
export const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
