import { ChevronRight, Loader2, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, ConfirmButton, ErrorNote, Field, fieldErrorsOf, Modal, SelectField } from '../../components/ui';
import { usePolling } from '../../hooks/usePolling';
import { api } from '../../lib/api';
import { kindInfo, PLACE_KINDS, type PlaceKindInfo } from '../../lib/places';
import type { Condominium, PlaceKind } from '../../lib/types';
import { ConnectionError } from '../states';
import { AdminList, AdminRow, Toolbar } from './AdminPage';

/** Aba de um tipo de local: condomínios, edifícios ou residências. */
export function PlacesTab({ info }: { info: PlaceKindInfo }) {
  const places = usePolling(() => api.listCondominiums(), 0, []);
  const [editing, setEditing] = useState<Condominium | 'new' | null>(null);
  const Icon = info.icon;

  if (!places.data && places.error) return <ConnectionError message={places.error.message} onRetry={places.refresh} />;
  const list = (places.data ?? []).filter((c) => c.kind === info.kind);

  return (
    <>
      <Toolbar>
        <p className="max-w-xl text-sm text-slate-500">
          {info.intro} Os usuários só veem os locais liberados para eles.
        </p>
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" /> {info.kind === 'residencia' ? 'Nova' : 'Novo'} {info.singular.toLowerCase()}
        </Button>
      </Toolbar>

      <AdminList empty={places.data ? list.length === 0 && `Nenhum${info.article === 'a' ? 'a' : ''} ${info.singular.toLowerCase()} cadastrad${info.article}.` : 'Carregando…'}>
        {list.map((c) => (
          <AdminRow key={c.id} onClick={() => setEditing(c)}>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
              <Icon className="size-4" />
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

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? `${info.kind === 'residencia' ? 'Nova' : 'Novo'} ${info.singular.toLowerCase()}` : `Editar ${info.singular.toLowerCase()}`}
      >
        {editing && (
          <PlaceForm
            place={editing === 'new' ? null : editing}
            defaultKind={info.kind}
            onClose={() => setEditing(null)}
            onSaved={() => {
              void places.refresh();
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function PlaceForm({
  place,
  defaultKind,
  onClose,
  onSaved,
}: {
  place: Condominium | null;
  defaultKind: PlaceKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<PlaceKind>(place?.kind ?? defaultKind);
  const [name, setName] = useState(place?.name ?? '');
  const [address, setAddress] = useState(place?.address ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const info = kindInfo(kind);
  const current = kindInfo(place?.kind ?? defaultKind);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErrors({ name: 'Informe o nome' });
    setSaving(true);
    setFormError(null);
    try {
      const input = { kind, name: name.trim(), address: address.trim() };
      if (place) await api.updateCondominium(place.id, input);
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
        <SelectField
          label="Tipo"
          value={kind}
          onChange={(e) => setKind(e.target.value as PlaceKind)}
          error={errors.kind}
          hint={place && kind !== place.kind ? `Ao salvar, passa para a aba ${info.plural}.` : undefined}
        >
          {PLACE_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.singular}
            </option>
          ))}
        </SelectField>
        <Field label="Nome" placeholder={info.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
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

      {place && (
        <section className="border-t border-slate-100 pt-5">
          <h3 className="text-sm font-semibold text-rose-700">Excluir {current.singular.toLowerCase()}</h3>
          <p className="mt-1 mb-3 text-sm text-slate-500">
            Só é possível excluir sem caixas vinculadas. Os usuários perdem o acesso a {current.article === 'a' ? 'ela' : 'ele'}.
          </p>
          <ConfirmButton
            label={`Excluir ${current.singular.toLowerCase()}`}
            confirmLabel="Confirmar exclusão"
            onConfirm={async () => {
              await api.deleteCondominium(place.id);
              onSaved();
            }}
          />
        </section>
      )}
    </div>
  );
}
