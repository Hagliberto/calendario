const STORAGE_KEY = "calendario-pro-v32";
const LEGACY_STORAGE_KEYS = ["calendario-pro-v31", "calendario-pro-v30", "calendario-pro-v29", "calendario-pro-v28", "calendario-pro-v27", "calendario-pro-v26", "calendario-pro-v25", "calendario-pro-v23", "calendario-pro-v22", "calendario-pro-v21", "calendario-pro-v20", "calendario-pro-v19", "calendario-pro-v18", "calendario-pro-v17", "calendario-pro-v16", "calendario-pro-v15", "calendario-pro-v14", "calendario-pro-v13", "calendario-pro-v12", "calendario-pro-v11", "calendario-pro-v09", "calendario-pro-v10", "calendario-pro-v07", "calendario-pro-v08"];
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
let indiceEdicaoEvento = null;
let relogioTituloTimer = null;
let abaEventosAtiva = "passados";
let rotaAtiva = "calendario";
let syncAutomaticoTimer = null;
let clockPageTimer = null;
let alarmCheckTimer = null;
let activeAlarm = null;
let ringingAlarm = null;
let alarmAudioLoop = null;
let timerInterval = null;
let timerRemainingMs = 0;
let stopwatchInterval = null;
let stopwatchStart = 0;
let stopwatchElapsed = 0;
let stopwatchRunning = false;
let stopwatchLaps = [];
let clockModeAtivo = "alarm";
const CLOCK_SOUNDS = [
  { id: "chuva-suave", nome: "Chuva fina natural", src: "assets/sounds/chuva-suave.wav" },
  { id: "riacho-calmo", nome: "Riacho calmo natural", src: "assets/sounds/riacho-calmo.wav" },
  { id: "passaros-manha", nome: "Pássaros suaves", src: "assets/sounds/passaros-manha.wav" },
  { id: "vento-folhas", nome: "Vento leve nas folhas", src: "assets/sounds/vento-folhas.wav" },
  { id: "sino-suave", nome: "Sino suave distante", src: "assets/sounds/sino-suave.wav" },
];

function normalizarBanco(data) {
  return {
    eventos: data?.eventos || {},
    historico: Array.isArray(data?.historico) ? data.historico : [],
    tombstones: data?.tombstones && typeof data.tombstones === "object" ? data.tombstones : {},
    preferencias: {
      tema: data?.preferencias?.tema || "tema-dark",
      modoDuplo: data?.preferencias?.modoDuplo ?? false,
      appScriptUrl: data?.preferencias?.appScriptUrl || "",
      pin: data?.preferencias?.pin || "",
      pinTimeoutMinutos: Number(data?.preferencias?.pinTimeoutMinutos || 60),
      mostrarDatasMesEventos: Boolean(data?.preferencias?.mostrarDatasMesEventos),
      agendaNome: data?.preferencias?.agendaNome || "Agenda Pessoal",
      calendarioNome: data?.preferencias?.calendarioNome || "Calendário",
      syncIntervalMinutos: Number(data?.preferencias?.syncIntervalMinutos ?? 60),
      historicoLimpoEm: data?.preferencias?.historicoLimpoEm || "",
      ultimaSincronizacao: data?.preferencias?.ultimaSincronizacao || "",
      configAtualizadoEm: data?.preferencias?.configAtualizadoEm || "",
      alarmes: Array.isArray(data?.preferencias?.alarmes) ? data.preferencias.alarmes : [],
    },
  };
}

function carregar() {
  try {
    let bruto = localStorage.getItem(STORAGE_KEY);
    let veioDeLegado = false;
    if (!bruto) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        bruto = localStorage.getItem(legacyKey);
        if (bruto) { veioDeLegado = true; break; }
      }
    }
    const banco = bruto ? normalizarBanco(JSON.parse(bruto)) : normalizarBanco({});
    if (veioDeLegado) banco.preferencias.modoDuplo = false;
    return banco;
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
  const [ano, mes, dia] = String(chave || "").split("-").map(Number);
  return { ano, mes, dia, data: new Date(ano, mes, dia) };
}

function chaveInternaValida(chave) {
  const match = String(chave || "").trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return false;
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (!ano || mes < 0 || mes > 11 || dia < 1 || dia > 31) return false;
  const dt = new Date(ano, mes, dia);
  return dt.getFullYear() === ano && dt.getMonth() === mes && dt.getDate() === dia;
}

function normalizarChaveInternaLocal(chave) {
  const texto = String(chave || "").trim();
  const direta = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (direta) {
    const normalizada = `${Number(direta[1])}-${Number(direta[2])}-${Number(direta[3])}`;
    return chaveInternaValida(normalizada) ? normalizada : "";
  }
  return "";
}

function limparEventosComChavesInvalidas() {
  const normalizados = {};
  Object.entries(db.eventos || {}).forEach(([chave, lista]) => {
    const chaveOk = normalizarChaveInternaLocal(chave);
    if (!chaveOk) return;
    const eventos = (lista || []).filter(Boolean);
    if (!eventos.length) return;
    normalizados[chaveOk] = [...(normalizados[chaveOk] || []), ...eventos];
  });
  db.eventos = normalizados;
}

function formatarData(chave) {
  const { ano, mes, dia } = parseChave(chave);
  return `${String(dia).padStart(2, "0")}/${String(mes + 1).padStart(2, "0")}/${ano}`;
}

function formatarDataLonga(chave, incluirHora = false, hora = "") {
  const { ano, mes, dia } = parseChave(chave);
  const base = `${String(dia).padStart(2, "0")} de ${meses[mes]} de ${ano}`;
  return incluirHora ? `${base} - ${hora || "--:--"}` : base;
}

function formatarDataIsoParaBR(valor) {
  if (!valor) return "";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).replace(",", "");
}

function chaveParaInputDate(chave) {
  const { ano, mes, dia } = parseChave(chave);
  return `${ano}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function inputDateParaChave(valor) {
  if (!valor) return chaveAtiva;
  const [ano, mes, dia] = valor.split("-").map(Number);
  return chaveData(ano, mes - 1, dia);
}

function calcularPascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes, dia);
}

function adicionarDias(data, dias) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + dias);
}

function nthWeekdayOfMonth(ano, mes, weekday, nth) {
  const d = new Date(ano, mes, 1);
  const add = (weekday - d.getDay() + 7) % 7;
  return new Date(ano, mes, 1 + add + (nth - 1) * 7);
}

function getDatasEspeciais(ano = anoAtual) {
  const pascoa = calcularPascoa(ano);
  const fonte = Array.isArray(window.CALENDARIO_DATAS_ESPECIAIS_FIXAS) ? window.CALENDARIO_DATAS_ESPECIAIS_FIXAS : [];
  const fixos = fonte.map((item) => ({
    chave: chaveData(ano, Number(item.mes) - 1, Number(item.dia)),
    nome: item.nome,
    tipo: item.tipo || "comemorativa",
    icon: item.icon || "event"
  }));
  const moveis = [
    { data: adicionarDias(pascoa, -47), nome: "Carnaval", tipo: "comemorativa", icon: "celebration" },
    { data: adicionarDias(pascoa, -2), nome: "Sexta-feira Santa", tipo: "feriado", icon: "church" },
    { data: pascoa, nome: "Páscoa", tipo: "comemorativa", icon: "egg_alt" },
    { data: adicionarDias(pascoa, 60), nome: "Corpus Christi", tipo: "feriado", icon: "church" },
    { data: nthWeekdayOfMonth(ano, 4, 0, 2), nome: "Dia das Mães", tipo: "comemorativa", icon: "favorite" },
    { data: nthWeekdayOfMonth(ano, 7, 0, 2), nome: "Dia dos Pais", tipo: "comemorativa", icon: "family_restroom" },
  ].map((x) => ({ chave: chaveData(x.data.getFullYear(), x.data.getMonth(), x.data.getDate()), nome: x.nome, tipo: x.tipo, icon: x.icon }));
  const mapa = new Map();
  [...fixos, ...moveis].forEach((item) => {
    const atual = mapa.get(item.chave) || { chave: item.chave, itens: [] };
    if (!atual.itens.some((i) => i.nome === item.nome)) atual.itens.push(item);
    mapa.set(item.chave, atual);
  });
  return [...mapa.values()].sort((a,b)=> parseChave(a.chave).data - parseChave(b.chave).data);
}

function getEspecialDoDia(chave) {
  return getDatasEspeciais(Number(chave.split("-")[0])).find((d) => d.chave === chave);
}

function obterTituloCalendario(ano, mes) {
  const agora = new Date();
  const mesmoMesDoHoje = ano === hojeReal.getFullYear() && mes === hojeReal.getMonth();
  const dia = mesmoMesDoHoje ? hojeReal.getDate() : 1;
  const hh = String(agora.getHours()).padStart(2, "0");
  const mm = String(agora.getMinutes()).padStart(2, "0");
  const ss = String(agora.getSeconds()).padStart(2, "0");
  return {
    data: `${String(dia).padStart(2, "0")} de ${meses[mes]} de ${ano}`,
    hora: `${hh}:${mm} ${ss}`,
  };
}

function formatarTituloCalendario(ano, mes) {
  const t = obterTituloCalendario(ano, mes);
  return `${t.data} - ${t.hora}`;
}

function tituloCalendarioHtml(ano, mes) {
  const t = obterTituloCalendario(ano, mes);
  const ehMesAtual = ano === hojeReal.getFullYear() && mes === hojeReal.getMonth();
  return `<button type="button" class="month-title-date month-title-date-btn" onclick="abrirSeletor()">${escapeHtml(t.data)}</button>${ehMesAtual ? `<button type="button" class="month-title-time month-title-time-btn" onclick="event.stopPropagation(); abrirRelogioPage();" title="Abrir despertador, temporizador e cronômetro">${escapeHtml(t.hora)}</button>` : `<span class="month-title-time month-title-time-empty" aria-hidden="true"></span>`}`;
}

window.abrirRelogioPage = () => {
  fecharModais();
  navegarPara("relogio");
};

function clonarBanco() {
  return JSON.parse(JSON.stringify(db));
}

function restaurarBanco(snapshot) {
  db = normalizarBanco(snapshot);
  salvar();
  document.body.className = db.preferencias.tema || "tema-dark";
  atualizarIconeTema();
  renderTudo();
}

function atualizarMarcaAgenda() {
  const kicker = document.getElementById("brand-kicker");
  const nome = document.getElementById("brand-calendar-name");
  if (kicker) kicker.textContent = db.preferencias.agendaNome || "Agenda Pessoal";
  if (nome) nome.textContent = db.preferencias.calendarioNome || "Calendário";
}

function validarGatePin() {
  const pin = db.preferencias.pin;
  if (!pin) return true;
  const ultimo = Number(localStorage.getItem(`${STORAGE_KEY}-pin-ok`) || 0);
  const timeout = Number(db.preferencias.pinTimeoutMinutos || 60) * 60 * 1000;
  if (Date.now() - ultimo < timeout) return true;
  const modal = document.getElementById("modal-pin");
  if (!modal) return true;
  modal.hidden = false;
  setTimeout(() => document.getElementById("input-pin-acesso")?.focus(), 80);
  return false;
}

function confirmarPinAcesso() {
  const valor = document.getElementById("input-pin-acesso").value.trim();
  if (valor === db.preferencias.pin) {
    localStorage.setItem(`${STORAGE_KEY}-pin-ok`, String(Date.now()));
    document.getElementById("modal-pin").hidden = true;
    document.getElementById("input-pin-acesso").value = "";
    toast("Acesso liberado.", "ok");
    setTimeout(() => abrirPaginaInicialDoDia(false), 120);
  } else {
    toast("PIN incorreto.", "erro");
    document.getElementById("input-pin-acesso").select();
  }
}

function abrirPaginaInicialDoDia(force = false) {
  const key = chaveData(hojeReal.getFullYear(), hojeReal.getMonth(), hojeReal.getDate());
  const eventosHoje = (db.eventos[key] || []).filter((e) => !e.excluido && !e.arquivado);
  const especialHoje = getEspecialDoDia(key);
  if (!force && !eventosHoje.length && !especialHoje) return false;
  anoAtual = hojeReal.getFullYear();
  mesAtivo = hojeReal.getMonth();
  chaveAtiva = key;
  resetarFormularioEvento();
  const titulo = document.getElementById("titulo-data-modal");
  if (titulo) titulo.textContent = formatarDataLonga(key);
  const dataInput = document.getElementById("entrada-data");
  if (dataInput) dataInput.value = chaveParaInputDate(key);
  renderCalendario();
  navegarPara("agenda");
  renderLista();
  return true;
}

function navegarPara(rota, atualizarHash = true) {
  rotaAtiva = rota || "calendario";
  document.querySelectorAll("[data-route-page]").forEach((page) => {
    const ativa = page.dataset.routePage === rotaAtiva;
    page.hidden = !ativa;
    page.classList.toggle("active", ativa);
  });
  document.querySelectorAll(".settings-nav-card[data-route]").forEach((btn) => btn.classList.toggle("active", btn.dataset.route === rotaAtiva));
  if (atualizarHash) history.replaceState(null, "", `#${rotaAtiva}`);
  if (rotaAtiva === "eventos") trocarAbaEventos(abaEventosAtiva || "mes");
  if (rotaAtiva === "feriados") renderFeriadosPagina();
  if (rotaAtiva === "historico") renderHistorico();
  if (rotaAtiva === "agenda") renderLista();
  if (rotaAtiva === "resumo") renderStats();
  if (rotaAtiva === "backup") preencherCamposBackup();
  if (rotaAtiva === "guia") carregarPreviewGs();
  if (rotaAtiva === "relogio") renderRelogioPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function iniciarRotas() {
  document.querySelectorAll(".settings-nav-card[data-route]").forEach((btn) => btn.addEventListener("click", () => {
    fecharModais();
    navegarPara(btn.dataset.route);
  }));
  const rotaInicial = (location.hash || "#calendario").replace("#", "");
  navegarPara(["calendario", "agenda", "relogio", "resumo", "eventos", "feriados", "historico", "backup", "guia"].includes(rotaInicial) ? rotaInicial : "calendario", false);
}

function renderTudo() {
  renderCalendario();
  renderStats();
  if (chaveAtiva && document.getElementById("page-agenda") && !document.getElementById("page-agenda").hidden) renderLista();
  if (document.getElementById("page-eventos") && !document.getElementById("page-eventos").hidden) trocarAbaEventos(abaEventosAtiva);
  if (document.getElementById("page-feriados") && !document.getElementById("page-feriados").hidden) renderFeriadosPagina();
  if (document.getElementById("page-historico") && !document.getElementById("page-historico").hidden) renderHistorico();
  if (document.getElementById("page-relogio") && !document.getElementById("page-relogio").hidden) renderRelogioPage();
}

function salvarComDesfazer(mensagem, tipo, snapshot, aposDesfazer) {
  salvar();
  renderTudo();
  toast(mensagem, tipo, {
    duracao: 3000,
    desfazer: snapshot ? () => {
      restaurarBanco(snapshot);
      if (typeof aposDesfazer === "function") aposDesfazer();
      toast("Ação desfeita.", "ok");
      agendarSincronizacaoRapida();
    } : null,
  });
  agendarSincronizacaoRapida();
}

function resetarFormularioEvento() {
  indiceEdicaoEvento = null;
  document.getElementById("entrada-tarefa").value = "";
  document.getElementById("entrada-data").value = chaveAtiva ? chaveParaInputDate(chaveAtiva) : "";
  document.getElementById("entrada-hora").value = "";
  document.getElementById("entrada-prioridade").value = "normal";
  document.getElementById("botao-salvar").title = "Adicionar evento";
  document.getElementById("botao-salvar").innerHTML = `<span class="material-symbols-rounded">add</span>`;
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
  db.historico = db.historico.slice(0, 1000);
}

function toast(mensagem, tipo = "ok", opcoes = {}) {
  const el = document.getElementById("toast");
  const temDesfazer = typeof opcoes.desfazer === "function";
  el.innerHTML = `
    <div class="toast-content">
      <span class="material-symbols-rounded">${tipo === "erro" ? "error" : tipo === "alerta" ? "warning" : "check_circle"}</span>
      <strong>${escapeHtml(mensagem)}</strong>
    </div>
    ${temDesfazer ? `<button class="toast-undo" type="button">${escapeHtml(opcoes.rotulo || "Desfazer")}</button>` : ""}
    <span class="toast-progress" aria-hidden="true"></span>`;
  el.className = `toast visivel ${tipo} ${temDesfazer ? "com-undo" : ""}`;
  clearTimeout(window.toastTimer);
  if (temDesfazer) {
    el.querySelector(".toast-undo").onclick = () => {
      clearTimeout(window.toastTimer);
      opcoes.desfazer();
      el.className = "toast";
    };
  }
  window.toastTimer = setTimeout(() => (el.className = "toast"), opcoes.duracao || 3000);
}

const canvas = document.getElementById("canvas-effects");
const ctx = canvas.getContext("2d");

function tipoClimaPorMes(mes) {
  const tipos = ["confetti", "hearts", "leaves", "bubbles", "snow", "stars", "fireflies", "comets", "petals", "spark", "rain", "fireworks"];
  return tipos[mes % tipos.length];
}

function initParticles(mes) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const total = window.innerWidth < 768 ? 54 : 96;
  const tipo = tipoClimaPorMes(mes);
  particles = Array.from({ length: total }, (_, i) => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    v: Math.random() * 2.4 + 0.45,
    s: Math.random() * 3.2 + 0.8,
    o: Math.random() * Math.PI * 2,
    tipo,
    drift: (Math.random() - .5) * 1.1,
    shape: i % 5,
  }));
}

