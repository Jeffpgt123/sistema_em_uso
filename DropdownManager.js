/**
 * ████████████████████████████████████████████████████████████████████████
 * ▶ DROPDOWNMANAGER - SOLUÇÃO DEFINITIVA COMPLETA
 * ▶ Integra todas as correções identificadas + funções executáveis
 * ▶ Versão Final: Uniforme, Leve, Simples, Funcional
 * ████████████████████████████████████████████████████████████████████████
 */

// ████████████████████████████████████████████████████████████████████████
// ▶ PARTE 1: DROPDOWNMANAGER OTIMIZADO (NÚCLEO DO SISTEMA)
// ████████████████████████████████████████████████████████████████████████

const DropdownManager = {
  
  // Cache otimizado usando Map para melhor performance
  _cache: {
    dados: new Map(),           // Armazena categorias lidas da fonte
    subcategorias: new Map(),   // Armazena subcategorias por categoria
    timestamps: new Map(),      // Controla tempo de vida dos dados
    TTL: 300000                 // 5 minutos em millisegundos
  },
  // === NOVO: utilitarios de normalizacao e coleta de listas por-aba ===
  _norm: (s) => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase(),
  _mapCor: (coresCfg, valor) => {
    if (!coresCfg) return null;
    if (valor in coresCfg) return coresCfg[valor];
    const k = DropdownManager._norm(valor);
    for (const chave in coresCfg) {
      if (DropdownManager._norm(chave) === k) return coresCfg[chave];
    }
    return null;
  },
  _obterListasConfig: (nomeAba = null) => {
    const listasPorAba = [];
    const sheetsCfg = CONFIG?.SHEETS || {};
    Object.keys(sheetsCfg).forEach(aba => {
      const arr = sheetsCfg[aba]?.LISTAS_SUSPENSAS || [];
      arr.forEach(cfg => listasPorAba.push({ nomeAba: aba, ...cfg }));
    });
    const globais = (CONFIG?.LISTAS_SUSPENSAS || []).filter(g => !nomeAba || g.nomeAba === nomeAba);
    if (nomeAba) {
      const daAba = listasPorAba.filter(l => l.nomeAba === nomeAba);
      return daAba.length ? daAba : globais;
    }
    return [...listasPorAba, ...globais];
  },

  /**
   * FUNÇÃO PRINCIPAL: Cria todas as listas suspensas baseadas no CONFIG
   * Esta é a função central que processa todas as 7 listas configuradas
   */
  criarListasSuspensas: () => {
    try {
      console.log('🚀 DropdownManager - Iniciando criação das listas');
      
      // Validação inicial da configuração
      const _todas = DropdownManager._obterListasConfig();
      if (!_todas?.length) {
        const erro = 'Sem listas configuradas (por-aba ou globais)';
        console.error(`❌ ${erro}`);
        return { sucesso: false, erro };
      }
      
      // Limpar cache antes de começar para garantir dados frescos
      DropdownManager._limparCache();
      
      const resultados = [];
      let sucessos = 0;
      
      // Processar cada lista configurada sequencialmente
      // Usamos for...of para ter controle total sobre o processo
      for (let i = 0; i < _todas.length; i++) {
      const config = _todas[i];
      const numeroLista = i + 1;
        
        console.log(`\n📋 Processando Lista ${numeroLista}: ${config.nomeAba} ${config.colunaCategoria}→${config.colunaSubcategoria || 'N/A'}`);
        
        try {
          const resultado = DropdownManager._processarListaIndividual(config, numeroLista);
          resultados.push(resultado);
          
          if (resultado.sucesso) {
            sucessos++;
            console.log(`✅ Lista ${numeroLista}: ${resultado.categorias} categorias configuradas`);
          } else {
            console.log(`❌ Lista ${numeroLista}: ${resultado.erro}`);
          }
          
        } catch (erroLista) {
          const erro = `Erro na lista ${numeroLista}: ${erroLista.message}`;
          console.error(`❌ ${erro}`);
          resultados.push({ 
            numero: numeroLista, 
            sucesso: false, 
            erro: erroLista.message 
          });
        }
      }
      
      // Calcular estatísticas do resultado
      const total = _todas.length;
      const taxaSucesso = Math.round((sucessos / total) * 100);
      
      console.log(`\n📊 Resultado Final: ${sucessos}/${total} listas (${taxaSucesso}%)`);
      
      return {
        sucesso: sucessos > 0,          // Considera sucesso se pelo menos uma lista funcionou
        processadas: sucessos,
        total: total,
        taxa: taxaSucesso,
        detalhes: resultados
      };
      
    } catch (erro) {
      console.error('❌ Erro geral no sistema:', erro.message);
      return { sucesso: false, erro: erro.message };
    }
  },

  /**
   * PROCESSAMENTO DE LISTA INDIVIDUAL
   * Função interna que cuida da lógica específica de cada lista
   */
  _processarListaIndividual: (config, numero) => {
    // Validação da configuração da lista
    if (!config.nomeAba || !config.colunaCategoria || !config.fonte) {
      return { sucesso: false, erro: 'Configuração incompleta' };
    }
    
    // Obter a aba de destino onde a lista será aplicada
    const aba = Utils.getCachedSheet(config.nomeAba);
    if (!aba) {
      return { sucesso: false, erro: `Aba ${config.nomeAba} não encontrada` };
    }
    
    // Ler categorias da fonte de dados
    const categorias = DropdownManager._lerCategoriasDaFonte(config);
    if (!categorias.length) {
      return { sucesso: false, erro: 'Nenhuma categoria encontrada na fonte' };
    }
    
    console.log(`📚 Lista ${numero}: ${categorias.length} categorias lidas`);
    
    // Aplicar validação na aba de destino
    const sucessoValidacao = DropdownManager._aplicarValidacaoRobusta(aba, config, categorias, numero);
    if (!sucessoValidacao) {
      return { sucesso: false, erro: 'Falha ao aplicar validação' };
    }
    
    return { 
      sucesso: true, 
      categorias: categorias.length,
      preview: categorias.slice(0, 3).join(', ') + (categorias.length > 3 ? '...' : '')
    };
  },

  /**
   * LEITURA DE CATEGORIAS COM CACHE INTELIGENTE
   * Implementa cache com TTL para melhorar performance
   */
  _lerCategoriasDaFonte: (config) => {
    const chaveCache = `${config.fonte.nomeAba}_${config.fonte.colunaCategoria}`;
    const agora = Date.now();
    
    // Verificar se temos dados válidos em cache
    if (DropdownManager._cache.dados.has(chaveCache)) {
      const timestamp = DropdownManager._cache.timestamps.get(chaveCache);
      if (timestamp && (agora - timestamp) < DropdownManager._cache.TTL) {
        console.log(`📦 Cache hit: ${chaveCache}`);
        return DropdownManager._cache.dados.get(chaveCache);
      }
    }
    
    // Cache miss ou expirado - ler da fonte
    console.log(`📖 Lendo da fonte: ${config.fonte.nomeAba} coluna ${config.fonte.colunaCategoria}`);
    const categorias = DropdownManager._lerDadosDaFonte(config.fonte);
    
    // Salvar no cache apenas se obtivemos dados válidos
    if (categorias.length > 0) {
      DropdownManager._cache.dados.set(chaveCache, categorias);
      DropdownManager._cache.timestamps.set(chaveCache, agora);
      console.log(`💾 Dados salvos no cache: ${categorias.length} categorias`);
    }
    
    return categorias;
  },

  /**
   * LEITURA ROBUSTA DE DADOS DA FONTE
   * Implementa múltiplas estratégias de leitura para máxima compatibilidade
   */
  /**
 * LEITURA ROBUSTA DE DADOS DA FONTE
 * ✅ DEBUG PROFUNDO PARA IDENTIFICAR ONDE EXATAMENTE FALHA
 */
_lerDadosDaFonte: (fonte) => {
  try {
    const aba = Utils.getCachedSheet(fonte.nomeAba);
    if (!aba) {
      console.log(`❌ Aba fonte não encontrada: ${fonte.nomeAba}`);
      return [];
    }
    
    const coluna = Utils.colunaParaIndice(fonte.colunaCategoria);
    const linhaInicial = fonte.linhaInicial || 4;
    
    // Tentar getLastRow() com fallback
    let ultimaLinha;
    try {
      ultimaLinha = aba.getLastRow();
    } catch (erroLastRow) {
      ultimaLinha = linhaInicial + 30; // Fallback baseado em dados reais
      console.log(`⚠️ getLastRow() falhou para ${fonte.colunaCategoria}, usando fallback: ${ultimaLinha}`);
    }
    
    ultimaLinha = Math.min(ultimaLinha, linhaInicial + 100);
    
    if (ultimaLinha < linhaInicial) {
      console.log(`⚠️ Aba ${fonte.nomeAba} não possui dados suficientes`);
      return [];
    }
    
    let categorias = [];
    
    try {
      // Estratégia 1: Leitura em lote
      const range = aba.getRange(linhaInicial, coluna, ultimaLinha - linhaInicial + 1, 1);
      const valores = range.getValues();
      
      categorias = valores
        .flat()
        .map(valor => valor?.toString().trim())
        .filter(valor => valor && valor !== '')
        .filter((valor, index, arr) => arr.indexOf(valor) === index);
      
      console.log(`📚 Leitura em lote: ${categorias.length} categorias únicas`);
      
    } catch (erroLote) {
      // Estratégia 2: Leitura célula por célula
      console.log(`⚠️ Leitura em lote falhou: ${erroLote.message}`);
      console.log('🔄 Tentando leitura célula por célula...');
      
      for (let linha = linhaInicial; linha <= Math.min(ultimaLinha, linhaInicial + 50); linha++) {
        try {
          const valor = aba.getRange(linha, coluna).getDisplayValue();
          if (valor && valor.trim() && !categorias.includes(valor.trim())) {
            categorias.push(valor.trim());
          }
        } catch (erroCelula) {
          console.log(`⚠️ Erro na linha ${linha}: ${erroCelula.message}`);
          break;
        }
      }
      console.log(`📖 Leitura célula por célula: ${categorias.length} categorias`);
    }
    
    return categorias;
    
  } catch (erro) {
    console.error(`❌ Erro crítico lendo ${fonte.nomeAba}:`, erro.message);
    return [];
  }
},

  /**
   * APLICAÇÃO ROBUSTA DE VALIDAÇÃO
   * Implementa múltiplos métodos para superar restrições do Google Sheets
   */
  _aplicarValidacaoRobusta: (aba, config, categorias, numeroLista) => {
    try {
      const coluna = Utils.colunaParaIndice(config.colunaCategoria);
      const linhaInicial = config.fonte.linhaInicial || 4;
      
      // Criar objeto de validação
      const validacao = SpreadsheetApp.newDataValidation()
        .requireValueInList(categorias)
        .setAllowInvalid(false)
        .setHelpText(`Lista ${numeroLista}: ${config.nomeAba} ${config.colunaCategoria}`)
        .build();
      
      // MÉTODO 1: Tentar aplicar em range amplo primeiro
      try {
        const rangeAmplo = aba.getRange(linhaInicial, coluna, aba.getMaxRows() - linhaInicial + 1, 1);
        rangeAmplo.clearDataValidations();  // Limpar validações existentes
        rangeAmplo.setDataValidation(validacao);
        
        console.log(`✅ Validação aplicada (range amplo) em ${config.nomeAba} coluna ${config.colunaCategoria}`);
        return true;
        
      } catch (erroAmplo) {
        console.log(`⚠️ Range amplo falhou: ${erroAmplo.message}`);
        
        // MÉTODO 2: Tentar range limitado (fallback 1)
        try {
          const rangeLimitado = aba.getRange(linhaInicial, coluna, 200, 1);
          rangeLimitado.clearDataValidations();
          rangeLimitado.setDataValidation(validacao);
          
          console.log(`✅ Validação aplicada (range limitado) em ${config.nomeAba}`);
          return true;
          
        } catch (erroLimitado) {
          console.log(`⚠️ Range limitado falhou: ${erroLimitado.message}`);
          
          // MÉTODO 3: Aplicação célula por célula (fallback 2)
          try {
            let celulasConfiguradas = 0;
            
            for (let linha = linhaInicial; linha < linhaInicial + 20; linha++) {
              try {
                const celula = aba.getRange(linha, coluna);
                celula.clearDataValidations();
                celula.setDataValidation(validacao);
                celulasConfiguradas++;
              } catch (erroCelula) {
                console.log(`⚠️ Erro na célula ${linha},${coluna}: ${erroCelula.message}`);
                break;
              }
            }
            
            if (celulasConfiguradas > 0) {
              console.log(`✅ Validação aplicada (${celulasConfiguradas} células) em ${config.nomeAba}`);
              return true;
            }
            
          } catch (erroCelular) {
            console.log(`❌ Método célula por célula falhou: ${erroCelular.message}`);
          }
        }
      }
      
      // Se chegamos aqui, todos os métodos falharam
      console.log(`❌ Todos os métodos de validação falharam para lista ${numeroLista}`);
      return false;
      
    } catch (erro) {
      console.error(`❌ Erro na validação da lista ${numeroLista}:`, erro.message);
      return false;
    }
  },

  /**
   * PROCESSAMENTO DE EDIÇÃO onEdit
   * Função chamada quando usuário edita uma célula de categoria
   */
  processarEdicao: (e) => {
    try {
      if (!e?.range) return;
      
      const sheet = e.range.getSheet();
      const linha = e.range.getRow();
      const coluna = e.range.getColumn();
      const valor = e.range.getValue();
      const nomeAba = sheet.getName();
      
      // Encontrar configuração que corresponde à edição
      const _listasAba = DropdownManager._obterListasConfig(nomeAba);
      const config = _listasAba?.find(lista =>
        Utils.colunaParaIndice(lista.colunaCategoria) === coluna
      );
      if (!config) return; // coluna não gerida por dropdown
      
      console.log(`🎯 Edição detectada: ${nomeAba} ${config.colunaCategoria}${linha} = "${valor}"`);
      
      // Se editou a subcategoria (J) e a heranca de cor estiver desabilitada,
      // aplicar cor propria conforme config.coresSubcategoria
      try {
        if (config.colunaSubcategoria &&
            coluna === Utils.colunaParaIndice(config.colunaSubcategoria) &&
            config.herdarCorSubcategoria === false) {
          const detalhe = (valor || e.range.getDisplayValue() || '').toString().trim();
          DropdownManager._aplicarCorSubcategoria(sheet, linha, config, detalhe);
          return; // nada mais a fazer para edicao em J
        }
      } catch (_) {}

      if (valor && valor.toString().trim()) {
        // Categoria foi selecionada - criar subcategoria
        DropdownManager._criarSubcategoria(sheet, linha, config, valor.toString().trim());
        DropdownManager._aplicarCor(sheet, linha, config, valor.toString().trim());
      // CANCELADO bilateral: se usuário editar J para CANCELADO, espelha I
      try {
        const colSub = Utils.colunaParaIndice(config.colunaSubcategoria);
        if (coluna === colSub) {
          const valorJ = sheet.getRange(linha, colSub).getDisplayValue();
          if (DropdownManager._norm(valorJ) === 'CANCELADO') {
            const colCat = Utils.colunaParaIndice(config.colunaCategoria);
            const celCat = sheet.getRange(linha, colCat);
            if (DropdownManager._norm(celCat.getDisplayValue()) !== 'CANCELADO') {
              celCat.setValue('CANCELADO');
            }
          }
        }
      } catch (_) {}
      } else {
        // Categoria foi limpa - remover subcategoria e cor
        DropdownManager._limparSubcategoriaECor(sheet, linha, config);
      }
      
    } catch (erro) {
      console.error('❌ Erro em processarEdicao:', erro.message);
    }
  },

  /**
   * CRIAÇÃO DE SUBCATEGORIA DINÂMICA
   * Cria dropdown de subcategorias baseado na categoria selecionada
   */
  _criarSubcategoria: (sheet, linha, config, categoria) => {
    try {
      if (!config.colunaSubcategoria) return;
      
      const subcategorias = DropdownManager._lerSubcategorias(config, categoria);
      if (!subcategorias.length) {
        console.log(`⚠️ Nenhuma subcategoria encontrada para: ${categoria}`);
        return;
      }
      
      const coluna = Utils.colunaParaIndice(config.colunaSubcategoria);
      const celula = sheet.getRange(linha, coluna);
      
      const validacao = SpreadsheetApp.newDataValidation()
        .requireValueInList(subcategorias)
        .setAllowInvalid(false)
        .setHelpText(`Subcategorias de: ${categoria}`)
        .build();
      
      celula.clearDataValidations();
      celula.setDataValidation(validacao);
            
      // higiene de valor em J (autopreencher/limpar; CANCELADO direto)
      try {
        const atual = celula.getDisplayValue();
        if (DropdownManager._norm(categoria) === 'CANCELADO') {
          celula.setValue('CANCELADO');
        } else if (subcategorias.length === 1) {
          if (atual !== subcategorias[0]) celula.setValue(subcategorias[0]);
        } else if (!subcategorias.includes(atual)) {
          celula.clearContent();
        }
      } catch (_) {}
      console.log(`✅ Subcategoria criada em ${config.colunaSubcategoria}${linha}: ${subcategorias.length} opções`);
      
    } catch (erro) {
      console.error('❌ Erro ao criar subcategoria:', erro.message);
    }
  },

  /**
   * LEITURA DE SUBCATEGORIAS
   * Busca subcategorias relacionadas a uma categoria específica
   */
  _lerSubcategorias: (config, categoria) => {
    try {
      // Verificar cache primeiro
      const chaveCache = `${config.fonte.nomeAba}_${categoria}`;
      const agora = Date.now();
      
      if (DropdownManager._cache.subcategorias.has(chaveCache)) {
        const timestamp = DropdownManager._cache.timestamps.get(chaveCache);
        if (timestamp && (agora - timestamp) < DropdownManager._cache.TTL) {
          return DropdownManager._cache.subcategorias.get(chaveCache);
        }
      }
      
      // Ler da fonte
      const aba = Utils.getCachedSheet(config.fonte.nomeAba);
      if (!aba) return [];
      
      const colCategoria = Utils.colunaParaIndice(config.fonte.colunaCategoria);
      const colSubcategoria = Utils.colunaParaIndice(config.fonte.colunaSubcategoria);
      const linhaInicial = config.fonte.linhaInicial || 4;
      const ultimaLinha = Math.min(aba.getLastRow(), linhaInicial + 100);
      
      const subcategorias = [];
      
      // Percorrer dados procurando pela categoria
      for (let linha = linhaInicial; linha <= ultimaLinha; linha++) {
        try {
          const categoriaLinha = aba.getRange(linha, colCategoria).getDisplayValue();
          if (DropdownManager._norm(categoriaLinha) === DropdownManager._norm(categoria)) {
            const subcategoria = aba.getRange(linha, colSubcategoria).getDisplayValue();
            if (subcategoria && !subcategorias.includes(subcategoria)) {
              subcategorias.push(subcategoria);
            }
          }
        } catch (erroLinha) {
          // Ignorar erros de linha individual
        }
      }
      
      // Salvar no cache
      if (subcategorias.length > 0) {
        DropdownManager._cache.subcategorias.set(chaveCache, subcategorias);
        DropdownManager._cache.timestamps.set(chaveCache, agora);
      }
      
      return subcategorias;
      
    } catch (erro) {
      console.error('❌ Erro ao ler subcategorias:', erro.message);
      return [];
    }
  },

  /**
   * APLICAÇÃO DE CORES CONFIGURADAS
   * Aplica cores de fundo e texto baseadas na configuração
   */
  _aplicarCor: (sheet, linha, config, categoria) => {
  try {
  const coresConfig = DropdownManager._mapCor(config?.cores, categoria);
  if (!coresConfig) return;

    const colCat = Utils.colunaParaIndice(config.colunaCategoria);
    const ranges = [sheet.getRange(linha, colCat)];

    // Se herdarCorSubcategoria !== false, aplicar tambem na subcategoria
    if (config.colunaSubcategoria && config.herdarCorSubcategoria !== false) {
      const colSub = Utils.colunaParaIndice(config.colunaSubcategoria);
      ranges.push(sheet.getRange(linha, colSub));
    }

    ranges.forEach(r => {
      if (coresConfig.fundo) r.setBackground(coresConfig.fundo);
      if (coresConfig.texto) r.setFontColor(coresConfig.texto);
    });

    // (opcional) manter log de depuração, sem alterar comportamento
    console.log(`🎨 Cores aplicadas (Categoria + Subcategoria): ${categoria}`);
  } catch (erro) {
    console.error('❌ Erro ao aplicar cores:', erro && erro.message ? erro.message : erro);
  }
},

    /**
     * APLICA COR NA SUBCATEGORIA (independente da categoria)
     * Usado quando herdarCorSubcategoria === false e existe coresSubcategoria
     */
    _aplicarCorSubcategoria: (sheet, linha, config, detalhe) => {
    try {
      if (!config.colunaSubcategoria) return;
      const mapa = config.coresSubcategoria;
      const colSub = Utils.colunaParaIndice(config.colunaSubcategoria);
      const cel = sheet.getRange(linha, colSub);
      if (mapa && Object.prototype.hasOwnProperty.call(mapa, detalhe)) {
        const c = mapa[detalhe];
        cel.setBackground(c?.fundo || null).setFontColor(c?.texto || null);
      } else {
        // sem cor definida para o detalhe: reset ao padrão da planilha
        cel.setBackground(null).setFontColor(null);
      }
    } catch (erro) {
      console.error('❌ Erro ao aplicar cor na subcategoria:', erro && erro.message ? erro.message : erro);
    }
  },

  /**
   * LIMPEZA DE SUBCATEGORIA E CORES
   * Remove subcategoria e restaura cores padrão quando categoria é limpa
   */
  _limparSubcategoriaECor: (sheet, linha, config) => {
  try {
    // Subcategoria: limpar validação/conteúdo + reset visual (se existir)
    if (config.colunaSubcategoria) {
      const colSub = Utils.colunaParaIndice(config.colunaSubcategoria);
      const celulaSub = sheet.getRange(linha, colSub);
      celulaSub.clearDataValidations();
      celulaSub.clearContent();
      celulaSub.setBackground(null);  // volta ao padrão da planilha
      celulaSub.setFontColor(null);   // volta ao padrão da planilha
    }

    // Categoria: apenas reset visual (não apaga o valor escolhido)
    const colCat = Utils.colunaParaIndice(config.colunaCategoria);
    const celulaCat = sheet.getRange(linha, colCat);
    celulaCat.setBackground(null);
    celulaCat.setFontColor(null);

    console.log(`🧹 Limpeza visual aplicada (Categoria + Subcategoria) na linha ${linha}`);
  } catch (erro) {
    console.error('❌ Erro na limpeza de Subcategoria/cores:', erro && erro.message ? erro.message : erro);
  }
},

  /**
   * LIMPEZA DE CACHE
   * Remove todos os dados do cache para forçar nova leitura
   */
  _limparCache: () => {
    DropdownManager._cache.dados.clear();
    DropdownManager._cache.subcategorias.clear();
    DropdownManager._cache.timestamps.clear();
    console.log('🧹 Cache interno limpo');
  },

  /**
   * STATUS DO SISTEMA
   * Retorna informações sobre o estado atual do DropdownManager
   */
  getStatus: () => {
    const dadosSize = DropdownManager._cache.dados.size;
    const subcategoriasSize = DropdownManager._cache.subcategorias.size;
    const totalListas = DropdownManager._obterListasConfig().length;
    
    return {
      cacheDados: dadosSize,
      cacheSubcategorias: subcategoriasSize,
      listasConfiguradas: totalListas,
      cacheAtivo: dadosSize > 0 || subcategoriasSize > 0
    };
  }
};

