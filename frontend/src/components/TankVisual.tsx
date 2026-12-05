import { useId } from 'react';
import { fmtNumber, levelTone } from '../lib/format';

/*
 * Caixa d'água no formato clássico de polietileno: aro largo na boca, corpo
 * levemente afunilado para baixo e frisos horizontais de reforço. Tudo em SVG.
 * O viewBox reserva espaço à direita para a régua de escala.
 */

// Geometria do corpo (unidades do viewBox)
const TOP_Y = 24; // logo abaixo do aro
const BOTTOM_Y = 190;
const TOP_LEFT = 20;
const TOP_RIGHT = 180;
const BOTTOM_LEFT = 34;
const BOTTOM_RIGHT = 166;
const CORNER = 10;

/** Linha d'água com a caixa 100% cheia (um pouco abaixo da boca). */
const FULL_Y = 36;

const BODY = [
  `M${TOP_LEFT} ${TOP_Y}`,
  `L${BOTTOM_LEFT - 1} ${BOTTOM_Y - CORNER}`,
  `Q${BOTTOM_LEFT} ${BOTTOM_Y} ${BOTTOM_LEFT + CORNER} ${BOTTOM_Y}`,
  `L${BOTTOM_RIGHT - CORNER} ${BOTTOM_Y}`,
  `Q${BOTTOM_RIGHT} ${BOTTOM_Y} ${BOTTOM_RIGHT + 1} ${BOTTOM_Y - CORNER}`,
  `L${TOP_RIGHT} ${TOP_Y}`,
  'Z',
].join(' ');

const t = (y: number) => (y - TOP_Y) / (BOTTOM_Y - TOP_Y);
const leftEdgeAt = (y: number) => TOP_LEFT + t(y) * (BOTTOM_LEFT - TOP_LEFT);
const rightEdgeAt = (y: number) => TOP_RIGHT - t(y) * (TOP_RIGHT - BOTTOM_RIGHT);

const levelToY = (pct: number) => BOTTOM_Y - (pct / 100) * (BOTTOM_Y - FULL_Y);

/** Frisos de reforço. */
const RIBS = Array.from({ length: 9 }, (_, i) => 44 + i * 17);

/** Onda com período de 50 unidades; 400 de largura para deslizar 200 sem emenda. */
const WAVE = (() => {
  let d = 'M0 6';
  for (let x = 0; x < 400; x += 50) d += ` Q${x + 12.5} 0 ${x + 25} 6 T${x + 50} 6`;
  return `${d} V40 H0 Z`;
})();

const SHELL_STROKE = '#0284c7';

