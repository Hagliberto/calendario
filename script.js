const STORAGE_KEY = "calendario-pro-v09";
const LEGACY_STORAGE_KEYS = ["calendario-pro-v07", "calendario-pro-v08"];
const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hojeReal = new Date();

let anoAtual = hojeReal.getFullYear();
let mesAtivo = hojeReal.getMonth();
let chaveAtiva = null;
let chaveNotifAtiva = null;
let rafId = null;
let particles = [];
let buscaAberta = false;
let chaveAcoesDia = null;
let calendarInteractionBound = false;
let gestureBound = false;
let tapTimer = null;
let tapKey = null;
let tapTime = 0;

function normalizarBanco(data) {
  return {
    eventos: data?.eventos || {},
    historico: Array.isArray(data?.historico) ? data.historico : [],
    preferencias: {
      tema: data?.preferencias?.tema || "tema-dark",
      modoDuplo: Boolean(data?.preferencias?.modoDuplo),
    },
  };
}

function carregar() {
  try {
    let bruto = localStorage.getItem(STORAGE_KEY);
    if (!bruto) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        bruto = localStorage.getItem(legacyKey);
        if (bruto) break;
      }
    }
    return bruto ? normalizarBanco(JSON.parse(bruto)) : normalizarBanco({});
  } catch {
    return normalizarBanco({});
  }
}

let db = carregar();

function salvar() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    toast("Não consegui salvar no navegador. Verifique o armazenamento local.", "erro");
  }
}

function escapeHtml(valor = "") {
  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function chaveData(ano, mes, dia) {
  return `${ano}-${mes}-${dia}`;
}

function parseChave(chave) {
  const [ano, mes, dia] = chave.split("-").map(Number);
  return { ano, mes, dia, data: new Date(ano, mes, dia) };
}

function formatarData(chave) {
  const { ano, mes, dia } = parseChave(chave);
  return `${String(dia).padStart(2, "0")}/${String(mes + 1).padStart(2, "0")}/${ano}`;
}

function getEventosDoAno(ano = anoAtual) {
  return Object.entries(db.eventos)
    .filter(([chave]) => Number(chave.split("-")[0]) === ano)
    .flatMap(([chave, eventos]) => (eventos || []).map((evento, index) => ({ chave, index, ...evento })));
}

function getEventosDoMes(mes = mesAtivo, ano = anoAtual) {
  return Object.entries(db.eventos)
    .filter(([chave]) => {
      const [a, m] = chave.split("-").map(Number);
      return a === ano && m === mes;
    })
    .flatMap(([chave, eventos]) => (eventos || []).map((evento, index) => ({ chave, index, ...evento })));
}

function registrarHistorico(texto, acao, chave = chaveAtiva) {
  db.historico.unshift({
    texto,
    acao,
    data: chave ? formatarData(chave) : "",
    timestamp: new Date().toLocaleString("pt-BR"),
  });
  db.historico = db.historico.slice(0, 250);
}

function toast(mensagem, tipo = "ok") {
  const el = document.getElementById("toast");
  el.textContent = mensagem;
  el.className = `toast visivel ${tipo}`;
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => (el.className = "toast"), 2800);
}

const canvas = document.getElementById("canvas-effects");
const ctx = canvas.getContext("2d");

function tipoClimaPorMes(mes) {
  if ([4, 5, 6, 7].includes(mes)) return "snow";
  if ([8, 9, 10, 11].includes(mes)) return "spark";
  return "rain";
}

function initParticles(mes) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const total = window.innerWidth < 768 ? 45 : 85;
  const tipo = tipoClimaPorMes(mes);
  particles = Array.from({ length: total }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    v: Math.random() * 2.8 + 0.8,
    s: Math.random() * 2.4 + 0.7,
    o: Math.random() * Math.PI * 2,
    tipo,
  }));
}

