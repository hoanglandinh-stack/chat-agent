# AI Agent Platform

A production-ready AI agent platform with streaming chat, skill packs, document context, image vision, and **reliable server-side file export** — deployable as a single Docker container.

## Features

- **Streaming chat** — SSE-based real-time responses
- **OpenAI-compatible** — works with OpenAI, OpenRouter, DeepSeek, Groq, Together, Ollama, vLLM, and any compatible provider
- **Vision support** — attach images; auto-fallback to a dedicated vision model when the main model is text-only
- **Document context** — attach PDF, DOCX, XLSX, XLS, CSV, TXT, Markdown; content injected as context
- **File preview** — click attached files to preview in-modal (PDF, DOCX, Excel/CSV as table, images)
- **Skill system** — install instruction packs via ZIP upload; injected as system context
- **File export (download)** — skills can produce a real downloadable file (CSV/XLSX/…); generated **server-side**, never as printed code (see below)
- **JWT authentication** — USER and ADMIN roles; first registered user becomes admin
- **Admin panel** — manage LLM settings, skills, documents, and users

## Quick Start

### Docker (recommended)

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000) — register your first account (becomes admin).

### Development

```bash
npm install
npm run dev:backend   # Fastify on :3000
npm run dev:frontend  # Vite on :5173
```

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, Zustand |
| Backend | Node.js 22, Fastify, TypeScript, tsup |
| Database | SQLite (better-sqlite3, file-based) |
| Auth | JWT via @fastify/jwt (7-day expiry) |
| LLM | OpenAI SDK with configurable base URL + tool calling |
| Document parsing / generation | pdf-parse, mammoth (DOCX), SheetJS (XLSX/CSV), csv-parse |

## Configuration

After registering, go to **Settings** (admin only):

| Setting | Description |
|---|---|
| Base URL | Provider API endpoint (e.g. `https://api.openai.com/v1`) |
| API Key | Your provider API key |
| Model | Primary model — **prefer one that supports tool/function calling** for reliable file export |
| Vision Model | Optional — for image OCR/analysis when the main model lacks vision |
| Temperature | Sampling temperature 0–2 |
| System Prompt | Default system message injected into every chat |

## Skill Packages

Skills are instruction packs injected into every chat as system context. Upload a ZIP:

```
my-skill.zip
├── manifest.json      # required: name, description, version, author
└── skill.md           # required: instructions (may include the config blocks below)
```

### File output (download)

A skill can declare that its result is a **downloadable file**, via YAML frontmatter at the top of `skill.md`:

```markdown
---
name: My Skill
output: csv            # csv | xlsx | json | txt | md
output_filename: ket-qua
---
```

When such a skill is active, the platform injects a **file-output contract** instructing the model to **never write code** to create files, and instead return data. The backend then generates the real file (via SheetJS), stores it as a document, strips any code/JSON from the message, attaches the file, and the UI auto-downloads it with **Xem / Tải** (preview / download) buttons.

The data reaches the backend through three layers, in order of reliability:

