(function () {

function rascunhosSeguro(v) { return Array.isArray(v) ? v : []; }

'use strict';


/* ---------- CPF (validação de verdade, com dígito verificador) ---------- */
function _soDigitos(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }

function _cpfValido(cpf) {
    const d = _soDigitos(cpf);
    if (d.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(d)) return false;
    let soma = 0;
    for (let i = 0; i < 9; i++) soma += parseInt(d[i], 10) * (10 - i);
    let dig1 = (soma * 10) % 11; if (dig1 === 10) dig1 = 0;
    if (dig1 !== parseInt(d[9], 10)) return false;
    soma = 0;
    for (let i = 0; i < 10; i++) soma += parseInt(d[i], 10) * (11 - i);
    let dig2 = (soma * 10) % 11; if (dig2 === 10) dig2 = 0;
    return dig2 === parseInt(d[10], 10);
}

function _cpfMascara(v) {
    const d = _soDigitos(v).slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return d.slice(0, 3) + '.' + d.slice(3);
    if (d.length <= 9) return d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6);
    return d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-' + d.slice(9, 11);
}

window.LDA = window.LDA || {};
window.LDA.cpfValido = _cpfValido;
window.LDA.cpfMascara = _cpfMascara;
const CONFIG = window.LDA.CONFIG;
const DB = window.LDA.DB;
const KV = window.LDA.KV;
const sha256Hex = window.LDA.sha256Hex;
const encriptarTexto = window.LDA.encriptarTexto;
const desencriptarTexto = window.LDA.desencriptarTexto;
const encriptarParaArquivo = window.LDA.encriptarParaArquivo;
const desencriptarDeArquivo = window.LDA.desencriptarDeArquivo;
const bytesParaBase64 = window.LDA.bytesParaBase64;
const base64ParaBytes = window.LDA.base64ParaBytes;
const hmacHex = window.LDA.hmacHex;
const codificarToken = window.LDA.codificarToken;
const decodificarToken = window.LDA.decodificarToken;
const formatarLivroHTML = window.LDA.formatarLivroHTML;
const validarMetadados = window.LDA.validarMetadados;
const slugificar = window.LDA.slugificar;
const formatarBobbieHTML = window.LDA.formatarBobbieHTML;

/* ---------- EXCLUSOES: apagou, e pra valer ----------
   A exclusao fica registrada aqui para sobreviver a sincronizacao com a
   nuvem ou com o catalogo do site (sem isso, um "restaurar" ou um F5
   ressuscitavam o livro) e para a publicacao REMOVER o arquivo do site. */
async function _lenExclusoes() {
    const l = await KV.get('lda_exclusoes');
    return Array.isArray(l) ? l : [];
}
async function _registrarExclusao(tipo, chave) {
    const k = String(chave || '');
    if (!k) return;
    const l = await _lenExclusoes();
    if (l.some((x) => x.tipo === tipo && x.chave === k)) return;
    l.push({ tipo: tipo, chave: k, em: new Date().toISOString() });
    await KV.set('lda_exclusoes', l);
}
async function _perdoarExclusao(tipo, chave) {
    const k = String(chave || '');
    if (!k) return;
    const l = await _lenExclusoes();
    const nova = l.filter((x) => !(x.tipo === tipo && x.chave === k));
    if (nova.length !== l.length) await KV.set('lda_exclusoes', nova);
}
async function _estaExcluido(tipo, chaves) {
    const l = await _lenExclusoes();
    return (chaves || []).some((c) => c && l.some((x) => x.tipo === tipo && x.chave === String(c)));
}

/* ---------- carregamento de dados EMBUTIDOS no site (sem fetch: funciona em file://) ---------- */
const BASE_JS = (function () {
    try {
        return document.currentScript && document.currentScript.src
            ? document.currentScript.src
            : new URL('api.js', location.href).href;
    } catch (e) { return location.href; }
})();

const _cacheConteudo = new Map();

/* ---------- carregamento de dados ---------- */
/*
 * O site guarda cada livro e cada Bobbie Goods em um arquivo proprio:
 *     data/livros/<slug>.js    ->  window.LDA_DADOS_LIVROS["<slug>"]
 *     data/bobbies/<slug>.js   ->  window.LDA_DADOS_BOBBIES["<slug>"]
 *
 * Eles sao carregados SOB DEMANDA, com <script> (funciona igual em file://
 * e em http://). Assim a home abre leve: so o catalogo (~100 KB) e, quando
 * a pessoa abre um livro, o arquivo daquele livro (~20 KB ou ~4 MB).
 */
const _cacheItens = new Map();

function _gitBruto() {
    /* override manual/teste: string vazia = desliga a puxada do git. */
    const ov = window.LDA_GIT_BRUTO;
    if (typeof ov === 'string') return ov.replace(/\/$/, '');
    /* a puxada do git so vale no site HOSPEDADO: em file:// (duplo clique) e
       em localhost (testes) os arquivos locais sao a verdade — senao o site
       puxaria o catálogo do GitHub onde os testes esperam o local. */
    if (!_hospedado()) return '';
    const c = window.LDA.CONFIG && window.LDA.CONFIG.NUVEM;
    return (c && c.bruto) ? String(c.bruto).replace(/\/$/, '') : '';
}

/* ---------- FONTES DE DADOS (a prova de falha de rede) ----------
   O catálogo e os livros vivem no repositório público. Para um livro
   NUNCA falhar por causa de rede (operadoras de celular bloqueiam o
   endereço do GitHub com frequência), cada dado é buscado em até 3
   fontes, nesta ordem, pulando para a próxima quando uma falha:
     1. o repositório (raw.githubusercontent) — a fonte da verdade;
     2. o espelho jsDelivr (CDN independente, a MESMA pasta do repo);
     3. a cópia publicada junto com o site (sempre alcançável).
   O catálogo tem ainda a 4ª fonte: o arquivo embutido no código. */
function _hospedado() {
    try {
        const hosp = String(location.hostname || '');
        if (location.protocol === 'file:' || hosp === 'localhost' || hosp === '127.0.0.1' || hosp === '') return false;
    } catch (e) { return false; }
    return true;
}

/* espelho independente (jsDelivr): já vem da config; sem ela, deriva do bruto */
function _espelhoGit() {
    if (!_hospedado()) return '';
    const c = window.LDA.CONFIG && window.LDA.CONFIG.NUVEM;
    if (c && c.espelho) return String(c.espelho).replace(/\/$/, '');
    const bruto = _gitBruto();
    if (!bruto) return '';
    const m = bruto.match(/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)/);
    return m ? ('https://cdn.jsdelivr.net/gh/' + m[1] + '/' + m[2] + '@' + m[3]) : '';
}

/* bases na ordem de preferência (sem repetir) */
function _basesGit() {
    const lista = [];
    const b = _gitBruto();
    const e = _espelhoGit();
    if (b) lista.push(b);
    if (e && e !== b) lista.push(e);
    return lista;
}

function _urlLocalItem(pasta, slug) {
    try { return new URL('../data/' + pasta + '/' + slug + '.js', BASE_JS).href; } catch (e) { return ''; }
}

function _urlItemDados(pasta, slug) {
    /* 1a fonte: o repositório (livro novo/atualizado aparece para todo mundo
        sem refazer o site); 2a: o espelho; 3a: a cópia do próprio site. */
    for (const base of _basesGit()) {
        try {
            return new URL('data/' + pasta + '/' + slug + '.js', base + '/').href;
        } catch (e) { /* tenta a próxima */ }
    }
    return _urlLocalItem(pasta, slug);
}

/* TODAS as fontes de um item, na ordem — usada quando a primeira falha */
function _urlsItemDados(pasta, slug) {
    const urls = [];
    for (const base of _basesGit()) {
        try { urls.push(new URL('data/' + pasta + '/' + slug + '.js', base + '/').href); } catch (e) { /* ignora */ }
    }
    const local = _urlLocalItem(pasta, slug);
    if (local) urls.push(local);
    return urls;
}

/* fetch com tempo limite: rede travada não pode segurar o site */
async function _fetchTextoLimite(url, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, ms || 9000);
    try {
        const r = await fetch(url, { cache: 'no-store', signal: ctl.signal });
        if (!r || !r.ok) return null;
        return await r.text();
    } catch (e) { return null; }
    finally { clearTimeout(timer); }
}

/* primeiro texto que responder entre as fontes do repositório */
async function _textoDoGit(arquivo, ms) {
    const urls = [];
    const b = _gitBruto();
    if (b) urls.push(b + '/' + arquivo + '?v=' + Date.now());
    const e = _espelhoGit();
    if (e) urls.push(e + '/' + arquivo);
    try { urls.push(new URL(arquivo, BASE_JS).href); } catch (x) { /* ignora */ }
    for (const u of urls) {
        const t = await _fetchTextoLimite(u, ms || 9000);
        if (t && t.indexOf('window.LDA_') >= 0) return t;
    }
    return null;
}

function _carregarScript(url) {
    return new Promise((resolve) => {
        try {
            const s = document.createElement('script');
            s.src = url;
            s.onload = () => resolve(true);
            s.onerror = () => resolve(false);
            document.head.appendChild(s);
        } catch (e) { resolve(false); }
    });
}