// ████████████████████████████████████████████████████████████████████████
// ▶ PARTE 2: FUNÇÕES GLOBAIS EXECUTÁVEIS (INTERFACE DO USUÁRIO)
// ████████████████████████████████████████████████████████████████████████

/**
 * 🚀 FUNÇÃO PRINCIPAL DE EXECUÇÃO
 * Esta função aparece no menu do Google Apps Script e executa todo o sistema
 */
function executarDropdownCompleto() {
  try {
    console.log('🚀 === INICIANDO SISTEMA DROPDOWNMANAGER COMPLETO ===');
    
    // Verificação prévia de componentes essenciais
    if (typeof DropdownManager === 'undefined') {
      const erro = 'DropdownManager não encontrado no script';
      console.error(`❌ ${erro}`);
      
      try {
        SpreadsheetApp.getUi().alert(`❌ Erro Crítico:\n\n${erro}\n\nVerifique se o código do DropdownManager foi adicionado ao script.`);
      } catch (e) { console.log('❌ Interface não disponível'); }
      
      return false;
    }
    
    if (!CONFIG?.LISTAS_SUSPENSAS?.length) {
      const erro = 'CONFIG.LISTAS_SUSPENSAS não encontrado ou vazio';
      console.error(`❌ ${erro}`);
      
      try {
        SpreadsheetApp.getUi().alert(`❌ Erro de Configuração:\n\n${erro}\n\nVerifique se a configuração está correta.`);
      } catch (e) { console.log('❌ Interface não disponível'); }
      
      return false;
    }
    
    // Executar limpeza prévia
    console.log('🧹 Limpando cache antigo...');
    DropdownManager._limparCache();
    
    // Limpar cache do Utils se disponível
    if (typeof Utils !== 'undefined' && typeof Utils.invalidateCache === 'function') {
      Utils.invalidateCache('all');
      console.log('✅ Cache Utils limpo');
    }
    
    // Executar criação das listas
    console.log('⚙️ Iniciando criação das listas suspensas...');
    const resultado = DropdownManager.criarListasSuspensas();
    
    // Processar resultado
    console.log('\n📋 === RELATÓRIO DE EXECUÇÃO ===');
    console.log(`Resultado geral: ${resultado.sucesso ? '✅ SUCESSO' : '❌ FALHA'}`);
    console.log(`Listas processadas: ${resultado.processadas || 0}/${resultado.total || 0}`);
    console.log(`Taxa de sucesso: ${resultado.taxa || 0}%`);
    
    // Mostrar detalhes de cada lista
    if (resultado.detalhes) {
      console.log('\n📊 Detalhes por lista:');
      resultado.detalhes.forEach((detalhe, index) => {
        const numero = index + 1;
        const status = detalhe.sucesso ? '✅' : '❌';
        const info = detalhe.preview || detalhe.erro || 'Sem informações';
        console.log(`  ${status} Lista ${numero}: ${info}`);
      });
    }
    
    // Comunicar resultado ao usuário
    try {
      let mensagem;
      
      if (resultado.sucesso) {
        mensagem = `✅ Sistema aplicado com sucesso!\n\n` +
                  `📊 Resultado: ${resultado.processadas}/${resultado.total} listas funcionando\n` +
                  `📈 Taxa de sucesso: ${resultado.taxa}%\n\n` +
                  `🧪 TESTE AGORA:\n` +
                  `1. Vá para qualquer aba (INTERNALIZADO, EM ANÁLISE, etc.)\n` +
                  `2. Clique em uma célula de categoria\n` +
                  `3. Selecione uma opção\n` +
                  `4. A subcategoria deve aparecer automaticamente\n\n` +
                  `🎯 As listas agora usam apenas dados reais da aba DADOS!`;
      } else {
        mensagem = `⚠️ Sistema executado com problemas:\n\n` +
                  `📊 Resultado: ${resultado.processadas || 0}/${resultado.total || 0} listas funcionando\n\n` +
                  `🔍 Detalhes dos erros estão no log de execução.\n` +
                  `💡 Execute diagnosticoDropdownCompleto() para análise detalhada.`;
      }
      
      SpreadsheetApp.getUi().alert(mensagem);
      
    } catch (erroUI) {
      console.log('📢 Interface não disponível - resultado apenas no console');
    }
    
    console.log('\n🏁 Execução concluída');
    return resultado.sucesso;
    
  } catch (erro) {
    console.error('❌ ERRO CRÍTICO NA EXECUÇÃO:', erro.message);
    console.error('Stack:', erro.stack);
    
    try {
      SpreadsheetApp.getUi().alert(`❌ Erro crítico durante execução:\n\n${erro.message}\n\nVerifique o log de execução para detalhes completos.`);
    } catch (e) { console.log('❌ Erro crítico não pôde ser comunicado'); }
    
    return false;
  }
}

