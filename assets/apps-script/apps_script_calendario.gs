/**
 * Calendário • Apps Script V32
 * Use este arquivo em uma planilha própria.
 * Sincronização em duas vias: navegador -> planilha e planilha -> navegador.
 */
const SPREADSHEET_ID = '';
const NOME_PLANILHA_PADRAO = 'Calendário';
const TIMEZONE_BR = 'America/Fortaleza';
const LIMITE_HISTORICO = 1000;
const HEADERS_EVENTOS = ['ID','Data','Hora','Descrição','Prioridade','Status','Concluído','Arquivado','Excluído','Criado em','Atualizado em','Sincronizado em','IP/Origem','Navegador','User-Agent','Chave interna'];
const HEADERS_HISTORICO = ['Texto','Ação','Data','Timestamp','Sincronizado em'];
const HEADERS_TOMBSTONES = ['ID','Texto','Chave interna','Motivo','Removido em','Atualizado em','Sincronizado em'];

function doPost(e) {
  try {
    const data = JSON.parse(e.postData && e.postData.contents ? e.postData.contents : '{}');
    if (data.action !== 'syncCalendar') throw new Error('Ação inválida.');
    const result = syncCalendar_(data.payload || {});
    return json_({ ok: true, ...result });
  } catch (err) {
    return json_({ ok: false, message: err.message });
  }
}

function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action;
    if (action === 'readCalendar') return json_({ ok: true, payload: readCalendar_() });
    return json_({ ok: true, message: 'Calendário Web App ativo.', payload: readCalendar_() });
  } catch (err) {
    return json_({ ok: false, message: err.message });
  }
}

function syncCalendar_(payload) {
  const ss = getSpreadsheet_();
  try { if (ss.getName() !== NOME_PLANILHA_PADRAO) ss.rename(NOME_PLANILHA_PADRAO); } catch (err) {}

  // V32: a mesclagem também acontece no servidor.
  // Assim, dois navegadores/computadores podem sincronizar sem um sobrescrever o outro
  // quando enviam alterações em momentos próximos.
  const atualNaPlanilha = readCalendar_();
  const payloadMesclado = mergePayloads_(atualNaPlanilha, payload || {});
  const eventos = filtrarEventosValidos_(payloadMesclado.eventosFlat || []);
  payloadMesclado.eventosFlat = eventos;
  payloadMesclado.resumo = payloadMesclado.resumo || {};
  payloadMesclado.resumo.totalEventos = eventos.length;

  setupConfig_(ss, payloadMesclado);
  setupIndice_(ss, payloadMesclado, eventos);
  setupHistorico_(ss, payloadMesclado.historico || []);
  setupTombstones_(ss, payloadMesclado.tombstones || {});
  limparAbaSemData_(ss);
  const grupos = agruparPorAba_(eventos);
  const nomesGrupos = Object.keys(grupos);
  // Limpa abas mensais antigas que não possuem mais eventos, evitando que exclusões/arquivamentos antigos reapareçam.
  ss.getSheets().forEach(sh => {
    const nome = sh.getName();
    if (/^\d{1,2}\/\d{4}$/.test(nome) && !grupos[nome]) escreverEventos_(ss, nome, []);
  });
  nomesGrupos.forEach(nomeAba => escreverEventos_(ss, nomeAba, grupos[nomeAba]));
  return { message: 'Sincronização concluída em duas vias, com mesclagem segura.', planilha: ss.getName(), abasAtualizadas: Object.keys(grupos).length, eventos: eventos.length, payload: readCalendar_() };
}