function animate() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const dark = document.body.classList.contains("tema-dark");
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = dark ? .55 : .38;
    if (p.tipo === "rain") {
      ctx.strokeStyle = dark ? "rgba(147,197,253,.62)" : "rgba(37,99,235,.42)";
      ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 2, p.y + 22); ctx.stroke(); p.y += p.v * 3.5; p.x += .28;
    } else if (p.tipo === "snow") {
      ctx.fillStyle = "rgba(255,255,255,.72)"; ctx.beginPath(); ctx.arc(p.x + Math.sin(p.o) * 12, p.y, p.s, 0, Math.PI * 2); ctx.fill(); p.y += p.v * .55; p.o += .025;
    } else if (p.tipo === "hearts") {
      ctx.fillStyle = "rgba(244,114,182,.55)"; ctx.font = `${10 + p.s * 4}px sans-serif`; ctx.fillText("♥", p.x, p.y); p.y += p.v; p.x += Math.sin(p.o) * .8; p.o += .035;
    } else if (p.tipo === "leaves") {
      ctx.fillStyle = "rgba(34,197,94,.48)"; ctx.translate(p.x, p.y); ctx.rotate(Math.sin(p.o)); ctx.beginPath(); ctx.ellipse(0, 0, p.s * 2.8, p.s, 0, 0, Math.PI * 2); ctx.fill(); p.y += p.v * .85; p.x += Math.sin(p.o) * 1.2; p.o += .03;
    } else if (p.tipo === "bubbles") {
      ctx.strokeStyle = "rgba(56,189,248,.45)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 3, 0, Math.PI * 2); ctx.stroke(); p.y -= p.v * .55; p.x += Math.sin(p.o) * .7; p.o += .02;
      if (p.y < -25) p.y = window.innerHeight + 25;
    } else if (p.tipo === "comets") {
      const grd = ctx.createLinearGradient(p.x, p.y, p.x - 40, p.y - 18); grd.addColorStop(0, "rgba(125,211,252,.75)"); grd.addColorStop(1, "rgba(125,211,252,0)"); ctx.strokeStyle = grd; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 42, p.y - 18); ctx.stroke(); p.x += p.v * 2.2; p.y += p.v * .8;
      if (p.x > window.innerWidth + 50) { p.x = -40; p.y = Math.random() * window.innerHeight; }
    } else if (p.tipo === "fireworks") {
      ctx.fillStyle = p.shape % 2 ? "rgba(251,191,36,.6)" : "rgba(96,165,250,.55)"; ctx.beginPath(); ctx.arc(p.x + Math.cos(p.o) * p.s * 5, p.y + Math.sin(p.o) * p.s * 5, Math.max(1, p.s * .9), 0, Math.PI * 2); ctx.fill(); p.o += .05; p.y += p.v * .2;
    } else if (p.tipo === "petals") {
      ctx.fillStyle = "rgba(251,113,133,.45)"; ctx.translate(p.x, p.y); ctx.rotate(p.o); ctx.beginPath(); ctx.ellipse(0, 0, p.s * 2.2, p.s * 1.1, 0, 0, Math.PI * 2); ctx.fill(); p.y += p.v * .75; p.x += Math.sin(p.o) * .9; p.o += .04;
    } else if (p.tipo === "confetti") {
      ctx.fillStyle = ["rgba(59,130,246,.55)","rgba(245,158,11,.55)","rgba(34,197,94,.52)","rgba(236,72,153,.50)"][p.shape%4]; ctx.translate(p.x,p.y); ctx.rotate(p.o); ctx.fillRect(-p.s, -p.s, p.s*2.2, p.s*.8); p.y += p.v*1.15; p.x += p.drift; p.o += .07;
    } else {
      ctx.fillStyle = p.tipo === "stars" ? "rgba(255,255,255,.65)" : "rgba(251,191,36,.48)"; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(.8, p.s * Math.abs(Math.sin(p.o))), 0, Math.PI * 2); ctx.fill(); p.o += .04; p.y += p.v * .28;
    }
    ctx.restore();
    if (p.y > window.innerHeight + 30) { p.y = -30; p.x = Math.random() * window.innerWidth; }
    if (p.x < -60) p.x = window.innerWidth + 30;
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
  const hojePendentes = (db.eventos[hojeKey] || []).filter((e) => !e.concluido && !e.arquivado).length;
  const datas = getDatasEspeciais(anoAtual);
  const cards = [
    { icon: "calendar_month", label: "Eventos no mês", value: mesEventos.filter(e=>!e.arquivado).length, hint: meses[mesAtivo], action: "abrirVisaoEventos('mes')" },
    { icon: "pending_actions", label: "Pendentes hoje", value: hojePendentes, hint: "Abrir eventos de hoje", action: `abrirResumoHoje()` },
    { icon: "task_alt", label: "Concluídos no ano", value: anoEventos.filter((e) => e.concluido).length, hint: String(anoAtual), action: "abrirVisaoEventos('passados')" },
    { icon: "celebration", label: "Datas especiais", value: datas.length, hint: "Feriados e comemorações", action: "abrirFeriados()" },
    { icon: "auto_stories", label: "Histórico", value: db.historico.length, hint: "Últimas ações", action: "abrirHistorico()" },
  ];
  document.getElementById("stats-grid").innerHTML = cards.map((c) => `
    <button class="stat-card stat-clickable" onclick="${c.action}" type="button">
      <span class="material-symbols-rounded">${c.icon}</span>
      <div><strong>${c.value}</strong><small>${c.label}</small><em>${c.hint}</em></div>
    </button>`).join("");
}

