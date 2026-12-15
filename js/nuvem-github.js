/*
 * js/nuvem-github.js — repositório privado na nuvem (backup)
 * ------------------------------------------------------------------
 * O painel pode ENVIAR (backup) e BAIXAR (restaurar) os livros e os
 * Bobbie Goods de um repositório PRIVADO do GitHub. Assim, se o site
 * for atualizado por código, mudar de pasta ou de computador, os
 * livros não se perdem — eles estão na nuvem.
 *
 * Como funciona: usa a API do GitHub (fetch). Precisa de internet —
 * em file:// (duplo clique) o navegador bloqueia o fetch e o painel
 * avisa com clareza.
 *
 * O token (senha de acesso) fica SÓ neste navegador, e deve ter
 * permissão apenas neste repositório e apenas de leitura/escrita de
 * conteúdo. Veja COMO-USAR-A-NUVEM-GITHUB.md.
 */
(function () {
'use strict';

var CHAVE_CFG = 'lda_nuvem_cfg';
var API = 'https://api.github.com';

/* REPOSITÓRIO FIXO (última reserva). Existe para o caso de uma aba antiga
   (código de antes do CONFIG.NUVEM) ou config corrompido: sem dono/repositório
   a URL do GitHub virava "/repos//" e o backup morria com erro de CORS/404.
   Ordem de preferência: localStorage -> CONFIG.NUVEM -> este fixo. */
var REPO_FIXO = {
    dono: 'projetovilapr-a11y',
    repositorio: 'livrinhos-da-andrea-dados',
    ramo: 'main',
};

function cfgPadrao() {
    const p = (window.LDA.CONFIG && window.LDA.CONFIG.NUVEM) || {};
    return {
        dono: p.dono || REPO_FIXO.dono,           /* vem do config: repositório fixo */
        repositorio: p.repositorio || REPO_FIXO.repositorio,
        ramo: p.ramo || REPO_FIXO.ramo,
        token: '',                      /* SÓ no navegador (localStorage) */
        pasta: p.pasta || '',
        ultimoEnvio: null,
    };
}

function lerCfg() {
    const pad = cfgPadrao();
    try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE_CFG) || 'null') || {};
        return {
            dono: salvo.dono || pad.dono,
            repositorio: salvo.repositorio || pad.repositorio,
            ramo: salvo.ramo || pad.ramo,
            token: salvo.token || '',
            pasta: salvo.pasta || pad.pasta,
            ultimoEnvio: salvo.ultimoEnvio || null,
        };
    } catch (e) { return pad; }
}

function salvarCfg(cfg) {
    const pad = cfgPadrao();
    const limpo = Object.assign({}, pad, cfg || {});
    /* NUNCA gravar dono/repositório vazios: uma aba antiga (sem CONFIG.NUVEM)
       salvava "" e daí em diante TODO backup quebrava. Vazio = usa o fixo. */
    limpo.dono = limpo.dono || pad.dono;
    limpo.repositorio = limpo.repositorio || pad.repositorio;
    limpo.ramo = limpo.ramo || pad.ramo;
    limpo.token = String(limpo.token || '').trim();
    localStorage.setItem(CHAVE_CFG, JSON.stringify(limpo));
    return limpo;
}

function apagarCfg() { localStorage.removeItem(CHAVE_CFG); }

/* AUTO-CURA: abas antigas (código de antes do CONFIG.NUVEM) gravaram
   dono:"" e repositorio:"" — com isso a URL do GitHub virava "/repos//" e
   TODO backup falhava (erro de CORS/404 na tela). Se o que está salvo está
   incompleto, regrava agora com o repositório fixo. */
(function autoCurarCfg() {
    try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE_CFG) || 'null');
        if (salvo && (!salvo.dono || !salvo.repositorio)) salvarCfg(salvo);
    } catch (e) { /* silencioso: diagnóstico só no log */ }
})();

function _paraBase64(bytes) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

