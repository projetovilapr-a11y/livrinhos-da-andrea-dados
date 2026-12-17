/* ==================================================================
 * NUVEM PROXY — o trampe com o cofre do token (Cloudflare Pages Function)
 * ------------------------------------------------------------------
 * O token do GitHub NUNCA existe neste arquivo. Quando o site está
 * publicado com o "cofre" (a Pages Function em /api/nuvem), o token
 * mora no servidor e o painel publica em QUALQUER dispositivo só com
 * a senha de sempre — sem colar token em cada aparelho.
 *
 * Se o cofre não existir (site antigo, teste local), o painel continua
 * do jeito de sempre: token colado no navegador (aba Nuvem).
 *
 * Este arquivo só é carregado no painel da professora.
 * ================================================================== */
(function () {
'use strict';

var BASE = '/api/nuvem';
var CHAVE_SESSAO = 'lda_proxy_sessao';
var TIMEOUT_MS = 120000;

var estado = {
    disponivel: false,      /* o cofre existe e o token do servidor está configurado */
    verificado: false,
    conferindo: null,       /* promessa do ping em andamento (evita repetir) */
    ultimoErro: '',
};

/* o cofre só existe no site publicado (http/https); em file:// (duplo clique)
   e em localhost (testes) o painel usa o modo clássico — e pingar daria erro
   de CORS no console sem motivo. */
function _podeUsarCofre() {
    try {
        if (location.protocol === 'file:') return false;
        const h = String(location.hostname || '');
        if (h === 'localhost' || h === '127.0.0.1' || h === '') return false;
    } catch (e) { return false; }
    return true;
}

/* ---------------- sessão (só nesta aba, some ao fechar) ---------------- */
function sessaoSalva() {
    try { return JSON.parse(sessionStorage.getItem(CHAVE_SESSAO) || 'null'); } catch (e) { return null; }
}
function sessaoValida() {
    var s = sessaoSalva();
    return !!(s && s.token && Number(s.expiraEm) > Date.now() + 60000);
}
function guardarSessao(s) {
    try { sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); } catch (e) { /* modo privativo: sessão vale só nesta página */ }
}
function limparSessao() { try { sessionStorage.removeItem(CHAVE_SESSAO); } catch (e) {} }

/* ---------------- chamadas ao cofre ---------------- */
function fetchJson(rota, corpo, token, ms) {
    return new Promise(function (resolve, reject) {
        var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms || TIMEOUT_MS) : null;
        var opcoes = {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(corpo || {}),
        };
        if (token) opcoes.headers['x-sessao'] = token;
        if (ctl) opcoes.signal = ctl.signal;
        fetch(BASE + '/' + rota, opcoes).then(async function (r) {
            if (timer) clearTimeout(timer);
            var j = null;
            try { j = await r.json(); } catch (e) { j = null; }
            if (!r.ok) {
                var err = new Error((j && j.erro) || ('erro ' + r.status + ' no cofre'));
                err.status = r.status;
                reject(err);
                return;
            }
            resolve(j || {});
        }).catch(function (e) {
            if (timer) clearTimeout(timer);
            reject(new Error('não consegui falar com o cofre do site (' + (e && e.message ? e.message : 'falha de rede') + ')'));
        });
    });
}

function ping() {
    if (estado.verificado) return Promise.resolve(estado.disponivel);
    if (estado.conferindo) return estado.conferindo;
    if (!_podeUsarCofre()) {
        estado.verificado = true;
        estado.disponivel = false;
        estado.ultimoErro = 'endereço sem cofre (modo clássico)';
        return Promise.resolve(false);
    }
    estado.conferindo = fetch(BASE + '/ping', { cache: 'no-store' })
        .then(async function (r) {
            var j = null;
            try { j = await r.json(); } catch (e) { j = null; }
            estado.disponivel = !!(j && j.ok && j.proxy);
            if (!estado.disponivel) estado.ultimoErro = (j && j.motivo) || 'cofre indisponível';
            return estado.disponivel;
        })
        .catch(function () { estado.disponivel = false; estado.ultimoErro = 'sem resposta'; return false; })
        .then(function (ok) { estado.verificado = true; estado.conferindo = null; return ok; });
    return estado.conferindo;
}

