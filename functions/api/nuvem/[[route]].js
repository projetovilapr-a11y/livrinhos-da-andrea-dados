/* ==================================================================
   PROXY SEGURO DA NUVEM — Cloudflare Pages Function
   ------------------------------------------------------------------
   Este código roda NO SERVIDOR (no Cloudflare), nunca no navegador do
   visitante. É aqui que mora o token do GitHub: ele fica guardado como
   SEGREDO do projeto (variável de ambiente GITHUB_TOKEN) e NUNCA é
   enviado para o navegador — nem no HTML, nem no JS, nem nas respostas.

   Para o site é simples: em qualquer dispositivo (celular, computador,
   tablet) a professora entra no painel com a senha de sempre e publica.
   Não precisa mais colar token em cada aparelho — e nenhum visitante
   do site consegue ver ou usar o token (quem manda nas chamadas é este
   servidor, e só depois de conferir a senha).

   Rotas (todas em /api/nuvem/...):
     GET  ping                 -> o site descobre se o proxy está ativo
     POST sessao    {senha}    -> troca a senha por uma sessão assinada (30 min)
     POST blob      {token, caminho, conteudo} -> cria o arquivo no GitHub (1 por chamada)
     POST commit    {token, arvore:[{caminho,sha}|{caminho,apagar:true}], mensagem}
     POST listar    {token, pasta}
     POST ler       {token, caminho}
     POST inspecionar {token}

   Segurança, em camas:
     1. o token do GitHub NÃO existe neste arquivo — só no segredo do servidor;
     2. toda escrita exige sessão assinada (HMAC-SHA256) que só nasce da senha;
     3. a senha é conferida por hash SHA-256 (a lista de hashes é a mesma do
        config.js — o hash é público por natureza e não revela a senha);
     4. somente o próprio site pode chamar (conferência de origem + HTTPS);
     5. tela de senha com limite de tentativas por IP (10 a cada 5 min);
     6. caminhos de arquivo validados (sem .., sem caractere estranho).
   ================================================================== */

const DONO = 'projetovilapr-a11y';
const REPO = 'livrinhos-da-andrea-dados';
const RAMO = 'main';
const API = 'https://api.github.com';

/* segredo que ASSINA as sessões do painel. Só existe aqui, no servidor:
   o navegador nunca recebe este valor — por isso ninguém de fora consegue
   fabricar uma sessão válida. (Troque apenas se desconfiar de vazamento.) */
const SEGREDO_SESSAO = '19fc0d4c96b5b4bfff4d75f61e15348860e8a47ff6a652367aa889a48d911ba6';

/* hashes SHA-256 das senhas do painel (os mesmos de js/config.js) */
const HASHES_SENHA = [
    'd080334a29d33add97fc7e95b1f003b91998426478b3af3254226a744e233dd1',
];

/* endereços próprios do site (os previews <hash>.viladossentimentos.pages.dev
   entram por regra). ORIGENS_EXTRA (segredo do servidor) aceita mais domínios. */
const ORIGENS = ['https://viladossentimentos.pages.dev'];
const SESSAO_MS = 30 * 60 * 1000;
const LIMITE_TENTATIVAS = 10;   /* de 5 em 5 minutos, por IP */
const JANELA_MS = 5 * 60 * 1000;

/* ================= erros amigos ================= */
class ErroAmigavel extends Error {
    constructor(status, msg) { super(msg); this.status = status; }
}

/* ================= utilitários ================= */
function textoHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
}

async function sha256Hex(texto) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(texto)));
    return textoHex(new Uint8Array(b));
}

async function hmacHex(segredo, texto) {
    const chave = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(texto));
    return textoHex(new Uint8Array(assinatura));
}

/* comparação que não entrega tempo: senha/hash errado dá sempre a mesma resposta */
function comparaSeguro(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let r = 0;
    for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
}