function _deBase64(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

/* mensagem de erro amigável (a API do GitHub explica em inglês) */
function _erroAmigavel(status, corpo, contexto) {
    const msg = (corpo && corpo.message) || '';
    if (status === 401) return 'Token recusado pelo GitHub (401). Confira se o token está certo e se não expirou.';
    if (status === 403) return 'O GitHub bloqueou esse pedido (403): ' + (msg || 'sem permissão ou limite de pedidos').slice(0, 120);
    if (status === 404) return 'Não encontrei (' + contexto + ') — confira o dono, o repositório e se o token tem acesso a ele. (404)';
    if (status === 409) return 'Conflito no repositório (' + contexto + ') — tente enviar de novo.';
    return 'Erro do GitHub ' + status + ' em ' + contexto + ': ' + (msg || 'desconhecido').slice(0, 120);
}

async function _req(cfg, caminho, opcoes, contexto) {
    const url = API + caminho;
    const headers = {
        'Authorization': 'Bearer ' + cfg.token,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
    };
    let corpo;
    if (opcoes && opcoes.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        corpo = JSON.stringify(opcoes.body);
    }
    let res;
    try {
        res = await fetch(url, { method: (opcoes && opcoes.method) || 'GET', headers, body: corpo });
    } catch (e) {
        throw new Error('Não consegui falar com o GitHub. Se você abriu o site com duplo clique (file://), o navegador bloqueia esse acesso — use o site hospedado ou um servidor local.');
    }
    const texto = await res.text();
    let json = null;
    try { json = texto ? JSON.parse(texto) : null; } catch (e) { json = null; }
    if (!res.ok) throw new Error(_erroAmigavel(res.status, json, contexto || caminho));
    return json;
}

function _repo(cfg) { return '/repos/' + encodeURIComponent(cfg.dono) + '/' + encodeURIComponent(cfg.repositorio); }

function _pasta(cfg) {
    const p = String(cfg.pasta || '').replace(/^\/+|\/+$/g, '');
    return p ? p + '/' : '';
}

const GitHub = {

    cfgPadrao, lerCfg, salvarCfg, apagarCfg,

    configurado() {
        const c = lerCfg();
        return !!(c.dono && c.repositorio && c.token);
    },

    /* testa a conexão e devolve o que existe na nuvem */
    async inspecionar(cfgEntrada) {
        const cfg = cfgEntrada || lerCfg();
        if (!cfg.dono || !cfg.repositorio || !cfg.token) throw new Error('Preencha dono, repositório e token.');
        const repo = await _req(cfg, _repo(cfg), null, 'o repositório');
        const ramo = await _req(cfg, _repo(cfg) + '/git/ref/heads/' + encodeURIComponent(cfg.ramo || 'main'), null, 'o ramo ' + (cfg.ramo || 'main'));
        const pasta = _pasta(cfg) + 'data/livros';
        let livros = 0, bobbies = 0, ultimo = null;
        try {
            const lista = await _req(cfg, _repo(cfg) + '/contents/' + pasta + '?ref=' + encodeURIComponent(cfg.ramo || 'main'), null, 'data/livros');
            livros = Array.isArray(lista) ? lista.filter(f => f.name.endsWith('.js')).length : 0;
            if (Array.isArray(lista) && lista.length) ultimo = lista[0].name;
        } catch (e) { /* pasta ainda não existe: primeiro envio */ }
        try {
            const listaB = await _req(cfg, _repo(cfg) + '/contents/' + _pasta(cfg) + 'data/bobbies?ref=' + encodeURIComponent(cfg.ramo || 'main'), null, 'data/bobbies');
            bobbies = Array.isArray(listaB) ? listaB.filter(f => f.name.endsWith('.js')).length : 0;
        } catch (e) { /* idem */ }
        return {
           repo: repo.full_name, privado: !!repo.private,
            ramo: (ramo && ramo.ref) || ('refs/heads/' + cfg.ramo),
            livros, bobbies, exemplo: ultimo,
        };
    },

    /* ---------- ENVIAR (backup) ----------
     * arquivos: [{ caminho: 'data/livros/x.js', conteudo: 'texto' }]
     *   (aceita também {nome, dados})
     * opcoes.remover: ['data/livros/x.js', ...] -> APAGA do repositório
     *   (a árvore do GitHub deleta quando a entrada leva sha: null) */
    async enviar(cfgEntrada, arquivos, mensagem, opcoes) {
        const cfg = cfgEntrada || lerCfg();
        if (!cfg.dono || !cfg.repositorio || !cfg.token) throw new Error('Preencha dono, repositório e token.');
        const remover = (opcoes && opcoes.remover) || [];
        if ((!arquivos || !arquivos.length) && !remover.length) throw new Error('Nada para enviar.');

        const repo = _repo(cfg);
        const ramo = cfg.ramo || 'main';

        /* 1) commit atual */
        const ref = await _req(cfg, repo + '/git/ref/heads/' + encodeURIComponent(ramo), null, 'o ramo ' + ramo);
        const commitAtual = ref.object.sha;
        const commit = await _req(cfg, repo + '/git/commits/' + commitAtual, null, 'o último commit');
        const treeBase = commit.tree.sha;

        /* 2) um blob para cada arquivo */
        const tree = [];
        for (const arqBruto of arquivos) {
            /* aceita os dois formatos de chave (painel usa nome/dados) */
            const arq = {
                caminho: arqBruto.caminho || arqBruto.nome || '',
                conteudo: arqBruto.conteudo !== undefined ? arqBruto.conteudo : arqBruto.dados,
            };
            if (!arq.caminho || arq.conteudo === undefined) {
                throw new Error('Arquivo inválido no pacote (sem caminho ou sem conteúdo): ' + JSON.stringify(Object.keys(arqBruto)));
            }
            const bytes = new TextEncoder().encode(arq.conteudo);
            const blob = await _req(cfg, repo + '/git/blobs', {
                method: 'POST',
                body: { content: _paraBase64(bytes), encoding: 'base64' },
            }, 'o arquivo ' + arq.caminho);
            tree.push({
                path: _pasta(cfg) + arq.caminho,
                mode: '100644',
                type: 'blob',
                sha: blob.sha,
            });
        }

        /* arquivos para APAGAR (backup só com a versão final) */
        for (const caminho of remover) {
            tree.push({
                path: _pasta(cfg) + String(caminho).replace(/^\/+/, ''),
                mode: '100644',
                type: 'blob',
                sha: null,
            });
        }

        /* 3) árvore, commit e atualização do ramo (tudo em um commit só) */
        const novaTree = await _req(cfg, repo + '/git/trees', {
            method: 'POST', body: { base_tree: treeBase, tree },
        }, 'a lista de arquivos');
        const novoCommit = await _req(cfg, repo + '/git/commits', {
            method: 'POST',
            body: {
                message: mensagem || ('Backup do painel — ' + new Date().toLocaleString('pt-BR')),
                tree: novaTree.sha,
                parents: [commitAtual],
            },
        }, 'o novo commit');
        await _req(cfg, repo + '/git/refs/heads/' + encodeURIComponent(ramo), {
            method: 'PATCH', body: { sha: novoCommit.sha },
        }, 'a atualização do ramo');

        const novo = salvarCfg(Object.assign({}, cfg, { ultimoEnvio: new Date().toISOString() }));
        return { arquivos: arquivos.length, commit: novoCommit.sha.slice(0, 7), quando: novo.ultimoEnvio };
    },

    /* lista o que existe numa pasta do repositório (nomes simples) */
    async listar(cfgEntrada, pastaRel) {
        const cfg = cfgEntrada || lerCfg();
        const caminho = (_pasta(cfg) + String(pastaRel || '').replace(/^\/+|\/+$/g, '')).replace(/^\/+|\/+$/g, '');
        let lista;
        try {
            lista = await _req(cfg, _repo(cfg) + '/contents/' + encodeURIComponent(caminho) + '?ref=' + encodeURIComponent(cfg.ramo || 'main'), null, 'a pasta ' + (pastaRel || 'raiz'));
        } catch (e) {
            /* 404 = a pasta ainda nao existe no repositorio (ex.: data/bobbies
               depois de esvaziar o catalogo). Isso e lista VAZIA, nao erro:
               sem isso a publicacao inteira morria com "Nao encontrei a pasta". */
            if (/404/.test(e.message)) return [];
            throw e;
        }
        if (!Array.isArray(lista)) return [];
        return lista.filter((f) => f.type === 'file').map((f) => f.name);
    },

    /* Mantém só a versão FINAL numa pasta: apaga tudo que não estiver em
       `manter` (nomes simples). Usado no backup completo (backups/) para o
       histórico antigo não pesar no repositório. */
    async limparPasta(cfgEntrada, pastaRel, manter) {
        const cfg = cfgEntrada || lerCfg();
        const nomes = await this.listar(cfg, pastaRel);
        const conjunto = new Set((manter || []).map(String));
        const obsoletos = nomes.filter((n) => !conjunto.has(n)).map((n) => String(pastaRel || '').replace(/^\/+|\/+$/g, '') + (String(pastaRel || '') ? '/' : '') + n);
        if (!obsoletos.length) return { apagados: [], restantes: nomes.length };
        await this.enviar(cfg, [], 'Limpeza: removendo ' + obsoletos.length + ' arquivo(s) antigo(s) de ' + (pastaRel || 'raiz') + ' — ' + new Date().toLocaleString('pt-BR'), { remover: obsoletos });
        return { apagados: obsoletos, restantes: nomes.length - obsoletos.length };
    },

    /* ---------- BAIXAR (restaurar) ---------- */
    async _lerTexto(cfg, caminho, contexto) {
        const item = await _req(cfg, _repo(cfg) + '/contents/' + caminho + '?ref=' + encodeURIComponent(cfg.ramo || 'main'), null, contexto);
        if (item && typeof item.content === 'string' && item.content) {
            return new TextDecoder().decode(_deBase64(item.content));
        }
        /* arquivo grande: busca o blob cru */
        const sha = item && item.sha;
        if (!sha) return null;
        const url = API + _repo(cfg) + '/git/blobs/' + sha;
        const res = await fetch(url, {
            headers: {
                'Authorization': 'Bearer ' + cfg.token,
                'Accept': 'application/vnd.github.raw',
                'X-GitHub-Api-Version': '2022-11-28',
            },
        });
        if (!res.ok) throw new Error(_erroAmigavel(res.status, null, contexto));
        return await res.text();
    },

    async baixar(cfgEntrada) {
        const cfg = cfgEntrada || lerCfg();
        if (!cfg.dono || !cfg.repositorio || !cfg.token) throw new Error('Preencha dono, repositório e token.');

        /* catálogo */
        let catalogoTxt = null;
        try {
            catalogoTxt = await this._lerTexto(cfg, _pasta(cfg) + 'js/catalogo-dados.js', 'o catálogo');
        } catch (e) { catalogoTxt = null; }
        if (!catalogoTxt) throw new Error('Não achei o catálogo na nuvem. Envie um backup primeiro.');

        let catalogo = null;
        try {
            catalogo = JSON.parse(catalogoTxt.match(/window\.LDA_CATALOGO = ([\s\S]*?);\s*$/)[1]);
        } catch (e) { catalogo = null; }
        if (!catalogo) throw new Error('O catálogo da nuvem não está no formato esperado.');

        /* pastas de dados */
        const lerPasta = async (pasta) => {
            const saida = {};
            let lista = [];
            try {
                lista = await _req(cfg, _repo(cfg) + '/contents/' + _pasta(cfg) + pasta + '?ref=' + encodeURIComponent(cfg.ramo || 'main'), null, pasta);
            } catch (e) { return saida; }
            if (!Array.isArray(lista)) return saida;
            for (const item of lista) {
                if (!item.name.endsWith('.js')) continue;
                const txt = await this._lerTexto(cfg, (_pasta(cfg) + pasta + '/' + item.name).replace(/^\/+/, ''), item.name);
                if (!txt) continue;
                const m = txt.match(/\[.*\] = ([\s\S]*?);\s*$/);
                if (!m) continue;
                try { saida[item.name.replace(/\.js$/, '')] = JSON.parse(m[1]); } catch (e) { /* ignora */ }
            }
            return saida;
        };

        const livros = await lerPasta('data/livros');
        const bobbies = await lerPasta('data/bobbies');
        return { catalogo, livros, bobbies };
    },
};

/* ---- exposição global (scripts clássicos) ---- */
window.LDA = window.LDA || {};
window.LDA.GitHub = GitHub;

})();