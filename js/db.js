(function () {
'use strict';

/**
 * Livrinhos da Andréa — Camada de persistência (IndexedDB)
 * ------------------------------------------------------------------
 * Metadados leves + conteúdo criptografado dos livros + contas,
 * bibliotecas e vendas. Tudo sobrevive a recargas, atualizações
 * do navegador e reinícios do computador.
 * O catálogo oficial publicado em data/catalogo.json é sincronizado
 * por versão (ver api.js) — mudar de domínio não perde nada, porque
 * os dados acompanham o navegador E podem viajar via backup/código.
 */

const NOME_BANCO = 'lda-db';
const VERSAO_BANCO = 3;   /* v3: comprovantes de compra */

const STORES = ['kv', 'livros', 'conteudos', 'usuarios', 'biblioteca', 'vendas', 'bobbies', 'comprovantes'];

let _dbPromise = null;

function _abrirBanco() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) { reject(new Error('IndexedDB indisponível')); return; }
        const req = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
            if (!db.objectStoreNames.contains('livros')) db.createObjectStore('livros', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('conteudos')) db.createObjectStore('conteudos', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('usuarios')) {
                const st = db.createObjectStore('usuarios', { keyPath: 'id' });
                st.createIndex('email', 'email', { unique: true });
            }
            if (!db.objectStoreNames.contains('biblioteca')) {
                const st = db.createObjectStore('biblioteca', { keyPath: 'id', autoIncrement: true });
                st.createIndex('userId', 'userId');
                st.createIndex('bookId', 'bookId');
            }
            if (!db.objectStoreNames.contains('vendas')) {
                const st = db.createObjectStore('vendas', { keyPath: 'id', autoIncrement: true });
                st.createIndex('userId', 'userId');
            }
            if (!db.objectStoreNames.contains('bobbies')) {
                db.createObjectStore('bobbies', { keyPath: 'slug' });
            }
            if (!db.objectStoreNames.contains('comprovantes')) {
                const st = db.createObjectStore('comprovantes', { keyPath: 'id' });
                st.createIndex('userId', 'userId');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Falha ao abrir o banco local'));
        req.onblocked = () => reject(new Error('Banco local bloqueado por outra aba. Feche as outras abas do site.'));
    });
    return _dbPromise;
}

function _tx(store, modo) {
    return _abrirBanco().then(db => db.transaction(store, modo).objectStore(store));
}

function _wrap(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

/* ================= KV ================= */
const KV = {
    async set(chave, valor) { const st = await _tx('kv', 'readwrite'); return _wrap(st.put(valor, chave)); },
    async get(chave) { const st = await _tx('kv', 'readonly'); return _wrap(st.get(chave)); },
    async del(chave) { const st = await _tx('kv', 'readwrite'); return _wrap(st.delete(chave)); },
};

/* ================= Genérico ================= */
async function _todos(store) {
    const st = await _tx(store, 'readonly');
    return _wrap(st.getAll());
}
async function _porIndice(store, indice, valor) {
    const st = await _tx(store, 'readonly');
    return _wrap(st.index(indice).getAll(valor));
}
async function _put(store, obj) {
    const st = await _tx(store, 'readwrite');
    return _wrap(st.put(obj));
}
async function _del(store, chave) {
    const st = await _tx(store, 'readwrite');
    return _wrap(st.delete(chave));
}
async function _get(store, chave) {
    const st = await _tx(store, 'readonly');
    return _wrap(st.get(chave));
}
async function _limpar(store) {
    const st = await _tx(store, 'readwrite');
    return _wrap(st.clear());
}

const DB = {
    abrir: _abrirBanco,

    // livros (metadados)
    async getLivro(id) { return _get('livros', id); },
    async todosLivros() { return _todos('livros'); },
    async salvarLivro(livro) { return _put('livros', livro); },
    async removerLivro(id) { return _del('livros', id); },
    async limparLivros() { return _limpar('livros'); },

    // conteúdos criptografados
    async getConteudo(id) { return _get('conteudos', id); },
    async salvarConteudo(id, payload) { return _put('conteudos', { id, ...payload }); },
    async removerConteudo(id) { return _del('conteudos', id); },
    async todosConteudos() { return _todos('conteudos'); },
    async limparConteudos() { return _limpar('conteudos'); },

    // usuários
    async getUsuario(id) { return _get('usuarios', id); },
    async getUsuarioPorCpf(cpf) {
        const d = String(cpf == null ? '' : cpf).replace(/\D/g, '');
        const st = await _tx('usuarios', 'readonly');
        const todos = await _todos('usuarios');
        for (const u of todos) { if (String(u.cpf || '').replace(/\D/g, '') === d && d) return u; }
        return null;
    },
    async getUsuarioPorEmail(email) {
        const st = await _tx('usuarios', 'readonly');
        return _wrap(st.index('email').get(String(email).toLowerCase().trim()));
    },
    async todosUsuarios() { return _todos('usuarios'); },
    async salvarUsuario(usuario) { return _put('usuarios', usuario); },
    async removerUsuario(id) { return _del('usuarios', id); },
    async limparUsuarios() { return _limpar('usuarios'); },

    // biblioteca
    async bibliotecaDoUsuario(userId) { return _porIndice('biblioteca', 'userId', userId); },
    async itensBibliotecaPorLivro(bookId) { return _porIndice('biblioteca', 'bookId', bookId); },
    async todaBiblioteca() { return _todos('biblioteca'); },
    async salvarItemBiblioteca(item) { return _put('biblioteca', item); },
    async removerItemBiblioteca(id) { return _del('biblioteca', id); },
    async limparBiblioteca() { return _limpar('biblioteca'); },

    // vendas
    async todasVendas() { return _todos('vendas'); },

    /* comprovantes de compra (baixaveis) */
    async salvarComprovante(c) { return _put('comprovantes', c); },
    async todosComprovantes() { return _todos('comprovantes'); },
    async comprovantesDoUsuario(userId) {
        const todos = await _todos('comprovantes');
        return todos.filter(c => !userId || String(c.userId) === String(userId));
    },
    async removerComprovante(id) { return _del('comprovantes', id); },
    async salvarVenda(venda) { return _put('vendas', venda); },
    async limparVendas() { return _limpar('vendas'); },

    // bobbie goods (livros de colorir)
    async getBobbie(slug) { return _get('bobbies', String(slug)); },
    async todosBobbies() { return _todos('bobbies'); },
    async salvarBobbie(bobbie) { return _put('bobbies', bobbie); },
    async removerBobbie(slug) { return _del('bobbies', String(slug)); },
    async limparBobbies() { return _limpar('bobbies'); },
};

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.KV = KV;
window.LDA.DB = DB;
window.LDA.STORES = STORES;


})();