function base64DoTexto(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

function textoDeBase64(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
}

/* caminho válido dentro do repositório: só letras, números, . _ - e / */
function normalizarCaminho(c) {
    const p = String(c == null ? '' : c).replace(/^\/+/, '').trim();
    if (!p || p.length > 300) return '';
    if (/[^A-Za-z0-9._\-\/]/.test(p)) return '';
    if (p.split('/').indexOf('..') >= 0) return '';
    return p;
}

function responder(dados, status, extra) {
    return new Response(JSON.stringify(dados), {
        status: status || 200,
        headers: Object.assign({
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store, no-cache, must-revalidate',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
        }, extra || {}),
    });
}

/* ================= origem (só o próprio site chama) ================= */
function origemOk(request, env) {
    const o = (request.headers.get('origin') || '').toLowerCase();
    if (!o) return false;
    const extras = String((env && env.ORIGENS_EXTRA) || '')
        .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (ORIGENS.indexOf(o) >= 0 || extras.indexOf(o) >= 0) return true;
    /* previews do Cloudflare Pages: <hash>.viladossentimentos.pages.dev */
    return /^https:\/\/[a-z0-9-]+\.viladossentimentos\.pages\.dev$/.test(o);
}

/* ================= limite de tentativas (por IP) ================= */
const TENTATIVAS = new Map();
function taxaOk(request) {
    const ip = request.headers.get('cf-connecting-ip') || 'desconhecido';
    const agora = Date.now();
    const lista = (TENTATIVAS.get(ip) || []).filter(t => agora - t < JANELA_MS);
    lista.push(agora);
    TENTATIVAS.set(ip, lista);
    return lista.length <= LIMITE_TENTATIVAS;
}

/* ================= sessão ================= */
async function criarSessao() {
    const exp = Date.now() + SESSAO_MS;
    return { token: exp + '.' + (await hmacHex(SEGREDO_SESSAO, 'sessao:' + exp)), expiraEm: exp };
}

/* o token da sessão pode vir no cabeçalho x-sessao (como o painel manda)
   ou no corpo (compatibilidade) */
function tokenDoPedido(request, corpo) {
    return String((request.headers.get('x-sessao') || (corpo && corpo.token) || ''));
}

async function exigirSessao(env, token) {
    const partes = String(token == null ? '' : token).split('.');
    if (partes.length !== 2) throw new ErroAmigavel(401, 'sessão inválida — saia e entre no painel de novo');
    const exp = Number(partes[0]);
    if (!exp || exp < Date.now()) throw new ErroAmigavel(401, 'sessão expirada — confirme a senha de novo');
    const esperado = await hmacHex(SEGREDO_SESSAO, 'sessao:' + exp);
    if (!comparaSeguro(esperado, partes[1])) throw new ErroAmigavel(401, 'sessão inválida — saia e entre no painel de novo');
    return exp;
}

/* ================= GitHub (com o token do servidor) ================= */
function repo() { return '/repos/' + DONO + '/' + REPO; }

async function gh(env, caminho, opcoes) {
    const token = String((env && env.GITHUB_TOKEN) || '').trim();
    if (!token) throw new ErroAmigavel(503, 'o token do servidor não está configurado ainda (peça para colar o token nas configurações do site)');
    const url = API + caminho;
    const headers = {
        'Authorization': 'Bearer ' + token,
        'Accept': (opcoes && opcoes.raw) ? 'application/vnd.github.raw' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'vila-dos-sentimentos-proxy',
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
        throw new ErroAmigavel(502, 'não consegui falar com o GitHub agora — tente de novo em alguns minutos');
    }
    if (!res.ok) {
        let msg = '';
        try { const j = await res.json(); msg = (j && j.message) || ''; } catch (e) { /* sem corpo */ }
        if (res.status === 401) throw new ErroAmigavel(401, 'o token do servidor foi recusado pelo GitHub (401) — precisa gerar um token novo');
        if (res.status === 403) throw new ErroAmigavel(403, 'o GitHub bloqueou esse pedido (403): ' + String(msg).slice(0, 120));
        if (res.status === 404) throw new ErroAmigavel(404, 'não encontrado no GitHub (404) — ' + String(msg).slice(0, 120));
        if (res.status === 409) throw new ErroAmigavel(409, 'conflito no GitHub (409) — tente publicar de novo');
        throw new ErroAmigavel(res.status, 'erro do GitHub ' + res.status + ': ' + String(msg).slice(0, 120));
    }
    if (opcoes && opcoes.raw) return await res.text();
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
}

async function ghCriarBlob(env, caminho, base64) {
    const blob = await gh(env, repo() + '/git/blobs', {
        method: 'POST',
        body: { content: base64, encoding: 'base64' },
    });
    return blob && blob.sha ? blob.sha : '';
}

async function ghCommit(env, arvore, mensagem) {
    const ref = await gh(env, repo() + '/git/refs/heads/' + RAMO, null);
    const commitAtual = ref && ref.object ? ref.object.sha : '';
    if (!commitAtual) throw new ErroAmigavel(502, 'não achei o commit atual do ramo ' + RAMO);
    const commit = await gh(env, repo() + '/git/commits/' + commitAtual, null);
    const treeBase = commit && commit.tree ? commit.tree.sha : '';
    const novaTree = await gh(env, repo() + '/git/trees', {
        method: 'POST', body: { base_tree: treeBase, tree: arvore },
    });
    const novoCommit = await gh(env, repo() + '/git/commits', {
        method: 'POST',
        body: { message: mensagem, tree: novaTree.sha, parents: [commitAtual] },
    });
    await gh(env, repo() + '/git/refs/heads/' + RAMO, {
        method: 'PATCH', body: { sha: novoCommit.sha },
    });
    return novoCommit.sha.slice(0, 7);
}

async function ghListar(env, pasta) {
    const p = normalizarCaminho(pasta);
    if (!p) return [];
    let lista = null;
    try {
        lista = await gh(env, repo() + '/contents/' + encodeURIComponent(p) + '?ref=' + RAMO, null);
    } catch (e) {
        if (e && e.status === 404) return [];   /* a pasta ainda não existe */
        throw e;
    }
    if (!Array.isArray(lista)) return [];
    return lista.filter(f => f && f.type === 'file' && /\.js$/.test(f.name)).map(f => f.name);
}

async function ghLer(env, caminho) {
    const p = normalizarCaminho(caminho);
    if (!p) throw new ErroAmigavel(400, 'caminho inválido');
    let item = null;
    try {
        item = await gh(env, repo() + '/contents/' + encodeURIComponent(p) + '?ref=' + RAMO, null);
    } catch (e) {
        if (e && e.status === 404) return null;
        throw e;
    }
    if (item && typeof item.content === 'string' && item.content) return textoDeBase64(item.content);
    const sha = item && item.sha;
    if (!sha) return null;
    return await gh(env, repo() + '/git/blobs/' + sha, { raw: true });
}

/* ================= rotas ================= */
async function rotaSessao(request, env) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    if (!taxaOk(request)) return responder({ erro: 'muitas tentativas — espere 5 minutos e tente de novo' }, 429);
    let corpo = {};
    try { corpo = await request.json(); } catch (e) { corpo = {}; }
    const senha = String((corpo && corpo.senha) || '');
    if (!senha) return responder({ erro: 'digite a senha' }, 400);
    const hash = await sha256Hex(senha);
    if (HASHES_SENHA.indexOf(hash) < 0) return responder({ erro: 'senha incorreta' }, 401);
    return responder(await criarSessao());
}

