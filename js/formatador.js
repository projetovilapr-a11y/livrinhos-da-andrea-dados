(function () {
'use strict';

/**
 * Livrinhos da Andréa — Formatador de livros
 * ------------------------------------------------------------------
 * Recebe um livro pronto em HTML (formato "Vila": CSS + estrutura
 * + const IMG + const PAGES) e o transforma em componentes
 * normalizados que o leitor oficial do site sabe abrir — o livro
 * sempre rodará com o motor aprovado, independentemente de pequenas
 * variações no arquivo original.
 *
 * Também aceita qualquer HTML simples (formato "html"), que será
 * exibido como documento dentro da proteção do leitor.
 */

/* ---------- extração de blocos balanceados ---------- */
function extrairDelimitado(src, marcaInicio, abertura, fechamento) {
    const i = src.indexOf(marcaInicio);
    if (i < 0) return null;
    const start = src.indexOf(abertura, i);
    if (start < 0) return null;
    let depth = 0, inStr = false, esc = false, quote = '';
    for (let p = start; p < src.length; p++) {
        const c = src[p];
        if (inStr) {
            if (esc) { esc = false; continue; }
            if (c === '\\') { esc = true; continue; }
            if (c === quote) { inStr = false; }
            continue;
        }
        if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
        if (c === abertura) depth++;
        else if (c === fechamento) { depth--; if (depth === 0) return src.slice(start, p + 1); }
    }
    return null;
}

function parseJS(texto) {
    // os dados do formato Vila são JSON válido; fallback seguro:
    try { return JSON.parse(texto); } catch (_) {}
    return (new Function('return (' + texto + ')'))();
}

/* ---------- limpeza de HTML ---------- */
function limparBody(html, markerBody) {
    const iBody = html.indexOf('<body');
    if (iBody < 0) return html;
    const iOpen = html.indexOf('>', iBody);
    let fim = html.indexOf('<script', iOpen);
    if (fim < 0) fim = html.indexOf('</body>', iOpen);
    if (fim < 0) fim = html.length;
    return html.slice(iOpen + 1, fim).trim();
}

/* ---------- thumbnail da capa via canvas ---------- */
/* ATENCAo: SVGs com apenas viewBox (sem width/height) carregam com 0x0 no
   <img>. Nesse caso a escala daria 0/NaN e a capa saida em branco — por isso
   o desenho ocupa a area da capa inteira quando nao ha dimensao intriseca. */
async function gerarThumb(src, largura = 220, altura = 330, qualidade = 0.78) {
    return new Promise((resolve) => {
        let fechou = false;
        const fim = (v) => { if (!fechou) { fechou = true; clearTimeout(timer); resolve(v); } };
        const timer = setTimeout(() => fim(null), 8000);
        const img = new Image();
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = largura; canvas.height = altura;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff8e9';
                ctx.fillRect(0, 0, largura, altura);
                const sw = img.naturalWidth || img.width || 0;
                const sh = img.naturalHeight || img.height || 0;
                if (sw > 0 && sh > 0) {
                    const escala = Math.min(largura / sw, altura / sh);
                    if (!(escala > 0) || !isFinite(escala)) { fim(null); return; }
                    const w = Math.round(sw * escala), h = Math.round(sh * escala);
                    ctx.drawImage(img, Math.round((largura - w) / 2), Math.round((altura - h) / 2), w, h);
                } else {
                    /* sem dimensao intriseca (SVG so com viewBox): escala livre */
                    ctx.drawImage(img, 0, 0, largura, altura);
                }
                fim(canvas.toDataURL('image/jpeg', qualidade));
            } catch (e) { fim(null); }
        };
        img.onerror = () => fim(null);
        img.src = src;
    });
}

/* CAPA: escolha determinística (a mesma sempre, nunca "aleatória").
   Ordem: 1) imagem usada na 1ª página (data-img) 2) chave capa/cover
   3) i01 4) primeira chave NA ORDEM DO ARQUIVO (Object.keys não ordena
   alfabeticamente — a ordem do arquivo é a ordem certa). */
function _primeiraChaveImagem(paginas, img) {
    if (!img || typeof img !== 'object') return null;
    const validas = ch => img[ch] && String(img[ch]).trim();
    /* 1) a imagem da primeira página (para o padrão da Vila é a capa) */
    if (paginas && paginas.length) {
        const m = String(paginas[0]).match(/data-img="([^"]+)"/);
        if (m && validas(m[1])) return m[1];
    }
    /* 2) nome que pareça de capa */
    for (const ch of Object.keys(img)) {
        if (validas(ch) && /^(capa|cover|capa1|capa_1|capa01|img0|i0)$/i.test(ch)) return ch;
    }
    /* 3) i01 (padrão histórico) */
    if (validas('i01')) return 'i01';
    /* 4) primeira chave do arquivo, na ordem */
    for (const ch of Object.keys(img)) { if (validas(ch)) return ch; }
    return null;
}

