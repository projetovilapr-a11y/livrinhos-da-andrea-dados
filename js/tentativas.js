/*
 * js/tentativas.js — trava de tentativas de senha + registro local
 * ------------------------------------------------------------------
 * 5 erros de senha no painel = bloqueio de 5 minutos (guarda data/hora
 * e resultado das tentativas neste navegador). Não substitui a trava do
 * servidor (a Pages Function limita por IP) — é a primeira porta.
 */
(function () {
'use strict';

var CHAVE = 'lda_tentativas_login';
var MAX_ERROS = 5;
var MINUTOS = 5;

function ler() {
    try { return JSON.parse(localStorage.getItem(CHAVE) || 'null') || { erros: [], log: [] }; } catch (e) { return { erros: [], log: [] }; }
}
function salvar(v) { try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch (e) {} }

var T = {
    bloqueado: function () {
        var erros = ler().erros || [];
        var agora = Date.now();
        erros = erros.filter(function (t) { return agora - t < MINUTOS * 60000; });
        return erros.length >= MAX_ERROS;
    },
    esperaMin: function () {
        var erros = (ler().erros || []).filter(function (t) { return Date.now() - t < MINUTOS * 60000; });
        if (erros.length < MAX_ERROS) return 0;
        var maisAntigo = Math.min.apply(null, erros);
        return Math.max(1, Math.ceil((MINUTOS * 60000 - (Date.now() - maisAntigo)) / 60000));
    },
    registrar: function (ok) {
        var v = ler();
        var agora = Date.now();
        v.erros = (v.erros || []).filter(function (t) { return agora - t < MINUTOS * 60000; });
        if (ok) v.erros = [];
        else v.erros.push(agora);
        v.log = (v.log || []).slice(-19);
        v.log.push({ quando: new Date().toISOString(), ok: !!ok });
        salvar(v);
    },
    limpar: function () { salvar({ erros: [], log: [] }); },
    ultimas: function () { return (ler().log || []).slice(-5).reverse(); },
    total: function () { return (ler().log || []).length; },
};

window.LDA = window.LDA || {};
window.LDA.Tentativas = T;
})();