function animate() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const dark = document.body.classList.contains("tema-dark");
  for (const p of particles) {
    if (p.tipo === "rain") {
      const grd = ctx.createLinearGradient(p.x, p.y, p.x, p.y + 18);
      grd.addColorStop(0, dark ? "rgba(147,197,253,.05)" : "rgba(37,99,235,.05)");
      grd.addColorStop(1, dark ? "rgba(147,197,253,.45)" : "rgba(37,99,235,.35)");
      ctx.strokeStyle = grd;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 1.2, p.y + 18 + p.s * 2);
      ctx.stroke();
      p.y += p.v * 3;
      p.x += 0.25;
    } else if (p.tipo === "snow") {
      ctx.fillStyle = dark ? "rgba(255,255,255,.52)" : "rgba(99,102,241,.32)";
      ctx.beginPath();
      ctx.arc(p.x + Math.sin(p.o) * 12, p.y, p.s, 0, Math.PI * 2);
      ctx.fill();
      p.y += p.v * 0.55;
      p.o += 0.025;
    } else {
      ctx.fillStyle = dark ? "rgba(251,191,36,.4)" : "rgba(245,158,11,.24)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.8, p.s * Math.abs(Math.sin(p.o))), 0, Math.PI * 2);
      ctx.fill();
      p.o += 0.04;
      p.y += p.v * 0.25;
    }
    if (p.y > window.innerHeight + 25) {
      p.y = -25;
      p.x = Math.random() * window.innerWidth;
    }
  }
  rafId = requestAnimationFrame(animate);
}

function renderMonthStrip() {
  const strip = document.getElementById("month-strip");
  strip.innerHTML = meses.map((mes, idx) => {
    const total = getEventosDoMes(idx).length;
    return `<button class="month-pill ${idx === mesAtivo ? "ativo" : ""}" onclick="irParaMes(${idx})">
      <span>${mes.slice(0, 3)}</span><small>${total}</small>
    </button>`;
  }).join("");
}

function renderStats() {
  const mesEventos = getEventosDoMes();
  const anoEventos = getEventosDoAno();
  const hojeKey = chaveData(hojeReal.getFullYear(), hojeReal.getMonth(), hojeReal.getDate());
  const hojePendentes = (db.eventos[hojeKey] || []).filter((e) => !e.concluido).length;
  const cards = [
    { icon: "calendar_month", label: "Eventos no mês", value: mesEventos.length, hint: meses[mesAtivo] },
    { icon: "pending_actions", label: "Pendentes hoje", value: hojePendentes, hint: "Ações do dia" },
    { icon: "task_alt", label: "Concluídos no ano", value: anoEventos.filter((e) => e.concluido).length, hint: String(anoAtual) },
    { icon: "auto_stories", label: "Histórico", value: db.historico.length, hint: "Últimas ações" },
  ];
  document.getElementById("stats-grid").innerHTML = cards.map((c) => `
    <article class="stat-card">
      <span class="material-symbols-rounded">${c.icon}</span>
      <div><strong>${c.value}</strong><small>${c.label}</small><em>${c.hint}</em></div>
    </article>`).join("");
}

function criarCartaoMes(anoRef, mesRef, compacto = false) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const primeiroDia = new Date(anoRef, mesRef, 1).getDay();
  const diasNoMes = new Date(anoRef, mesRef + 1, 0).getDate();
  let grid = `<div class="grade-dias">`;
  diasSemana.forEach((d) => (grid += `<div class="dia-semana">${d}</div>`));
  for (let i = 0; i < primeiroDia; i++) grid += `<div class="dia vazio"></div>`;

  for (let d = 1; d <= diasNoMes; d++) {
    const key = chaveData(anoRef, mesRef, d);
    const dt = new Date(anoRef, mesRef, d);
    const eventos = db.eventos[key] || [];
    const pendentes = eventos.filter((ev) => !ev.concluido).length;
    const concluidos = eventos.filter((ev) => ev.concluido).length;
    let cls = dt < hoje ? "passado" : "futuro";
    if (dt.getTime() === hoje.getTime()) cls = "hoje";
    const badges = eventos.length ? `<div class="badges-dia">${pendentes ? `<span class="badge pendente">${pendentes}</span>` : ""}${concluidos ? `<span class="badge feito">${concluidos}</span>` : ""}</div>` : "";
    grid += `<button class="dia ${cls} dia-interativo" data-key="${key}"><span>${d}</span>${badges}</button>`;
  }
  grid += `</div>`;

  const anoExtra = anoRef !== anoAtual ? ` <small>• ${anoRef}</small>` : "";
  return `
    <article class="cartao-mes ${compacto ? "compacto" : ""}" data-mes-fundo="${meses[mesRef]}">
      <button class="month-title" onclick="abrirSeletor()">${meses[mesRef]}${anoExtra}</button>
      ${grid}
    </article>`;
}

