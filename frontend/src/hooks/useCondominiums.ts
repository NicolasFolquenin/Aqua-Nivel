import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Condominium } from '../lib/types';
import { usePolling } from './usePolling';

const STORAGE_KEY = 'aquanivel:condominium';

/** Entrada especial (só administradores): caixas que não estão vinculadas a nenhum local. */
export const UNASSIGNED_ID = 'sem-condominio';
const UNASSIGNED: Condominium = { id: UNASSIGNED_ID, kind: 'residencia', name: 'Caixas sem local', address: '', created_at: '' };

/**
 * Condomínios visíveis ao usuário e o selecionado (lembrado entre visitas).
 * Para administradores, inclui "Caixas sem local" quando houver alguma.
 */
export function useCondominiums(isAdmin: boolean) {
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const unassigned = usePolling(
    () => (isAdmin ? api.listDevices().then((ds) => ds.some((d) => !d.condominium_id)) : Promise.resolve(false)),
    0,
    [isAdmin],
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));

  // Espera as duas consultas para não piscar "nenhum condomínio" antes das caixas avulsas.
  const ready = !!condos.data && (unassigned.data !== undefined || !!unassigned.error);
  const list = useMemo(
    () => (ready ? [...condos.data!, ...(unassigned.data ? [UNASSIGNED] : [])] : []),
    [ready, condos.data, unassigned.data],
  );
  const current = list.find((c) => c.id === selectedId) ?? list[0] ?? null;

  useEffect(() => {
    if (current) localStorage.setItem(STORAGE_KEY, current.id);
  }, [current]);

  return { ...condos, data: ready ? list : undefined, list, current, select: setSelectedId };
}
