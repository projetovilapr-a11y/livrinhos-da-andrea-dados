/*
 * ==================================================================
 * LIVRINHOS DA ANDRÉA — Motor de leitura oficial (runtime)
 * ==================================================================
 * Baseado no motor da "Vila dos Sentimentos", agora canônico do site.
 * Os dados do livro chegam descriptografados via window.__LDA_BOOK__
 * (definidos pelo leitor antes da montagem do documento) e NUNCA são
 * gravados em arquivo, DOM persistente ou URL — só em memória.
 *
 * Proteção do conteúdo:
 *  - menu de contexto desativado em todo o documento
 *  - arrastar imagens desativado
 *  - seleção de texto/cópia desativada
 *  - Ctrl+S / Ctrl+P / Ctrl+U bloqueados
 */
(function () {
'use strict';

/* ================= dados ================= */
const DADOS = window.__LDA_BOOK__;
if (!DADOS || !DADOS.pages || !DADOS.pages.length) {
    document.body.innerHTML =
        '<p style="color:#fff4e4;text-align:center;padding:3rem;font:16px system-ui">' +
        'Não foi possível carregar este livro. Feche a aba e abra-o novamente pela sua ' +
        'Biblioteca. Se o problema continuar, entre em contato com a Livrinhos da Andréa.</p>';
    return;
}
const IMG = DADOS.img || {};
const PAGES = DADOS.pages;
const MODO_HTML = DADOS.formato === 'html'; // documento genérico já montado

/* ================= proteção global ================= */
document.addEventListener('contextmenu', function (e) { e.preventDefault(); }, true);
document.addEventListener('dragstart', function (e) {
    var t = e.target && e.target.tagName;
    if (t === 'IMG' || t === 'CANVAS' || t === 'PICTURE' || t === 'SVG' || t === 'VIDEO') e.preventDefault();
}, true);
document.addEventListener('selectstart', function (e) { e.preventDefault(); }, true);
document.addEventListener('copy', function (e) { e.preventDefault(); }, true);
document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'p' || k === 'u')) { e.preventDefault(); }
}, true);
try {
    var st = document.createElement('style');
    st.textContent = 'html,body{-webkit-user-select:none;user-select:none}' +
        'img{-webkit-user-drag:none;pointer-events:auto}' +
        '::selection{background:transparent}';
    document.head.appendChild(st);
} catch (e) {}

if (MODO_HTML) return; // documento genérico: o próprio HTML já veio montado

/* ================= atalhos ================= */
const $id = s => document.getElementById(s);
const bookEl = $id('book'), wrapEl = $id('wrap');
const leftEl = $id('left'), rightEl = $id('right');
const counterEl = $id('counter'), progressEl = $id('progressBar');
const prevBtn = $id('prev'), nextBtn = $id('next');
const coverEl = $id('frontCover'), openBtn = $id('openCover'), coverArt = $id('coverArt');
const fsBtn = $id('fullscreenBtn');
const tableEl = document.querySelector('.table');
if (!bookEl || !leftEl || !rightEl) return;

const TOTAL = PAGES.length / 2;
/* telefone real: toque primário + lado curto da tela física <= 500px CSS */
const isMobile = () => matchMedia('(pointer:coarse)').matches &&
                 Math.min(screen.width, screen.height) <= 500;
let idx = 0, busy = false, autoFS = false;

/* ================= páginas ================= */
const cache = new Map();
function pageHTML(n){
    if (!PAGES[n]) return '';
    if (!cache.has(n)) cache.set(n, PAGES[n].replace(/data-img="([^"]+)"/g, (m, k) => 'src="' + (IMG[k] || '') + '"'));
    return cache.get(n);
}
/* pré-decodifica as imagens da abertura seguinte (virada suave) */
function warm(i){
    if (i < 0 || i >= TOTAL) return;
    for (let p = i*2; p < i*2+2; p++) {
        const tpl = PAGES[p]; if (!tpl) continue;
        const m = tpl.match(/data-img="([^"]+)"/);
        if (m && IMG[m[1]]) { const pre = new Image(); pre.src = IMG[m[1]]; }
    }
}

