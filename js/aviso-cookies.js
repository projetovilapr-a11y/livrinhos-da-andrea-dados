/*
 * js/aviso-cookies.js — aviso de cookies/armazenamento (LGPD)
 * ------------------------------------------------------------------
 * O site não usa cookies de rastreadores. O que existe é o armazenamento
 * local necessário (conta, catálogo, preferências) — e, antes desta
 * atualização, as fontes do Google (que saíram). Mesmo assim, a lei pede
 * transparência: na primeira visita aparece uma barra discreta com
 * ACEITAR e RECUSAR com o mesmo destaque e o link para a política.
 * A escolha fica guardada (data + decisão) e a barra não volta.
 * Não bloqueia o uso do site (não é paywall de consentimento).
 */
(function () {
'use strict';

var CHAVE = 'lda_aviso_dados';
var DIAS = 180;

function guardado() {
    try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; }
}
function fresquinho(v) {
    if (!v || !v.em) return false;
    var em = new Date(v.em).getTime();
    return isFinite(em) && (Date.now() - em) < DIAS * 86400000;
}

function linkPolitica() {
    return /\/pages\//.test(location.pathname) ? 'privacidade.html#cookies' : 'pages/privacidade.html#cookies';
}

function barra() {
    var el = document.createElement('div');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Aviso sobre dados e cookies');
    el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99998;pointer-events:none;' +
        'background:#3d2b1f;color:#fdf6ea;font-family:var(--fonte-texto,Nunito,system-ui),system-ui;' +
        'font-size:.92rem;line-height:1.45;padding:14px 16px;display:flex;gap:12px;' +
        'flex-wrap:wrap;align-items:center;justify-content:center;box-shadow:0 -4px 18px rgba(0,0,0,.25);';
    el.innerHTML =
        '<span style="max-width:680px;pointer-events:auto;">Guardamos só o necessário para a loja funcionar (conta, catálogo e ' +
        'suas compras) — sem rastreadores nem anúncios. ' +
        '<a href="' + linkPolitica() + '" style="color:#ffd166;text-decoration:underline;">Entenda na Política de Privacidade</a>.</span>' +
        '<span style="display:flex;gap:8px;flex-wrap:wrap;pointer-events:auto;">' +
        '<button type="button" data-d="recusar" style="cursor:pointer;border:2px solid #ffd166;background:transparent;color:#ffd166;' +
        'font-weight:700;padding:9px 18px;border-radius:999px;font-size:.9rem;">Recusar</button>' +
        '<button type="button" data-d="aceitar" style="cursor:pointer;border:2px solid #ffd166;background:#ffd166;color:#3d2b1f;' +
        'font-weight:700;padding:9px 18px;border-radius:999px;font-size:.9rem;">Aceitar</button>' +
        '</span>';
    el.addEventListener('click', function (e) {
        var qual = e.target && e.target.getAttribute && e.target.getAttribute('data-d');
        if (!qual) return;
        try {
            localStorage.setItem(CHAVE, JSON.stringify({ decisao: qual, em: new Date().toISOString() }));
        } catch (err) { /* modo privativo: a barra volta na próxima visita, sem problema */ }
        if (el.parentNode) el.parentNode.removeChild(el);
        document.dispatchEvent(new CustomEvent('lda:aviso-dados', { detail: { decisao: qual } }));
    });
    document.body.appendChild(el);
}

function iniciar() {
    if (!document.body) return;
    var v = guardado();
    if (fresquinho(v)) return;
    /* o leitor e a atividade de colorir são tela cheia: o aviso não atrapalha */
    if (/ler\.html|colorir\.html/.test(location.pathname)) return;
    barra();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
} else { iniciar(); }

window.LDA = window.LDA || {};
window.LDA.avisoDados = { guardado: guardado, abrir: function () { if (!document.querySelector('[aria-label="Aviso sobre dados e cookies"]')) barra(); } };
})();