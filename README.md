# Rota - Backend API

Este é o repositório do serviço de backend do projeto Rota, desenvolvido com NestJS e Drizzle ORM para atender ao sistema de mobilidade urbana (TCC).

## 1. Execução Local

Esta seção descreve como configurar o projeto diretamente em sua máquina.

### Pré-requisitos
*   **Node.js:** Versão 22 ou superior.
*   **Gerenciador de pacotes:** pnpm (recomendado).
*   **Banco de Dados:** PostgreSQL com **PostGIS** (conforme `DATABASE_URL`).

### Passo a passo
1.  **Configuração do Ambiente:**
    Certifique-se de configurar o arquivo `.env`.
    
2.  **Instalação de dependências:**
    Na raiz do projeto, execute:
    ```bash
    pnpm install
    ```

3.  **Aplicar migrations (Drizzle):**
    ```bash
    pnpm drizzle:migrate
    ```

    > As migrations `drizzle/0000..0012` **não são totalmente standalone num DB vazio**: `0000` altera tabelas-base que devem já existir e `CREATE EXTENSION postgis` aparece em `0010`. Use PostgreSQL+PostGIS com schema base provisionado.

4.  **Iniciar em modo de desenvolvimento:**
    ```bash
    pnpm run start:dev
    ```

---

## 2. Execução com Docker

O projeto inclui um arquivo `Dockerfile` otimizado para produção, utilizando multi-stage build para reduzir o tamanho da imagem final.

### Pré-requisitos
*   **Docker:** Certifique-se de ter o Docker Desktop ou o motor do Docker instalado em sua máquina.

### Passo a passo
1.  **Construção da imagem:**
    No diretório raiz (onde está o Dockerfile), execute o comando para construir a imagem:
    ```bash
    docker build -t rota-backend .
    ```

2.  **Execução do container:**
    Após a construção, você pode rodar o container expondo a porta 3000:
    ```bash
    docker run -p 3000:3000 --env-file .env rota-backend
    ```

> **Nota:** Certifique-se de ter o arquivo ".env" correto no momento da execução.

---

## Estrutura do Projeto e Tecnologias
*   **Framework:** NestJS
*   **ORM:** Drizzle ORM (`drizzle-kit`; **não** Prisma)
*   **Gerenciamento de pacotes:** pnpm
*   **Monitoramento:** Sentry
*   **Filas:** BullMQ (com Redis)
*   **Validação:** class-validator e class-transformer

## Funcionalidades sociais (posts, likes, comentários, salvos, perfil e feed)

Todas as rotas abaixo exigem o token de acesso (`Authorization: Bearer <token>`) e respondem no formato `{ success, message, data }`.

| Método | Rota | Descrição |
| --- | --- | --- |
| `POST` | `/posts` | Cria um post com texto, uma corrida (`runId`) ou ambos |
| `GET` | `/posts/:postId` | Detalhe do post com métricas e estado do visitante |
| `PATCH` / `DELETE` | `/posts/:postId` | Edita/exclui apenas os próprios posts |
| `POST` / `DELETE` | `/posts/:postId/like` | Curtir (kudos) / descurtir |
| `GET` | `/posts/:postId/likes` | Lista quem curtiu |
| `POST` / `GET` | `/posts/:postId/comments` | Comentar / listar comentários |
| `PATCH` / `DELETE` | `/comments/:commentId` | Editar/excluir o próprio comentário |
| `POST` / `DELETE` | `/posts/:postId/save` | Salvar / remover dos salvos |
| `GET` / `DELETE` | `/saved` e `/saved/:postId` | Lista de salvos / remover dos salvos |
| `GET` | `/profile` | Perfil do usuário autenticado com estatísticas, e-mail, nome completo e telefone |
| `PATCH` | `/profile` | Atualiza `avatarUrl`, `fullName`, `phone`, `alias`, `bio` e demais campos |
| `POST` | `/profile/avatar` | Upload da foto de perfil (`multipart/form-data`, campo `file`, até 5 MB: JPG/PNG/WEBP/GIF) |
| `DELETE` | `/profile` | Exclui a conta (cascata em posts, likes, comentários e salvos) |
| `GET` | `/profiles/:userId` | Perfil público com estatísticas e relacionamento |
| `GET` | `/profiles/:userId/posts` | Posts de um perfil |
| `POST` / `DELETE` | `/profiles/:userId/follow` | Seguir / deixar de seguir |
| `GET` | `/profiles/:userId/followers` e `/following` | Seguidores / perfis seguidos |
| `GET` | `/feed?scope=all&limit=20&offset=0` | Feed estilo Strava: cards de atividade com atleta, distância, ritmo, tempo, rota GeoJSON, curtidas, comentários e salvos |

