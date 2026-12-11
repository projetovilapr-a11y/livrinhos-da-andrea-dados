/*
 * js/zip.js — gerador de ZIP (sem compressão) para o painel
 * ------------------------------------------------------------------
 * Cria um arquivo .zip no navegador para o "pacote de publicação"
 * (catálogo + um arquivo por livro + um por Bobbie Goods).
 *
 * Por que sem compressão? Os arquivos já são dados criptografados
 * (base64), que não comprimem bem. Zip "store" é simples, rápido
 * e abre em qualquer programa de descompactação do Windows/macOS.
 */
(function () {
'use strict';

var _tabelaCRC = null;

function _tabela() {
    if (_tabelaCRC) return _tabelaCRC;
    _tabelaCRC = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
        var c = i;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        _tabelaCRC[i] = c >>> 0;
    }
    return _tabelaCRC;
}

/* CRC-32 (o mesmo do ZIP) */
function crc32(bytes) {
    var tabela = _tabela();
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = tabela[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function _dataHora(data) {
    var d = data || new Date();
    var hora = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var dia = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { hora: hora, dia: dia };
}

/*
 * arquivos: [{ nome: 'data/livros/x.js', dados: 'texto' | Uint8Array }]
 * devolve: Uint8Array com o conteudo do .zip
 */
function criarZip(arquivos) {
    var encoder = new TextEncoder();
    var partes = [];
    var central = [];
    var offset = 0;

    for (var i = 0; i < arquivos.length; i++) {
        var arq = arquivos[i];
        var nomeBytes = encoder.encode(arq.nome);
        var dados = (typeof arq.dados === 'string') ? encoder.encode(arq.dados) : arq.dados;
        var crc = crc32(dados);
        var dh = _dataHora(arq.data);

        var local = new Uint8Array(30 + nomeBytes.length);
        var dv = new DataView(local.buffer);
        dv.setUint32(0, 0x04034b50, true);   // assinatura do cabecalho local
        dv.setUint16(4, 20, true);            // versao necessaria
        dv.setUint16(6, 0x0800, true);        // flag: nomes em UTF-8
        dv.setUint16(8, 0, true);             // metodo: store (sem compressao)
        dv.setUint16(10, dh.hora, true);
        dv.setUint16(12, dh.dia, true);
        dv.setUint32(14, crc, true);
        dv.setUint32(18, dados.length, true); // tamanho compactado
        dv.setUint32(22, dados.length, true); // tamanho original
        dv.setUint16(26, nomeBytes.length, true);
        dv.setUint16(28, 0, true);            // comentario
        local.set(nomeBytes, 30);
        partes.push(local, dados);

        var cd = new Uint8Array(46 + nomeBytes.length);
        var cv = new DataView(cd.buffer);
        cv.setUint32(0, 0x02014b50, true);   // assinatura do diretorio central
        cv.setUint16(4, 20, true);            // versao de criacao
        cv.setUint16(6, 20, true);            // versao necessaria
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dh.hora, true);
        cv.setUint16(14, dh.dia, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, dados.length, true);
        cv.setUint32(24, dados.length, true);
        cv.setUint16(28, nomeBytes.length, true);
        cv.setUint16(30, 0, true);            // comentario
        cv.setUint16(32, 0, true);            // numero do disco
        cv.setUint16(34, 0, true);            // atributos internos
        cv.setUint32(36, 0, true);            // atributos externos
        cv.setUint32(42, offset, true);        // offset do cabecalho local
        cd.set(nomeBytes, 46);
        central.push(cd);

        offset += local.length + dados.length;
    }

    var cdSize = 0;
    for (var j = 0; j < central.length; j++) cdSize += central[j].length;

    var fim = new Uint8Array(22);
    var fv = new DataView(fim.buffer);
    fv.setUint32(0, 0x06054b50, true);       // assinatura do fim do diretorio
    fv.setUint16(4, 0, true);
    fv.setUint16(6, 0, true);
    fv.setUint16(8, arquivos.length, true);
    fv.setUint16(10, arquivos.length, true);
    fv.setUint32(12, cdSize, true);
    fv.setUint32(16, offset, true);
    fv.setUint16(20, 0, true);

    var saida = new Uint8Array(offset + cdSize + fim.length);
    var p = 0;
    for (var m = 0; m < partes.length; m++) { saida.set(partes[m], p); p += partes[m].length; }
    for (var n = 0; n < central.length; n++) { saida.set(central[n], p); p += central[n].length; }
    saida.set(fim, p);
    return saida;
}

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.ZIP = { criarZip: criarZip, crc32: crc32 };

})();
