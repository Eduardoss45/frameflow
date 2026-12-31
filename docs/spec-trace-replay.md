# Frameflow — Distributed Trace Replay & Architecture Visualizer (v2.1)

## 1. Visão Geral e Premissa Imutável

Em sistemas backend e distribuídos, execuções críticas (como falhas em cascata, _retries_, _circuit breakers_, concorrência em filas e _failover_ de gateways) acontecem em frações de milissegundos. Logs tradicionais em texto dificultam a visualização rápida do comportamento sistêmico ponta a ponta, enquanto gravações em tempo real passam rápido demais para o observador compreender o fluxo.

**Objetivo:** Construir uma ferramenta demonstrativa e de observabilidade visual em **Node.js/TypeScript puro** (sem dependência de frameworks ou _decorators_) acoplável a qualquer projeto backend para gravar execuções de testes/benchmarks em `.jsonl` e reproduzi-las em uma interface gráfica interativa com **controle de linha do tempo e velocidade variável** (câmera lenta, pausa, avanço quadro a quadro) para validação técnica, demos e portfólio em vídeo.

**Regra de estabilidade:** O SDK (`@eduardoss45/frameflow-agent`) não deve ganhar tipos específicos por padrão arquitetural (Saga, CQRS, Outbox, Bulkhead etc.). A semântica dos padrões é resolvida por `kind`, `meta`, `causationId`/`correlationId` e configuração de topologia por projeto (`frameflow.topology.json`).

---

## 2. Variáveis de Ambiente Padrão

- `FRAMEFLOW_ENABLED`: ativa ou desativa a captura (`1`/`true` para gravar; quando ausente ou com outro valor, opera em modo `no-op`).
- `FRAMEFLOW_OUT`: caminho do arquivo de saída `.jsonl` (NDJSON) gravado em disco pelo `NdjsonTransport` (padrão: `./frameflow-traces.jsonl`).
- `FRAMEFLOW_PRODUCER_ID`: identificador da instância/processo emissor (fallback automático para `randomUUID()` via `node:crypto`).
- `FRAMEFLOW_BUFFER_CAPACITY`: capacidade máxima do _ring buffer_ em memória (inteiro positivo; padrão: `1024`).
- `FRAMEFLOW_DROP_POLICY`: política de descarte sob pressão (`drop-oldest` ou `drop-newest`; padrão: `drop-oldest`; valores inválidos quando definidos lançam `UnsupportedDropPolicyError`).
- `FRAMEFLOW_FLUSH_MS`: intervalo de _flush_ em lote em milissegundos (número finito positivo; padrão: `1000`; timer com `unref()`).
- `FRAMEFLOW_BATCH_SIZE`: tamanho máximo do lote drenado por _flush_ (inteiro positivo; padrão: `100`).

### 2.1. Metadados de erro e sanitização no cliente

A captura de metadados de erro é configurada por `FrameflowConfig`, no cliente do SDK (`packages/agent/src/client/frameflow-client.ts`). Essas opções **não** são variáveis de ambiente.

```typescript
export const DEFAULT_MAX_ERROR_MESSAGE_LENGTH = 512;
const TRUNCATION_SUFFIX = '... [truncated]';

export type ErrorSanitizer = (error: unknown) => string | undefined;

export interface FrameflowConfig extends AgentConfig {
  maxBatchSize: number;
  captureErrorMessage?: boolean | undefined;
  maxErrorMessageLength?: number | undefined;
  sanitizeError?: ErrorSanitizer | undefined;
}
```

Regras de construção dos metadados:

- `captureErrorMessage` assume `true` quando não informado.
- `maxErrorMessageLength` é normalizado por `normalizeMaxErrorMessageLength`; o limite padrão é `DEFAULT_MAX_ERROR_MESSAGE_LENGTH` (`512`).
- `sanitizeError` é opcional e recebe o erro original como `unknown`.
- `errorName` é obtido por leitura segura do nome do erro e truncado pelo limite configurado. Sua captura é independente de `captureErrorMessage`.
- A mensagem só é processada quando `captureErrorMessage` está habilitado.
- Quando existe `sanitizeError`, ele é usado para produzir a mensagem. Se o sanitizer retornar uma `string`, esse valor será usado. Se retornar `undefined` ou lançar uma exceção, a mensagem **não** será incluída.
- Uma exceção lançada pelo sanitizer **não** provoca fallback para a mensagem original do erro. Isso evita expor acidentalmente conteúdo não sanitizado.
- Sem sanitizer customizado, a mensagem é obtida por leitura segura de `error.message`.
- `errorName` e `errorMessage`, quando presentes, são truncados pelo limite configurado. O sufixo de truncamento é `... [truncated]`.
- `meta` só é incluído no evento quando pelo menos um campo foi produzido. Se nenhum campo estiver disponível, os metadados de erro são omitidos.
- A montagem dos metadados é fail-safe: uma falha ao ler ou sanitizar os dados não deve mascarar a exceção original do callback rastreado.

