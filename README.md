# Home Help: an AI help agent for home services (MVP)

A customer has a pro working in their home and something isn't right. They open Home Help, pick the service, and type what's happening.

- **Simple questions** ("Is this normal?") get an answer straight away.
- **Serious issues** (a burn, damage, rude behaviour, a no-show) get a calm first step, then the offer: *"Do you want to talk to a real support person now?"*
- **Yes** opens a hand-off screen with a ready summary, so the customer never repeats the story.

Capstone prototype. Not an Urban Company product. It never books, cancels, pays, or messages the company or the pro, and it stores nothing. In the real product the summary would go to a support person; here it is only shown on screen.

## Run it locally
1. Install Node 18 or newer.
2. Copy `.env.example` to `.env` and add a Gemini API key.
3. `npm run dev`, then open http://localhost:3100
4. `npm test` runs the safety-net tests (no key needed).

## Deploy (GitHub + Vercel, free)
GitHub Pages can only host static files, and the AI key must stay on a server, so the app runs on Vercel and the code lives on GitHub.
1. Push this folder to a new GitHub repository (for example `home-help-mvp`).
2. On vercel.com, choose **Add New → Project** and import that repository.
3. Under **Environment Variables**, add `LLM_API_KEY_GEMINI` (and optionally `LLM_MODEL`, `LLM_FALLBACK_API_KEY`).
4. Click **Deploy**. Share the `.vercel.app` link with testers.

## Files
| File | What it does |
|---|---|
| `public/` | The three screens: booking tracker, chat, hand-off |
| `api/chat.js` | Checks the message, asks the AI, applies the safety net, returns the reply |
| `prompts/help_agent_v1.txt` | The AI's rules: what to answer, what to refuse, when to offer a person |
| `test/chat.test.js` | Checks the safety net catches serious and emergency words |
