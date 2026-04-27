# AI Todo Agent

A full-stack React and Express todo app with:

- prompt-driven CRUD through an AI-style agent
- MongoDB-ready persistence with a safe in-memory fallback
- manual todo editor for direct create and update flows
- polished dashboard that shows each todo's purpose

## Run locally

1. Install dependencies:

```bash
npm install
```

2. Start MongoDB if you want a real database:

```bash
docker compose up -d
```

3. Start the app:

```bash
npm run dev
```

Frontend: `http://localhost:5173`  
API: `http://localhost:4000`

If MongoDB is unavailable, the app still works with an in-memory data store so the UI and prompt agent remain usable.
