# @kentaro/api

NestJS (ESM) API. Runs on port `3000`, all routes are prefixed with `/api`.

```bash
yarn dev        # watch mode
yarn build      # compile to dist/
yarn start:prod # node dist/main.js
yarn test       # unit tests (Vitest)
yarn test:e2e   # e2e tests (Vitest + supertest)
yarn lint       # oxlint (type-aware)
```

Environment: `PORT` (default `3000`), `CORS_ORIGIN` (default `http://localhost:4200`).