function readCalendar_() {
  const ss = getSpreadsheet_();
  const preferencias = readConfig_(ss);
  const historico = readHistorico_(ss);
  const eventosFlat = readEventos_(ss);
  const eventos = eventosFlat.reduce((acc, ev) => {
    if (!ev.chave) return acc;
    acc[ev.chave] = acc[ev.chave] || [];
    acc[ev.chave].push({
      id: ev.id || '',
      texto: ev.descricao || '',
      hora: ev.hora || '',
      prioridade: ev.prioridade || 'normal',
      concluido: !!ev.concluido,
      arquivado: !!ev.arquivado,
      excluido: !!ev.excluido,
      criadoEm: ev.criadoEm || '',
      atualizadoEm: ev.atualizadoEm || ''
    });
    return acc;
  }, {});
  return {
    schema: 'calendario-pro-v25-sheet',
    importedAt: formatDateTime_(new Date()),
    app: { nome: preferencias.calendarioNome || 'Calendário', agendaNome: preferencias.agendaNome || 'Agenda Pessoal', versao: 'V32' },
    preferencias,
    tombstones: readTombstones_(ss),
    eventos,
    eventosFlat,
    historico
  };
}


function mergePreferenciasServidor_(remotoPrefs, localPrefs) {
  const remoto = remotoPrefs || {};
  const local = localPrefs || {};
  const tr = parseDateBR_(remoto.configAtualizadoEm || remoto.ultimaSincronizacao || '');
  const tl = parseDateBR_(local.configAtualizadoEm || local.ultimaSincronizacao || '');
  const base = tl >= tr ? Object.assign({}, remoto, local) : Object.assign({}, local, remoto);
  const hr = parseDateBR_(remoto.historicoLimpoEm || '');
  const hl = parseDateBR_(local.historicoLimpoEm || '');
  base.historicoLimpoEm = hl >= hr ? (local.historicoLimpoEm || '') : (remoto.historicoLimpoEm || '');
  base.configAtualizadoEm = tl >= tr ? (local.configAtualizadoEm || base.configAtualizadoEm || '') : (remoto.configAtualizadoEm || base.configAtualizadoEm || '');
  return base;
}

function mergePayloads_(remoto, local) {
  const preferencias = mergePreferenciasServidor_((remoto || {}).preferencias || {}, (local || {}).preferencias || {});
  const merged = {
    schema: 'calendario-pro-v25-sheet',
    importedAt: formatDateTime_(new Date()),
    app: Object.assign({}, (remoto || {}).app || {}, (local || {}).app || {}, { versao: 'V32' }),
    preferencias: preferencias,
    tombstones: mergeTombstones_((remoto || {}).tombstones || {}, (local || {}).tombstones || {}),
    historico: mergeHistorico_((remoto || {}).historico || [], (local || {}).historico || [], (remoto || {}).preferencias || {}, preferencias),
    eventosFlat: []
  };
  merged.eventosFlat = aplicarTombstonesServidor_(mergeEventosFlat_((remoto || {}).eventosFlat || [], (local || {}).eventosFlat || []), merged.tombstones);
  return merged;
}

function mergeTombstones_(a, b) {
  const out = {};
  [a || {}, b || {}].forEach(src => Object.keys(src).forEach(id => {
    const atual = out[id];
    const novo = src[id];
    if (!atual || parseDateBR_(novo.atualizadoEm || novo.removidoEm) >= parseDateBR_(atual.atualizadoEm || atual.removidoEm)) out[id] = novo;
  }));
  return out;
}

function aplicarTombstonesServidor_(eventos, tombstones) {
  return (eventos || []).filter(ev => {
    const id = ev.id || ['sheet', ev.chave, normalizarId_(ev.descricao), ev.hora || ''].join('-');
    const ts = tombstones && tombstones[id];
    if (!ts) return true;
    return parseDateBR_(ev.atualizadoEm || ev.criadoEm) > parseDateBR_(ts.atualizadoEm || ts.removidoEm);
  });
}

function mergeHistorico_(a, b, prefsA, prefsB) {
  const map = {};
  [].concat(a || [], b || []).forEach(h => {
    if (!h) return;
    const key = [h.texto || '', h.acao || '', h.data || '', h.timestamp || ''].join('|');
    if (!map[key]) map[key] = h;
  });
  const corte = Math.max(parseDateBR_((prefsA || {}).historicoLimpoEm), parseDateBR_((prefsB || {}).historicoLimpoEm));
  return Object.keys(map).map(k => map[k])
    .filter(h => !corte || parseDateBR_(h.timestamp) > corte)
    .sort((x,y)=>parseDateBR_(y.timestamp)-parseDateBR_(x.timestamp)).slice(0, LIMITE_HISTORICO);
}

