// ProdutosSegurosSimples.js — MVP EM ANALISE!J ↔ SEGUROS!C
const ProdutosSegurosSimples = (function () {
  const CFG = (typeof CONFIG !== 'undefined' && CONFIG.PRODUTOS_SEGUROS) || {};
  const ABA_ORIGEM = CFG.origem || 'EM ANALISE';
  const ABA_SEG = CFG.destino || 'SEGUROS';
  const COL_ORIGEM_LETRA = (CFG.colunaOrigem || 'J').toUpperCase();
  const COL_SEG_PROD_NUM = CFG.colunaProdutoDestinoNum || 3; // C
  const START_ROW_SEG = CFG.startRow || 4;
  const MAPA_COPIA = CFG.mapeamento || {}; // { 'A':'A', 'B':'B', ... }

  const _norm = (s) => (s || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  const _parseList = (s) => Array.from(
    new Set((s || '').toString().split(/[;,\n]/).map(v => v.trim()).filter(Boolean))
  );

  const _diff = (oldStr, newStr) => {
    const o = _parseList(oldStr), n = _parseList(newStr);
    const oN = new Set(o.map(_norm)), nN = new Set(n.map(_norm));
    return {
      adds: n.filter(v => !oN.has(_norm(v))),
      rems: o.filter(v => !nN.has(_norm(v))),
    };
  };

  const _L2N = (L) => { let n = 0; for (const c of L.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64); return n; };
  const _N2L = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const _produtoA1 = (row) => `${_N2L(COL_SEG_PROD_NUM)}${row}`;
  const _origemKey = (row) => `${ABA_ORIGEM}!${row}`;

  function processar(e) {
    try {
      if (!e || !e.range) return;
      const sh = e.range.getSheet();
      if (sh.getName() !== ABA_ORIGEM) return;

      const colLetra = Utils.colunaParaLetra(e.range.getColumn()).toUpperCase();
      if (colLetra !== COL_ORIGEM_LETRA) return;

      const oldStr = typeof e.oldValue !== 'undefined' ? e.oldValue : '';
      const newStr = (e.range.getDisplayValue() || '').toString();
      const { adds, rems } = _diff(oldStr, newStr);
      if (!adds.length && !rems.length) return;

      const seg = Utils.getCachedSheet(ABA_SEG);
      if (!seg) return;

      const origemKey = _origemKey(e.range.getRow());

      // Adições
      for (const prod of adds) {
        // primeira linha vazia em C (inclui buracos e linhas adicionadas ao final)
        const max = seg.getMaxRows();
        const vals = seg.getRange(START_ROW_SEG, COL_SEG_PROD_NUM, max - START_ROW_SEG + 1, 1).getValues();
        let row = seg.getLastRow() + 1; // fallback: append
        for (let i = 0; i < vals.length; i++) {
          if (!vals[i][0]) { row = START_ROW_SEG + i; break; }
        }
        BatchOperations.add('setValue', `'${ABA_SEG}'!${_produtoA1(row)}`, prod);
        try { seg.getRange(row, COL_SEG_PROD_NUM).setNote(`origem=${origemKey}`); } catch (_) {}

        if (MAPA_COPIA && Object.keys(MAPA_COPIA).length) {
          const origemRow = e.range.getRow();
          for (const [origLetra, destLetra] of Object.entries(MAPA_COPIA)) {
            const val = sh.getRange(origemRow, _L2N(origLetra)).getValue();
            BatchOperations.add('setValue', `'${ABA_SEG}'!${destLetra}${row}`, val);
          }
        }
      }

      // Remoções
      if (rems.length) {
        const last = seg.getLastRow();
        if (last >= START_ROW_SEG) {
          const vals = seg.getRange(START_ROW_SEG, COL_SEG_PROD_NUM, last - START_ROW_SEG + 1, 1).getValues();
          const notes = seg.getRange(START_ROW_SEG, COL_SEG_PROD_NUM, last - START_ROW_SEG + 1, 1).getNotes();

          for (let i = 0; i < vals.length; i++) {
            const val = (vals[i][0] || '').toString();
            const note = (notes[i][0] || '');
            const matchVal = rems.some(r => _norm(r) === _norm(val));
            const matchKey = note === `origem=${origemKey}`;
            if (matchVal && matchKey) {
              const rowToDelete = START_ROW_SEG + i;
              BatchOperations.add('deleteRow', `'${ABA_SEG}'!A${rowToDelete}`);
            }
          }
        }
      }

      Logger?.registrarLogBatch?.([['INFO', 'ProdutosSegurosSimples', `adds=${adds.length} rems=${rems.length}`]]);
    } catch (err) {
      Logger?.registrarLogBatch?.([['ERRO', 'ProdutosSegurosSimples', err && err.message]]);
    }
  }

  return { processar };
})();
