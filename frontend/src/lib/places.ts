import { Building, Building2, House, type LucideIcon } from 'lucide-react';
import type { Condominium, PlaceKind } from './types';

export interface PlaceKindInfo {
  kind: PlaceKind;
  /** Aba da administração. */
  tab: 'condominios' | 'edificios' | 'residencias';
  singular: string;
  plural: string;
  /** "o condomínio" / "a residência" (concordância nos textos). */
  article: 'o' | 'a';
  icon: LucideIcon;
  namePlaceholder: string;
  intro: string;
  /** Campo "torre" da caixa: o que ele significa neste tipo de local. */
  areaLabel: string;
  areaPlaceholder: string;
  /** Título do grupo de caixas sem torre/local preenchido. */
  noArea: string;
}

export const PLACE_KINDS: PlaceKindInfo[] = [
  {
    kind: 'condominio',
    tab: 'condominios',
    singular: 'Condomínio',
    plural: 'Condomínios',
    article: 'o',
    icon: Building2,
    namePlaceholder: 'Ex.: Residencial Jardim das Águas',
    intro: 'Condomínios com várias torres. As caixas ficam agrupadas por torre ou bloco.',
    areaLabel: 'Torre / bloco',
    areaPlaceholder: 'Ex.: Torre A',
    noArea: 'Sem torre definida',
  },
  {
    kind: 'edificio',
    tab: 'edificios',
    singular: 'Edifício',
    plural: 'Edifícios',
    article: 'o',
    icon: Building,
    namePlaceholder: 'Ex.: Edifício Mirante',
    intro: 'Prédios únicos. As caixas podem ser separadas por local (cobertura, subsolo…).',
    areaLabel: 'Local no prédio',
    areaPlaceholder: 'Ex.: Cobertura',
    noArea: 'Caixas',
  },
  {
    kind: 'residencia',
    tab: 'residencias',
    singular: 'Residência',
    plural: 'Residências',
    article: 'a',
    icon: House,
    namePlaceholder: 'Ex.: Casa da família Souza',
    intro: 'Casas e clientes avulsos, normalmente com uma ou duas caixas.',
    areaLabel: 'Local na casa',
    areaPlaceholder: 'Ex.: Telhado',
    noArea: 'Caixas',
  },
];

const BY_KIND = new Map(PLACE_KINDS.map((k) => [k.kind, k]));
export const kindInfo = (kind: PlaceKind | undefined): PlaceKindInfo => BY_KIND.get(kind ?? 'condominio')!;
export const kindByTab = (tab: string) => PLACE_KINDS.find((k) => k.tab === tab);

/** Locais separados por tipo, na ordem condomínios → edifícios → residências (vazios omitidos). */
export function groupByKind<T extends Pick<Condominium, 'kind' | 'name'>>(places: T[]) {
  return PLACE_KINDS.map((info) => ({
    info,
    places: places
      .filter((p) => (p.kind ?? 'condominio') === info.kind)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
  })).filter((g) => g.places.length > 0);
}