function mergeEventosFlat_(a, b) {
  const map = {};
  [].concat(a || [], b || []).forEach(ev => {
    const n = normalizarEventoFlat_(ev);
    if (!n || !n.chave) return;
    const id = n.id || ['sheet', n.chave, normalizarId_(n.descricao), n.hora || ''].join('-');
    n.id = id;
    const atual = map[id];
    if (!atual) {
      map[id] = n;
      return;
    }
    const tn = parseDateBR_(n.atualizadoEm || n.criadoEm);
    const ta = parseDateBR_(atual.atualizadoEm || atual.criadoEm);
    if (tn > ta || (tn === ta && pesoStatus_(n) >= pesoStatus_(atual))) map[id] = n;
  });
  return Object.keys(map).map(k => map[k]).sort((x,y)=>{
    const cx = parseChaveInterna_(x.chave); const cy = parseChaveInterna_(y.chave);
    const tx = cx ? new Date(cx.ano, cx.mes, cx.dia).getTime() : 0;
    const ty = cy ? new Date(cy.ano, cy.mes, cy.dia).getTime() : 0;
    return tx - ty || String(x.hora || '').localeCompare(String(y.hora || '')) || normalizarId_(x.descricao).localeCompare(normalizarId_(y.descricao));
  });
}

function normalizarEventoFlat_(ev) {
  if (!ev) return null;
  const chave = normalizarChave_(ev.chave, abaFromChaveOuData_(ev.chave, ev.data), ev.data);
  if (!chave || !chaveValida_(chave)) return null;
  const statusRaw = String(ev.status || '').toLowerCase();
  const concluido = toBool_(ev.concluido) || statusRaw === 'concluido';
  const arquivado = toBool_(ev.arquivado) || statusRaw === 'arquivado';
  const excluido = toBool_(ev.excluido) || statusRaw === 'excluido';
  const status = excluido ? 'excluido' : arquivado ? 'arquivado' : concluido ? 'concluido' : (statusRaw || 'pendente');
  return {
    id: String(ev.id || ''),
    data: formatDataLongaFromChave_(chave),
    chave: chave,
    hora: normalizarHora_(ev.hora),
    descricao: String(ev.descricao || ev.texto || ''),
    prioridade: String(ev.prioridade || 'normal'),
    status: status,
    concluido: concluido,
    arquivado: arquivado,
    excluido: excluido,
    criadoEm: normalizeDateOutput_(ev.criadoEm || ev.criado_em || ev['Criado em'] || new Date()),
    atualizadoEm: normalizeDateOutput_(ev.atualizadoEm || ev.atualizado_em || ev['Atualizado em'] || ev.criadoEm || new Date()),
    ipOrigem: String(ev.ipOrigem || ev['IP/Origem'] || ev['Origem/IP'] || ''),
    navegador: String(ev.navegador || ev['Navegador'] || ''),
    userAgent: String(ev.userAgent || ev['User-Agent'] || '')
  };
}

function filtrarEventosValidos_(eventos) {
  return (eventos || []).map(normalizarEventoFlat_).filter(Boolean);
}

function chaveValida_(chave) {
  const p = parseChaveInterna_(chave);
  if (!p || p.mes < 0 || p.mes > 11 || p.dia < 1 || p.dia > 31) return false;
  const d = new Date(p.ano, p.mes, p.dia);
  return d.getFullYear() === p.ano && d.getMonth() === p.mes && d.getDate() === p.dia;
}

function abaFromChaveOuData_(chave, data) {
  const p = parseChaveInterna_(chave);
  if (p && p.mes >= 0 && p.mes <= 11) return String(p.mes + 1).padStart(2, '0') + '/' + p.ano;
  const dl = diaFromDataLonga_(data);
  if (dl) return String(dl.mes + 1).padStart(2, '0') + '/' + dl.ano;
  return '';
}

