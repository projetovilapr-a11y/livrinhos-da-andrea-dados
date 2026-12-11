(function () {
'use strict';

const CONFIG = window.LDA.CONFIG;

/**
 * Livrinhos da Andréa — Camada de criptografia
 * ------------------------------------------------------------------
 * AES-256-GCM via WebCrypto para o conteúdo dos livros.
 * O texto só existe decifrado em memória, durante a leitura.
 * Os arquivos .lda têm o formato: [12 bytes IV][ciphertext].
 */


let _chaveLivros = null; // cache da chave derivada (PBKDF2 é caro)

/* ---------- utilidades base64 ---------- */
function bytesParaBase64(bytes) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

function base64ParaBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

/* ---------- SHA-256 ---------- */
async function sha256Hex(texto) {
    const dados = new TextEncoder().encode(texto);
    const hash = await crypto.subtle.digest('SHA-256', dados);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- chave dos livros (PBKDF2 → AES-GCM) ---------- */
async function _obterChaveLivros() {
    if (_chaveLivros) return _chaveLivros;
    const { cripto } = CONFIG.SEGREDOS;
    const { pbkdf2Iteracoes, chaveBits, salt } = CONFIG.CIFRA;
    const material = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(cripto), 'PBKDF2', false, ['deriveKey']
    );
    _chaveLivros = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: pbkdf2Iteracoes, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: chaveBits },
        false,
        ['encrypt', 'decrypt']
    );
    return _chaveLivros;
}

/* ---------- encriptar texto → {iv, ct} (bytes) ---------- */
async function encriptarTexto(texto) {
    const chave = await _obterChaveLivros();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv }, chave, new TextEncoder().encode(texto)
    );
    return { iv, ct: new Uint8Array(ct) };
}

/* ---------- decifrar {iv, ct} → texto ---------- */
async function desencriptarTexto({ iv, ct }) {
    const chave = await _obterChaveLivros();
    const claro = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) }, chave, new Uint8Array(ct)
    );
    return new TextDecoder().decode(claro);
}

/* ---------- .lda (arquivo: IV + ciphertext) ---------- */
async function encriptarParaArquivo(texto) {
    const { iv, ct } = await encriptarTexto(texto);
    const arquivo = new Uint8Array(iv.length + ct.length);
    arquivo.set(iv, 0);
    arquivo.set(ct, iv.length);
    return arquivo;
}

async function desencriptarDeArquivo(buffer) {
    const bytes = new Uint8Array(buffer);
    const iv = bytes.subarray(0, 12);
    const ct = bytes.subarray(12);
    return desencriptarTexto({ iv, ct });
}

/* ---------- HMAC simples para tokens locais ---------- */
async function hmacHex(texto, segredo) {
    // HMAC-SHA-256 manual com WebCrypto (import de chave raw para sign)
    const key = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(segredo),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- tokens/valores ofuscados legíveis (código de recuperação etc.) ---------- */
function codificarToken(objeto) {
    const json = JSON.stringify(objeto);
    const b64 = bytesParaBase64(new TextEncoder().encode(unescape(encodeURIComponent(json))));
    // agrupa em linha legível com prefixo e separadores visuais
    const compacto = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'LDA1-' + compacto.match(/.{1,8}/g).join('-');
}

function decodificarToken(token) {
    if (!token || typeof token !== 'string') throw new Error('Código vazio.');
    const limpo = token.trim().replace(/\s+/g, '').replace(/^LDA1-/, '').replace(/-/g, '');
    if (!limpo) throw new Error('Código vazio.');
    const b64 = limpo.replace(/_/g, '/').replace(/-/g, '+');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const bytes = base64ParaBytes(b64 + pad);
    const json = decodeURIComponent(escape(new TextDecoder().decode(bytes)));
    return JSON.parse(json);
}

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.bytesParaBase64 = bytesParaBase64;
window.LDA.base64ParaBytes = base64ParaBytes;
window.LDA.sha256Hex = sha256Hex;
window.LDA.encriptarTexto = encriptarTexto;
window.LDA.desencriptarTexto = desencriptarTexto;
window.LDA.encriptarParaArquivo = encriptarParaArquivo;
window.LDA.desencriptarDeArquivo = desencriptarDeArquivo;
window.LDA.hmacHex = hmacHex;
window.LDA.codificarToken = codificarToken;
window.LDA.decodificarToken = decodificarToken;


})();
