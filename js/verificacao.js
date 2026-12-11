/*
 * js/verificacao.js — verificação de entrada do painel por e-mail
 * ------------------------------------------------------------------
 * Quando a senha correta é digitada no painel, o site NÃO abre na hora:
 * envia um e-mail para a professora pedindo autorização, com:
 *   • os dados de onde veio o pedido (IP, cidade, navegador, hora)
 *   • o código de 6 dígitos que abre o painel (para colar no site)
 *
 * O e-mail é enviado pelo EmailJS (serviço de e-mail para sites).
 * A configuração fica em js/config.js (VERIFICACAO) e pode ser ajustada
 * no painel (aba Senhas). Enquanto não estiver configurado, o painel
 * NÃO abre — o site avisa e aponta o guia.
 *
 * ⚠️ REGRA DE SEGURANÇA: o código NUNCA é mostrado na tela. Ele só sai
 *    por e-mail. Sem o código, ninguém entra — mesmo com a senha.
 */
(function () {
'use strict';

const CONFIG = window.LDA.CONFIG;
const V = (CONFIG && CONFIG.VERIFICACAO) || {};
const CHAVE_ESTADO = 'lda_verificacao_pedido';   /* sessionStorage (some ao fechar a aba) */
const CHAVE_OFF = 'lda_verificacao_off';         /* localStorage: desliga a verificação */
const CHAVE_CFG = 'lda_verificacao_cfg';         /* localStorage: chaves do EmailJS */

/* ---------- estado ---------- */
function lerEstado() {
    try { return JSON.parse(sessionStorage.getItem(CHAVE_ESTADO) || 'null'); } catch (e) { return null; }
}
function gravarEstado(estado) { sessionStorage.setItem(CHAVE_ESTADO, JSON.stringify(estado)); }
function limparEstado() { sessionStorage.removeItem(CHAVE_ESTADO); }

/* ---------- configuração do serviço de e-mail ---------- */
function cfgLocal() {
    try { return JSON.parse(localStorage.getItem(CHAVE_CFG) || '{}'); } catch (e) { return {}; }
}
function salvarCfgLocal(cfg) { localStorage.setItem(CHAVE_CFG, JSON.stringify(cfg || {})); return cfgLocal(); }
function apagarCfgLocal() { localStorage.removeItem(CHAVE_CFG); }

/* reúne config.js + o que foi salvo no painel */
function servico() {
    const local = cfgLocal();
    return {
        tipo: local.tipo || V.servico || 'emailjs',
        email: local.email || V.email || '',
        chavePublica: local.chavePublica || V.emailjsChavePublica || '',
        servico: local.servico || V.emailjsServico || '',
        modelo: local.modelo || V.emailjsModelo || '',
        expiraMin: Number(local.expiraMin || V.expiraMin || 15),
    };
}

function configurado() {
    const s = servico();
    return !!(s.email && s.chavePublica && s.servico && s.modelo);
}

function ativo() {
    if (localStorage.getItem(CHAVE_OFF) === '1') return false;
    return V.ativo !== false;
}
function desligar() { localStorage.setItem(CHAVE_OFF, '1'); }
function ligar() { localStorage.removeItem(CHAVE_OFF); }

/* ---------- utilidades ---------- */
function aleatorio(n) {
    const letras = 'abcdefghijkmnopqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < n; i++) s += letras[Math.floor(Math.random() * letras.length)];
    return s;
}
function gerarCodigo() { return String(Math.floor(100000 + Math.random() * 900000)); }
function esc(t) {
    return String(t == null ? '' : t)
        .replace(/&/g, '&' + 'amp;').replace(/</g, '&' + 'lt;')
        .replace(/>/g, '&' + 'gt;').replace(/"/g, '&' + 'quot;').replace(/'/g, '&' + '#39;');
}
function nomeNavegador() {
    const ua = navigator.userAgent;
    if (/Edg\//.test(ua)) return 'Edge';
    if (/OPR\//.test(ua)) return 'Opera';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'Navegador';
}
function sistema() {
    const ua = navigator.userAgent;
    if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Android/.test(ua)) return 'Android';
    if (/iPhone|iPad/.test(ua)) return 'iPhone/iPad';
    if (/Mac OS X/.test(ua)) return 'macOS';
    if (/Linux/.test(ua)) return 'Linux';
    return 'Desconhecido';
}
function telaInfo() {
    return screen.width + 'x' + screen.height + ' · ' + (navigator.languages ? navigator.languages[0] : 'pt-BR');
}

/* endereço absoluto da página de aprovação */
function enderecoAprovar(pedido, acao) {
    let base = location.origin;
    if (!base || base === 'null' || /^file:/.test(base)) {
        base = location.href.replace(/pages\/[^/]*$/, '');
    }
    /* barra garantida entre a base e o caminho (sem ela o link sairia
       "...netlify.apppages/aprovar.html" — bug real visto no e-mail) */
    return base.replace(/\/+$/, '') + '/pages/aprovar.html?p=' + pedido.id + '&a=' + acao + '&c=' + pedido.codigo;
}

/* dados de onde veio o pedido */
async function dadosDoPedido() {
    const info = {
        quando: new Date().toLocaleString('pt-BR'),
        ip: '', cidade: '', regiao: '', pais: '',
        navegador: nomeNavegador(), sistema: sistema(), tela: telaInfo(),
        url: location.href.split('?')[0],
    };
    try {
        const r1 = await fetch('https://api.ipify.org?format=json');
        const j1 = await r1.json();
        info.ip = j1.ip || '';
    } catch (e) { /* sem internet ou bloqueado */ }
    if (info.ip) {
        try {
            const r2 = await fetch('https://ipwho.is/' + info.ip);
            const j2 = await r2.json();
            if (j2 && j2.success !== false) {
                info.cidade = j2.city || '';
                info.regiao = j2.region || '';
                info.pais = j2.country || '';
            }
        } catch (e) { /* ignora */ }
    }
    return info;
}

function corpoEmail(pedido, info) {
    /* só o essencial: de onde veio o pedido + o código para colar no site.
       (os botões AUTORIZAR/NÃO AUTORIZAR foram removidos a pedido da professora) */
    return [
        'Alguém digitou a senha correta do painel (Área Restrita).',
        '',
        'QUANDO: ' + info.quando,
        'DE ONDE: ' + [info.cidade, info.regiao, info.pais].filter(Boolean).join(' / ') + (info.cidade ? '' : ' (cidade não identificada)'),
        'IP: ' + (info.ip || 'não identificado'),
        'NAVEGADOR: ' + info.navegador + ' no ' + info.sistema,
        'TELA: ' + info.tela,
        'PÁGINA: ' + info.url,
        '',
        'CÓDIGO DE ENTRADA: ' + pedido.codigo,
        '',
        'Digite esse código no site para entrar no painel.',
    ].join('\n');
}

/* ---------- envio ---------- */
async function enviarEmail(pedido, info) {
    const s = servico();

    if (!s.email) throw new Error('Nenhum e-mail configurado para receber a verificação.');

    /* ---------------- EmailJS (padrão) ---------------- */
    if (s.tipo === 'emailjs') {
        if (!s.chavePublica || !s.servico || !s.modelo) {
            throw new Error('A verificação por e-mail ainda não foi configurada (veja COMO-FUNCIONA-A-VERIFICACAO.md — aba Senhas).');
        }
        const deOnde = [info.cidade, info.regiao, info.pais].filter(Boolean).join(' / ') || 'não identificada';
        const corpo = {
            service_id: s.servico,
            template_id: s.modelo,
            user_id: s.chavePublica,
            template_params: {
                email_destino: s.email,
                assunto: '🔐 Pedido de entrada no painel — Livrinhos da Andréa',
                pedido: pedido.id,
                codigo: pedido.codigo,
                quando: info.quando,
                de_onde: deOnde,
                ip: info.ip || 'não identificado',
                navegador: info.navegador + ' no ' + info.sistema,
                tela: info.tela,
                pagina: info.url,
                link_autorizar: enderecoAprovar(pedido, 1),
                link_nao_autorizar: enderecoAprovar(pedido, 0),
                /* variáveis do modelo PADRÃO do EmailJS — o corpo completo do
                   e-mail entra aqui, então ele chega com tudo (código, links,
                   de onde veio o pedido) mesmo sem editar o HTML do modelo */
                name: 'Livrinhos da Andréa',
                time: info.quando,
                message: corpoEmail(pedido, info),
            },
        };
        let res;
        try {
            res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(corpo),
            });
        } catch (e) {
            throw new Error('Não consegui falar com o serviço de e-mail. Se você abriu o site com duplo clique (file://), isso é bloqueado — use o site hospedado.');
        }
        const txt = await res.text().catch(() => '');
        if (!res.ok) {
            let msg = txt;
            try { const j = JSON.parse(txt); msg = j.message || txt; } catch (e) {}
            throw new Error('O serviço de e-mail recusou o envio (' + res.status + '): ' + String(msg).slice(0, 140));
        }
        return true;
    }

    /* ---------------- FormSubmit (opção antiga, costuma exigir ativação) ---------------- */
    if (s.tipo === 'formsubmit') {
        const corpo = corpoEmail(pedido, info);
        const res = await fetch('https://formsubmit.co/json/' + encodeURIComponent(s.email), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({
                _subject: '🔐 Pedido de entrada no painel — Livrinhos da Andréa',
                _template: 'table',
                _captcha: 'false',
                Quando: info.quando,
                De_onde: deOndeLocal(info),
                IP: info.ip || 'nao identificado',
                Navegador: info.navegador + ' no ' + info.sistema,
                message: corpo,
            }),
        });
        if (!res.ok) throw new Error('O serviço de e-mail recusou o envio (' + res.status + '). Use o EmailJS (veja COMO-FUNCIONA-A-VERIFICACAO.md).');
        return true;
    }

    throw new Error('Serviço de e-mail desconhecido: ' + s.tipo);
    function deOndeLocal(i) { return [i.cidade, i.regiao, i.pais].filter(Boolean).join(' / ') || 'nao identificada'; }
}

/* ---------- fluxo ---------- */
async function iniciarVerificacao() {
    const s = servico();
    if (!configurado()) {
        throw new Error('A verificação por e-mail não está configurada. Aba Senhas → "Configurar e-mail" (guia: COMO-FUNCIONA-A-VERIFICACAO.md).');
    }
    const info = await dadosDoPedido();
    const pedido = {
        id: aleatorio(12),
        codigo: gerarCodigo(),
        criadoEm: Date.now(),
        expiraEm: Date.now() + s.expiraMin * 60 * 1000,
        info: info,
    };
    gravarEstado(pedido);
    await enviarEmail(pedido, info);
    return pedido;
}

function pedidoAtual() {
    const p = lerEstado();
    if (!p) return null;
    if (p.expiraEm && Date.now() > p.expiraEm) { limparEstado(); return null; }
    return p;
}

function codigoConfere(digitado) {
    const p = pedidoAtual();
    if (!p) return { ok: false, motivo: 'Nenhum pedido ativo. Digite a senha de novo para pedir um código.' };
    const d = String(digitado || '').replace(/\D/g, '');
    if (d !== String(p.codigo)) return { ok: false, motivo: 'Código incorreto. Confira o e-mail e tente de novo.' };
    return { ok: true, pedido: p };
}

function concluir() { limparEstado(); }

/* decisão registrada pela página de aprovação (mesmo navegador) */
function decisaoLocal(id) {
    const v = localStorage.getItem('lda_aprovacao_' + id);
    return v === null ? null : v;
}

const Verificacao = {
    ativo, desligar, ligar, configurado,
    servico, salvarCfgLocal, apagarCfgLocal,
    iniciarVerificacao, pedidoAtual, codigoConfere, concluir, decisaoLocal,
    gerarCodigo, dadosDoPedido, enviarEmail, enderecoAprovar,
};

/* ---- exposição global (scripts clássicos) ---- */
window.LDA = window.LDA || {};
window.LDA.Verificacao = Verificacao;

})();