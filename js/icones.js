(function () {
'use strict';

/**
 * Sistema de Ícones SVG para Livrinhos da Andréa
 * Todos os ícones seguem o mesmo estilo de traço (outline)
 */

const ICON_MAP = {
  'livro-aberto': `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 1-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 0 3 3h9z"/>`,
  'biblioteca': `<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14.5"/>`,
  'busca': `<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>`,
  'usuario': `<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>`,
  'entrar': `<path d="M15 3h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 14l3 3 3-3"/>`,
  'sair': `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/>`,
  'carrinho': `<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>`,
  'cartao': `<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>`,
  'ler': `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 1-3-3H2z"/><polygon points="14 7 14 17 19 12 14 7"/>`,
  'seta-esquerda': `<polyline points="15 18 9 12 15 6"/>`,
  'seta-direita': `<polyline points="9 18 15 12 9 6"/>`,
  'fechar': `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`,
  'menu': `<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>`,
  'cadeado': `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`,
  'estrela': `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`,
  'coracao': `<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.2l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>`,
  'fones': `<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><circle cx="8.5" cy="18.5" r="2.5"/><circle cx="15.5" cy="18.5" r="2.5"/><path d="M12 18V12"/>`,
  'volume': `<polygon points="11 5 6 9 6 15 11 19 15 15 15 9 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>`,
  'pausa': `<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>`,
  'mais': `<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`,
  'menos': `<line x1="5" y1="12" x2="19" y2="12"/>`,
  'lapis': `<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>`,
  'lixeira': `<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>`,
  'grafico': `<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>`,
  'engrenagem': `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.01.01a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2l.01-.01a1.65 1.65 0 0 0 .33-1.82 12 12 0 0 1 12 0z"/><path d="M12 15a3 3 0 0 1 3-3h1a1.65 1.65 0 0 0 1.82-1.65l.01-.01a2 2 0 0 1 2 2h1a1.65 1.65 0 0 0 1.65-1.65l.01-.01a2 2 0 0 1 2 2h1a3 3 0 0 1-3 3"/>`,
  'check': `<polyline points="20 6 9 17 4 12"/>`,
  'alerta': `<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>`,
  'info': `<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>`,
  'casa': `<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`,
  'bussola': `<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 12 16.24 16.24 12 14.12 7.76 16.24 12 14.12 7.76 7.76 12 12 16.24 7.76"/>`,
  'tela-cheia': `<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>`,
  'lua': `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`,
  'calendario': `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="10" y1="4" x2="10" y2="10"/>`,
  'envio': `<polyline points="17 8 12 13 7 8"/><line x1="12" y1="13" x2="12" y2="21"/>`,
  'olho': `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`,
  'olho-fechado': `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`,
  'download': `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>`,
  'upload': `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>`,
  'chave': `<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>`,
  'varinha': `<path d="M15 4V2m0 20v-2M4 15H2m20-3h-2M8.5 8.5l-2-2m11 11l2 2M4.93 4.93l2 2M19.07 4.93l-2 2M4.93 19.07l2-2"/><path d="M11 17l9-9-2-2-9 9 2 2z"/>`,
  'escudo': `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`,
  'abrir-livro': `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>`,
  'dinheiro': `<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>`,
  'escudo-check': `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>`,
  'bandeira': `<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>`
};

function icone(nome, tamanho = 20) {
  const path = ICON_MAP[nome];
  if (!path) return `<span style="color:red">!</span>`;
  
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      ${path}
    </svg>
  `;
}

function hidratarIcones() {
  const placeholders = document.querySelectorAll('i[data-icone]');
  placeholders.forEach(el => {
    const nome = el.getAttribute('data-icone');
    el.innerHTML = icone(nome);
  });
}

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.icone = icone;
window.LDA.hidratarIcones = hidratarIcones;


})();