function criarCartaoMes(anoRef, mesRef, compacto = false) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const primeiroDia = new Date(anoRef, mesRef, 1).getDay();
  const diasNoMes = new Date(anoRef, mesRef + 1, 0).getDate();
  let grid = `<div class="grade-dias">`;
  diasSemana.forEach((d, idx) => (grid += `<div class="dia-semana ${idx === 0 || idx === 6 ? "fim-semana" : ""}">${d}</div>`));
  for (let i = 0; i < primeiroDia; i++) grid += `<div class="dia vazio ${i === 0 || i === 6 ? "fim-semana" : ""}"></div>`;

  for (let d = 1; d <= diasNoMes; d++) {
    const key = chaveData(anoRef, mesRef, d);
    const dt = new Date(anoRef, mesRef, d);
    const eventos = db.eventos[key] || [];
    const eventosAtivos = eventos.filter((ev) => !ev.arquivado);
    const pendentes = eventosAtivos.filter((ev) => !ev.concluido).length;
    const concluidos = eventosAtivos.filter((ev) => ev.concluido).length;
    const arquivados = eventos.filter((ev) => ev.arquivado).length;
    let cls = dt < hoje ? "passado" : "futuro";
    if (dt.getTime() === hoje.getTime()) cls = "hoje";
    if (dt.getDay() === 0 || dt.getDay() === 6) cls += " fim-semana";
    const especial = getEspecialDoDia(key);
    const holidayIcon = especial ? `<span class="holiday-dot" title="${escapeHtml(especial.itens.map((i)=>i.nome).join(" • "))}"><span class="material-symbols-rounded">${especial.itens[0].icon}</span></span>` : "";
    const badges = eventos.length ? `<div class="badges-dia">${pendentes ? `<span class="badge pendente">${pendentes}</span>` : ""}${concluidos ? `<span class="badge feito">${concluidos}</span>` : ""}${arquivados ? `<span class="badge arquivo">${arquivados}</span>` : ""}</div>` : "";
    grid += `<button class="dia ${cls} dia-interativo" data-key="${key}"><span>${d}</span>${holidayIcon}${badges}</button>`;
  }
  grid += `</div>`;

  return `
    <article class="cartao-mes ${compacto ? "compacto" : ""}" data-mes-fundo="${meses[mesRef]}">
      <div class="month-title titulo-calendario-dinamico">${tituloCalendarioHtml(anoRef, mesRef)}</div>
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
  document.getElementById('titulo-acoes-dia').textContent = `${String(dia).padStart(2,"0")} de ${meses[mes]} de ${ano}`;
  const modal = document.getElementById('modal-acoes-dia');
  let painel = document.getElementById('detalhes-acoes-dia');
  if (!painel) {
    painel = document.createElement('div');
    painel.id = 'detalhes-acoes-dia';
    painel.className = 'dia-detalhes-panel';
    modal.querySelector('.modal-conteudo').insertBefore(painel, modal.querySelector('.quick-actions-grid'));
  }
  const eventos = db.eventos[key] || [];
  const especial = getEspecialDoDia(key);
  painel.innerHTML = `
    ${especial ? `<div class="holiday-day-card"><span class="material-symbols-rounded">${especial.itens[0].icon}</span><div>${especial.itens.map(i=>`<section><strong>${escapeHtml(i.nome)}</strong><small>${formatarDataLonga(key)} • ${escapeHtml(i.tipo)}</small></section>`).join("")}</div></div>` : ""}
    <div class="modal-mini-stats">
      <span><strong>${eventos.filter(e=>!e.arquivado).length}</strong><small>ativos</small></span>
      <span><strong>${eventos.filter(e=>!e.concluido && !e.arquivado).length}</strong><small>pendentes</small></span>
      <span><strong>${eventos.filter(e=>e.concluido).length}</strong><small>concluídos</small></span>
      <span><strong>${eventos.filter(e=>e.arquivado).length}</strong><small>arquivados</small></span>
    </div>
    <div class="quick-event-list">${eventos.length ? eventos.map((ev, idx)=>cartaoEventoHtml(ev, idx, key, true)).join("") : `<div class="empty-state mini"><span class="material-symbols-rounded">event_available</span><strong>Nenhum evento neste dia.</strong><small>Use Adicionar rápido ou Abrir agenda.</small></div>`}</div>`;
  modal.style.display = 'grid';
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
    const input = document.getElementById("entrada-evento-rapido");
    input?.focus();
    toast("Digite o lembrete no campo do modal e toque no ícone de adicionar.", "ok");
    return;
  }

  if (acao === 'concluir') {
    if (!eventos.length) return toast('Esse dia não possui eventos.', 'alerta');
    const snapshot = clonarBanco();
    eventos.filter((ev) => !ev.arquivado).forEach((ev) => { ev.concluido = true; ev.processado = true; registrarHistorico(ev.texto, 'concluído', chaveAcoesDia); });
    fecharModais();
    salvarComDesfazer('Todos os eventos ativos do dia foram concluídos. Você pode desfazer por 3s.', 'ok', snapshot);
    return;
  }

  if (acao === 'limpar') {
    const restantes = eventos.filter((ev) => !ev.concluido);
    const removidos = eventos.length - restantes.length;
    if (!removidos) return toast('Não há eventos concluídos nesse dia.', 'alerta');
    const snapshot = clonarBanco();
    db.eventos[chaveAcoesDia] = restantes;
    if (!restantes.length) delete db.eventos[chaveAcoesDia];
    registrarHistorico(`${removidos} concluído(s) removido(s)`, 'limpeza', chaveAcoesDia);
    fecharModais();
    salvarComDesfazer('Concluídos removidos do dia. Você pode desfazer por 3s.', 'ok', snapshot);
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
  clearInterval(relogioTituloTimer);
  relogioTituloTimer = setInterval(() => {
    document.querySelectorAll(".titulo-calendario-dinamico").forEach((el, idx) => {
      const refMes = db.preferencias.modoDuplo && idx === 1 ? (mesAtivo === 11 ? 0 : mesAtivo + 1) : mesAtivo;
      const refAno = db.preferencias.modoDuplo && idx === 1 && mesAtivo === 11 ? anoAtual + 1 : anoAtual;
      el.innerHTML = tituloCalendarioHtml(refAno, refMes);
    });
  }, 1000);
}

window.irParaMes = (idx) => {
  mesAtivo = idx;
  renderCalendario();
};

window.abrirCRUD = (key) => {
  chaveAtiva = key;
  resetarFormularioEvento();
  const { ano, mes, dia } = parseChave(key);
  document.getElementById("titulo-data-modal").textContent = formatarDataLonga(key);
  document.getElementById("entrada-data").value = chaveParaInputDate(key);
  navegarPara("agenda");
  document.getElementById("entrada-tarefa").focus();
  renderLista();
};

document.getElementById("form-evento").addEventListener("submit", (event) => {
  event.preventDefault();
  const textoEl = document.getElementById("entrada-tarefa");
  const dataEl = document.getElementById("entrada-data");
  const horaEl = document.getElementById("entrada-hora");
  const prioridadeEl = document.getElementById("entrada-prioridade");
  const texto = textoEl.value.trim();
  const chaveDestino = inputDateParaChave(dataEl.value);
  if (!texto) return toast("Digite uma descrição para adicionar.", "alerta");
  if (!chaveDestino || !chaveInternaValida(chaveDestino)) return toast("Informe uma data válida para o evento.", "alerta");
  if (!db.eventos[chaveAtiva]) db.eventos[chaveAtiva] = [];
  if (!db.eventos[chaveDestino]) db.eventos[chaveDestino] = [];
  const snapshot = clonarBanco();
  const agoraIso = new Date().toISOString();
  const origemCliente = origemDispositivoCliente();

  if (indiceEdicaoEvento !== null) {
    const chaveOrigem = chaveAtiva;
    const ev = db.eventos[chaveOrigem]?.[indiceEdicaoEvento];
    if (!ev) return toast("Não encontrei esse evento para atualizar.", "erro");

    const atualizado = {
      ...ev,
      id: ev.id || (crypto?.randomUUID ? crypto.randomUUID() : String(Date.now())),
      texto,
      hora: horaEl.value || "",
      prioridade: prioridadeEl.value || "normal",
      ipOrigem: ev.ipOrigem || origemCliente.ipOrigem,
      navegador: origemCliente.navegador,
      userAgent: origemCliente.userAgent,
      atualizadoEm: agoraIso,
      criadoEm: ev.criadoEm || agoraIso,
    };

    // Edição de data precisa mover o mesmo evento, mantendo o mesmo ID.
    // Assim a sincronização em duas vias entende que é atualização, não duplicação.
    if (chaveDestino !== chaveOrigem) {
      db.eventos[chaveOrigem].splice(indiceEdicaoEvento, 1);
      if (!db.eventos[chaveOrigem].length) delete db.eventos[chaveOrigem];
      db.eventos[chaveDestino] = db.eventos[chaveDestino] || [];
      const destinoIndex = db.eventos[chaveDestino].findIndex((item) => item.id && item.id === atualizado.id);
      if (destinoIndex >= 0) db.eventos[chaveDestino][destinoIndex] = atualizado;
      else db.eventos[chaveDestino].push(atualizado);
      chaveAtiva = chaveDestino;
    } else {
      db.eventos[chaveOrigem][indiceEdicaoEvento] = atualizado;
    }

    document.getElementById("titulo-data-modal").textContent = formatarDataLonga(chaveAtiva);
    document.getElementById("entrada-data").value = chaveParaInputDate(chaveAtiva);
    registrarHistorico(texto, "editado", chaveAtiva);
    resetarFormularioEvento();
    renderLista();
    renderCalendario();
    salvarComDesfazer("Evento atualizado e sincronização agendada.", "ok", snapshot);
    return;
  }

  db.eventos[chaveDestino].push({
    id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()),
    texto,
    hora: horaEl.value,
    prioridade: prioridadeEl.value,
    ipOrigem: origemCliente.ipOrigem,
    navegador: origemCliente.navegador,
    userAgent: origemCliente.userAgent,
    concluido: false,
    processado: false,
    arquivado: false,
    excluido: false,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  });
  registrarHistorico(texto, "criado", chaveDestino);
  chaveAtiva = chaveDestino;
  document.getElementById("titulo-data-modal").textContent = formatarDataLonga(chaveAtiva);
  resetarFormularioEvento();
  renderLista();
  renderCalendario();
  salvarComDesfazer("Evento criado.", "ok", snapshot);
});


function cartaoEventoHtml(t, i, chave, compacto = false) {
  if (t.fixo) {
    return `<article class="item-tarefa holiday-fixed-card"><div class="task-main"><span class="fixed-icon material-symbols-rounded">${t.icon || "celebration"}</span><div class="task-text"><div class="task-title-row"><strong>${escapeHtml(t.texto)}</strong><span class="status-pill status-fixo">${escapeHtml(t.tipo || "data especial")}</span></div><small><span class="material-symbols-rounded mini-icon">event</span>${escapeHtml(formatarDataLonga(chave))} • Evento fixo do calendário</small></div></div></article>`;
  }
  const status = t.excluido ? "Excluído" : t.arquivado ? "Arquivado" : t.concluido ? "Concluído" : "Pendente";
  const statusIcon = t.excluido ? "delete" : t.arquivado ? "inventory_2" : t.concluido ? "check_circle" : "radio_button_unchecked";
  const statusClass = t.excluido ? "excluido" : t.arquivado ? "arquivado" : t.concluido ? "concluido" : "pendente";
  const dataInfo = chave ? formatarDataLonga(chave, true, t.hora) : "Sem data";
  return `
    <article class="item-tarefa card-gestual ${t.concluido ? "concluida" : ""} ${t.arquivado ? "arquivada" : ""} ${t.excluido ? "excluida" : ""} prioridade-${t.prioridade || "normal"}" data-card-tipo="evento" data-chave="${chave}" data-index="${i}" onclick="cardClickHandler(event, 'evento', '${chave}', ${i})">
      <div class="task-main">
        <button class="check-btn" onclick="abrirEventoParaAcao('${chave}', ${i}, '${t.excluido ? "restaurar" : "feito"}')" title="${t.excluido ? "Restaurar evento" : t.concluido ? "Reabrir" : "Marcar como concluído"}" ${t.arquivado ? "disabled" : ""}>
          <span class="material-symbols-rounded">${statusIcon}</span>
        </button>
        <div class="task-text">
          <div class="task-title-row"><strong>${escapeHtml(t.texto)}</strong><span class="status-pill status-${statusClass}">${status}</span></div>
          <small><span class="material-symbols-rounded mini-icon">schedule</span>${escapeHtml(dataInfo)} • Prioridade ${escapeHtml(t.prioridade || "normal")}${t.atualizadoEm ? " • Atualizado" : ""}</small>
        </div>
      </div>
      <div class="task-actions crud-robusto">
        <button onclick="abrirEventoParaEditar('${chave}', ${i})" title="Editar" ${t.excluido ? "disabled" : ""}><span class="material-symbols-rounded">edit_square</span></button>
        <button onclick="abrirEventoParaAcao('${chave}', ${i}, 'duplicar')" title="Duplicar"><span class="material-symbols-rounded">content_copy</span></button>
        <button onclick="abrirEventoParaAcao('${chave}', ${i}, '${t.excluido ? "restaurar" : "arquivar"}')" title="${t.excluido ? "Restaurar" : t.arquivado ? "Restaurar" : "Arquivar"}"><span class="material-symbols-rounded">${(t.excluido || t.arquivado) ? "unarchive" : "archive"}</span></button>
        <button onclick="abrirEventoParaAcao('${chave}', ${i}, '${t.excluido ? "removerDefinitivo" : "remover"}')" title="${t.excluido ? "Excluir definitivamente" : "Excluir"}"><span class="material-symbols-rounded">${t.excluido ? "delete_sweep" : "delete_forever"}</span></button>
        <button onclick="abrirMenuEvento('${chave}', ${i})" title="Mais opções"><span class="material-symbols-rounded">more_horiz</span></button>
      </div>
    </article>`;
}


window.abrirEventoParaEditar = (chave, i) => {
  fecharModais();
  navegarPara("calendario");
  abrirCRUD(chave);
  setTimeout(() => editarEvento(i), 80);
};

window.abrirEventoParaAcao = (chave, i, acao) => {
  fecharModais();
  abrirCRUD(chave);
  setTimeout(() => {
    if (acao === "duplicar") duplicarEvento(i);
    if (acao === "arquivar") arquivarEvento(i);
    if (acao === "remover") remover(i);
    if (acao === "removerDefinitivo") removerDefinitivo(i);
    if (acao === "restaurar") restaurarEvento(i);
    if (acao === "feito") alternarFeito(i);
  }, 80);
};

function renderLista() {
  const lista = document.getElementById("lista-tarefas");
  const eventos = db.eventos[chaveAtiva] || [];
  const ativos = eventos.filter((e) => !e.arquivado && !e.excluido);
  const arquivados = eventos.filter((e) => e.arquivado && !e.excluido);
  const excluidos = eventos.filter((e) => e.excluido);
  const pendentes = ativos.filter((e) => !e.concluido).length;
  document.getElementById("resumo-dia").textContent = `${ativos.length} ativo(s) • ${pendentes} pendente(s) • ${arquivados.length} arquivado(s) • ${excluidos.length} excluído(s)`;
  const especial = getEspecialDoDia(chaveAtiva);
  const especiaisHtml = especial ? especial.itens.map((item, idx) => cartaoEventoHtml({ fixo: true, texto: item.nome, tipo: item.tipo, icon: item.icon }, `fixo-${idx}`, chaveAtiva)).join("") : "";
  if (!eventos.length && !especial) {
    lista.innerHTML = `<div class="empty-state"><span class="material-symbols-rounded">event_available</span><strong>Nada cadastrado para este dia.</strong><small>Adicione um compromisso, lembrete ou tarefa acima.</small></div>`;
    return;
  }

  const montarItem = (t, i) => cartaoEventoHtml(t, i, chaveAtiva);

  const ativosHtml = eventos.map((t, i) => ({ t, i })).filter(({ t }) => !t.arquivado && !t.excluido).map(({ t, i }) => montarItem(t, i)).join("");
  const arquivadosHtml = eventos.map((t, i) => ({ t, i })).filter(({ t }) => t.arquivado && !t.excluido).map(({ t, i }) => montarItem(t, i)).join("");
  const excluidosHtml = eventos.map((t, i) => ({ t, i })).filter(({ t }) => t.excluido).map(({ t, i }) => montarItem(t, i)).join("");
  lista.innerHTML = `
    ${especiaisHtml}
    ${ativosHtml || (!especiaisHtml ? `<div class="empty-state mini"><span class="material-symbols-rounded">inbox</span><strong>Sem eventos ativos.</strong><small>Os itens arquivados e excluídos ficam separados abaixo.</small></div>` : "")}
    ${arquivadosHtml ? `<details class="arquivados-box"><summary><span class="material-symbols-rounded">inventory_2</span><strong>Eventos arquivados</strong><small>${arquivados.length} item(ns)</small></summary><div class="arquivados-lista">${arquivadosHtml}</div></details>` : ""}
    ${excluidosHtml ? `<details class="arquivados-box excluidos-box"><summary><span class="material-symbols-rounded">delete</span><strong>Eventos excluídos</strong><small>${excluidos.length} recuperável(is)</small></summary><div class="arquivados-lista">${excluidosHtml}</div></details>` : ""}`;
  ativarGestosCards();
}

function marcarEventoAtualizado(ev) {
  if (!ev) return;
  ev.atualizadoEm = new Date().toISOString();
}

function registrarTombstoneEvento(ev, motivo = "excluído definitivo") {
  if (!ev) return;
  const id = ev.id || `${chaveAtiva || "sem-chave"}|${normalizarTextoId(ev.texto)}|${ev.hora || ""}|${ev.criadoEm || ""}`;
  db.tombstones = db.tombstones || {};
  db.tombstones[id] = {
    id,
    texto: ev.texto || "Evento removido",
    chave: chaveAtiva || ev.chave || "",
    motivo,
    removidoEm: new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  };
}

function aplicarTombstonesAoBanco(banco) {
  const tombstones = banco?.tombstones || {};
  Object.entries(banco.eventos || {}).forEach(([chave, lista]) => {
    banco.eventos[chave] = (lista || []).filter((ev) => {
      const id = ev.id || `${chave}|${normalizarTextoId(ev.texto)}|${ev.hora || ""}|${ev.criadoEm || ""}`;
      const ts = tombstones[id];
      if (!ts) return true;
      return parseDataFlex(ev.atualizadoEm || ev.criadoEm) > parseDataFlex(ts.atualizadoEm || ts.removidoEm);
    });
    if (!banco.eventos[chave].length) delete banco.eventos[chave];
  });
}

window.alternarFeito = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva][i];
  if (ev.excluido) return toast("Restaure o evento antes de alterar o status.", "alerta");
  if (ev.arquivado) return toast("Restaure o evento antes de alterar o status.", "alerta");
  ev.concluido = !ev.concluido;
  ev.processado = ev.concluido;
  marcarEventoAtualizado(ev);
  registrarHistorico(ev.texto, ev.concluido ? "concluído" : "reaberto");
  salvarComDesfazer(ev.concluido ? "Evento concluído." : "Evento reaberto.", "ok", snapshot);
};

window.editarEvento = (i) => {
  const ev = db.eventos[chaveAtiva][i];
  if (ev?.excluido) return toast("Restaure o evento antes de editar.", "alerta");
  indiceEdicaoEvento = i;
  document.getElementById("entrada-tarefa").value = ev.texto || "";
  document.getElementById("entrada-data").value = chaveParaInputDate(chaveAtiva);
  document.getElementById("entrada-hora").value = ev.hora || "";
  document.getElementById("entrada-prioridade").value = ev.prioridade || "normal";
  document.getElementById("botao-salvar").title = "Atualizar evento";
  document.getElementById("botao-salvar").innerHTML = `<span class="material-symbols-rounded">save</span>`;
  document.getElementById("entrada-tarefa").focus();
  toast("Modo edição ativado. Ajuste os campos e salve.", "ok");
};

window.duplicarEvento = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva][i];
  db.eventos[chaveAtiva].push({ ...ev, id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()), texto: `${ev.texto} (cópia)`, concluido: false, processado: false, arquivado: false, excluido: false, criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString() });
  registrarHistorico(ev.texto, "duplicado");
  salvarComDesfazer("Evento duplicado.", "ok", snapshot);
};

window.arquivarEvento = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva][i];
  if (ev.excluido) {
    ev.excluido = false;
    ev.arquivado = false;
    ev.concluido = false;
    ev.processado = false;
    ev.atualizadoEm = new Date().toISOString();
    registrarHistorico(ev.texto, "restaurado");
    salvarComDesfazer("Evento restaurado.", "ok", snapshot);
    return;
  }
  ev.arquivado = !ev.arquivado;
  ev.atualizadoEm = new Date().toISOString();
  registrarHistorico(ev.texto, ev.arquivado ? "arquivado" : "restaurado");
  salvarComDesfazer(ev.arquivado ? "Evento arquivado." : "Evento restaurado.", "ok", snapshot);
};

window.remover = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva][i];
  ev.excluido = true;
  ev.arquivado = false;
  ev.concluido = false;
  ev.atualizadoEm = new Date().toISOString();
  registrarHistorico(ev.texto, "excluído");
  resetarFormularioEvento();
  salvarComDesfazer("Evento enviado para excluídos.", "ok", snapshot);
};

window.restaurarEvento = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva]?.[i];
  if (!ev) return;
  ev.excluido = false;
  ev.arquivado = false;
  ev.concluido = false;
  ev.processado = false;
  ev.atualizadoEm = new Date().toISOString();
  registrarHistorico(ev.texto, "restaurado", chaveAtiva);
  salvarComDesfazer("Evento restaurado e reativado.", "ok", snapshot);
};

window.removerDefinitivo = (i) => {
  const snapshot = clonarBanco();
  const ev = db.eventos[chaveAtiva]?.[i];
  if (!ev) return;
  registrarTombstoneEvento(ev, "excluído definitivo");
  db.eventos[chaveAtiva].splice(i, 1);
  if (db.eventos[chaveAtiva].length === 0) delete db.eventos[chaveAtiva];
  registrarHistorico(ev.texto, "excluído definitivo", chaveAtiva);
  resetarFormularioEvento();
  salvarComDesfazer("Evento removido definitivamente.", "ok", snapshot);
};

document.getElementById("btn-limpar-concluidos").addEventListener("click", () => {
  const eventos = db.eventos[chaveAtiva] || [];
  const snapshot = clonarBanco();
  const removidosLista = eventos.filter((ev) => ev.concluido && !ev.arquivado && !ev.excluido);
  removidosLista.forEach((ev) => registrarTombstoneEvento(ev, "limpeza de concluídos"));
  const restantes = eventos.filter((ev) => !ev.concluido || ev.arquivado || ev.excluido);
  const removidos = eventos.length - restantes.length;
  if (!removidos) return toast("Não há eventos concluídos ativos para limpar.", "alerta");
  db.eventos[chaveAtiva] = restantes;
  if (!restantes.length) delete db.eventos[chaveAtiva];
  registrarHistorico(`${removidos} evento(s) concluído(s)`, "limpeza");
  salvarComDesfazer("Concluídos removidos.", "ok", snapshot);
});


window.abrirResumoHoje = () => {
  const key = chaveData(hojeReal.getFullYear(), hojeReal.getMonth(), hojeReal.getDate());
  chaveNotifAtiva = key;
  abrirAcoesDia(key);
};

function todosEventosOrdenados() {
  return Object.entries(db.eventos || {})
    .filter(([chave]) => chaveInternaValida(chave))
    .flatMap(([chave, eventos]) => (eventos || []).map((evento, index) => ({ ...evento, chave, index })))
    .sort((a,b) => parseChave(a.chave).data - parseChave(b.chave).data || String(a.hora || "").localeCompare(String(b.hora || "")));
}

window.abrirVisaoEventos = (aba = "mes") => {
  abaEventosAtiva = aba;
  navegarPara("eventos");
  trocarAbaEventos(aba);
};

window.trocarAbaEventos = (aba) => {
  abaEventosAtiva = aba;
  document.querySelectorAll(".aba-eventos").forEach((b) => b.classList.toggle("ativo", b.dataset.tab === aba));
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const lista = document.getElementById("lista-eventos-visao");
  if (!lista) return;
  const eventos = todosEventosOrdenados().filter((ev) => {
    const dt = parseChave(ev.chave).data; dt.setHours(0,0,0,0);
    const { ano, mes } = parseChave(ev.chave);
    if (aba === "passados") return dt < hoje;
    if (aba === "mes") return ano === anoAtual && mes === mesAtivo;
    return dt > hoje;
  });
  renderDatasEspeciaisMesEventos();
  lista.innerHTML = eventos.length ? eventos.map((ev) => cartaoEventoHtml(ev, ev.index, ev.chave, true)).join("") : `<div class="empty-state"><span class="material-symbols-rounded">event_busy</span><strong>Nenhum evento encontrado.</strong><small>Os eventos aparecerão aqui conforme a aba selecionada.</small></div>`;
};

function renderDatasEspeciaisMesEventos() {
  const panel = document.getElementById('feriados-mes-eventos');
  const toggle = document.getElementById('toggle-feriados-mes');
  if (!panel || !toggle) return;
  toggle.checked = Boolean(db.preferencias.mostrarDatasMesEventos);
  panel.hidden = !toggle.checked;
  if (!toggle.checked) return;
  const itens = getDatasEspeciais(anoAtual).filter(d => parseChave(d.chave).mes === mesAtivo)
    .flatMap(d => d.itens.map(item => ({...item, chave: d.chave})));
  panel.innerHTML = itens.length ? `<div class="monthly-specials-head"><span class="material-symbols-rounded">celebration</span><strong>Datas especiais de ${meses[mesAtivo]}</strong><small>${itens.length} registro(s)</small></div><div class="monthly-specials-list">${itens.map(item => `<button class="holiday-card" onclick="abrirAcoesDia('${item.chave}')"><span class="material-symbols-rounded">${item.icon}</span><div><strong>${escapeHtml(item.nome)}</strong><small>${formatarDataLonga(item.chave)} • ${escapeHtml(item.tipo)}</small></div></button>`).join('')}</div>` : `<div class="empty-state mini"><span class="material-symbols-rounded">event_busy</span><strong>Sem datas especiais neste mês.</strong><small>Altere o mês no calendário para consultar outras datas.</small></div>`;
}


document.getElementById("btn-eventos-visao")?.addEventListener("click", () => abrirVisaoEventos("mes"));

document.getElementById("btn-feriados")?.addEventListener("click", () => abrirFeriados());

function renderFeriadosPagina() {
  const datas = getDatasEspeciais(anoAtual);
  const nacionais = datas.flatMap(d => d.itens.filter(i => i.tipo === "feriado").map(i => ({...i, chave:d.chave})));
  const comemorativas = datas.flatMap(d => d.itens.filter(i => i.tipo !== "feriado").map(i => ({...i, chave:d.chave})));
  const montar = (arr) => arr.map((item) => `<button class="holiday-card" onclick="const p=parseChave('${item.chave}'); anoAtual=p.ano; mesAtivo=p.mes; navegarPara('calendario'); renderCalendario(); abrirAcoesDia('${item.chave}')"><span class="material-symbols-rounded">${item.icon}</span><div><strong>${escapeHtml(item.nome)}</strong><small>${formatarDataLonga(item.chave)}</small></div></button>`).join("");
  const n = document.getElementById("qtd-feriados-nacionais");
  const c = document.getElementById("qtd-feriados-comemorativos");
  const ln = document.getElementById("lista-feriados-nacionais");
  const lc = document.getElementById("lista-feriados-comemorativos");
  if (!n || !c || !ln || !lc) return;
  n.textContent = `${nacionais.length} data(s)`;
  c.textContent = `${comemorativas.length} data(s)`;
  ln.innerHTML = montar(nacionais);
  lc.innerHTML = montar(comemorativas);
}

window.abrirFeriados = () => {
  navegarPara("feriados");
  renderFeriadosPagina();
};

window.abrirHistorico = () => {
  navegarPara("historico");
  renderHistorico();
};

function renderHistorico() {
  const termo = document.getElementById("filtro-historico").value.trim().toLowerCase();
  const lista = document.getElementById("lista-historico");
  const itens = db.historico.map((h, index) => ({...h, index})).filter((h) => `${h.texto} ${h.acao} ${h.data}`.toLowerCase().includes(termo));
  if (!itens.length) {
    lista.innerHTML = `<div class="empty-state"><span class="material-symbols-rounded">history_toggle_off</span><strong>Histórico vazio.</strong><small>As ações feitas no calendário aparecerão aqui.</small></div>`;
    return;
  }
  lista.innerHTML = itens.map((h) => `
    <article class="item-historico historico-card-click card-gestual" data-card-tipo="historico" data-index="${h.index}" onclick="cardClickHandler(event, 'historico', '', ${h.index})">
      <button class="history-open" onclick="abrirDataDoHistorico(${h.index})" title="Abrir data"><span class="material-symbols-rounded">open_in_new</span></button>
      <span class="tag-acao tag-${escapeHtml(h.acao)}">${escapeHtml(h.acao)}</span>
      <strong>${escapeHtml(h.texto)}</strong>
      <small>${escapeHtml(h.data || "")} ${h.data ? "•" : ""} ${escapeHtml(h.timestamp || "")}</small>
      <div class="task-actions crud-robusto historico-crud">
        <button onclick="editarHistorico(${h.index})" title="Editar registro"><span class="material-symbols-rounded">edit_note</span></button>
        <button onclick="concluirViaHistorico(${h.index})" title="Concluir evento"><span class="material-symbols-rounded">task_alt</span></button>
        <button onclick="arquivarViaHistorico(${h.index})" title="Arquivar/Restaurar evento"><span class="material-symbols-rounded">inventory_2</span></button>
        <button onclick="duplicarHistorico(${h.index})" title="Duplicar registro"><span class="material-symbols-rounded">content_copy</span></button>
        <button onclick="abrirMenuHistorico(${h.index})" title="Mais opções"><span class="material-symbols-rounded">more_horiz</span></button>
      </div>
    </article>`).join("");
  ativarGestosCards();
}


window.editarHistorico = (i) => {
  const h = db.historico[i];
  if (!h) return;
  abrirModalOpcoes("Editar registro", escapeHtml(h.texto || ""), `
    <label class="option-input-card"><span class="material-symbols-rounded">edit_note</span><input id="input-editar-historico" value="${escapeHtml(h.texto || "")}" /></label>
    <button class="quick-action-btn primary" onclick="salvarEdicaoHistorico(${i})"><span class="material-symbols-rounded">save</span><strong>Salvar alteração</strong><small>Atualiza somente este registro do histórico.</small></button>`);
  setTimeout(() => document.getElementById("input-editar-historico")?.focus(), 80);
};
window.salvarEdicaoHistorico = (i) => {
  const h = db.historico[i];
  const novo = document.getElementById("input-editar-historico")?.value?.trim();
  if (!h || !novo) return toast("Informe um texto válido.", "alerta");
  const snapshot = clonarBanco();
  h.texto = novo;
  h.timestamp = new Date().toLocaleString("pt-BR");
  fecharModais();
  salvarComDesfazer("Registro do histórico atualizado. Você pode desfazer por 3s.", "ok", snapshot);
  renderHistorico();
};
window.duplicarHistorico = (i) => {
  const h = db.historico[i];
  if (!h) return;
  const snapshot = clonarBanco();
  db.historico.unshift({...h, texto: `${h.texto} (cópia)`, timestamp: new Date().toLocaleString("pt-BR")});
  salvarComDesfazer("Registro duplicado no histórico. Você pode desfazer por 3s.", "ok", snapshot);
  renderHistorico();
};
window.removerHistorico = (i) => {
  if (!db.historico[i]) return;
  const snapshot = clonarBanco();
  db.historico.splice(i, 1);
  salvarComDesfazer("Registro removido do histórico. Você pode desfazer por 3s.", "ok", snapshot);
  renderHistorico();
};
window.abrirDataDoHistorico = (i) => {
  const h = db.historico[i];
  if (!h?.data) return toast("Esse registro não possui data vinculada.", "alerta");
  const [dia, mes, ano] = h.data.split("/").map(Number);
  const chave = chaveData(ano, mes - 1, dia);
  anoAtual = ano; mesAtivo = mes - 1;
  fecharModais(); renderCalendario(); abrirCRUD(chave);
};

function acharEventoPorHistorico(i) {
  const h = db.historico[i];
  if (!h?.data) return null;
  const [dia, mes, ano] = h.data.split("/").map(Number);
  const chave = chaveData(ano, mes - 1, dia);
  const eventos = db.eventos[chave] || [];
  const idx = eventos.findIndex(ev => (ev.texto || "") === (h.texto || "") || (h.texto || "").includes(ev.texto || "__sem__"));
  return { chave, idx, evento: idx >= 0 ? eventos[idx] : null };
}
window.concluirViaHistorico = (i) => {
  const achado = acharEventoPorHistorico(i);
  if (!achado?.evento) return toast("Não encontrei um evento vinculado a esse registro.", "alerta");
  chaveAtiva = achado.chave;
  alternarFeito(achado.idx);
  renderHistorico();
};
window.arquivarViaHistorico = (i) => {
  const achado = acharEventoPorHistorico(i);
  if (!achado?.evento) return toast("Não encontrei um evento vinculado a esse registro.", "alerta");
  chaveAtiva = achado.chave;
  arquivarEvento(achado.idx);
  renderHistorico();
};
window.reabrirViaHistorico = (i) => {
  const achado = acharEventoPorHistorico(i);
  if (!achado?.evento) return toast("Não encontrei um evento vinculado a esse registro.", "alerta");
  const snapshot = clonarBanco();
  achado.evento.concluido = false;
  achado.evento.arquivado = false;
  achado.evento.excluido = false;
  registrarHistorico(achado.evento.texto, "reaberto", achado.chave);
  salvarComDesfazer("Evento reaberto pelo histórico. Você pode desfazer por 3s.", "ok", snapshot);
};
function abrirModalOpcoes(titulo, subtitulo, html) {
  document.getElementById("titulo-opcoes-card").textContent = titulo;
  document.getElementById("subtitulo-opcoes-card").innerHTML = subtitulo || "Escolha uma ação para continuar.";
  document.getElementById("grid-opcoes-card").innerHTML = html;
  document.getElementById("modal-opcoes-card").style.display = "grid";
}
window.abrirMenuEvento = (chave, i) => {
  const ev = (db.eventos[chave] || [])[i];
  if (!ev) return;
  const dataEvento = formatarDataLonga(chave, true, ev.hora);
  const estado = ev.excluido ? "Excluído recuperável" : ev.arquivado ? "Arquivado" : ev.concluido ? "Concluído" : "Pendente";
  abrirModalOpcoes("Evento da agenda", `<span class="option-summary"><b>${escapeHtml(ev.texto)}</b><small>${escapeHtml(dataEvento)} • ${estado} • Prioridade ${escapeHtml(ev.prioridade || "normal")}</small><em>Gestos: toque abre opções • toque duplo edita • arrastar para a direita conclui/reabre • arrastar para a esquerda arquiva/restaura.</em></span>`, `
    <button class="quick-action-btn" onclick="fecharModais(); abrirEventoParaEditar('${chave}', ${i})" ${ev.excluido ? "disabled" : ""}><span class="material-symbols-rounded">edit_square</span><strong>Editar tudo</strong><small>Alterar texto, data, hora e prioridade</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); abrirEventoParaAcao('${chave}', ${i}, '${ev.excluido ? "restaurar" : "feito"}')"><span class="material-symbols-rounded">task_alt</span><strong>${ev.excluido ? "Restaurar" : ev.concluido ? "Reabrir" : "Concluir"}</strong><small>Reativa, conclui ou reabre o evento</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); abrirEventoParaAcao('${chave}', ${i}, '${ev.excluido ? "restaurar" : "arquivar"}')"><span class="material-symbols-rounded">inventory_2</span><strong>${ev.excluido || ev.arquivado ? "Restaurar" : "Arquivar"}</strong><small>Organizar sem apagar definitivamente</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); abrirEventoParaAcao('${chave}', ${i}, 'duplicar')"><span class="material-symbols-rounded">content_copy</span><strong>Duplicar</strong><small>Criar uma cópia ativa deste evento</small></button>
    <button class="quick-action-btn danger" onclick="fecharModais(); abrirEventoParaAcao('${chave}', ${i}, '${ev.excluido ? "removerDefinitivo" : "remover"}')"><span class="material-symbols-rounded">delete_forever</span><strong>${ev.excluido ? "Excluir definitivo" : "Excluir"}</strong><small>${ev.excluido ? "Remove da lista recuperável" : "Move para excluídos recuperáveis"}</small></button>`);
};
window.abrirMenuHistorico = (i) => {
  const h = db.historico[i];
  if (!h) return;
  abrirModalOpcoes("Registro do histórico", `<span class="option-summary"><b>${escapeHtml(h.texto || "")}</b><small>${escapeHtml(h.data || "Sem data")} • ${escapeHtml(h.acao || "registro")} • ${escapeHtml(h.timestamp || "")}</small><em>Gestos: toque abre opções • toque duplo abre a data • arrastar para a direita abre a data • arrastar para a esquerda abre este painel.</em></span>`, `
    <button class="quick-action-btn" onclick="fecharModais(); editarHistorico(${i})"><span class="material-symbols-rounded">edit_note</span><strong>Editar registro</strong><small>Ajustar o texto do histórico</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); abrirDataDoHistorico(${i})"><span class="material-symbols-rounded">event</span><strong>Abrir data</strong><small>Ir para a agenda vinculada</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); concluirViaHistorico(${i})"><span class="material-symbols-rounded">task_alt</span><strong>Concluir</strong><small>Marca o evento vinculado</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); reabrirViaHistorico(${i})"><span class="material-symbols-rounded">restart_alt</span><strong>Reabrir</strong><small>Reativa o evento vinculado</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); arquivarViaHistorico(${i})"><span class="material-symbols-rounded">inventory_2</span><strong>Arquivar/Restaurar</strong><small>Alterna o arquivamento</small></button>
    <button class="quick-action-btn" onclick="fecharModais(); duplicarHistorico(${i})"><span class="material-symbols-rounded">content_copy</span><strong>Duplicar</strong><small>Copia o registro no histórico</small></button>
    <button class="quick-action-btn danger" onclick="fecharModais(); removerHistorico(${i})"><span class="material-symbols-rounded">delete</span><strong>Excluir</strong><small>Remove somente o registro</small></button>`);
};
let cardTap = { key: "", time: 0 };
window.cardClickHandler = (event, tipo, chave, i) => {
  if (event.target.closest("button, a, input, select")) return;
  const key = `${tipo}-${chave}-${i}`;
  const now = Date.now();
  if (cardTap.key === key && now - cardTap.time < 320) {
    if (tipo === "evento") abrirEventoParaEditar(chave, i);
    if (tipo === "historico") abrirDataDoHistorico(i);
    cardTap = { key: "", time: 0 };
    return;
  }
  cardTap = { key, time: now };
  setTimeout(() => {
    if (cardTap.key !== key) return;
    if (tipo === "evento") abrirMenuEvento(chave, i);
    if (tipo === "historico") abrirMenuHistorico(i);
    cardTap = { key: "", time: 0 };
  }, 230);
};
function executarGestoCard(card, dx, dy) {
  if (Math.abs(dx) <= 70 || Math.abs(dx) <= Math.abs(dy) * 1.3) return;
  const tipo = card.dataset.cardTipo;
  const chave = card.dataset.chave || "";
  const i = Number(card.dataset.index);
  if (tipo === "evento") {
    const ev = (db.eventos[chave] || [])[i];
    if (dx > 0) abrirEventoParaAcao(chave, i, ev?.excluido ? "restaurar" : "feito");
    else abrirEventoParaAcao(chave, i, ev?.excluido || ev?.arquivado ? "restaurar" : "arquivar");
  }
  if (tipo === "historico") dx > 0 ? abrirDataDoHistorico(i) : abrirMenuHistorico(i);
}
function ativarGestosCards() {
  document.querySelectorAll(".card-gestual:not([data-gesture-bound])").forEach(card => {
    card.dataset.gestureBound = "1";
    let sx = 0, sy = 0;
    card.addEventListener("touchstart", e => { const t=e.changedTouches[0]; sx=t.clientX; sy=t.clientY; }, {passive:true});
    card.addEventListener("touchend", e => { const t=e.changedTouches[0]; executarGestoCard(card, t.clientX-sx, t.clientY-sy); }, {passive:true});
    card.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button !== 0) return; sx=e.clientX; sy=e.clientY; });
    card.addEventListener("pointerup", e => { executarGestoCard(card, e.clientX-sx, e.clientY-sy); });
  });
}

document.getElementById("filtro-historico")?.addEventListener("input", renderHistorico);
document.getElementById("btn-limpar-historico")?.addEventListener("click", () => {
  if (!db.historico.length) {
    toast("Histórico já está vazio. Nada foi alterado.", "alerta", { duracao: 3000 });
    return;
  }
  abrirConfirmacaoBonita({
    titulo: "Limpar histórico",
    mensagem: "Esta ação limpará todos os registros visíveis do histórico e gravará um marco de limpeza na planilha. Os eventos do calendário permanecerão intactos, e os históricos antigos não voltarão na próxima sincronização.",
    icone: "delete_sweep",
    textoConfirmar: "Limpar histórico",
    perigo: true,
    aoConfirmar: () => {
      const snapshot = clonarBanco();
      db.historico = [];
      db.preferencias.historicoLimpoEm = new Date().toISOString();
      db.preferencias.configAtualizadoEm = new Date().toISOString();
      salvarComDesfazer("Histórico limpo.", "ok", snapshot);
      renderHistorico();
      renderStats();
    }
  });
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
  const snapshot = clonarBanco();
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
  } else if (acao === "arquivar") {
    eventos.forEach((ev) => {
      ev.processado = true;
      ev.arquivado = true;
      marcarEventoAtualizado(ev);
      registrarHistorico(ev.texto, "arquivado", chaveNotifAtiva);
    });
  } else {
    eventos.forEach((ev) => {
      ev.processado = true;
      ev.concluido = acao === "confirmar" ? true : ev.concluido;
      marcarEventoAtualizado(ev);
      registrarHistorico(ev.texto, acao, chaveNotifAtiva);
    });
  }
  fecharModais();
  salvarComDesfazer("Ação rápida aplicada. Você pode desfazer por 3s.", "ok", snapshot);
};


function abrirConfirmacaoBonita({ titulo, mensagem, icone = "help", textoConfirmar = "Confirmar", perigo = false, aoConfirmar }) {
  const modal = document.getElementById("modal-confirmacao-bonita");
  if (!modal) {
    if (typeof aoConfirmar === "function") aoConfirmar();
    return;
  }
  modal.querySelector("#confirmacao-icone").textContent = icone;
  modal.querySelector("#confirmacao-titulo").textContent = titulo || "Confirmar ação";
  modal.querySelector("#confirmacao-mensagem").textContent = mensagem || "Deseja continuar?";
  const btn = modal.querySelector("#confirmacao-confirmar");
  btn.textContent = textoConfirmar || "Confirmar";
  btn.classList.toggle("danger", Boolean(perigo));
  btn.onclick = () => {
    fecharModais();
    if (typeof aoConfirmar === "function") aoConfirmar();
  };
  modal.style.display = "grid";
}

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
document.getElementById("btn-historico")?.addEventListener("click", () => window.abrirHistorico());

function atualizarIconeTema() {
  const btn = document.getElementById("btn-tema");
  if (!btn) return;
  const icon = btn.querySelector(".material-symbols-rounded");
  if (icon) icon.textContent = document.body.classList.contains("tema-dark") ? "dark_mode" : "light_mode";
}

document.getElementById("btn-tema")?.addEventListener("click", () => {
  document.body.classList.toggle("tema-dark");
  db.preferencias.tema = document.body.classList.contains("tema-dark") ? "tema-dark" : "tema-light";
  salvar();
  atualizarIconeTema();
});

document.getElementById("btn-hoje").addEventListener("click", () => {
  anoAtual = hojeReal.getFullYear();
  mesAtivo = hojeReal.getMonth();
  renderCalendario();
  navegarPara("calendario");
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



function detectarNavegadorCliente() {
  const ua = navigator.userAgent || "";
  if (/Edg\//i.test(ua)) return "Microsoft Edge";
  if (/Firefox\//i.test(ua)) return "Mozilla Firefox";
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return "Google Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  return "Navegador";
}

function origemDispositivoCliente() {
  return {
    ipOrigem: "Navegador local",
    navegador: detectarNavegadorCliente(),
    userAgent: navigator.userAgent || ""
  };
}

let syncDebounceTimer = null;
function agendarSincronizacaoRapida() {
  if (!db?.preferencias?.appScriptUrl) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    if (!document.body.classList.contains("syncing")) sincronizarComPlanilha();
  }, 850);
}

function criarPacoteExportacao() {
  limparEventosComChavesInvalidas();
  const origemCliente = origemDispositivoCliente();
  const eventosFlat = todosEventosOrdenados().map((ev) => ({
    id: ev.id || "", data: formatarDataLonga(ev.chave), chave: ev.chave, hora: ev.hora || "", descricao: ev.texto || "",
    prioridade: ev.prioridade || "normal", status: ev.excluido ? "excluido" : ev.arquivado ? "arquivado" : ev.concluido ? "concluido" : "pendente",
    concluido: Boolean(ev.concluido), arquivado: Boolean(ev.arquivado), excluido: Boolean(ev.excluido), criadoEm: formatarDataIsoParaBR(ev.criadoEm), atualizadoEm: formatarDataIsoParaBR(ev.atualizadoEm || ev.criadoEm),
    ipOrigem: ev.ipOrigem || origemCliente.ipOrigem, navegador: ev.navegador || origemCliente.navegador, userAgent: ev.userAgent || origemCliente.userAgent
  }));
  const abasSugeridas = [...new Set(eventosFlat.map((e) => {
    const { ano, mes } = parseChave(e.chave);
    return `${String(mes + 1).padStart(2, "0")}/${ano}`;
  }))];
  return {
    schema: "calendario-pro-v31",
    exportedAt: new Date().toISOString(),
    exportedAtLabel: new Date().toLocaleString("pt-BR"),
    app: { nome: db.preferencias.calendarioNome || "Calendário", agendaNome: db.preferencias.agendaNome || "Agenda Pessoal", versao: "V31", storageKey: STORAGE_KEY },
    planilha: { nomeSugerido: "Calendário", abasSugeridas },
    resumo: {
      totalEventos: eventosFlat.length,
      ativos: eventosFlat.filter(e=>!["arquivado","excluido"].includes(e.status)).length,
      pendentes: eventosFlat.filter(e=>e.status==="pendente").length,
      concluidos: eventosFlat.filter(e=>e.status==="concluido").length,
      arquivados: eventosFlat.filter(e=>e.status==="arquivado").length,
      excluidos: eventosFlat.filter(e=>e.status==="excluido").length,
      historico: db.historico.length,
      datasEspeciaisAnoAtual: getDatasEspeciais(anoAtual),
    },
    preferencias: db.preferencias,
    tombstones: db.tombstones || {},
    eventos: db.eventos,
    eventosFlat,
    historico: db.historico,
  };
}

function validarUrlAppsScript(url) {
  const limpa = String(url || '').trim();
  if (!limpa) { toast('Informe a URL do App da Web do Apps Script.', 'alerta'); return false; }
  if (limpa.includes('/macros/library/')) { toast('Você colou a URL da Biblioteca. Use a URL do App da Web que termina com /exec.', 'erro'); return false; }
  if (!limpa.includes('/macros/s/') || !limpa.endsWith('/exec')) { toast('A URL precisa ser a do App da Web e terminar com /exec.', 'erro'); return false; }
  return true;
}

function normalizarTextoId(valor = "") {
  return String(valor || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseDataFlex(valor) {
  if (!valor) return 0;
  if (valor instanceof Date) return valor.getTime();
  const texto = String(valor).trim();
  const iso = Date.parse(texto);
  if (!Number.isNaN(iso)) return iso;
  const m = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0)).getTime();
  return 0;
}

function normalizarHoraPlanilha(valor) {
  if (!valor) return "";
  const texto = String(valor).trim();
  const match = texto.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (match) return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
  return texto;
}

function normalizarChavePlanilha(chave, dataLabel = "") {
  const texto = String(chave || "").trim();
  const direta = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (direta) {
    const chaveOk = `${Number(direta[1])}-${Number(direta[2])}-${Number(direta[3])}`;
    return chaveInternaValida(chaveOk) ? chaveOk : "";
  }

  const longa = String(dataLabel || "").trim().match(/^(\d{1,2})\s+de\s+([A-Za-zÀ-ÿ]+)\s+de\s+(\d{4})/i);
  if (longa) {
    const mesesBusca = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
    const mesIndex = mesesBusca.indexOf(longa[2].toLowerCase());
    if (mesIndex >= 0) return `${Number(longa[3])}-${mesIndex}-${Number(longa[1])}`;
  }

  if (texto.includes("T")) {
    const d = new Date(texto);
    if (!Number.isNaN(d.getTime())) {
      const chaveOk = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      return chaveInternaValida(chaveOk) ? chaveOk : "";
    }
  }

  return "";
}

function eventoFlatParaEvento(e = {}) {
  const status = String(e.status || "").toLowerCase();
  const id = e.id || `sheet-${e.chave || "sem-data"}-${normalizarTextoId(e.descricao || e.texto || "evento")}-${e.hora || ""}`;
  return {
    id,
    texto: e.descricao || e.texto || "Evento sem descrição",
    hora: normalizarHoraPlanilha(e.hora || ""),
    prioridade: e.prioridade || "normal",
    concluido: Boolean(e.concluido) || status === "concluido" || String(e.concluido || "").toLowerCase() === "sim",
    arquivado: Boolean(e.arquivado) || status === "arquivado" || String(e.arquivado || "").toLowerCase() === "sim",
    excluido: Boolean(e.excluido) || status === "excluido" || String(e.excluido || "").toLowerCase() === "sim",
    criadoEm: e.criadoEm || e.criado_em || e["Criado em"] || new Date().toISOString(),
    atualizadoEm: e.atualizadoEm || e.atualizado_em || e["Atualizado em"] || e.criadoEm || new Date().toISOString(),
    ipOrigem: e.ipOrigem || e["IP/Origem"] || e["Origem/IP"] || "",
    navegador: e.navegador || e["Navegador"] || "",
    userAgent: e.userAgent || e["User-Agent"] || "",
  };
}

function bancoAPartirDePacotePlanilha(payload = {}) {
  const banco = normalizarBanco({});
  const preferencias = payload.preferencias || {};
  banco.preferencias = { ...banco.preferencias, ...preferencias };
  banco.historico = Array.isArray(payload.historico) ? payload.historico : [];
  banco.tombstones = payload.tombstones && typeof payload.tombstones === "object" ? payload.tombstones : {};
  const flats = Array.isArray(payload.eventosFlat) ? payload.eventosFlat : [];
  flats.forEach((e) => {
    if (!e || !e.chave) return;
    const chaveNormalizada = normalizarChavePlanilha(e.chave, e.data);
    if (!chaveNormalizada || !chaveInternaValida(chaveNormalizada)) return;
    banco.eventos[chaveNormalizada] = banco.eventos[chaveNormalizada] || [];
    banco.eventos[chaveNormalizada].push(eventoFlatParaEvento({ ...e, chave: chaveNormalizada }));
  });
  return banco;
}

function chaveMergeEvento(chave, ev) {
  return ev.id || `${chave}|${normalizarTextoId(ev.texto)}|${ev.hora || ""}|${ev.criadoEm || ""}`;
}

function pesoStatusEvento(ev) {
  if (!ev) return 0;
  if (ev.excluido) return 4;
  if (ev.arquivado) return 3;
  if (ev.concluido) return 2;
  return 1;
}

function escolherEventoMaisAtual(local, remoto) {
  const tl = Math.max(parseDataFlex(local?.atualizadoEm), parseDataFlex(local?.criadoEm));
  const tr = Math.max(parseDataFlex(remoto?.atualizadoEm), parseDataFlex(remoto?.criadoEm));
  if (tr > tl) return remoto;
  if (tl > tr) return local;
  // Em empate ou falta de data confiável, preserva a ação mais protetiva.
  // Isso evita que um item arquivado/excluído volte como pendente após sincronizar.
  return pesoStatusEvento(remoto) > pesoStatusEvento(local) ? remoto : local;
}


function mesclarPreferenciasComTimestamp(localPrefs = {}, remotoPrefs = {}) {
  const local = { ...localPrefs };
  const remoto = { ...remotoPrefs };
  const localT = parseDataFlex(local.configAtualizadoEm || local.ultimaSincronizacao || "");
  const remotoT = parseDataFlex(remoto.configAtualizadoEm || remoto.ultimaSincronizacao || "");
  const base = remotoT > localT ? { ...local, ...remoto } : { ...remoto, ...local };
  // A URL do Web App é uma configuração local do navegador. Nunca deve ser apagada por uma planilha vazia.
  base.appScriptUrl = local.appScriptUrl || remoto.appScriptUrl || "";
  // A limpeza de histórico precisa sempre usar o marco mais recente para impedir que registros antigos voltem.
  const hLocal = parseDataFlex(local.historicoLimpoEm || "");
  const hRemoto = parseDataFlex(remoto.historicoLimpoEm || "");
  base.historicoLimpoEm = hLocal >= hRemoto ? (local.historicoLimpoEm || "") : (remoto.historicoLimpoEm || "");
  base.configAtualizadoEm = localT >= remotoT ? (local.configAtualizadoEm || base.configAtualizadoEm || "") : (remoto.configAtualizadoEm || base.configAtualizadoEm || "");
  return base;
}

function mesclarBancoRemoto(remoto) {
  const localAtual = normalizarBanco(db);
  const merged = normalizarBanco({
    eventos: {},
    historico: [],
    tombstones: { ...(remoto.tombstones || {}), ...(localAtual.tombstones || {}) },
    preferencias: mesclarPreferenciasComTimestamp(localAtual.preferencias, remoto.preferencias || {}),
  });
  const hLocal = parseDataFlex(localAtual.preferencias.historicoLimpoEm);
  const hRemoto = parseDataFlex((remoto.preferencias || {}).historicoLimpoEm);
  const mapa = new Map();
  [remoto.eventos || {}, localAtual.eventos || {}].forEach((grupo) => {
    Object.entries(grupo).forEach(([chave, lista]) => {
      (lista || []).forEach((ev) => {
        const idBase = chaveMergeEvento(chave, ev);
        const key = String(idBase || `${chave}|${normalizarTextoId(ev.texto)}|${ev.hora || ""}`);
        const candidato = { ...ev, chave };
        const atual = mapa.get(key);
        mapa.set(key, atual ? escolherEventoMaisAtual(atual, candidato) : candidato);
      });
    });
  });
  [...mapa.values()].forEach((ev) => {
    const chave = ev.chave;
    const limpo = { ...ev };
    delete limpo.chave;
    delete limpo.index;
    const id = limpo.id || `${chave}|${normalizarTextoId(limpo.texto)}|${limpo.hora || ""}|${limpo.criadoEm || ""}`;
    const ts = merged.tombstones?.[id];
    if (ts && parseDataFlex(ts.atualizadoEm || ts.removidoEm) >= parseDataFlex(limpo.atualizadoEm || limpo.criadoEm)) return;
    merged.eventos[chave] = merged.eventos[chave] || [];
    merged.eventos[chave].push(limpo);
  });
  Object.keys(merged.eventos).forEach((chave) => {
    merged.eventos[chave].sort((a,b)=> String(a.hora || "").localeCompare(String(b.hora || "")) || normalizarTextoId(a.texto).localeCompare(normalizarTextoId(b.texto)));
  });
  const histMap = new Map();
  [...(remoto.historico || []), ...(localAtual.historico || [])].forEach((h) => {
    const key = `${h.texto || ""}|${h.acao || ""}|${h.data || ""}|${h.timestamp || ""}`;
    if (!histMap.has(key)) histMap.set(key, h);
  });
  const corteHistorico = parseDataFlex(merged.preferencias.historicoLimpoEm);
  merged.historico = [...histMap.values()]
    .filter((h) => !corteHistorico || parseDataFlex(h.timestamp) > corteHistorico)
    .sort((a,b)=>parseDataFlex(b.timestamp)-parseDataFlex(a.timestamp)).slice(0, 1000);
  aplicarTombstonesAoBanco(merged);
  db = merged;
}

async function buscarDadosDaPlanilha(url) {
  const separador = url.includes("?") ? "&" : "?";
  const resposta = await fetch(`${url}${separador}action=readCalendar&t=${Date.now()}`, { method: "GET", mode: "cors", cache: "no-store" });
  const texto = await resposta.text();
  let json = {};
  try { json = JSON.parse(texto); } catch { json = { ok: resposta.ok, message: texto }; }
  if (!resposta.ok || json.ok === false) throw new Error(json.message || "Não consegui ler a planilha");
  return json.payload || json.data || {};
}

async function enviarDadosParaPlanilha(url) {
  const resposta = await fetch(url, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "syncCalendar", payload: criarPacoteExportacao() }),
  });
  const texto = await resposta.text();
  let json = {};
  try { json = JSON.parse(texto); } catch { json = { ok: resposta.ok, message: texto }; }
  if (!resposta.ok || json.ok === false) throw new Error(json.message || "Falha ao gravar na planilha");
  return json;
}


function setSincronizando(ativo) {
  document.body.classList.toggle("syncing", Boolean(ativo));
  const btn = document.getElementById("btn-sync-top");
  if (btn) {
    btn.classList.toggle("girando", Boolean(ativo));
    btn.setAttribute("aria-busy", ativo ? "true" : "false");
  }
}

function abrirUrlObrigatoria() {
  abrirCentralBackup();
  toast("Cole a URL do App da Web para sincronizar com a planilha.", "alerta");
  setTimeout(() => {
    const campo = document.getElementById("input-appscript-url");
    if (campo) {
      campo.scrollIntoView({ behavior: "smooth", block: "center" });
      campo.focus();
    }
  }, 140);
}

async function sincronizarComPlanilha() {
  const url = db.preferencias.appScriptUrl;
  if (!url) {
    abrirUrlObrigatoria();
    return;
  }
  if (!validarUrlAppsScript(url)) {
    abrirCentralBackup();
    setTimeout(() => document.getElementById("input-appscript-url")?.focus(), 120);
    return;
  }
  setSincronizando(true);
  try {
    limparEventosComChavesInvalidas();
    const remoto = await buscarDadosDaPlanilha(url);
    if (remoto && (Array.isArray(remoto.eventosFlat) || remoto.eventos || remoto.preferencias || remoto.historico || remoto.tombstones)) {
      mesclarBancoRemoto(bancoAPartirDePacotePlanilha(remoto));
      salvar();
      renderTudo();
    }
    const resultado = await enviarDadosParaPlanilha(url);
    const payloadRetorno = resultado.payload || resultado.data;
    if (payloadRetorno && (Array.isArray(payloadRetorno.eventosFlat) || payloadRetorno.eventos || payloadRetorno.preferencias || payloadRetorno.historico || payloadRetorno.tombstones)) {
      mesclarBancoRemoto(bancoAPartirDePacotePlanilha(payloadRetorno));
    }
    db.preferencias.ultimaSincronizacao = new Date().toISOString();
    salvar();
    renderTudo();
    toast(resultado.message || "Sincronização concluída: planilha e navegador atualizados.", "ok");
  } catch (err) {
    toast(`Não consegui sincronizar: ${err.message}`, "erro");
  } finally {
    setSincronizando(false);
  }
}

function preencherCamposBackup() {
  document.getElementById("input-appscript-url").value = db.preferencias.appScriptUrl || "";
  document.getElementById("select-pin-tempo").value = String(db.preferencias.pinTimeoutMinutos || 60);
  document.getElementById("select-sync-tempo").value = String(db.preferencias.syncIntervalMinutos ?? 60);
  document.getElementById("input-agenda-nome").value = db.preferencias.agendaNome || "Agenda Pessoal";
  document.getElementById("input-nome-calendario").value = db.preferencias.calendarioNome || "Calendário";
}
function abrirCentralBackup() {
  fecharModais();
  navegarPara("backup");
  preencherCamposBackup();
  setTimeout(() => document.getElementById("input-appscript-url")?.focus(), 80);
}
document.getElementById("btn-backup")?.addEventListener("click", abrirCentralBackup);
document.getElementById("btn-backup-page")?.addEventListener("click", abrirCentralBackup);

document.getElementById("btn-exportar-json").addEventListener("click", () => {
  const pacote = criarPacoteExportacao();
  const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-completo-calendario-${anoAtual}-${String(mesAtivo + 1).padStart(2, "0")}-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("Backup completo exportado em JSON robusto.", "ok");
});


document.getElementById("btn-salvar-appscript")?.addEventListener("click", () => {
  const url = document.getElementById("input-appscript-url").value.trim();
  if (!validarUrlAppsScript(url)) return;
  const snapshot = clonarBanco();
  db.preferencias.appScriptUrl = url;
  salvarComDesfazer("URL do Apps Script salva.", "ok", snapshot);
  configurarSincronizacaoAutomatica();
});
document.getElementById("btn-sincronizar-planilha")?.addEventListener("click", sincronizarComPlanilha);
document.getElementById("btn-salvar-pin")?.addEventListener("click", () => {
  const pin = document.getElementById("input-pin").value.trim();
  if (pin && pin.length < 4) return toast("Informe um PIN com pelo menos 4 dígitos.", "alerta");
  const snapshot = clonarBanco();
  if (pin) {
    db.preferencias.pin = pin;
    localStorage.removeItem(`${STORAGE_KEY}-pin-ok`);
  }
  db.preferencias.pinTimeoutMinutos = Number(document.getElementById("select-pin-tempo").value || 60);
  db.preferencias.syncIntervalMinutos = Number(document.getElementById("select-sync-tempo").value || 0);
  db.preferencias.agendaNome = document.getElementById("input-agenda-nome").value.trim() || "Agenda Pessoal";
  db.preferencias.calendarioNome = document.getElementById("input-nome-calendario").value.trim() || "Calendário";
  db.preferencias.configAtualizadoEm = new Date().toISOString();
  salvarComDesfazer(pin ? "PIN e configurações salvos." : "Configurações salvas.", "ok", snapshot);
  document.getElementById("input-pin").value = "";
  atualizarMarcaAgenda();
  configurarSincronizacaoAutomatica();
  if (db.preferencias.appScriptUrl) sincronizarComPlanilha();
});
document.getElementById("btn-remover-pin")?.addEventListener("click", () => {
  const snapshot = clonarBanco();
  db.preferencias.pin = "";
  db.preferencias.configAtualizadoEm = new Date().toISOString();
  localStorage.removeItem(`${STORAGE_KEY}-pin-ok`);
  salvarComDesfazer("PIN removido.", "ok", snapshot);
  configurarSincronizacaoAutomatica();
  if (db.preferencias.appScriptUrl) sincronizarComPlanilha();
});

document.getElementById("input-importar").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const snapshot = clonarBanco();
  try {
    const data = JSON.parse(await file.text());
    db = normalizarBanco(data.eventos ? data : (data.payload || data.data || data));
    salvar();
    document.body.className = db.preferencias.tema || "tema-dark";
    atualizarIconeTema();
    fecharModais();
    renderTudo();
    toast("Backup importado.", "ok", { duracao: 3000, desfazer: () => restaurarBanco(snapshot) });
  } catch {
    toast("Arquivo inválido. Selecione um JSON exportado pelo calendário.", "erro");
  } finally {
    event.target.value = "";
  }
});



function preencherSelectSons() {
  ["alarm-sound", "timer-sound"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.loaded === "1") return;
    el.innerHTML = CLOCK_SOUNDS.map((s) => `<option value="${s.id}">${escapeHtml(s.nome)}</option>`).join("");
    el.dataset.loaded = "1";
  });
}

function getSoundById(id) {
  return CLOCK_SOUNDS.find((s) => s.id === id) || CLOCK_SOUNDS[0];
}

function playSelectedSound(id, repeat = false) {
  stopAlarmSound();
  const sound = getSoundById(id);
  try {
    const audio = new Audio(sound.src);
    audio.loop = Boolean(repeat);
    audio.volume = 0.75;
    audio.play().catch(() => tocarBeepFallback(repeat));
    if (repeat) alarmAudioLoop = audio;
    return audio;
  } catch {
    tocarBeepFallback(repeat);
  }
}

function tocarBeepFallback(repeat = false) {
  const tocar = () => {
    const ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.001, ctxAudio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctxAudio.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + 0.55);
    osc.connect(gain).connect(ctxAudio.destination);
    osc.start();
    osc.stop(ctxAudio.currentTime + 0.6);
  };
  tocar();
  if (repeat) alarmAudioLoop = { pause(){ clearInterval(this._id); }, _id: setInterval(tocar, 1200) };
}

function stopAlarmSound() {
  if (alarmAudioLoop) {
    try { alarmAudioLoop.pause(); alarmAudioLoop.currentTime = 0; } catch {}
    alarmAudioLoop = null;
  }
}

function formatDuration(ms, withCent = false) {
  const total = Math.max(0, Math.floor(ms));
  const h = Math.floor(total / 3600000);
  const m = Math.floor((total % 3600000) / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const c = Math.floor((total % 1000) / 10);
  const base = `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  return withCent ? `${base}.${String(c).padStart(2,"0")}` : base;
}