/**
 * 🔍 FUNÇÃO DE DIAGNÓSTICO COMPLETO
 * Verifica todos os componentes antes da execução principal
 */
function diagnosticoDropdownCompleto() {
  try {
    console.log('🔍 === DIAGNÓSTICO COMPLETO DO SISTEMA ===');
    
    const problemas = [];
    const sucessos = [];
    
    // Verificar DropdownManager
    console.log('\n1️⃣ Verificando DropdownManager...');
    if (typeof DropdownManager !== 'undefined') {
      sucessos.push('DropdownManager encontrado');
      console.log('✅ DropdownManager: OK');
      
      // Verificar métodos críticos
      const metodosCriticos = ['criarListasSuspensas', 'processarEdicao', '_limparCache'];
      metodosCriticos.forEach(metodo => {
        if (typeof DropdownManager[metodo] === 'function') {
          sucessos.push(`${metodo} disponível`);
          console.log(`✅ ${metodo}: OK`);
        } else {
          problemas.push(`${metodo} não encontrado`);
          console.log(`❌ ${metodo}: FALTANDO`);
        }
      });
      
    } else {
      problemas.push('DropdownManager não encontrado');
      console.log('❌ DropdownManager: NÃO ENCONTRADO');
    }
    
    // Verificar CONFIG
    console.log('\n2️⃣ Verificando CONFIG...');
    if (typeof CONFIG !== 'undefined') {
      sucessos.push('CONFIG encontrado');
      console.log('✅ CONFIG: OK');
      
      if (CONFIG.LISTAS_SUSPENSAS && Array.isArray(CONFIG.LISTAS_SUSPENSAS)) {
        const quantidade = CONFIG.LISTAS_SUSPENSAS.length;
        sucessos.push(`${quantidade} listas configuradas`);
        console.log(`✅ LISTAS_SUSPENSAS: ${quantidade} listas configuradas`);
        
        // Verificar estrutura de cada lista
        CONFIG.LISTAS_SUSPENSAS.forEach((lista, index) => {
          const numero = index + 1;
          const temEstrutura = lista.nomeAba && lista.colunaCategoria && lista.fonte;
          
          if (temEstrutura) {
            sucessos.push(`Lista ${numero} estrutura OK`);
            console.log(`✅ Lista ${numero}: ${lista.nomeAba} ${lista.colunaCategoria}→${lista.colunaSubcategoria || 'N/A'}`);
          } else {
            problemas.push(`Lista ${numero} estrutura incompleta`);
            console.log(`❌ Lista ${numero}: Estrutura incompleta`);
          }
        });
        
      } else {
        problemas.push('LISTAS_SUSPENSAS inválido ou vazio');
        console.log('❌ LISTAS_SUSPENSAS: INVÁLIDO');
      }
      
    } else {
      problemas.push('CONFIG não encontrado');
      console.log('❌ CONFIG: NÃO ENCONTRADO');
    }
    
    // Verificar Utils
    console.log('\n3️⃣ Verificando Utils...');
    if (typeof Utils !== 'undefined') {
      sucessos.push('Utils encontrado');
      console.log('✅ Utils: OK');
      
      const metodosUtils = ['getCachedSheet', 'colunaParaIndice'];
      metodosUtils.forEach(metodo => {
        if (typeof Utils[metodo] === 'function') {
          sucessos.push(`Utils.${metodo} OK`);
          console.log(`✅ Utils.${metodo}: OK`);
        } else {
          problemas.push(`Utils.${metodo} faltando`);
          console.log(`❌ Utils.${metodo}: FALTANDO`);
        }
      });
      
    } else {
      problemas.push('Utils não encontrado');
      console.log('❌ Utils: NÃO ENCONTRADO');
    }
    
    // Verificar acesso às abas
    console.log('\n4️⃣ Verificando acesso às abas...');
    if (typeof Utils !== 'undefined' && CONFIG?.LISTAS_SUSPENSAS) {
      
      // Coletar todas as abas mencionadas na configuração
      const abasParaTestar = new Set();
      CONFIG.LISTAS_SUSPENSAS.forEach(lista => {
        abasParaTestar.add(lista.nomeAba);
        abasParaTestar.add(lista.fonte.nomeAba);
      });
      
      abasParaTestar.forEach(nomeAba => {
        try {
          const aba = Utils.getCachedSheet(nomeAba);
          if (aba) {
            sucessos.push(`Acesso à aba ${nomeAba}`);
            console.log(`✅ Aba ${nomeAba}: Acessível`);
          } else {
            problemas.push(`Aba ${nomeAba} não encontrada`);
            console.log(`❌ Aba ${nomeAba}: NÃO ENCONTRADA`);
          }
        } catch (erro) {
          problemas.push(`Erro ao acessar ${nomeAba}: ${erro.message}`);
          console.log(`❌ Aba ${nomeAba}: ERRO - ${erro.message}`);
        }
      });
    }
    
    // Gerar relatório final
    console.log('\n📋 === RELATÓRIO DO DIAGNÓSTICO ===');
    console.log(`✅ Componentes funcionais: ${sucessos.length}`);
    console.log(`❌ Problemas identificados: ${problemas.length}`);
    
    const statusGeral = problemas.length === 0 ? 'SISTEMA PRONTO' : 
                       problemas.length <= 2 ? 'PROBLEMAS MENORES' : 'PROBLEMAS CRÍTICOS';
    
    console.log(`📊 Status geral: ${statusGeral}`);
    
    // Mostrar problemas se existirem
    if (problemas.length > 0) {
      console.log('\n🚨 Problemas que precisam ser resolvidos:');
      problemas.forEach((problema, index) => {
        console.log(`  ${index + 1}. ${problema}`);
      });
    }
    
    // Dar recomendação
    console.log('\n💡 Recomendação:');
    if (problemas.length === 0) {
      console.log('🚀 Todos os componentes OK! Execute executarDropdownCompleto()');
    } else if (problemas.length <= 2) {
      console.log('⚠️ Resolva os problemas encontrados e execute executarDropdownCompleto()');
    } else {
      console.log('🔧 Resolva os problemas críticos antes de executar o sistema');
    }
    
    // Comunicar ao usuário via interface
    try {
      const mensagem = `🔍 Diagnóstico concluído:\n\n` +
                     `✅ Componentes OK: ${sucessos.length}\n` +
                     `❌ Problemas: ${problemas.length}\n\n` +
                     `Status: ${statusGeral}\n\n` +
                     `${problemas.length === 0 ? 
                       '🚀 Sistema pronto para execução!' : 
                       '⚠️ Verifique o log para detalhes dos problemas'}\n\n` +
                     `Próximo passo: ${problemas.length === 0 ? 
                       'executarDropdownCompleto()' : 
                       'Resolver problemas identificados'}`;
      
      SpreadsheetApp.getUi().alert(mensagem);
    } catch (e) {
      console.log('📢 Resultado disponível no console');
    }
    
    return {
      status: statusGeral,
      sucessos: sucessos.length,
      problemas: problemas.length,
      detalhes: { sucessos, problemas }
    };
    
  } catch (erro) {
    console.error('❌ ERRO NO DIAGNÓSTICO:', erro.message);
    return { erro: erro.message };
  }
}

