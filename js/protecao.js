/*
 * js/protecao.js — Proteção de conteúdo em todo o site
 * Desativa menu de contexto, arraste de imagens, atalhos de
 * salvar/imprimir/ver-código e seleção/cópia fora de campos.
 * Carregar com defer em todas as páginas.
 */
(function () {
    var PERMITIDO = 'input, textarea, select, [contenteditable="true"]';

    function emCampo(e) {
        var t = e.target;
        return t && t.closest && t.closest(PERMITIDO);
    }

    document.addEventListener('contextmenu', function (e) {
        if (emCampo(e)) return;
        e.preventDefault();
    });

    document.addEventListener('dragstart', function (e) {
        var t = e.target && e.target.tagName;
        if (t === 'IMG' || t === 'CANVAS' || t === 'PICTURE' || t === 'SVG' || t === 'VIDEO') e.preventDefault();
    });

    document.addEventListener('keydown', function (e) {
        var k = (e.key || '').toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'p' || k === 'u')) {
            if (emCampo(e)) return;
            e.preventDefault();
        }
    });

    /* desencoraja cópia de texto fora de campos */
    document.addEventListener('copy', function (e) {
        if (emCampo(e)) return;
        e.preventDefault();
    });

    function proteger(img) {
        img.setAttribute('draggable', 'false');
        img.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    function varrer(no) {
        if (!no) return;
        if (no.tagName === 'IMG') proteger(no);
        if (no.querySelectorAll) no.querySelectorAll('img').forEach(proteger);
    }
    varrer(document);
    new MutationObserver(function (muts) {
        muts.forEach(function (m) {
            m.addedNodes.forEach(function (n) { if (n.nodeType === 1) varrer(n); });
        });
    }).observe(document.documentElement, { childList: true, subtree: true });

    /* aviso amigável no console */
    try {
        console.log('%cLivrinhos da Andréa', 'font-size:18px;font-weight:bold;color:#D63F7E');
        console.log('%cTodo o conteúdo deste site (histórias e ilustrações) é protegido por direito autoral. ' +
            'Copiar, baixar ou redistribuir sem autorização é proibido.', 'color:#8B4513');
    } catch (e) {}
})();
