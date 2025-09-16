const onEditHandler = {
  gerenciarEdicoes: (e) => {
    const aba = e.source.getActiveSheet().getName();
    const linha = e.range.getRow();
    const coluna = e.range.getColumn();
    const sheet = e.source.getActiveSheet();
    const config = CONFIG.ACOMPANHAMENTO_PARCELAS;
    const configAba = Utils.obterConfigAba(aba);

    // ███ Etapa 1: CONTROLE DE EVENTOS DUPLICADOS
        try {
      const sh = e.range.getSheet();
      const chaveCache = [
        'dedupe',
        sh.getParent().getId(),   // Spreadsheet ID
        sh.getSheetId(),          // Sheet ID (numérico)
        linha,
        coluna
      ].join(':');

      const cache = CacheService.getScriptCache();
      if (cache.get(chaveCache)) {
        // mesma célula reentrando “quase ao mesmo tempo”: aborta
        return;
      }
      cache.put(chaveCache, '1', 1); // TTL = 1 segundo

      // Fallback adicional na mesma execução: Set local sem Date.now()
      const chaveLocal = `${sh.getSheetId()}:${linha}:${coluna}`;
      Triggers._cache.linhasProcessadas = Triggers._cache.linhasProcessadas || new Set();
      if (Triggers._cache.linhasProcessadas.has(chaveLocal)) return;
      Triggers._cache.linhasProcessadas.add(chaveLocal);

    } catch (err) {
      // Não bloqueia o fluxo se o dedupe falhar
      Logger?.registrarLogBatch?.([['AVISO', 'onEditHandler.dedupe', `Falha no dedupe: ${err && err.message}`]]);
    }

    // ███ Etapa 2: ACOMPANHAMENTO DE PARCELAS
    if (aba === config.ABA && linha >= config.LINHA_INICIO) {
      if (coluna === Utils.colunaParaIndice(config.COLUNA_DEF_ACOMPANHAMENTO)) {
        const valorSelecionado = e.range.getValue()?.toString().trim();
        if (!valorSelecionado || !config.VALOR_COM_ACOMPANHAMENTO.includes(valorSelecionado)) {
          ParcelasManager.desativarAcompanhamento(sheet, linha);
        } else {
          ParcelasManager.reativarAcompanhamento(sheet, linha);
        }
        ParcelasManager.atualizarCores(sheet, linha);
      }

      if (
        coluna === config.COLUNA_DATA_CONTRATO ||
        coluna === config.COLUNA_DIA_VENCTO ||
        config.COLUNAS_PARCELAS.some(p => p.col === coluna)
      ) {
        ParcelasManager.atualizarCores(sheet, linha);
      }
    }

    // ███ Etapa 3: MOVIMENTAÇÃO DE LINHAS
    if (configAba?.MOVER_LINHA_CONFIG) {
      const colunasGatilho = Object.keys(configAba.MOVER_LINHA_CONFIG).map(Number);
      if (colunasGatilho.includes(coluna) && linha >= (configAba.START_ROW || 1)) {
        RowManager.mudarStatusLinha(sheet, linha, coluna);
      }
    }

    // ███ Etapa 4: CRIAÇÃO DE DOCUMENTOS
    if (configAba?.GOOGLE_DOC_CONFIG && coluna === configAba.GOOGLE_DOC_CONFIG.TRIGGER_COL) {
      if (!Utils.linhaVazia(sheet, linha)) {
        // FileManager.criarArquivo(sheet, linha);
      } else {
        Logger.registrarLogBatch([['AVISO', 'onEditHandler', 'Linha vazia ignorada para documento']]);
      }
    }

    // ███ Etapa 5: EXCLUSÃO DE DOCUMENTO QUANDO LINHA FICA VAZIA
    const colunasAI = sheet.getRange(linha, 1, 1, 9).getValues()[0];
    const todasVazias = colunasAI.every(cel => !cel.toString().trim());
    if (todasVazias && configAba?.GOOGLE_DOC_CONFIG) {
      const fileId = sheet.getRange(linha, configAba.GOOGLE_DOC_CONFIG.FILE_ID).getValue();
      if (fileId) {
        // FileManager.excluirArquivo(sheet, linha, fileId);
      }
    }

    // Etapa 6 - LISTAS SUSPENSAS (DESATIVADA)
    // Motivo: a rota oficial já é chamada pelo dispatcher principal (Triggers.onEdit → DropdownManager.processarEdicao(e)).
    // Evita execuções duplicadas e chamadas a APIs inexistentes.


 try {
    if (typeof RegrasNegocioV2 !== 'undefined') {
      RegrasNegocioV2.processar(e);
    }
  } catch (err) {
    try { Logger?.registrarLogBatch?.([["AVISO", "RegrasNegocioV2", err && err.message]]); } catch(_) {}
  }
    // ███ Etapa 7: TIMESTAMP
    if (configAba?.COLUNAS_MONITORADAS?.includes(Utils.colunaParaLetra(coluna))) {
      TimestampManager.registrarTimestamp(sheet, e.range);
    }

    // ███ Etapa Final: Executar operações em lote
    if (CONFIG.BATCH_OPS?.ENABLED) {
      BatchOperations.execute('onEdit');
    }
  }
};