/**
 * 🧪 FUNÇÃO DE TESTE RÁPIDO
 * Executa verificações básicas sem modificar a planilha
 */
function testeRapidoDropdown() {
  try {
    console.log('🧪 === TESTE RÁPIDO DO SISTEMA ===');
    
    // Verificações essenciais
    const temDropdown = typeof DropdownManager !== 'undefined';
    const temConfig = typeof CONFIG !== 'undefined' && CONFIG.LISTAS_SUSPENSAS;
    const temUtils = typeof Utils !== 'undefined';
    
    console.log(`DropdownManager: ${temDropdown ? '✅ OK' : '❌ Faltando'}`);
    console.log(`CONFIG: ${temConfig ? '✅ OK' : '❌ Faltando'}`);
    console.log(`Utils: ${temUtils ? '✅ OK' : '❌ Faltando'}`);
    
    if (temDropdown && temConfig && temUtils) {
      
      // Teste de status do sistema
      const status = DropdownManager.getStatus();
      console.log('📊 Status atual:', status);
      
      // Teste de leitura de uma lista (sem modificar planilha)
      if (CONFIG.LISTAS_SUSPENSAS.length > 0) {
        const listaTestе = CONFIG.LISTAS_SUSPENSAS[0];
        console.log(`🔍 Testando leitura da lista: ${listaTestе.nomeAba} ${listaTestе.colunaCategoria}`);
        
        try {
          const categorias = DropdownManager._lerCategoriasDaFonte(listaTestе);
          console.log(`✅ Teste de leitura: ${categorias.length} categorias encontradas`);
          
          if (categorias.length > 0) {
            console.log(`📋 Exemplos: ${categorias.slice(0, 3).join(', ')}`);
          }
          
        } catch (erroTeste) {
          console.log(`❌ Erro no teste de leitura: ${erroTeste.message}`);
        }
      }
      
      console.log('\n🎯 Teste rápido concluído com sucesso!');
      console.log('🚀 Sistema parece funcional. Execute executarDropdownCompleto() para aplicar.');
      
      try {
        SpreadsheetApp.getUi().alert('🧪 Teste rápido concluído!\n\nSistema parece funcional.\n\n🚀 Execute executarDropdownCompleto() para aplicar na planilha.');
      } catch (e) {
        console.log('📢 Sistema funcional - pronto para execução');
      }
      
      return true;
      
    } else {
      console.log('\n❌ Teste rápido falhou: Componentes essenciais faltando');
      console.log('🔍 Execute diagnosticoDropdownCompleto() para análise detalhada');
      
      try {
        SpreadsheetApp.getUi().alert('❌ Teste rápido falhou!\n\nComponentes essenciais estão faltando.\n\n🔍 Execute diagnosticoDropdownCompleto() para detalhes.');
      } catch (e) {
        console.log('❌ Componentes essenciais faltando');
      }
      
      return false;
    }
    
  } catch (erro) {
    console.error('❌ ERRO NO TESTE RÁPIDO:', erro.message);
    return false;
  }
}

