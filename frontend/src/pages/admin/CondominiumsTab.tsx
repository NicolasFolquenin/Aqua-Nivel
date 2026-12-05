import { Building2, ChevronRight, Loader2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, ConfirmButton, ErrorNote, Field, fieldErrorsOf, Modal } from '../../components/ui';
import { usePolling } from '../../hooks/usePolling';
import { api } from '../../lib/api';
import type { Condominium } from '../../lib/types';
import { ConnectionError } from '../states';
import { AdminList, AdminRow, Toolbar } from './AdminPage';

export function CondominiumsTab() {
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const [editing, setEditing] = useState<Condominium | 'new' | null>(null);

  if (!condos.data && condos.error) return <ConnectionError message={condos.error.message} onRetry={condos.refresh} />;
  const list = condos.data ?? [];

  return (
    <>
      <Toolbar>
        <p className="text-sm text-slate-500">Cada condomínio agrupa as caixas das suas torres. Síndicos e manutenção só veem os condomínios liberados para eles.</p>
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" /> Novo condomínio
        </Button>
      </Toolbar>

      <AdminList empty={condos.data ? list.length === 0 && 'Nenhum condomínio cadastrado.' : 'Carregando…'}>
        {list.map((c) => (
          <AdminRow key={c.id} onClick={() => setEditing(c)}>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
              <Building2 className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{c.name}</span>
              <span className="block truncate text-xs text-slate-500">{c.address || 'Sem endereço'}</span>
            </span>
            <span className="text-xs text-slate-500">
              {c.device_count ?? 0} {c.device_count === 1 ? 'caixa' : 'caixas'}
            </span>
            <ChevronRight className="size-4 text-slate-300" />
          </AdminRow>
        ))}
      </AdminList>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Novo condomínio' : 'Editar condomínio'}>
        {editing && (
          <CondoForm
            condo={editing === 'new' ? null : editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              void condos.refresh();
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function CondoForm({ condo, onClose, onSaved }: { condo: Condominium | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(condo?.name ?? '');
  const [address, setAddress] = useState(condo?.address ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErrors({ name: 'Informe o nome' });
    setSaving(true);
    setFormError(null);
    try {
      const input = { name: name.trim(), address: address.trim() };
      if (condo) await api.updateCondominium(condo.id, input);
      else await api.createCondominium(input);
      onSaved();
    } catch (err) {
      setErrors(fieldErrorsOf(err));
      setFormError(err instanceof Error ? err.message : 'Falha ao salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nome" placeholder="Ex.: Residencial Jardim das Águas" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
        <Field label="Endereço" placeholder="Opcional" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} maxLength={250} />
        {formError && <ErrorNote>{formError}</ErrorNote>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
        </div>
      </form>

      {condo && (
        <section className="border-t border-slate-100 pt-5">
          <h3 className="text-sm font-semibold text-rose-700">Excluir condomínio</h3>
          <p className="mt-1 mb-3 text-sm text-slate-500">
            Só é possível excluir um condomínio sem caixas. Os usuários perdem o acesso a ele.
          </p>
          <ConfirmButton
            label="Excluir condomínio"
            confirmLabel="Confirmar exclusão"
            onConfirm={async () => {
              await api.deleteCondominium(condo.id);
              onSaved();
            }}
          />
        </section>
      )}
    </div>
  );
}
