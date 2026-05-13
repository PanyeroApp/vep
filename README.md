<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/ca79bb92-63d8-4532-a139-e0849a089682

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in `.env.local` to your Gemini API key and set `VITE_MEDIA_BACKEND_URL` to the backend URL. Keep the frontend static: only `VITE_*` backend path/base URL values belong in the browser bundle.
3. Run the app:
   `npm run dev`

## Backend

The media generation API runs in `backend/` and keeps Hugging Face, Vercel AI Gateway, Firebase Admin, and database secrets server-side.

1. Copy `backend/.env.example` to `backend/.env`.
2. Fill in Firebase Admin credentials, `DATABASE_URL`, `HF_TOKEN`, and `AI_GATEWAY_API_KEY`.
3. Start Postgres and the backend:
   `docker compose up --build`

The frontend sends the signed-in Firebase user's ID token to the backend. The backend verifies it with Firebase Admin, stores generation records in Prisma/Postgres, then calls Hugging Face image generation or Vercel AI Gateway video generation.

User-facing API paths are backend-owned:
- `POST /api/media/generate-image`
- `POST /api/media/generate-video`
- `POST /api/media/browse-url`
- `POST /api/media/proxy`

The browser calls these through `VITE_MEDIA_BACKEND_URL` plus the `VITE_*_PATH` values in `.env.example`; upstream provider URLs and API secrets stay in `backend/.env`.