function normalizarId_(txt) {
  return String(txt || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function pesoStatus_(ev) {
  if (!ev) return 0;
  if (ev.excluido || ev.status === 'excluido') return 4;
  if (ev.arquivado || ev.status === 'arquivado') return 3;
  if (ev.concluido || ev.status === 'concluido') return 2;
  return 1;
}

function parseDateBR_(value) {
  if (!value) return 0;
  if (value instanceof Date && !isNaN(value.getTime())) return value.getTime();
  const texto = String(value || '').trim();
  const br = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]), Number(br[4] || 0), Number(br[5] || 0), Number(br[6] || 0)).getTime();
  const iso = new Date(texto);
  return isNaN(iso.getTime()) ? 0 : iso.getTime();
}

function limparAbaSemData_(ss) {
  const sh = ss.getSheetByName('Sem data');
  if (sh) ss.deleteSheet(sh);
}

function setupConfig_(ss, payload) {
  const sh = getOrCreate_(ss, 'Config');
  sh.clear();
  sh.getRange(1,1,1,3).setValues([['Campo','Valor','Observação']]);
  formatHeader_(sh, 3);
  const prefs = payload.preferencias || {};
  const app = payload.app || {};
  const eventos = payload.eventosFlat || [];
  const agora = formatDateTime_(new Date());
  const linhas = [
    ['App', prefs.calendarioNome || app.nome || 'Calendário', 'Nome exibido/esperado da planilha.'],
    ['Nome da agenda', prefs.agendaNome || app.agendaNome || 'Agenda Pessoal', 'Texto exibido acima do título do calendário.'],
    ['Versão', app.versao || 'V32', 'Versão do pacote do calendário.'],
    ['Data da versão', agora, 'Data/hora em que este pacote gravou a configuração.'],
    ['Config atualizado em', normalizeDateOutput_(prefs.configAtualizadoEm || agora), 'Última alteração feita nas configurações pela interface.'],
    ['Schema', payload.schema || 'calendario-pro-v31-sheet', 'Modelo de dados usado na sincronização.'],
    ['Exportado em', agora, 'Momento em que o pacote foi consolidado.'],
    ['Total de eventos', eventos.length, 'Quantidade de eventos ativos/arquivados/excluídos recuperáveis nas abas mensais.'],
    ['Total de histórico', (payload.historico || []).length, 'Registros de atividade mantidos, limitado aos mais recentes.'],
    ['Total de exclusões definitivas', Object.keys(payload.tombstones || {}).length, 'Quantidade de tombstones que impedem eventos apagados de voltar.'],
    ['PIN de acesso', 'Registro administrativo do PIN configurado no calendário. Evite compartilhar esta planilha.', 'Aviso de segurança.'],
    ['PIN', prefs.pin || '', 'PIN usado pela tela de bloqueio local.'],
    ['Tempo para solicitar novamente (min)', prefs.pinTimeoutMinutos || 60, 'Intervalo para pedir o PIN novamente.'],
    ['Sincronização automática (min)', prefs.syncIntervalMinutos || 60, 'Intervalo de sincronização automática.'],
    ['Última sincronização', agora, 'Última sincronização concluída pelo Apps Script.'],
    ['Histórico limpo em', normalizeDateOutput_(prefs.historicoLimpoEm || ''), 'Registros anteriores a este horário são ignorados na mesclagem.'],
    ['Observação', 'Aba criada automaticamente pelo Apps Script do calendário.', 'Não altere os cabeçalhos das abas.'],
    ['Nome esperado da planilha', NOME_PLANILHA_PADRAO, 'O Apps Script tentará renomear a planilha para este nome.']
  ];
  sh.getRange(2,1,linhas.length,3).setValues(linhas);
  sh.setFrozenRows(1);
  aplicarFiltro_(sh, 3);
  sh.autoResizeColumns(1,3);
}

