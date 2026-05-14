# Calendário 2026 Pro • V06

Versão melhorada do calendário interativo em HTML, CSS e JavaScript puro.

## Melhorias desta versão

- Layout premium, responsivo e em modo wide.
- Cards de visão geral com contadores do mês, pendências de hoje, concluídos e histórico.
- Navegação por meses em pills e carrossel Swiper.
- Seletor de mês e ano.
- Cadastro de eventos com horário e prioridade.
- Edição, duplicação, conclusão, reabertura e exclusão de eventos.
- Histórico filtrável das ações realizadas.
- Backup por exportação/importação JSON.
- Tema claro/escuro salvo no navegador.
- Fundo animado por mês com chuva, neve ou partículas luminosas.
- Compatibilidade visual com Safari/iOS usando `-webkit-backdrop-filter`.

## Como executar

Abra o arquivo `index.html` em um navegador moderno ou publique a pasta em GitHub Pages/Cloudflare Pages.

## Estrutura

- `index.html`: versão principal atualizada.
- `style.css`: visual e responsividade.
- `script.js`: lógica do calendário, persistência e interações.
- `v06/`: cópia da versão atual para histórico.
- `v01` a `v05`: versões anteriores preservadas.


## V07 – foco mobile no calendário
- appbar fixa no topo em estilo aplicativo mobile
- ações da appbar com ícones
- busca por lupa com abertura discreta do campo
- visão geral movida para expander fechado
- ênfase no calendário como conteúdo principal
- correção da marca d'água do mês para ficar responsiva
- toggle discreto para exibir 2 calendários simultaneamente (mês atual + seguinte)


## V08 – pacote corrigido
- removido `maximum-scale` do meta viewport
- raiz do projeto atualizada com a versão principal corrigida
- adicionada pasta `v08/` com a mesma versão corrigida para ficar explícito
- mantidas as melhorias mobile: appbar fixa, busca por ícone, expander para visão geral, foco no calendário e toggle de 2 meses


## V09 – gestos e duplo clique
- arrastar lateral no card do calendário para trocar de mês
- toque/duplo clique em um dia abre ações rápidas
- ações rápidas do dia: abrir agenda, adicionar rápido, concluir todos e limpar concluídos
- compatibilidade com dados salvos das versões anteriores