function mudarMesComDelta(delta) {
  mesAtivo += delta;
  if (mesAtivo < 0) {
    mesAtivo = 11;
    anoAtual -= 1;
  } else if (mesAtivo > 11) {
    mesAtivo = 0;
    anoAtual += 1;
  }
  renderCalendario();
}

function configurarInteracoesCalendario() {
  const container = document.getElementById("container-calendario");
  if (!calendarInteractionBound) {
    container.addEventListener("click", (event) => {
      const botaoDia = event.target.closest(".dia-interativo[data-key]");
      if (!botaoDia) return;
      const key = botaoDia.dataset.key;
      const agora = Date.now();
      if (tapKey === key && agora - tapTime < 280) {
        clearTimeout(tapTimer);
        tapTimer = null;
        tapKey = null;
        tapTime = 0;
        abrirAcoesDia(key);
        return;
      }
      tapKey = key;
      tapTime = agora;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => {
        abrirCRUD(key);
        tapTimer = null;
      }, 240);
    });
    calendarInteractionBound = true;
  }

  if (!gestureBound) {
    const stage = document.querySelector('.calendar-stage');
    let startX = 0;
    let startY = 0;
    let active = false;

    const onStart = (x, y) => { startX = x; startY = y; active = true; };
    const onEnd = (x, y) => {
      if (!active) return;
      const dx = x - startX;
      const dy = y - startY;
      active = false;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0) mudarMesComDelta(1);
        else mudarMesComDelta(-1);
      }
    };

    stage.addEventListener('touchstart', (e) => {
      if (e.target.closest('.dia-interativo')) return;
      const t = e.changedTouches[0];
      onStart(t.clientX, t.clientY);
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (!active) return;
      const t = e.changedTouches[0];
      onEnd(t.clientX, t.clientY);
    }, { passive: true });
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('.dia-interativo')) return;
      onStart(e.clientX, e.clientY);
    });
    stage.addEventListener('pointerup', (e) => {
      if (!active) return;
      onEnd(e.clientX, e.clientY);
    });
    gestureBound = true;
  }
}

window.abrirAcoesDia = (key) => {
  chaveAcoesDia = key;
  const { ano, mes, dia } = parseChave(key);
  document.getElementById('titulo-acoes-dia').textContent = `${dia} de ${meses[mes]} de ${ano}`;
  document.getElementById('modal-acoes-dia').style.display = 'grid';
};