function readConfig_(ss) {
  const sh = ss.getSheetByName('Config');
  const prefs = {};
  if (!sh || sh.getLastRow() < 2) return prefs;
  const values = sh.getRange(2,1,sh.getLastRow()-1,Math.min(sh.getLastColumn(),3)).getValues();
  values.forEach(([campo, valor]) => {
    const c = String(campo || '').trim().toLowerCase();
    if (c === 'app') prefs.calendarioNome = String(valor || 'Calendário');
    if (c === 'nome da agenda') prefs.agendaNome = String(valor || 'Agenda Pessoal');
    if (c === 'pin') prefs.pin = String(valor || '');
    if (c === 'tempo para solicitar novamente (min)') prefs.pinTimeoutMinutos = Number(valor || 60);
    if (c === 'sincronização automática (min)') prefs.syncIntervalMinutos = Number(valor || 60);
    if (c === 'histórico limpo em') prefs.historicoLimpoEm = formatCell_(valor, true);
    if (c === 'config atualizado em') prefs.configAtualizadoEm = formatCell_(valor, true);
  });
  return prefs;
}

function readTombstones_(ss) {
  const sh = ss.getSheetByName('Tombstones');
  const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(sh.getLastColumn(), HEADERS_TOMBSTONES.length)).getValues();
  rows.forEach(r => {
    const id = String(r[0] || '').trim();
    if (!id) return;
    out[id] = {
      id,
      texto: String(r[1] || ''),
      chave: String(r[2] || ''),
      motivo: String(r[3] || ''),
      removidoEm: formatCell_(r[4], true),
      atualizadoEm: formatCell_(r[5], true)
    };
  });
  return out;
}

function setupTombstones_(ss, tombstones) {
  const sh = getOrCreate_(ss, 'Tombstones');
  sh.clear();
  sh.getRange(1,1,1,HEADERS_TOMBSTONES.length).setValues([HEADERS_TOMBSTONES]);
  formatHeader_(sh, HEADERS_TOMBSTONES.length);
  const agora = formatDateTime_(new Date());
  const linhas = Object.keys(tombstones || {}).map(id => {
    const t = tombstones[id] || {};
    return [id, t.texto || '', t.chave || '', t.motivo || '', normalizeDateOutput_(t.removidoEm), normalizeDateOutput_(t.atualizadoEm || t.removidoEm), agora];
  }).sort((a,b)=>parseDateBR_(b[5])-parseDateBR_(a[5]));
  if (linhas.length) sh.getRange(2,1,linhas.length,HEADERS_TOMBSTONES.length).setValues(linhas);
  sh.setFrozenRows(1);
  aplicarFiltro_(sh, HEADERS_TOMBSTONES.length);
  sh.autoResizeColumns(1,HEADERS_TOMBSTONES.length);
}

function setupIndice_(ss, payload, eventos) {
  const sh = getOrCreate_(ss, 'Índice');
  sh.clear();
  const headers = ['Aba','Eventos','Pendentes','Concluídos','Arquivados','Excluídos','Última atualização'];
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  formatHeader_(sh, headers.length);
  const grupos = agruparPorAba_(eventos);
  const agora = formatDateTime_(new Date());
  const linhas = Object.keys(grupos).sort().map(nome => {
    const arr = grupos[nome];
    return [nome, arr.length, arr.filter(e => e.status === 'pendente').length, arr.filter(e => e.status === 'concluido').length, arr.filter(e => e.status === 'arquivado').length, arr.filter(e => e.status === 'excluido').length, agora];
  });
  const total = eventos || [];
  linhas.unshift(['TOTAL', total.length, total.filter(e => e.status === 'pendente').length, total.filter(e => e.status === 'concluido').length, total.filter(e => e.status === 'arquivado').length, total.filter(e => e.status === 'excluido').length, agora]);
  if (linhas.length) sh.getRange(2,1,linhas.length,headers.length).setValues(linhas);
  sh.setFrozenRows(1);
  aplicarFiltro_(sh, headers.length);
  sh.autoResizeColumns(1,headers.length);
}

