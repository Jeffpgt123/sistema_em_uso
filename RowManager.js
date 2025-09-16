// RowManager_v2 — copia apenas células mapeadas (nunca a linha inteira)
const RowManager = {
  mudarStatusLinha: (sheet, linha, colunaAlterada) => {
    try {
      const nomeAba = sheet.getName();
      const cfgAba = CONFIG?.SHEETS?.[nomeAba];
      const regrasColuna = cfgAba?.MOVER_LINHA_CONFIG?.[colunaAlterada];
      if (!regrasColuna) return;

      const valor = String(sheet.getRange(linha, colunaAlterada).getValue() ?? '').trim();
      const regra = regrasColuna[valor];
      if (!regra || typeof regra === 'string') {
        Logger?.registrarLogBatch?.([['ERRO','RowManager','Regra inválida: requer objeto com colunas {origem[],destino[]}']]);
        return;
      }

      const destinoNome = String(regra.destino || '').trim();
      if (!destinoNome) { Logger?.registrarLogBatch?.([['ERRO','RowManager','Destino ausente']]); return; }
      const abaDestino = Utils.getCachedSheet(destinoNome);
      if (!abaDestino) { Logger?.registrarLogBatch?.([['ERRO','RowManager',`Aba destino não encontrada: ${destinoNome}`]]); return; }

      const map = regra.colunas;
      if (!Array.isArray(map?.origem) || !Array.isArray(map?.destino) ||
          map.origem.length !== map.destino.length || map.origem.length === 0) {
        Logger?.registrarLogBatch?.([['ERRO','RowManager','Mapeamento inválido: origem/destino']]);
        return;
      }

      const totalCols = cfgAba?.TOTAL_COLS || sheet.getLastColumn();
      const rowOrig = sheet.getRange(linha, 1, 1, totalCols).getValues()[0];

      const segmentos = RowManager._agruparSegmentos(map.origem, map.destino);

      const fnLinha = (typeof regra.linhaDestino === 'function')
        ? regra.linhaDestino
        : (typeof cfgAba?.linhaDestino === 'function') ? cfgAba.linhaDestino
        : (aba => aba.getLastRow() + 1);
      const novaLinha = fnLinha(abaDestino);

      let lock;
      try {
        lock = LockService?.getDocumentLock?.();
        lock?.tryLock?.(500);

        segmentos.forEach(seg => {
          const slice = rowOrig.slice(seg.origemInicio - 1, seg.origemInicio - 1 + seg.tamanho);
          const colLetter = RowManager._numToCol(seg.destinoInicio);
          BatchOperations.add('setValues', `'${destinoNome}'!${colLetter}${novaLinha}`, [slice]);
        });

        (map.destinoVazias || []).forEach(dstIdx => {
          const colLetter = RowManager._numToCol(dstIdx);
          BatchOperations.add('setValues', `'${destinoNome}'!${colLetter}${novaLinha}`, [['']]);
        });

        if (regra.APAGAR_LINHA_ORIGEM === true) {
          BatchOperations.add('deleteRow', `'${sheet.getName()}'!A${linha}`);
        }

        Logger?.registrarLogBatch?.([['INFO','RowManager',`Copiados segmentos → ${destinoNome} | ${nomeAba}!${linha}`]]);
      } catch (e) {
        Logger?.registrarLogBatch?.([['ERRO','RowManager', e && e.message]]);
      } finally {
        try { lock?.releaseLock?.(); } catch(_) {}
      }
    } catch (erro) {
      Logger?.registrarLogBatch?.([['ERRO','RowManager', erro && erro.message]]);
    }
  },

  _agruparSegmentos: (origemArr, destinoArr) => {
    const n = origemArr.length, segs = []; let i = 0;
    while (i < n) {
      let oi = origemArr[i], di = destinoArr[i], len = 1;
      while (i + len < n && origemArr[i + len] === oi + len && destinoArr[i + len] === di + len) len++;
      segs.push({ origemInicio: oi, destinoInicio: di, tamanho: len });
      i += len;
    }
    return segs;
  },

  _numToCol: (num) => {
    let s = '';
    while (num > 0) {
      const mod = (num - 1) % 26;
      s = String.fromCharCode(65 + mod) + s;
      num = Math.floor((num - 1) / 26);
    }
    return s || 'A';
  }
};
