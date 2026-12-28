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
- **Topologia Configurável com Fallback:** `frameflow.topology.json` (ou YAML equivalente) define layout, ícones e conexões esperadas; serviços ou filas não cadastrados aparecem automaticamente como **nós fantasmas** para não quebrar a visualização.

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

---

## 5. Mapeamento de Padrões Sem Alterar o SDK

- **Circuit Breaker / Bulkhead / Rate Limiting:** `meta.cbState`, `meta.poolActive`, `meta.rateLimited`.
- **Retry + Backoff + Jitter:** eventos `RETRY` com `meta.attempt`, `meta.backoffMs`, `meta.jitterMs`.
- **Timeout + Cancellation:** `status: 'TIMEOUT'` ou `meta.cancelled: true`.
- **Idempotência / Distributed Lock:** `meta.idempotencyKey`, `meta.deduped`, `meta.lockOwner`, `meta.lockWaitMs`.
- **Cache-Aside / Connection Pooling:** `kind: 'cache'` com `meta.cacheHit`, `meta.poolWaitMs`.
- **Outbox / DLQ / Event-Driven:** `causationId` ligando transação local -> relay -> broker/DLQ.
- **Saga / CQRS / Event Sourcing:** `correlationId` agrupando comando, escrita no store, projeções de leitura e compensações.

---

## 6. Casos de Uso Alvo

1. **Testes de Resiliência:** Visualizar em câmera lenta um _Circuit Breaker_ abrindo após falhas consecutivas e redirecionando tráfego para _fallback_.
2. **Concorrência e Idempotência:** Observar requisições simultâneas disputando _lock_ distribuído ou chave de idempotência.
3. **Arquitetura Orientada a Eventos:** Acompanhar publicação em broker, consumo por _worker_ e envio para DLQ mantendo o vínculo do `traceId`.
4. **Demonstrações Técnicas e Portfólio:** Exportar sessões gravadas (`.jsonl`) para reprodução limpa e reprodutível em vídeo.

---

## 7. Plano de Ataque do MVP (Por Onde Começar)

1. **Gravação antes do tempo real:** No MVP, grave eventos em arquivo `.jsonl` via `FRAMEFLOW_OUT` ou coletor HTTP local simples.
2. **Fatia vertical mínima:** 1 rota HTTP -> Redis (ou lock simulado) -> fila em memória/worker com 1 _retry_ forçado.
3. **Core do SDK (`@eduardoss45/frameflow-agent`):** `no-op` client + `AsyncLocalStorage` + _ring buffer_ + `inject`/`extract`.
4. **Replay Engine puro (sem UI):** Função `computeStateAt(events, tNs)` testada com _spans_ sobrepostos.
5. **UI mínima:** Grafo estático/configurável (`frameflow.topology.json`) + _scrubber_ + inspetor lateral.

- [ ] Salvar este documento como `docs/spec-trace-replay.md` no repositório.
- [ ] Implementar `TraceEvent` v2.1 e o _ring buffer_ em `@eduardoss45/frameflow-agent` com testes unitários de `FRAMEFLOW_DROP_POLICY`.
- [ ] Validar 1 fluxo `.jsonl` com _retry_ concorrente antes de ligar WebSocket ao vivo.