async function rotaBlob(request, env, corpo) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    await exigirSessao(env, tokenDoPedido(request, corpo));
    const caminho = normalizarCaminho(corpo && corpo.caminho);
    const conteudo = String(corpo && corpo.conteudo != null ? corpo.conteudo : '');
    if (!caminho) return responder({ erro: 'caminho inválido' }, 400);
    if (!conteudo) return responder({ erro: 'arquivo vazio' }, 400);
    const sha = await ghCriarBlob(env, caminho, base64DoTexto(conteudo));
    if (!sha) throw new ErroAmigavel(502, 'o GitHub não devolveu o código do arquivo');
    return responder({ caminho: caminho, sha: sha });
}

async function rotaCommit(request, env, corpo) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    await exigirSessao(env, tokenDoPedido(request, corpo));
    const entrada = Array.isArray(corpo && corpo.arvore) ? corpo.arvore : [];
    if (!entrada.length) return responder({ erro: 'nada para publicar' }, 400);
    const arvore = [];
    for (const item of entrada) {
        const p = normalizarCaminho(item && item.caminho);
        if (!p) return responder({ erro: 'caminho inválido no pacote: ' + String(item && item.caminho).slice(0, 60) }, 400);
        if (item && item.apagar) arvore.push({ path: p, mode: '100644', type: 'blob', sha: null });
        else if (item && item.sha) arvore.push({ path: p, mode: '100644', type: 'blob', sha: String(item.sha) });
        else return responder({ erro: 'arquivo sem código no pacote' }, 400);
    }
    const mensagem = String((corpo && corpo.mensagem) || 'Atualização pelo painel').slice(0, 200);
    const commit = await ghCommit(env, arvore, mensagem);
    return responder({ commit: commit, arquivos: arvore.filter(a => a.sha).length, apagados: arvore.filter(a => !a.sha).length });
}