function ativarClockMode(mode = "alarm") {
  clockModeAtivo = ["alarm", "timer", "stopwatch"].includes(mode) ? mode : "alarm";
  document.querySelectorAll(".clock-mode-btn").forEach((btn) => {
    const ativo = btn.dataset.clockMode === clockModeAtivo;
    btn.classList.toggle("active", ativo);
    btn.setAttribute("aria-selected", ativo ? "true" : "false");
  });
  document.querySelectorAll(".clock-panel").forEach((panel) => {
    panel.hidden = panel.dataset.clockPanel !== clockModeAtivo;
  });
}

function bindClockModeToggle() {
  document.querySelectorAll(".clock-mode-btn").forEach((btn) => {
    if (btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => ativarClockMode(btn.dataset.clockMode));
  });
}

function renderRelogioPage() {
  preencherSelectSons();
  const alarmDate = document.getElementById("alarm-date");
  if (alarmDate && !alarmDate.value) {
    const agora = new Date();
    alarmDate.value = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
  }
  ativarClockMode(clockModeAtivo);
  atualizarClockNow();
  clearInterval(clockPageTimer);
  clockPageTimer = setInterval(atualizarClockNow, 1000);
  atualizarTimerDisplay();
  atualizarStopwatchDisplay();
  atualizarAlarmStatus();
}

