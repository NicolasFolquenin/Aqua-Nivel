import { KeyRound, Loader2, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api, ApiError } from '../lib/api';
import { slugify } from '../lib/format';
import type { ShapeId } from '../lib/shapes';
import type { Device, DeviceInput } from '../lib/types';
import { ApiKeyReveal } from './ApiKeyReveal';
import { ShapePicker } from './ShapePicker';
import { Button, ErrorNote, Field, Modal, SelectField } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Sem `device`: cadastro. Com `device`: edição. */
  device?: Device;
  defaultCondominiumId?: string | null;
  /** Torre já preenchida ao adicionar uma caixa a partir de uma torre existente. */
  defaultTower?: string;
  onSaved: () => void;
  /** Chamado após excluir a caixa (padrão: onSaved). */
  onDeleted?: () => void;
}

export function DeviceFormModal({ open, onClose, device, defaultCondominiumId, defaultTower, onSaved, onDeleted }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={device ? 'Editar caixa d\'água' : 'Nova caixa d\'água'} wide>
      <DeviceForm device={device} defaultCondominiumId={defaultCondominiumId} defaultTower={defaultTower} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
    </Modal>
  );
}

interface FormValues {
  condominium_id: string;
  tower: string;
  name: string;
  device_id: string;
  shape: ShapeId | null;
  max_volume_liters: string;
  total_height_cm: string;
  top_margin_cm: string;
}

type Errors = Partial<Record<keyof FormValues, string>>;

const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const num = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() === '' || !Number.isFinite(n) ? NaN : n;
};
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
/** "Residencial Jardim das Águas" → "rjda" (prefixo curto para o identificador). */
const initials = (s: string) => slugify(s).split('-').map((w) => w[0]).join('').slice(0, 6);