window.executarAcaoDiaRapida = (acao) => {
  if (!chaveAcoesDia) return;
  if (!db.eventos[chaveAcoesDia]) db.eventos[chaveAcoesDia] = [];
  const eventos = db.eventos[chaveAcoesDia];

  if (acao === 'abrir') {
    fecharModais();
    abrirCRUD(chaveAcoesDia);
    return;
  }

  if (acao === 'adicionar') {
    const texto = prompt('Digite o evento rápido para este dia:');
    if (!texto || !texto.trim()) return;
    eventos.push({
      id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()),
      texto: texto.trim(),
      hora: '',
      prioridade: 'normal',
      concluido: false,
      processado: false,
      criadoEm: new Date().toISOString(),
    });
    registrarHistorico(texto.trim(), 'criado', chaveAcoesDia);
    salvar();
    fecharModais();
    renderCalendario();
    toast('Evento rápido adicionado.');
    return;
  }

  if (acao === 'concluir') {
    if (!eventos.length) return toast('Esse dia não possui eventos.', 'alerta');
    eventos.forEach((ev) => { ev.concluido = true; ev.processado = true; registrarHistorico(ev.texto, 'concluído', chaveAcoesDia); });
    salvar();
    fecharModais();
    renderCalendario();
    toast('Todos os eventos do dia foram concluídos.');
    return;
  }

  if (acao === 'limpar') {
    const restantes = eventos.filter((ev) => !ev.concluido);
    const removidos = eventos.length - restantes.length;
    if (!removidos) return toast('Não há eventos concluídos nesse dia.', 'alerta');
    db.eventos[chaveAcoesDia] = restantes;
    if (!restantes.length) delete db.eventos[chaveAcoesDia];
    registrarHistorico(`${removidos} concluído(s) removido(s)`, 'limpeza', chaveAcoesDia);
    salvar();
    fecharModais();
    renderCalendario();
    toast('Concluídos removidos do dia.');
  }
};

function renderCalendario() {
  document.getElementById("ano-label").textContent = anoAtual;
  document.getElementById("toggle-duplo").checked = db.preferencias.modoDuplo;
  const container = document.getElementById("container-calendario");
  initParticles(mesAtivo);
  renderMonthStrip();
  renderStats();

  if (db.preferencias.modoDuplo) {
    container.className = "calendar-container dual";
    const proximoMes = mesAtivo === 11 ? 0 : mesAtivo + 1;
    const proximoAno = mesAtivo === 11 ? anoAtual + 1 : anoAtual;
    container.innerHTML = `${criarCartaoMes(anoAtual, mesAtivo, true)}${criarCartaoMes(proximoAno, proximoMes, true)}`;
  } else {
    container.className = "calendar-container";
    container.innerHTML = criarCartaoMes(anoAtual, mesAtivo, false);
  }
  configurarInteracoesCalendario();
}

window.irParaMes = (idx) => {
  mesAtivo = idx;
  renderCalendario();
};

window.abrirCRUD = (key) => {
  chaveAtiva = key;
  const { ano, mes, dia } = parseChave(key);
  document.getElementById("titulo-data-modal").textContent = `${dia} de ${meses[mes]} de ${ano}`;
  document.getElementById("modal-evento").style.display = "grid";
  document.getElementById("entrada-tarefa").focus();
  renderLista();
};

document.getElementById("form-evento").addEventListener("submit", (event) => {
  event.preventDefault();
  const textoEl = document.getElementById("entrada-tarefa");
  const horaEl = document.getElementById("entrada-hora");
  const prioridadeEl = document.getElementById("entrada-prioridade");
  const texto = textoEl.value.trim();
  if (!texto) return toast("Digite uma descrição para adicionar.", "alerta");
  if (!db.eventos[chaveAtiva]) db.eventos[chaveAtiva] = [];
  db.eventos[chaveAtiva].push({
    id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()),
    texto,
    hora: horaEl.value,
    prioridade: prioridadeEl.value,
    concluido: false,
    processado: false,
    criadoEm: new Date().toISOString(),
  });
  registrarHistorico(texto, "criado");
  salvar();
  textoEl.value = "";
  horaEl.value = "";
  prioridadeEl.value = "normal";
  renderLista();
  renderCalendario();
  toast("Evento adicionado.");
});