function atualizarClockNow() {
  const now = new Date();
  const time = document.getElementById("clock-current-time");
  const date = document.getElementById("clock-current-date");
  if (time) time.textContent = now.toLocaleTimeString("pt-BR", { hour12:false });
  if (date) date.textContent = now.toLocaleDateString("pt-BR", { weekday:"long", day:"2-digit", month:"long", year:"numeric" });
}

function getAlarmes() {
  db.preferencias.alarmes = Array.isArray(db.preferencias.alarmes) ? db.preferencias.alarmes : [];
  return db.preferencias.alarmes;
}

function formatarDataInputParaTexto(valor) {
  if (!valor) return "todos os dias";
  const [a, m, d] = valor.split("-").map(Number);
  if (!a || !m || !d) return "data específica";
  return `${String(d).padStart(2,"0")}/${String(m).padStart(2,"0")}/${a}`;
}

function atualizarAlarmStatus() {
  const status = document.getElementById("alarm-status");
  const lista = document.getElementById("alarm-list");
  const alarmes = getAlarmes().filter((a) => a.ativo);
  if (status) {
    status.textContent = alarmes.length ? `${alarmes.length} despertador(es) ativo(s).` : "Nenhum despertador habilitado.";
    status.className = alarmes.length ? "clock-status active" : "clock-status";
  }
  if (!lista) return;
  if (!getAlarmes().length) {
    lista.innerHTML = `<div class="empty-state mini"><span class="material-symbols-rounded">alarm_off</span><strong>Nenhum despertador cadastrado.</strong><small>Crie vários alarmes e, se quiser, vincule a uma data específica.</small></div>`;
    return;
  }
  lista.innerHTML = getAlarmes().map((a) => {
    const som = getSoundById(a.sound)?.nome || "Som";
    return `<article class="alarm-item-card ${a.ativo ? "ativo" : "inativo"}">
      <div class="alarm-time-col"><strong>${escapeHtml(a.time)}</strong><small>${a.date ? formatarDataInputParaTexto(a.date) : "Todos os dias"}</small></div>
      <div class="alarm-info-col"><b>${escapeHtml(a.title || "Despertador")}</b><span>${escapeHtml(som)} • ${a.repeat ? "repete até parar" : "toca uma vez"}</span></div>
      <div class="alarm-item-actions">
        <button type="button" title="${a.ativo ? "Desativar" : "Ativar"}" onclick="alternarAlarme('${a.id}')"><span class="material-symbols-rounded">${a.ativo ? "toggle_on" : "toggle_off"}</span></button>
        <button type="button" title="Excluir" onclick="removerAlarme('${a.id}')"><span class="material-symbols-rounded">delete</span></button>
      </div>
    </article>`;
  }).join("");
}