async function rotaListar(request, env, corpo) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    await exigirSessao(env, tokenDoPedido(request, corpo));
    const nomes = await ghListar(env, corpo && corpo.pasta);
    return responder({ pasta: normalizarCaminho(corpo && corpo.pasta), arquivos: nomes });
}

async function rotaLer(request, env, corpo) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    await exigirSessao(env, tokenDoPedido(request, corpo));
    const conteudo = await ghLer(env, corpo && corpo.caminho);
    if (conteudo == null) return responder({ erro: 'arquivo não encontrado na nuvem' }, 404);
    return responder({ caminho: normalizarCaminho(corpo && corpo.caminho), conteudo: conteudo });
}

async function rotaInspecionar(request, env, corpo) {
    if (request.method !== 'POST') return responder({ erro: 'método não permitido' }, 405);
    await exigirSessao(env, tokenDoPedido(request, corpo));
    const info = await gh(env, repo(), null);
    const livros = await ghListar(env, 'data/livros');
    const bobbies = await ghListar(env, 'data/bobbies');
    return responder({
        repo: DONO + '/' + REPO,
        privado: !!(info && info.private),
        ramo: RAMO,
        livros: livros.length,
        bobbies: bobbies.length,
    });
}

/* ================= entrada ================= */
export async function onRequest(context) {
    const request = context.request;
    const env = context.env || {};
    let rota = 'ping';
    try {
        const url = new URL(request.url);
        rota = url.pathname.replace(/^\/api\/nuvem\/?/, '').replace(/\/+$/, '') || 'ping';
    } catch (e) { /* URL estranha: cai no ping */ }

    /* ping é aberto: é assim que o painel descobre se o proxy está no ar */
    if (rota === 'ping') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return responder({ erro: 'método não permitido' }, 405);
        }
        const tokenOk = !!String(env.GITHUB_TOKEN || '').trim();
        return responder({
            ok: true,
            proxy: tokenOk,
            motivo: tokenOk ? null : 'token-do-servidor-nao-configurado',
            origem: origemOk(request, env),
        });
    }

    /* todas as outras rotas: só o próprio site chama */
    if (!origemOk(request, env)) return responder({ erro: 'origem não autorizada' }, 403);

    try {
        if (rota === 'sessao') return await rotaSessao(request, env);
        if (rota === 'blob') return await rotaBlob(request, env, await corpoJson(request));
        if (rota === 'commit') return await rotaCommit(request, env, await corpoJson(request));
        if (rota === 'listar') return await rotaListar(request, env, await corpoJson(request));
        if (rota === 'ler') return await rotaLer(request, env, await corpoJson(request));
        if (rota === 'inspecionar') return await rotaInspecionar(request, env, await corpoJson(request));
        return responder({ erro: 'caminho não encontrado' }, 404);
    } catch (e) {
        const status = (e && e.status) ? e.status : 500;
        return responder({ erro: (e && e.message) || 'erro desconhecido no servidor' }, status);
    }
}

async function corpoJson(request) {
    try { return await request.json(); } catch (e) { return {}; }
}