function renderLista() {
  const lista = document.getElementById("lista-tarefas");
  const eventos = db.eventos[chaveAtiva] || [];
  const pendentes = eventos.filter((e) => !e.concluido).length;
  document.getElementById("resumo-dia").textContent = `${eventos.length} evento(s) • ${pendentes} pendente(s)`;
  if (!eventos.length) {
    lista.innerHTML = `<div class="empty-state"><span class="material-symbols-rounded">event_available</span><strong>Nada cadastrado para este dia.</strong><small>Adicione um compromisso, lembrete ou tarefa acima.</small></div>`;
    return;
  }
  lista.innerHTML = eventos.map((t, i) => `
    <article class="item-tarefa ${t.concluido ? "concluida" : ""} prioridade-${t.prioridade || "normal"}">
      <div class="task-main">
        <button class="check-btn" onclick="alternarFeito(${i})" title="Marcar como concluído">
          <span class="material-symbols-rounded">${t.concluido ? "check_circle" : "radio_button_unchecked"}</span>
        </button>
        <div class="task-text">
          <strong>${escapeHtml(t.texto)}</strong>
          <small>${t.hora ? `<span class="material-symbols-rounded mini-icon">schedule</span>${escapeHtml(t.hora)}` : "Sem horário"} • ${escapeHtml(t.prioridade || "normal")}</small>
        </div>
      </div>
      <div class="task-actions">
        <button onclick="editarEvento(${i})" title="Editar"><span class="material-symbols-rounded">edit</span></button>
        <button onclick="duplicarEvento(${i})" title="Duplicar"><span class="material-symbols-rounded">content_copy</span></button>
        <button onclick="remover(${i})" title="Excluir"><span class="material-symbols-rounded">delete</span></button>
      </div>
    </article>`).join("");
}

window.alternarFeito = (i) => {
  const ev = db.eventos[chaveAtiva][i];
  ev.concluido = !ev.concluido;
  ev.processado = ev.concluido;
  registrarHistorico(ev.texto, ev.concluido ? "concluído" : "reaberto");
  salvar();
  renderLista();
  renderCalendario();
};

window.editarEvento = (i) => {
  const ev = db.eventos[chaveAtiva][i];
  const novoTexto = prompt("Editar descrição do evento:", ev.texto);
  if (novoTexto === null) return;
  const texto = novoTexto.trim();
  if (!texto) return toast("O texto do evento não pode ficar vazio.", "alerta");
  ev.texto = texto;
  registrarHistorico(texto, "editado");
  salvar();
  renderLista();
  renderCalendario();
  toast("Evento atualizado.");
};

window.duplicarEvento = (i) => {
  const ev = db.eventos[chaveAtiva][i];
  db.eventos[chaveAtiva].push({ ...ev, id: String(Date.now()), texto: `${ev.texto} (cópia)`, concluido: false, processado: false });
  registrarHistorico(ev.texto, "duplicado");
  salvar();
  renderLista();
  renderCalendario();
  toast("Evento duplicado.");
};

window.remover = (i) => {
  const ev = db.eventos[chaveAtiva][i];
  if (!confirm(`Excluir "${ev.texto}"?`)) return;
  db.eventos[chaveAtiva].splice(i, 1);
  if (db.eventos[chaveAtiva].length === 0) delete db.eventos[chaveAtiva];
  registrarHistorico(ev.texto, "excluído");
  salvar();
  renderLista();
  renderCalendario();
  toast("Evento excluído.");
};

document.getElementById("btn-limpar-concluidos").addEventListener("click", () => {
  const eventos = db.eventos[chaveAtiva] || [];
  const restantes = eventos.filter((ev) => !ev.concluido);
  const removidos = eventos.length - restantes.length;
  if (!removidos) return toast("Não há eventos concluídos para limpar.", "alerta");
  db.eventos[chaveAtiva] = restantes;
  if (!restantes.length) delete db.eventos[chaveAtiva];
  registrarHistorico(`${removidos} evento(s) concluído(s)`, "limpeza");
  salvar();
  renderLista();
  renderCalendario();
});

window.abrirHistorico = () => {
  document.getElementById("modal-historico").style.display = "grid";
  renderHistorico();
};