function enableAlarm() {
  const time = document.getElementById("alarm-time")?.value;
  if (!time) return toast("Escolha um horário para adicionar o despertador.", "alerta");
  const alarmes = getAlarmes();
  const alarm = {
    id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()),
    time,
    date: document.getElementById("alarm-date")?.value || "",
    title: document.getElementById("alarm-title")?.value.trim() || "Despertador",
    sound: document.getElementById("alarm-sound")?.value || CLOCK_SOUNDS[0].id,
    repeat: Boolean(document.getElementById("alarm-repeat")?.checked),
    ativo: true,
    firedKey: "",
    criadoEm: new Date().toISOString(),
  };
  alarmes.push(alarm);
  db.preferencias.configAtualizadoEm = new Date().toISOString();
  salvar();
  iniciarAlarmesGlobais();
  atualizarAlarmStatus();
  toast("Despertador adicionado e habilitado.", "ok");
}

window.alternarAlarme = (id) => {
  const alarm = getAlarmes().find((a) => a.id === id);
  if (!alarm) return;
  alarm.ativo = !alarm.ativo;
  alarm.firedKey = "";
  db.preferencias.configAtualizadoEm = new Date().toISOString();
  salvar();
  iniciarAlarmesGlobais();
  atualizarAlarmStatus();
  toast(alarm.ativo ? "Despertador ativado." : "Despertador desativado.", "ok");
};

