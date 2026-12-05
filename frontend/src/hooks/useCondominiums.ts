import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { usePolling } from './usePolling';

const STORAGE_KEY = 'aquanivel:condominium';

/** Condomínios visíveis ao usuário e o selecionado (lembrado entre visitas). */
export function useCondominiums() {
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));

  const list = condos.data ?? [];
  const current = list.find((c) => c.id === selectedId) ?? list[0] ?? null;

  useEffect(() => {
    if (current) localStorage.setItem(STORAGE_KEY, current.id);
  }, [current]);

  return { ...condos, list, current, select: setSelectedId };
}
