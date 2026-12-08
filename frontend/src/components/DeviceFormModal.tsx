import { KeyRound, Loader2, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api, ApiError } from '../lib/api';
import { slugify } from '../lib/format';
import { groupByKind, kindInfo } from '../lib/places';
import type { ShapeId } from '../lib/shapes';
import type { Device, DeviceInput } from '../lib/types';
import { ApiKeyReveal } from './ApiKeyReveal';
import { LiveReading } from './LiveReading';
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
  /** A próxima leitura do sensor define o nível 100% (instalação com a caixa cheia). */
  calibrate: boolean;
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
    calibrate: device ? device.calibration_pending : true,
  }));
  const [idTouched, setIdTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ device: Device; apiKey: string } | null>(null);

  // Torres já usadas no condomínio escolhido, como sugestão (evita "Torre A" e "torre a").
  const towersOfCondo = usePolling(
    () => (values.condominium_id ? api.listDevices(values.condominium_id) : Promise.resolve([])),
    0,
    [values.condominium_id],
  );

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const condo = (condos.data ?? []).find((c) => c.id === values.condominium_id);
  const place = kindInfo(condo?.kind);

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
    if (!values.calibrate) {
      if (!(margin >= 0 && margin <= 1000)) e.top_margin_cm = 'Entre 0 e 1000 cm';
      else if (total > 0 && margin >= total) e.top_margin_cm = 'Deve ser menor que a distância até o fundo';
    }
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
    // Com calibração pela leitura, este valor é provisório: a próxima leitura o substitui.
    top_margin_cm: margin >= 0 && margin < total ? margin : 0,
    max_volume_liters: num(values.max_volume_liters),
  });

  // A calibração mudou no servidor (primeira leitura chegou ou botão "caixa cheia agora").
  const syncCalibration = useCallback((d: Device) => {
    setValues((v) => ({ ...v, top_margin_cm: str(d.top_margin_cm), calibrate: d.calibration_pending }));
    onSaved();
  }, [onSaved]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    setFormError(null);
    try {
      if (isEdit) {
        await api.updateDevice(device.device_id, { ...payload(), calibration_pending: values.calibrate });
        onSaved();
        onClose();
      } else {
        const res = await api.createDevice({ ...payload(), device_id: deviceId, calibrate_on_first_reading: values.calibrate });
        onSaved();
        setCreated({ device: res.device, apiKey: res.api_key });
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
        <ApiKeyReveal deviceId={created.device.device_id} apiKey={created.apiKey} />
        <LiveReading device={created.device} onCalibrationChange={onSaved} />
        <div className="flex justify-end">
          <Button onClick={onClose}>Concluir</Button>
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
              label="Local"
              value={values.condominium_id}
              onChange={(e) => set('condominium_id', e.target.value)}
              className="sm:col-span-2"
            >
              <option value="">Sem local (só administradores veem)</option>
              {groupByKind(condos.data ?? []).map(({ info, places }) => (
                <optgroup key={info.kind} label={info.plural}>
                  {places.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </SelectField>
            <Field
              label={place.areaLabel}
              placeholder={place.areaPlaceholder}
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
          {isEdit && (
            <div className="mb-4">
              <LiveReading device={device} totalHeightCm={total} onCalibrationChange={syncCalibration} />
            </div>
          )}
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
            {!values.calibrate && (
              <Field
                label="Distância com a caixa cheia"
                suffix="cm"
                inputMode="decimal"
                value={values.top_margin_cm}
                onChange={(e) => set('top_margin_cm', e.target.value)}
                error={errors.top_margin_cm}
                hint={margin >= 0 && margin < 20 ? '⚠ Abaixo de 20 cm o sensor não mede direito' : 'Do sensor até a água no nível máximo (nível 100%)'}
              />
            )}
          </div>
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-sky-50 p-3 ring-1 ring-sky-100 ring-inset">
            <input
              type="checkbox"
              checked={values.calibrate}
              onChange={(e) => set('calibrate', e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-sky-600"
            />
            <span className="text-sm">
              <span className="font-medium text-slate-800">
                {isEdit ? 'Recalibrar: a próxima leitura do sensor vira o nível 100%' : 'Caixa cheia na instalação: a primeira leitura do sensor vira o nível 100%'}
              </span>
              <span className="mt-0.5 block text-xs text-slate-500">
                {isEdit
                  ? 'Use com a caixa cheia. Para calibrar na hora, use o botão "Caixa cheia agora" acima.'
                  : 'Instale com a caixa cheia. Desmarque para informar manualmente a distância com a caixa cheia.'}
              </span>
            </span>
          </label>
          {!values.calibrate && total > 0 && margin >= 0 && total > margin && (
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