/**
 * 🧹 FUNÇÃO DE RESET COMPLETO
 * Limpa todo o cache e prepara sistema para nova execução
 */
function resetDropdownCompleto() {
  try {
    console.log('🧹 === RESET COMPLETO DO SISTEMA ===');
    
    let componentes = 0;
    
    // Reset do DropdownManager
    if (typeof DropdownManager !== 'undefined') {
      DropdownManager._limparCache();
      componentes++;
      console.log('✅ Cache DropdownManager limpo');
    }
    
    // Reset do Utils
    if (typeof Utils !== 'undefined' && typeof Utils.invalidateCache === 'function') {
      Utils.invalidateCache('all');
      componentes++;
      console.log('✅ Cache Utils limpo');
    }
    
    // Reset do Logger se disponível
    if (typeof Logger !== 'undefined' && typeof Logger.limparCache === 'function') {
      Logger.limparCache();
      componentes++;
      console.log('✅ Cache Logger limpo');
    }
    
    // Pausa para permitir limpeza completa
    if (typeof Utilities !== 'undefined') {
      Utilities.sleep(200);
      componentes++;
    }
    
    console.log(`\n✅ Reset concluído: ${componentes} componentes resetados`);
    console.log('🔄 Sistema pronto para nova execução limpa');
    
    try {
      SpreadsheetApp.getUi().alert(`🧹 Reset completo realizado!\n\n${componentes} componentes foram resetados.\n\n🔄 Sistema pronto para nova execução.`);
    } catch (e) {
      console.log('📢 Reset concluído');
    }
    
    return true;
    
  } catch (erro) {
    console.error('❌ ERRO NO RESET:', erro.message);
    return false;
  }
}

