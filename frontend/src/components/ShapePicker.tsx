import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { SHAPES, type ShapeId } from '../lib/shapes';

interface Props {
  value: ShapeId | null;
  onChange: (shape: ShapeId) => void;
}

/**
 * "Escolha o formato aproximado da sua caixa d'água": cartões numerados de 1 a 10.
 * No celular basta deslizar para o lado; no computador há setas e o teclado (← →).
 */
export function ShapePicker({ value, onChange }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const updateEdges = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }, []);

  const cardOf = (id: string) => scroller.current?.querySelector<HTMLElement>(`[data-shape="${id}"]`);

  // Centraliza o cartão escolhido (ao editar uma caixa existente, por exemplo).
  useEffect(() => {
    const el = scroller.current;
    const card = value ? cardOf(value) : null;
    if (el && card) el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.clientWidth) / 2, behavior: 'smooth' });
    updateEdges();
  }, [value, updateEdges]);

  const page = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.8, behavior: 'smooth' });

  const selectedIndex = SHAPES.findIndex((s) => s.id === value);
  const selected = SHAPES[selectedIndex];

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = Math.min(Math.max((selectedIndex < 0 ? 0 : selectedIndex) + (e.key === 'ArrowRight' ? 1 : -1), 0), SHAPES.length - 1);
    const shape = SHAPES[next]!;
    onChange(shape.id);
    cardOf(shape.id)?.focus();
  };

  return (
    <div>
      <div className="relative">
        <div
          ref={scroller}
          onScroll={updateEdges}
          onKeyDown={onKeyDown}
          role="radiogroup"
          aria-label="Formato aproximado da caixa d'água"
          className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-1 pt-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {SHAPES.map((s, i) => {
            const isSelected = s.id === value;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected || (selectedIndex < 0 && i === 0) ? 0 : -1}
                data-shape={s.id}
                onClick={() => onChange(s.id)}
                className={`relative flex w-[132px] shrink-0 snap-center flex-col items-center rounded-2xl border bg-white px-2.5 pt-3 pb-3 text-center transition outline-none focus-visible:ring-4 focus-visible:ring-sky-100 ${
                  isSelected ? 'border-sky-500 shadow-md ring-2 ring-sky-500/30' : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
                }`}
              >
                <span
                  className={`absolute top-2 left-2 grid size-6 place-items-center rounded-full text-xs font-bold ${
                    isSelected ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {isSelected ? <Check className="size-3.5" /> : i + 1}
                </span>
                <ShapeIllustration shape={s.id} />
                <span className="mt-1.5 text-sm leading-tight font-semibold text-slate-900">{s.name}</span>
              </button>
            );
          })}
        </div>

        <ArrowButton side="left" hidden={atStart} onClick={() => page(-1)} label="Formatos anteriores">
          <ChevronLeft className="size-5" />
        </ArrowButton>
        <ArrowButton side="right" hidden={atEnd} onClick={() => page(1)} label="Próximos formatos">
          <ChevronRight className="size-5" />
        </ArrowButton>
      </div>

      <div className="mt-1 flex items-center justify-center gap-1.5" aria-hidden>
        {SHAPES.map((s) => (
          <span key={s.id} className={`h-1.5 rounded-full transition-all ${s.id === value ? 'w-4 bg-sky-600' : 'w-1.5 bg-slate-300'}`} />
        ))}
      </div>
      <p className="mt-2 min-h-8 text-center text-xs leading-relaxed text-slate-500">
        {selected ? (
          <>
            <strong className="text-slate-700">{selectedIndex + 1}. {selected.name}:</strong> {selected.hint}
          </>
        ) : (
          <>
            Toque no formato mais parecido<span className="sm:hidden"> · deslize para ver os {SHAPES.length}</span>
          </>
        )}
      </p>
    </div>
  );
}

function ArrowButton({ side, hidden, onClick, label, children }: { side: 'left' | 'right'; hidden: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={hidden}
      aria-label={label}
      className={`absolute top-[calc(50%-6px)] hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md transition hover:text-slate-900 disabled:pointer-events-none disabled:opacity-0 sm:grid ${
        side === 'left' ? '-left-3' : '-right-3'
      }`}
    >
      {children}
    </button>
  );
}

/** Contorno de cada formato (viewBox 100×80). A água é um retângulo recortado pelo contorno. */
const OUTLINES: Record<ShapeId, { body: string; waterY: number; extras?: ReactNode }> = {
  caixa_tradicional: {
    body: 'M20 17 L26 70 Q27 74 31 74 L69 74 Q73 74 74 70 L80 17 Z',
    waterY: 42,
    extras: <rect x="15" y="11" width="70" height="7" rx="3.5" fill="#0369a1" />,
  },
  tanque_cilindrico: {
    body: 'M25 26 Q50 7 75 26 L75 70 Q75 74 71 74 L29 74 Q25 74 25 70 Z',
    waterY: 42,
    extras: <rect x="42" y="9" width="16" height="5" rx="2" fill="#0369a1" />,
  },
  fibra_conica: {
    body: 'M12 17 L31 70 Q32 74 36 74 L64 74 Q68 74 69 70 L88 17 Z',
    waterY: 44,
    extras: <rect x="8" y="11" width="84" height="7" rx="3.5" fill="#0369a1" />,
  },
  retangular: {
    body: 'M12 21 L88 21 L88 74 L12 74 Z',
    waterY: 44,
    extras: (
      <>
        <rect x="9" y="16" width="82" height="6" rx="1" fill="#94a3b8" />
        <rect x="40" y="12" width="20" height="5" rx="1" fill="#64748b" />
      </>
    ),
  },
  slim: {
    body: 'M35 14 Q35 10 39 10 L61 10 Q65 10 65 14 L65 72 Q65 74 63 74 L37 74 Q35 74 35 72 Z',
    waterY: 40,
    extras: <rect x="44" y="6" width="12" height="5" rx="1.5" fill="#0369a1" />,
  },
  cilindro_deitado: {
    body: 'M30 20 L70 20 A20 22 0 0 1 70 64 L30 64 A20 22 0 0 1 30 20 Z',
    waterY: 44,
    extras: (
      <>
        <rect x="26" y="64" width="6" height="10" rx="1" fill="#64748b" />
        <rect x="68" y="64" width="6" height="10" rx="1" fill="#64748b" />
        <rect x="44" y="15" width="12" height="6" rx="1.5" fill="#0369a1" />
      </>
    ),
  },
  base_larga: {
    body: 'M31 17 L19 70 Q18 74 22 74 L78 74 Q82 74 81 70 L69 17 Z',
    waterY: 44,
    extras: <rect x="27" y="11" width="46" height="7" rx="3.5" fill="#0369a1" />,
  },
  taca: {
    body: 'M22 12 Q22 8 26 8 L74 8 Q78 8 78 12 L78 34 L53 54 L47 54 L22 34 Z',
    waterY: 26,
    extras: <rect x="46" y="54" width="8" height="21" fill="#94a3b8" />,
  },
  esferica: {
    body: 'M50 8 A28 28 0 1 1 49.99 8 Z',
    waterY: 38,
    extras: (
      <>
        <rect x="46" y="63" width="8" height="12" fill="#94a3b8" />
        <rect x="44" y="4" width="12" height="5" rx="1.5" fill="#0369a1" />
      </>
    ),
  },
  outro: {
    body: 'M24 22 Q24 14 32 14 L68 14 Q76 14 76 22 L76 66 Q76 74 68 74 L32 74 Q24 74 24 66 Z',
    waterY: 46,
  },
};

export function ShapeIllustration({ shape }: { shape: ShapeId }) {
  const clip = `shape-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const o = OUTLINES[shape];
  const concrete = shape === 'retangular';
  const stroke = concrete ? '#64748b' : '#0284c7';

  return (
    <svg viewBox="0 0 100 80" className="h-[70px] w-[88px]" aria-hidden>
      <defs>
        <clipPath id={clip}>
          <path d={o.body} />
        </clipPath>
      </defs>
      <ellipse cx="50" cy="77" rx="32" ry="2.2" fill="#0f172a" opacity="0.07" />
      <path d={o.body} fill={concrete ? '#e2e8f0' : '#e0f2fe'} />
      <rect x="0" y={o.waterY} width="100" height="80" fill={concrete ? '#7dd3fc' : '#38bdf8'} clipPath={`url(#${clip})`} />
      <path
        d={o.body}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeDasharray={shape === 'outro' ? '4 3' : undefined}
      />
      {o.extras}
      {shape === 'outro' && (
        <text x="50" y="40" textAnchor="middle" fontSize="20" fontWeight="700" fill="#0369a1">
          ?
        </text>
      )}
    </svg>
  );
}
