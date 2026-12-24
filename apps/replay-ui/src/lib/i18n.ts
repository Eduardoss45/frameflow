import type { ReplayStatus } from '@eduardoss45/frameflow-replay-engine';

export type Locale = 'pt-BR' | 'en';
export type ThemeId = 'github-dark-colorblind' | 'frameflow-classic';

export const LOCALE_STORAGE_KEY = 'frameflow-replay-locale';
export const THEME_STORAGE_KEY = 'frameflow-replay-theme';

export const DEFAULT_LOCALE: Locale = 'pt-BR';
export const DEFAULT_THEME: ThemeId = 'github-dark-colorblind';

export function loadStoredLocale(): Locale {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return raw === 'en' || raw === 'pt-BR' ? raw : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function saveStoredLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function loadStoredTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'github-dark-colorblind' || raw === 'frameflow-classic'
      ? raw
      : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveStoredTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export type ParseErrorDescriptor =
  | { code: 'jsonl_looks_like_topology' }
  | { code: 'jsonl_looks_like_multiline_json' }
  | { code: 'topology_looks_like_ndjson' }
  | { code: 'topology_invalid_json'; detail: string }
  | { code: 'topology_not_object' }
  | { code: 'topology_invalid_version' }
  | { code: 'topology_invalid_nodes' }
  | { code: 'topology_node_not_object'; index: number }
  | { code: 'topology_node_invalid_id'; index: number }
  | { code: 'topology_node_duplicate_id'; index: number; id: string }
  | { code: 'topology_node_invalid_label'; index: number; id: string }
  | { code: 'topology_node_invalid_coord'; index: number; id: string; axis: 'x' | 'y' }
  | { code: 'jsonl_line_invalid_json'; line: number; detail: string }
  | { code: 'jsonl_line_not_object'; line: number }
  | { code: 'jsonl_line_invalid_field'; line: number; field: string }
  | { code: 'jsonl_line_invalid_status'; line: number; status: string }
  | { code: 'jsonl_line_invalid_timestamp'; line: number };

export interface Messages {
  appTag: string;
  toolbar: {
    loadTrace: string;
    noTrace: string;
    eventsCount: (count: number) => string;
    loadTopology: string;
    loadExample: string;
    loadExampleTitle: string;
    clearTopology: string;
    clearTopologyTitle: string;
    noTopology: string;
    noTopologyTitle: string;
    topologySummary: (version: number, nodeCount: number, ghostCount: number) => string;
    ghostSuffix: (ghostCount: number) => string;
    ignoredLines: (count: number, firstError: string, remaining: number) => string;
    languageLabel: string;
    themeLabel: string;
    themeColorblind: string;
    themeClassic: string;
  };
  graph: {
    regionLabel: string;
    svgLabel: string;
    emptyTitle: string;
    emptyBodyPrefix: string;
    emptyBodyMiddle: string;
    emptyBodySuffix: string;
    emptyHintPrefix: string;
    emptyHintMiddle: string;
    emptyHintSuffix: string;
    noTopologyBannerTitle: string;
    noTopologyBannerBody: string;
    noTopologyBannerLoad: string;
    noTopologyBannerExample: string;
    topologyLoadedHintPrefix: string;
    topologyLoadedHintSuffix: string;
    dragOverlay: string;
    legendLabel: string;
    ghostBadge: string;
    ghostLegend: string;
    inFlightLegend: string;
    unknownKind: string;
    activeShort: string;
    eventsShort: string;
    status: Record<ReplayStatus, string>;
  };
  scrubber: {
    regionLabel: string;
    jumpStart: string;
    stepPrev: string;
    play: string;
    pause: string;
    playPauseTitle: string;
    stepNext: string;
    jumpEnd: string;
    speedGroupLabel: string;
    speedLabel: string;
    jumpUnitLabel: string;
    jumpInputLabel: string;
    jumpPlaceholderMs: string;
    jumpPlaceholderNs: string;
    jumpSubmit: string;
    jumpErrorEmpty: string;
    jumpErrorNs: string;
    jumpErrorMs: string;
    sliderLabel: string;
    rawNsTitle: string;
    msUnit: string;
    nsExactOption: string;
  };
  inspector: {
    regionLabel: string;
    title: string;
    summary: (nodeCount: number, edgeCount: number) => string;
    selectedNodeTitle: string;
    selectedEdgeTitle: string;
    noEventsForNode: string;
    lastEventTitle: string;
    noEventAtInstant: string;
    metaTitle: string;
    noMeta: string;
    retryDetailsTitle: string;
    activeSpansTitle: string;
    noActiveSpans: string;
    nodeStateFallback: string;
    inFlightLabel: string;
    idleEdgeLabel: string;
    fields: {
      id: string;
      kind: string;
      activeCount: string;
      totalEvents: string;
      lastStatus: string;
      state: string;
      source: string;
      target: string;
      inFlightCount: string;
      spanId: string;
      parentSpanId: string;
      traceId: string;
      causationId: string;
      correlationId: string;
      producerId: string;
      seq: string;
      timestampNs: string;
      wallTimeMs: string;
      durationMs: string;
      attempt: string;
      backoffMs: string;
      jitterMs: string;
    };
  };
}

const PT_BR_MESSAGES: Messages = {
  appTag: 'Replay UI',
  toolbar: {
    loadTrace: 'Carregar .jsonl',
    noTrace: 'Sem trace',
    eventsCount: (count) => `(${count} evento${count === 1 ? '' : 's'})`,
    loadTopology: 'Topologia .json',
    loadExample: 'Exemplo',
    loadExampleTitle: 'Carregar examples/frameflow.topology.json',
    clearTopology: 'Limpar',
    clearTopologyTitle: 'Remover topologia para visualizar apenas nós fantasmas',
    noTopology: 'Sem topologia',
    noTopologyTitle: 'Nenhuma topologia ativa',
    topologySummary: (version, nodeCount, ghostCount) =>
      `(v${version}, ${nodeCount} nó${nodeCount === 1 ? '' : 's'}${ghostCount > 0 ? `, ${ghostCount} fantasma${ghostCount === 1 ? '' : 's'}` : ''})`,
    ghostSuffix: (ghostCount) =>
      ghostCount > 0 ? ` (${ghostCount} fantasma${ghostCount === 1 ? '' : 's'})` : '',
    ignoredLines: (count, firstError, remaining) =>
      `${count} linha(s) ignorada(s) no .jsonl — ${firstError}${remaining > 0 ? ` (+${remaining})` : ''}`,
    languageLabel: 'Idioma',
    themeLabel: 'Tema',
    themeColorblind: 'GitHub Dark Colorblind',
    themeClassic: 'Frameflow Classic',
  },
  graph: {
    regionLabel: 'Grafo de execução',
    svgLabel: 'Topologia e estado dos nós no instante atual',
    emptyTitle: 'Carregue um arquivo .jsonl',
    emptyBodyPrefix: 'Arraste um arquivo NDJSON gerado pelo ',
    emptyBodyMiddle: ' ou use o botão ',
    emptyBodySuffix: ' acima.',
    emptyHintPrefix: 'Opcional: carregue ',
    emptyHintMiddle: ' pelo botão ',
    emptyHintSuffix: '. Nós ausentes na topologia aparecem como nós fantasmas.',
    noTopologyBannerTitle: 'Layout automático (contingência)',
    noTopologyBannerBody:
      'Nenhum topology.json está carregado. Os nós estão posicionados automaticamente como contingência; carregue a topologia correspondente para visualizar a arquitetura esperada.',
    noTopologyBannerLoad: 'Carregar topologia .json',
    noTopologyBannerExample: 'Usar exemplo',
    topologyLoadedHintPrefix: 'Topologia carregada. Carregue um arquivo ',
    topologyLoadedHintSuffix: ' para iniciar o replay.',
    dragOverlay: 'Solte o arquivo .jsonl ou topology.json para carregar',
    legendLabel: 'Legenda de estados',
    ghostBadge: 'FANTASMA',
    ghostLegend: 'fantasma',
    inFlightLegend: 'em voo',
    unknownKind: 'desconhecido',
    activeShort: 'atv',
    eventsShort: 'ev',
    status: {
      idle: 'ocioso',
      active: 'ativo',
      retry: 'retentativa',
      error: 'erro',
      timeout: 'tempo esgotado',
      done: 'concluído',
    },
  },
  scrubber: {
    regionLabel: 'Controles de timeline',
    jumpStart: 'Ir para o início',
    stepPrev: 'Evento anterior (←)',
    play: 'Reproduzir',
    pause: 'Pausar',
    playPauseTitle: 'Reproduzir/Pausar (Espaço)',
    stepNext: 'Próximo evento (→)',
    jumpEnd: 'Ir para o fim',
    speedGroupLabel: 'Velocidade de reprodução',
    speedLabel: 'Velocidade',
    jumpUnitLabel: 'Unidade de salto',
    jumpInputLabel: 'Saltar para instante',
    jumpPlaceholderMs: 'ex.: 12.5',
    jumpPlaceholderNs: 'timestampNs',
    jumpSubmit: 'Ir',
    jumpErrorEmpty: 'Informe um instante válido.',
    jumpErrorNs: 'Use apenas dígitos inteiros para timestampNs.',
    jumpErrorMs: 'Use um número em ms (ex.: 12.5 ou 0.250).',
    sliderLabel: 'Posição na timeline',
    rawNsTitle: 'Valores exatos em BigInt (nanossegundos)',
    msUnit: '+ms',
    nsExactOption: 'ns (exato)',
  },
  inspector: {
    regionLabel: 'Inspetor lateral',
    title: 'Inspetor',
    summary: (nodeCount, edgeCount) =>
      `${nodeCount} nó${nodeCount === 1 ? '' : 's'} · ${edgeCount} aresta${edgeCount === 1 ? '' : 's'}`,
    selectedNodeTitle: 'Nó selecionado',
    selectedEdgeTitle: 'Aresta selecionada',
    noEventsForNode: 'Sem eventos até este instante (ocioso).',
    lastEventTitle: 'Último evento',
    noEventAtInstant: 'Nenhum evento até o instante atual.',
    metaTitle: 'Metadados',
    noMeta: 'Sem metadados no evento atual.',
    retryDetailsTitle: 'Detalhes de Retentativa',
    activeSpansTitle: 'Spans ativos',
    noActiveSpans: 'Nenhum span ativo neste instante.',
    nodeStateFallback: 'estado',
    inFlightLabel: 'em voo',
    idleEdgeLabel: 'ociosa',
    fields: {
      id: 'ID',
      kind: 'Tipo',
      activeCount: 'Ativos',
      totalEvents: 'Eventos',
      lastStatus: 'Último status',
      state: 'Estado',
      source: 'Origem',
      target: 'Destino',
      inFlightCount: 'Em voo',
      spanId: 'Span',
      parentSpanId: 'Span pai',
      traceId: 'Trace',
      causationId: 'Causa',
      correlationId: 'Correlação',
      producerId: 'Produtor',
      seq: 'Seq',
      timestampNs: 'Timestamp (ns)',
      wallTimeMs: 'Relógio (ms)',
      durationMs: 'Duração',
      attempt: 'tentativa',
      backoffMs: 'backoff',
      jitterMs: 'jitter',
    },
  },
};

const EN_MESSAGES: Messages = {
  appTag: 'Replay UI',
  toolbar: {
    loadTrace: 'Load .jsonl',
    noTrace: 'No trace',
    eventsCount: (count) => `(${count} event${count === 1 ? '' : 's'})`,
    loadTopology: 'Topology .json',
    loadExample: 'Example',
    loadExampleTitle: 'Load examples/frameflow.topology.json',
    clearTopology: 'Clear',
    clearTopologyTitle: 'Clear topology to inspect ghost nodes only',
    noTopology: 'No topology',
    noTopologyTitle: 'No active topology',
    topologySummary: (version, nodeCount, ghostCount) =>
      `(v${version}, ${nodeCount} node${nodeCount === 1 ? '' : 's'}${ghostCount > 0 ? `, ${ghostCount} ghost` : ''})`,
    ghostSuffix: (ghostCount) => (ghostCount > 0 ? ` (${ghostCount} ghost)` : ''),
    ignoredLines: (count, firstError, remaining) =>
      `${count} line(s) skipped in .jsonl — ${firstError}${remaining > 0 ? ` (+${remaining})` : ''}`,
    languageLabel: 'Language',
    themeLabel: 'Theme',
    themeColorblind: 'GitHub Dark Colorblind',
    themeClassic: 'Frameflow Classic',
  },
  graph: {
    regionLabel: 'Execution graph',
    svgLabel: 'Topology and node states at current instant',
    emptyTitle: 'Load a .jsonl file',
    emptyBodyPrefix: 'Drop an NDJSON file produced by ',
    emptyBodyMiddle: ' or click ',
    emptyBodySuffix: ' above.',
    emptyHintPrefix: 'Optional: load ',
    emptyHintMiddle: ' via ',
    emptyHintSuffix: '. Nodes missing from topology render as ghost nodes.',
    noTopologyBannerTitle: 'Automatic layout (fallback)',
    noTopologyBannerBody:
      'No topology.json is loaded. Nodes are laid out automatically as a fallback; load the matching topology to view the intended architecture.',
    noTopologyBannerLoad: 'Load topology .json',
    noTopologyBannerExample: 'Load example',
    topologyLoadedHintPrefix: 'Topology loaded. Load a ',
    topologyLoadedHintSuffix: ' file to start replay.',
    dragOverlay: 'Drop a .jsonl or topology.json file to load',
    legendLabel: 'State legend',
    ghostBadge: 'GHOST',
    ghostLegend: 'ghost',
    inFlightLegend: 'inFlight',
    unknownKind: 'unknown',
    activeShort: 'act',
    eventsShort: 'ev',
    status: {
      idle: 'idle',
      active: 'active',
      retry: 'retry',
      error: 'error',
      timeout: 'timeout',
      done: 'done',
    },
  },
  scrubber: {
    regionLabel: 'Timeline controls',
    jumpStart: 'Jump to start',
    stepPrev: 'Previous event (←)',
    play: 'Play',
    pause: 'Pause',
    playPauseTitle: 'Play/Pause (Space)',
    stepNext: 'Next event (→)',
    jumpEnd: 'Jump to end',
    speedGroupLabel: 'Playback speed',
    speedLabel: 'Speed',
    jumpUnitLabel: 'Jump unit',
    jumpInputLabel: 'Jump to instant',
    jumpPlaceholderMs: 'e.g. 12.5',
    jumpPlaceholderNs: 'timestampNs',
    jumpSubmit: 'Go',
    jumpErrorEmpty: 'Enter a valid instant.',
    jumpErrorNs: 'Use integer digits only for timestampNs.',
    jumpErrorMs: 'Use a number in ms (e.g. 12.5 or 0.250).',
    sliderLabel: 'Timeline position',
    rawNsTitle: 'Exact BigInt values (nanoseconds)',
    msUnit: '+ms',
    nsExactOption: 'ns (exact)',
  },
  inspector: {
    regionLabel: 'Side inspector',
    title: 'Inspector',
    summary: (nodeCount, edgeCount) =>
      `${nodeCount} node${nodeCount === 1 ? '' : 's'} · ${edgeCount} edge${edgeCount === 1 ? '' : 's'}`,
    selectedNodeTitle: 'SELECTED NODE',
    selectedEdgeTitle: 'SELECTED EDGE',
    noEventsForNode: 'No events up to this instant (idle).',
    lastEventTitle: 'LASTEVENT',
    noEventAtInstant: 'No events up to the current instant.',
    metaTitle: 'META',
    noMeta: 'No metadata on the current event.',
    retryDetailsTitle: 'Retry Details',
    activeSpansTitle: 'ACTIVES',
    noActiveSpans: 'No active spans at this instant.',
    nodeStateFallback: 'state',
    inFlightLabel: 'inFlight',
    idleEdgeLabel: 'idle',
    fields: {
      id: 'id',
      kind: 'kind',
      activeCount: 'activeCount',
      totalEvents: 'totalEvents',
      lastStatus: 'lastStatus',
      state: 'state',
      source: 'source',
      target: 'target',
      inFlightCount: 'inFlightCount',
      spanId: 'spanId',
      parentSpanId: 'parentSpanId',
      traceId: 'traceId',
      causationId: 'causationId',
      correlationId: 'correlationId',
      producerId: 'producerId',
      seq: 'seq',
      timestampNs: 'timestampNs',
      wallTimeMs: 'wallTimeMs',
      durationMs: 'durationMs',
      attempt: 'attempt',
      backoffMs: 'backoffMs',
      jitterMs: 'jitterMs',
    },
  },
};

export function getMessages(locale: Locale): Messages {
  return locale === 'en' ? EN_MESSAGES : PT_BR_MESSAGES;
}

export function formatParseError(error: ParseErrorDescriptor, locale: Locale): string {
  if (locale === 'en') {
    switch (error.code) {
      case 'jsonl_looks_like_topology':
        return 'This file looks like a topology.json (has "version" and "nodes"). Please load it using the "Topology .json" button instead of "Load .jsonl".';
      case 'jsonl_looks_like_multiline_json':
        return 'Multi-line JSON detected in the .jsonl loader. Trace files must be NDJSON (one JSON event per line). If this is a topology file, use "Topology .json".';
      case 'topology_looks_like_ndjson':
        return 'This file looks like an NDJSON trace (.jsonl — multiple JSON events, one per line). Please load it using the "Load .jsonl" button instead of "Topology .json".';
      case 'topology_invalid_json':
        return `Could not read topology.json: ${error.detail}`;
      case 'topology_not_object':
        return 'topology.json must be a JSON object.';
      case 'topology_invalid_version':
        return 'Numeric field "version" is required in topology.json.';
      case 'topology_invalid_nodes':
        return 'Field "nodes" must be an array in topology.json.';
      case 'topology_node_not_object':
        return `nodes[${error.index}] must be an object.`;
      case 'topology_node_invalid_id':
        return `nodes[${error.index}].id is invalid.`;
      case 'topology_node_duplicate_id':
        return `nodes[${error.index}].id is duplicated: "${error.id}".`;
      case 'topology_node_invalid_label':
        return `nodes[${error.index}].label is invalid for "${error.id}".`;
      case 'topology_node_invalid_coord':
        return `nodes[${error.index}].${error.axis} is invalid for "${error.id}".`;
      case 'jsonl_line_invalid_json':
        return `Line ${error.line}: ${error.detail}`;
      case 'jsonl_line_not_object':
        return `Line ${error.line}: expected a JSON object.`;
      case 'jsonl_line_invalid_field':
        return `Line ${error.line}: missing or invalid "${error.field}" field.`;
      case 'jsonl_line_invalid_status':
        return `Line ${error.line}: invalid "status" (${error.status}).`;
      case 'jsonl_line_invalid_timestamp':
        return `Line ${error.line}: "timestampNs" must be a valid BigInt string.`;
    }
  }

  switch (error.code) {
    case 'jsonl_looks_like_topology':
      return 'Este arquivo parece ser um topology.json (contém "version" e "nodes"). Carregue-o pelo botão "Topologia .json", não em "Carregar .jsonl".';
    case 'jsonl_looks_like_multiline_json':
      return 'JSON multi-linha detectado no seletor de .jsonl. Traces devem estar em NDJSON (1 objeto JSON por linha). Se for uma topologia, use "Topologia .json".';
    case 'topology_looks_like_ndjson':
      return 'Este arquivo parece ser um trace NDJSON (.jsonl — vários objetos JSON, um por linha). Carregue-o pelo botão "Carregar .jsonl", não em "Topologia .json".';
    case 'topology_invalid_json':
      return `Falha ao ler topology.json: ${error.detail}`;
    case 'topology_not_object':
      return 'topology.json deve ser um objeto JSON.';
    case 'topology_invalid_version':
      return 'Campo "version" numérico é obrigatório em topology.json.';
    case 'topology_invalid_nodes':
      return 'Campo "nodes" deve ser um array em topology.json.';
    case 'topology_node_not_object':
      return `nodes[${error.index}] deve ser um objeto.`;
    case 'topology_node_invalid_id':
      return `nodes[${error.index}].id inválido.`;
    case 'topology_node_duplicate_id':
      return `nodes[${error.index}].id duplicado: "${error.id}".`;
    case 'topology_node_invalid_label':
      return `nodes[${error.index}].label inválido para "${error.id}".`;
    case 'topology_node_invalid_coord':
      return `nodes[${error.index}].${error.axis} inválido para "${error.id}".`;
    case 'jsonl_line_invalid_json':
      return `Linha ${error.line}: ${error.detail}`;
    case 'jsonl_line_not_object':
      return `Linha ${error.line}: esperado um objeto JSON.`;
    case 'jsonl_line_invalid_field':
      return `Linha ${error.line}: campo "${error.field}" ausente ou inválido.`;
    case 'jsonl_line_invalid_status':
      return `Linha ${error.line}: campo "status" inválido (${error.status}).`;
    case 'jsonl_line_invalid_timestamp':
      return `Linha ${error.line}: campo "timestampNs" deve ser uma string BigInt válida.`;
  }
}
