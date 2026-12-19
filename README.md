# Aura Elite Clothing

Production-grade, single-brand Indian D2C fashion e-commerce platform built as a **modular monolith + separate background worker** inside a **pnpm + Turborepo monorepo**.

## Applications

| App            | Path              | Port     | Stack                                            |
| :------------- | :---------------- | :------- | :----------------------------------------------- |
| **Storefront** | `apps/storefront` | `3000`   | Next.js 16 App Router, React 19, Tailwind CSS v4 |
| **Admin**      | `apps/admin`      | `3001`   | Next.js 16 App Router, React 19, Tailwind CSS v4 |
| **API**        | `apps/api`        | `4000`   | Express 5, TypeScript, Zod 4, Pino, Prisma 7     |
| **Worker**     | `apps/worker`     | internal | BullMQ 6, Transactional Outbox relay             |

## Documentation

Start with `AGENTS.md` and `docs/`:

- [PRD](docs/PRD.md) · [Technical PRD](docs/TECHNICAL_PRD.md) · [Architecture](docs/ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md) · [API Spec](docs/API_SPECIFICATION.md) · [Security](docs/SECURITY.md)
- [UI/UX Guidelines](docs/UI_UX_GUIDELINES.md) · [Roadmap](docs/IMPLEMENTATION_ROADMAP.md) · [Testing Strategy](docs/TESTING_STRATEGY.md)
- [**Progress tracker**](docs/PROGRESS.md)
- [ADRs](docs/adr/README.md)

## Quick Start (Local Development)

```bash
cp .env.example .env
pnpm install
pnpm infra:up           # Postgres :5432, Redis :6379, MinIO :9000/9001, Mailpit :1025/8025
pnpm db:generate
pnpm db:migrate:deploy  # apply existing migrations
pnpm db:seed
pnpm dev
```

All apps read this one `.env` at the repository root. If a Docker port is already in use, change it at the top of `.env` and in the matching URL. After editing `schema.prisma`, create a migration with `pnpm db:migrate`.

## Verification Commands

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