1. **Tool calling** — the model calls the `export_file(format, filename, rows)` function (most reliable; requires a tool-capable model).
2. **JSON block** — a fenced ` ```json {"format","filename","data":[…]} ` block, if the model can't call tools.
3. **Markdown table** — last-resort parsing of a GFM table in the response.

> The file is built by backend code — not the model, not the browser — so it is reliable, persisted, and re-downloadable.

### Derived columns (`derive`)

Compute columns deterministically from another column (e.g. map a status code → a human label), so they are always correct even if the model omits them:

````markdown
```derive
{
  "source": "ReturnCode (BC)",
  "order": ["STT", "Mã giao dịch", "Action"],
  "columns": { "Action": { "SYSTEM_ERROR (-9000)": "OFP xử lý" } },
  "default": { "Action": "Admin review" }
}
```
````

### Deterministic transform (`transform`)

For tabular tasks, the backend can build the result **entirely from the attached file** — independent of the model — guaranteeing the right rows and columns regardless of file size or how many rows the user uploads:

````markdown
```transform
{
  "format": "csv",
  "filename": "ket-qua",
  "filter": { "column": ["status_bank", "status"], "equals": "PENDING" },
  "columns": [
    { "name": "STT", "index": true },
    { "name": "Mã giao dịch", "from": ["zalopay_id", "merchant_trans_id"] },
    { "name": "Status", "from": ["status_bank", "status"] },
    { "name": "Action", "derive": { "from": "returncode_bc", "map": { "...": "..." }, "default": "Admin" } }
  ]
}
```
````

- Runs when a `transform` skill is enabled **and** a tabular file is **attached** (not pasted).
- Reads **all sheets / all rows** of the uploaded CSV/XLSX, filters, selects/renames columns, and applies derivations — then generates the file. No LLM truncation.
- Column names (`filter.column`, `from`, `derive.from`) accept a **list of candidate names** and match flexibly (e.g. `status_bank` ~ `Status (Bank)` ~ `status`).
- A correct result has exactly the configured columns; a result with many extra columns means the model fallback ran (transform did not trigger).

### Split into multiple files (`split_by`)

Add `split_by` to the transform config to emit **one file per distinct value** of a column. The `filename` may contain `{group}`, and the `index` column (if any) is renumbered `1..n` per file. Fully generic — any skill can split by any column without code changes:

```jsonc
{
  "format": "csv",
  "filename": "ket-qua-{group}",   // → ket-qua-OP.csv, ket-qua-FMC.csv, ...
  "split_by": "Bộ phận",
  "filter": { /* ... */ },
  "columns": [ /* ... */ ]
}
```

The chat streams one `file` event per generated file and attaches them all to the message. The UI shows a chip per file (auto-download only when a single file is produced; multiple files are downloaded on click to avoid browser blocking). Omit `split_by` to produce a single file (backward-compatible).

### Installing the bundled GreenNode skills

```bash
node install-skills.mjs --url http://localhost:3000 --email admin@example.com --password yourpassword
```

## API Reference

### Auth
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register (first user → ADMIN) |
| POST | `/api/auth/login` | — | Login, returns JWT |
| GET | `/api/auth/me` | JWT | Current user info |

### Chat
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/chats` | JWT | List chats |
| POST | `/api/chats` | JWT | Create chat |
| GET | `/api/chats/:id` | JWT | Get chat + messages |
| PUT | `/api/chats/:id` | JWT | Rename chat |
| DELETE | `/api/chats/:id` | JWT | Delete chat |
| POST | `/api/chats/:id/messages` | JWT | Send message — returns **SSE stream** |

**SSE events:** `{"delta":"…"}` (token), `{"file":{…}}` (generated file), `{"content":"…"}` (final cleaned message), `[DONE]`, `{"error":"…"}`.

### Documents
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/documents/upload` | JWT | Upload file (multipart) |
| GET | `/api/documents/:id` | JWT | Get metadata |
| GET | `/api/documents/:id/raw` | JWT | Serve / download original file |
| GET | `/api/documents/:id/view` | JWT | HTML preview |
| DELETE | `/api/documents/:id` | JWT | Delete |

### Skills
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/skills` | JWT | List skills (includes declared `output_format`) |
| POST | `/api/admin/skills/upload` | ADMIN | Upload ZIP |
| POST | `/api/admin/skills/:id/enable` | ADMIN | Enable |
| POST | `/api/admin/skills/:id/disable` | ADMIN | Disable |
| DELETE | `/api/admin/skills/:id` | ADMIN | Delete |

### Admin
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET / PUT | `/api/admin/settings` | ADMIN | Get / update LLM settings |
| GET | `/api/admin/users` | ADMIN | List users |
| PATCH | `/api/admin/users/:id/role` | ADMIN | Change role |
| DELETE | `/api/admin/users/:id` | ADMIN | Delete user |

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Server port (`8080` in Docker) |
| `DATA_DIR` | `./data` | Directory for SQLite DB and uploaded files |
| `JWT_SECRET` | *(insecure default)* | JWT signing secret — **change in production** |
| `NODE_ENV` | `development` | Set to `production` in Docker |

## Data Persistence

All data lives in a single SQLite file under `DATA_DIR`, with uploaded and generated files at `DATA_DIR/uploads/`. Mount a volume to persist it:

```yaml
volumes:
  - ./data:/app/data
```

> ⚠️ Without a persistent volume, redeploying/restarting the container starts with an empty database — re-register the admin, reconfigure the LLM, and re-upload skills.

## Project Structure

```
├── backend/src/
│   ├── db/          # SQLite setup + schema
│   ├── middleware/  # JWT auth, admin guard
│   ├── parsers/     # PDF, DOCX, XLSX, CSV, text parsers
│   ├── routes/      # API route handlers
│   ├── services/    # chat, document, llm, auth, skill, export logic
│   └── types/       # TypeScript models
├── frontend/src/    # React app (api, components, hooks, pages, store)
├── greennode-agentbase-skills/  # bundled skill packs (used by install-skills.mjs)
├── Dockerfile       # Multi-stage production build
└── docker-compose.yml
```
