/* Client half of the Grok mode bundle: personality modes, memories, prompt ideas, and your agents in the sidebar. */
window.__ModuleLoader__.load({
  id: '@local/grok-mode',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useState } = React;

    const NS = 'grokMode';
    const PANEL_ID = 'grok-mode';
    const STATE_API = '/api/grok-mode/state';

    const en = {
      panel: 'Grok mode',
      title: 'Grok mode',
      subtitle: 'Personality, long-term memory, and research superpowers for every session.',
      loading: 'Loading…',
      loadFailed: 'Could not load Grok mode.',
      retry: 'Retry',
      saveFailed: 'Could not save the change.',
      modesHeading: 'Personality',
      modesHelp: 'Applies to every session from the next reply. Also: /grok fun in the chat.',
      mode_grok: 'Grok',
      mode_grok_desc: 'Witty, direct, and truth-seeking. Answers first, one joke at most.',
      mode_fun: 'Fun',
      mode_fun_desc: 'Playful and irreverent, with jokes and pop culture. Still accurate.',
      mode_deepsearch: 'DeepSearch',
      mode_deepsearch_desc: '3 to 6 web searches, cross-checked, short report with sources.',
      mode_deepersearch: 'DeeperSearch',
      mode_deepersearch_desc: '8 to 15 searches on primary sources, structured report with confidence.',
      mode_off: 'Off',
      mode_off_desc: 'The standard DeepSeek Harness voice, without a personality layer.',
      active: 'Active',
      styleHeading: 'Response style',
      styleHelp: 'Works with any personality. Also: /style concise.',
      style_default: 'Default',
      style_concise: 'Concise',
      style_formal: 'Formal',
      style_socratic: 'Socratic',
      followUps: 'Suggest follow-up questions at the end of answers',
      privateLabel: 'Private mode',
      privateHelp: 'Hide memories from the agent and stop saving new ones. Also: /private.',
      privateBanner: 'Private mode is on. The agent does not see your memories and will not save new ones.',
      privateOff: 'Turn off',
      instructionsHeading: 'Custom instructions',
      instructionsHelp: 'Sent with every session, like Grok\'s Customize settings.',
      aboutLabel: 'What should the agent know about you?',
      aboutPlaceholder: 'e.g. Senior TypeScript developer in São Paulo, working on DeepSeek Harness plugins.',
      respondLabel: 'How should the agent respond?',
      respondPlaceholder: 'e.g. Answer in Portuguese, keep code and identifiers in English, show the command before explaining it.',
      chars: '{n} / {max}',
      save: 'Save',
      saved: 'Saved',
      memoryHeading: 'Memory',
      memoryHelp: 'Facts and preferences the agent keeps across sessions. Ask it to remember or forget, or use /remember and /forget.',
      memoryPlaceholder: 'e.g. Prefers answers in Portuguese with code in TypeScript',
      memoryAdd: 'Remember',
      memoryFilter: 'Filter memories',
      memoryEmpty: 'No memories yet. Tell the agent something about you and ask it to remember.',
      memoryNoMatch: 'No memory matches this filter.',
      memoryEdit: 'Edit',
      memoryEditLabel: 'Edit “{text}”',
      memoryForget: 'Forget',
      memoryForgetLabel: 'Forget “{text}”',
      memoryClear: 'Forget all',
      memoryClearConfirm: 'Forget all {n} memories? This cannot be undone.',
      memoryClearYes: 'Forget all',
      memoryExport: 'Export JSON',
      cancel: 'Cancel',
      memoryCount: '{n} saved',
      ideasHeading: 'Try asking',
      ideasHelp: 'Click to copy, then paste in a new session.',
      copied: 'Copied',
      idea1: 'What happened in tech today? Give me the 5 stories that matter, with sources.',
      idea2: 'Roast my last commit message, then suggest a better one.',
      idea3: 'Explain quantum entanglement like I\'m a smart 12-year-old.',
      idea4: 'Remember that I prefer short answers with code examples.',
      idea5: 'DeeperSearch: compare the latest open-weight LLMs on coding benchmarks.',
      idea6: 'Remind me every Friday at 5 PM to review my open pull requests.',
      crewHeading: 'My agents',
      tab_agents: 'Agents',
      tab_persona: 'Personality',
      tab_memory: 'Memory',
      tab_appearance: 'Appearance',
      importProfiles: 'Import',
      exportAll: 'Export all',
      export: 'Export',
      exportOne: 'Export {name}',
      duplicate: 'Duplicate',
      duplicateOne: 'Duplicate {name}',
      duplicated: '{name} created as a copy.',
      delete: 'Delete',
      deleteOne: 'Delete {name}',
      confirmDelete: 'Confirm delete',
      deleted: '{name} deleted.',
      savedAgent: '{name} saved.',
      importConflict: 'Same name:',
      conflict_rename: 'keep both',
      conflict_replace: 'replace',
      conflict_skip: 'skip',
      importCreated: 'Imported: {names}',
      importRenamed: 'Imported as copies: {names}',
      importReplaced: 'Replaced: {names}',
      importSkipped: 'Skipped: {names}',
      importNothing: 'Nothing to import.',
      importTooBig: 'The file is larger than 250 KB.',
      toolsHint: 'You can also ask in any chat: "create an agent called Nova who loves astronomy", "make Byte more formal", "export my agents". Imported routines start paused.',
      sidebarHeading: 'Sidebar layout',
      sidebarHelp: 'How the harness\'s left sidebar uses its space. Applies right away.',
      sidebarNote: 'Compact and Grid restyle the native sidebar from this plugin; turn the plugin off or pick Standard to get the original look back.',
      layout_standard: 'Standard',
      layout_standard_desc: 'The harness\'s original spacing.',
      layout_compact: 'Compact',
      layout_compact_desc: 'Shorter rows and tighter gaps: more chats fit on screen.',
      layout_grid: 'Grid',
      layout_grid_desc: 'Compact, with panels and agents in two columns; previews hide.',
      conversation: 'Conversation',
      online: 'online',
      profileOpen: 'Profile',
      profileOpenOf: 'Open {name}\'s profile',
      agentNew: 'New agent',
      voiceListenLast: 'Listen to the last reply',
      agentPanelSection: 'Agent',
      navUnavailable: 'Could not open the chat: the workspace view is not loaded.',
      agentMode: 'Mode',
      crewCount: '{n} of {max}',
      crewHelp: 'Each agent has its own name, personality, avatar, voice, and routines, and lives in the left sidebar. Click one to open its profile.',
      avatar: 'Avatar',
      avatarColor: 'Avatar color',
      avatarFace: 'Avatar face',
      avatarShape: 'Avatar shape',
      face_happy: 'Happy', face_wink: 'Wink', face_cool: 'Cool', face_sleepy: 'Sleepy', face_surprised: 'Surprised', face_grin: 'Grin',
      shape_blob: 'Blob', shape_round: 'Round', shape_square: 'Square', shape_ghost: 'Ghost',
      agentName: 'Name',
      agentNamePh: 'e.g. Luna',
      agentTagline: 'Role',
      agentTaglinePh: 'e.g. Writing coach who loves puns',
      agentPersona: 'Personality',
      agentPersonaPh: 'How does this agent think and talk? e.g. Warm, curious, answers with an example first, never uses jargon.',
      agentPersonaEmpty: 'No personality text yet; it uses the selected mode.',
      agentCreate: 'Create agent',
      agentCreateHelp: 'It appears in the sidebar right away.',
      agentCreated: '{name} is in the sidebar. Say hi!',
      agentChat: 'Chat',
      agentNewChat: 'New chat',
      agentEdit: 'Edit',
      agentDelete: 'Delete agent',
      agentDeleteConfirm: 'Delete {name}? Its chats stay, without the persona.',
      agentGone: 'This agent was deleted.',
      agentCommandHint: 'Tip: type /agent {name} in any chat to bring this agent there.',
      routineCount: '{n} routines',
      routineCountOne: '1 routine',
      chatCountOne: '1 chat',
      chatCount: '{n} chats',
      lastMessage: 'Last message',
      lastMessageEmpty: 'Say hi to {name}. Type below or pick a suggestion.',
      askPlaceholder: 'Message {name}…',
      askSend: 'Send',
      suggestions: 'Suggestions',
      sugTodayBrief: 'Give me today\'s summary: news, AI, and anything relevant to my projects.',
      sugExplain: 'Explain the most important tech story of the week in 5 lines.',
      sugRoutine: 'Every morning at 8, send me a briefing of the tech news.',
      sugRoast: 'Roast my week of commits, then give me a pep talk.',
      sugFunFact: 'Tell me a fun fact I can share at lunch.',
      sugResearch: 'Research this week\'s open-weight model releases, with sources.',
      sugCompare: 'Compare the top 3 AI coding agents, with sources and a confidence level.',
      sugWhatCanYouDo: 'What can you do for me?',
      profile: 'Agent profile',
      routines: 'Routines',
      routineNew: 'New',
      routinesEmpty: '{name} has no routines. Create one here or ask in the chat: "every day at 8, …".',
      routineTitle: 'Title',
      routineTitlePh: 'e.g. Daily summary',
      routineTime: 'Time',
      routineDays: 'Days',
      routinePrompt: 'What should the agent do?',
      routinePromptPh: 'e.g. Search the news about AI and open source, and give me the 5 most important items with links.',
      routineAdd: 'Add routine',
      routineRunNow: 'Run now',
      routineDelete: 'Delete routine',
      routineStarted: '“{title}” started. Open the chat to follow it.',
      everyDayAt: 'Every day at {time}',
      weekdaysAt: 'Weekdays at {time}',
      daysAt: '{days} at {time}',
      paused: 'paused',
      on: 'on',
      off: 'off',
      schedulerOff: 'Routines and chat need the session controller, which this harness profile does not load.',
      voiceHeading: 'Voice',
      voiceCurrent: 'Voice: {voice}',
      voiceDefault: 'Browser default',
      voiceTest: 'Test',
      voiceListen: 'Listen',
      voiceSample: 'Hi, I am {name}. This is how I sound.',
      voiceUnsupported: 'This browser has no speech synthesis.',
    };

    const pt = {
      panel: 'Modo Grok',
      title: 'Modo Grok',
      subtitle: 'Personalidade, memória de longo prazo e superpoderes de pesquisa em todas as sessões.',
      loading: 'Carregando…',
      loadFailed: 'Não foi possível carregar o Modo Grok.',
      retry: 'Tentar de novo',
      saveFailed: 'Não foi possível salvar a alteração.',
      modesHeading: 'Personalidade',
      modesHelp: 'Vale para todas as sessões a partir da próxima resposta. Também: /grok fun no chat.',
      mode_grok: 'Grok',
      mode_grok_desc: 'Espirituoso, direto e comprometido com a verdade. Resposta primeiro, no máximo uma piada.',
      mode_fun: 'Divertido',
      mode_fun_desc: 'Brincalhão e irreverente, com piadas e cultura pop. Sem perder a precisão.',
      mode_deepsearch: 'DeepSearch',
      mode_deepsearch_desc: '3 a 6 buscas na web, checadas entre si, relatório curto com fontes.',
      mode_deepersearch: 'DeeperSearch',
      mode_deepersearch_desc: '8 a 15 buscas em fontes primárias, relatório estruturado com nível de confiança.',
      mode_off: 'Desligado',
      mode_off_desc: 'A voz padrão do DeepSeek Harness, sem camada de personalidade.',
      active: 'Ativo',
      styleHeading: 'Estilo de resposta',
      styleHelp: 'Combina com qualquer personalidade. Também: /style concise.',
      style_default: 'Padrão',
      style_concise: 'Conciso',
      style_formal: 'Formal',
      style_socratic: 'Socrático',
      followUps: 'Sugerir perguntas de continuação ao fim das respostas',
      privateLabel: 'Modo privado',
      privateHelp: 'Esconde as memórias do agente e para de salvar novas. Também: /private.',
      privateBanner: 'O modo privado está ligado. O agente não vê suas memórias e não salva novas.',
      privateOff: 'Desligar',
      instructionsHeading: 'Instruções personalizadas',
      instructionsHelp: 'Enviadas em todas as sessões, como o Customize do Grok.',
      aboutLabel: 'O que o agente deve saber sobre você?',
      aboutPlaceholder: 'ex.: Dev TypeScript sênior em São Paulo, trabalhando em plugins do DeepSeek Harness.',
      respondLabel: 'Como o agente deve responder?',
      respondPlaceholder: 'ex.: Responda em português, mantenha código e nomes em inglês, mostre o comando antes de explicar.',
      chars: '{n} / {max}',
      save: 'Salvar',
      saved: 'Salvo',
      memoryHeading: 'Memória',
      memoryHelp: 'Fatos e preferências que o agente guarda entre sessões. Peça para lembrar ou esquecer, ou use /remember e /forget.',
      memoryPlaceholder: 'ex.: Prefere respostas em português com código em TypeScript',
      memoryAdd: 'Lembrar',
      memoryFilter: 'Filtrar memórias',
      memoryEmpty: 'Nenhuma memória ainda. Conte algo sobre você ao agente e peça para ele lembrar.',
      memoryNoMatch: 'Nenhuma memória corresponde ao filtro.',
      memoryEdit: 'Editar',
      memoryEditLabel: 'Editar “{text}”',
      memoryForget: 'Esquecer',
      memoryForgetLabel: 'Esquecer “{text}”',
      memoryClear: 'Esquecer tudo',
      memoryClearConfirm: 'Esquecer todas as {n} memórias? Não dá para desfazer.',
      memoryClearYes: 'Esquecer tudo',
      memoryExport: 'Exportar JSON',
      cancel: 'Cancelar',
      memoryCount: '{n} salvas',
      ideasHeading: 'Experimente perguntar',
      ideasHelp: 'Clique para copiar e cole em uma nova sessão.',
      copied: 'Copiado',
      idea1: 'O que aconteceu em tecnologia hoje? Me dê as 5 notícias que importam, com fontes.',
      idea2: 'Zoe a mensagem do meu último commit e sugira uma melhor.',
      idea3: 'Explique entrelaçamento quântico como se eu fosse uma criança esperta de 12 anos.',
      idea4: 'Lembre que eu prefiro respostas curtas com exemplos de código.',
      idea5: 'DeeperSearch: compare os LLMs open-weight mais recentes em benchmarks de código.',
      idea6: 'Me lembre toda sexta às 17h de revisar meus pull requests abertos.',
      crewHeading: 'Meus agentes',
      tab_agents: 'Agentes',
      tab_persona: 'Personalidade',
      tab_memory: 'Memória',
      tab_appearance: 'Aparência',
      importProfiles: 'Importar',
      exportAll: 'Exportar todos',
      export: 'Exportar',
      exportOne: 'Exportar {name}',
      duplicate: 'Duplicar',
      duplicateOne: 'Duplicar {name}',
      duplicated: '{name} criado como cópia.',
      delete: 'Excluir',
      deleteOne: 'Excluir {name}',
      confirmDelete: 'Confirmar exclusão',
      deleted: '{name} excluído.',
      savedAgent: '{name} salvo.',
      importConflict: 'Mesmo nome:',
      conflict_rename: 'manter os dois',
      conflict_replace: 'substituir',
      conflict_skip: 'pular',
      importCreated: 'Importados: {names}',
      importRenamed: 'Importados como cópia: {names}',
      importReplaced: 'Substituídos: {names}',
      importSkipped: 'Ignorados: {names}',
      importNothing: 'Nada para importar.',
      importTooBig: 'O arquivo passa de 250 KB.',
      toolsHint: 'Também dá para pedir em qualquer chat: "crie uma agente chamada Nova que adora astronomia", "deixe o Byte mais formal", "exporte meus agentes". Rotinas importadas chegam pausadas.',
      sidebarHeading: 'Layout da barra lateral',
      sidebarHelp: 'Como a barra lateral do harness usa o espaço. Vale na hora.',
      sidebarNote: 'Compacta e Grade redesenham a barra lateral nativa a partir deste plugin; desligue o plugin ou escolha Padrão para voltar ao visual original.',
      layout_standard: 'Padrão',
      layout_standard_desc: 'O espaçamento original do harness.',
      layout_compact: 'Compacta',
      layout_compact_desc: 'Linhas mais baixas e menos respiro: cabem mais conversas na tela.',
      layout_grid: 'Grade',
      layout_grid_desc: 'Compacta, com painéis e agentes em duas colunas; as prévias somem.',
      conversation: 'Conversa',
      online: 'online',
      profileOpen: 'Perfil',
      profileOpenOf: 'Abrir o perfil de {name}',
      agentNew: 'Novo agente',
      voiceListenLast: 'Ouvir a última resposta',
      agentPanelSection: 'Agente',
      navUnavailable: 'Não deu para abrir a conversa: a visão de workspaces não está carregada.',
      agentMode: 'Modo',
      crewCount: '{n} de {max}',
      crewHelp: 'Cada agente tem nome, personalidade, avatar, voz e rotinas próprios, e fica na barra lateral. Clique em um para abrir o perfil.',
      avatar: 'Avatar',
      avatarColor: 'Cor do avatar',
      avatarFace: 'Rosto do avatar',
      avatarShape: 'Forma do avatar',
      face_happy: 'Feliz', face_wink: 'Piscadinha', face_cool: 'Estiloso', face_sleepy: 'Sonolento', face_surprised: 'Surpreso', face_grin: 'Sorrisão',
      shape_blob: 'Gota', shape_round: 'Redondo', shape_square: 'Quadrado', shape_ghost: 'Fantasminha',
      agentName: 'Nome',
      agentNamePh: 'ex.: Luna',
      agentTagline: 'Papel',
      agentTaglinePh: 'ex.: Revisora de textos que adora trocadilhos',
      agentPersona: 'Personalidade',
      agentPersonaPh: 'Como esse agente pensa e fala? ex.: Calorosa, curiosa, sempre começa com um exemplo, nunca usa jargão.',
      agentPersonaEmpty: 'Sem texto de personalidade; usa o modo escolhido.',
      agentCreate: 'Criar agente',
      agentCreateHelp: 'Ele aparece na barra lateral na hora.',
      agentCreated: '{name} já está na barra lateral. Diga oi!',
      agentChat: 'Conversar',
      agentNewChat: 'Nova conversa',
      agentEdit: 'Editar',
      agentDelete: 'Excluir agente',
      agentDeleteConfirm: 'Excluir {name}? As conversas ficam, sem a persona.',
      agentGone: 'Este agente foi excluído.',
      agentCommandHint: 'Dica: digite /agent {name} em qualquer chat para chamar este agente lá.',
      routineCount: '{n} rotinas',
      routineCountOne: '1 rotina',
      chatCountOne: '1 conversa',
      chatCount: '{n} conversas',
      lastMessage: 'Última mensagem',
      lastMessageEmpty: 'Diga oi para {name}. Escreva aqui embaixo ou escolha uma sugestão.',
      askPlaceholder: 'Mensagem para {name}…',
      askSend: 'Enviar',
      suggestions: 'Sugestões',
      sugTodayBrief: 'Me dê o resumo de hoje: notícias, IA e o que for relevante para os meus projetos.',
      sugExplain: 'Explique a notícia de tecnologia mais importante da semana em 5 linhas.',
      sugRoutine: 'Toda manhã às 8h, me mande um resumo das notícias de tecnologia.',
      sugRoast: 'Zoe meus commits da semana e depois me dê uma palavra de incentivo.',
      sugFunFact: 'Me conte uma curiosidade para eu contar no almoço.',
      sugResearch: 'Pesquise os lançamentos de modelos open-weight desta semana, com fontes.',
      sugCompare: 'Compare os 3 principais agentes de código com IA, com fontes e nível de confiança.',
      sugWhatCanYouDo: 'O que você pode fazer por mim?',
      profile: 'Perfil do agente',
      routines: 'Rotinas',
      routineNew: 'Nova',
      routinesEmpty: '{name} não tem rotinas. Crie aqui ou peça no chat: "todo dia às 8, …".',
      routineTitle: 'Título',
      routineTitlePh: 'ex.: Resumo diário',
      routineTime: 'Horário',
      routineDays: 'Dias',
      routinePrompt: 'O que o agente deve fazer?',
      routinePromptPh: 'ex.: Pesquise as notícias de IA e open source e me traga as 5 mais importantes com links.',
      routineAdd: 'Adicionar rotina',
      routineRunNow: 'Executar agora',
      routineDelete: 'Excluir rotina',
      routineStarted: '“{title}” começou. Abra a conversa para acompanhar.',
      everyDayAt: 'Todo dia às {time}',
      weekdaysAt: 'Dias úteis às {time}',
      daysAt: '{days} às {time}',
      paused: 'pausada',
      on: 'ligada',
      off: 'desligada',
      schedulerOff: 'Rotinas e chat precisam do controlador de sessões, que este perfil do harness não carrega.',
      voiceHeading: 'Voz',
      voiceCurrent: 'Voz: {voice}',
      voiceDefault: 'Padrão do navegador',
      voiceTest: 'Testar',
      voiceListen: 'Ouvir',
      voiceSample: 'Oi, eu sou {name}. É assim que eu falo.',
      voiceUnsupported: 'Este navegador não tem síntese de voz.',
    };

    const MODE_ORDER = ['grok', 'fun', 'deepsearch', 'deepersearch', 'off'];
    const MODE_EMOJI = { grok: '🪐', fun: '🎉', deepsearch: '🔎', deepersearch: '🧭', off: '⏻' };
    const STYLE_ORDER = ['default', 'concise', 'formal', 'socratic'];
    const PANEL_TABS = ['agents', 'persona', 'memory', 'appearance'];
    const IDEAS = ['idea1', 'idea2', 'idea3', 'idea4', 'idea5', 'idea6'];

    const STYLES = `
.grk-page { height: 100%; overflow-y: auto; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.grk-inner { max-width: 880px; margin: 0 auto; padding: 0 clamp(20px, 4vw, 48px) 48px; box-sizing: border-box; }
.grk-head { padding: 28px 0 4px; }
[data-platform='darwin'] .grk-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.grk-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; display: flex; align-items: center; gap: 10px; }
.grk-sub { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.grk-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.grk-chip { padding: 0 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 22px; color: var(--dsw-alias-label-secondary); }
.grk-section { margin-top: 26px; }
.grk-h2 { margin: 0 0 2px; font-size: 15px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
.grk-help { margin: 0 0 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-modes { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.grk-mode { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.grk-mode[aria-checked='true'] { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary) inset; }
.grk-mode:focus-visible, .grk-seg:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-modeName { display: flex; align-items: center; gap: 8px; font-weight: 500; }
.grk-modeDesc { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-badge { margin-left: auto; padding: 0 8px; border-radius: 10px; background: var(--dsw-alias-brand-primary); color: #fff; font-size: 11px; line-height: 18px; }
.grk-segs { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.grk-seg { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; }
.grk-seg[aria-checked='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.grk-check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
.grk-checkHelp { display: block; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); font-size: 13px; }
.grk-row { display: flex; gap: 8px; flex-wrap: wrap; }
.grk-input, .grk-textarea { flex: 1 1 240px; min-width: 0; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; box-sizing: border-box; }
.grk-input { height: 34px; }
.grk-textarea { width: 100%; min-height: 76px; padding: 8px 10px; resize: vertical; }
.grk-input:focus-visible, .grk-textarea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 0; }
.grk-label { display: block; margin: 12px 0 4px; font-size: 13px; font-weight: 500; }
.grk-counter { margin: 2px 0 0; font-size: 11px; text-align: right; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.grk-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.grk-btn:disabled { opacity: .55; cursor: default; }
.grk-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-btnPrimary { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); border-color: transparent; }
.grk-btnDanger { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) { .grk-btn:hover:not(:disabled), .grk-mode:hover { background: var(--dsw-alias-bg-layer-2); } .grk-btnPrimary:hover:not(:disabled) { background: var(--dsw-alias-label-primary); opacity: .9; } }
.grk-list { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.grk-mem { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.grk-memText { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.grk-memMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.grk-tag { padding: 0 6px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 11px; }
.grk-empty { padding: 16px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.grk-count { font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.grk-ideas { display: flex; flex-wrap: wrap; gap: 8px; }
.grk-idea { padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.grk-idea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@media (hover: hover) { .grk-idea:hover { background: var(--dsw-alias-bg-layer-2); } }
.grk-alert { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-error-primary); font-size: 13px; }
.grk-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; }
.grk-muted { font-size: 12px; color: var(--dsw-alias-label-secondary); }
/* softer, rounder look shared by every grok-mode page */
.grk-btn { border-radius: 999px; padding: 0 14px; transition: background .15s, opacity .15s; }
.grk-input { border-radius: 12px; }
.grk-textarea { border-radius: 14px; }
.grk-mode { border-radius: 18px; padding: 14px 16px; transition: border-color .15s, transform .15s; }
.grk-segs { border-radius: 999px; }
.grk-seg { border-radius: 999px; }
.grk-mem { border-radius: 14px; }
.grk-chip { line-height: 24px; padding: 0 10px; }
.grk-title { font-weight: 600; letter-spacing: -.01em; }
.grk-h2 { font-weight: 600; }
`;

    function glyph(size, children) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: false,
        style: { display: 'block', flex: 'none' },
      }, children);
    }

    function SparkGlyph({ size }) {
      return glyph(size || 16, [
        h('path', { key: 'a', d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
        h('path', { key: 'b', d: 'M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z', fill: 'currentColor' }),
      ]);
    }

    function PanelIcon({ size }) {
      return h(SparkGlyph, { size: size || 16 });
    }

    async function callApi(method, body) {
      const init = { method, headers: { accept: 'application/json' } };
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const response = await fetch(STATE_API, init);
      let data = null;
      try { data = await response.json(); } catch { data = null; }
      if (!response.ok || !data || data.ok !== true) {
        const message = data && data.error && data.error.message ? data.error.message : `HTTP ${response.status}`;
        throw new Error(message);
      }
      return data;
    }

    function formatDate(iso) {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function MemoryItem({ t, memory, busy, act, privateMode }) {
      const [editing, setEditing] = useState(false);
      const [text, setText] = useState(memory.text);
      async function save(event) {
        event.preventDefault();
        if (await act({ action: 'update-memory', id: memory.id, text })) setEditing(false);
      }
      if (editing) {
        return h('li', { className: 'grk-mem' },
          h('form', { className: 'grk-row', style: { flex: 1 }, onSubmit: save },
            h('input', { className: 'grk-input', value: text, maxLength: 500, 'aria-label': t('memoryEditLabel', { text: memory.text }), onChange: (e) => setText(e.target.value), autoFocus: true }),
            h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || text.trim() === '' }, t('save')),
            h('button', { type: 'button', className: 'grk-btn', onClick: () => { setText(memory.text); setEditing(false); } }, t('cancel'))));
      }
      return h('li', { className: 'grk-mem' },
        h('span', { className: 'grk-memText' }, memory.text,
          h('span', { className: 'grk-memMeta' },
            memory.tags.map((tag) => h('span', { key: tag, className: 'grk-tag' }, tag)),
            h('span', null, formatDate(memory.updatedAt)))),
        h('button', { type: 'button', className: 'grk-btn', disabled: busy || privateMode, 'aria-label': t('memoryEditLabel', { text: memory.text }), onClick: () => setEditing(true) }, t('memoryEdit')),
        h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, 'aria-label': t('memoryForgetLabel', { text: memory.text }), onClick: () => { void act({ action: 'forget', id: memory.id }); } }, t('memoryForget')));
    }

    function Instructions({ t, state, busy, act, id }) {
      const [about, setAbout] = useState(state.instructions.about);
      const [respond, setRespond] = useState(state.instructions.respond);
      const [savedFlash, setSavedFlash] = useState(false);
      const max = state.limits.instructionChars;
      const dirty = about !== state.instructions.about || respond !== state.instructions.respond;
      async function save(event) {
        event.preventDefault();
        if (await act({ action: 'set-instructions', about, respond })) {
          setSavedFlash(true);
          setTimeout(() => setSavedFlash(false), 1800);
        }
      }
      return h('form', { onSubmit: save },
        h('label', { className: 'grk-label', htmlFor: `${id}-about` }, t('aboutLabel')),
        h('textarea', { id: `${id}-about`, className: 'grk-textarea', value: about, maxLength: max, placeholder: t('aboutPlaceholder'), onChange: (e) => setAbout(e.target.value) }),
        h('p', { className: 'grk-counter' }, t('chars', { n: about.length, max })),
        h('label', { className: 'grk-label', htmlFor: `${id}-respond` }, t('respondLabel')),
        h('textarea', { id: `${id}-respond`, className: 'grk-textarea', value: respond, maxLength: max, placeholder: t('respondPlaceholder'), onChange: (e) => setRespond(e.target.value) }),
        h('p', { className: 'grk-counter' }, t('chars', { n: respond.length, max })),
        h('div', { className: 'grk-actions' },
          h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || !dirty }, t('save')),
          savedFlash ? h('span', { className: 'grk-muted', role: 'status' }, `✓ ${t('saved')}`) : null));
    }

    function exportMemories(memories) {
      const blob = new Blob([`${JSON.stringify({ exportedAt: new Date().toISOString(), memories }, null, 2)}\n`], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'grok-mode-memories.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }


    /* ================= My agents ================= */

    const AGENT_PANEL_PREFIX = 'grok-agent-';
    const agentPanelId = (agentId) => `${AGENT_PANEL_PREFIX}${agentId}`;
    let navigation = null;

    /** One crew snapshot shared by the sidebar rows, trailing previews, and panels. */
    const crewStore = { data: null, listeners: new Set(), inflight: null, etag: null };
    function setCrew(crew) {
      if (!crew) return;
      crewStore.data = crew;
      for (const listener of [...crewStore.listeners]) listener(crew);
    }
    function refreshCrew() {
      if (crewStore.inflight) return crewStore.inflight;
      // Conditional GET: a 304 means nothing changed, so listeners are not woken and nothing re-renders.
      const headers = { accept: 'application/json' };
      if (crewStore.etag && crewStore.data) headers['if-none-match'] = crewStore.etag;
      crewStore.inflight = fetch(STATE_API, { headers })
        .then(async (response) => {
          if (response.status === 304) return;
          const state = await response.json();
          if (!response.ok || !state || state.ok !== true) return;
          crewStore.etag = response.headers.get('etag');
          setCrew(state.crew);
        })
        .catch(() => {})
        .finally(() => { crewStore.inflight = null; });
      return crewStore.inflight;
    }
    function useCrew() {
      const [crew, setLocal] = useState(crewStore.data);
      useEffect(() => {
        crewStore.listeners.add(setLocal);
        if (crewStore.data) setLocal(crewStore.data); else void refreshCrew();
        return () => { crewStore.listeners.delete(setLocal); };
      }, []);
      return crew;
    }
    async function crewAct(body) {
      const state = await callApi('POST', body);
      setCrew(state.crew);
      return state;
    }
    let getService = () => null;
    function workspaceNavigation() {
      const nav = navigation || getService('uiWorkspace');
      return nav && typeof nav.openSession === 'function' ? nav : null;
    }
    function openSession(sessionId) {
      const nav = workspaceNavigation();
      if (!nav) throw new Error('navigation unavailable');
      nav.openSession(sessionId);
    }

    /* ---------- avatar ---------- */

    const SHAPES = {
      blob: 'M33 4c12 0 23 6 26 17s0 21-6 29-16 11-25 10S10 54 6 44 3 24 9 15 21 4 33 4z',
      round: 'M32 4a28 28 0 1 1 0 56a28 28 0 1 1 0-56z',
      square: 'M18 5h28a13 13 0 0 1 13 13v28a13 13 0 0 1-13 13H18A13 13 0 0 1 5 46V18A13 13 0 0 1 18 5z',
      ghost: 'M8 32a24 24 0 0 1 48 0v26l-6-4.5-6 4.5-6-4.5-6 4.5-6-4.5-6 4.5-6-4.5L8 58z',
    };
    const INK = '#14161a';

    function faceParts(face) {
      const eye = (cx, key) => h('circle', { key, cx, cy: 29, r: 3.4, fill: INK });
      const smile = (key, d) => h('path', { key, d: d || 'M24 39q8 7 16 0', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', fill: 'none' });
      const blush = [h('ellipse', { key: 'b1', cx: 18, cy: 37, rx: 3.5, ry: 2.2, fill: '#ff6b8a', opacity: 0.45 }), h('ellipse', { key: 'b2', cx: 46, cy: 37, rx: 3.5, ry: 2.2, fill: '#ff6b8a', opacity: 0.45 })];
      switch (face) {
        case 'wink':
          return [eye(24, 'e1'), h('path', { key: 'e2', d: 'M36 29.5q4-4 8 0', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', fill: 'none' }), smile('m'), ...blush];
        case 'cool':
          return [h('path', { key: 'g', d: 'M15 25h34v3q0 7-7 7h-4q-6 0-6-6h0q0 6-6 6h-4q-7 0-7-7z', fill: INK }), smile('m', 'M26 42q6 3 12 0')];
        case 'sleepy':
          return [h('path', { key: 'e1', d: 'M20 30q4 3 8 0', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', fill: 'none' }), h('path', { key: 'e2', d: 'M36 30q4 3 8 0', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', fill: 'none' }), h('circle', { key: 'm', cx: 32, cy: 41, r: 2.6, fill: INK }), h('text', { key: 'z', x: 47, y: 18, fontSize: 9, fontWeight: 700, fill: INK, opacity: 0.6 }, 'z')];
        case 'surprised':
          return [h('circle', { key: 'e1', cx: 24, cy: 28, r: 4.5, fill: '#fff', stroke: INK, strokeWidth: 2.5 }), h('circle', { key: 'p1', cx: 24, cy: 28, r: 2, fill: INK }), h('circle', { key: 'e2', cx: 40, cy: 28, r: 4.5, fill: '#fff', stroke: INK, strokeWidth: 2.5 }), h('circle', { key: 'p2', cx: 40, cy: 28, r: 2, fill: INK }), h('ellipse', { key: 'm', cx: 32, cy: 41, rx: 3.5, ry: 4.5, fill: INK })];
        case 'grin':
          return [eye(24, 'e1'), eye(40, 'e2'), h('path', { key: 'm', d: 'M22 37h20q0 9-10 9t-10-9z', fill: INK }), h('path', { key: 't', d: 'M25 37.5h14v2.5H25z', fill: '#fff' }), ...blush];
        default:
          return [eye(24, 'e1'), eye(40, 'e2'), smile('m'), ...blush];
      }
    }

    function Avatar({ avatar, size, title }) {
      const a = avatar || {};
      const shape = SHAPES[a.shape] || SHAPES.blob;
      const light = /^#f[0-9a-f]f[0-9a-f]f/i.test(a.color || '');
      return h('svg', {
        width: size || 16, height: size || 16, viewBox: '0 0 64 64', role: title ? 'img' : undefined,
        'aria-hidden': title ? undefined : true, 'aria-label': title || undefined, focusable: false,
        style: { display: 'block', flex: 'none', overflow: 'visible' },
      },
      h('path', { d: shape, fill: a.color || '#a3a3a3', stroke: light ? 'rgba(0,0,0,.18)' : 'none', strokeWidth: light ? 1.5 : 0 }),
      h('ellipse', { cx: 22, cy: 15, rx: 7, ry: 4, fill: '#fff', opacity: 0.28, transform: 'rotate(-20 22 15)' }),
      faceParts(a.face));
    }

    function useAgent(agentId) {
      const crew = useCrew();
      return { crew, agent: crew ? crew.agents.find((a) => a.id === agentId) || null : null };
    }

    function makeAgentIcon(agentId) {
      return function AgentIcon({ size }) {
        const { agent } = useAgent(agentId);
        return h(Avatar, { avatar: agent && agent.avatar, size: size || 16 });
      };
    }

    function shortTime(iso) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      const today = new Date();
      if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }

    function makeAgentTrailing(agentId) {
      return function AgentTrailing({ wide }) {
        const { agent } = useAgent(agentId);
        if (!agent) return null;
        const live = agent.routines.some((r) => r.enabled);
        if (!wide) return live ? h('span', { className: 'grk-dot', 'aria-hidden': true }) : null;
        const preview = agent.lastMessage ? agent.lastMessage.text : agent.tagline;
        if (!preview) return null;
        return h('span', { className: 'grk-trail' },
          h('style', null, TRAIL_STYLES),
          h('span', { className: 'grk-trailText' }, preview),
          live ? h('span', { className: 'grk-dot', 'aria-hidden': true }) : null);
      };
    }

    const TRAIL_STYLES = `
.grk-trail { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 128px; margin-left: 6px; }
.grk-trailText { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.grk-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #22c55e; flex: none; }
`;

    function weekdayNames() {
      const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { weekday: 'short' });
      return [0, 1, 2, 3, 4, 5, 6].map((d) => fmt.format(new Date(2026, 11, 20 + d)).replace('.', ''));
    }

    function routineWhen(t, routine) {
      const days = routine.days;
      if (days.length === 7) return t('everyDayAt', { time: routine.time });
      if (days.join() === '1,2,3,4,5') return t('weekdaysAt', { time: routine.time });
      const names = weekdayNames();
      return t('daysAt', { days: days.map((d) => names[d]).join(', '), time: routine.time });
    }

    function Toggle({ checked, onChange, label, disabled }) {
      return h('button', {
        type: 'button', role: 'switch', className: 'grk-toggle', 'aria-checked': checked ? 'true' : 'false',
        'aria-label': label, disabled, onClick: () => onChange(!checked),
      }, h('span', { className: 'grk-knob' }));
    }

    function AvatarPicker({ t, crew, value, onChange, name }) {
      const opts = crew.options;
      return h('div', { className: 'grk-picker' },
        h('div', { className: 'grk-pickPreview' }, h(Avatar, { avatar: value, size: 72, title: name || t('avatar') })),
        h('div', { className: 'grk-pickRows' },
          h('div', { className: 'grk-swatches', role: 'radiogroup', 'aria-label': t('avatarColor') }, opts.colors.map((color) => h('button', {
            key: color, type: 'button', role: 'radio', className: 'grk-swatch', 'aria-checked': value.color === color ? 'true' : 'false',
            'aria-label': color, style: { background: color }, onClick: () => onChange({ ...value, color }),
          }))),
          h('div', { className: 'grk-swatches', role: 'radiogroup', 'aria-label': t('avatarFace') }, opts.faces.map((face) => h('button', {
            key: face, type: 'button', role: 'radio', className: 'grk-faceBtn', 'aria-checked': value.face === face ? 'true' : 'false',
            'aria-label': t(`face_${face}`), title: t(`face_${face}`), onClick: () => onChange({ ...value, face }),
          }, h(Avatar, { avatar: { ...value, face }, size: 28 })))),
          h('div', { className: 'grk-swatches', role: 'radiogroup', 'aria-label': t('avatarShape') }, opts.shapes.map((shape) => h('button', {
            key: shape, type: 'button', role: 'radio', className: 'grk-faceBtn', 'aria-checked': value.shape === shape ? 'true' : 'false',
            'aria-label': t(`shape_${shape}`), title: t(`shape_${shape}`), onClick: () => onChange({ ...value, shape }),
          }, h(Avatar, { avatar: { ...value, shape }, size: 28 }))))));
    }

    /** Create or edit an agent's identity: name, role, persona, mode, style, avatar. */
    function AgentEditor({ t, crew, agent, onDone, onCancel }) {
      const fid = useId();
      const [form, setForm] = useState(() => ({
        name: agent ? agent.name : '',
        tagline: agent ? agent.tagline : '',
        persona: agent ? agent.persona : '',
        mode: agent ? agent.mode : 'grok',
        style: agent ? agent.style : 'default',
        avatar: agent ? agent.avatar : { color: crew.options.colors[Math.floor(Math.random() * crew.options.colors.length)], face: 'happy', shape: 'blob' },
      }));
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');
      const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
      async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          const result = agent
            ? await crewAct({ action: 'update-agent', id: agent.id, patch: form })
            : await crewAct({ action: 'create-agent', agent: form });
          onDone && onDone(result.agent);
          if (!agent) setForm({ ...form, name: '', tagline: '', persona: '' });
        } catch (failure) {
          setError(failure.message);
        } finally {
          setBusy(false);
        }
      }
      return h('form', { className: 'grk-editor', onSubmit: submit },
        h(AvatarPicker, { t, crew, value: form.avatar, name: form.name, onChange: (avatar) => setForm({ ...form, avatar }) }),
        h('div', { className: 'grk-grid2' },
          h('div', null,
            h('label', { className: 'grk-label', htmlFor: `${fid}-n` }, t('agentName')),
            h('input', { id: `${fid}-n`, className: 'grk-input', style: { width: '100%' }, required: true, maxLength: 40, value: form.name, placeholder: t('agentNamePh'), onChange: set('name') })),
          h('div', null,
            h('label', { className: 'grk-label', htmlFor: `${fid}-t` }, t('agentTagline')),
            h('input', { id: `${fid}-t`, className: 'grk-input', style: { width: '100%' }, maxLength: 80, value: form.tagline, placeholder: t('agentTaglinePh'), onChange: set('tagline') }))),
        h('label', { className: 'grk-label', htmlFor: `${fid}-p` }, t('agentPersona')),
        h('textarea', { id: `${fid}-p`, className: 'grk-textarea', maxLength: crew.limits.personaChars, value: form.persona, placeholder: t('agentPersonaPh'), onChange: set('persona') }),
        h('div', { className: 'grk-grid2' },
          h('div', null,
            h('label', { className: 'grk-label', htmlFor: `${fid}-m` }, t('agentMode')),
            h('select', { id: `${fid}-m`, className: 'grk-input', style: { width: '100%' }, value: form.mode, onChange: set('mode') },
              MODE_ORDER.map((m) => h('option', { key: m, value: m }, `${MODE_EMOJI[m]} ${t(`mode_${m}`)}`)))),
          h('div', null,
            h('label', { className: 'grk-label', htmlFor: `${fid}-s` }, t('styleHeading')),
            h('select', { id: `${fid}-s`, className: 'grk-input', style: { width: '100%' }, value: form.style, onChange: set('style') },
              STYLE_ORDER.map((s) => h('option', { key: s, value: s }, t(`style_${s}`)))))),
        error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
        h('div', { className: 'grk-actions' },
          h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || form.name.trim() === '' }, agent ? t('save') : t('agentCreate')),
          onCancel ? h('button', { type: 'button', className: 'grk-btn', onClick: onCancel }, t('cancel')) : null,
          agent ? null : h('span', { className: 'grk-muted' }, t('agentCreateHelp'))));
    }

    function RoutineForm({ t, agent, onDone }) {
      const fid = useId();
      const names = weekdayNames();
      const [form, setForm] = useState({ title: '', time: '08:00', prompt: '', days: [0, 1, 2, 3, 4, 5, 6] });
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');
      async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          await crewAct({ action: 'add-routine', agentId: agent.id, routine: form });
          onDone();
        } catch (failure) {
          setError(failure.message);
        } finally {
          setBusy(false);
        }
      }
      const toggleDay = (d) => setForm({ ...form, days: form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort() });
      return h('form', { className: 'grk-card', onSubmit: submit },
        h('label', { className: 'grk-label', htmlFor: `${fid}-t`, style: { marginTop: 0 } }, t('routineTitle')),
        h('input', { id: `${fid}-t`, className: 'grk-input', style: { width: '100%' }, required: true, maxLength: 80, value: form.title, placeholder: t('routineTitlePh'), onChange: (e) => setForm({ ...form, title: e.target.value }) }),
        h('div', { className: 'grk-row', style: { marginTop: 8, alignItems: 'center' } },
          h('input', { type: 'time', className: 'grk-input', style: { flex: '0 0 110px' }, required: true, value: form.time, 'aria-label': t('routineTime'), onChange: (e) => setForm({ ...form, time: e.target.value }) }),
          h('div', { className: 'grk-days', role: 'group', 'aria-label': t('routineDays') }, names.map((name, d) => h('button', {
            key: d, type: 'button', className: 'grk-day', 'aria-pressed': form.days.includes(d) ? 'true' : 'false', onClick: () => toggleDay(d),
          }, name.slice(0, 3))))),
        h('label', { className: 'grk-label', htmlFor: `${fid}-p` }, t('routinePrompt')),
        h('textarea', { id: `${fid}-p`, className: 'grk-textarea', required: true, maxLength: 1000, value: form.prompt, placeholder: t('routinePromptPh'), onChange: (e) => setForm({ ...form, prompt: e.target.value }) }),
        error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
        h('div', { className: 'grk-actions' },
          h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || form.days.length === 0 }, t('routineAdd')),
          h('button', { type: 'button', className: 'grk-btn', onClick: onDone }, t('cancel'))));
    }

    function useVoices() {
      const [voices, setVoices] = useState([]);
      useEffect(() => {
        if (typeof speechSynthesis === 'undefined') return undefined;
        const read = () => setVoices(speechSynthesis.getVoices());
        read();
        speechSynthesis.addEventListener('voiceschanged', read);
        return () => speechSynthesis.removeEventListener('voiceschanged', read);
      }, []);
      return voices;
    }

    function speak(text, voiceName) {
      if (typeof speechSynthesis === 'undefined' || !text) return false;
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
      const voice = speechSynthesis.getVoices().find((v) => v.name === voiceName);
      if (voice) { utterance.voice = voice; utterance.lang = voice.lang; } else utterance.lang = document.documentElement.lang || 'pt-BR';
      speechSynthesis.speak(utterance);
      return true;
    }

    const SUGGESTIONS = {
      grok: ['sugTodayBrief', 'sugExplain', 'sugRoutine'],
      fun: ['sugRoast', 'sugFunFact', 'sugRoutine'],
      deepsearch: ['sugResearch', 'sugCompare', 'sugRoutine'],
      deepersearch: ['sugResearch', 'sugCompare', 'sugRoutine'],
      off: ['sugWhatCanYouDo', 'sugExplain', 'sugRoutine'],
    };
    const SUGGESTION_EMOJI = {
      sugTodayBrief: '📰', sugExplain: '💡', sugRoutine: '⏰', sugRoast: '🔥', sugFunFact: '🎲',
      sugResearch: '🔎', sugCompare: '⚖️', sugWhatCanYouDo: '✨',
    };

    let selectPanel = () => {};

    function SendGlyph() {
      return glyph(16, h('path', { d: 'M5 12h13M13 6l6 6-6 6', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }));
    }

    /** Avatar with an "online" presence dot, the way chat apps show a contact. */
    function PresenceAvatar({ avatar, size, title }) {
      return h('span', { className: 'grk-presenceWrap', style: { width: size, height: size } },
        h(Avatar, { avatar, size, title }),
        h('span', { className: 'grk-presence', 'aria-hidden': true, style: { width: Math.max(8, size / 6), height: Math.max(8, size / 6) } }));
    }

    function agentTint(agent) {
      return { '--grk-agent': agent && agent.avatar ? agent.avatar.color : '#a3a3a3' };
    }

    function Suggestions({ t, agent, disabled, onPick, limit }) {
      const keys = (SUGGESTIONS[agent.mode] || SUGGESTIONS.grok).slice(0, limit || 3);
      return h('div', { className: 'grk-sugs' }, keys.map((key) => h('button', {
        key, type: 'button', className: 'grk-sug', disabled, onClick: () => onPick(t(key)),
      }, h('span', { className: 'grk-sugIcon', 'aria-hidden': true }, SUGGESTION_EMOJI[key]), h('span', null, t(key)))));
    }

    function RoutineList({ t, agent, crew, busy, run, compact, setNotice }) {
      return h('ul', { className: 'grk-routines' }, agent.routines.map((routine) => h('li', { key: routine.id, className: 'grk-routine', 'data-enabled': routine.enabled ? 'true' : 'false' },
        h('div', { className: 'grk-routineText' },
          h('div', { className: 'grk-routineTitle' }, routine.title),
          h('div', { className: 'grk-muted' }, routineWhen(t, routine), routine.enabled ? '' : ` · ${t('paused')}`)),
        compact ? null : h('button', { type: 'button', className: 'grk-iconBtn', title: t('routineRunNow'), 'aria-label': `${t('routineRunNow')}: ${routine.title}`, disabled: busy !== '' || !crew.schedulerReady, onClick: () => { void run(`run-${routine.id}`, { action: 'run-routine', agentId: agent.id, routineId: routine.id }, () => setNotice(t('routineStarted', { title: routine.title }))); } }, '▶'),
        compact ? null : h('button', { type: 'button', className: 'grk-iconBtn', title: t('routineDelete'), 'aria-label': `${t('routineDelete')}: ${routine.title}`, disabled: busy !== '', onClick: () => { void run(`del-${routine.id}`, { action: 'delete-routine', agentId: agent.id, routineId: routine.id }); } }, '✕'),
        h(Toggle, { checked: routine.enabled, label: `${routine.title}: ${routine.enabled ? t('on') : t('off')}`, disabled: busy !== '', onChange: (value) => { void run(`tg-${routine.id}`, { action: 'update-routine', agentId: agent.id, routineId: routine.id, patch: { enabled: value } }); } }))));
    }

    /** Shared busy/error/notice handling for agent actions. */
    function useRunner(t) {
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const [notice, setNotice] = useState('');
      async function run(key, body, after) {
        setBusy(key);
        setError('');
        setNotice('');
        try {
          const result = await crewAct(body);
          if (after) await after(result);
          return result;
        } catch (failure) {
          setError(`${t('saveFailed')} ${failure.message}`);
          return null;
        } finally {
          setBusy('');
        }
      }
      return { busy, error, notice, setError, setNotice, run };
    }

    function AgentPanelBody({ t, agentId }) {
      const { crew, agent } = useAgent(agentId);
      const pid = useId();
      const voices = useVoices();
      const { busy, error, notice, setError, setNotice, run } = useRunner(t);
      const [editing, setEditing] = useState(false);
      const [addingRoutine, setAddingRoutine] = useState(false);
      const [message, setMessage] = useState('');
      const [confirmDelete, setConfirmDelete] = useState(false);

      async function openChat(fresh) {
        if (!workspaceNavigation()) { setError(t('navUnavailable')); return; }
        await run(fresh ? 'new' : 'open', { action: 'open-agent', agentId, fresh: fresh === true }, async (result) => {
          try {
            openSession(result.sessionId);
          } catch {
            // the home session no longer opens (deleted or archived): start a fresh one
            const again = await crewAct({ action: 'open-agent', agentId, fresh: true });
            openSession(again.sessionId);
          }
        });
      }

      async function ask(text) {
        const value = text.trim();
        if (value === '') return;
        const result = await run('ask', { action: 'ask-agent', agentId, text: value }, (r) => { try { openSession(r.sessionId); } catch { /* stay on the profile */ } });
        if (result) setMessage('');
      }

      if (!crew) return h('p', { className: 'grk-help', role: 'status' }, t('loading'));
      if (!agent) return h('p', { className: 'grk-empty' }, t('agentGone'));
      const offline = !crew.schedulerReady;

      return h('div', { className: 'grk-agentLayout', style: agentTint(agent) },
        h('div', { className: 'grk-agentMain' },
          h('header', { className: 'grk-heroCard' },
            h('div', { className: 'grk-heroRow' },
              h('div', { className: 'grk-heroAvatar' }, h(PresenceAvatar, { avatar: agent.avatar, size: 96, title: agent.name })),
              h('div', { style: { minWidth: 0 } },
                h('h1', { className: 'grk-heroName' }, agent.name),
                h('p', { className: 'grk-heroRole' }, agent.tagline || t(`mode_${agent.mode}_desc`)),
                h('div', { className: 'grk-chips' },
                  h('span', { className: 'grk-chip grk-chipOnline' }, h('span', { className: 'grk-dot', 'aria-hidden': true }), t('online')),
                  h('span', { className: 'grk-chip' }, `${MODE_EMOJI[agent.mode]} ${t(`mode_${agent.mode}`)}`),
                  agent.style !== 'default' ? h('span', { className: 'grk-chip' }, t(`style_${agent.style}`)) : null,
                  agent.sessions > 0 ? h('span', { className: 'grk-chip' }, t(agent.sessions === 1 ? 'chatCountOne' : 'chatCount', { n: agent.sessions })) : null))),
            h('div', { className: 'grk-heroActions' },
              h('button', { type: 'button', className: 'grk-btn grk-btnPrimary grk-btnLg', disabled: busy !== '' || offline, onClick: () => { void openChat(false); } }, t('agentChat')),
              h('button', { type: 'button', className: 'grk-btn grk-btnLg', disabled: busy !== '' || offline, onClick: () => { void openChat(true); } }, t('agentNewChat')),
              h('button', { type: 'button', className: 'grk-btn grk-btnGhost grk-btnLg', 'aria-expanded': editing ? 'true' : 'false', onClick: () => setEditing(!editing) }, t('agentEdit')))),
          error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
          notice ? h('div', { className: 'grk-toast', role: 'status' }, notice) : null,
          editing ? h('section', { className: 'grk-softCard' },
            h(AgentEditor, { t, crew, agent, onDone: () => setEditing(false), onCancel: () => setEditing(false) }),
            h('div', { className: 'grk-actions' }, confirmDelete
              ? [h('span', { key: 'q' }, t('agentDeleteConfirm', { name: agent.name })),
                h('button', { key: 'y', type: 'button', className: 'grk-btn grk-btnDanger', onClick: () => { void run('delete', { action: 'delete-agent', id: agent.id }); } }, t('agentDelete')),
                h('button', { key: 'n', type: 'button', className: 'grk-btn', onClick: () => setConfirmDelete(false) }, t('cancel'))]
              : h('button', { type: 'button', className: 'grk-btn grk-btnGhost grk-btnDanger', onClick: () => setConfirmDelete(true) }, t('agentDelete')))) : null,
          h('section', { className: 'grk-softCard grk-chatCard', 'aria-labelledby': `${pid}-last` },
            h('h2', { id: `${pid}-last`, className: 'grk-cardTitle' }, t('conversation')),
            agent.lastMessage
              ? h('div', { className: 'grk-bubbleRow' },
                h(Avatar, { avatar: agent.avatar, size: 32 }),
                h('div', { className: 'grk-bubbleCol' },
                  h('div', { className: 'grk-bubbleName' }, agent.name, h('span', { className: 'grk-bubbleTime' }, shortTime(agent.lastMessage.at))),
                  h('div', { className: 'grk-bubble' }, h('div', { className: 'grk-bubbleText' }, agent.lastMessage.text)),
                  h('button', { type: 'button', className: 'grk-link', onClick: () => { if (!speak(agent.lastMessage.text, agent.voice)) setNotice(t('voiceUnsupported')); } }, `🔊 ${t('voiceListen')}`)))
              : h('div', { className: 'grk-hello' },
                h(Avatar, { avatar: { ...agent.avatar, face: 'happy' }, size: 40 }),
                h('p', null, t('lastMessageEmpty', { name: agent.name }))),
            h('form', { className: 'grk-composer', onSubmit: (e) => { e.preventDefault(); void ask(message); } },
              h('input', { className: 'grk-composerInput', value: message, maxLength: 4000, placeholder: t('askPlaceholder', { name: agent.name }), 'aria-label': t('askPlaceholder', { name: agent.name }), onChange: (e) => setMessage(e.target.value) }),
              h('button', { type: 'submit', className: 'grk-send', 'aria-label': t('askSend'), title: t('askSend'), disabled: busy !== '' || message.trim() === '' || offline }, h(SendGlyph))),
            h(Suggestions, { t, agent, disabled: busy !== '' || offline, onPick: (text) => { void ask(text); } }))),
        h('aside', { className: 'grk-agentSide', 'aria-label': t('profile') },
          h('section', { className: 'grk-softCard', 'aria-labelledby': `${pid}-rt` },
            h('div', { className: 'grk-cardHead' },
              h('h2', { id: `${pid}-rt`, className: 'grk-cardTitle' }, t('routines')),
              h('button', { type: 'button', className: 'grk-link', onClick: () => setAddingRoutine(!addingRoutine) }, addingRoutine ? t('cancel') : `+ ${t('routineNew')}`)),
            offline ? h('p', { className: 'grk-muted' }, t('schedulerOff')) : null,
            addingRoutine ? h(RoutineForm, { t, agent, onDone: () => setAddingRoutine(false) }) : null,
            agent.routines.length === 0 && !addingRoutine ? h('p', { className: 'grk-muted' }, t('routinesEmpty', { name: agent.name })) : null,
            h(RoutineList, { t, agent, crew, busy, run, setNotice })),
          h('section', { className: 'grk-softCard', 'aria-labelledby': `${pid}-vc` },
            h('h2', { id: `${pid}-vc`, className: 'grk-cardTitle' }, t('voiceHeading')),
            h('div', { className: 'grk-row' },
              h('select', { className: 'grk-input', 'aria-label': t('voiceHeading'), value: agent.voice, onChange: (e) => { void run('voice', { action: 'update-agent', id: agent.id, patch: { voice: e.target.value } }); } },
                h('option', { value: '' }, t('voiceDefault')),
                agent.voice && !voices.some((v) => v.name === agent.voice) ? h('option', { value: agent.voice }, agent.voice) : null,
                voices.map((v) => h('option', { key: v.name, value: v.name }, `${v.name} (${v.lang})`))),
              h('button', { type: 'button', className: 'grk-btn', onClick: () => { if (!speak(t('voiceSample', { name: agent.name }), agent.voice)) setNotice(t('voiceUnsupported')); } }, t('voiceTest')))),
          h('section', { className: 'grk-softCard' },
            h('h2', { className: 'grk-cardTitle' }, t('agentPersona')),
            h('p', { className: 'grk-persona' }, agent.persona || t('agentPersonaEmpty')),
            h('p', { className: 'grk-muted grk-tip' }, t('agentCommandHint', { name: agent.name })))));
    }

    function makeAgentPanel(agentId) {
      return function AgentPanel({ t }) {
        return h('div', { className: 'grk-page' },
          h('style', null, STYLES + AGENT_STYLES),
          h('div', { className: 'grk-inner grk-innerWide' }, h(AgentPanelBody, { t, agentId })));
      };
    }

    /** The agent card in a chat's Session panel, next to the transcript. */
    function AgentSessionSection({ t, sessionId }) {
      const crew = useCrew();
      const { busy, error, notice, setNotice, run } = useRunner(t);
      const agentId = crew && crew.bindings ? crew.bindings[sessionId] : undefined;
      const agent = agentId ? crew.agents.find((a) => a.id === agentId) : null;
      if (!agent) return null;
      return h('div', { className: 'grk-sessionCard', style: agentTint(agent) },
        h('style', null, AGENT_STYLES),
        h('div', { className: 'grk-sessionHead' },
          h(PresenceAvatar, { avatar: agent.avatar, size: 44, title: agent.name }),
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('div', { className: 'grk-sessionName' }, agent.name),
            h('div', { className: 'grk-muted grk-ellipsis' }, agent.tagline || t(`mode_${agent.mode}`))),
          h('button', { type: 'button', className: 'grk-link', onClick: () => selectPanel(agentPanelId(agent.id)) }, t('profileOpen'))),
        error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'grk-muted', role: 'status' }, notice) : null,
        h(Suggestions, { t, agent, limit: 2, disabled: busy !== '' || !crew.schedulerReady, onPick: (text) => { void run('sug', { action: 'prompt-session', sessionId, text }); } }),
        agent.routines.length > 0 ? h('div', { className: 'grk-sessionBlock' },
          h('div', { className: 'grk-sessionLabel' }, t('routines')),
          h(RoutineList, { t, agent, crew, busy, run, compact: true, setNotice })) : null,
        agent.lastMessage ? h('button', { type: 'button', className: 'grk-link', style: { marginTop: 8 }, onClick: () => { if (!speak(agent.lastMessage.text, agent.voice)) setNotice(t('voiceUnsupported')); } }, `🔊 ${t('voiceListenLast')}`) : null);
    }

    /** A small "online" avatar beside the chat title, so the chat reads like a conversation with someone. */
    function AgentHeaderChip({ t, sessionId }) {
      const crew = useCrew();
      const agentId = crew && crew.bindings ? crew.bindings[sessionId] : undefined;
      const agent = agentId ? crew.agents.find((a) => a.id === agentId) : null;
      if (!agent) return null;
      return h('button', { type: 'button', className: 'grk-headChip', title: t('profileOpenOf', { name: agent.name }), onClick: () => selectPanel(agentPanelId(agent.id)) },
        h('style', null, HEAD_STYLES),
        h(PresenceAvatar, { avatar: agent.avatar, size: 20 }),
        h('span', null, agent.name),
        h('span', { className: 'grk-headOnline' }, t('online')));
    }

    const HEAD_STYLES = `
.grk-headChip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px 0 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; }
.grk-headChip:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-headOnline { color: #16a34a; font-size: 11px; }
.grk-presenceWrap { position: relative; display: inline-block; flex: none; }
.grk-presence { position: absolute; right: 2%; bottom: 2%; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 2px var(--dsw-alias-bg-base); }
`;

    const AGENT_STYLES = `
.grk-innerWide { max-width: 1160px; }
.grk-agentLayout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 20px; padding-top: 24px; }
[data-platform='darwin'] .grk-agentLayout { padding-top: calc(24px + var(--dsh-frame-top-clearance, 0px)); }
@media (max-width: 920px) { .grk-agentLayout { grid-template-columns: minmax(0, 1fr); } }
.grk-agentMain, .grk-agentSide { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.grk-softCard { padding: 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 20px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px rgba(15,23,42,.04), 0 8px 24px rgba(15,23,42,.04); }
.grk-cardHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.grk-cardTitle { margin: 0 0 10px; font-size: 13px; font-weight: 600; letter-spacing: .02em; color: var(--dsw-alias-label-secondary); text-transform: uppercase; }
.grk-cardHead .grk-cardTitle { margin: 0; }
.grk-heroCard { position: relative; overflow: hidden; padding: 28px 24px 20px; border-radius: 24px; border: 1px solid var(--dsw-alias-border-l1);
  background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--grk-agent) 34%, transparent) 0%, transparent 60%), radial-gradient(100% 120% at 100% 100%, color-mix(in srgb, var(--grk-agent) 16%, transparent) 0%, transparent 55%), var(--dsw-alias-bg-layer-1); }
.grk-heroRow { display: flex; gap: 20px; align-items: center; }
.grk-heroAvatar { flex: none; padding: 6px; border-radius: 50%; background: color-mix(in srgb, var(--dsw-alias-bg-base) 70%, transparent); box-shadow: 0 10px 30px color-mix(in srgb, var(--grk-agent) 35%, transparent); animation: grk-bob 4.5s ease-in-out infinite; }
@keyframes grk-bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-4px) } }
@media (prefers-reduced-motion: reduce) { .grk-heroAvatar { animation: none; } }
.grk-heroName { margin: 0; font-size: 28px; line-height: 34px; font-weight: 650; letter-spacing: -.01em; }
.grk-heroRole { margin: 2px 0 0; font-size: 15px; color: var(--dsw-alias-label-secondary); }
.grk-heroActions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.grk-chipOnline { display: inline-flex; align-items: center; gap: 6px; color: #15803d; background: color-mix(in srgb, #22c55e 14%, transparent); }
.grk-presenceWrap { position: relative; display: inline-block; flex: none; }
.grk-presence { position: absolute; right: 4%; bottom: 4%; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 2px var(--dsw-alias-bg-layer-1); }
.grk-btnLg { height: 38px; padding: 0 18px; font-size: 14px; }
.grk-btnGhost { background: transparent; border-color: transparent; }
.grk-toast { padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, #22c55e 12%, var(--dsw-alias-bg-layer-1)); font-size: 13px; }
.grk-chatCard { display: flex; flex-direction: column; gap: 14px; }
.grk-bubbleRow { display: flex; gap: 10px; align-items: flex-start; }
.grk-bubbleCol { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.grk-bubbleName { font-size: 13px; font-weight: 600; display: flex; gap: 8px; align-items: baseline; }
.grk-bubbleTime { font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.grk-bubble { max-width: 100%; padding: 10px 14px; border-radius: 4px 18px 18px 18px; background: color-mix(in srgb, var(--grk-agent) 12%, var(--dsw-alias-bg-layer-2)); }
.grk-bubbleText { white-space: pre-wrap; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; font-size: 14px; line-height: 1.55; }
.grk-hello { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 16px; background: var(--dsw-alias-bg-layer-2); }
.grk-hello p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.grk-composer { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 16px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-base); transition: border-color .15s, box-shadow .15s; }
.grk-composer:focus-within { border-color: color-mix(in srgb, var(--grk-agent) 60%, var(--dsw-alias-border-l2)); box-shadow: 0 0 0 4px color-mix(in srgb, var(--grk-agent) 16%, transparent); }
.grk-composerInput { flex: 1; min-width: 0; height: 34px; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 14px; }
.grk-send { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex: none; border: 0; border-radius: 50%; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); cursor: pointer; }
.grk-send:disabled { opacity: .35; cursor: default; }
.grk-send:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-sugs { display: flex; flex-wrap: wrap; gap: 8px; }
.grk-sug { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-base); color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; transition: background .15s, transform .15s; }
.grk-sug:disabled { opacity: .55; cursor: default; }
.grk-sugIcon { flex: none; }
@media (hover: hover) { .grk-sug:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); transform: translateY(-1px); } }
.grk-sug:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-link { padding: 0; border: 0; background: none; color: var(--dsw-alias-brand-primary); font: inherit; font-size: 12px; cursor: pointer; }
.grk-link:focus-visible, .grk-iconBtn:focus-visible, .grk-toggle:focus-visible, .grk-swatch:focus-visible, .grk-faceBtn:focus-visible, .grk-day:focus-visible, .grk-crewCard:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-routines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.grk-routine { display: flex; align-items: center; gap: 6px; padding: 10px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.grk-routine:first-child { border-top: 0; }
.grk-routine[data-enabled='false'] .grk-routineTitle { color: var(--dsw-alias-label-secondary); }
.grk-routineText { flex: 1; min-width: 0; }
.grk-routineTitle { font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grk-iconBtn { width: 26px; height: 26px; flex: none; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11px; cursor: pointer; }
@media (hover: hover) { .grk-iconBtn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); } }
.grk-toggle { position: relative; width: 36px; height: 22px; flex: none; padding: 0; border: 0; border-radius: 999px; background: var(--dsw-alias-border-l2); cursor: pointer; transition: background .2s; }
.grk-toggle[aria-checked='true'] { background: #22c55e; }
.grk-knob { position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s; }
.grk-toggle[aria-checked='true'] .grk-knob { transform: translateX(14px); }
.grk-days { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.grk-day { min-width: 34px; height: 28px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; text-transform: capitalize; }
.grk-day[aria-pressed='true'] { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); border-color: transparent; }
.grk-card { margin-top: 10px; padding: 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-base); }
.grk-picker { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; }
.grk-pickPreview { padding: 10px; border-radius: 24px; background: var(--dsw-alias-bg-layer-2); }
.grk-pickRows { display: flex; flex-direction: column; gap: 8px; }
.grk-swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.grk-swatch { width: 24px; height: 24px; padding: 0; border: 2px solid transparent; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0,0,0,.12) inset; cursor: pointer; }
.grk-swatch[aria-checked='true'] { border-color: var(--dsw-alias-label-primary); }
.grk-faceBtn { padding: 3px; border: 1px solid transparent; border-radius: 10px; background: transparent; cursor: pointer; }
.grk-faceBtn[aria-checked='true'] { border-color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.grk-grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 12px; }
.grk-persona { white-space: pre-wrap; margin: 0; font-size: 13px; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
.grk-tip { margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
.grk-crewGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.grk-crewCard { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; color: inherit; font: inherit; text-align: left; cursor: pointer;
  background: linear-gradient(135deg, color-mix(in srgb, var(--grk-agent, #a3a3a3) 14%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1) 70%); transition: transform .15s, box-shadow .15s; }
@media (hover: hover) { .grk-crewCard:hover { transform: translateY(-1px); box-shadow: 0 8px 24px rgba(15,23,42,.08); } }
.grk-crewText { display: flex; flex-direction: column; min-width: 0; }
.grk-crewName { font-weight: 600; }
.grk-crewLine { font-size: 12px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grk-crewNew { justify-content: center; border-style: dashed; background: transparent; color: var(--dsw-alias-label-secondary); }
.grk-plus { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); font-size: 18px; }
.grk-sessionCard { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, var(--grk-agent) 16%, transparent), transparent 70%); }
.grk-sessionHead { display: flex; align-items: center; gap: 10px; }
.grk-sessionName { font-weight: 600; font-size: 14px; }
.grk-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grk-sessionCard .grk-sug { width: 100%; font-size: 12px; padding: 7px 10px; background: var(--dsw-alias-bg-base); }
.grk-sessionBlock { margin-top: 2px; }
.grk-sessionCard .grk-muted { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-sessionCard .grk-link { align-self: flex-start; }
.grk-sessionLabel { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; color: var(--dsw-alias-label-secondary); }
select.grk-input { padding-right: 6px; }
`;


    /* ================= Bot settings: manager, import/export, sidebar layout ================= */

    function downloadJson(filename, data) {
      const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function slug(text) {
      return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent';
    }

    function AgentManager({ t }) {
      const crew = useCrew();
      const { busy, error, notice, setError, setNotice, run } = useRunner(t);
      const [creating, setCreating] = useState(false);
      const [editingId, setEditingId] = useState('');
      const [confirmId, setConfirmId] = useState('');
      const [onConflict, setOnConflict] = useState('rename');
      const fileId = useId();
      if (!crew) return h('p', { className: 'grk-help', role: 'status' }, t('loading'));

      async function exportAgents(ids, filename) {
        await run('export', { action: 'export-agents', ids }, (result) => downloadJson(filename, result.profiles));
      }

      async function importFile(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > 250 * 1024) { setError(t('importTooBig')); return; }
        const text = await file.text();
        // Send parsed JSON so the body is not inflated by re-escaping a JSON string;
        // unparseable text goes as-is so the host reports the error.
        let data = text;
        try { data = JSON.parse(text); } catch { /* host answers "not valid JSON" */ }
        await run('import', { action: 'import-agents', data, onConflict }, (result) => {
          const r = result.imported;
          const parts = [];
          if (r.created.length) parts.push(t('importCreated', { names: r.created.join(', ') }));
          if (r.renamed.length) parts.push(t('importRenamed', { names: r.renamed.join(', ') }));
          if (r.replaced.length) parts.push(t('importReplaced', { names: r.replaced.join(', ') }));
          if (r.skipped.length) parts.push(t('importSkipped', { names: r.skipped.join(', ') }));
          setNotice(parts.join(' · ') || t('importNothing'));
        });
      }

      const full = crew.agents.length >= crew.limits.agents;
      return h('div', { className: 'grk-mgr' },
        h('div', { className: 'grk-mgrToolbar' },
          h('button', { type: 'button', className: 'grk-btn grk-btnPrimary', disabled: full, 'aria-expanded': creating ? 'true' : 'false', onClick: () => { setCreating(!creating); setEditingId(''); } }, `+ ${t('agentNew')}`),
          h('label', { className: 'grk-btn', htmlFor: fileId, 'aria-disabled': busy !== '' ? 'true' : undefined }, `⬆ ${t('importProfiles')}`),
          h('input', { id: fileId, type: 'file', accept: 'application/json,.json', className: 'grk-visuallyHidden', onChange: (e) => { void importFile(e); } }),
          h('button', { type: 'button', className: 'grk-btn', disabled: busy !== '' || crew.agents.length === 0, onClick: () => { void exportAgents(null, 'grok-mode-agents.json'); } }, `⬇ ${t('exportAll')}`),
          h('label', { className: 'grk-conflict' }, h('span', null, t('importConflict')),
            h('select', { className: 'grk-input', value: onConflict, onChange: (e) => setOnConflict(e.target.value) },
              crew.options.conflicts.map((mode) => h('option', { key: mode, value: mode }, t(`conflict_${mode}`))))),
          h('span', { className: 'grk-muted', style: { marginLeft: 'auto' } }, t('crewCount', { n: crew.agents.length, max: crew.limits.agents }))),
        error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'grk-toast', role: 'status' }, notice) : null,
        creating ? h('div', { className: 'grk-softCard' }, h(AgentEditor, {
          t, crew, agent: null, onCancel: () => setCreating(false),
          onDone: (agent) => { setCreating(false); if (agent) setNotice(t('agentCreated', { name: agent.name })); },
        })) : null,
        h('ul', { className: 'grk-mgrList' }, crew.agents.map((agent) => h('li', { key: agent.id, className: 'grk-mgrItem', style: agentTint(agent) },
          h('div', { className: 'grk-mgrRow' },
            h(PresenceAvatar, { avatar: agent.avatar, size: 40 }),
            h('div', { className: 'grk-mgrMain' },
              h('div', { className: 'grk-mgrName' }, agent.name),
              h('div', { className: 'grk-muted grk-ellipsis' }, agent.tagline || t(`mode_${agent.mode}_desc`))),
            h('div', { className: 'grk-mgrChips' },
              h('span', { className: 'grk-chip' }, `${MODE_EMOJI[agent.mode]} ${t(`mode_${agent.mode}`)}`),
              h('span', { className: 'grk-chip' }, t(`style_${agent.style}`)),
              h('span', { className: 'grk-chip' }, t(agent.routines.length === 1 ? 'routineCountOne' : 'routineCount', { n: agent.routines.length })),
              agent.voice ? h('span', { className: 'grk-chip', title: agent.voice }, '🎙️') : null),
            h('div', { className: 'grk-mgrActions' },
              h('button', { type: 'button', className: 'grk-btn grk-btnSm', onClick: () => selectPanel(agentPanelId(agent.id)) }, t('profileOpen')),
              h('button', { type: 'button', className: 'grk-btn grk-btnSm', 'aria-expanded': editingId === agent.id ? 'true' : 'false', onClick: () => { setEditingId(editingId === agent.id ? '' : agent.id); setCreating(false); } }, t('agentEdit')),
              h('button', { type: 'button', className: 'grk-btn grk-btnSm', title: t('exportOne', { name: agent.name }), 'aria-label': t('exportOne', { name: agent.name }), disabled: busy !== '', onClick: () => { void exportAgents([agent.id], `grok-mode-agent-${slug(agent.name)}.json`); } }, t('export')),
              h('button', { type: 'button', className: 'grk-btn grk-btnSm', title: t('duplicateOne', { name: agent.name }), 'aria-label': t('duplicateOne', { name: agent.name }), disabled: busy !== '' || full, onClick: () => { void run('dup', { action: 'duplicate-agent', id: agent.id }, (r) => setNotice(t('duplicated', { name: r.agent.name }))); } }, t('duplicate')),
              confirmId === agent.id
                ? [h('button', { key: 'y', type: 'button', className: 'grk-btn grk-btnSm grk-btnDangerSolid', disabled: busy !== '', onClick: () => { void run('del', { action: 'delete-agent', id: agent.id }, () => { setConfirmId(''); setNotice(t('deleted', { name: agent.name })); }); } }, t('confirmDelete')),
                  h('button', { key: 'n', type: 'button', className: 'grk-btn grk-btnSm', onClick: () => setConfirmId('') }, t('cancel'))]
                : h('button', { type: 'button', className: 'grk-btn grk-btnSm grk-btnDanger', 'aria-label': t('deleteOne', { name: agent.name }), onClick: () => setConfirmId(agent.id) }, t('delete')))),
          editingId === agent.id ? h('div', { className: 'grk-mgrEdit' }, h(AgentEditor, { t, crew, agent, onDone: () => { setEditingId(''); setNotice(t('savedAgent', { name: agent.name })); }, onCancel: () => setEditingId('') })) : null))),
        h('p', { className: 'grk-muted', style: { marginTop: 12 } }, t('toolsHint')));
    }

    const SIDEBAR_SCOPE = '[data-plugin="@deepseek-ai/dsh-client-ui-sidebar"]';
    /**
     * The native sidebar's CSS-module classes keep readable suffixes (`_panelRow`, `_sessionRow`),
     * so layouts match on those suffixes inside the sidebar plugin's own root.
     */
    function sidebarCss(layout) {
      const S = SIDEBAR_SCOPE;
      if (layout === 'standard') return '';
      const compact = `
${S} [class*="_newSessionRow"] { margin-bottom: 4px; }
${S} [class*="_newSession"]:is(button) { height: 32px; min-height: 32px; }
${S} [class*="_panelList"] { gap: 0 !important; margin-bottom: 4px !important; }
${S} [class*="_panelEntry"], ${S} [class*="_panelRow"] { height: 28px; min-height: 28px; }
${S} [class*="_panelTitle"] { font-size: 13px; }
${S} [class*="_sectionHeader"] { height: 30px; min-height: 30px; }
${S} [class*="_projectRow"], ${S} [class*="_sessionRow"] { height: 28px; min-height: 28px; font-size: 13px; }
${S} [class*="_sessionOverflowButton"] { height: 26px; min-height: 26px; }
${S} [class*="_triggerRow"], ${S} [class*="_trigger"]:is(button) { height: 28px; min-height: 28px; }
`;
      if (layout === 'compact') return compact;
      return `${compact}
${S} nav[class*="_panelList"]:has([class*="_panelEntryWide"]) { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 4px; row-gap: 2px !important; }
${S} nav[class*="_panelList"]:has([class*="_panelEntryWide"]) > * { min-width: 0; }
${S} nav[class*="_panelList"] [class*="_panelRow"] { padding-right: 4px; }
${S} nav[class*="_panelList"] .grk-trailText { display: none; }
${S} nav[class*="_panelList"] .grk-trail { margin-left: 2px; }
${S} nav[class*="_panelList"] [class*="_moreAnchor"] { grid-column: 1 / -1; }
`;
    }

    function applySidebarLayout(layout) {
      if (typeof document === 'undefined') return;
      let tag = document.getElementById('grk-sidebar-layout');
      if (!tag) {
        tag = document.createElement('style');
        tag.id = 'grk-sidebar-layout';
        document.head.appendChild(tag);
      }
      tag.textContent = sidebarCss(layout);
      document.documentElement.dataset.grkSidebar = layout;
    }

    const LAYOUT_PREVIEW = { standard: [32, 32, 32, 32, 32], compact: [26, 26, 26, 26, 26, 26], grid: 'grid' };

    function SidebarSettings({ t }) {
      const crew = useCrew();
      const { busy, error, run } = useRunner(t);
      if (!crew) return h('p', { className: 'grk-help', role: 'status' }, t('loading'));
      const current = crew.ui ? crew.ui.sidebar : 'standard';
      return h('div', null,
        h('p', { className: 'grk-help' }, t('sidebarHelp')),
        h('div', { className: 'grk-layouts', role: 'radiogroup', 'aria-label': t('sidebarHeading') }, crew.options.sidebarLayouts.map((layout) => h('button', {
          key: layout, type: 'button', role: 'radio', className: 'grk-layout', 'aria-checked': current === layout ? 'true' : 'false', disabled: busy !== '',
          onClick: () => { if (current !== layout) void run('layout', { action: 'set-sidebar-layout', layout }); },
        },
        h('span', { className: 'grk-layoutPreview', 'aria-hidden': true, 'data-layout': layout },
          LAYOUT_PREVIEW[layout] === 'grid'
            ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => h('span', { key: i, className: 'grk-lpTile' }))
            : LAYOUT_PREVIEW[layout].map((height, i) => h('span', { key: i, className: 'grk-lpRow', style: { height: height / 4 } }))),
        h('span', { className: 'grk-modeName' }, t(`layout_${layout}`), current === layout ? h('span', { className: 'grk-badge' }, t('active')) : null),
        h('span', { className: 'grk-modeDesc' }, t(`layout_${layout}_desc`))))),
        error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
        h('p', { className: 'grk-muted', style: { marginTop: 12 } }, t('sidebarNote')));
    }

    const MANAGER_STYLES = `
.grk-tabs { display: flex; gap: 4px; margin-top: 18px; padding: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); width: fit-content; max-width: 100%; overflow-x: auto; }
.grk-tab { height: 32px; padding: 0 16px; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.grk-tab[aria-selected='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 3px rgba(15,23,42,.1); }
.grk-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-mgr { display: flex; flex-direction: column; gap: 12px; margin-top: 18px; }
.grk-mgrToolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.grk-conflict { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-conflict .grk-input { height: 32px; flex: none; width: auto; }
.grk-visuallyHidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
label.grk-btn:focus-within { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-mgrList { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.grk-mgrItem { border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; background: linear-gradient(90deg, color-mix(in srgb, var(--grk-agent) 10%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1) 45%); }
.grk-mgrRow { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 14px; }
.grk-mgrMain { flex: 1 1 180px; min-width: 0; }
.grk-mgrName { font-weight: 600; }
.grk-mgrChips { display: flex; flex-wrap: wrap; gap: 4px; }
.grk-mgrActions { display: flex; flex-wrap: wrap; gap: 4px; }
.grk-mgrEdit { padding: 4px 16px 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.grk-btnSm { height: 28px; padding: 0 10px; font-size: 12px; }
.grk-btnDangerSolid { background: var(--dsw-alias-state-error-primary); border-color: transparent; color: #fff; }
.grk-layouts { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
.grk-layout { display: flex; flex-direction: column; gap: 6px; padding: 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 18px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.grk-layout[aria-checked='true'] { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary) inset; }
.grk-layout:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-layoutPreview { display: flex; flex-direction: column; gap: 3px; height: 56px; padding: 8px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.grk-layoutPreview[data-layout='grid'] { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 7px; gap: 3px; }
.grk-lpRow, .grk-lpTile { display: block; border-radius: 3px; background: color-mix(in srgb, var(--dsw-alias-label-secondary) 35%, transparent); }
`;

    let lastTab = 'agents';

    function Panel({ t }) {
      const [state, setState] = useState(null);
      const [phase, setPhase] = useState('loading');
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const [draft, setDraft] = useState('');
      const [filter, setFilter] = useState('');
      const [confirmClear, setConfirmClear] = useState(false);
      const [copied, setCopied] = useState('');
      const [tab, setTabState] = useState(lastTab);
      const setTab = (next) => { lastTab = next; setTabState(next); };
      const id = useId();

      const load = useCallback(async () => {
        setPhase('loading');
        try {
          setState(await callApi('GET'));
          setPhase('ready');
        } catch {
          setPhase('error');
        }
      }, []);

      useEffect(() => { void load(); }, [load]);

      async function act(body) {
        setBusy(true);
        setError('');
        try {
          const next = await callApi('POST', body);
          setState(next);
          setCrew(next.crew);
          return true;
        } catch (failure) {
          setError(`${t('saveFailed')} ${failure.message}`);
          return false;
        } finally {
          setBusy(false);
        }
      }

      async function addMemory(event) {
        event.preventDefault();
        const text = draft.trim();
        if (text === '') return;
        if (await act({ action: 'remember', text })) setDraft('');
      }

      async function copyIdea(text, key) {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(key);
          setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1600);
        } catch {
          setCopied('');
        }
      }

      let body;
      if (phase === 'loading' && state === null) {
        body = h('p', { className: 'grk-help', role: 'status' }, t('loading'));
      } else if (phase === 'error' && state === null) {
        body = h('div', { className: 'grk-alert', role: 'alert' }, t('loadFailed'), ' ',
          h('button', { type: 'button', className: 'grk-btn', onClick: () => { void load(); } }, t('retry')));
      } else {
        const needle = filter.trim().toLowerCase();
        const memories = state.memories.filter((m) => needle === '' || m.text.toLowerCase().includes(needle) || m.tags.some((tag) => tag.includes(needle)));
        body = [
          state.privateMode ? h('div', { key: 'banner', className: 'grk-banner', role: 'status' },
            h('span', null, '🕶️ ', t('privateBanner')),
            h('button', { type: 'button', className: 'grk-btn', disabled: busy, onClick: () => { void act({ action: 'set-private', value: false }); } }, t('privateOff'))) : null,
          tab !== 'agents' ? null : h(AgentManager, { key: 'mgr', t }),
          tab !== 'appearance' ? null : h('section', { key: 'appearance', className: 'grk-section' }, h(SidebarSettings, { t })),
          tab !== 'persona' ? null : h('section', { key: 'modes', className: 'grk-section', 'aria-labelledby': `${id}-modes` },
            h('h2', { id: `${id}-modes`, className: 'grk-h2' }, t('modesHeading')),
            h('p', { className: 'grk-help' }, t('modesHelp')),
            h('div', { className: 'grk-modes', role: 'radiogroup', 'aria-labelledby': `${id}-modes` },
              MODE_ORDER.map((mode) => h('button', {
                key: mode, type: 'button', role: 'radio', className: 'grk-mode',
                'aria-checked': state.mode === mode ? 'true' : 'false', disabled: busy,
                onClick: () => { if (state.mode !== mode) void act({ action: 'set-mode', mode }); },
              },
              h('span', { className: 'grk-modeName' },
                h('span', { 'aria-hidden': true }, MODE_EMOJI[mode]), t(`mode_${mode}`),
                state.mode === mode ? h('span', { className: 'grk-badge' }, t('active')) : null),
              h('span', { className: 'grk-modeDesc' }, t(`mode_${mode}_desc`)))))),
          tab !== 'persona' ? null : h('section', { key: 'style', className: 'grk-section', 'aria-labelledby': `${id}-style` },
            h('h2', { id: `${id}-style`, className: 'grk-h2' }, t('styleHeading')),
            h('p', { className: 'grk-help' }, t('styleHelp')),
            h('div', { className: 'grk-segs', role: 'radiogroup', 'aria-labelledby': `${id}-style` },
              STYLE_ORDER.map((style) => h('button', {
                key: style, type: 'button', role: 'radio', className: 'grk-seg',
                'aria-checked': state.style === style ? 'true' : 'false', disabled: busy,
                onClick: () => { if (state.style !== style) void act({ action: 'set-style', style }); },
              }, t(`style_${style}`)))),
            h('label', { className: 'grk-check' },
              h('input', { type: 'checkbox', checked: state.followUps, disabled: busy || state.mode === 'off' || state.style === 'concise', onChange: (e) => { void act({ action: 'set-follow-ups', value: e.target.checked }); } }),
              t('followUps')),
            h('label', { className: 'grk-check' },
              h('input', { type: 'checkbox', role: 'switch', checked: state.privateMode, disabled: busy, onChange: (e) => { void act({ action: 'set-private', value: e.target.checked }); } }),
              h('span', null, t('privateLabel'), h('span', { className: 'grk-checkHelp' }, t('privateHelp'))))),
          tab !== 'persona' ? null : h('section', { key: 'instructions', className: 'grk-section', 'aria-labelledby': `${id}-instr` },
            h('h2', { id: `${id}-instr`, className: 'grk-h2' }, t('instructionsHeading')),
            h('p', { className: 'grk-help' }, t('instructionsHelp')),
            h(Instructions, { t, state, busy, act, id })),
          tab !== 'memory' ? null : h('section', { key: 'memory', className: 'grk-section', 'aria-labelledby': `${id}-memory` },
            h('h2', { id: `${id}-memory`, className: 'grk-h2' }, t('memoryHeading'),
              h('span', { className: 'grk-count' }, t('memoryCount', { n: state.memories.length }))),
            h('p', { className: 'grk-help' }, t('memoryHelp')),
            h('form', { className: 'grk-row', onSubmit: addMemory },
              h('input', { className: 'grk-input', value: draft, maxLength: state.limits.memoryChars, placeholder: t('memoryPlaceholder'), 'aria-label': t('memoryPlaceholder'), disabled: state.privateMode, onChange: (e) => setDraft(e.target.value) }),
              h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || state.privateMode || draft.trim() === '' }, t('memoryAdd'))),
            state.memories.length > 3 ? h('div', { className: 'grk-row', style: { marginTop: 8 } },
              h('input', { className: 'grk-input', type: 'search', value: filter, placeholder: t('memoryFilter'), 'aria-label': t('memoryFilter'), onChange: (e) => setFilter(e.target.value) })) : null,
            state.memories.length === 0
              ? h('p', { className: 'grk-empty', style: { marginTop: 12 } }, t('memoryEmpty'))
              : memories.length === 0
                ? h('p', { className: 'grk-empty', style: { marginTop: 12 } }, t('memoryNoMatch'))
                : h('ul', { className: 'grk-list' }, memories.map((memory) => h(MemoryItem, { key: `${memory.id}:${memory.updatedAt}`, t, memory, busy, act, privateMode: state.privateMode }))),
            state.memories.length > 0 ? (confirmClear
              ? h('div', { className: 'grk-actions', role: 'group' },
                h('span', null, t('memoryClearConfirm', { n: state.memories.length })),
                h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, onClick: async () => { await act({ action: 'clear-memories' }); setConfirmClear(false); } }, t('memoryClearYes')),
                h('button', { type: 'button', className: 'grk-btn', onClick: () => setConfirmClear(false) }, t('cancel')))
              : h('div', { className: 'grk-actions' },
                h('button', { type: 'button', className: 'grk-btn', onClick: () => exportMemories(state.memories) }, t('memoryExport')),
                h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, onClick: () => setConfirmClear(true) }, t('memoryClear')))) : null),
          tab !== 'persona' ? null : h('section', { key: 'ideas', className: 'grk-section', 'aria-labelledby': `${id}-ideas` },
            h('h2', { id: `${id}-ideas`, className: 'grk-h2' }, t('ideasHeading')),
            h('p', { className: 'grk-help' }, t('ideasHelp')),
            h('div', { className: 'grk-ideas' }, IDEAS.map((key) => h('button', {
              key, type: 'button', className: 'grk-idea', onClick: () => { void copyIdea(t(key), key); },
            }, copied === key ? `✓ ${t('copied')}` : t(key))))),
        ];
      }

      const chips = state === null ? null : h('div', { className: 'grk-chips' },
        h('span', { className: 'grk-chip' }, `${MODE_EMOJI[state.mode]} ${t(`mode_${state.mode}`)}`),
        h('span', { className: 'grk-chip' }, t(`style_${state.style}`)),
        h('span', { className: 'grk-chip' }, t('memoryCount', { n: state.memories.length })),
        state.privateMode ? h('span', { className: 'grk-chip' }, `🕶️ ${t('privateLabel')}`) : null);

      return h('div', { className: 'grk-page', 'aria-busy': busy || phase === 'loading' ? 'true' : undefined },
        h('style', null, STYLES + AGENT_STYLES + MANAGER_STYLES),
        h('div', { className: 'grk-inner' },
          h('div', { className: 'grk-head' },
            h('h1', { className: 'grk-title' }, h(SparkGlyph, { size: 20 }), t('title')),
            h('p', { className: 'grk-sub' }, t('subtitle')),
            chips),
          h('div', { className: 'grk-tabs', role: 'tablist', 'aria-label': t('title') }, PANEL_TABS.map((key) => h('button', {
            key, type: 'button', role: 'tab', className: 'grk-tab', id: `${id}-tab-${key}`, 'aria-selected': tab === key ? 'true' : 'false',
            'aria-controls': `${id}-tabpanel`, onClick: () => setTab(key),
          }, t(`tab_${key}`)))),
          error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
          h('div', { id: `${id}-tabpanel`, role: 'tabpanel', 'aria-labelledby': `${id}-tab-${tab}` }, body)));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', en);
          const disposePt = ctx.locale.register(NS, 'pt', pt);
          return () => {
            disposeEn();
            disposePt();
          };
        }, 'grok-mode: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Panel));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          locale: NS,
          label: () => t('panel'),
        }, PanelIcon));

        getService = (name) => { try { return typeof ctx.get === 'function' ? ctx.get(name) || null : null; } catch { return null; } };
        if (typeof ctx.plugin === 'function') {
          ctx.plugin({
            name: 'grok-mode-navigation',
            inject: ['uiWorkspace'],
            apply(sub) {
              navigation = sub.uiWorkspace;
              sub.effect(() => () => { navigation = null; }, 'grok-mode: workspace navigation');
            },
          });
        }
        ctx.effect(() => {
          void refreshCrew();
          const timer = setInterval(() => { if (document.visibilityState !== 'hidden') void refreshCrew(); }, 8000);
          return () => clearInterval(timer);
        }, 'grok-mode: crew refresh');

        /** Keep one registration per agent in `slot`, re-registering when `signature` changes. */
        function perAgent(slot, register, signature) {
          ctx.slots.inject(slot, () => {
            const live = new Map();
            const sync = (crew) => {
              const agents = crew ? crew.agents : [];
              const wanted = new Map(agents.map((agent, index) => [agent.id, { agent, index, sig: signature(agent, index) }]));
              for (const [id, entry] of live) {
                if (!wanted.has(id) || wanted.get(id).sig !== entry.sig) { entry.dispose(); live.delete(id); }
              }
              for (const [id, want] of wanted) {
                if (!live.has(id)) live.set(id, { sig: want.sig, dispose: register(want.agent, want.index) });
              }
            };
            sync(crewStore.data);
            crewStore.listeners.add(sync);
            return () => {
              crewStore.listeners.delete(sync);
              for (const entry of live.values()) entry.dispose();
              live.clear();
            };
          });
        }
        ctx.effect(() => {
          const onCrew = (crew) => applySidebarLayout(crew && crew.ui ? crew.ui.sidebar : 'standard');
          if (crewStore.data) onCrew(crewStore.data);
          crewStore.listeners.add(onCrew);
          return () => {
            crewStore.listeners.delete(onCrew);
            const tag = typeof document !== 'undefined' ? document.getElementById('grk-sidebar-layout') : null;
            if (tag) tag.remove();
            if (typeof document !== 'undefined') delete document.documentElement.dataset.grkSidebar;
          };
        }, 'grok-mode: sidebar layout');
        selectPanel = (id) => {
          let layout = null;
          try { layout = ctx.layout || getService('layout'); } catch { layout = getService('layout'); }
          try { if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(id); } catch { /* panel not registered yet */ }
        };
        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id: 'grok-mode-agent',
          order: -20,
          locale: NS,
          label: () => t('agentPanelSection'),
        }, AgentSessionSection));
        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'grok-mode-agent',
          order: -20,
          locale: NS,
        }, AgentHeaderChip));
        perAgent('main', (agent) => ctx.slots.register({ name: 'main', key: agentPanelId(agent.id), locale: NS }, makeAgentPanel(agent.id)), () => '');
        perAgent('sidebar.panellist', (agent, index) => ctx.slots.register({
          name: 'sidebar.panellist',
          id: agentPanelId(agent.id),
          order: 5 + (index + 1) / 100,
          locale: NS,
          label: agent.name,
        }, makeAgentIcon(agent.id)), (agent, index) => `${agent.name}|${index}`);
        perAgent('sidebar.panellist.trailing', (agent) => ctx.slots.register({
          name: 'sidebar.panellist.trailing',
          id: agentPanelId(agent.id),
          locale: NS,
        }, makeAgentTrailing(agent.id)), () => '');
      },
    };
  },
});
