/*
 * Ponte de Impressao do Bobbie Goods
 * ------------------------------------------------------------------
 * Injetada dentro do documento do Bobbie Goods quando ele e aberto
 * pelo site. Garante que:
 *   1) o botao de imprimir do proprio Bobbie Goods funcione sempre;
 *   2) exista a opcao de imprimir a pagina selecionada na tela;
 *   3) exista a opcao de imprimir TODAS as paginas de uma vez;
 *   4) exista um caminho de volta para a biblioteca.
 *
 * Paleta e tipografia seguem o tema Vila dos Sentimentos (madeira, papel
 * creme e verde da folhagem) para nao destoar do conteudo.
 */
(function () {
    'use strict';

    var META = window.__LDA_BOBBIE_META__ || {};
    var paleta = {
        madeira: '#8c5c34',
        madeiraEscura: '#5d3a20',
        papel: '#fff8e9',
        tinta: '#54351e',
        verde: '#78925b',
        rosa: '#d63f7e',
    };

    /* ---------- 1. estilos da ponte (tela + impressao) ---------- */
    var estilo = document.createElement('style');
    estilo.textContent =
        '.lda-ponte{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;' +
        'margin-top:6px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}' +
        '.lda-ponte button,.lda-ponte a{font-family:inherit;border:1px solid #d4bb94;border-radius:999px;' +
        'background:#fff6e6;color:#623b23;font-size:15px;font-weight:700;padding:10px 18px;cursor:pointer;' +
        'text-decoration:none;display:inline-flex;align-items:center;gap:7px;box-shadow:0 2px 0 #d9c79b}' +
        '.lda-ponte button:hover,.lda-ponte a:hover{background:#fff;transform:translateY(-1px)}' +
        '.lda-ponte .primario{background:' + paleta.madeira + ';color:' + paleta.papel + ';border-color:' + paleta.madeiraEscura + ';' +
        'box-shadow:0 3px 0 ' + paleta.madeiraEscura + '}' +
        '.lda-ponte .primario:hover{background:#7a4e2b}' +
        '.lda-ponte .voltar{background:transparent;border-color:#b79a74;color:#efe0c6}' +
        '.lda-ponte .voltar:hover{background:rgba(255,248,233,.12);color:#fff8e9}' +
        '#ldaPrintAll{display:none}' +
        '@media print{' +
        'body.lda-print-all .print-sheet{display:none !important}' +
        'body.lda-print-all #ldaPrintAll{display:block !important}' +
        '#ldaPrintAll .lda-print-page{page-break-after:always;break-after:page;height:188mm;' +
        'display:flex;align-items:center;justify-content:center;overflow:hidden}' +
        '#ldaPrintAll .lda-print-page:last-child{page-break-after:auto;break-after:auto}' +
        '#ldaPrintAll img{display:block;max-width:100%;max-height:100%;object-fit:contain}' +
        '}';
    document.head.appendChild(estilo);

    /* ---------- 2. acesso as paginas do Bobbie Goods ---------- */
    function todasImagens() {
        try {
            if (typeof images !== 'undefined' && images && images.length) return images;
        } catch (e) { /* imagens podem nao existir neste modelo */ }
        var folhas = document.querySelectorAll('.leaf img');
        var lista = [];
        for (var i = 0; i < folhas.length; i++) lista.push(folhas[i].src);
        return lista;
    }

    function paginaSelecionada() {
        try {
            if (typeof selected !== 'undefined' && typeof selected === 'number') return selected;
        } catch (e) { /* sem seletor global */ }
        /* o modelo original marca a FOLHA (.leaf) com outline, nao a imagem */
        var marcadas = document.querySelectorAll('.leaf[style*="outline"]');
        for (var m = 0; m < marcadas.length; m++) {
            var estilo = marcadas[m].style.outline || '';
            if (estilo && estilo !== 'none' && !/0px/.test(estilo)) {
                var img = marcadas[m].querySelector('img');
                var lista = todasImagens();
                for (var i = 0; i < lista.length; i++) if (img && lista[i] === img.src) return i;
            }
        }
        var marcada = document.querySelector('.leaf img[style*="outline"]');
        if (marcada) {
            var folhas = document.querySelectorAll('.leaf img');
            for (var i = 0; i < folhas.length; i++) if (folhas[i] === marcada) return i;
        }
        return 0;
    }

    /* ---------- 3. impressao de uma pagina ---------- */
    function imprimirPagina(indice) {
        var lista = todasImagens();
        if (!lista.length) { window.print(); return; }
        var i = Math.max(0, Math.min(indice, lista.length - 1));
        var folha = document.getElementById('printSheet');
        var img = document.getElementById('printImage');
        if (!folha || !img) {
            /* modelo sem folha de impressao: cria uma */
            folha = document.createElement('div');
            folha.className = 'print-sheet';
            img = document.createElement('img');
            img.id = 'printImage';
            img.alt = 'Desenho escolhido para colorir';
            folha.appendChild(img);
            document.body.appendChild(folha);
            estilo.textContent += '@media print{.layout{display:none !important}.print-sheet{display:flex !important;' +
                'width:100%;height:190mm;align-items:center;justify-content:center}' +
                '.print-sheet img{max-width:100%;max-height:100%;object-fit:contain}}';
        }
        document.body.classList.remove('lda-print-all');
        var disparar = function () { setTimeout(function () { window.print(); }, 40); };
        img.onload = disparar;
        img.onerror = disparar;
        img.src = lista[i];
        if (img.complete) disparar();
    }

    /* ---------- 4. impressao de TODAS as paginas ---------- */
    function imprimirTodas() {
        var lista = todasImagens();
        if (!lista.length) { window.print(); return; }
        var cont = document.getElementById('ldaPrintAll');
        if (!cont) {
            cont = document.createElement('div');
            cont.id = 'ldaPrintAll';
            document.body.appendChild(cont);
        }
        cont.innerHTML = '';
        for (var i = 0; i < lista.length; i++) {
            var pagina = document.createElement('div');
            pagina.className = 'lda-print-page';
            var img = document.createElement('img');
            img.src = lista[i];
            img.alt = 'Pagina ' + (i + 1);
            pagina.appendChild(img);
            cont.appendChild(pagina);
        }
        document.body.classList.add('lda-print-all');
        var esperar = function () {
            setTimeout(function () {
                window.print();
            }, 450);
        };
        if (window.addEventListener) {
            window.addEventListener('afterprint', function () {
                document.body.classList.remove('lda-print-all');
                var c = document.getElementById('ldaPrintAll');
                if (c) c.innerHTML = '';
            }, { once: true });
        }
        esperar();
    }

    /* ---------- 5. botoes ---------- */
    var controles = document.querySelector('.controls');
    if (!controles) {
        controles = document.createElement('nav');
        controles.className = 'controls';
        var layout = document.querySelector('.layout');
        if (layout) layout.appendChild(controles); else document.body.appendChild(controles);
    }

    var ponte = document.createElement('div');
    ponte.className = 'lda-ponte';

    var btnTodas = document.createElement('button');
    btnTodas.type = 'button';
    btnTodas.className = 'primario';
    btnTodas.textContent = 'Imprimir todas as paginas';
    btnTodas.title = 'Imprime todos os desenhos, um por folha';
    btnTodas.addEventListener('click', function () { imprimirTodas(); });

    var btnPagina = document.createElement('button');
    btnPagina.type = 'button';
    btnPagina.textContent = 'Imprimir pagina selecionada';
    btnPagina.title = 'Imprime o desenho que voce selecionou na tela';
    btnPagina.addEventListener('click', function () { imprimirPagina(paginaSelecionada()); });

    var btnVoltar = document.createElement('a');
    btnVoltar.className = 'voltar';
    btnVoltar.href = META.volta || '../biblioteca.html';
    btnVoltar.textContent = 'Voltar para a biblioteca';

    ponte.appendChild(btnPagina);
    ponte.appendChild(btnTodas);
    ponte.appendChild(btnVoltar);
    controles.appendChild(ponte);

    /* ---------- 6. o botao original do Bobbie Goods sempre funciona ---------- */
    var original = document.getElementById('print');
    if (original) {
        var anterior = original.onclick;
        original.onclick = function (e) {
            try {
                if (typeof anterior === 'function') { anterior.call(original, e); return; }
            } catch (err) { /* cai no resgate */ }
            imprimirPagina(paginaSelecionada());
        };
    }

    /* ---------- 7. seletor de desenho (garante que sempre da para escolher) ---------- */
    var folhas = document.querySelectorAll('.leaf');
    for (var i = 0; i < folhas.length; i++) {
        (function (folha) {
            folha.addEventListener('click', function () {
                var img = folha.querySelector('img');
                if (!img) return;
                var lista = todasImagens();
                var indice = -1;
                for (var k = 0; k < lista.length; k++) if (lista[k] === img.src) { indice = k; break; }
                if (indice < 0) return;
                try { selected = indice; } catch (e) { /* sem seletor global */ }
                if (typeof updateSelection === 'function') {
                    try { updateSelection(); } catch (e) { /* opcional */ }
                }
                for (var j = 0; j < folhas.length; j++) {
                    folhas[j].style.outline = 'none';
                    folhas[j].style.outlineOffset = '-3px';
                }
                folha.style.outline = '3px solid ' + paleta.verde;
                folha.style.outlineOffset = '-3px';
                if (original) {
                    original.textContent = indice === 0 ? 'Imprimir capa' : 'Imprimir desenho ' + indice;
                }
            });
        })(folhas[i]);
    }

    window.LDA_BOBBIE_PRINT = { pagina: imprimirPagina, todas: imprimirTodas };
})();
