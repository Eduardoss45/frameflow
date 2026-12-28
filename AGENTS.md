# AGENTS.md

## Objetivo

Integrar o coletor agnóstico `@eduardoss45/frameflow-agent` (Node.js/TypeScript puro) na borda de projetos backend para gravar execuções em `.jsonl` (NDJSON) durante testes, _benchmarks_ e demos de portfólio — sem alterar regras de negócio nem acoplar o SDK a frameworks ou padrões específicos.

## Fronteiras (Escopo)

- **Permitido editar:**
  - _Entrypoints_ de transporte e _wrappers_ de borda (`node:http`, _clients_ HTTP/RPC, _producers/consumers_ de fila, _outbox relay_).
  - Utilitários de infraestrutura já existentes (_locks_, _retries_, _cache_, _circuit breaker_, _pool_).
  - Um único arquivo de _glue_ por repo (ex.: `src/observability/frameflow.ts`) e `frameflow.topology.json`.
  - Testes de integração/fumaça que validem a gravação do `.jsonl`.
- **Proibido editar (salvo pedido explícito):**
  - Domínio, entidades, _use cases_, _repositories_, regras de validação e schemas de negócio.
  - O código-fonte interno do SDK para criar tipos por padrão (Saga, CQRS, Outbox, Bulkhead etc.).
  - Refatorações amplas de legado fora do caminho de propagação de contexto.

## Invariantes do Contrato v2.1

1. **Zero-cost / `no-op`:** Quando `FRAMEFLOW_ENABLED` estiver desativado/falsy, o caminho deve ser `no-op` sem alocação relevante nem bloqueio de I/O.
2. **Semântica fixa:** Use apenas os `EventStatus` (`START`, `SUCCESS`, `RETRY`, `ERROR`, `TIMEOUT`) e `NodeKind` do contrato v2.1. Represente padrões via `causationId`, `correlationId` e `meta` (ex.: `cbState`, `backoffMs`, `deduped`, `lockWaitMs`, `cacheHit`).
3. **Tempo e ordem:** Preserve `timestampNs` (`process.hrtime.bigint()`), `wallTimeMs` e `seq` monotônico por `producerId`.
4. **Propagação explícita:** Use `AsyncLocalStorage` para chamadas locais e `inject`/`extract` (`traceparent`, `x-trace-id`, `x-span-id`, `x-correlation-id`) em fronteiras HTTP, filas e _workers_.
5. **Backpressure e _shutdown_:** Respeite `FRAMEFLOW_BUFFER_CAPACITY`, `FRAMEFLOW_DROP_POLICY` (`drop-oldest` / `drop-newest`), `FRAMEFLOW_BATCH_SIZE`, _batching_ e `unref()` em timers (`FRAMEFLOW_FLUSH_MS`) para nunca travar o encerramento do processo.
6. **Topologia como _override_:** Não falhe se um `source`/`target` não constar em `frameflow.topology.json`; deixe a UI tratar como nó fantasma.

## Fluxo de Trabalho do Agente

1. Mapear _boundaries_ (entrada, saída, filas, _locks_, _cache_) e identificar onde o contexto `AsyncLocalStorage` se perde (ex.: _Promise_ solta ou consumidor sem _headers_).
2. Criar/atualizar o _adapter_ de borda (`src/observability/frameflow.ts`) e conectar `inject`/`extract` nos pontos de I/O.
3. Adicionar `meta` mínimo apenas nos _wrappers_ de resiliência/infra já existentes.
4. Atualizar `frameflow.topology.json` (layout/cores/legendas) se necessário.

## Critério de Aceite (Validação)

- Teste de fumaça com `FRAMEFLOW_ENABLED=1` e `FRAMEFLOW_OUT` executa um fluxo com ao menos um `retry` ou fronteira assíncrona e gera `.jsonl` válido (1 JSON por linha).
- Eventos compartilham `traceId` contínuo entre produtor e consumidor (e `causationId`/`correlationId` quando aplicável).
- Processo encerra de forma limpa sem _hang_ de timer/socket.
- Execução com `FRAMEFLOW_ENABLED=0` passa nos testes existentes sem regressão de latência ou comportamento.