window.removerAlarme = (id) => {
  const snapshot = clonarBanco();
  db.preferencias.alarmes = getAlarmes().filter((a) => a.id !== id);
  db.preferencias.configAtualizadoEm = new Date().toISOString();
  salvarComDesfazer("Despertador removido.", "ok", snapshot);
  iniciarAlarmesGlobais();
  atualizarAlarmStatus();
};

function iniciarAlarmesGlobais() {
  clearInterval(alarmCheckTimer);
  alarmCheckTimer = setInterval(checkAlarm, 1000);
}

function checkAlarm() {
  const alarmes = getAlarmes().filter((a) => a.ativo);
  if (!alarmes.length) return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  const todayIso = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  for (const alarm of alarmes) {
    if (alarm.date && alarm.date !== todayIso) continue;
    const key = `${todayIso}-${hhmm}-${alarm.id}`;
    if (hhmm === alarm.time && alarm.firedKey !== key) {
      alarm.firedKey = key;
      ringingAlarm = alarm;
      salvar();
      playSelectedSound(alarm.sound, alarm.repeat);
      mostrarAlertaAlarme(alarm);
      break;
    }
  }
}

function mostrarAlertaAlarme(alarm) {
  const modal = document.getElementById("modal-alarm-ringing");
  if (!modal) {
    toast(`Despertador: ${alarm.title}`, "ok", { duracao: 3000 });
    return;
  }
  document.getElementById("ringing-title").textContent = alarm.title || "Despertador";
  document.getElementById("ringing-time").textContent = `${alarm.time} • ${alarm.date ? formatarDataInputParaTexto(alarm.date) : "Hoje"}`;
  modal.style.display = "grid";
}