/* ---------------- senha -> sessão ---------------- */
function pedirSenha(motivo) {
    return new Promise(function (resolve) {
        var fundo = document.createElement('div');
        fundo.style.cssText = 'position:fixed;inset:0;background:rgba(40,25,15,.55);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px;';
        var caixa = document.createElement('div');
        caixa.style.cssText = 'background:#fff;border:4px solid #f3e3c3;border-radius:20px;max-width:380px;width:100%;padding:22px;font-family:var(--fonte-texto, system-ui);box-shadow:0 12px 40px rgba(0,0,0,.25);';
        caixa.innerHTML =
            '<h3 style="margin:0 0 6px;font-family:var(--fonte-titulo, system-ui);color:#5b3a26;">🔐 Confirme sua senha</h3>' +
            '<p style="margin:0 0 12px;font-size:.9rem;color:#7a6a5a;">' + (motivo || 'A publicação é autorizada no servidor com a senha do painel. Ela não é guardada neste navegador.') + '</p>' +
            '<input type="password" id="proxy-senha" placeholder="Senha do painel" autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:12px;border:2px solid #e5d5bd;border-radius:12px;font-size:1rem;margin-bottom:12px;">' +
            '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
            '<button type="button" data-acao="cancelar" style="padding:10px 16px;border-radius:999px;border:none;background:#f0e6d8;color:#5b3a26;font-weight:700;cursor:pointer;">Cancelar</button>' +
            '<button type="button" data-acao="ok" style="padding:10px 16px;border-radius:999px;border:none;background:#e98aa0;color:#fff;font-weight:700;cursor:pointer;">Confirmar</button>' +
            '</div>' +
            '<p data-erro style="color:#a33;font-size:.85rem;margin:10px 0 0;min-height:1em;"></p>';
        fundo.appendChild(caixa);
        document.body.appendChild(fundo);
        var campo = caixa.querySelector('#proxy-senha');
        setTimeout(function () { campo.focus(); }, 50);
        function fechar(valor) { if (fundo.parentNode) fundo.parentNode.removeChild(fundo); resolve(valor); }
        caixa.addEventListener('click', function (e) {
            var acao = e.target && e.target.getAttribute && e.target.getAttribute('data-acao');
            if (acao === 'cancelar') fechar(null);
            if (acao === 'ok') fechar(campo.value || '');
        });
        campo.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') fechar(campo.value || '');
            if (e.key === 'Escape') fechar(null);
        });
    });
}

async function sessao(senha) {
    var r = await fetchJson('sessao', { senha: senha });
    guardarSessao({ token: r.token, expiraEm: Number(r.expiraEm) || 0 });
    return r;
}

/* garante sessão válida; se preciso, pede a senha (uma vez) */
async function garantirSessao(motivo) {
    if (sessaoValida()) return sessaoSalva().token;
    if (!(await ping())) throw new Error('a nuvem segura não está disponível neste endereço — use a aba Nuvem e cole o token (modo clássico)');
    var senha = await pedirSenha(motivo);
    if (!senha) throw new Error('publicação cancelada — a senha não foi confirmada');
    var s = await sessao(senha);
    return s.token;
}

/* chamada autenticada: se a sessão expirar no meio, pede a senha uma vez e repete */
async function chamar(rota, corpo, ms) {
    var token = await garantirSessao();
    try {
        return await fetchJson(rota, corpo, token, ms);
    } catch (e) {
        if (e && e.status === 401) {
            limparSessao();
            /* o motivo entra no próximo pedido de senha (ex.: "senha incorreta") */
            token = await garantirSessao(e && e.message ? e.message : '');
            return await fetchJson(rota, corpo, token, ms);
        }
        throw e;
    }
}

/* ---------------- operações (espelho do nuvem-github.js) ---------------- */
function _arq(arq) {
    return {
        caminho: arq.caminho || arq.nome || '',
        conteudo: arq.conteudo !== undefined ? arq.conteudo : arq.dados,
    };
}

async function enviar(arquivos, mensagem, opcoes) {
    var lista = Array.isArray(arquivos) ? arquivos : [];
    var remover = (opcoes && opcoes.remover) || [];
    if (!lista.length && !remover.length) throw new Error('nada para publicar');
    var arvore = [];
    for (var i = 0; i < lista.length; i++) {
        var a = _arq(lista[i]);
        if (!a.caminho || a.conteudo === undefined) throw new Error('arquivo inválido no pacote');
        var r = await chamar('blob', { caminho: a.caminho, conteudo: String(a.conteudo) });
        arvore.push({ caminho: a.caminho, sha: r.sha });
    }
    for (var j = 0; j < remover.length; j++) arvore.push({ caminho: remover[j], apagar: true });
    var c = await chamar('commit', { arvore: arvore, mensagem: mensagem || 'Publicação do painel' });
    return { arquivos: arvore.filter(function (x) { return x.sha; }).length, commit: c.commit, quando: new Date().toISOString() };
}

async function listar(pasta) {
    var r = await chamar('listar', { pasta: pasta });
    return r.arquivos || [];
}

