import { Loader2, Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, ErrorNote, Field, fieldErrorsOf, Modal } from '../../components/ui';
import { useUser } from '../../hooks/useAuth';
import { usePolling } from '../../hooks/usePolling';
import { api } from '../../lib/api';
import { groupByKind } from '../../lib/places';
import { timeAgo } from '../../lib/format';
import type { Condominium, Role, User } from '../../lib/types';
import { ConnectionError } from '../states';
import { AdminList, AdminRow, Toolbar } from './AdminPage';

const POSITIONS = ['Síndico', 'Subsíndico', 'Manutenção', 'Zelador', 'Administradora', 'Conselheiro'];

export function UsersTab() {
  const users = usePolling(() => api.listUsers(), 0, []);
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const condoName = useMemo(() => new Map((condos.data ?? []).map((c) => [c.id, c.name])), [condos.data]);

  if (!users.data && users.error) return <ConnectionError message={users.error.message} onRetry={users.refresh} />;
  const list = users.data ?? [];

  return (
    <>
      <Toolbar>
        <p className="text-sm text-slate-500">
          Síndicos, equipe de manutenção e moradores veem só os locais marcados para eles, sem poder alterar nada.
        </p>
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" /> Novo usuário
        </Button>
      </Toolbar>

      <AdminList empty={users.data ? list.length === 0 && 'Nenhum usuário.' : 'Carregando…'}>
        {list.map((u) => (
          <AdminRow key={u.id} onClick={() => setEditing(u)}>
            <span className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white ${u.active ? 'bg-slate-800' : 'bg-slate-300'}`}>
              {u.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className="truncate">{u.name}</span>
                {u.role === 'admin' && <Badge tone="sky">Administrador</Badge>}
                {!u.active && <Badge tone="slate">Desativado</Badge>}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {[u.position, u.email].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="w-full text-xs text-slate-500 sm:w-auto sm:max-w-xs sm:truncate sm:text-right">
              {u.role === 'admin'
                ? 'Todos os locais'
                : u.condominium_ids.map((id) => condoName.get(id)).filter(Boolean).join(', ') || 'Nenhum local'}
              <span className="block text-slate-400">{u.last_login_at ? `Último acesso ${timeAgo(u.last_login_at)}` : 'Nunca acessou'}</span>
            </span>
          </AdminRow>
        ))}
      </AdminList>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Novo usuário' : 'Editar usuário'} wide>
        {editing && (
          <UserForm
            user={editing === 'new' ? null : editing}
            condos={condos.data ?? []}
            onClose={() => setEditing(null)}
            onSaved={() => {
              void users.refresh();
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function Badge({ tone, children }: { tone: 'sky' | 'slate'; children: string }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone === 'sky' ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>
      {children}
    </span>
  );
}

function UserForm({ user, condos, onClose, onSaved }: { user: User | null; condos: Condominium[]; onClose: () => void; onSaved: () => void }) {
  const me = useUser();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [position, setPosition] = useState(user?.position ?? 'Síndico');
  const [role, setRole] = useState<Role>(user?.role ?? 'member');
  const [condoIds, setCondoIds] = useState<string[]>(user?.condominium_ids ?? (condos.length === 1 ? [condos[0]!.id] : []));
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(user?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isSelf = user?.id === me.id;

  const toggleCondo = (id: string) => setCondoIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Informe o nome';
    if (!user && !/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'E-mail inválido';
    if (!user && password.length < 8) errs.password = 'Mínimo de 8 caracteres';
    if (user && password && password.length < 8) errs.password = 'Mínimo de 8 caracteres';
    if (role === 'member' && condoIds.length === 0) errs.condominium_ids = 'Marque ao menos um local';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    setFormError(null);
    try {
      const base = { name: name.trim(), position: position.trim(), role, condominium_ids: role === 'admin' ? [] : condoIds };
      if (user) await api.updateUser(user.id, { ...base, active, ...(password ? { password } : {}) });
      else await api.createUser({ ...base, email: email.trim(), password });
      onSaved();
    } catch (err) {
      setErrors(fieldErrorsOf(err));
      setFormError(err instanceof Error ? err.message : 'Falha ao salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        <Field label="Função" value={position} onChange={(e) => setPosition(e.target.value)} list="positions" maxLength={60} hint="Só para identificação" />
        <datalist id="positions">
          {POSITIONS.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Field
          label="E-mail (login)"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          disabled={!!user}
          autoCapitalize="off"
          className="sm:col-span-2"
        />
        <Field
          label={user ? 'Redefinir senha' : 'Senha inicial'}
          type="text"
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint={user ? 'Deixe em branco para manter. Ao redefinir, o usuário é desconectado.' : 'Passe ao usuário; ele pode trocar depois em "Alterar senha".'}
          className="sm:col-span-2"
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">Tipo de acesso</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['member', 'Acesso ao local', 'Vê as caixas dos locais marcados. Não altera nada.'],
              ['admin', 'Administrador', 'Vê e edita tudo: caixas, locais, usuários.'],
            ] as const
          ).map(([value, title, desc]) => (
            <label
              key={value}
              className={`flex cursor-pointer gap-2.5 rounded-xl p-3 ring-1 ring-inset transition ${
                role === value ? 'bg-sky-50 ring-sky-300' : 'ring-slate-200 hover:bg-slate-50'
              } ${isSelf ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} disabled={isSelf} className="mt-0.5 accent-sky-600" />
              <span>
                <span className="block text-sm font-semibold text-slate-800">{title}</span>
                <span className="block text-xs text-slate-500">{desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {role === 'member' && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Locais liberados</legend>
          {condos.length === 0 ? (
            <p className="text-sm text-slate-500">Cadastre um condomínio, edifício ou residência primeiro.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-xl p-1 ring-1 ring-slate-200 ring-inset">
              {groupByKind(condos).map(({ info, places }) => (
                <div key={info.kind} className="py-1">
                  <p className="flex items-center gap-1.5 px-2.5 pt-1 pb-0.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                    <info.icon className="size-3.5" /> {info.plural}
                  </p>
                  {places.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                      <input type="checkbox" checked={condoIds.includes(c.id)} onChange={() => toggleCondo(c.id)} className="size-4 accent-sky-600" />
                      {c.name}
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
          {errors.condominium_ids && <p className="mt-1.5 text-xs text-rose-600">{errors.condominium_ids}</p>}
        </fieldset>
      )}

      {user && !isSelf && (
        <label className="flex items-start gap-2.5 text-sm text-slate-700">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="mt-0.5 size-4 accent-sky-600" />
          <span>
            Acesso ativo
            <span className="block text-xs text-slate-500">Desmarque para bloquear o login (ex.: troca de síndico). O usuário é desconectado na hora.</span>
          </span>
        </label>
      )}

      {formError && <ErrorNote>{formError}</ErrorNote>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          {user ? 'Salvar' : 'Criar usuário'}
        </Button>
      </div>
    </form>
  );
}