function _primeiraImagem(img, paginas) {
    const ch = _primeiraChaveImagem(paginas, img);
    return ch ? img[ch] : null;
}

/* capa final a partir do src de uma imagem:
   - SVG data-URI  -> o proprio vetor (nitido em qualquer tamanho, sem canvas;
                      canvas com imagem de file:// da SecurityError no Edge/Chrome)
   - raster data-URI -> thumbnail via canvas
   - caminho relativo -> tenta o canvas; se o canvas tainting impedir (file://),
     devolve null e o painel mostra o fallback (nunca quebra o fluxo) */
async function capaDaImagem(src) {
    if (!src) return null;
    const s = String(src);
    if (s.startsWith('data:image/svg')) return s;
    return gerarThumb(s);
}

/* ---------- imagem escolhida pelo usuário -> capa ---------- */
/* Lê um arquivo de imagem (PNG/JPG/WebP), reduz para no maximo
   `larguraMax` px de largura e devolve um data URI WebP — leve e
   com fundo branco (para PNG transparente não ficar com buraco). */
async function imagemParaCapa(arquivo, larguraMax = 720) {
    if (!arquivo) throw new Error('Nenhuma imagem escolhida.');
    if (!/^image\//.test(arquivo.type || '')) throw new Error('Escolha um arquivo de imagem (PNG, JPG ou WebP).');
    const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('Não consegui ler a imagem.'));
        fr.readAsDataURL(arquivo);
    });
    return new Promise((resolve, reject) => {
        const img = new Image();
        const timer = setTimeout(() => reject(new Error('A imagem demorou demais para carregar.')), 15000);
        img.onload = () => {
            clearTimeout(timer);
            try {
                const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
                if (!w0 || !h0) throw new Error('Imagem vazia.');
                const escala = Math.min(1, larguraMax / w0);
                const w = Math.max(1, Math.round(w0 * escala)), h = Math.max(1, Math.round(h0 * escala));
                const canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/webp', 0.85));
            } catch (e) { reject(new Error('Não consegui preparar a imagem: ' + e.message)); }
        };
        img.onerror = () => { clearTimeout(timer); reject(new Error('Imagem inválida ou não suportada.')); };
        img.src = dataUrl;
    });
}

/* ---------- páginas que vêm no próprio corpo do livro ---------- */
/* Alguns livros trazem todas as páginas no HTML (blocos com classe
   "pg"/"page"/"folha") em vez de um "const PAGES". Quando isso acontece
   e há MAIS blocos no corpo do que em PAGES, o corpo é o correto —
   sem isso o site contava (e mostrava) poucas páginas. */
const SEL_PAGINA = '[class*="pg"], [class*="page"], [class*="folha"], [class*="sheet"]';

function extrairPaginasDoCorpo(body) {
    if (!body || typeof body !== 'string' || !body.trim()) return null;
    let temp;
    try { temp = document.createElement('div'); temp.innerHTML = body; } catch (e) { return null; }
    const todos = Array.from(temp.querySelectorAll(SEL_PAGINA));
    if (todos.length < 2) return null;
    /* só os blocos de fora (um dentro do outro contaria 2) */
    const externos = todos.filter(el => !todos.some(outro => outro !== el && el.contains(outro)));
    if (externos.length < 2) return null;
    const paginas = externos.map(el => el.outerHTML).filter(h => h && h.trim());
    return paginas.length >= 2 ? paginas : null;
}