function DeviceForm({ device, defaultCondominiumId, defaultTower, onClose, onSaved, onDeleted }: Omit<Props, 'open'>) {
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const isEdit = !!device;
  const [values, setValues] = useState<FormValues>(() => ({
    condominium_id: device?.condominium_id ?? defaultCondominiumId ?? '',
    tower: device?.tower ?? defaultTower ?? '',
    name: device?.name ?? '',
    device_id: device?.device_id ?? '',
    shape: device?.shape ?? null,
    max_volume_liters: str(device?.max_volume_liters),
    total_height_cm: str(device?.total_height_cm),
    top_margin_cm: str(device?.top_margin_cm ?? 25),
  }));
  const [idTouched, setIdTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ deviceId: string; apiKey: string } | null>(null);

  // Torres já usadas no condomínio escolhido, como sugestão (evita "Torre A" e "torre a").
  const towersOfCondo = usePolling(
    () => (values.condominium_id ? api.listDevices(values.condominium_id) : Promise.resolve([])),
    0,
    [values.condominium_id],
  );

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const condo = (condos.data ?? []).find((c) => c.id === values.condominium_id);

  const suggestedId = slugify([condo ? initials(condo.name) : '', values.tower, values.name].filter(Boolean).join(' '));
  const deviceId = isEdit ? device.device_id : idTouched ? values.device_id : suggestedId;

  const towerOptions = useMemo(
    () => [...new Set((towersOfCondo.data ?? []).map((d) => d.tower).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })),
    [towersOfCondo.data],
  );

  const total = num(values.total_height_cm);
  const margin = num(values.top_margin_cm);

  const validate = () => {
    const e: Errors = {};
    if (!values.name.trim()) e.name = 'Informe um nome (ex.: Superior 1)';
    if (!isEdit && !DEVICE_ID_RE.test(deviceId)) e.device_id = '3 a 64 caracteres: letras, números, "-" ou "_"';
    if (!(total > 0 && total <= 1000)) e.total_height_cm = 'Entre 1 e 1000 cm';
    if (!(margin >= 0 && margin <= 1000)) e.top_margin_cm = 'Entre 0 e 1000 cm';
    else if (total > 0 && margin >= total) e.top_margin_cm = 'Deve ser menor que a distância até o fundo';
    if (!values.shape) e.shape = 'Escolha o formato mais parecido';
    if (!(num(values.max_volume_liters) > 0)) e.max_volume_liters = 'Informe o volume da caixa em litros';
    return e;
  };

  const payload = (): DeviceInput => ({
    name: values.name.trim(),
    condominium_id: values.condominium_id || null,
    tower: values.tower.trim(),
    shape: values.shape!,
    total_height_cm: total,
    top_margin_cm: margin,
    max_volume_liters: num(values.max_volume_liters),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    setFormError(null);
    try {
      if (isEdit) {
        await api.updateDevice(device.device_id, payload());
        onSaved();
        onClose();
      } else {
        const res = await api.createDevice({ ...payload(), device_id: deviceId });
        onSaved();
        setCreated({ deviceId: res.device.device_id, apiKey: res.api_key });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0]])));
        setFormError(err.message);
      } else setFormError('Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <div className="space-y-5">
        <p className="text-sm text-slate-600">
          Caixa <strong className="text-slate-900">{[values.tower, values.name].filter(Boolean).join(' · ')}</strong> cadastrada.
          Grave estes dados no ESP32 para ele começar a enviar leituras.
        </p>
        <ApiKeyReveal deviceId={created.deviceId} apiKey={created.apiKey} />
        <div className="flex justify-end">
          <Button onClick={onClose}>Já copiei, concluir</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-6" noValidate>
        <Section title="Local">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Condomínio"
              value={values.condominium_id}
              onChange={(e) => set('condominium_id', e.target.value)}
              className="sm:col-span-2"
            >
              <option value="">Sem condomínio (só administradores veem)</option>
              {(condos.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <Field
              label="Torre / bloco"
              placeholder="Ex.: Torre A"
              value={values.tower}
              onChange={(e) => set('tower', e.target.value)}
              list="tower-options"
              maxLength={60}
            />
            <datalist id="tower-options">
              {towerOptions.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <Field
              label="Nome da caixa"
              placeholder="Ex.: Superior 1"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              error={errors.name}
              maxLength={100}
            />
            {!isEdit && (
              <Field
                label="Identificador do sensor"
                value={deviceId}
                onChange={(e) => {
                  setIdTouched(true);
                  set('device_id', e.target.value);
                }}
                error={errors.device_id}
                hint="Vai no firmware do ESP32. Gerado automaticamente; não pode ser alterado depois."
                autoCapitalize="off"
                spellCheck={false}
                mono
                className="sm:col-span-2"
              />
            )}
          </div>
        </Section>

        <Section title="Escolha o formato aproximado da sua caixa d'água">
          <ShapePicker value={values.shape} onChange={(shape) => set('shape', shape)} />
          {errors.shape && <p className="mt-1 text-center text-xs text-rose-600">{errors.shape}</p>}
          <Field
            label="Volume da caixa"
            suffix="litros"
            inputMode="numeric"
            placeholder="Ex.: 10000"
            value={values.max_volume_liters}
            onChange={(e) => set('max_volume_liters', e.target.value.replace(/[^\d.,]/g, ''))}
            error={errors.max_volume_liters}
            hint="Capacidade com a água no nível máximo"
            className="mt-4 sm:max-w-xs"
          />
        </Section>

        <Section title="Instalação do sensor">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Distância até o fundo"
              suffix="cm"
              inputMode="decimal"
              value={values.total_height_cm}
              onChange={(e) => set('total_height_cm', e.target.value)}
              error={errors.total_height_cm}
              hint="Meça do sensor até o fundo da caixa"
            />
            <Field
              label="Folga do topo"
              suffix="cm"
              inputMode="decimal"
              value={values.top_margin_cm}
              onChange={(e) => set('top_margin_cm', e.target.value)}
              error={errors.top_margin_cm}
              hint={margin >= 0 && margin < 25 ? '⚠ Abaixo de 25 cm o sensor não mede direito' : 'Do sensor até a água no nível máximo (ladrão)'}
            />
          </div>
          {total > 0 && margin >= 0 && total > margin && (
            <p className="mt-2 text-xs text-slate-500">Altura útil de água: {(total - margin).toLocaleString('pt-BR')} cm.</p>
          )}
        </Section>

        {formError && <ErrorNote>{formError}</ErrorNote>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {isEdit ? 'Salvar' : 'Cadastrar'}
          </Button>
        </div>
      </form>

      {isEdit && (
        <>
          <RotateKeySection deviceId={device.device_id} />
          <DeleteSection deviceId={device.device_id} onDeleted={() => { (onDeleted ?? onSaved)(); onClose(); }} />
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    // min-w-0: o <fieldset> por padrão se alarga até caber o conteúdo (quebraria o carrossel).
    <fieldset className="min-w-0">
      <legend className="mb-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

function RotateKeySection({ deviceId }: { deviceId: string }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'loading'>('idle');
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rotate = async () => {
    setStep('loading');
    setError(null);
    try {
      setNewKey((await api.rotateKey(deviceId)).api_key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar a chave');
    } finally {
      setStep('idle');
    }
  };

  return (
    <section className="border-t border-slate-100 pt-5">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        <KeyRound className="size-4" /> Chave do sensor
      </h3>
      {newKey ? (
        <div className="mt-3">
          <ApiKeyReveal deviceId={deviceId} apiKey={newKey} />
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-500">Gere uma nova chave se a atual foi perdida. O ESP32 precisará ser regravado.</p>
          {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            {step === 'idle' ? (
              <Button variant="secondary" onClick={() => setStep('confirm')}>Gerar nova chave</Button>
            ) : (
              <>
                <Button variant="danger" onClick={rotate} disabled={step === 'loading'}>
                  {step === 'loading' && <Loader2 className="size-4 animate-spin" />}
                  Confirmar: a chave atual deixará de funcionar
                </Button>
                <Button variant="secondary" onClick={() => setStep('idle')} disabled={step === 'loading'}>Cancelar</Button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function DeleteSection({ deviceId, onDeleted }: { deviceId: string; onDeleted: () => void }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'loading'>('idle');
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setStep('loading');
    setError(null);
    try {
      await api.deleteDevice(deviceId);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir');
      setStep('idle');
    }
  };

  return (
    <section className="border-t border-slate-100 pt-5">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-rose-700">
        <Trash2 className="size-4" /> Excluir caixa
      </h3>
      <p className="mt-1 text-sm text-slate-500">Remove a caixa e todo o histórico de leituras dela. Não pode ser desfeito.</p>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        {step === 'idle' ? (
          <Button variant="danger" onClick={() => setStep('confirm')}>Excluir caixa</Button>
        ) : (
          <>
            <Button variant="danger" onClick={remove} disabled={step === 'loading'}>
              {step === 'loading' && <Loader2 className="size-4 animate-spin" />}
              Confirmar exclusão definitiva
            </Button>
            <Button variant="secondary" onClick={() => setStep('idle')} disabled={step === 'loading'}>Cancelar</Button>
          </>
        )}
      </div>
    </section>
  );
}