function renderHistorico() {
  const termo = document.getElementById("filtro-historico").value.trim().toLowerCase();
  const lista = document.getElementById("lista-historico");
  const itens = db.historico.filter((h) => `${h.texto} ${h.acao} ${h.data}`.toLowerCase().includes(termo));
  if (!itens.length) {
    lista.innerHTML = `<div class="empty-state"><span class="material-symbols-rounded">history_toggle_off</span><strong>Histórico vazio.</strong><small>As ações feitas no calendário aparecerão aqui.</small></div>`;
    return;
  }
  lista.innerHTML = itens.map((h) => `
    <article class="item-historico">
      <span class="tag-acao tag-${escapeHtml(h.acao)}">${escapeHtml(h.acao)}</span>
      <strong>${escapeHtml(h.texto)}</strong>
      <small>${escapeHtml(h.data || "")} ${h.data ? "•" : ""} ${escapeHtml(h.timestamp || "")}</small>
    </article>`).join("");
}

document.getElementById("filtro-historico").addEventListener("input", renderHistorico);
document.getElementById("btn-limpar-historico").addEventListener("click", () => {
  if (!db.historico.length) return;
  if (!confirm("Limpar todo o histórico? Os eventos permanecem no calendário.")) return;
  db.historico = [];
  salvar();
  renderHistorico();
  renderStats();
  toast("Histórico limpo.");
});

window.abrirSeletor = () => {
  document.getElementById("modal-seletor").style.display = "grid";
  mudarModoSeletor("mes");
};

window.mudarModoSeletor = (modo) => {
  const grade = document.getElementById("grade-seletora");
  document.getElementById("sel-mes").className = modo === "mes" ? "ativo" : "";
  document.getElementById("sel-ano").className = modo === "ano" ? "ativo" : "";
  if (modo === "mes") {
    grade.innerHTML = meses.map((nome, i) => `<button class="item-seletor ${i === mesAtivo ? "ativo" : ""}" onclick="irParaMes(${i}); fecharModais()">${nome}</button>`).join("");
  } else {
    const anos = Array.from({ length: 9 }, (_, i) => hojeReal.getFullYear() - 3 + i);
    grade.innerHTML = anos.map((ano) => `<button class="item-seletor ${ano === anoAtual ? "ativo" : ""}" onclick="selecionarAno(${ano})">${ano}</button>`).join("");
  }
};

window.selecionarAno = (ano) => {
  anoAtual = ano;
  if (mesAtivo > 11) mesAtivo = 0;
  fecharModais();
  renderCalendario();
};

window.processarAcaoRapida = (acao) => {
  const eventos = db.eventos[chaveNotifAtiva] || [];
  if (!eventos.length) return fecharModais();
  if (acao === "excluir") {
    eventos.forEach((ev) => registrarHistorico(ev.texto, "excluído", chaveNotifAtiva));
    delete db.eventos[chaveNotifAtiva];
  } else if (acao === "adiar") {
    const { ano, mes, dia } = parseChave(chaveNotifAtiva);
    const novaData = new Date(ano, mes, dia + 1);
    const novaChave = chaveData(novaData.getFullYear(), novaData.getMonth(), novaData.getDate());
    if (!db.eventos[novaChave]) db.eventos[novaChave] = [];
    eventos.forEach((ev) => {
      db.eventos[novaChave].push({ ...ev, processado: false });
      registrarHistorico(ev.texto, "adiado", chaveNotifAtiva);
    });
    delete db.eventos[chaveNotifAtiva];
  } else {
    eventos.forEach((ev) => {
      ev.processado = true;
      ev.concluido = acao === "confirmar" ? true : ev.concluido;
      registrarHistorico(ev.texto, acao, chaveNotifAtiva);
    });
  }
  salvar();
  fecharModais();
  renderCalendario();
  toast("Ação rápida aplicada.");
};

function fecharModais() {
  document.querySelectorAll(".modal, .modal-notif-full").forEach((m) => (m.style.display = "none"));
}
window.fecharModais = fecharModais;

function alternarBusca(force) {
  buscaAberta = typeof force === "boolean" ? force : !buscaAberta;
  const panel = document.getElementById("search-panel");
  panel.hidden = !buscaAberta;
  if (buscaAberta) {
    setTimeout(() => document.getElementById("busca-global").focus(), 30);
  }
}