/* ---------- API principal ---------- */
async function formatarLivroHTML(textoHTML, opcoes = {}) {
    const html = String(textoHTML || '');
    if (!html.trim()) throw new Error('O arquivo está vazio.');

    // título
    const mTitle = html.match(/<title>([\s\S]*?)<\/title>/i);
    let titulo = mTitle ? mTitle[1].trim() : (opcoes.titulo || 'Livro sem título');
    // limpa sufixos comuns do padrão da série
    titulo = titulo.replace(/^Vila dos Sentimentos\s*[—–-]\s*/i, '').trim() || titulo;

    // CSS
    const mCss = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
    const css = mCss ? mCss[1] : '';

    // dados do formato Vila
    let img = null, pages = null, formato = null, body = '';

    const imgSrc = extrairDelimitado(html, 'const IMG', '{', '}');
    const pagesSrc = extrairDelimitado(html, 'const PAGES', '[', ']');

    if (imgSrc && pagesSrc) {
        try {
            img = parseJS(imgSrc);
            pages = parseJS(pagesSrc);
        } catch (e) {
            throw new Error('Não consegui ler as imagens/páginas do livro. Verifique se o arquivo é um livro HTML completo do padrão da Vila.');
        }
        if (!img || typeof img !== 'object') throw new Error('Dicionário de imagens inválido.');
        if (!Array.isArray(pages) || pages.length === 0) {
            /* sem PAGES: tenta separar as páginas que estão no corpo (em ordem) */
            const blocos = extrairPaginasDoCorpo(limparBody(html));
            if (blocos && blocos.length) {
                pages = blocos;
            } else {
                /* não é o padrão da Vila: entra como documento (o leitor mostra inteiro) */
                formato = 'html';
                img = {};
                pages = [];
                body = '';
                const numPaginas = null;
                const thumb = null;
                return { conteudo: { formato, titulo, css, body, img, pages }, titulo, thumb, numPaginas };
            }
        }
        /* PAGES existe: usa EXATAMENTE na ordem que está no arquivo (nunca reordena) */
        if (pages.length % 2 !== 0) pages.push('<div class="pg pg--center"><span class="orn">❧</span></div>'); // par de folhas
        formato = 'vila';
        body = limparBody(html);
    } else {
        /* sem const IMG/PAGES: tenta separar as paginas que estao no corpo
           (na ordem em que aparecem) — livros que vem tudo no HTML */
        const blocos = extrairPaginasDoCorpo(limparBody(html));
        if (blocos && blocos.length) {
            img = {};
            pages = blocos;
            formato = 'vila';
            body = '';
        } else {
            // formato generico: guarda o documento inteiro
            formato = 'html';
            img = {};
            pages = [];
            body = '';
        }
    }

    const conteudo = { formato, titulo, css, body, img, pages };

    // capa automática: imagem da 1ª página (ou a 1ª chave do arquivo)
    const primeiraImg = _primeiraImagem(img, pages);
    let thumb = null;
    if (primeiraImg) thumb = await capaDaImagem(primeiraImg);
    if (!thumb && formato === 'html') {
        const mImg = html.match(/<img[^>]+src=["']([^"']+)["']/i);
        if (mImg) thumb = await capaDaImagem(mImg[1]);
    }

    const numPaginas = formato === 'vila' ? pages.length : null;

    return { conteudo, titulo, thumb, numPaginas };
}

/* ---------- validação de metadados ---------- */
function validarMetadados(meta, faixas) {
    const erros = [];
    if (!meta.title || !meta.title.trim()) erros.push('Título é obrigatório.');
    if (!faixas.includes(meta.age)) erros.push('Escolha uma faixa etária válida.');
    if (!(typeof meta.price === 'number' && meta.price >= 0 && meta.price < 100000)) erros.push('Preço inválido. Use o formato 19,90 ou 19.90.');
    if (meta.title && meta.title.length > 120) erros.push('Título muito longo (máx. 120 caracteres).');
    if (meta.synopsis && meta.synopsis.length > 600) erros.push('Sinopse muito longa (máx. 600 caracteres).');
    return erros;
}

/* ---------- slug para nomes de arquivo ---------- */
function slugificar(texto) {
    return String(texto)
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'livro';
}

/* ---------- Bobbie Goods: leitura do modelo Vila de colorir ---------- */
function extrairImagensBobbie(html) {
    const i = html.indexOf('const images=[');
    if (i < 0) return null;
    const ini = html.indexOf('[', i);
    let depth = 0, fim = -1, dentro = false, aspas = '';
    for (let p = ini; p < html.length; p++) {
        const c = html[p];
        if (dentro) {
            if (c === '\\') { p++; continue; }
            if (c === aspas) dentro = false;
            continue;
        }
        if (c === '"' || c === "'") { dentro = true; aspas = c; continue; }
        if (c === '[') depth++;
        else if (c === ']') { depth--; if (depth === 0) { fim = p + 1; break; } }
    }
    if (fim < 0) return null;
    try { return JSON.parse(html.slice(ini, fim)); } catch (e) { return null; }
}

function paraDataUri(src) {
    const s = String(src || '');
    if (!s) return '';
    if (s.startsWith('data:')) return s;
    return 'data:image/jpeg;base64,' + s;
}

async function formatarBobbieHTML(textoHTML, opcoes = {}) {
    const html = String(textoHTML || '');
    if (!html.trim()) throw new Error('O arquivo esta vazio.');
    const imgs = extrairImagensBobbie(html);
    if (!imgs || !imgs.length) {
        throw new Error('Nao encontrei as paginas de colorir neste arquivo. O Bobbie Goods deve seguir o modelo da Vila (const images=[...]).');
    }
    const mTitle = html.match(/<title>([\s\S]*?)<\/title>/i);
    let titulo = String(opcoes.titulo || (mTitle ? mTitle[1] : '') || 'Bobbie Goods').trim();
    titulo = titulo.replace(/^Vila dos Sentimentos\s*[-\u2014\u2013]\s*/i, '').trim() || 'Bobbie Goods';
    return {
        titulo: titulo,
        cover: paraDataUri(imgs[0]),
        paginas: imgs.length,
        desenhos: Math.max(0, imgs.length - 1),
    };
}

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.formatarLivroHTML = formatarLivroHTML;
window.LDA.imagemParaCapa = imagemParaCapa;
window.LDA.extrairPaginasDoCorpo = extrairPaginasDoCorpo;
window.LDA.validarMetadados = validarMetadados;
window.LDA.slugificar = slugificar;
window.LDA.formatarBobbieHTML = formatarBobbieHTML;


})();