/** `compact`: versão pequena para os cartões da visão geral (sem régua, texto menor). */
export function TankVisual({ level, compact = false }: { level: number | null; compact?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `${name}-${uid}`;

  const tone = levelTone(level);
  const pct = level == null ? 0 : Math.min(Math.max(level, 0), 100);
  const waterY = levelToY(pct);
  const showWave = pct > 0.5 && pct < 99.5;
  const textOnWater = pct >= 56;

  return (
    <div
      className={`relative mx-auto w-full ${compact ? 'max-w-[150px]' : 'max-w-[290px]'}`}
      role="img"
      aria-label={level == null ? 'Sem leitura de nível' : `Nível da caixa: ${fmtNumber(pct)}%`}
    >
      <svg viewBox={compact ? '4 4 192 200' : '-24 0 248 204'} className="block w-full" aria-hidden>
        <defs>
          <clipPath id={id('body')}>
            <path d={BODY} />
          </clipPath>
          {/* Plástico da parte vazia, levemente translúcido */}
          <linearGradient id={id('shell')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#bae6fd" />
            <stop offset="0.3" stopColor="#f0f9ff" />
            <stop offset="1" stopColor="#bae6fd" />
          </linearGradient>
          <linearGradient id={id('water')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={tone.from} />
            <stop offset="1" stopColor={tone.to} />
          </linearGradient>
          {/* Sombreamento cilíndrico */}
          <linearGradient id={id('volume')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.2" />
            <stop offset="0.28" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.24" />
          </linearGradient>
          <linearGradient id={id('rim')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#0369a1" />
          </linearGradient>
        </defs>

        {/* Sombra no chão */}
        <ellipse cx="100" cy="196" rx="74" ry="5" fill="#0f172a" opacity="0.08" />

        <g clipPath={`url(#${id('body')})`}>
          <rect x="0" y="0" width="200" height="204" fill={`url(#${id('shell')})`} />

          {/* Água: o grupo inteiro desliza na vertical, com transição suave */}
          <g
            style={{
              transform: `translateY(${waterY}px)`,
              transition: 'transform 1.6s cubic-bezier(.22,1,.36,1)',
            }}
          >
            {showWave && (
              <g transform="translate(0 -8)">
                <path
                  d={WAVE}
                  fill={tone.from}
                  opacity="0.45"
                  className="animate-wave-slow"
                  style={{ transformBox: 'fill-box' }}
                />
              </g>
            )}
            {showWave && (
              <g transform="translate(0 -5)">
                <path d={WAVE} fill={tone.from} className="animate-wave" style={{ transformBox: 'fill-box' }} />
              </g>
            )}
            <rect x="0" y="0" width="200" height="220" fill={`url(#${id('water')})`} />
          </g>

          <rect x="0" y="0" width="200" height="204" fill={`url(#${id('volume')})`} />

          {/* Frisos: sombra + brilho dão relevo tanto na água quanto no vazio */}
          {RIBS.map((y) => (
            <g key={y}>
              <rect x="0" y={y - 1.4} width="200" height="2.8" fill="#0c4a6e" opacity="0.2" />
              <rect x="0" y={y + 1.4} width="200" height="1.6" fill="#fff" opacity="0.45" />
            </g>
          ))}
        </g>

        {/* Contorno do corpo */}
        <path d={BODY} fill="none" stroke={SHELL_STROKE} strokeOpacity="0.6" strokeWidth="2.5" strokeLinejoin="round" />

        {/* Ressaltos dos frisos na silhueta */}
        {RIBS.map((y) => (
          <g key={y} fill={SHELL_STROKE} opacity="0.6">
            <rect x={leftEdgeAt(y) - 2.6} y={y - 1.6} width="4" height="3.2" rx="1.6" />
            <rect x={rightEdgeAt(y) - 1.4} y={y - 1.6} width="4" height="3.2" rx="1.6" />
          </g>
        ))}

        {/* Aro da boca, mais largo que o corpo */}
        <rect x="12" y="11" width="176" height="15" rx="7.5" fill={`url(#${id('rim')})`} />
        <rect x="18" y="13.5" width="164" height="3" rx="1.5" fill="#fff" opacity="0.35" />

        {/* Régua de escala, por fora da caixa */}
        {!compact && [0, 25, 50, 75, 100].map((mark) => {
          const y = levelToY(mark);
          const x = rightEdgeAt(y) + 7;
          const reached = pct >= mark && level != null;
          return (
            <g key={mark}>
              <line x1={x} x2={x + 6} y1={y} y2={y} stroke={reached ? tone.to : '#cbd5e1'} strokeWidth="1.5" />
              <text
                x={x + 9}
                y={y + 3.5}
                fontSize="10"
                fontWeight="600"
                fill={reached ? tone.to : '#94a3b8'}
              >
                {mark}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Percentual em HTML, centralizado no corpo da caixa */}
      <div className="pointer-events-none absolute inset-x-0 top-[14%] bottom-[10%] flex items-center justify-center">
        <span
          className={`${compact ? 'text-2xl' : 'text-5xl'} font-bold tabular-nums tracking-tight transition-colors duration-700 ${
            textOnWater ? 'text-white [text-shadow:0_1px_6px_rgb(0_0_0/0.25)]' : 'text-slate-700'
          }`}
        >
          {level == null ? '—' : fmtNumber(pct)}
          {level != null && <span className={`ml-0.5 font-semibold ${compact ? 'text-sm' : 'text-2xl'}`}>%</span>}
        </span>
      </div>
    </div>
  );
}