function pararAlarmeTocando() {
  stopAlarmSound();
  const modal = document.getElementById("modal-alarm-ringing");
  if (modal) modal.style.display = "none";
  toast("Alarme parado.", "ok");
}

function sonecaAlarme(minutos) {
  if (!ringingAlarm) return pararAlarmeTocando();
  stopAlarmSound();
  const now = new Date(Date.now() + Number(minutos) * 60000);
  const novo = { ...ringingAlarm, id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()), time: `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`, date: `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`, title: `${ringingAlarm.title || "Despertador"} • soneca`, firedKey: "", ativo: true };
  getAlarmes().push(novo);
  salvar();
  const modal = document.getElementById("modal-alarm-ringing");
  if (modal) modal.style.display = "none";
  atualizarAlarmStatus();
  toast(`Soneca ativada por ${minutos} minutos.`, "ok");
}

function stopAlarm() {
  stopAlarmSound();
  ringingAlarm = null;
  atualizarAlarmStatus();
  toast("Som parado.", "ok");
}

function getTimerInputMs() {
  const h = Number(document.getElementById("timer-hours")?.value || 0);
  const m = Number(document.getElementById("timer-minutes")?.value || 0);
  const s = Number(document.getElementById("timer-seconds")?.value || 0);
  return Math.max(0, ((h * 3600) + (m * 60) + s) * 1000);
}

function atualizarTimerDisplay() {
  const el = document.getElementById("timer-display");
  if (el) el.textContent = formatDuration(timerRemainingMs || getTimerInputMs());
}

function startTimer() {
  if (!timerRemainingMs) timerRemainingMs = getTimerInputMs();
  if (!timerRemainingMs) return toast("Defina um tempo para iniciar o temporizador.", "alerta");
  const endAt = Date.now() + timerRemainingMs;
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timerRemainingMs = Math.max(0, endAt - Date.now());
    atualizarTimerDisplay();
    if (timerRemainingMs <= 0) {
      clearInterval(timerInterval);
      const title = document.getElementById("timer-title")?.value.trim() || "Temporizador finalizado";
      playSelectedSound(document.getElementById("timer-sound")?.value || CLOCK_SOUNDS[1].id, Boolean(document.getElementById("timer-repeat")?.checked));
      document.getElementById("timer-status").textContent = `${title}: tempo encerrado.`;
      ringingAlarm = { title, time: "Temporizador", sound: document.getElementById("timer-sound")?.value || CLOCK_SOUNDS[1].id, repeat: Boolean(document.getElementById("timer-repeat")?.checked) };
      mostrarAlertaAlarme(ringingAlarm);
    }
  }, 250);
  document.getElementById("timer-status").textContent = "Temporizador em execução.";
}

function pauseTimer() {
  clearInterval(timerInterval);
  document.getElementById("timer-status").textContent = "Temporizador pausado.";
}

function resetTimer() {
  clearInterval(timerInterval);
  stopAlarmSound();
  timerRemainingMs = 0;
  atualizarTimerDisplay();
  document.getElementById("timer-status").textContent = "Temporizador redefinido.";
}

function atualizarStopwatchDisplay() {
  const el = document.getElementById("stopwatch-display");
  const elapsed = stopwatchRunning ? stopwatchElapsed + (Date.now() - stopwatchStart) : stopwatchElapsed;
  if (el) el.textContent = formatDuration(elapsed, true);
}

function startStopwatch() {
  const btn = document.getElementById("btn-stopwatch-start");
  if (!stopwatchRunning) {
    stopwatchRunning = true;
    stopwatchStart = Date.now();
    clearInterval(stopwatchInterval);
    stopwatchInterval = setInterval(atualizarStopwatchDisplay, 40);
    if (btn) btn.innerHTML = `<span class="material-symbols-rounded">pause</span>Pausar`;
  } else {
    stopwatchElapsed += Date.now() - stopwatchStart;
    stopwatchRunning = false;
    clearInterval(stopwatchInterval);
    if (btn) btn.innerHTML = `<span class="material-symbols-rounded">play_arrow</span>Continuar`;
  }
  atualizarStopwatchDisplay();
}

function addStopwatchLap() {
  const elapsed = stopwatchRunning ? stopwatchElapsed + (Date.now() - stopwatchStart) : stopwatchElapsed;
  if (!elapsed) return toast("Inicie o cronômetro antes de registrar uma volta.", "alerta");
  stopwatchLaps.unshift({ tempo: formatDuration(elapsed, true), quando: new Date().toLocaleTimeString("pt-BR") });
  renderStopwatchLaps();
}

function renderStopwatchLaps() {
  const box = document.getElementById("stopwatch-laps");
  if (!box) return;
  if (!stopwatchLaps.length) {
    box.innerHTML = `<div class="empty-state mini"><span class="material-symbols-rounded">timer_off</span><strong>Nenhuma volta registrada.</strong><small>Use o botão Volta enquanto o cronômetro estiver ativo.</small></div>`;
    return;
  }
  box.innerHTML = stopwatchLaps.map((lap, i) => `<article class="lap-card"><strong>#${stopwatchLaps.length - i}</strong><span>${escapeHtml(lap.tempo)}</span><small>${escapeHtml(lap.quando)}</small></article>`).join("");
}

function resetStopwatch() {
  stopwatchRunning = false;
  stopwatchElapsed = 0;
  stopwatchLaps = [];
  clearInterval(stopwatchInterval);
  const btn = document.getElementById("btn-stopwatch-start");
  if (btn) btn.innerHTML = `<span class="material-symbols-rounded">play_arrow</span>Iniciar`;
  atualizarStopwatchDisplay();
  renderStopwatchLaps();
}

function bindClockControls() {
  document.getElementById("btn-alarm-enable")?.addEventListener("click", enableAlarm);
  document.getElementById("btn-alarm-test")?.addEventListener("click", () => playSelectedSound(document.getElementById("alarm-sound")?.value || CLOCK_SOUNDS[0].id, false));
  document.getElementById("btn-alarm-stop")?.addEventListener("click", stopAlarm);
  document.getElementById("btn-alarm-ringing-stop")?.addEventListener("click", pararAlarmeTocando);
  document.querySelectorAll("[data-snooze]").forEach((btn) => { if (btn.dataset.bound !== "1") { btn.dataset.bound = "1"; btn.addEventListener("click", () => sonecaAlarme(Number(btn.dataset.snooze || 5))); } });
  document.getElementById("btn-timer-start")?.addEventListener("click", startTimer);
  document.getElementById("btn-timer-pause")?.addEventListener("click", pauseTimer);
  document.getElementById("btn-timer-reset")?.addEventListener("click", resetTimer);
  document.getElementById("btn-stopwatch-start")?.addEventListener("click", startStopwatch);
  document.getElementById("btn-stopwatch-lap")?.addEventListener("click", addStopwatchLap);
  document.getElementById("btn-stopwatch-reset")?.addEventListener("click", resetStopwatch);
  ["timer-hours", "timer-minutes", "timer-seconds"].forEach((id) => document.getElementById(id)?.addEventListener("input", () => { if (!timerInterval) { timerRemainingMs = 0; atualizarTimerDisplay(); } }));
}

function configurarSincronizacaoAutomatica() {
  clearInterval(syncAutomaticoTimer);
  const minutos = Number(db.preferencias.syncIntervalMinutos ?? 60);
  if (!minutos || minutos <= 0 || !db.preferencias.appScriptUrl) return;
  syncAutomaticoTimer = setInterval(() => {
    if (document.visibilityState === "visible") sincronizarComPlanilha();
  }, minutos * 60 * 1000);
}

document.getElementById("btn-sync-top")?.addEventListener("click", sincronizarComPlanilha);
document.getElementById("btn-configuracoes")?.addEventListener("click", () => {
  document.getElementById("modal-configuracoes").style.display = "grid";
});
document.getElementById("btn-guia-planilha")?.addEventListener("click", () => navegarPara("guia"));
document.getElementById("btn-ir-guia-planilha-backup")?.addEventListener("click", () => navegarPara("guia"));
document.getElementById("btn-ir-backup-colar-url")?.addEventListener("click", abrirCentralBackup);
document.getElementById("btn-focar-url-guia")?.addEventListener("click", abrirCentralBackup);
document.getElementById("btn-copiar-gs-step")?.addEventListener("click", async () => {
  await carregarPreviewGs();
  const texto = document.getElementById("preview-gs")?.value || "";
  if (!texto || texto.startsWith("Abra ou baixe")) return toast("Abra o preview do Apps Script antes de copiar.", "alerta");
  navigator.clipboard?.writeText(texto);
  toast("Conteúdo do Apps Script copiado.", "ok");
});

document.getElementById("toggle-feriados-mes")?.addEventListener("change", (event) => {
  db.preferencias.mostrarDatasMesEventos = event.target.checked;
  salvar();
  renderDatasEspeciaisMesEventos();
});
document.getElementById("form-evento-rapido")?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!chaveAcoesDia) return;
  const input = document.getElementById("entrada-evento-rapido");
  const texto = input.value.trim();
  if (!texto) return toast("Digite o lembrete rápido antes de salvar.", "alerta");
  if (!db.eventos[chaveAcoesDia]) db.eventos[chaveAcoesDia] = [];
  const snapshot = clonarBanco();
  db.eventos[chaveAcoesDia].push({
    id: crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()),
    texto,
    hora: "",
    prioridade: "normal",
    concluido: false,
    processado: false,
    arquivado: false,
    excluido: false,
    criadoEm: new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
  });
  registrarHistorico(texto, "criado", chaveAcoesDia);
  input.value = "";
  abrirAcoesDia(chaveAcoesDia);
  salvarComDesfazer("Evento rápido adicionado.", "ok", snapshot);
});

async function carregarPreviewGs() {
  const area = document.getElementById("preview-gs");
  if (!area || area.dataset.loaded) return;
  try {
    const resp = await fetch("assets/apps-script/apps_script_calendario.gs");
    if (!resp.ok) throw new Error("Não foi possível carregar o arquivo .gs");
    area.value = await resp.text();
    area.dataset.loaded = "1";
  } catch {
    area.value = "O arquivo apps_script_calendario.gs está incluído no pacote. Abra-o pela pasta do projeto ou baixe pelo botão acima.";
  }
}
document.getElementById("btn-copiar-gs")?.addEventListener("click", async () => {
  await carregarPreviewGs();
  const area = document.getElementById("preview-gs");
  try { await navigator.clipboard.writeText(area.value); toast("Conteúdo do Apps Script copiado.", "ok"); }
  catch { area.select(); toast("Selecione e copie o conteúdo do campo.", "alerta"); }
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

document.getElementById("btn-validar-pin")?.addEventListener("click", confirmarPinAcesso);
document.getElementById("input-pin-acesso")?.addEventListener("keydown", (e) => { if (e.key === "Enter") confirmarPinAcesso(); });

document.body.className = db.preferencias.tema || "tema-dark";
atualizarIconeTema();
atualizarMarcaAgenda();
configurarSincronizacaoAutomatica();
iniciarAlarmesGlobais();
bindClockControls();
bindClockModeToggle();
iniciarRotas();
renderCalendario();
animate();

setTimeout(() => {
  if (!validarGatePin()) return;
  abrirPaginaInicialDoDia(false);
}, 900);
