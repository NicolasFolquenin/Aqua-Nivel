import { useEffect, useState } from 'react';

/**
 * Roteamento mínimo por hash (#/caixa/x, #/admin/usuarios...). Funciona em qualquer
 * hospedagem estática sem configurar rotas no servidor, e o voltar do navegador funciona.
 */
export type Route =
  | { name: 'overview' }
  | { name: 'device'; id: string }
  | { name: 'admin'; tab: AdminTab };

export type AdminTab = 'caixas' | 'condominios' | 'edificios' | 'residencias' | 'usuarios';
const ADMIN_TABS: AdminTab[] = ['caixas', 'condominios', 'edificios', 'residencias', 'usuarios'];

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'caixa' && parts[1]) return { name: 'device', id: parts[1] };
  if (parts[0] === 'admin') {
    const tab = ADMIN_TABS.includes(parts[1] as AdminTab) ? (parts[1] as AdminTab) : 'caixas';
    return { name: 'admin', tab };
  }
  return { name: 'overview' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'overview':
      return '#/';
    case 'device':
      return `#/caixa/${encodeURIComponent(route.id)}`;
    case 'admin':
      return `#/admin/${route.tab}`;
  }
}

export const navigate = (route: Route) => {
  window.location.hash = href(route);
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