As chaves convencionadas são `meta.errorName` e `meta.errorMessage`. A sanitização **não altera** o contrato de `TraceEvent`: os dados continuam sendo transportados pelo campo genérico `meta?: Record<string, unknown>`.

---

## 3. Requisitos Principais

### A. Coletor Backend (Framework-Agnostic SDK)

- **Independência de Framework:** Suporte nativo a Node.js puro (`node:http`), Express, Fastify, NestJS e AdonisJS sem exigir _decorators_.
- **Propagação de Contexto:** `AsyncLocalStorage` (`node:async_hooks`) para chamadas assíncronas locais, combinado com helpers explícitos de `inject`/`extract` (W3C `traceparent`, `x-trace-id`, `x-span-id` e `x-correlation-id`) para filas (Kafka/RabbitMQ) e chamadas entre serviços.
- **Precisão Temporal e Ordenação:** `timestampNs` via `process.hrtime.bigint()` para ordem local exata, `wallTimeMs` (epoch) para alinhar instâncias distintas e `seq` monotônico por `producerId` para desempate determinístico.
- **Baixo Overhead e Backpressure:** Fila em _ring buffer_ com capacidade máxima configurável, política de descarte explícita (`drop-oldest` ou `drop-newest`), envio em lote (_batching_) e `unref()` no timer de _flush_ para não bloquear encerramento gracioso.
- **Modo Gravação para Portfólio/Testes:** Saída em `.jsonl` (NDJSON) via coletor local ou sink em disco, garantindo replays idênticos em vídeo.
- **Zero-Cost em Produção:** Ativação por `FRAMEFLOW_ENABLED` (`no-op` sem alocação relevante quando desativado).

### B. Motor de Replay & UI (Frontend Interativo)

- **Diagrama Orientado a Eventos:** Nós (serviços, filas, bancos, caches) e arestas animadas reagindo a `START`, `SUCCESS`, `RETRY`, `ERROR` e `TIMEOUT`.
- **Avaliação por Tempo Virtual:** Motor de replay que calcula o estado de nós e arestas em função do tempo virtual `t` (deltas relativos a `t0`), suportando `0.01x`, `0.1x`, `0.25x`, `1x`, pausa, _scrubber_ e passo quadro a quadro mesmo com _spans_ paralelos.
- **Controles de Timeline:** Barra de progresso, pausa, passo anterior/próximo e filtro por `traceId` / `correlationId`.
- **Inspetor de Metadados:** Painel lateral com payload resumido, latência individual, erro e headers ao selecionar nó ou evento.
- **Topologia Configurável com Fallback:** `frameflow.topology.json` (ou YAML equivalente) declara os nós e seus dados de apresentação (layout, ícones). As arestas **não** são declaradas na topologia: são derivadas dos pares `source`/`target` presentes nos eventos. Nós referenciados em eventos ou no estado do replay, mas ausentes da topologia, são adicionados como **nós fantasmas** para preservar a visualização.

---

## 4. Contrato de Dados (v2.1)

```typescript
export type EventStatus = 'START' | 'SUCCESS' | 'RETRY' | 'ERROR' | 'TIMEOUT';
export type DropPolicy = 'drop-oldest' | 'drop-newest';
export type NodeKind =
  | 'service'
  | 'gateway'
  | 'queue'
  | 'topic'
  | 'db'
  | 'cache'
  | 'lock'
  | 'dlq'
  | 'store';

export interface TraceEvent {
  producerId: string;
  seq: number;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  causationId?: string;
  correlationId?: string;
  source: string;
  target?: string;
  kind?: NodeKind;
  status: EventStatus;
  wallTimeMs: number;
  timestampNs: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
}
```

### 4.1. Derivação de arestas e nós fantasmas

A topologia do projeto declara somente os nós. As arestas são construídas pelo reducer a partir dos eventos recebidos, usando `event.source` e `event.target`.

#### Derivação das arestas no reducer

- O reducer garante a existência do nó de origem com `ensureNode(event.source, event.kind)` e atualiza seu total de eventos e último status.
- Quando `event.target` está presente, garante a aresta entre origem e destino e também garante a existência do nó de destino.
- A identidade da aresta é determinística: `` `${source}->${target}` ``. A estrutura da aresta contém `id`, `source`, `target`, `inFlight` e `inFlightCount`.
- No evento `START`, se o `spanId` ainda não estiver registrado em `spanOrigins`, o reducer registra a origem do span, incrementa `sourceNode.activeCount` e, quando há destino, incrementa `edge.inFlightCount`.
- `edge.inFlight` é derivado de `edge.inFlightCount > 0`.
- Eventos terminais (`SUCCESS`, `ERROR` e `TIMEOUT`) decrementam o contador correspondente e atualizam `inFlight`. Assim, o estado da aresta representa se há operações em andamento naquele par origem/destino.