/* reduz a fonte até o texto caber na folha (nunca estoura) */
function autofit(leaf){
    const pg = leaf.firstElementChild;
    if (!pg || !pg.classList || !pg.classList.contains('pg')) return;
    pg.style.fontSize = '';
    let guard = 0;
    while (pg.scrollHeight > pg.clientHeight + 2 && guard < 8) {
        const fs = parseFloat(getComputedStyle(pg).fontSize);
        if (fs <= 8) break;
        pg.style.fontSize = (fs * .93) + 'px';
        guard++;
    }
}

/* ================= render ================= */
function render(){
    leftEl.innerHTML  = pageHTML(idx*2);
    rightEl.innerHTML = pageHTML(idx*2+1);
    counterEl.textContent = (idx+1) + ' / ' + TOTAL;
    if (progressEl) progressEl.style.width = ((idx+1)/TOTAL*100) + '%';
    nextBtn.disabled = idx >= TOTAL-1;
    prevBtn.disabled = false;
    autofit(leftEl); autofit(rightEl);
    warm(idx+1);
}

/* ================= virada 3D ================= */
function move(dir){
    if (busy) return;
    const dest = idx + dir;
    if (dest < 0) { showCover(); return; }
    if (dest >= TOTAL) return;
    busy = true;
    prevBtn.disabled = nextBtn.disabled = true;
    warm(dest);

    /* folha congelada preserva o lado que não vira */
    const still = document.createElement('div');
    still.className = 'still-leaf ' + (dir === 1 ? 'l' : 'r');
    still.innerHTML = pageHTML(dir === 1 ? idx*2 : idx*2+1);
    bookEl.appendChild(still);

    /* o spread novo já fica por baixo */
    leftEl.innerHTML  = pageHTML(dest*2);
    rightEl.innerHTML = pageHTML(dest*2+1);

    const turner = document.createElement('div');
    turner.className = 'turner ' + (dir === 1 ? 'forward' : 'backward');
    const front = document.createElement('div'); front.className = 'turnface front';
    const back  = document.createElement('div'); back.className  = 'turnface back';
    if (dir === 1) { front.innerHTML = pageHTML(idx*2+1); back.innerHTML = pageHTML(dest*2); }
    else           { front.innerHTML = pageHTML(idx*2);   back.innerHTML = pageHTML(dest*2+1); }
    turner.appendChild(front); turner.appendChild(back);
    bookEl.appendChild(turner);

    /* ajusta o tamanho ANTES da animação: o texto não pode "pular" de
       tamanho no meio da virada */
    autofit(still); autofit(leftEl); autofit(rightEl); autofit(front); autofit(back);

    let done = false;
    const halfway = setTimeout(() => still.remove(), 290);
    const finish = () => {
        if (done) return; done = true;
        clearTimeout(halfway); still.remove(); turner.remove();
        idx = dest; busy = false; render();
    };
    turner.addEventListener('transitionend', e => { if (e.propertyName === 'transform') finish(); }, { once: true });
    requestAnimationFrame(() => requestAnimationFrame(() => turner.classList.add('go')));
    setTimeout(finish, 760);
}

/* ================= capa ================= */
const hintEl = $id('hint');
let hintTimer = 0;
function armHintFade(){
    if (!hintEl) return;
    clearTimeout(hintTimer);
    hintEl.classList.remove('faded');
    hintTimer = setTimeout(() => hintEl.classList.add('faded'), 6000);
}
function showCover(){
    if (coverEl) coverEl.hidden = false;
    document.body.classList.remove('reading');
    clearTimeout(hintTimer);
    if (hintEl) hintEl.classList.remove('faded');
    if (autoFS) { exitFS(); autoFS = false; }
    unlockOrientation();
    fit();
}
async function openBook(){
    if (coverEl) coverEl.hidden = true;
    document.body.classList.add('reading');
    render();
    fit();
    armHintFade();
    if (isMobile()) {
        try { await enterFS(); autoFS = true; } catch (e) { /* iOS: fallback CSS gira o livro */ }
        try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); }
        catch (e) { /* sem suporte: fallback CSS cuida da rotação */ }
    }
}
if (openBtn) openBtn.addEventListener('click', openBook);

