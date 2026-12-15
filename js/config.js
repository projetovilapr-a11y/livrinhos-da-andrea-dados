(function () {
'use strict';

/**
 * Livrinhos da Andréa — Configuração central
 * ---------------------------------------------------------------
 * SEGREDOS: derivam as chaves de criptografia dos livros (AES-256-GCM)
 * e das sessões. Se trocar estes valores, TODOS os livros publicados
 * (.lda) precisam ser reexportados pelo painel.
 */
const CONFIG = {
    /*
     * Senhas do painel (Área Restrita).
     * ---------------------------------------------------------------
     * Cada item é o hash SHA-256 de uma senha. QUALQUER uma delas abre o
     * painel (a ordem não importa e campos vazios são ignorados).
     *
     * Para adicionar/trocar uma senha:
     *   node -e "console.log(require('crypto').createHash('sha256').update('SUA SENHA').digest('hex'))"
     * e cole o resultado na lista abaixo.
     *
     * A professora também pode trocar a senha dentro do painel (vale só
     * neste navegador) — aba "Senhas".
     */
    ADMIN_HASHES: {
        painel: [
            "d080334a29d33add97fc7e95b1f003b91998426478b3af3254226a744e233dd1",
        ],
    },

    /*
     * VERIFICAÇÃO DE ENTRADA DO PAINEL (e-mail de autorização)
     * ---------------------------------------------------------------
     * Quando a senha correta é digitada, o site envia um e-mail para
     * VERIFICACAO.email pedindo autorização (com botões AUTORIZAR /
     * NÃO AUTORIZAR e os dados de onde veio o pedido). Só com o código
     * do e-mail (de 6 dígitos) o painel abre.
     *
     * - ativo: true/false — no painel, aba "Senhas", dá para desligar
     *   (se desligar, a senha entra direto, como antes).
     * - servico: 'formsubmit' (nenhuma configuração, só confirmar o
     *   e-mail uma vez) — ver COMO-USAR-A-NUVEM-GITHUB.md e README.
     */
    VERIFICACAO: {
        ativo: true,
        email: 'projetovilapr@gmail.com',
        servico: 'emailjs',          /* 'emailjs' (recomendado) ou 'formsubmit' */
        expiraMin: 15,
        /* EmailJS: criado em emailjs.com (conta gratuita).Os 3 valores sao
           copiados do painel do EmailJS. Tambem podem ser preenchidos no
           proprio site (tela de login -> "Configurar e-mail"). */
        emailjsChavePublica: 'usNRbn0NaIo6QYn4E',   /* Account -> API Keys -> Public Key */
        emailjsServico: 'service_wlxz9x8',          /* Email Services -> Service ID (Brevo SMTP) */
        emailjsModelo: 'template_bcf8vwk',          /* Email Templates -> Template ID */
    },

    /* Nuvem (repositório privado do GitHub): o backup do site vive lá e é SEMPRE este.
       O token NÃO fica aqui — fica só no navegador de quem usa o painel. */
    NUVEM: {
        dono: 'projetovilapr-a11y',
        repositorio: 'livrinhos-da-andrea-dados',
        ramo: 'main',
        pasta: '',
        /* repositório PUBLICO: o site puxa catálogo e livros DAQUI em tempo
           real. Adicionar/remover livro = arquivo novo no git = todo mundo vê
           em 1-2 min, SEM refazer o site (deploy só quando o código muda). */
        bruto: 'https://raw.githubusercontent.com/projetovilapr-a11y/livrinhos-da-andrea-dados/main',
        /* espelho independente (CDN jsDelivr): a MESMA pasta do repositório,
           em outro endereço. Se a internet da pessoa bloquear o
           raw.githubusercontent (acontece muito no celular), o site tenta o
           espelho e o livro continua abrindo — atualizado igual. */
        espelho: 'https://cdn.jsdelivr.net/gh/projetovilapr-a11y/livrinhos-da-andrea-dados@main',
    },

    // Segredos de criptografia (mude apenas antes da primeira publicação)
    SEGREDOS: {
        cripto: "LDA-vqziL8A5dcLhZB7hDVoSho-Z7EC1GkU_",
        sessao: "zreu2j26-mDO3gmDLdURaIuoU20kHq-i",
        recCode: "NcBdp2I-4BbtTiWVmTYsLasSA0JrarCQ",
    },

    // Parâmetros da cifra dos livros
    CIFRA: {
        algoritmo: 'AES-GCM',
        chaveBits: 256,
        pbkdf2Iteracoes: 150000,
        salt: 'LDA-livros-2026',
    },

    // Onde ficam os dados do site
    // (cada livro/Bobbie Goods tem seu proprio arquivo, carregado sob demanda)
    ARQUIVOS: {
        catalogo: 'js/catalogo-dados.js',
        pastaLivros: 'data/livros/',
        pastaBobbies: 'data/bobbies/',
        extensao: '.js',
    },

    // Versão do formato interno dos dados
    FORMATO_DADOS: 1,

    STORAGE_KEYS: {
        USER: 'lda_user',
        ADMIN_SESSAO: 'lda_admin_sessao',
        MODO_TESTE: 'lda_modo_teste',
        CATALOG_VERSION: 'lda_catalog_version',
        CATALOG_DIRTY: 'lda_catalog_dirty',
        READING_PREFS: 'lda_reading_prefs',
    },

    FAIXAS: ['infantil', 'pre', 'adolescente', 'adulto'],
};

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.CONFIG = CONFIG;


})();
