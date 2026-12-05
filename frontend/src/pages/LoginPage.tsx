import { Droplets, Loader2, LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, ErrorNote, Field } from '../components/ui';
import { useAuth } from '../hooks/useAuth';

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-sky-50 to-slate-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 to-sky-700 text-white shadow-lg shadow-sky-200">
            <Droplets className="size-7" />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">AquaNível</h1>
          <p className="mt-1 text-sm text-slate-500">Monitoramento das caixas d'água do seu condomínio</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm" noValidate>
          <Field
            label="E-mail"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
          <Field
            label="Senha"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" className="w-full" disabled={loading || !email || !password}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
            Entrar
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          Esqueceu a senha? Fale com o responsável pela instalação.
        </p>
      </div>
    </div>
  );
}