/* ================= tela cheia ================= */
const SVG_ENTER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/></svg>';
const SVG_EXIT  = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v4a2 2 0 0 1-2 2H3M21 9h-4a2 2 0 0 1-2-2V3M15 21v-4a2 2 0 0 1 2-2h4M3 15h4a2 2 0 0 1 2 2v4"/></svg>';
function fsElement(){ return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement; }
function enterFS(){
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (!fn) return Promise.reject(new Error('sem suporte a fullscreen'));
    return Promise.resolve(fn.call(el));
}
function exitFS(){
    const fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (fn) fn.call(document);
}
function unlockOrientation(){
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
}
function updateFSBtn(){
    if (!fsBtn) return;
    const isFS = !!fsElement();
    fsBtn.innerHTML = isFS ? SVG_EXIT : SVG_ENTER;
    fsBtn.setAttribute('aria-label', isFS ? 'Sair da tela cheia' : 'Entrar em tela cheia');
    fsBtn.title = isFS ? 'Sair da tela cheia' : 'Tela cheia';
    if (!isFS && autoFS) { autoFS = false; unlockOrientation(); }
}
if (fsBtn) fsBtn.addEventListener('click', async () => {
    if (fsElement()) { exitFS(); return; }
    try { await enterFS(); } catch (e) {}
    if (isMobile() && document.body.classList.contains('reading')) {
        try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); }
        catch (e) {}
    }
});
document.addEventListener('fullscreenchange', () => { updateFSBtn(); fit(); setTimeout(fit, 350); });
document.addEventListener('webkitfullscreenchange', () => { updateFSBtn(); fit(); setTimeout(fit, 350); });
document.addEventListener('msfullscreenchange', updateFSBtn);

/* ================= dimensionamento ================= */
function chromeHeight(){
    const kids = Array.from(wrapEl.children);
    const gap = parseFloat(getComputedStyle(wrapEl).rowGap) || 0;
    let h = Math.max(0, kids.length-1) * gap;
    for (const c of kids) { if (c !== bookEl) h += c.offsetHeight; }
    h += parseFloat(getComputedStyle(bookEl).marginBottom) || 0;
    return h;
}
function fit(){
    const rs = getComputedStyle(bookEl).aspectRatio;
    let ar = 1.5;
    if (rs) {
        const parts = rs.split('/').map(s => parseFloat(s));
        ar = parts.length > 1 ? parts[0]/parts[1] : parts[0];
    }
    const rotated = getComputedStyle(wrapEl).position === 'fixed';
    const t = getComputedStyle(tableEl);
    /* NITIDEZ MOBILE — alinhamento à grade de pixels físicos */
    const coarse = matchMedia('(pointer:coarse)').matches;
    const dpr = window.devicePixelRatio || 1;
    const snap = v => Math.round(v * dpr) / dpr;
    if (rotated && coarse) {
        wrapEl.style.width = wrapEl.style.height = '';
        wrapEl.style.left = wrapEl.style.top = '';
        wrapEl.style.marginLeft = wrapEl.style.marginTop = '';
        const Wt = Math.round(parseFloat(getComputedStyle(wrapEl).width)  * dpr);
        const Ht = Math.round(parseFloat(getComputedStyle(wrapEl).height) * dpr);
        const x0 = Math.round((window.innerWidth  * dpr - Ht) / 2);
        const y0 = Math.round((window.innerHeight * dpr - Wt) / 2);
        wrapEl.style.width  = (Wt / dpr) + 'px';
        wrapEl.style.height = (Ht / dpr) + 'px';
        wrapEl.style.left = ((x0 + (Ht - Wt) / 2) / dpr) + 'px';
        wrapEl.style.top  = ((y0 + (Wt - Ht) / 2) / dpr) + 'px';
        wrapEl.style.marginLeft = '0px';
        wrapEl.style.marginTop  = '0px';
    } else {
        wrapEl.style.width = wrapEl.style.height = wrapEl.style.left = wrapEl.style.top = '';
        wrapEl.style.marginLeft = wrapEl.style.marginTop = '';
    }
    let w;
    const apply = () => {
        const chrome = chromeHeight();
        let availW, availH;
        if (rotated) {
            availW = wrapEl.clientWidth;
            availH = wrapEl.clientHeight - chrome;
        } else {
            availW = wrapEl.clientWidth;
            availH = window.innerHeight - (parseFloat(t.paddingTop) + parseFloat(t.paddingBottom)) - chrome;
        }
        w = Math.max(180, Math.min(availW, availH * ar, 1150));
        if (coarse) w = snap(w);
        bookEl.style.width = w + 'px';
    };
    apply();
    /* pós-checagem: o livro nunca fica por cima dos controles */
    let guard = 0;
    if (rotated) {
        while (guard++ < 6 && wrapEl.scrollHeight > wrapEl.clientHeight + 1) {
            w = Math.max(160, Math.round(w * .94));
            if (coarse) w = snap(w);
            bookEl.style.width = w + 'px';
        }
    } else {
        const prog = wrapEl.querySelector('.progress');
        const reading = () => document.body.classList.contains('reading');
        while (guard++ < 6) {
            const last = wrapEl.children[wrapEl.children.length - 1];
            const fitsViewport = !last || last.getBoundingClientRect().bottom <= window.innerHeight + 1;
            const gapOk = !reading() || !prog ||
                (prog.getBoundingClientRect().top - bookEl.getBoundingClientRect().bottom >= 6);
            if (fitsViewport && gapOk) break;
            w = Math.max(160, Math.round(w * .94));
            if (coarse) w = snap(w);
            bookEl.style.width = w + 'px';
        }
    }
    const h = bookEl.offsetHeight || w / ar;
    bookEl.style.setProperty('--bw', w + 'px');
    bookEl.style.setProperty('--bh', h + 'px');
    autofit(leftEl); autofit(rightEl);
}

