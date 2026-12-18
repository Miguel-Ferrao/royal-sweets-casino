# Deploy no cPanel (Dominios.pt) — Royal Sweets Casino Social

Requisitos: alojamento cPanel com **PHP 8.0+** (extensão `pdo_mysql`) e **MySQL/MariaDB**.
Com sincronização ativa, o progresso (saldo, diamantes, nível, XP, VIP, missões, Slot Tour, boosters, histórico) fica na tua base de dados e é partilhado entre telemóvel e PC.

## Atalho: gerar tudo pronto a subir

```bash
bash scripts/package-cpanel.sh
```

Cria a pasta `cpanel-upload/` (e `royal-sweets-cpanel-upload.zip`) com a estrutura exata abaixo.
Se preferires fazer à mão, segue os passos 1–5.

## 1. Criar a base de dados MySQL

1. cPanel → **Bases de Dados MySQL** → cria uma base (ex.: `royalsweets`) e um utilizador com password forte.
2. Em **Adicionar utilizador à base de dados**, associa o utilizador à base com **Todos os privilégios**.
3. Anota os nomes finais (o cPanel acrescenta o prefixo, ex.: `cpuser_royalsweets` / `cpuser_royal`).

## 2. Importar o esquema (phpMyAdmin)

cPanel → **phpMyAdmin** → seleciona a tua base → separador **Importar** → escolhe [`server/schema.sql`](server/schema.sql) → **Executar**.
Deves ver 4 tabelas: `users`, `user_sessions`, `player_state`, `win_history`.

## 3. Construir o frontend

```bash
npm ci
VITE_API_URL=/api npm run build      # API no mesmo domínio (recomendado)
```

Usa `VITE_API_URL=https://o-teu-dominio.pt/api` apenas se o frontend e a API estiverem em domínios diferentes (ver *CORS* abaixo). Um exemplo está em [`.env.example`](.env.example).

## 4. Ficheiros a subir para `public_html` (ou para a pasta do subdomínio)

CPanel → **Gestor de Ficheiros** (ou FTP) → `public_html/`:

```
public_html/
├── index.html              ← de dist/
├── .htaccess               ← de dist/ (fallback SPA; ativa "Mostrar ficheiros ocultos")
├── favicon.svg, icons.svg  ← de dist/
├── assets/                 ← de dist/assets/ (JS, CSS, imagens)
├── audio/                  ← de dist/audio/
└── api/                    ← de server/api/
    ├── .htaccess           ← bloqueia _bootstrap.php e config.php
    ├── _bootstrap.php
    ├── config.php          ← CRIAR (copiar de config.example.php e preencher)
    ├── config.example.php
    ├── auth/   register.php  login.php  logout.php  me.php
    └── state/  get.php  save.php  import-local.php
```

> Sobe o **conteúdo** de `dist/` (não a pasta `dist` em si). O `schema.sql` **não** deve ficar em `public_html`.

## 5. Configurar `api/config.php`

No servidor, duplica `api/config.example.php` → `api/config.php` e edita:

```php
'DB_HOST' => 'localhost',
'DB_NAME' => 'cpuser_royalsweets',
'DB_USER' => 'cpuser_royal',
'DB_PASS' => 'a-tua-password',
'ALLOWED_ORIGINS' => [],        // vazio = mesmo domínio (sem CORS)
```

Define as permissões do `config.php` para `640` (ou `600`). **Nunca** o publiques no Git (já está no `.gitignore`).

## 6. Testar

1. Abre `https://o-teu-dominio.pt/api/auth/me.php` → deve responder JSON `{"ok":false,"error":"unauthorized",…}` (significa que PHP + API estão a funcionar).
2. Abre o casino → ícone de utilizador no cabeçalho → **Criar conta**.
3. Se já tinhas progresso neste dispositivo, aparece: *“Encontrámos progresso local neste dispositivo (Saldo: X moedas). Queres importar este saldo para a tua conta?”* → **Importar**.
4. No outro dispositivo, entra com o mesmo email: o progresso é carregado automaticamente.

## Como funciona a sincronização

- O jogo **funciona sempre offline/local**; a conta é opcional.
- Com sessão iniciada, o estado é enviado ~1,5 s depois de cada alteração (rodada, prémio, missão, recarga…) e ao fechar/minimizar a app. O estado do servidor é verificado a cada 30 s e ao voltar ao separador.
- **Proteção de conflitos**: se outro dispositivo gravou entretanto, o servidor responde `409` e este dispositivo carrega o estado mais recente (uma cópia de segurança do progresso local fica guardada em `localStorage`).
- Sem ligação, o jogo continua local e volta a sincronizar quando a ligação regressa.
- O progresso local **nunca** é apagado sem confirmação ou sem cópia de segurança.

## Resolução de problemas

| Problema | Solução |
|---|---|
| `500 server_not_configured` | Falta criar `api/config.php`. |
| `503 db_unavailable` | Credenciais/nome da BD errados (lembra-te do prefixo do cPanel) ou utilizador sem privilégios. |
| `401` logo após login | O alojamento remove o cabeçalho `Authorization`. O `.htaccess` já trata disto; a app envia também `X-Auth-Token`, que a API aceita como alternativa. Confirma que o `.htaccess` de `api/` foi enviado. |
| Página em branco / 404 ao recarregar | Falta o `.htaccess` da raiz (ficheiro oculto). |
| Erro CORS | Só acontece com domínios diferentes: adiciona a origem em `ALLOWED_ORIGINS` e usa `VITE_API_URL` absoluto. |
| Versão em GitHub Pages sem conta | Normal: o GitHub Pages não executa PHP — a conta só funciona no alojamento cPanel; lá o jogo corre em modo local. |

## Segurança (nota)

O cliente é a fonte do saldo (jogo social, sem dinheiro real). A API valida tipos e limites máximos, usa PDO com *prepared statements*, `password_hash` (bcrypt), tokens de 256 bits guardados como SHA-256 e sessões com expiração (30 dias, renovável). Usa sempre **HTTPS** (cPanel → *SSL/TLS Status* → AutoSSL).
