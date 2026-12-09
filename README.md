# AquaNível — Monitoramento de Caixas d'Água (MVP)

ESP32 + sensor ultrassônico AJ-SR04M → API Node.js/TypeScript → MongoDB (Time Series) → dashboard React.

```
.
├── docker-compose.yml        MongoDB 7 local (desenvolvimento)
├── deploy.sh                 instala/atualiza tudo na VPS (git + Docker)
├── docker-compose.prod.yml   produção: mongo + backup + api + web (Caddy com HTTPS)
├── deploy/                   Caddyfile, Dockerfile do site, modelo do .env, script de backup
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
│   │       ├── condominiums/ locais (condomínios, edifícios, residências)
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

Tudo roda em Docker, definido em `docker-compose.prod.yml`:

| Container | O que faz | Exposto |
|---|---|---|
| `web` | Caddy: serve o dashboard e repassa `/api` para a API; no modo próprio também emite o HTTPS | portas 80/443 (modo próprio) ou só `WEB_BIND` (modo externo) |
| `api` | API Node.js | só na rede interna |
| `mongo` | MongoDB 7 | só na rede interna |
| `backup` | um backup compactado do banco por dia, guardando os 14 últimos | — |

**Tudo que não pode ser perdido fica em volumes nomeados**, que sobrevivem a rebuild,
`docker compose down` e atualização do código:

| Volume | Conteúdo |
|---|---|
| `aquanivel-mongo-data` | o banco: caixas, leituras, usuários, condomínios, sessões |
| `aquanivel-mongo-config` | metadados internos do MongoDB |
| `aquanivel-backups` | backups diários do banco |
| `aquanivel-caddy-data` | certificados HTTPS e conta Let's Encrypt |
| `aquanivel-caddy-config` | configuração salva pelo Caddy |

Só se perdem com `docker compose down -v` ou `docker volume rm` (nunca usados pelo `deploy.sh`).
O `.env` da VPS fica na pasta do projeto, fora do Git, e o `git pull` não mexe nele.

### 1. DNS

Registro **A** `aquanivel` → IP da VPS. Opcional: `api.aquanivel` para o mesmo IP, usado só no
firmware dos ESP32 (permite mover a API no futuro sem regravar os sensores).

### 2. Instalar (uma vez)

VPS Ubuntu/Debian, 1 vCPU e 1–2 GB de RAM (o MongoDB 7 exige CPU com AVX: qualquer VPS x86
atual ou ARM64). Libere as portas **80 e 443** no firewall do painel do provedor e rode na VPS:

```bash
curl -fsSL https://raw.githubusercontent.com/NicolasFolquenin/Aqua-Nivel/main/deploy.sh | sh
```

O script instala git e Docker se faltarem, baixa o código em `~/aquanivel`, pergunta o domínio
e o seu e-mail, gera uma senha inicial, constrói as imagens e sobe tudo. No fim ele mostra o
login do administrador: **anote a senha** e troque-a em **Alterar senha** depois de entrar.

Com **1 GB de RAM**, crie 2 GB de swap antes, senão o build do site pode faltar memória:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### VPS que já tem outro proxy (ex.: Nginx Proxy Manager)

Se as portas 80/443 já estiverem ocupadas na primeira instalação, o `deploy.sh` usa o modo
**externo** (`MODO_PROXY=externo` no `.env`): o AquaNível não toca nas portas 80/443 e escuta
só em `WEB_BIND` (ex.: `172.17.0.1:8096`, o IP do Docker no host, que o proxy alcança mas a
internet não). No fim ele mostra o que cadastrar no proxy:

| Nginx Proxy Manager → Proxy Hosts → Add | |
|---|---|
| Domain Names | `aquanivel.norum.com.br` |
| Scheme / Forward Hostname / Port | `http` / `172.17.0.1` / `8096` |
| SSL | Request a new SSL Certificate + Force SSL |

Para instalar em outra pasta, por exemplo junto dos outros serviços:

```bash
curl -fsSL https://raw.githubusercontent.com/NicolasFolquenin/Aqua-Nivel/main/deploy.sh | AQUANIVEL_DIR=/opt/servicos/aqua-nivel sh
```

e depois atualize com `/opt/servicos/aqua-nivel/deploy.sh`.

### 3. Atualizar

Depois de enviar mudanças para o GitHub (`git push`), na VPS:

```bash
~/aquanivel/deploy.sh
```

Baixa a versão nova, reconstrói e reinicia. Os volumes (banco, backups, certificados) e o `.env`
ficam intactos.

### Comandos úteis

Rode a partir da pasta da instalação (ex.: `/opt/servicos/aqua-nivel/deploy.sh status`):

```bash
~/aquanivel/deploy.sh status           # containers e saúde
~/aquanivel/deploy.sh logs             # acompanhar os logs (Ctrl+C sai)
~/aquanivel/deploy.sh backup           # backup do banco agora
~/aquanivel/deploy.sh backups          # listar os backups guardados
~/aquanivel/deploy.sh copiar-backups   # copia para ~/aquanivel-backups, para baixar com scp
```

Baixar os backups para o seu computador (guarde cópias fora da VPS):

```powershell
scp usuario@IP_DA_VPS:aquanivel-backups/*.gz .
```

Restaurar um backup (**substitui** os dados atuais):

```bash
cd ~/aquanivel && docker compose -f docker-compose.prod.yml exec -T backup   mongorestore --uri=mongodb://mongo:27017 --archive=/backups/ARQUIVO.archive.gz --gzip --drop
```

### Testar sem o hardware

Cadastre uma caixa em **Administração → Caixas**, copie a chave e envie leituras:

```bash
curl -X POST https://aquanivel.norum.com.br/api/v1/telemetry -H "Content-Type: application/json"   -d '{"device_id":"ID_DO_SENSOR","api_key":"SUA_CHAVE","distance_cm":50,"rssi":-62,"uptime_s":60}'
```

## Acesso e permissões

| Perfil | Quem | O que faz |
|---|---|---|
| **Administrador** | você (instalador) | Vê tudo; cadastra locais, caixas e usuários; calibra e gera chaves |
| **Acesso ao local** | síndico, manutenção, zelador, morador… | Vê só as caixas dos locais marcados para ele; não altera nada |

- Um usuário pode ter vários locais (ex.: empresa de manutenção que atende mais de um).
- A "função" (Síndico, Manutenção…) é só um rótulo; quem define o acesso é o perfil e os locais.
- Desativar um usuário ou redefinir a senha dele encerra as sessões abertas na hora.
- Login por cookie `HttpOnly`/`Secure`/`SameSite=Lax` de 30 dias; senhas com scrypt; 10 tentativas
  erradas por e-mail+IP a cada 15 min; escrita vinda de outro site é recusada (CSRF).
- Organização: **local → torre/área (texto livre) → caixa**. Há três tipos de local, cada um com
  sua aba na administração: **condomínio** (várias torres; a área é a torre/bloco), **edifício**
  (um prédio; a área é cobertura, subsolo…) e **residência** (casa ou cliente avulso). Locais
  antigos sem tipo contam como condomínio. O tipo pode ser trocado na edição do local.
- Caixas sem local só aparecem para administradores ("Caixas sem local" no painel).

## App no celular e notificações

O painel é um **app instalável (PWA)**: no Android, o Chrome oferece "Instalar app" (também no
menu do usuário); no iPhone, Safari → Compartilhar → **Adicionar à Tela de Início**. Abre em tela
cheia, com ícone próprio, e atualiza sozinho a cada deploy.

Notificações (**Web Push**, padrão dos navegadores, sem Firebase nem custo):

- Cada pessoa ativa em **menu do usuário → Notificações** (ou na faixa azul do painel), em cada
  aparelho. No iPhone só funciona com o app instalado na tela de início (iOS 16.4+).
- Avisos: **nível crítico** (≤ 20%) e quando volta a encher, **nível baixo** (≤ 40%, desligado
  por padrão) e **sensor sem comunicação** (mais de `OFFLINE_AFTER_MINUTES`) e quando volta.
  Cada usuário escolhe quais quer; vão para admins e para quem tem acesso ao local da caixa.
- Uma notificação por mudança de estado, com folga de 5 pontos para sair do estado (o sensor
  oscilando em 20/21% não gera um aviso por leitura). Caixas aguardando calibração não avisam nível.
- Ao tocar na notificação, abre a tela da caixa. Sair da conta desliga os avisos naquele aparelho.
- As chaves VAPID são geradas na primeira execução e ficam no banco (coleção `settings`).
  Não apague: as inscrições de todos os aparelhos dependem delas.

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
| `GET` | `/api/v1/condominiums` | Locais visíveis ao usuário (campo `kind`: `condominio`, `edificio`, `residencia`) |
| `POST` `PATCH` `DELETE` | `/api/v1/condominiums[/:id]` | **A** Cadastro de locais |
| `GET` | `/api/v1/devices?condominium_id=` | Caixas visíveis, cada uma com a última leitura |
| `GET` | `/api/v1/devices/:id/latest` | Leitura atual + online/offline + Wi-Fi |
| `GET` | `/api/v1/devices/:id/history?range=24h\|7d` | Médias por hora (com mín/máx) |
| `POST` | `/api/v1/devices` | **A** Cadastra caixa; devolve a `api_key` **uma única vez** |
| `PATCH` | `/api/v1/devices/:id/config` | **A** Local, formato, volume e calibração |
| `POST` | `/api/v1/devices/:id/calibrate-full` | **A** "Caixa cheia agora": a última leitura (recente) vira o nível 100% |
| `POST` | `/api/v1/devices/:id/rotate-key` | **A** Gera nova `api_key` |
| `DELETE` | `/api/v1/devices/:id` | **A** Exclui a caixa e o histórico |
| `GET` `POST` `PATCH` | `/api/v1/users[/:id]` | **A** Usuários e condomínios liberados |
| `GET` | `/api/v1/notifications/vapid-public-key` | Chave pública para inscrever o aparelho |
| `POST` `DELETE` | `/api/v1/notifications/subscriptions` | Liga / desliga as notificações neste aparelho |
| `GET` `PATCH` | `/api/v1/notifications/preferences` | Quais avisos o usuário quer (`critical`, `low`, `offline`) |
| `POST` | `/api/v1/notifications/test` | Envia uma notificação de teste para os aparelhos do usuário |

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
- **Nível 100% pela leitura do sensor.** A instalação é feita com a caixa cheia, então o cadastro
  já nasce com `calibration_pending: true` e a **primeira leitura** do ESP32 vira o nível 100%
  (`top_margin_cm = distance_cm`). Leituras maiores ou iguais a `total_height_cm` não calibram
  (indicam medida ou sensor errado) e a caixa continua aguardando. Para refazer: botão
  "Caixa cheia agora" (usa a última leitura, se recente) ou `PATCH .../config` com
  `calibration_pending: true` (usa a próxima). No cadastro, `calibrate_on_first_reading: false`
  usa o `top_margin_cm` informado.
- Nas telas de cadastro e edição, o instalador vê a **distância medida em cm ao vivo** (atualiza a
  cada 5 s), com avisos de leitura além do fundo, zona cega (< 20 cm) e sensor sem enviar.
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

- Alertas também por e-mail/WhatsApp (hoje: notificação no celular).
- Recuperação de senha por e-mail (hoje o administrador redefine).
- Rate limiting na ingestão e validação do certificado HTTPS no firmware do ESP32.
- Retenção: `TELEMETRY_RETENTION_DAYS` define TTL na criação da coleção; para mudar depois use `collMod`.