function filtrarBuscaGlobal() {
  const termo = document.getElementById("busca-global").value.trim().toLowerCase();
  if (!termo) return;
  const encontrados = getEventosDoAno().filter((ev) => ev.texto.toLowerCase().includes(termo));
  if (!encontrados.length) return toast("Nenhum evento encontrado nesse ano.", "alerta");
  const primeiro = encontrados[0];
  const { mes } = parseChave(primeiro.chave);
  mesAtivo = mes;
  renderCalendario();
  alternarBusca(false);
  toast("Primeiro resultado localizado no calendário.");
}

document.getElementById("busca-global").addEventListener("keydown", (event) => {
  if (event.key === "Enter") filtrarBuscaGlobal();
  if (event.key === "Escape") alternarBusca(false);
});

document.getElementById("btn-busca-toggle").addEventListener("click", () => alternarBusca());
document.getElementById("btn-historico").addEventListener("click", abrirHistorico);

document.getElementById("btn-tema").addEventListener("click", () => {
  document.body.classList.toggle("tema-dark");
  db.preferencias.tema = document.body.classList.contains("tema-dark") ? "tema-dark" : "tema-light";
  salvar();
  document.getElementById("btn-tema").querySelector("span").textContent = document.body.classList.contains("tema-dark") ? "dark_mode" : "light_mode";
});

document.getElementById("btn-hoje").addEventListener("click", () => {
  anoAtual = hojeReal.getFullYear();
  mesAtivo = hojeReal.getMonth();
  renderCalendario();
});

document.getElementById("toggle-duplo").addEventListener("change", (event) => {
  db.preferencias.modoDuplo = event.target.checked;
  salvar();
  renderCalendario();
});

document.getElementById("botao-ano-trigger").addEventListener("click", abrirSeletor);
document.getElementById("botao-ano-trigger").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") abrirSeletor();
});

document.getElementById("btn-exportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-calendario-${anoAtual}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("input-importar").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    db = normalizarBanco(data);
    salvar();
    document.body.className = db.preferencias.tema || "tema-dark";
    document.getElementById("btn-tema").querySelector("span").textContent = document.body.classList.contains("tema-dark") ? "dark_mode" : "light_mode";
    renderCalendario();
    toast("Backup importado com sucesso.");
  } catch {
    toast("Arquivo inválido. Selecione um JSON exportado pelo calendário.", "erro");
  } finally {
    event.target.value = "";
  }
});

window.addEventListener("click", (event) => {
  if (event.target.classList.contains("modal") || event.target.classList.contains("modal-notif-full")) fecharModais();
  const searchPanel = document.getElementById("search-panel");
  const searchBtn = document.getElementById("btn-busca-toggle");
  if (buscaAberta && !searchPanel.contains(event.target) && !searchBtn.contains(event.target)) {
    alternarBusca(false);
  }
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    fecharModais();
    alternarBusca(false);
  }
});
window.addEventListener("resize", () => initParticles(mesAtivo));

document.body.className = db.preferencias.tema || "tema-dark";
document.getElementById("btn-tema").querySelector("span").textContent = document.body.classList.contains("tema-dark") ? "dark_mode" : "light_mode";
renderCalendario();
animate();

setTimeout(() => {
  const key = chaveData(hojeReal.getFullYear(), hojeReal.getMonth(), hojeReal.getDate());
  const pendentes = (db.eventos[key] || []).filter((e) => !e.processado && !e.concluido);
  if (pendentes.length) {
    chaveNotifAtiva = key;
    document.getElementById("notif-detalhes").textContent = `${pendentes.length} evento(s) pendente(s) para hoje: ${pendentes.slice(0, 2).map((e) => e.texto).join(", ")}${pendentes.length > 2 ? "..." : ""}`;
    document.getElementById("overlay-notificacao").style.display = "grid";
  }
}, 900);