O escopo do feed aceita `all` (padrão), `following` (perfis seguidos + próprios posts) e `mine`. O limite é de 1 a 50 itens por página.

### Atividades / detalhes da corrida

| Método | Rota | Descrição |
| --- | --- | --- |
| `POST` | `/runs` | Salva a atividade: datas, duração, distância, pace, calorias, título, local, foto do local, frequência cardíaca, cadência, elevação, anotações e trackpoints |
| `GET` | `/runs/:runId` | Detalhes da própria atividade: métricas formatadas, rota GeoJSON, gráfico de pace a cada 100 m e anotações |

`POST /runs` grava os trackpoints (`latitude`, `longitude`, `altitude`, `speed_mps`, `recorded_at`) e monta a geometria `LINESTRING` da rota na mesma transação. O `GET /runs/:runId` devolve `metrics.elapsedTime` (`28:45`), `metrics.averagePaceFormatted` (`5'31"/km`), `route` (GeoJSON), `paceIntervals` (com `isFastest` no intervalo mais rápido), `location` e `notes`. A elevação usa o valor informado ou, na ausência dele, a soma dos ganhos positivos entre trackpoints. Atividades de outros usuários retornam `404`.

### Clubes / comunidades

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/clubs` | Lista clubes |
| `POST` | `/clubs` | Cria clube; o autor entra como `OWNER` |
| `GET` | `/clubs/:clubId` | Capa, logo, localização, membros, desafio coletivo e vínculo do visitante |
| `POST` / `DELETE` | `/clubs/:clubId/join` | Aderir / sair do clube |
| `POST` | `/clubs/:clubId/invite` | Link e texto de convite |
| `GET` / `POST` | `/clubs/:clubId/events` | Agenda do clube / criar evento (somente membros) |
| `GET` | `/clubs/:clubId/leaderboard?period=week` | Ranking de distância (`week`, `month` ou `all`) |
| `GET` | `/clubs/:clubId/feed` | Feed de atividades do clube |
| `POST` | `/clubs/:clubId/posts` | Publica texto e/ou corrida no clube (somente membros) |

O desafio coletivo é calculado somando a distância das corridas dos membros dentro da janela configurada no clube (`challengeStartsAt`/`challengeEndsAt`; por padrão, o mês atual). O `progressPercent` é limitado a 100%.

### Integração com a tela "Editar Perfil"

| Campo da tela | Backend |
| --- | --- |
| Foto de perfil | `POST /profile/avatar` (upload) ou `PATCH /profile` com `avatarUrl` (URL http(s)/data URL). A URL retornada é servida em `/uploads/avatars/...` |
| Nome completo | `PATCH /profile` com `fullName` |
| Número de telefone | `PATCH /profile` com `phone` |
| E-mail | Disponível em `GET /profile` (`user.email`); a alteração de e-mail ainda não é suportada |
| Nome de usuário | `PATCH /profile` com `alias` (único) |
| Salvar alterações | `PATCH /profile` |
| Excluir conta | `DELETE /profile` |

As imagens enviadas ficam em `uploads/` (pasta ignorada pelo Git); em produção, monte essa pasta como volume persistente ou substitua o storage por S3/CDN.

### Integração com a tela "Clube"

| Elemento da tela | Backend |
| --- | --- |
| Capa, logo, nome, localização e membros | `GET /clubs/:clubId` (`coverUrl`, `logoUrl`, `name`, `location`, `stats.members`) |
| Aderir ao Clube / Convidar | `POST /clubs/:clubId/join` e `POST /clubs/:clubId/invite` |
| Desafio de Grupo | `GET /clubs/:clubId` → `challenge` (`currentKm`, `targetKm`, `progressPercent`) |
| Próximos Treinos | `GET /clubs/:clubId/events?status=upcoming` (já vem com `month`, `day`, `time` e `distanceLabel`) |
| Leaderboard Semanal | `GET /clubs/:clubId/leaderboard?period=week` |
| Feed do Clube | `GET /clubs/:clubId/feed`; cada card traz `club` e os mesmos contadores de `GET /feed` |

### Atividades e metas (tela "Gravar")

Apenas esportes de movimentação são suportados: corrida (`RUN`) e pedalada (`BIKE`). Não há catálogo de esportes nem musculação — os cards e o botão "Mais esportes" continuam sendo responsabilidade do frontend.

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/activities/summary` | Uma única chamada com a meta e a última corrida/pedalada, já formatadas para os cards |
| `GET` / `POST` | `/activities/runs` | Lista / salva corridas finalizadas |
| `GET` | `/activities/runs/latest` | Última corrida |
| `GET` / `POST` | `/activities/cycling` | Lista / salva pedaladas finalizadas |
| `GET` | `/activities/cycling/latest` | Última pedalada |
| `POST` | `/goals` | Define meta de treinos (`ALL`, `RUN` ou `BIKE`; `WEEK` ou `MONTH`) |
| `GET` | `/goals/progress` | Progresso, treinos restantes e percentual |

