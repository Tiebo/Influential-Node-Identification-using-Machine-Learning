# Frontend (React + Vite)

## Setup

```bash
cd frontend
npm install
```

## Run

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Test

```bash
npm run test -- --run
```

## Generate API Types

1. Export backend OpenAPI first:

```bash
cd ../backend
python scripts/export_openapi.py
```

2. Generate types:

```bash
cd ../frontend
npm run gen:types
```