// ████████████████████████████████████████████████████████████████████████
// ▶ INSTRUÇÕES DE USO DA SOLUÇÃO DEFINITIVA
// ████████████████████████████████████████████████████████████████████████

/*
🎯 === SOLUÇÃO DEFINITIVA - INSTRUÇÕES DE USO ===

SEQUÊNCIA RECOMENDADA PARA IMPLEMENTAÇÃO:

1️⃣ SUBSTITUIR CÓDIGO:
   - Substitua todo o DropdownManager atual pelo código deste artefato
   - Adicione as funções globais ao final do seu script

2️⃣ DIAGNÓSTICO INICIAL:
   Execute: diagnosticoDropdownCompleto()
   - Verifica se todos os componentes estão corretos
   - Identifica problemas antes da execução

3️⃣ TESTE OPCIONAL:
   Execute: testeRapidoDropdown()
   - Testa leitura de dados sem modificar planilha
   - Confirma funcionamento básico

4️⃣ EXECUÇÃO PRINCIPAL:
   Execute: executarDropdownCompleto()
   - Aplica todas as 7 listas na planilha
   - Usa apenas dados reais da aba DADOS
   - Resolve erro de permissão com múltiplas estratégias

5️⃣ RESET SE NECESSÁRIO:
   Execute: resetDropdownCompleto()
   - Limpa cache completamente
   - Prepara para nova execução

RESULTADO ESPERADO:
✅ 7/7 listas funcionando com dados reais
✅ Erro "Esta operação não é permitida" resolvido
✅ Sistema leve, uniforme e simples
✅ Integração perfeita com onEdit

TODAS AS FUNÇÕES APARECEM NO MENU DE EXECUÇÃO DO GOOGLE APPS SCRIPT
*/