/* carrega (uma vez) o arquivo de um item e devolve {iv, ct} em base64 */
async function _carregarItem(pasta, slug, global) {
    if (!slug) return null;
    const chave = pasta + '/' + slug;
    if (_cacheItens.has(chave)) return _cacheItens.get(chave);
    const promessa = (async () => {
        /* uma fonte só não pode derrubar o livro: tenta repositório, espelho
           e a cópia do site, nesta ordem, até uma responder com o item */
        for (const url of _urlsItemDados(pasta, slug)) {
            const ok = await _carregarScript(url);
            if (!ok) continue;
            const mapa = window[global] || {};
            const item = mapa[slug] || null;
            if (item) return item;
        }
        return null;
    })();
    _cacheItens.set(chave, promessa);
    return promessa;
}

/* legado: site antigo com tudo em js/livros.js e js/bobbies.js */
async function _carregarDados(global, arquivo) {
    if (window[global]) return window[global];
    return new Promise((resolve) => {
        try {
            const s = document.createElement('script');
            s.src = new URL(arquivo, BASE_JS).href;
            s.onload = () => resolve(window[global] || null);
            s.onerror = () => resolve(null);
            document.head.appendChild(s);
        } catch (e) { resolve(null); }
    });
}

async function _conteudoEmbebido(global, arquivo, slug) {
    const mapa = await _carregarDados(global, arquivo);
    if (!mapa) return null;
    return mapa[slug] || null;
}

/* ---------- nuvem (repositório privado no GitHub) ---------- */
/* aplica no navegador o que veio da nuvem: catálogo + conteúdo de cada
   livro/Bobbie Goods. Os itens entram como "oficial" (publicados). */
async function _aplicarDaNuvem(dados) {
    const cat = (dados && dados.catalogo) || null;
    if (!cat || !Array.isArray(cat.livros)) throw new Error('O catálogo da nuvem não tem livros.');

    for (const l of cat.livros) {
        const id = String(l.id);
        if (await _estaExcluido('livro', [id, l.slug])) continue;   /* apagou e pra valer */
        const existente = await DB.getLivro(id);
        if (existente && existente.origem === 'local') continue;  /* edição local manda */
        const livro = {
            id,
            slug: l.slug || id,
            title: l.title,
            age: l.age,
            price: Number(l.price),
            synopsis: l.synopsis || '',
            cover: l.cover || '',
            paginas: l.paginas ?? null,
            autor: l.autor || '',
            bobbie: l.bobbie || null,
            arquivo: null,
            conteudoInlineBase64: null,
            origem: 'oficial',
            criadoEm: l.criadoEm || null,
            editadoEm: l.editadoEm || null,
        };
        await DB.salvarLivro(livro);
        const cifrado = dados.livros && (dados.livros[l.slug] || dados.livros[l.slug + '.js']);
        if (cifrado && cifrado.iv && cifrado.ct) {
            await DB.salvarConteudo(id, { iv: base64ParaBytes(cifrado.iv), ct: base64ParaBytes(cifrado.ct) });
        }
    }

    for (const b of (cat.bobbies || [])) {
        if (!b || !b.slug) continue;
        if (await _estaExcluido('bobbie', [b.slug])) continue;
        const existente = await DB.getBobbie(b.slug);
        if (existente && existente.origem === 'local') continue;
        const cifrado = dados.bobbies && (dados.bobbies[b.slug] || dados.bobbies[b.slug + '.js']);
        const reg = {
            slug: b.slug,
            bookId: b.bookId || null,
            titulo: b.titulo || b.title || 'Bobbie Goods',
            subtitulo: b.subtitulo || '',
            cover: b.cover || '',
            paginas: b.paginas ?? null,
            desenhos: b.desenhos ?? null,
            autor: b.autor || '',
            criadoEm: b.criadoEm || null,
            origem: 'oficial',
        };
        if (cifrado && cifrado.iv && cifrado.ct) {
            reg.iv = base64ParaBytes(cifrado.iv);
            reg.ct = base64ParaBytes(cifrado.ct);
        }
        await DB.salvarBobbie(reg);
    }

    await KV.set('catalogo_sync', { versao: Number(cat.versao) || Date.now(), nuvem: true, em: new Date().toISOString() });
    await KV.set('catalogo_dirty', 0);
    _sincronizaEventos();
    return { livros: cat.livros.length, bobbies: (cat.bobbies || []).length, versao: cat.versao };
}

/* texto do arquivo de um item (formato usado no site) */
function _textoItemDados(global, slug, cifrado) {
    const cabecalho = '/* Arquivo gerado pelo painel da Area Restrita - NAO EDITAR A MAO. */\n';
    return cabecalho +
        'window.' + global + ' = window.' + global + ' || {};\n' +
        'window.' + global + '[' + JSON.stringify(slug) + '] = ' + JSON.stringify(cifrado) + ';\n';
}

/**
 * Livrinhos da Andréa — API do site
 * ------------------------------------------------------------------
 * Camada de negócio sobre IndexedDB + criptografia.
 *
 * Persistência:
 *  - Catálogo e compras ficam no navegador (IndexedDB), sobrevivendo
 *    a recargas e reinícios.
 *  - O catálogo oficial publicado em data/catalogo.json sincroniza
 *    por número de versão: quem visitar o site em qualquer domínio
 *    recebe os livros publicados.
 *  - Backup completo + código de recuperação de conta permitem
 *    levar TUDO (catálogo, contas, compras) para outro domínio.
 */





const K = CONFIG.STORAGE_KEYS;
const FAIXAS = CONFIG.FAIXAS;
const LIMITE_INLINE = 150 * 1024; // conteúdos até 150KB vão dentro do catalogo.json
const USER_TESTE = '__TESTE__';

let _initPromise = null;

/* ========================= helpers ========================= */
const _flag = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) {} },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) {} },
};

