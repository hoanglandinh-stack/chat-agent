# ── Stage 1: Build Frontend ────────────────────────────────────────────────────
FROM node:22-alpine AS frontend-builder
WORKDIR /build
COPY package.json ./
COPY frontend/package.json ./frontend/
RUN npm install -w frontend --legacy-peer-deps
COPY frontend/ ./frontend/
RUN npm run build -w frontend

# ── Stage 2: Build Backend ─────────────────────────────────────────────────────
FROM node:22-alpine AS backend-builder
WORKDIR /build
COPY package.json ./
COPY backend/package.json ./backend/
RUN npm install -w backend --legacy-peer-deps
COPY backend/ ./backend/
RUN npm run build -w backend

# ── Stage 3: Production Image ──────────────────────────────────────────────────
FROM node:22-alpine AS production
WORKDIR /app

# Install production deps
COPY package.json ./
COPY backend/package.json ./backend/
RUN npm install -w backend --omit=dev --legacy-peer-deps

# Copy built backend
COPY --from=backend-builder /build/backend/dist ./backend/dist

# Copy frontend dist into expected location relative to backend dist
COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

RUN mkdir -p /app/data

EXPOSE 8080
ENV PORT=8080
ENV DATA_DIR=/app/data
ENV NODE_ENV=production

CMD ["node", "backend/dist/index.js"]
