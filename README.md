# AquaNível — Monitoramento de Caixas d'Água (MVP)

ESP32 + sensor ultrassônico AJ-SR04M → API Node.js/TypeScript → MongoDB (Time Series) → dashboard React.

```
.
├── docker-compose.yml        MongoDB 7 local (desenvolvimento)
├── docker-compose.prod.yml   produção na VM: mongo + api + web (Caddy com HTTPS)
├── deploy/                   Caddyfile, Dockerfile do site, .env de produção, scripts enviar/atualizar/backup
├── backend/                  API REST (Express 5 + Zod + driver oficial mongodb)
│   ├── src/
│   │   ├── index.ts          bootstrap + shutdown gracioso
│   │   ├── app.ts            Express, CORS, rotas, tratamento de erros
│   │   ├── config/env.ts     variáveis de ambiente validadas com Zod
│   │   ├── db/               conexão, criação da Time Series Collection e índices
│   │   ├── lib/              cálculo de nível/volume, senhas, sessões, permissões, erros HTTP
│   │   └── modules/
│   │       ├── auth/         login, logout, troca de senha
│   │       ├── users/        usuários e condomínios liberados (admin)
│   │       ├── condominiums/ condomínios
│   │       ├── devices/      caixas: cadastro, calibração, latest, history
│   │       └── telemetry/    ingestão do ESP32
│   └── scripts/              seed (condomínio demo) e simulador de ESP32
└── frontend/                 Dashboard (React + Vite + Tailwind 4 + Recharts + Lucide)
    └── src/
        ├── App.tsx           sessão e rotas (#/, #/caixa/:id, #/admin/...)
        ├── pages/            Login, visão do condomínio, detalhe da caixa, administração
        ├── components/       TankVisual, TankCard, HistoryCard, DeviceFormModal, ShapePicker...
        ├── hooks/            useAuth, useRoute, usePolling, useCondominiums
        └── lib/              cliente da API, tipos, formatação pt-BR, API simulada
```

## Frontend

```bash
cd frontend
npm install
npm run dev:mock     # interface com dados simulados, sem backend (logins de teste em src/lib/mock.ts)
npm run dev          # usa a API local (o Vite repassa /api para http://localhost:3333)
npm run build        # gera frontend/dist para servir na VM
```

Em produção o site e a API ficam no mesmo endereço (`https://aquanivel.norum.com.br` e
`https://aquanivel.norum.com.br/api/...`), então `VITE_API_URL` fica vazio e não há CORS.

Para testar o mostrador em vários níveis no modo simulado, rode no console do navegador
`localStorage.setItem('mock-level', '15')` e recarregue (`removeItem` volta ao normal).

## Deploy na VPS (Docker)

Três containers, definidos em `docker-compose.prod.yml`:

| Container | O que faz | Exposto |
|---|---|---|
| `web` | Caddy: serve o dashboard, repassa `/api` para a API e emite o HTTPS (Let's Encrypt) | portas 80 e 443 |
| `api` | API Node.js | só na rede interna |
| `mongo` | MongoDB 7 (dados no volume `aquanivel_mongo-data`) | só na rede interna |

Logs limitados a 30 MB por container; cache do MongoDB limitado (`MONGO_CACHE_GB`).

### 1. DNS

Registro **A** `aquanivel` → IP da VPS. Opcional: `api.aquanivel` para o mesmo IP, usado só no
firmware dos ESP32 (permite mover a API no futuro sem regravar os sensores).

### 2. Preparar a VPS (uma vez)

Ubuntu/Debian, 1 vCPU e 1–2 GB de RAM. O MongoDB 7 exige CPU com AVX (VPS x86 atual ou ARM64).

```bash
curl -fsSL https://get.docker.com | sh                       # Docker + compose
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443 && sudo ufw enable
```

Libere também as portas **80 e 443** no firewall do painel do provedor, se houver.

Com **1 GB de RAM**, crie 2 GB de swap; sem isso o build do site pode ser interrompido por falta
de memória:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 3. Enviar e subir (do seu Windows)

Na pasta do projeto, no PowerShell:

```powershell
.\deploy\enviar.ps1 -Servidor usuario@IP_DA_VPS
```

O script empacota o projeto (sem `node_modules`, `dist` e `.env`), copia por `scp`, extrai em
`~/aquanivel` e roda `deploy/atualizar.sh`, que constrói as imagens e sobe os containers.

**Na primeira vez** o `atualizar.sh` para e cria o `~/aquanivel/.env`. Preencha na VPS:

```bash
nano ~/aquanivel/.env        # ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 8 caracteres)
sh ~/aquanivel/deploy/atualizar.sh
```

Depois de alguns segundos:

```bash
curl -s https://aquanivel.norum.com.br/health      # {"status":"ok","db":true}
```

Entre no site com o `ADMIN_EMAIL`, troque a senha em **Alterar senha** e apague a linha
`ADMIN_PASSWORD` do `.env` (ela só é usada para criar o primeiro administrador).

O certificado HTTPS só é emitido quando o DNS já aponta para a VPS e as portas 80/443 estão
abertas. Acompanhe com
`docker compose -f docker-compose.prod.yml logs -f --tail=100 web api`.

### Atualizar

Rode de novo `.\deploy\enviar.ps1 -Servidor usuario@IP_DA_VPS`. O `.env`, o banco e os certificados
ficam intactos.

### Backup

```bash
sh ~/aquanivel/deploy/backup.sh        # gera ~/aquanivel-backups/aquanivel-AAAAMMDD-HHMM.archive.gz
```

Backup diário às 3h, mantendo os 14 últimos (`crontab -e` na VPS):

```
0 3 * * * sh $HOME/aquanivel/deploy/backup.sh >> $HOME/aquanivel-backups/backup.log 2>&1
```

Restaurar (substitui os dados atuais):

```bash
cd ~/aquanivel && docker compose -f docker-compose.prod.yml exec -T mongo \
  mongorestore --archive --gzip --drop < ~/aquanivel-backups/ARQUIVO.archive.gz
```

Copie os backups para fora da VPS de vez em quando:
`scp usuario@IP_DA_VPS:~/aquanivel-backups/*.gz .`

### Testar sem o hardware

Cadastre uma caixa em **Administração → Caixas**, copie a chave e envie leituras:

```bash
curl -X POST https://aquanivel.norum.com.br/api/v1/telemetry -H "Content-Type: application/json" \
  -d '{"device_id":"ID_DO_SENSOR","api_key":"SUA_CHAVE","distance_cm":50,"rssi":-62,"uptime_s":60}'
```

## Acesso e permissões

| Perfil | Quem | O que faz |
|---|---|---|
| **Administrador** | você (instalador) | Vê tudo; cadastra condomínios, caixas e usuários; calibra e gera chaves |
| **Acesso ao condomínio** | síndico, manutenção, zelador… | Vê só as caixas dos condomínios marcados para ele; não altera nada |

- Um usuário pode ter vários condomínios (ex.: empresa de manutenção que atende mais de um).
- A "função" (Síndico, Manutenção…) é só um rótulo; quem define o acesso é o perfil e os condomínios.
- Desativar um usuário ou redefinir a senha dele encerra as sessões abertas na hora.
- Login por cookie `HttpOnly`/`Secure`/`SameSite=Lax` de 30 dias; senhas com scrypt; 10 tentativas
  erradas por e-mail+IP a cada 15 min; escrita vinda de outro site é recusada (CSRF).
- Organização: **condomínio → torre/bloco (texto livre) → caixa**. A visão geral agrupa por torre.

## Desenvolvimento local

```bash
docker compose up -d               # MongoDB em 127.0.0.1:27017
cd backend
cp .env.example .env               # defina ADMIN_EMAIL e ADMIN_PASSWORD
npm install
npm run dev                        # API em http://localhost:3333
```

Na primeira execução a API cria a coleção `telemetry` como Time Series
(`timeField: "timestamp"`, `metaField: "device_id"`, `granularity: "minutes"`) e os índices.

Dados de exemplo sem hardware:

```bash
npm run seed        # condomínio demo com 2 torres, 4 caixas, 7 dias de leituras e um síndico de teste
npm run simulate    # simula um ESP32 enviando via HTTP a cada 5 s (tempo acelerado)
```

## Endpoints

Todas as rotas (exceto `telemetry`, `auth/login` e `health`) exigem login. **A** = só administrador.

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/health` | Status da API e do banco |
| `POST` | `/api/v1/telemetry` | Ingestão do ESP32 (autenticada pela `api_key` do sensor) |
| `POST` | `/api/v1/auth/login` · `logout` | Entrar / sair (cookie de sessão) |
| `GET` | `/api/v1/auth/me` | Usuário logado |
| `POST` | `/api/v1/auth/password` | Trocar a própria senha |
| `GET` | `/api/v1/condominiums` | Condomínios visíveis ao usuário |
| `POST` `PATCH` `DELETE` | `/api/v1/condominiums[/:id]` | **A** Cadastro de condomínios |
| `GET` | `/api/v1/devices?condominium_id=` | Caixas visíveis, cada uma com a última leitura |
| `GET` | `/api/v1/devices/:id/latest` | Leitura atual + online/offline + Wi-Fi |
| `GET` | `/api/v1/devices/:id/history?range=24h\|7d` | Médias por hora (com mín/máx) |
| `POST` | `/api/v1/devices` | **A** Cadastra caixa; devolve a `api_key` **uma única vez** |
| `PATCH` | `/api/v1/devices/:id/config` | **A** Local, formato, volume e calibração |
| `POST` | `/api/v1/devices/:id/rotate-key` | **A** Gera nova `api_key` |
| `DELETE` | `/api/v1/devices/:id` | **A** Exclui a caixa e o histórico |
| `GET` `POST` `PATCH` | `/api/v1/users[/:id]` | **A** Usuários e condomínios liberados |

### Regras de cálculo

```
altura_util_maxima = total_height_cm - top_margin_cm
altura_agua        = clamp(total_height_cm - distance_cm, 0, altura_util_maxima)
x                  = altura_agua / altura_util_maxima
fração             = curva_do_formato(x)     (percentual do VOLUME, não da altura)
level_percent      = fração * 100
volume_liters      = fração * max_volume_liters
```

- No cadastro, o instalador escolhe o **formato aproximado** da caixa (10 cartões) e digita o
  **volume**. Não é preciso saber medidas do fabricante: o formato define só a curva altura → volume.
- `latest` e `history` recalculam a partir da distância crua com a calibração atual.
- Offline = sem telemetria há mais de `OFFLINE_AFTER_MINUTES` (padrão 10).
- Sinal Wi-Fi: ≥ -55 dBm excelente (4 barras), ≥ -67 bom, ≥ -75 regular, abaixo disso fraco.
- A `api_key` é guardada como hash SHA-256 e comparada em tempo constante.

### Formatos

Definidos em `backend/src/lib/shapes.ts` (curvas) e `frontend/src/lib/shapes.ts` (cartões).
"% do volume" com a água na metade da altura útil:

| # | Formato | Exemplo | Curva | Metade da altura |
|---|---|---|---|---|
| 1 | Caixa tradicional | polietileno 500–2.000 L | tronco de cone, fundo = 87% da boca | 46,5% |
| 2 | Tanque cilíndrico | polietileno 3.000–20.000 L | linear | 50% |
| 3 | Caixa cônica | fibra de vidro | tronco de cone, fundo = 70% da boca | 41,3% |
| 4 | Retangular | concreto | linear | 50% |
| 5 | Slim / modular | alta e estreita | linear | 50% |
| 6 | Cilindro deitado | tanque horizontal, cisterna | segmento circular | 50% |
| 7 | Mais larga embaixo | algumas cisternas | tronco de cone invertido | 54,5% |
| 8 | Tipo taça | elevada, fundo em cone | cone (30% da altura) + cilindro | 37,5% |
| 9 | Esférica | reservatório em bola | 3x² − 2x³ | 50% |
| 10 | Outro / não sei | — | linear | 50% |

## Próximos passos

- Alertas (e-mail/WhatsApp/push) para nível crítico e sensor offline.
- Recuperação de senha por e-mail (hoje o administrador redefine).
- Rate limiting na ingestão e validação do certificado HTTPS no firmware do ESP32.
- Retenção: `TELEMETRY_RETENTION_DAYS` define TTL na criação da coleção; para mudar depois use `collMod`.
