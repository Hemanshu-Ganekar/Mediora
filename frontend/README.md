<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Mediora frontend

The frontend uses the authenticated FastAPI service for clinical records,
accounts, file storage, document parsing, translation, and assistant chat.

## Run locally

1. Follow [the backend setup](../backend/README.md) to configure MongoDB and
   start FastAPI.
2. From this directory, install frontend dependencies with `npm install`.
3. Start the frontend using `npm run dev`.

Set `GEMINI_API_KEY` in `backend/.env` to enable AI-backed endpoints. The
frontend does not provide demo or offline substitutes for backend records.