`POST /runs` continua funcionando e sempre grava uma corrida. O progresso da meta é calculado a partir das atividades; sem meta cadastrada, o backend usa 35 treinos/mês ou 7 treinos/semana como referência.

| Elemento da tela | Backend |
| --- | --- |
| Progresso da Meta / "14 treinos restantes" / 60% | `GET /activities/summary` → `goal` ou `GET /goals/progress` |
| Card Corrida | `GET /activities/summary` → `sports[0].last.summary` (`Ontem • 5,2 km`) |
| Card Pedalada | `GET /activities/summary` → `sports[1].last.summary` (`Há 3 dias • 18,0 km`) |
| Botão "Início" | O backend espera a atividade finalizada em `POST /activities/runs` ou `/activities/cycling` |

### Ranking global e pontos (tela "Evolução no Ranking")

O ranking é global e calculado a partir de um ledger de pontos (`point_transactions`). As regras atuais são: 4 pt/km de corrida (+10 pt com pace < 5'00" e +30 pt com pace < 4'40"), 1 pt/km de pedalada, +25 pt na primeira atividade de uma semana consecutiva e +50 pt ao concluir um desafio de clube. A pontuação é idempotente por atividade, semana e desafio.

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/ranking/evolution?period=all&history=4w` | Tela completa: posição, pontos, variação, rivais, histórico, sugestões e extrato |
| `GET` | `/ranking?period=week\|month\|all` | Leaderboard global paginado por pontos |
| `GET` | `/ranking/me` | Posição do usuário autenticado e rivais próximos |
| `GET` | `/ranking/history?range=4w\|3m` | Histórico de posição (`4w` ou `3m`) |
| `GET` | `/ranking/suggestions` | Sugestões para ultrapassar o rival da frente |
| `GET` | `/ranking/points` | Extrato de pontos paginado |

| Elemento da tela | Backend |
| --- | --- |
| Posição Atual / "8º" / "+4 posições" / pontos | `GET /ranking/evolution` → `hero` |
| "Para o 7º lugar" e "Margem do 9º" | `GET /ranking/evolution` → `rivals.ahead` / `rivals.behind` |
| Histórico de Posição (4 semanas / 3 meses) | `GET /ranking/evolution` → `history.points` |
| Sugestões para Ultrapassar | `GET /ranking/evolution` → `suggestions` |
| Extrato de Pontos | `GET /ranking/evolution` → `statement` ou `GET /ranking/points` |

O histórico é calculado a partir dos próprios lançamentos de pontos, sem snapshots ou job agendado: para cada semana/mês, o backend soma as conquistas até o fim do período e recalcula a posição. `POST /activities/runs`, `/activities/cycling` e `/runs` alimentam a pontuação automaticamente.

Há migrations `drizzle/0000_*.sql` … `0012_*.sql` (13 no total; payment em `0009`, notifications em `0012`, PostGIS em `0010`, etc.). Aplicar com `pnpm drizzle:migrate`. Exemplos:

```bash
pnpm drizzle:migrate
```

## Planos e assinatura (AbacatePay)

O plano **PRO** é cobrado mensalmente (R$ 49,90) no cartão de crédito, com
7 dias grátis configuráveis. A primeira cobrança ocorre ao fim do teste.

### Rotas

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/payment/plans` | Catálogo público de planos |
| `GET` | `/payment/subscription` | Plano efetivo, assinatura e últimas cobranças |
| `POST` | `/payment/checkout` | Cria o checkout da assinatura PRO |
| `POST` | `/payment/subscription/sync` | Reconcilia o status com a AbacatePay |
| `POST` | `/payment/subscription/cancel` | Cancela a assinatura ativa |
| `GET` | `/payment/transactions` | Histórico paginado de cobranças |
| `POST` | `/payment/webhook` | Recebe os eventos da AbacatePay |
| `GET` | `/payment/return` | Redireciona o checkout para o app |

### Configuração

```env
API_PUBLIC_URL=https://sua-api.com
APP_DEEP_LINK=rotafrontend://plans
ABACATEPAY_WEBHOOK_SECRET=...
ABACATEPAY_WEBHOOK_PUBLIC_KEY=
ABACATEPAY_PLAN_PRO_PRICE_CENTS=4990
ABACATEPAY_PLAN_PRO_TRIAL_DAYS=7
ABACATEPAY_PLAN_PRO_PRODUCT_EXTERNAL_ID=rota-pro-monthly-trial7-v1
```

No painel da AbacatePay:

* habilite assinaturas na conta;
* cadastre o webhook `https://sua-api.com/payment/webhook` com os eventos
  `subscription.*` e `checkout.refunded`;
* use uma chave de API com as permissões `PRODUCT:CREATE`, `CUSTOMER:CREATE`,
  `SUBSCRIPTION:CREATE`, `SUBSCRIPTION:READ` e `SUBSCRIPTION:DELETE`.

O webhook valida o `X-Webhook-Secret` em tempo constante e a assinatura
`X-Webhook-Signature` (HMAC-SHA256 em base64, sobre o corpo bruto). Eventos são
deduplicados por `id` e cobranças por `payment.id`, então retentativas não
duplicam transações.

### Migration

```bash
pnpm drizzle:generate
pnpm drizzle:migrate
```

## Scripts Disponíveis
*   `pnpm run build`: Compila o projeto para a pasta `dist`.
*   `pnpm run start:dev`: Inicia a aplicação em modo de observação (watch).
*   `pnpm run test`: Executa a suíte de testes com Jest.
*   `pnpm run lint`: Verifica a qualidade do código com ESLint.

---

## fluxo de trabalho

Se você é novo no projeto ou precisa de ajuda com o fluxo de trabalho e comandos do Git, consulte o nosso guia passo a passo:

👉 **[Guia Prático de Git e Workflow (`docs/git.md`)](docs/git.md)**

---

# Configuração de Pacotes Privados (`.npmrc`)

Este projeto utiliza pacotes privados hospedados no **GitHub Packages** sob o escopo `@ROTA-TCC`. O arquivo `.npmrc` na raiz instrui o gerenciador de pacotes (`pnpm`, `npm` ou `yarn`) a buscar essas dependências no registro do GitHub e autenticar o acesso.

---

## O O que o arquivo faz

```ini
@ROTA-TCC:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=ghp_SEU_TOKEN