function _novoId() {
    return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function _sincronizaEventos() {
    try { window.dispatchEvent(new Event('catalogo-alterado')); } catch (e) {}
}

function _usuarioAtual() {
    try { return JSON.parse(localStorage.getItem(K.USER) || 'null'); } catch (e) { return null; }
}

/* preco como as pessoas digitam ("19,90", "R$ 19,90", " 19.90 ", "1.234,56").
   ANTES: "19,90" virava Number -> NaN e o site RECUSAVA salvar o livro. */
function _preco(valor) {
    if (typeof valor === 'number') return (isFinite(valor) && valor >= 0) ? Math.round(valor * 100) / 100 : null;
    let s = String(valor == null ? '' : valor).trim();
    if (!s) return null;
    s = s.replace(/^R\$\s*/i, '').replace(/[\s\u00A0]/g, '');
    if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(',', '.');
    const n = Number(s);
    return (isFinite(n) && n >= 0) ? Math.round(n * 100) / 100 : null;
}

function _metaLimpa(livro) {
    // metadados que viajam para o catálogo (sem conteúdo)
    const { conteudoBase64, arquivo, ...resto } = livro;
    return resto;
}

/* ========================= API ========================= */
const API = {

    /* -------------------- inicialização -------------------- */
    async init() {
        if (!_initPromise) _initPromise = this._boot();
        return _initPromise;
    },

    async _boot() {
        await this._migrarLegado();
        await this._puxarCatalogoDoGit();
        await this._puxarRegistroDoGit();
        await this._sincronizarCatalogoOficial();
    },

    /* REGISTRO PUBLICO (biblioteca/vendas por CPF) direto do GitHub: a pessoa
       que comprou ve os livros dela em QUALQUER dispositivo. Nao tem e-mail nem
       senha — so CPF + livro + data (dados de cliente nao vao pro repo publico). */
    async _puxarRegistroDoGit() {
        const bruto = _gitBruto();
        if (!bruto) return;
        try {
            const txt = await _textoDoGit('js/registro-dados.js');
            if (!txt) return;
            const m = txt.match(/window.LDA_REGISTRO = ([\s\S]*?);\s*$/);
            if (!m) return;
            const reg = JSON.parse(m[1]);
            if (!reg) return;
            let novasBiblio = 0, novasVendas = 0;

            /* usuarios por CPF (para ligar a compra a conta certa em qualquer aparelho) */
            const usuarios = (await DB.todosUsuarios()).filter(Boolean);
            const porCPF = {};
            for (const u of usuarios) { const c = _soDigitos(u.cpf || u.cpfMascara || ''); if (c) porCPF[c] = u; }

            /* biblioteca: entrada por CPF */
            for (const b of (reg.biblioteca || [])) {
                const cpf = _soDigitos(b.cpf || '');
                const user = cpf ? porCPF[cpf] : null;
                if (!user) continue;
                const minhas = await DB.bibliotecaDoUsuario(user.id);
                const tem = minhas.some(i => String(i.bookId) === String(b.bookId));
                if (!tem) {
                    await DB.salvarItemBiblioteca({
                        id: 'bib-' + cpf + '-' + b.bookId, bookId: String(b.bookId), userId: user.id,
                        date: b.date || new Date().toISOString(),
                    });
                    novasBiblio++;
                }
            }

            /* vendas (KPIs do painel) */
            const vendas = await DB.todasVendas();
            for (const v of (reg.vendas || [])) {
                const tem = vendas.some(x => String(x.bookId) === String(v.bookId) && _soDigitos(x.cpf || '') === _soDigitos(v.cpf || '') && String(x.date).slice(0,19) === String(v.date).slice(0,19));
                if (!tem) {
                    await DB.salvarVenda({
                        id: 'v-' + _soDigitos(v.cpf || '') + '-' + v.bookId + '-' + String(v.date).slice(0,19),
                        bookId: String(v.bookId), userId: v.cpf ? ('cpf:' + _soDigitos(v.cpf)) : 'desconhecido',
                        cpf: _soDigitos(v.cpf || ''), titulo: v.titulo || '', price: Number(v.price) || 0,
                        date: v.date || new Date().toISOString(), test: !!v.teste,
                    });
                    novasVendas++;
                }
            }
            if (novasBiblio || novasVendas) {
                try { window.dispatchEvent(new Event('catalogo-alterado')); } catch (e) {}
            }
        } catch (e) { /* sem internet ou sem registro: segue com o que tem */ }
    },

    /* monta o registro PUBLICO a partir deste navegador (painel -> publicar) */
    async gerarRegistroPublico() {
        const usuarios = (await DB.todosUsuarios()).filter(Boolean);
        const cpfDoUser = {};
        for (const u of usuarios) { cpfDoUser[String(u.id)] = _soDigitos(u.cpf || u.cpfMascara || ''); }
        const biblioteca = [];
        for (const b of (await DB.todaBiblioteca()).filter(Boolean)) {
            const cpf = cpfDoUser[String(b.userId)] || '';
            if (!cpf) continue;
            biblioteca.push({ cpf: cpf, bookId: String(b.bookId), date: b.date || null });
        }
        const vendas = [];
        for (const v of (await DB.todasVendas()).filter(Boolean)) {
            const cpf = _soDigitos(v.cpf || '');
            if (!cpf) continue;
            vendas.push({ cpf: cpf, bookId: String(v.bookId), titulo: v.titulo || '', price: Number(v.price) || 0, date: v.date || null, teste: !!v.test });
        }
        const sync = (await KV.get('catalogo_sync')) || { versao: 0 };
        const versao = Math.max(Number(sync.versao) || 0, Number(await KV.get('catalogo_versao_local')) || 0, 1) + 1;
        return {
            versao,
            atualizadoEm: new Date().toISOString(),
            biblioteca,
            vendas,
        };
    },

    /* catálogo fresquinho do GitHub: adicionar/remover livro no painel muda
       este arquivo, e o site mostra a mudanca em 1-2 min para todo mundo —
       sem deploy nenhum. Sem internet/arquivo: fica com o que ja tem. */
    async _puxarCatalogoDoGit() {
        const bruto = _gitBruto();
        if (!bruto) return;
        /* ?v=: o CDN guarda o arquivo por minutos; o parâmetro novo força a
           resposta fresquinha logo após publicar. Falha numa fonte = tenta a
           próxima (espelho, cópia do site) antes de desistir. */
        const txt = await _textoDoGit('js/catalogo-dados.js');
        if (!txt) return;
        try {
            const m = txt.match(/window\.LDA_CATALOGO = ([\s\S]*?);\s*$/);
            if (!m) return;
            const novo = JSON.parse(m[1]);
            if (novo && Array.isArray(novo.livros)) {
                const atual = window.LDA_CATALOGO || { versao: 0 };
                if (Number(novo.versao) >= Number(atual.versao || 0)) window.LDA_CATALOGO = novo;
            }
        } catch (e) { /* estranho demais: segue com o catálogo embutido */ }
    },

    /* migra contas antigas do localStorage para o IndexedDB */
    async _migrarLegado() {
        try {
            const legado = localStorage.getItem('lda_users');
            const legadoLivros = localStorage.getItem('lda_books');
            const legadoBiblio = localStorage.getItem('lda_library');
            const legadoVendas = localStorage.getItem('lda_sales');
            if (legado) {
                const users = JSON.parse(legado) || [];
                for (const u of users) {
                    const existe = await DB.getUsuarioPorEmail(u.email);
                    if (!existe) await DB.salvarUsuario({ id: u.id || _novoId(), name: u.name || u.name, email: String(u.email).toLowerCase(), password: u.password, criadoEm: u.id ? new Date(u.id).toISOString() : new Date().toISOString() });
                }
                localStorage.removeItem('lda_users');
            }
            if (legadoLivros) {
                const livros = JSON.parse(legadoLivros) || [];
                const atuais = await DB.todosLivros();
                for (const l of livros) {
                    if (!atuais.find(a => String(a.id) === String(l.id))) {
                        await DB.salvarLivro({ ...l, id: String(l.id), origem: 'local', legado: true });
                    }
                }
                localStorage.removeItem('lda_books');
            }
            if (legadoBiblio) {
                const itens = JSON.parse(legadoBiblio) || [];
                const atuais = await DB.todaBiblioteca();
                for (const it of itens) {
                    if (!atuais.find(a => String(a.userId) === String(it.userId) && String(a.bookId) === String(it.bookId))) {
                        await DB.salvarItemBiblioteca({ userId: String(it.userId), bookId: String(it.bookId), date: it.date || new Date().toISOString(), test: false });
                    }
                }
                localStorage.removeItem('lda_library');
            }
            if (legadoVendas) {
                const vendas = JSON.parse(legadoVendas) || [];
                const atuais = await DB.todasVendas();
                for (const v of vendas) {
                    if (!atuais.find(a => a.bookId === String(v.bookId) && a.date === v.date)) {
                        await DB.salvarVenda({ bookId: String(v.bookId), userId: String(v.userId), email: v.email || '', titulo: v.titulo || '', price: v.price ?? null, date: v.date, test: false });
                    }
                }
                localStorage.removeItem('lda_sales');
            }
        } catch (e) { console.warn('Migração legada:', e); }
    },

    /* sincroniza com o catalogo EMBUTIDO no proprio site (js/catalogo-dados.js) */
    async _sincronizarCatalogoOficial() {
        try {
            const oficial = window.LDA_CATALOGO;
            if (!oficial || !Array.isArray(oficial.livros)) return;

            const sync = (await KV.get('catalogo_sync')) || { versao: 0 };
            const dirtyVal = await KV.get('catalogo_dirty');
            const dirty = dirtyVal === 1 || dirtyVal === '1' || dirtyVal === true;
            const versaoArquivo = Number(oficial.versao || 0);

            if (versaoArquivo > sync.versao) {
                for (const l of oficial.livros) {
                    const id = String(l.id);
                    if (await _estaExcluido('livro', [id, l.slug])) continue;
                    const existente = await DB.getLivro(id);
                    // edicao local (dirty) nunca e sobrescrita pelo arquivo do site
                    if (dirty && existente && existente.origem === 'local') continue;
                    const livro = {
                        id, slug: l.slug || id, title: l.title, age: l.age, price: Number(l.price),
                        synopsis: l.synopsis || '', cover: l.cover || '', paginas: l.paginas ?? null,
                        autor: l.autor || '', bobbie: l.bobbie || null,
                        conteudoInlineBase64: l.conteudoInlineBase64 || null,
                        origem: 'oficial', editadoEm: l.editadoEm || null, criadoEm: l.criadoEm || null,
                    };
                    await DB.salvarLivro(livro);
                    // conteudo inline viaja junto - salva ja decodificado
                    if (l.conteudoBase64) {
                        const iv = base64ParaBytes(l.conteudoIVBase64);
                        const ct = base64ParaBytes(l.conteudoBase64);
                        await DB.salvarConteudo(id, { iv, ct });
                        await DB.salvarLivro({ ...livro, conteudoInlineBase64: null });
                    }
                }
                // bobbie goods publicados no site
                for (const b of (oficial.bobbies || [])) {
                    if (!b || !b.slug) continue;
                    if (await _estaExcluido('bobbie', [b.slug])) continue;
                    const existente = await DB.getBobbie(b.slug);
                    if (!existente || existente.origem !== 'local') {
                        await DB.salvarBobbie({ ...b, origem: 'oficial' });
                    }
                }
                await KV.set('catalogo_sync', { versao: versaoArquivo, sincronizadoEm: new Date().toISOString() });
            }
        } catch (e) { console.warn('Catalogo embutido indisponivel - usando dados locais.', e); }
    },

    /* -------------------- catálogo -------------------- */
    /* ATENCAO: KV.get e assincrono — sem await a comparacao sempre daria falso.
       A chave e sempre 'catalogo_dirty' (mesma usada em todas as gravacoes).
       O valor pode ter sido gravado como numero (1) ou como texto ('1'). */
    async temAlteracoesLocais() {
        const v = await KV.get('catalogo_dirty');
        return v === 1 || v === '1' || v === true;
    },

    /* ------- RASCUNHOS (mudanças pra confirmar ou voltar) ------- */
    async listarRascunhos() {
        const r = await KV.get('rascunhos');
        const lista = Array.isArray(r) ? r : [];
        return lista.filter(Boolean);
    },

    async proporMudanca(meta) {
        const rascunhos = await this.listarRascunhos();
        const outros = rascunhos.filter(x => String(x.id) !== String(meta.id || ''));
        outros.push(Object.assign({ propostoEm: new Date().toISOString() }, meta));
        await KV.set('rascunhos', outros);
        return outros.length;
    },

    async confirmarRascunho(id) {
        const rascunhos = await this.listarRascunhos();
        const alvo = rascunhos.find(x => String(x.id) === String(id));
        if (!alvo) throw new Error('Mudança não encontrada (talvez já confirmada).');
        await this.salvarMetadados(alvo);
        await KV.set('rascunhos', rascunhos.filter(x => String(x.id) !== String(id)));
        return alvo;
    },

    async voltarRascunho(id) {
        const rascunhos = await this.listarRascunhos();
        await KV.set('rascunhos', rascuncosSeguro(rascunhos).filter(x => String(x.id) !== String(id)));
        return true;
    },

    async listBooks(filters = {}) {
        let books = await DB.todosLivros();
        books = books.filter(Boolean);
        if (filters.age) books = books.filter(b => b.age === filters.age);
        if (filters.search) {
            const q = filters.search.toLowerCase();
            books = books.filter(b =>
                (b.title || '').toLowerCase().includes(q) ||
                (b.synopsis || '').toLowerCase().includes(q) ||
                (b.autor || '').toLowerCase().includes(q));
        }
        const ordem = FAIXAS;
        books.sort((a, b) => {
            const fa = ordem.indexOf(a.age), fb = ordem.indexOf(b.age);
            if (fa !== fb) return fa - fb;
            return String(b.editadoEm || b.criadoEm || '').localeCompare(String(a.editadoEm || a.criadoEm || ''));
        });
        return books;
    },

    async getBook(id) {
        return DB.getLivro(String(id));
    },

    /* -------------------- livros: CRUD do painel -------------------- */
    async salvarMetadados(meta) {
        meta = Object.assign({}, meta, { price: _preco(meta.price) });   /* "19,90" -> 19.9 ANTES de validar */
        const erros = validarMetadados(meta, FAIXAS);
        if (erros.length) throw new Error(erros[0]);
        const id = meta.id ? String(meta.id) : _novoId();
        const existente = await DB.getLivro(id);
        await _perdoarExclusao('livro', id);
        await _perdoarExclusao('livro', existente?.slug || slugificar(meta.title));
        const livro = {
            id,
            slug: existente?.slug || slugificar(meta.title),
            title: meta.title.trim(),
            age: meta.age,
            price: _preco(meta.price),
            synopsis: (meta.synopsis || '').trim(),
            autor: (meta.autor || '').trim(),
            cover: (meta.cover && String(meta.cover).trim()) || existente?.cover || '',
            paginas: meta.paginas ?? existente?.paginas ?? null,
            arquivo: existente?.arquivo || null,
            conteudoInlineBase64: existente?.conteudoInlineBase64 || null,
            origem: 'local',
            criadoEm: existente?.criadoEm || new Date().toISOString(),
            editadoEm: new Date().toISOString(),
        };
        await DB.salvarLivro(livro);
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        _sincronizaEventos();
        return livro;
    },

    /* NOVO SISTEMA: adiciona livro a partir de um arquivo HTML pronto */
    async adicionarLivroDeArquivo(arquivo, meta) {
        const texto = await arquivo.text();
        const { conteudo, titulo, thumb, numPaginas } = await formatarLivroHTML(texto, { titulo: meta.title });

        const id = meta.id ? String(meta.id) : _novoId();
        const existente = meta.id ? await DB.getLivro(String(meta.id)) : null;
        await _perdoarExclusao('livro', id);
        await _perdoarExclusao('livro', existente?.slug || slugificar(meta.title || titulo));

        const dados = JSON.stringify(conteudo);
        const { iv, ct } = await encriptarTexto(dados);
        await DB.salvarConteudo(id, { iv, ct });

        const livro = {
            id,
            slug: existente?.slug || slugificar(meta.title || titulo),
            title: (meta.title || titulo).trim(),
            age: meta.age,
            price: _preco(meta.price),
            synopsis: (meta.synopsis || '').trim(),
            autor: (meta.autor || '').trim(),
            /* capa escolhida no painel vence a capa tirada automaticamente do livro */
            cover: (meta.cover && String(meta.cover).trim()) || thumb || existente?.cover || '',
            paginas: numPaginas ?? existente?.paginas ?? null,
            arquivo: null,
            conteudoInlineBase64: null,
            origem: 'local',
            criadoEm: existente?.criadoEm || new Date().toISOString(),
            editadoEm: new Date().toISOString(),
        };
        livro.price = _preco(livro.price);
        const erros = validarMetadados(livro, FAIXAS);
        if (erros.length) throw new Error(erros[0]);

        await DB.salvarLivro(livro);
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        _sincronizaEventos();
        return livro;
    },

    async deleteBook(id) {
        const sid = String(id);
        const livroAtual = await DB.getLivro(sid);
        /* remove o Bobbie Goods ligado a este livro (se houver) */
        try {
            const bobbies = (await DB.todosBobbies()).filter(Boolean)
                .filter(b => String(b.bookId) === sid);
            for (const b of bobbies) { await DB.removerBobbie(b.slug); await _registrarExclusao('bobbie', b.slug); }
        } catch (e) { /* segue a remocao do livro */ }
        await DB.removerLivro(sid);
        await DB.removerConteudo(sid);
        /* REGISTRA: sincronizacao nenhuma traz de volta e a publicacao
           remove o arquivo do site de verdade */
        await _registrarExclusao('livro', sid);
        if (livroAtual && livroAtual.slug) await _registrarExclusao('livro', livroAtual.slug);
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        _sincronizaEventos();
    },

    /* -------------------- conteúdo do livro -------------------- */
    async getConteudo(id) {
        const sid = String(id);
        const livro = await DB.getLivro(sid);
        if (!livro) throw new Error('Livro não encontrado.');

        // 1) conteúdo local (adicionado pelo painel)
        const local = await DB.getConteudo(sid);
        if (local && local.iv && local.ct) {
            const texto = await desencriptarTexto({ iv: local.iv, ct: local.ct });
            return JSON.parse(texto);
        }

        // 2) arquivo do item (data/livros/<slug>.js) - carregado so agora
        if (livro.slug) {
            const chave = 'livro:' + livro.slug;
            if (_cacheConteudo.has(chave)) return _cacheConteudo.get(chave);
            let emb = await _carregarItem('livros', livro.slug, 'LDA_DADOS_LIVROS');
            // legado: site antigo com tudo em js/livros.js
            if (!emb) emb = await _conteudoEmbebido('LDA_LIVROS', 'livros.js', livro.slug);
            if (emb) {
                const texto = await desencriptarTexto({
                    iv: base64ParaBytes(emb.iv), ct: base64ParaBytes(emb.ct),
                });
                const obj = JSON.parse(texto);
                _cacheConteudo.set(chave, obj);
                return obj;
            }
        }

        // 3) conteudo inline do catalogo (livros leves publicados)
        if (livro.conteudoInlineBase64) {
            const iv = base64ParaBytes(livro.conteudoIVBase64 || livro.conteudoInlineIVBase64);
            const ct = base64ParaBytes(livro.conteudoInlineBase64);
            const texto = await desencriptarTexto({ iv, ct });
            // cacheia para as próximas leituras
            await DB.salvarConteudo(sid, { iv, ct });
            return JSON.parse(texto);
        }

        // 4) arquivo .lda publicado (servidor HTTP; em file:// o conteudo vem embutido)
        if (livro.arquivo) {
            try {
                const url = new URL(livro.arquivo, new URL('..', BASE_JS)).href;
                const r = await fetch(url, { cache: 'force-cache' });
                if (r.ok) {
                    const buf = await r.arrayBuffer();
                    const texto = await desencriptarDeArquivo(buf);
                    const bytes = new Uint8Array(buf);
                    await DB.salvarConteudo(sid, { iv: bytes.subarray(0, 12), ct: bytes.subarray(12) });
                    return JSON.parse(texto);
                }
            } catch (e) { /* file:// — segue para o legado */ }
        }

        // 4) legado: páginas com imagem/texto dentro do metadado
        if (livro.pages && livro.pages.length) {
            return { formato: 'legado', titulo: livro.title, pages: livro.pages };
        }

        throw new Error('O conteúdo deste livro não está disponível.');
    },

    /* -------------------- Bobbie Goods (livros de colorir) -------------------- */
    /*
     * Gera os arquivos de dados do site (publicação).
     * Novo formato (leve): um arquivo por item em data/livros e data/bobbies.
     * Os arquivos antigos (js/livros.js e js/bobbies.js) continuam sendo
     * gerados como backup/uso antigo.
     */
    async gerarPublicacaoJs() {
        const catLivros = [];
        const mapaLivros = {};
        const itens = [];

        for (const l of (await this.listBooks())) {
            const { conteudoBase64, conteudoInlineBase64, conteudoInlineIVBase64, ...meta } = l;
            catLivros.push(meta);
            const chave = l.slug || l.id;
            const local = await DB.getConteudo(l.id);
            let cifrado = null;
            if (local && local.iv && local.ct) {
                cifrado = { iv: bytesParaBase64(local.iv), ct: bytesParaBase64(local.ct) };
            } else {
                const emb = await _carregarItem('livros', chave, 'LDA_DADOS_LIVROS');
                if (emb && emb.iv && emb.ct) cifrado = { iv: emb.iv, ct: emb.ct };
                else if (window.LDA_LIVROS && window.LDA_LIVROS[chave]) cifrado = window.LDA_LIVROS[chave];
            }
            if (cifrado) {
                mapaLivros[chave] = cifrado;
                itens.push({
                    caminho: 'data/livros/' + chave + '.js',
                    conteudo: _textoItemDados('LDA_DADOS_LIVROS', chave, cifrado),
                });
            }
        }

        const catBobbies = [];
        const mapaBobbies = {};
        for (const b of (await this.listBobbies())) {
            const { iv, ct, ...meta } = b;
            catBobbies.push(meta);
            let cifrado = null;
            if (iv && ct) cifrado = { iv: bytesParaBase64(iv), ct: bytesParaBase64(ct) };
            else {
                const emb = await _carregarItem('bobbies', b.slug, 'LDA_DADOS_BOBBIES');
                if (emb && emb.iv && emb.ct) cifrado = { iv: emb.iv, ct: emb.ct };
                else if (window.LDA_BOBBIES && window.LDA_BOBBIES[b.slug]) cifrado = window.LDA_BOBBIES[b.slug];
            }
            if (cifrado) {
                mapaBobbies[b.slug] = cifrado;
                itens.push({
                    caminho: 'data/bobbies/' + b.slug + '.js',
                    conteudo: _textoItemDados('LDA_DADOS_BOBBIES', b.slug, cifrado),
                });
            }
        }

        const sync = (await KV.get('catalogo_sync')) || { versao: 0 };
        const versao = Math.max(Number(sync.versao) || 0, Number(await KV.get('catalogo_versao_local')) || 0, 1) + 1;
        const cabecalho = '/* Arquivo gerado pelo painel da Area Restrita - NAO EDITAR A MAO. */\n';
        return {
            versao,
            catalogo: cabecalho + 'window.LDA_CATALOGO = ' + JSON.stringify({
                versao: versao, atualizadoEm: new Date().toISOString(), livros: catLivros, bobbies: catBobbies,
            }) + ';\n',
            livros: cabecalho + 'window.LDA_LIVROS = ' + JSON.stringify(mapaLivros) + ';\n',
            bobbies: cabecalho + 'window.LDA_BOBBIES = ' + JSON.stringify(mapaBobbies) + ';\n',
            itens: itens,
        };
    },

    async listBobbies() {
        const lista = await DB.todosBobbies();
        return lista.filter(Boolean);
    },

    /* busca por slug, bookId ou id */
    async getBobbie(ref) {
        const s = String(ref || '');
        if (!s) return null;
        const local = await DB.getBobbie(s);
        if (local) return local;
        const emb = (window.LDA_CATALOGO && window.LDA_CATALOGO.bobbies) || [];
        return emb.find(b => b && (b.slug === s || String(b.bookId) === s || String(b.id) === s)) || null;
    },

    /* descobre o Bobbie Goods ligado a um livro */
    async getBobbieDoLivro(bookId) {
        const id = String(bookId || '');
        if (!id) return null;
        const locais = (await DB.todosBobbies()).filter(Boolean);
        let b = locais.find(x => String(x.bookId) === id);
        if (!b) {
            const emb = (window.LDA_CATALOGO && window.LDA_CATALOGO.bobbies) || [];
            b = emb.find(x => x && String(x.bookId) === id);
        }
        if (!b) {
            const livro = await DB.getLivro(id);
            if (livro && livro.bobbie) b = await this.getBobbie(livro.bobbie);
        }
        return b || null;
    },

    /* devolve o HTML do Bobbie Goods (decifrado, so em memoria) */
    async getConteudoBobbie(slug) {
        const s = String(slug || '');
        if (!s) throw new Error('Bobbie Goods nao informado.');
        const local = await DB.getBobbie(s);
        if (local && local.iv && local.ct) {
            return await desencriptarTexto({ iv: local.iv, ct: local.ct });
        }
        let emb = await _carregarItem('bobbies', s, 'LDA_DADOS_BOBBIES');
        // legado: site antigo com tudo em js/bobbies.js
        if (!emb) emb = await _conteudoEmbebido('LDA_BOBBIES', 'bobbies.js', s);
        if (!emb) throw new Error('O conteudo deste Bobbie Goods nao esta disponivel.');
        return await desencriptarTexto({
            iv: base64ParaBytes(emb.iv), ct: base64ParaBytes(emb.ct),
        });
    },

    /* painel: anexa um Bobbie Goods a um livro */
    async adicionarBobbieDeArquivo(arquivo, meta) {
        const texto = await arquivo.text();
        const info = await formatarBobbieHTML(texto, meta);
        const bookId = String(meta.bookId || '');
        if (!bookId) throw new Error('Informe a qual livro este Bobbie Goods pertence.');
        const slugBobbie = slugificar(info.titulo);
        const { iv, ct } = await encriptarTexto(texto);
        const bobbie = {
            slug: slugBobbie,
            bookId,
            titulo: info.titulo,
            cover: info.cover,
            paginas: info.paginas,
            desenhos: info.desenhos,
            autor: (meta.autor || '').trim(),
            origem: 'local',
            iv, ct,
            criadoEm: new Date().toISOString(),
            editadoEm: new Date().toISOString(),
        };
        await DB.salvarBobbie(bobbie);
        /* se o livro ja tinha um Bobbie Goods com outro nome, remove o antigo
           para nao deixar dois colorir fighting pelo mesmo livro */
        const anteriores = (await DB.todosBobbies()).filter(Boolean)
            .filter(x => String(x.bookId) === bookId && x.slug !== slugBobbie);
        for (const antigo of anteriores) {
            try { await DB.removerBobbie(antigo.slug); } catch (e) {}
        }
        const livro = await DB.getLivro(bookId);
        if (livro) await DB.salvarLivro({ ...livro, bobbie: slugBobbie, editadoEm: new Date().toISOString() });
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        try { window.dispatchEvent(new Event('catalogo-alterado')); } catch (e) {}
        return bobbie;
    },

    async deleteBobbie(slug) {
        const s = String(slug);
        const b = await DB.getBobbie(s);
        if (b && b.bookId) {
            const livro = await DB.getLivro(b.bookId);
            if (livro && livro.bobbie === s) await DB.salvarLivro({ ...livro, bobbie: null });
        }
        await DB.removerBobbie(s);
        await _registrarExclusao('bobbie', s);
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        try { window.dispatchEvent(new Event('catalogo-alterado')); } catch (e) {}
    },

    /* painel: vincula um Bobbie Goods ja existente a um livro */
    async vincularBobbie(slug, bookId) {
        const s = String(slug || '');
        const id = String(bookId || '');
        if (!s || !id) throw new Error('Informe o Bobbie Goods e o livro.');
        const b = await DB.getBobbie(s);
        if (!b) throw new Error('Bobbie Goods nao encontrado.');
        const livro = await DB.getLivro(id);
        if (!livro) throw new Error('Livro nao encontrado.');
        /* um livro so pode ter um Bobbie Goods: solta o anterior */
        const outros = (await DB.todosBobbies()).filter(Boolean)
            .filter(x => String(x.bookId) === id && x.slug !== s);
        for (const o of outros) { try { await DB.removerBobbie(o.slug); } catch (e) {} }
        await DB.salvarBobbie({ ...b, bookId: id, editadoEm: new Date().toISOString() });
        await DB.salvarLivro({ ...livro, bobbie: s, editadoEm: new Date().toISOString() });
        await KV.set('catalogo_dirty', 1);
        await KV.set('catalogo_versao_local', Date.now());
        _sincronizaEventos();
        return true;
    },

    /* -------------------- autenticação -------------------- */
    async register(userData) {
        const email = String(userData.email || '').toLowerCase().trim();
        const password = String(userData.password || '');
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Digite um e-mail válido.');
        if (password.length < 4) throw new Error('A senha precisa ter pelo menos 4 caracteres.');
        const cpf = _soDigitos(userData.cpf);
        if (!cpf) throw new Error('Digite o CPF.');
        if (!_cpfValido(cpf)) throw new Error('CPF inválido — confira os números.');
        const existe = await DB.getUsuarioPorEmail(email);
        if (existe) throw new Error('E-mail já cadastrado.');
        const cpfEmUso = await DB.getUsuarioPorCpf(cpf);
        if (cpfEmUso) throw new Error('Esse CPF já está cadastrado em outra conta.');
        const novo = {
            id: _novoId(),
            name: (userData.name || '').trim() || email.split('@')[0],
            email,
            password: await sha256Hex(password),
            cpf,
            criadoEm: new Date().toISOString(),
        };
        await DB.salvarUsuario(novo);
        return this._iniciarSessao(novo);
    },

    async login(email, password) {
        const usuario = await DB.getUsuarioPorEmail(String(email || '').toLowerCase().trim());
        if (!usuario) throw new Error('Usuário não encontrado.');
        const hash = await sha256Hex(String(password || ''));
        if (usuario.password !== hash) throw new Error('Senha incorreta.');
        return this._iniciarSessao(usuario);
    },

    _iniciarSessao(usuario) {
        _flag.set(K.USER, JSON.stringify({ id: usuario.id, name: usuario.name, email: usuario.email, cpf: usuario.cpf || '', criadoEm: usuario.criadoEm }));
        return usuario;
    },

    logout() { _flag.del(K.USER); },

    getCurrentUser() { return _usuarioAtual(); },

    /* -------------------- modo teste (acesso liberado) -------------------- */
    modoTesteAtivo() { return _flag.get(K.MODO_TESTE, '0') === '1'; },

    async ativarModoTeste() {
        _flag.set(K.MODO_TESTE, '1');
        _sincronizaEventos();
    },

    async desativarModoTeste() {
        _flag.set(K.MODO_TESTE, '0');
        // remove as compras feitas em modo teste (elas são só para testes)
        const biblio = await DB.todaBiblioteca();
        for (const item of biblio) if (item.test) await DB.removerItemBiblioteca(item.id);
        _sincronizaEventos();
    },

    /* -------------------- biblioteca e compras -------------------- */
    async getLibrary() {
        const user = _usuarioAtual();
        if (user) {
            const itens = await DB.bibliotecaDoUsuario(user.id);
            return itens.map(i => String(i.bookId));
        }
        if (this.modoTesteAtivo()) {
            const itens = await DB.bibliotecaDoUsuario(USER_TESTE);
            return itens.map(i => String(i.bookId));
        }
        return [];
    },

    async possuiLivro(id) {
        const ids = await this.getLibrary();
        return ids.includes(String(id));
    },

    /* compra: normal (usuário logado) ou instantânea (modo teste) */
    async purchaseBook(bookId, opcoes = {}) {
        const sid = String(bookId);
        const livro = await DB.getLivro(sid);
        if (!livro) throw new Error('Livro não encontrado.');

        const teste = this.modoTesteAtivo() && !opcoes.real;
        const user = _usuarioAtual();

        if (!teste && !user) throw new Error('Faça login para comprar.');

        const userId = teste ? USER_TESTE : user.id;
        const itens = await DB.bibliotecaDoUsuario(userId);
        if (itens.find(i => String(i.bookId) === sid)) {
            /* já tem o livro: garante que exista um comprovante (sem duplicar) */
            let comprovante = null;
            try {
                const meus = await DB.comprovantesDoUsuario(userId);
                const existente = meus.find(c => String(c.bookId) === sid);
                if (existente) comprovante = existente;
                else {
                    const venda = {
                        bookId: sid, userId, email: teste ? 'modo-teste' : user.email,
                        titulo: livro.title, price: teste ? 0 : livro.price,
                        date: new Date().toISOString(), test: teste,
                    };
                    await DB.salvarVenda(venda);
                    comprovante = await this.gerarComprovante(venda);
                }
            } catch (e) { /* silencioso: o comprovante é bônus */ }
            return { success: true, jaPossuia: true, message: 'Você já possui este livro!', comprovante };
        }

        await DB.salvarItemBiblioteca({ userId, bookId: sid, date: new Date().toISOString(), test: teste });
        const venda = {
            bookId: sid, userId, email: teste ? 'modo-teste' : user.email,
            titulo: livro.title, price: teste ? 0 : livro.price,
            date: new Date().toISOString(), test: teste,
        };
        await DB.salvarVenda(venda);
        const comprovante = await this.gerarComprovante(venda);
        return { success: true, test: teste, comprovante };
    },

    async getSales() { return DB.todasVendas(); },

    /* ---------------- COMPROVANTES DE COMPRA ---------------- */
    /* monta o HTML do comprovante (mascote no canto, dados da compra) */
    comprovanteHTML(dados) {
        const d = dados || {};
        const quando = d.date ? new Date(d.date) : new Date();
        const valor = (d.price === 0 || d.price == null) ? 'Grátis (modo de testes)' : 'R$ ' + Number(d.price).toFixed(2).replace('.', ',');
        const AMP = '&' + 'amp;', LT = '&' + 'lt;', GT = '&' + 'gt;', QUOT = '&' + 'quot;', APOS = '&' + 'apos;';
        const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => (c === '&' ? AMP : c === '<' ? LT : c === '>' ? GT : c === '"' ? QUOT : APOS));
        return [
            '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">',
            '<title>Comprovante de compra — Livrinhos da Andréia</title>',
            '<style>',
            'body{font-family:Arial,Helvetica,sans-serif;background:#FDF6EC;margin:0;padding:24px;color:#3E2A1E}',
            '.folha{max-width:640px;margin:0 auto;background:#fff;border:4px solid #F3E1CB;border-radius:22px;padding:28px;position:relative;overflow:hidden}',
            '.mascote{width:132px;height:auto;flex:0 0 132px;margin-left:16px}',
            'h1{font-size:20px;margin:0 0 4px;color:#125368}',
            '.sub{color:#8a6f5a;font-size:13px;margin-bottom:18px}',
            '.linha{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed #EAD9C4;font-size:14px}',
            '.linha b{color:#125368}',
            '.valor{font-size:26px;font-weight:bold;color:#C24E19;margin:16px 0 4px}',
            '.selo{display:inline-block;background:#E8F5E9;color:#1B7A33;border-radius:999px;padding:5px 14px;font-size:12px;font-weight:bold;margin-top:14px}',
            '.codigo{font-family:monospace;background:#F7EFE3;border-radius:8px;padding:6px 10px;font-size:13px;display:inline-block;margin-top:10px}',
            '.rodape-flex{display:flex;align-items:flex-end;gap:16px;margin-top:20px}',
            '.rodape{font-size:11px;color:#9b8574;flex:1}',
            '@media print{body{background:#fff}.folha{border-color:#ddd}}',
            '</style></head><body><div class="folha">',
            '<img class="mascote" src="../assets/img/esquilo.webp" alt="Mascote Tico" onerror="this.style.display=\'none\'">',
            '<h1>Comprovante de compra</h1>',
            '<div class="sub">Livrinhos da Andréia · Vila dos Sentimentos</div>',
            '<div class="linha"><span>Livro</span><b>' + esc(d.titulo) + '</b></div>',
            '<div class="linha"><span>Comprador</span><b>' + esc(d.nome) + '</b></div>',
            '<div class="linha"><span>CPF</span><b>' + esc(d.cpfFormatado) + '</b></div>',
            '<div class="linha"><span>E-mail</span><b>' + esc(d.email) + '</b></div>',
            '<div class="linha"><span>Data</span><b>' + quando.toLocaleString('pt-BR') + '</b></div>',
            '<div class="linha"><span>Forma</span><b>' + esc(d.forma || 'Cartão (simulado)') + '</b></div>',
            '<div class="valor">' + valor + '</div>',
            '<div class="selo">PAGAMENTO CONFIRMADO</div><br>',
            '<div class="codigo">' + esc(d.codigo) + '</div>',
            '<div class="rodape-flex"><div class="rodape">Este comprovante fica salvo na sua biblioteca (aba Comprovantes) e pode ser baixado de qualquer dispositivo com o mesmo login.<br>Livrinhos da Andréia — todos os sentimentos têm um lugar.</div><img class="mascote" src="../assets/img/esquilo.webp" alt="Mascote Tico" onerror="this.style.display=\'none\'"></div>',
            '</div></body></html>',
        ].join('\n');
    },

    /* cria e guarda o comprovante de uma compra; devolve o HTML */
    async gerarComprovante(venda) {
        const user = _usuarioAtual() || {};
        const codigo = 'LDA-' + String(venda.bookId).toUpperCase().slice(0, 6) + '-' + Date.now().toString(36).toUpperCase().slice(-6);
        const dados = {
            id: 'cmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
            userId: venda.userId || user.id || '',
            nome: user.name || (venda.email || '').split('@')[0] || 'Visitante',
            email: venda.email || user.email || '',
            cpf: user.cpf || '',
            cpfFormatado: user.cpf ? (window.LDA.cpfMascara ? window.LDA.cpfMascara(user.cpf) : user.cpf) : 'não informado',
            titulo: venda.titulo || venda.bookId,
            price: venda.price,
            forma: venda.test ? 'Modo de testes' : 'Cartão (simulado)',
            date: venda.date || new Date().toISOString(),
            codigo,
        };
        const html = this.comprovanteHTML(dados);
        dados.html = html;
        await DB.salvarComprovante(dados);
        return dados;
    },

    async meusComprovantes() {
        const user = _usuarioAtual();
        const lista = user ? await DB.comprovantesDoUsuario(user.id) : await DB.todosComprovantes();
        return lista.sort((a, b) => new Date(b.date) - new Date(a.date));
    },


    /* ---------------- COMPROVANTE EM IMAGEM (PNG) ---------------- */
    _cnvRound(x, X, Y, W, H, R) {
        X.beginPath();
        X.moveTo(x + R, Y);
        X.arcTo(X + W, Y, X + W, Y + H, R);
        X.arcTo(X + W, Y + H, X, Y + H, R);
        X.arcTo(X, Y + H, X, Y, R);
        X.arcTo(X, Y, X + W, Y, R);
        X.closePath();
    },

    _cnvWrap(X, texto, maxLargura) {
        const palavras = String(texto).split(' ');
        const linhas = [];
        let atual = '';
        for (const p of palavras) {
            const teste = atual ? atual + ' ' + p : p;
            if (X.measureText(teste).width > maxLargura && atual) { linhas.push(atual); atual = p; }
            else atual = teste;
        }
        if (atual) linhas.push(atual);
        return linhas;
    },

    async comprovantePNG(dados) {
        const d = dados || {};
        const quando = d.date ? new Date(d.date) : new Date();
        const valor = (d.price === 0 || d.price == null) ? 'Grátis (modo de testes)' : 'R$ ' + Number(d.price).toFixed(2).replace('.', ',');
        const mascote = await new Promise(res => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = () => res(null);
            img.src = '../assets/img/esquilo.webp';
        });

        const W = 780, H = 640;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const X = c.getContext('2d');

        /* fundo */
        X.fillStyle = '#FDF6EC';
        X.fillRect(0, 0, W, H);

        /* cartão */
        const pad = 26;
        X.fillStyle = '#ffffff';
        X.strokeStyle = '#F3E1CB';
        X.lineWidth = 4;
        this._cnvRound(26, X, pad, W - pad * 2, H - pad * 2, 22);
        X.fill(); X.stroke();

        const L = pad + 34;                       /* margem esquerda do conteúdo */
        const R = W - pad - 34;                   /* margem direita */
        let y = pad + 52;

        /* título */
        X.fillStyle = '#125368';
        X.font = 'bold 21px Arial, Helvetica, sans-serif';
        X.textAlign = 'left';
        X.fillText('Comprovante de compra', L, y);
        y += 22;
        X.fillStyle = '#8a6f5a';
        X.font = '12px Arial, Helvetica, sans-serif';
        X.fillText('Livrinhos da Andréia - Vila dos Sentimentos', L, y);
        y += 24;

        /* linhas de dados */
        const linhas = [
            ['Livro', String(d.titulo || '')],
            ['Comprador', String(d.nome || '')],
            ['CPF', String(d.cpfFormatado || 'não informado')],
            ['E-mail', String(d.email || '')],
            ['Data', quando.toLocaleString('pt-BR')],
            ['Forma', String(d.forma || 'Cartão (simulado)')],
        ];
        X.font = '13px Arial, Helvetica, sans-serif';
        for (const [rotulo, valorLinha] of linhas) {
            X.fillStyle = '#3E2A1E';
            X.textAlign = 'left';
            X.fillText(rotulo, L, y);
            X.fillStyle = '#125368';
            X.font = 'bold 13px Arial, Helvetica, sans-serif';
            const disponivel = R - L - 110;
            const txt = valorLinha.length > 60 ? valorLinha.slice(0, 58) + '…' : valorLinha;
            X.fillText(txt, L + 210, y);
            X.font = '13px Arial, Helvetica, sans-serif';
            y += 6;
            X.strokeStyle = '#EAD9C4';
            X.lineWidth = 1;
            X.beginPath(); X.moveTo(L, y); X.lineTo(R, y); X.stroke();
            y += 26;
        }

        /* valor */
        X.fillStyle = '#C24E19';
        X.font = 'bold 30px Arial, Helvetica, sans-serif';
        X.textAlign = 'left';
        X.fillText(valor, L, y + 4);
        y += 44;

        /* selo */
        const seloTxt = 'PAGAMENTO CONFIRMADO';
        X.font = 'bold 11px Arial, Helvetica, sans-serif';
        const largSelo = X.measureText(seloTxt).width + 28;
        X.fillStyle = '#E8F5E9';
        this._cnvRound(12, X, L, y - 16, largSelo, 26, '#1B7A33');
        X.fill();
        X.strokeStyle = '#BFE3C6'; X.lineWidth = 1; X.stroke();
        X.fillStyle = '#1B7A33';
        X.fillText(seloTxt, L + 14, y - 4);

        /* código */
        X.fillStyle = '#F7EFE3';
        const cod = String(d.codigo || '');
        X.font = '12px monospace';
        const largCod = X.measureText(cod).width + 20;
        this._cnvRound(8, X, R - largCod, y - 16, largCod, 26, '#E3D3BC');
        X.fill();
        X.fillStyle = '#6b584a';
        X.fillText(cod, R - largCod + 10, y - 4);
        y += 40;

        /* rodapé: texto à esquerda, mascote à direita (NUNCA sobreposto) */
        const textoRodape = 'Este comprovante fica salvo na sua biblioteca e pode ser baixado de qualquer dispositivo com o mesmo login. Livrinhos da Andréia - todos os sentimentos têm um lugar.';
        X.font = '11px Arial, Helvetica, sans-serif';
        X.fillStyle = '#9b8574';
        X.textAlign = 'left';
        const linhasRodape = this._cnvWrap(X, textoRodape, W - pad * 2 - 34 - 150);
        let yr = H - pad - 30 - (linhasRodape.length - 1) * 15;
        for (const l of linhasRodape) { X.fillText(l, L, yr); yr += 15; }

        /* mascote */
        if (mascote) {
            const mh = 118;
            const mw = mh * (mascote.width / mascote.height || 1);
            X.drawImage(mascote, R - mw, H - pad - mh - 14, mw, mh);
        }

        return c.toDataURL('image/png');
    },

    baixarComprovanteImagem(dados) {
        const nome = 'comprovante-' + String(dados.titulo || 'livro').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '.png';
        const a = document.createElement('a');
        a.href = dados.png;
        a.download = nome;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    },
    /* baixa o comprovante (HTML) de uma compra */
    baixarComprovante(dados) {
        const nome = 'comprovante-' + String(dados.titulo || 'livro').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '.html';
        const blob = new Blob([dados.html], { type: 'text/html;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = nome;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },

    /* -------------------- nuvem (GitHub) -------------------- */
    aplicarDaNuvem: _aplicarDaNuvem,

    /* -------------------- área restrita (painel) -------------------- */
    /*
     * Senhas do painel:
     *  - CONFIG.ADMIN_HASHES.painel = lista de hashes SHA-256 (js/config.js)
     *  - qualquer uma das senhas da lista abre o painel, em qualquer ordem
     *  - a professora pode trocar a senha dentro do painel (fica salva neste
     *    navegador, em IndexedDB, e vale enquanto o site estiver no mesmo
     *    computador/navegador) ou trocar o hash em js/config.js (vale para
     *    todo mundo, em qualquer dispositivo).
     */
    async _hashesPainel() {
        const lista = [];
        // senhas trocadas pela professora dentro do painel: quando existem,
        // elas SUBSTITUEM as do site (a senha antiga deixa de valer)
        try {
            const extras = await KV.get('admin_senhas');
            if (Array.isArray(extras) && extras.length) {
                for (const h of extras) if (h) lista.push(String(h).toLowerCase());
                return lista;
            }
        } catch (e) { /* sem IndexedDB: usa so o config */ }
        const cfg = (CONFIG.ADMIN_HASHES || {});
        if (Array.isArray(cfg.painel)) {
            for (const h of cfg.painel) if (h) lista.push(String(h).toLowerCase());
        }
        // compatibilidade com a configuracao antiga (password1/2/3)
        for (const chave of ['password1', 'password2', 'password3']) {
            if (cfg[chave]) lista.push(String(cfg[chave]).toLowerCase());
        }
        return lista;
    },

    /* SÓ confere a senha — NÃO abre a sessão (usado antes do e-mail de verificação) */
    async validarSenhaAdmin(senhas) {
        const lista = (Array.isArray(senhas) ? senhas : [senhas])
            .map(s => String(s == null ? '' : s).trim())
            .filter(s => s.length > 0);
        if (!lista.length) throw new Error('Digite a senha do painel.');
        const aceitos = await this._hashesPainel();
        if (!aceitos.length) throw new Error('Nenhuma senha configurada neste site.');
        const hashes = await Promise.all(lista.map(s => sha256Hex(s)));
        const valida = hashes.some(h => aceitos.includes(String(h).toLowerCase()));
        if (!valida) throw new Error('Senha incorreta! Tente de novo (a senha não diferencia maiúsculas).');
        return true;
    },

    /* confere a senha E abre a sessão (só chamar DEPOIS do código do e-mail) */
    async loginAdmin(senhas) {
        await this.validarSenhaAdmin(senhas);
        const token = await hmacHex('painel|' + new Date().toDateString(), CONFIG.SEGREDOS.sessao);
        sessionStorage.setItem(K.ADMIN_SESSAO, token);
        return true;
    },

    /* troca a senha do painel (salva neste navegador) */
    async definirSenhasPainel(senha) {
        const s = String(senha || '').trim();
        if (s.length < 4) throw new Error('A senha precisa ter pelo menos 4 caracteres.');
        const hash = String(await sha256Hex(s)).toLowerCase();
        await KV.set('admin_senhas', [hash]);
        return true;
    },

    /* volta a usar as senhas do js/config.js */
    async restaurarSenhasPainel() {
        await KV.del('admin_senhas');
        return true;
    },

    /* situacao das senhas (mostrada no painel) */
    async statusSenhasPainel() {
        const extras = await KV.get('admin_senhas');
        const cfg = (CONFIG.ADMIN_HASHES || {});
        const doConfig = Array.isArray(cfg.painel) ? cfg.painel.length : Object.keys(cfg).filter(k => k.startsWith('password')).length;
        return {
            doConfig: doConfig,
            trocadas: Array.isArray(extras) ? extras.length : 0,
            origem: (Array.isArray(extras) && extras.length) ? 'trocadas neste navegador' : 'js/config.js',
        };
    },

    async sessaoAdminValida() {
        const token = sessionStorage.getItem(K.ADMIN_SESSAO);
        if (!token) return false;
        const esperado = await hmacHex('painel|' + new Date().toDateString(), CONFIG.SEGREDOS.sessao);
        return token === esperado;
    },

    logoutAdmin() { sessionStorage.removeItem(K.ADMIN_SESSAO); },

    /* -------------------- publicação (salvar no código do site) -------------------- */
    async _conteudoExportavel(id) {
        const local = await DB.getConteudo(String(id));
        if (local && local.iv && local.ct) {
            return { iv: local.iv, ct: local.ct };
        }
        const livro = await DB.getLivro(String(id));
        if (livro && livro.conteudoInlineBase64) {
            return { iv: base64ParaBytes(livro.conteudoInlineIVBase64 || livro.conteudoIVBase64), ct: base64ParaBytes(livro.conteudoInlineBase64) };
        }
        return null;
    },

    /* Gera o objeto do catalogo.json oficial com TODOS os livros */
    async gerarCatalogoParaPublicacao() {
        const livros = await DB.todosLivros();
        const sync = (await KV.get('catalogo_sync')) || { versao: 0 };
        const versao = Math.max(Number(sync.versao) || 0, Number(await KV.get('catalogo_versao_local')) || 0, 1) + 1;
        const saida = [];
        for (const l of livros.filter(Boolean)) {
            const meta = _metaLimpa(l);
            const cont = await this._conteudoExportavel(l.id);
            const item = { ...meta };
            if (cont) {
                const total = cont.iv.length + cont.ct.length;
                if (total <= LIMITE_INLINE) {
                    item.conteudoInlineBase64 = bytesParaBase64(cont.ct);
                    item.conteudoInlineIVBase64 = bytesParaBase64(cont.iv);
                    item.arquivo = null;
                } else {
                    item.arquivo = 'data/livros/' + (l.slug || l.id) + CONFIG.ARQUIVOS.extensao;
                    item.conteudoInlineBase64 = null;
                    item.conteudoInlineIVBase64 = null;
                }
            } else if (l.arquivo) {
                item.arquivo = l.arquivo; // já publicado, mantém a referência
            }
            saida.push(item);
        }
        return { versao, atualizadoEm: new Date().toISOString(), livros: saida };
    },

    /* lista de .lda que precisam ser publicados */
    async livrosPendentesPublicacao() {
        const livros = await DB.todosLivros();
        const pendentes = [];
        for (const l of livros.filter(Boolean)) {
            const cont = await this._conteudoExportavel(l.id);
            if (!cont) continue;
            const total = cont.iv.length + cont.ct.length;
            if (total > LIMITE_INLINE) {
                pendentes.push({ id: l.id, slug: l.slug || l.id, titulo: l.title, conteudo: cont });
            }
        }
        return pendentes;
    },

    /* exporta um .lda no formato de arquivo (IV+ct) */
    async gerarArquivoLda(conteudo) {
        const bytes = new Uint8Array(conteudo.iv.length + conteudo.ct.length);
        bytes.set(new Uint8Array(conteudo.iv), 0);
        bytes.set(new Uint8Array(conteudo.ct), conteudo.iv.length);
        return bytes;
    },

    async concluirPublicacao() {
        const cat = await this.gerarCatalogoParaPublicacao();
        await KV.set('catalogo_dirty', 0);
        await KV.set('catalogo_sync', { versao: cat.versao, sincronizadoEm: new Date().toISOString() });
        _sincronizaEventos();
        return cat;    },

    /* -------------------- backup completo (troca de domínio) -------------------- */
    async exportarBackup() {
        const livros = [];
        for (const l of (await DB.todosLivros()).filter(Boolean)) {
            const cont = await this._conteudoExportavel(l.id);
            livros.push({
                ..._metaLimpa(l),
                conteudoIVBase64: cont ? bytesParaBase64(cont.iv) : null,
                conteudoBase64: cont ? bytesParaBase64(cont.ct) : null,
            });
        }
        const usuarios = (await DB.todosUsuarios()).filter(Boolean).map(u => ({ ...u }));
        const biblioteca = (await DB.todaBiblioteca()).filter(Boolean);
        const vendas = (await DB.todasVendas()).filter(Boolean);
        return {
            tipo: 'backup-livrinhos-da-andrea',
            v: CONFIG.FORMATO_DADOS,
            geradoEm: new Date().toISOString(),
            catalogo: { versao: (await KV.get('catalogo_versao_local')) || Date.now(), livros },
            usuarios, biblioteca, vendas,
        };
    },

    async importarBackup(dados) {
        if (!dados || dados.tipo !== 'backup-livrinhos-da-andrea') throw new Error('Arquivo não é um backup do Livrinhos da Andréa.');
        if (dados.v > CONFIG.FORMATO_DADOS) throw new Error('Este backup é de uma versão mais nova do site.');

        let adicionados = 0, restaurados = 0;
        for (const l of dados.catalogo?.livros || []) {
            const id = String(l.id);
            const atual = await DB.getLivro(id);
            const item = {
                id, slug: l.slug || id, title: l.title, age: l.age, price: Number(l.price),
                synopsis: l.synopsis || '', cover: l.cover || '', paginas: l.paginas ?? null,
                autor: l.autor || '', arquivo: l.arquivo || null, conteudoInlineBase64: null,
                origem: 'local', criadoEm: l.criadoEm || null, editadoEm: l.editadoEm || new Date().toISOString(),
            };
            if (!atual) adicionados++;
            await DB.salvarLivro(item);
            if (l.conteudoBase64 && l.conteudoIVBase64) {
                await DB.salvarConteudo(id, { iv: base64ParaBytes(l.conteudoIVBase64), ct: base64ParaBytes(l.conteudoBase64) });
            }
        }
        for (const u of dados.usuarios || []) {
            if (u && u.email && !(await DB.getUsuarioPorEmail(u.email))) await DB.salvarUsuario(u);
        }
        const biblioAtual = await DB.todaBiblioteca();
        for (const it of dados.biblioteca || []) {
            if (!it || !it.bookId) continue;
            if (!biblioAtual.find(a => String(a.userId) === String(it.userId) && String(a.bookId) === String(it.bookId))) {
                await DB.salvarItemBiblioteca({ userId: String(it.userId), bookId: String(it.bookId), date: it.date || new Date().toISOString(), test: !!it.test });
                restaurados++;
            }
        }
        const vendasAtuais = await DB.todasVendas();
        for (const v of dados.vendas || []) {
            if (!vendasAtuais.find(a => a.bookId === String(v.bookId) && a.date === v.date)) {
                await DB.salvarVenda({ ...v, bookId: String(v.bookId) });
            }
        }
        await KV.set('catalogo_dirty', 1);
        _sincronizaEventos();
        return { livros: adicionados, biblioteca: restaurados };
    },

    /* -------------------- código de recuperação da conta -------------------- */
    async gerarCodigoRecuperacao() {
        const user = _usuarioAtual();
        if (!user) throw new Error('Faça login primeiro.');
        const itens = await DB.bibliotecaDoUsuario(user.id);
        const livros = itens.filter(i => !i.test).map(i => String(i.bookId));
        const payload = { email: user.email, nome: user.name, livros, v: 1 };
        payload.mac = await hmacHex(user.email + '|' + livros.join(','), CONFIG.SEGREDOS.recCode);
        return codificarToken(payload);
    },

    async restaurarCodigoRecuperacao(codigo) {
        const user = _usuarioAtual();
        if (!user) throw new Error('Faça login antes de restaurar.');
        const dados = decodificarToken(codigo);
        if (dados.email !== user.email) throw new Error('Este código pertence a outro e-mail (' + dados.email + ').');
        const mac = await hmacHex(dados.email + '|' + (dados.livros || []).join(','), CONFIG.SEGREDOS.recCode);
        if (mac !== dados.mac) throw new Error('Código de recuperação inválido ou corrompido.');
        let restaurados = 0;
        const atuais = await DB.bibliotecaDoUsuario(user.id);
        for (const id of dados.livros || []) {
            if (!atuais.find(a => String(a.bookId) === String(id))) {
                await DB.salvarItemBiblioteca({ userId: user.id, bookId: String(id), date: new Date().toISOString(), test: false });
                restaurados++;
            }
        }
        return { restaurados };
    },

    /* -------------------- utilidades -------------------- */
    async importarCatalogoOficial(jsonTexto) {
        const dados = JSON.parse(jsonTexto);
        const ok = dados && Array.isArray(dados.livros) && dados.livros.every(l =>
            l && l.id != null && typeof l.title === 'string' && FAIXAS.includes(l.age) && typeof l.price === 'number');
        if (!ok) throw new Error('Arquivo inválido: não parece um catálogo do Livrinhos da Andréa.');
        return this.importarBackup({
            tipo: 'backup-livrinhos-da-andrea', v: CONFIG.FORMATO_DADOS,
            catalogo: { livros: dados.livros.map(l => ({ ...l, conteudoBase64: l.conteudoBase64, conteudoIVBase64: l.conteudoIVBase64 })) },
            usuarios: [], biblioteca: [], vendas: [],
        });
    },

    /* compat: exportar catálogo como arquivo (agora = publicação) */
    async exportarCatalogo() {
        return this.gerarCatalogoParaPublicacao();
    },
};

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.API = API;


})();
