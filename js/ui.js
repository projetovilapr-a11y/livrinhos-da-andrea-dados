(function () {
'use strict';

const icone = window.LDA.icone;

const UI = {
    // Mapa de Faixas Etárias
    faixas: {
        infantil: { nome: 'Infantil', classe: 'selo-infantil' },
        pre: { nome: 'Pré-adolescente', classe: 'selo-pre' },
        adolescente: { nome: 'Adolescente', classe: 'selo-adol' },
        adulto: { nome: 'Adulto', classe: 'selo-adulto' }
    },

    // Formatação de Moeda
    formatarPreco(valor) {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(Number(valor) || 0);
    },

    // Escapa texto para uso seguro em HTML
    esc(texto) {
        return String(texto ?? '').replace(/[&<>"']/g, c => {
            switch (c) {
                case '&': return '&' + 'amp;';
                case '<': return '&' + 'lt;';
                case '>': return '&' + 'gt;';
                case '"': return '&' + 'quot;';
                default: return '&' + '#39;';
            }
        });
    },

    // Capa com fallback local (nunca quebra o layout)
    capaFallback(titulo) {
        const t = encodeURIComponent(String(titulo || 'Livro').slice(0, 40));
        return 'data:image/svg+xml;utf8,' + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">' +
            '<rect width="300" height="450" fill="#FFF0DA"/>' +
            '<rect x="14" y="14" width="272" height="422" rx="12" fill="none" stroke="#D9A074" stroke-width="3"/>' +
            '<text x="150" y="200" font-family="Georgia,serif" font-size="26" fill="#8B4513" text-anchor="middle">' + t + '</text>' +
            '<text x="150" y="260" font-size="34" fill="#D9A074" text-anchor="middle">❧</text></svg>'
        );
    },

    imgTag(src, alt, classe) {
        const fb = this.capaFallback(alt);
        return '<img src="' + src + '" class="' + (classe || '') + '" alt="' + this.esc(alt) + '" ' +
            'draggable="false" onerror="this.onerror=null;this.src=\'' + fb + '\'">';
    },

    // Sistema de Toasts
    showToast(mensagem, tipo = 'sucesso') {
        const container = document.getElementById('toast-container') || this._createToastContainer();
        const toast = document.createElement('div');
        toast.className = 'toast toast-' + tipo;

        let icon = 'check';
        if (tipo === 'erro') icon = 'alerta';
        if (tipo === 'aviso') icon = 'info';

        toast.innerHTML = icone(icon, 20) + '<span>' + this.esc(mensagem) + '</span>';

        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(20px)';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
        toast.addEventListener('click', () => toast.remove());
    },

    _createToastContainer() {
        const container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
        return container;
    },

    // Menu Mobile
    toggleMenu() {
        const nav = document.querySelector('.nav-links');
        if (nav) nav.classList.toggle('mobile-active');
    },

    // Estado do cabeçalho (login/perfil) — usado em todas as páginas
    aplicarEstadoHeader() {
        const login = document.getElementById('login-link');
        const user = document.getElementById('user-link');
        const sair = document.getElementById('logout-btn');
        const nome = document.getElementById('user-name');
        const atual = window.__LDA_USER__ || null;
        if (atual) {
            if (login) login.style.display = 'none';
            if (user) user.style.display = 'block';
            if (sair) sair.style.display = 'block';
            if (nome) nome.textContent = atual.name || atual.email;
        }
        if (sair) sair.addEventListener('click', async () => {
            /* o global (window.LDA.API) vem primeiro: import() dinamico morre em file:// */
            let API = (window.LDA && window.LDA.API) || null;
            if (!API) {
                try { API = (await import('./api.js')).API; } catch (e) { API = null; }
            }
            if (API) API.logout();
            const base = location.pathname.includes('/pages/') ? '' : 'pages/';
            location.href = base ? base + 'index.html' : 'index.html';
        });
    }
};

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.UI = UI;


})();