function _extrairItem(texto, global, slug) {
    var m = texto.match(new RegExp('window\\.' + global + '\\["' + slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\] = ([\\s\\S]*?);\\s*$'));
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
}

async function baixar() {
    /* catálogo */
    var catTxt = await chamar('ler', { caminho: 'js/catalogo-dados.js' });
    if (!catTxt || !catTxt.conteudo) throw new Error('não achei o catálogo na nuvem');
    var m = catTxt.conteudo.match(/window\.LDA_CATALOGO = ([\s\S]*?);\s*$/);
    var catalogo = null;
    try { catalogo = m ? JSON.parse(m[1]) : null; } catch (e) { catalogo = null; }
    if (!catalogo) throw new Error('o catálogo da nuvem não está no formato esperado');

    var livros = {}, bobbies = {};
    var arquivos = await listar('data/livros');
    for (var i = 0; i < arquivos.length; i++) {
        var slug = arquivos[i].replace(/\.js$/, '');
        var t = await chamar('ler', { caminho: 'data/livros/' + arquivos[i] });
        if (!t || !t.conteudo) continue;
        var item = _extrairItem(t.conteudo, 'LDA_DADOS_LIVROS', slug);
        if (item) livros[slug] = item;
    }
    var arqB = await listar('data/bobbies');
    for (var k = 0; k < arqB.length; k++) {
        var slugB = arqB[k].replace(/\.js$/, '');
        var tb = await chamar('ler', { caminho: 'data/bobbies/' + arqB[k] });
        if (!tb || !tb.conteudo) continue;
        var itemB = _extrairItem(tb.conteudo, 'LDA_DADOS_BOBBIES', slugB);
        if (itemB) bobbies[slugB] = itemB;
    }
    return { catalogo: catalogo, livros: livros, bobbies: bobbies };
}

async function inspecionar() {
    return await chamar('inspecionar', {});
}

/* ---------------- API pública ---------------- */
var Proxy = {
    ping: ping,
    sessao: sessao,
    enviar: enviar,
    listar: listar,
    baixar: baixar,
    inspecionar: inspecionar,
    ativo: function () { return estado.disponivel && sessaoValida(); },
    temCofre: function () { return estado.disponivel; },
    ultimoErro: function () { return estado.ultimoErro; },

    /* chamada pelo painel depois do login: tenta abrir a sessão com a
       senha que a professora acabou de digitar (sem guardar a senha) */
    iniciarComSenhaDoFormulario: async function () {
        try {
            if (!(await ping())) return false;
            var vals = ['p1', 'p2', 'p3'].map(function (id) {
                var el = document.getElementById(id);
                return el && el.value ? el.value : '';
            }).filter(Boolean);
            if (!vals.length) return false;
            await sessao(vals[0]);
            return true;
        } catch (e) { return false; }
    },

    /* frases de status para a aba Nuvem */
    statusHtml: function () {
        if (!estado.verificado) return '';
        if (estado.disponivel) {
            return '<span class="estado-pill estado-ok" title="O token do GitHub fica no servidor e nunca chega ao navegador">🔒 nuvem integrada ao site (token protegido no servidor)</span>';
        }
        return '<span class="estado-pill estado-pendente" title="Modo clássico: cole o token abaixo só se quiser publicar sem o cofre">cofre do token não detectado — modo clássico (token no navegador)</span>';
    },
};

/* descoberta automática: o painel abre e já sabe se o cofre existe */
ping().then(function () {
    /* com o cofre ativo, o token NÃO precisa mais existir no navegador:
       apaga o que estiver salvo (o token agora só mora no servidor) */
    if (!estado.disponivel) return;
    try {
        const G0 = window.LDA && window.LDA.GitHub;
        if (G0 && typeof G0.lerCfg === 'function' && typeof G0.salvarCfg === 'function') {
            const cfg = G0.lerCfg();
            if (cfg && cfg.token && cfg.token !== '__proxy__') {
                G0.salvarCfg({ dono: cfg.dono, repositorio: cfg.repositorio, ramo: cfg.ramo, pasta: cfg.pasta, token: '' });
                console.log('token removido do navegador: agora ele só existe no servidor');
            }
        }
    } catch (e) { /* silencioso */ }
});

window.LDA = window.LDA || {};
window.LDA.NuvemProxy = Proxy;

/* ---------------- decorar o nuvem-github.js ----------------
   Quando o cofre está disponível E a sessão é válida, publicar/restaurar
   passam pelo servidor. Sem sessão (ou sem cofre), tudo continua como
   antes — o token colado no navegador. */
(function decorar() {
    var G = window.LDA && window.LDA.GitHub;
    if (!G) return;
    var original = {
        enviar: G.enviar.bind(G),
        listar: G.listar.bind(G),
        baixar: G.baixar.bind(G),
        inspecionar: typeof G.inspecionar === 'function' ? G.inspecionar.bind(G) : null,
        configurado: G.configurado.bind(G),
        lerCfg: G.lerCfg.bind(G),
    };
    G.configurado = function () { return Proxy.ativo() ? true : original.configurado(); };
    G.lerCfg = function () {
        var cfg = original.lerCfg();
        if (Proxy.ativo() && !cfg.token) cfg.token = '__proxy__';
        return cfg;
    };
    G.enviar = async function (cfg, arquivos, mensagem, opcoes) {
        if (Proxy.ativo()) return Proxy.enviar(arquivos, mensagem, opcoes);
        return original.enviar(cfg, arquivos, mensagem, opcoes);
    };
    G.listar = async function (cfg, pasta) {
        if (Proxy.ativo()) return Proxy.listar(pasta);
        return original.listar(cfg, pasta);
    };
    G.baixar = async function (cfg) {
        if (Proxy.ativo()) return Proxy.baixar();
        return original.baixar(cfg);
    };
    if (original.inspecionar) {
        G.inspecionar = async function (cfg) {
            if (Proxy.ativo()) return Proxy.inspecionar();
            return original.inspecionar(cfg);
        };
    }
})();

})();