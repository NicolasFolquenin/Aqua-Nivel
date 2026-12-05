import { KeyRound, TriangleAlert } from 'lucide-react';
import { apiOrigin } from '../lib/api';
import { CopyButton } from './ui';

/** Exibe a api_key recém-gerada (única vez) e o trecho pronto para o firmware do ESP32. */
export function ApiKeyReveal({ deviceId, apiKey }: { deviceId: string; apiKey: string }) {
  const firmware = [
    `const char* API_URL   = "${apiOrigin()}/api/v1/telemetry";`,
    `const char* DEVICE_ID = "${deviceId}";`,
    `const char* API_KEY   = "${apiKey}";`,
  ].join('\n');

  return (
    <div className="space-y-4">
      <div className="flex gap-2.5 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-200">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <p>
          <strong>Copie a chave agora.</strong> Por segurança ela não será exibida novamente. Se perder, gere
          uma nova nas configurações da caixa.
        </p>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
            <KeyRound className="size-4" /> Chave do dispositivo
          </span>
          <CopyButton text={apiKey} />
        </div>
        <code className="block break-all rounded-xl bg-slate-100 px-3.5 py-3 font-mono text-sm text-slate-900 select-all">
          {apiKey}
        </code>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">Configuração do firmware</span>
          <CopyButton text={firmware} />
        </div>
        <pre className="overflow-x-auto rounded-xl bg-slate-900 px-3.5 py-3 font-mono text-xs leading-relaxed text-sky-100">
          {firmware}
        </pre>
      </div>
    </div>
  );
}