/* ================= eventos ================= */
/* ATALHOS_TECLADO: setas/espaco viram, PageUp/Down tambem, Inicio volta pra capa,
       F = tela cheia, Esc sai da tela cheia. (nao atrapalha quando se digita num campo) */
    document.addEventListener('keydown', function (e) {
        const alvo = e.target;
        const digitando = alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable);
        if (digitando) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        switch (e.key) {
            case 'ArrowRight':
            case 'PageDown':
            case ' ':
                e.preventDefault(); move(1); break;
            case 'ArrowLeft':
            case 'PageUp':
                e.preventDefault(); move(-1); break;
            case 'Home':
                e.preventDefault(); showCover(); break;
            case 'End':
                e.preventDefault(); move(TOTAL - 1 - idx); break;
            case 'f':
            case 'F':
                e.preventDefault(); if (fsBtn) fsBtn.click(); break;
            case 'Escape':
                if (document.fullscreenElement) { document.exitFullscreen(); } break;
        }
    });

    if (prevBtn) prevBtn.addEventListener('click', () => move(-1));
if (nextBtn) nextBtn.addEventListener('click', () => move(1));

document.addEventListener('keydown', e => {
    if (coverEl && !coverEl.hidden) {
        if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBook(); }
        return;
    }
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
});

/* deslizar (swipe) e tocar nas bordas */
let ptr = null;
bookEl.addEventListener('pointerdown', e => { ptr = { x: e.clientX, y: e.clientY, moved: false }; });
bookEl.addEventListener('pointermove', e => {
    if (ptr && Math.hypot(e.clientX-ptr.x, e.clientY-ptr.y) > 12) ptr.moved = true;
});
bookEl.addEventListener('pointerup', e => {
    if (!ptr) return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (Math.abs(dx) > 48 && Math.abs(dy) < 90) { move(dx < 0 ? 1 : -1); }
    else if (!ptr.moved && (!coverEl || coverEl.hidden)) {
        if (e.target.closest('#left')) move(-1);
        else if (e.target.closest('#right')) move(1);
    }
    ptr = null;
});
bookEl.addEventListener('pointercancel', () => { ptr = null; });

/* redimensionamento */
const ro = new ResizeObserver(() => fit());
ro.observe(wrapEl);
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => { setTimeout(fit, 120); setTimeout(fit, 500); });
if (window.visualViewport) visualViewport.addEventListener('resize', () => { fit(); setTimeout(fit, 300); });

/* ================= boot ================= */
const qs = new URLSearchParams(location.search);
const pgParam = parseInt(qs.get('pg') || '0', 10);
if (pgParam >= 1 && pgParam <= TOTAL) idx = pgParam - 1;
if (qs.get('abrir') === '1') {
    if (coverEl) coverEl.hidden = true;
    document.body.classList.add('reading');
}
if (coverArt && IMG.i01) coverArt.src = IMG.i01;
updateFSBtn();
render();
fit();
})();
