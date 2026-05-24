# Calendário 2026 Pro • V32

Versão baseada na V29, com ajustes finais de layout do calendário, organização do relógio e sons naturais mais suaves.

## Melhorias da V32

- Calendário menos alto no desktop, com cards de dias mais compactos.
- No desktop e no mobile, a visualização inicial volta a ser de 1 mês, mantendo o toggle de 2 meses disponível para alternar manualmente.
- Central de relógio com toggle triplo mais responsivo e sem sobreposição em telas menores.
- Cards de Despertador, Temporizador e Cronômetro reorganizados: horário/data lado a lado, som/repetição lado a lado, alarmes em colunas no desktop e responsivos no mobile.
- Campo “Data específica” do despertador vem preenchido com a data atual por padrão.
- Toggles visuais substituem checkboxes simples nos recursos de repetição.
- Botões no mobile ficam mais compactos, com uso prioritário de ícones quando necessário.
- Sons naturais recriados de forma mais suave: chuva, riacho, pássaros, vento e sino distante.

## Estrutura

- `index.html`: estrutura principal.
- `assets/css/style.css`: estilos e responsividade.
- `assets/js/app.js`: lógica do calendário, sincronização, alarmes, timer e cronômetro.
- `assets/data/feriados.js`: feriados e datas comemorativas.
- `assets/sounds/`: sons utilizados nos alarmes e temporizador.
- `assets/apps-script/apps_script_calendario.gs`: Apps Script para sincronização com Google Sheets.
- `apps_script_calendario.gs`: cópia do Apps Script na raiz para facilitar o acesso.

## Como executar

Abra o `index.html` em um navegador moderno ou publique a pasta em GitHub Pages/Cloudflare Pages.

## Ajustes pontuais da V32

- Botão de sincronização gira no sentido correto das setas.
- Botão do despertador reduzido para “Habilitar”.
- Campos de data e hora receberam visual mais próximo de widgets Material/Flutter.
- Sons naturais foram recriados em WAV com transições mais suaves.


## V32 – correção de edição da Agenda do Dia
- Corrigida a edição de eventos na Agenda do Dia para atualizar texto, data, hora, prioridade e status imediatamente na interface.
- Ao mover um evento para outra data, o mesmo ID é mantido, evitando duplicação ou retorno da data antiga após sincronizar.
- Sincronização em duas vias ajustada para mesclar eventos pelo ID, preservando a versão mais recente entre navegadores e planilha.
- Apps Script atualizado para V32.
