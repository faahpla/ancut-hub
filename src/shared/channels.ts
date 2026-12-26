/**
 * Nomes de canal IPC — valores de RUNTIME.
 *
 * Este arquivo NÃO pode importar nada. O preload importa daqui, e qualquer
 * dependência puxada junto (zod & cia) infla o bundle do preload — lição
 * paga no Dangai, onde o preload foi de 0,5 kB pra 132 kB.
 * Os tipos (que somem na compilação) moram em ./types.ts.
 */

export const CH = {
  /** Renderer → main: dispara uma análise. Devolve o runId. */
  analysisStart: 'analysis:start',
  /** Renderer → main: cancelamento cooperativo do run atual. */
  analysisCancel: 'analysis:cancel',
  /** Renderer → main: acha os cortes do próximo da fila por trás. */
  analysisAdiantar: 'analysis:adiantar',
  /** Fecha o Modo Descoberta com os nomes dados pelo usuário. */
  commitDiscovery: 'analysis:commit-discovery',
  /** Main → renderer: stream de eventos do pipeline Python. */
  analysisEvent: 'analysis:event',

  /** Renderer → main: abre seletor de arquivo/pasta. */
  pickVideo: 'dialog:pick-video',
  /** Vários de uma vez — é o gesto de quem vai encher a fila. */
  pickVideos: 'dialog:pick-videos',
  pickFolder: 'dialog:pick-folder',

  /** Consultas leves ao backend (sem carregar o pipeline). */
  parseFilename: 'episode:parse-filename',
  skipRanges: 'episode:skip-ranges',
  hasAnalysis: 'episode:has-analysis',

  /** Resultados: episódios já analisados, personagens e cenas. */
  recentEpisodes: 'results:recent',
  loadResults: 'results:load',
  loadShots: 'results:shots',
  /** Junta várias cenas num clipe só, substituindo os pedaços em shots/. */
  mergeShots: 'results:merge',
  /** Apaga cenas de vez: clipe, hardlinks e keyframe. */
  deleteShots: 'results:delete',
  /** Reforça as refs do anime com os rostos deste episódio. */
  harvestStart: 'results:harvest',
  /** Main → renderer: progresso do reforço, um evento por personagem. */
  harvestEvent: 'results:harvest-event',
  /** Repescagem: marca quem ficou sem marcação em episódios já analisados. */
  repescarStart: 'results:repescar',
  /** Main → renderer: progresso da repescagem, um evento por episódio. */
  repescarEvent: 'results:repescar-event',
  /** Busca de cena por descrição ("luta na chuva") e as mais bonitas. */
  scenesSearch: 'results:scenes-search',
  /** Main → renderer: progresso da busca (episódios sendo indexados). */
  scenesEvent: 'results:scenes-event',
  /** Converte caminho do disco em URL media:// (e libera a raiz). */
  mediaUrls: 'results:media-urls',
  /** Tira de quadros de um clipe, pra prévia guiada pelo mouse. */
  clipStrip: 'results:clip-strip',
  /** Congela este episódio como gabarito da régua de reconhecimento. */
  benchmarkAdd: 'results:benchmark-add',
  /** O que o usuário mexeu na pasta do episódio pelo Explorer. */
  explorerScan: 'results:explorer-scan',
  /** Aplica a faxina do Explorer como curadoria lembrada. */
  explorerApply: 'results:explorer-apply',
  /** Pastas de episódio na saída que o histórico não conhece. */
  orphanScan: 'results:orphans',
  /** Devolve uma pasta esquecida pro histórico, sem reanalisar. */
  orphanRestore: 'results:restore',
  /** Religa episódios cuja pasta mudou de lugar (Explorer). */
  relink: 'results:relink',
  /** Marca cenas com um personagem NOVO (criado pelo nome). */
  tagShotNew: 'results:tag-shot-new',
  /** Exporta o pacote de personagens de um anime (abre o "Salvar como"). */
  castExport: 'results:cast-export',
  /** Abre o "Abrir" pra escolher um pacote de personagens. */
  castPick: 'results:cast-pick',
  /** O que um pacote traz (antes de importar). */
  castInspect: 'results:cast-inspect',
  /** Importa o pacote, ligado ao título escolhido. */
  castImport: 'results:cast-import',
  /** Em que pasta de anime este nome cai, e quais pastas já existem. */
  animeFolder: 'episode:anime-folder',
  /** Simula juntar duas pastas de anime. Não move nada. */
  mergeAnimePlan: 'results:merge-anime-plan',
  /** Junta de verdade, depois de o usuário ver o plano. */
  mergeAnimeApply: 'results:merge-anime-apply',
  /** Simula mudar a temporada de episódios. Não renomeia nada. */
  setSeasonPlan: 'results:set-season-plan',
  /** Renomeia as pastas e reaponta o histórico. */
  setSeasonApply: 'results:set-season-apply',
  /** Simula mudar tipo, número e pasta de vários episódios. Não move nada. */
  reclassifyPlan: 'results:reclassify-plan',
  /** Move as pastas e reaponta o histórico. */
  reclassifyApply: 'results:reclassify-apply',
  /** Simula passar episódios pra B-roll. Não move nada. */
  toBrollPlan: 'results:to-broll-plan',
  /** Passa de verdade: renomeia as pastas e reaponta o histórico. */
  toBrollApply: 'results:to-broll-apply',

  /** Baixar vídeo por link (B-roll): o que tem no link, baixar, cancelar. */
  linkListar: 'link:listar',
  linkBaixar: 'link:baixar',
  linkCancelar: 'link:cancelar',
  /** Main → renderer: progresso do download (e da ferramenta, na 1ª vez). */
  linkEvento: 'link:evento',
  /** Liga/desliga o favorito de uma cena. */
  favToggle: 'results:fav-toggle',
  tagShot: 'results:tag-shot',
  /** Desfaz marcações: devolve as cenas como estavam. */
  tagUndo: 'results:tag-undo',
  /** As outras cenas com o rosto que a pessoa disse não ser do personagem. */
  sameFace: 'results:same-face',
  removeCharacter: 'results:remove-character',
  /** Favoritos do acervo, em anime → personagem → cenas. */
  favorites: 'results:favorites',
  /** Procura (e devolve) favoritos que sumiram quando a análise foi refeita. */
  resgatarFavoritos: 'results:resgatar-favoritos',
  /** Personagens do acervo INTEIRO, com contagem de cenas. */
  characters: 'results:characters',
  /** Todas as cenas de um personagem, atravessando episódios. */
  characterShots: 'results:character-shots',
  /** O que seria apagado ao excluir um episódio. Não apaga nada. */
  deleteEpisodePlan: 'results:delete-episode-plan',
  /** Vídeos originais que já podem sair do disco. Não apaga nada. */
  espacoLevantar: 'results:espaco',
  /** Apaga os originais escolhidos (os cortes ficam). */
  espacoLiberar: 'results:espaco-liberar',
  /** Main → renderer: progresso da conferência dos cortes. */
  espacoEvento: 'results:espaco-evento',
  /** Procura episódio com clipe de outro corte. Não muda nada. */
  acervoConferir: 'results:acervo-conferir',
  /** Main → renderer: progresso da conferência do acervo. */
  acervoEvento: 'results:acervo-evento',
  /** Sem o vídeo original: o histórico passa a contar o que os clipes são. */
  acervoAcertar: 'results:acervo-acertar',
  /** Manda a pasta pra Lixeira do Windows e tira do histórico. */
  deleteEpisodeApply: 'results:delete-episode-apply',
  /** Tira do histórico, de uma vez, os episódios sem pasta no disco. */
  tirarSumidos: 'results:tirar-sumidos',

  /** Renderer → main: lê/grava as configurações persistidas. */
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',

  /** Renderer → main: info de ambiente (versão, GPU, empacotado). */
  appInfo: 'app:info',

  /** Atualização automática pelo GitHub Releases. */
  updateStatus: 'update:status',
  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateApply: 'update:apply',
  /** Main → renderer: mudanças de fase e progresso do download. */
  updateEvent: 'update:event',

  /** Renderer → main: abre caminho no Explorer / player do sistema. */
  revealPath: 'shell:reveal',
  openPath: 'shell:open',
  /** Arrastar clipe pra fora do app (Explorer, editor, o que for). */
  startDrag: 'shell:start-drag',

  /** Controles da janela (ela é frameless — a barra de título é nossa). */
  winMinimize: 'win:minimize',
  winMaximizeToggle: 'win:maximize-toggle',
  winClose: 'win:close',
  winMaximizedChanged: 'win:maximized-changed'
} as const

export type ChannelName = (typeof CH)[keyof typeof CH]

/**
 * Etapas do pipeline, na ordem. Espelha `STAGES` em app/pipeline_types.py —
 * se mudar lá, muda aqui (o painel de progresso monta a checklist a partir
 * desta lista, e a telemetria de tempo vem chaveada por estes ids).
 */
export const STAGES = [
  { id: 'parse', label: 'Lendo arquivo' },
  { id: 'detect_shots', label: 'Detectando shots' },
  { id: 'cut_shots', label: 'Cortando clipes' },
  { id: 'fetch_characters', label: 'Buscando personagens' },
  { id: 'download_refs', label: 'Baixando referências' },
  { id: 'embed_refs', label: 'Gerando embeddings das referências' },
  { id: 'analyze_shots', label: 'Analisando shots' },
  { id: 'second_pass', label: 'Resgatando cenas parecidas' },
  { id: 'ai_review', label: 'Revisão IA dos duvidosos' },
  { id: 'organize', label: 'Organizando resultados' }
] as const

export type StageId = (typeof STAGES)[number]['id']