Arestas **não** são entidades configuradas no arquivo de topologia. Elas existem no grafo em função das relações observadas nos eventos.

#### Exemplo de topologia

O arquivo `examples/frameflow.topology.json` declara `version` e `nodes`; não contém uma propriedade `edges`.

```json
{
  "version": 1,
  "nodes": [
    {
      "id": "api-gateway",
      "label": "API Gateway",
      "kind": "gateway",
      "x": 80,
      "y": 200
    },
    {
      "id": "order-service",
      "label": "Order Service",
      "kind": "service",
      "x": 320,
      "y": 200
    }
  ]
}
```

#### Contratos de topologia e nós posicionados

Na UI, os tipos representam a topologia declarada e os nós efetivamente posicionados no grafo:

```typescript
export interface TopologyNode {
  id: string;
  label: string;
  kind?: NodeKind;
  x: number;
  y: number;
}

export interface TopologyConfig {
  version: number;
  nodes: TopologyNode[];
}

export interface PositionedNode {
  id: string;
  label: string;
  kind?: NodeKind;
  x: number;
  y: number;
  isGhost: boolean;
  visual?: NodeVisualState;
}
```

`TopologyConfig` não possui uma lista de arestas. `PositionedNode` acrescenta o estado de apresentação necessário à UI, incluindo `isGhost` e, quando disponível, `visual`.

#### Posicionamento determinístico dos nós fantasmas

`computeGraphLayout(topology, stableNodeIds, frameNodes)` produz o layout combinando:

1. Os nós declarados na topologia, posicionados conforme suas coordenadas e marcados com `isGhost: false`.
2. Os IDs de `stableNodeIds` que não estão declarados na topologia.
3. As chaves de `frameNodes` que não estão declaradas na topologia.

Os IDs ausentes são unidos e deduplicados. A lista resultante de nós fantasmas é ordenada lexicograficamente para que o posicionamento seja determinístico. Esses nós são distribuídos em uma grade abaixo dos nós declarados, usando os espaçamentos e coordenadas iniciais definidos pelo layout (`GHOST_COL_GAP`, `GHOST_ROW_GAP`, `startX` e `startY`).

Cada nó fantasma recebe `id` e `label` iguais ao ID descoberto, `isGhost: true`, e pode receber `kind` e `visual` quando essas informações estiverem disponíveis em `frameNodes`. Dessa forma, nós encontrados em eventos, IDs estáveis ou frames do replay, mas não cadastrados na topologia, continuam representáveis pela UI.

---

## 5. Mapeamento de Padrões Sem Alterar o SDK

- **Circuit Breaker / Bulkhead / Rate Limiting:** `meta.cbState`, `meta.poolActive`, `meta.rateLimited`.
- **Retry + Backoff + Jitter:** eventos `RETRY` com `meta.attempt`, `meta.backoffMs`, `meta.jitterMs`.
- **Timeout + Cancellation:** `status: 'TIMEOUT'` ou `meta.cancelled: true`.
- **Idempotência / Distributed Lock:** `meta.idempotencyKey`, `meta.deduped`, `meta.lockOwner`, `meta.lockWaitMs`.
- **Cache-Aside / Connection Pooling:** `kind: 'cache'` com `meta.cacheHit`, `meta.poolWaitMs`.
- **Outbox / DLQ / Event-Driven:** `causationId` ligando transação local → relay → broker/DLQ.
- **Saga / CQRS / Event Sourcing:** `correlationId` agrupando comando, escrita no store, projeções de leitura e compensações.

---

## 6. Casos de Uso Alvo

1. **Testes de Resiliência:** Visualizar em câmera lenta um _Circuit Breaker_ abrindo após falhas consecutivas e redirecionando tráfego para _fallback_.
2. **Concorrência e Idempotência:** Observar requisições simultâneas disputando _lock_ distribuído ou chave de idempotência.
3. **Arquitetura Orientada a Eventos:** Acompanhar publicação em broker, consumo por _worker_ e envio para DLQ mantendo o vínculo do `traceId`.
4. **Demonstrações Técnicas e Portfólio:** Exportar sessões gravadas (`.jsonl`) para reprodução limpa e reprodutível em vídeo.

---

## 7. Status do contrato v2.1

O contrato de dados, o SDK de gravação (`.jsonl`), o motor de replay e a UI mínima descritos neste documento estão implementados no monorepo. Evoluções futuras não devem alterar o shape de `TraceEvent` sem bump de versão do contrato.