function setupHistorico_(ss, historico) {
  const sh = getOrCreate_(ss, 'Histórico');
  sh.clear();
  sh.getRange(1,1,1,HEADERS_HISTORICO.length).setValues([HEADERS_HISTORICO]);
  formatHeader_(sh, HEADERS_HISTORICO.length);
  const agora = formatDateTime_(new Date());
  const historicoRecente = (historico || []).slice(0, LIMITE_HISTORICO);
  const linhas = historicoRecente.map(h => [h.texto || '', h.acao || '', h.data || '', h.timestamp || '', agora]);
  if (linhas.length) sh.getRange(2,1,linhas.length,HEADERS_HISTORICO.length).setValues(linhas);
  sh.setFrozenRows(1);
  aplicarFiltro_(sh, HEADERS_HISTORICO.length);
  sh.autoResizeColumns(1,HEADERS_HISTORICO.length);
}

function readHistorico_(ss) {
  const sh = ss.getSheetByName('Histórico');
  if (!sh || sh.getLastRow() < 2) return [];
  const rows = sh.getRange(2,1,Math.min(sh.getLastRow()-1, LIMITE_HISTORICO), HEADERS_HISTORICO.length).getValues();
  return rows.filter(r => r.some(Boolean)).map(r => ({
    texto: String(r[0] || ''),
    acao: String(r[1] || ''),
    data: formatCell_(r[2], false),
    timestamp: formatCell_(r[3], true),
    sincronizadoEm: formatCell_(r[4], true)
  }));
}

function escreverEventos_(ss, nomeAba, eventos) {
  const sh = getOrCreate_(ss, nomeAba);
  sh.clear();
  sh.getRange(1,1,1,HEADERS_EVENTOS.length).setValues([HEADERS_EVENTOS]);
  formatHeader_(sh, HEADERS_EVENTOS.length);
  const agora = formatDateTime_(new Date());

  // Antes de escrever, força colunas sensíveis como texto.
  // Isso evita que o Google Sheets transforme a chave interna 2026-4-25 em data real
  // e evita que horários como 09:23 virem objetos Date antigos do tipo 1899.
  sh.getRange('P:P').setNumberFormat('@'); // Chave interna do calendário
  sh.getRange('C:C').setNumberFormat('@'); // Hora HH:mm
  sh.getRange('B:B').setNumberFormat('@'); // Data por extenso
  sh.getRange('M:O').setNumberFormat('@'); // origem/navegador

  const linhas = filtrarEventosValidos_(eventos).map(e => {
    const chave = normalizarChave_(e.chave, nomeAba, e.data);
    const hora = normalizarHora_(e.hora);
    return [
      e.id || '',
      formatDataLongaFromChave_(chave) || e.data || '',
      hora,
      e.descricao || '',
      e.prioridade || '',
      e.status || '',
      boolText_(e.concluido),
      boolText_(e.arquivado),
      boolText_(e.excluido),
      normalizeDateOutput_(e.criadoEm),
      normalizeDateOutput_(e.atualizadoEm),
      agora,
      e.ipOrigem || '',
      e.navegador || '',
      e.userAgent || '',
      chave
    ];
  });
  if (linhas.length) sh.getRange(2,1,linhas.length,HEADERS_EVENTOS.length).setValues(linhas);
  sh.getRange('A:M').setVerticalAlignment('middle');
  if (linhas.length) sh.getRange(2,10,linhas.length,3).setNumberFormat('dd/MM/yyyy hh:mm:ss');
  sh.setFrozenRows(1);
  aplicarFiltro_(sh, HEADERS_EVENTOS.length);
  try { sh.hideColumns(16); } catch (err) {}
  sh.autoResizeColumns(1,HEADERS_EVENTOS.length);
}

