# HHESMS frontend

The React + Vite app for the Hospital Employee Scheduling & Management System.

**Setup, running, dummy data and production builds are in the project guide:
[`../README.md`](../README.md).**

Frontend-specific documents:

* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the app is organised (pages, data layer, hooks).
* [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md): the REST API the app talks to.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on <http://localhost:5173>; forwards `/api` to the backend |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves `dist/` locally to look at the build (without the `/api` forwarding) |
| `npm run lint` | ESLint |

Settings live in `.env.development` (see `.env.example`): `VITE_API_URL`, and
`DEV_API_PROXY_TARGET` for where the dev server forwards `/api`.
