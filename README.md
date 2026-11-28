# Rota - Backend API

Este é o repositório do serviço de backend do projeto Rota, desenvolvido com NestJS e Prisma para atender ao sistema de mobilidade urbana (TCC).

## 1. Execução Local

Esta seção descreve como configurar o projeto diretamente em sua máquina.

### Pré-requisitos
*   **Node.js:** Versão 22 ou superior.
*   **Gerenciador de pacotes:** pnpm (recomendado).
*   **Banco de Dados:** PostgreSQL (conforme definido na URL de conexão do Prisma).

### Passo a passo
1.  **Configuração do Ambiente:**
    Certifique-se de configurar o arquivo `.env`.
    
2.  **Instalação de dependências:**
    Na raiz do projeto, execute:
    ```bash
    pnpm install
    ```

3.  **Geração do Prisma Client:**
    ```bash
    pnpm prisma generate
    ```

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
*   **ORM:** Prisma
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

As tabelas sociais, as colunas `avatar_url`/`bio` em `profiles`, os campos de contato do perfil e as tabelas de clube são criadas pelas migrations `drizzle/0000_social_features.sql`, `0001_profile_contact_fields.sql` e `0002_clubs_features.sql`:

```bash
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