function readEventos_(ss) {
  const out = [];
  ss.getSheets().forEach(sh => {
    const nome = sh.getName();
    if (!/^\d{1,2}\/\d{4}$/.test(nome)) return;
    if (sh.getLastRow() < 2) return;
    const headers = sh.getRange(1,1,1,Math.min(sh.getLastColumn(), HEADERS_EVENTOS.length)).getValues()[0].map(h => String(h || '').trim());
    const idx = name => headers.indexOf(name);
    const rows = sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues();
    rows.forEach(r => {
      if (!r.some(Boolean)) return;
      const chaveBruta = idx('Chave interna') >= 0 ? valueAt_(r, idx('Chave interna')) : valueAt_(r, idx('Chave'));
      const chave = normalizarChave_(chaveBruta, nome, valueAt_(r, idx('Data')));
      if (!chave) return;
      const status = String(valueAt_(r, idx('Status')) || '').toLowerCase();
      const concluido = toBool_(valueAt_(r, idx('Concluído'))) || status === 'concluido';
      const arquivado = toBool_(valueAt_(r, idx('Arquivado'))) || status === 'arquivado';
      const excluido = toBool_(valueAt_(r, idx('Excluído'))) || status === 'excluido';
      out.push({
        id: String(valueAt_(r, idx('ID')) || ''),
        data: formatDataLongaFromChave_(chave),
        chave,
        hora: normalizarHora_(valueAt_(r, idx('Hora'))),
        descricao: String(valueAt_(r, idx('Descrição')) || ''),
        prioridade: String(valueAt_(r, idx('Prioridade')) || 'normal'),
        status: excluido ? 'excluido' : arquivado ? 'arquivado' : concluido ? 'concluido' : (status || 'pendente'),
        concluido,
        arquivado,
        excluido,
        criadoEm: formatCell_(valueAt_(r, idx('Criado em')), true),
        atualizadoEm: formatCell_(valueAt_(r, idx('Atualizado em')), true),
        ipOrigem: String(valueAt_(r, idx('IP/Origem')) || ''),
        navegador: String(valueAt_(r, idx('Navegador')) || ''),
        userAgent: String(valueAt_(r, idx('User-Agent')) || '')
      });
    });
  });
  return out;
}

function agruparPorAba_(eventos) {
  return (eventos || []).reduce((acc, e) => {
    const chave = e && e.chave;
    const partes = String(chave || '').split('-').map(Number);
    if (partes.length < 3 || !chaveValida_(chave)) return acc;
    // O calendário usa mês baseado em zero na chave interna: 2026-4-24 = Maio/2026.
    const nome = `${String(partes[1] + 1).padStart(2, '0')}/${partes[0]}`;
    acc[nome] = acc[nome] || [];
    acc[nome].push(e);
    return acc;
  }, {});
}

function formatDataLongaFromChave_(chave) {
  const meses = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const p = parseChaveInterna_(chave);
  if (!p) return '';
  return `${String(p.dia).padStart(2,'0')} de ${meses[p.mes] || ''} de ${p.ano}`;
}

function parseAbaMesAno_(nomeAba) {
  const my = String(nomeAba || '').match(/^(\d{1,2})\/(\d{4})$/);
  if (!my) return null;
  return { mesHumano: Number(my[1]), mesInterno: Number(my[1]) - 1, ano: Number(my[2]) };
}

function parseChaveInterna_(valor) {
  if (!valor) return null;
  if (valor instanceof Date && !isNaN(valor.getTime())) {
    return { ano: valor.getFullYear(), mes: valor.getMonth(), dia: valor.getDate() };
  }
  const texto = String(valor || '').trim();
  const m = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (!ano || isNaN(mes) || !dia) return null;
  return { ano, mes, dia };
}

function diaFromDataLonga_(valor) {
  const texto = String(valor || '').trim();
  const longa = texto.match(/^(\d{1,2})\s+de\s+([A-Za-zÀ-ÿ]+)\s+de\s+(\d{4})/i);
  if (!longa) return null;
  const meses = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const mesIndex = meses.indexOf(String(longa[2]).toLowerCase());
  if (mesIndex < 0) return null;
  return { ano: Number(longa[3]), mes: mesIndex, dia: Number(longa[1]) };
}

