# Lemlist Sentiment Tool

A local web app that analyzes lead engagement sentiment from Lemlist campaigns using OpenAI.

## Prerequisites

- Node.js 18+
- A Lemlist account with API access
- An OpenAI API key

## Local Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.local.example .env.local
```

Open `.env.local` and fill in your keys:

```env
LEMLIST_API_KEY=your_lemlist_api_key_here
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
```

**Where to find your keys:**
- Lemlist API key: Settings → Integrations → API in your Lemlist dashboard
- OpenAI API key: platform.openai.com → API Keys

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

1. **Select campaigns** — Check one or more campaigns from the list
2. **Select a lead** — Choose a lead from the campaigns you selected
3. **Analyze** — Click "Analyze Lead" to run AI sentiment analysis
4. **Review results** — See sentiment, summary, key insights, and recommended action

## Project Structure

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full technical overview, data model, and implementation status.

## Security Notes

- API keys are never sent to the browser — all Lemlist and OpenAI calls happen server-side via Next.js API routes
- `.env.local` is gitignored by default and must never be committed

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start local dev server (hot reload) |
| `npm run build` | Build for production |
| `npm run lint` | Run ESLint |
