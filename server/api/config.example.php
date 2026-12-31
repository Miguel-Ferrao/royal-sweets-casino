<?php
/**
 * Royal Sweets Casino Social — configuração da API.
 *
 * 1. Copia este ficheiro para `config.php` (na mesma pasta).
 * 2. Preenche as credenciais MySQL criadas no cPanel.
 * 3. NUNCA publiques o `config.php` (está no .gitignore).
 */

declare(strict_types=1);

return [
    // --- Base de dados (cPanel > Bases de Dados MySQL) ---
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'cpaneluser_royalsweets',
    'DB_USER' => 'cpaneluser_royal',
    'DB_PASS' => 'altera-esta-password',

    // --- CORS ---
    // Se o frontend e a API estão no MESMO domínio (recomendado), podes deixar vazio.
    // Só é necessário se o frontend estiver noutro domínio (ex.: GitHub Pages).
    'ALLOWED_ORIGINS' => [
        // 'https://o-teu-dominio.pt',
        // 'https://www.o-teu-dominio.pt',
        // 'https://miguel-ferrao.github.io',
    ],

    // --- Sessões ---
    'SESSION_TTL_DAYS' => 30,

    // --- Limites de segurança (valores máximos aceites no estado sincronizado) ---
    // MAX_COINS é ignorado: a API usa sempre o teto técnico 1e30 (DECIMAL(38,2)); valores antigos
    // (1e12, 1e14 = 100T, 9e15) bloqueavam o sync de saldos legítimos.
    'MAX_COINS'    => 1.0e30,
    'MAX_DIAMONDS' => 100000000,
    'MAX_LEVEL'    => 1000,

    // --- Administradores (atalho de gestão de saldo) ---
    // Apenas utilizadores com email em ADMIN_EMAILS ou ID em ADMIN_USER_IDS têm acesso admin.
    'ADMIN_EMAILS'   => ['djmigasf@gmail.com'],
    'ADMIN_USER_IDS' => [],

    // Define true apenas para depurar (mostra mensagens de erro SQL na resposta).
    'DEBUG' => false,
];