function normalizarChave_(rawChave, nomeAba, rawData) {
  const aba = parseAbaMesAno_(nomeAba);
  const dataLonga = diaFromDataLonga_(rawData);
  if (dataLonga && aba && dataLonga.ano === aba.ano && dataLonga.mes === aba.mesInterno) {
    return `${dataLonga.ano}-${dataLonga.mes}-${dataLonga.dia}`;
  }

  const textoChave = String(rawChave || '').trim();
  if (aba && textoChave.includes('T')) {
    const dIso = new Date(textoChave);
    if (!isNaN(dIso.getTime())) return `${aba.ano}-${aba.mesInterno}-${dIso.getDate()}`;
  }

  const parsedChave = parseChaveInterna_(rawChave);
  if (parsedChave) {
    // Se a chave veio da planilha como Date/ISO por conversão automática do Sheets,
    // usamos a aba MM/AAAA como fonte do mês correto e aproveitamos apenas o dia.
    if (aba && (rawChave instanceof Date || String(rawChave).includes('T'))) {
      return `${aba.ano}-${aba.mesInterno}-${parsedChave.dia}`;
    }
    return `${parsedChave.ano}-${parsedChave.mes}-${parsedChave.dia}`;
  }

  if (rawChave instanceof Date && aba) return `${aba.ano}-${aba.mesInterno}-${rawChave.getDate()}`;
  if (dataLonga) return `${dataLonga.ano}-${dataLonga.mes}-${dataLonga.dia}`;

  // Último recurso: tenta ler data dd/mm/aaaa e converter para a chave interna 0-based.
  const textoData = String(rawData || '').trim();
  const dmY = textoData.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmY) return `${Number(dmY[3])}-${Number(dmY[2])-1}-${Number(dmY[1])}`;

  return '';
}

function normalizarHora_(value) {
  if (!value) return '';
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, TIMEZONE_BR, 'HH:mm');
  const texto = String(value || '').trim();
  const hhmm = texto.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (hhmm) return `${String(Number(hhmm[1])).padStart(2,'0')}:${hhmm[2]}`;
  return texto;
}

function chaveFromSheet_(nomeAba, data) {
  return normalizarChave_('', nomeAba, data);
}

function formatDateTime_(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return Utilities.formatDate(d, TIMEZONE_BR, 'dd/MM/yyyy HH:mm:ss');
}

function normalizeDateOutput_(value) {
  if (!value) return '';
  const texto = String(value);
  if (/^\d{2}\/\d{2}\/\d{4}/.test(texto)) return texto;
  return formatDateTime_(value);
}

function formatCell_(value, datetime) {
  if (value instanceof Date) return datetime ? formatDateTime_(value) : Utilities.formatDate(value, TIMEZONE_BR, 'dd/MM/yyyy');
  return String(value || '');
}

function valueAt_(row, index) { return index >= 0 ? row[index] : ''; }
function boolText_(value) { return value ? 'Sim' : 'Não'; }
function toBool_(value) { return value === true || String(value || '').toLowerCase() === 'sim' || String(value || '').toLowerCase() === 'true'; }


function aplicarFiltro_(sh, cols) {
  try {
    const f = sh.getFilter();
    if (f) f.remove();
    sh.getRange(1,1,Math.max(sh.getLastRow(),1),cols).createFilter();
  } catch (err) {}
}

function formatHeader_(sh, cols) {
  sh.getRange(1,1,1,cols)
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#1d4ed8')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
}

function getSpreadsheet_() {
  if (SPREADSHEET_ID && String(SPREADSHEET_ID).trim()) return SpreadsheetApp.openById(SPREADSHEET_ID);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Nenhuma planilha ativa encontrada. Crie o Apps Script a partir de Extensões > Apps Script dentro da sua planilha ou preencha SPREADSHEET_ID.');
  return active;
}

function getOrCreate_(ss, nome) { return ss.getSheetByName(nome) || ss.insertSheet(nome); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
