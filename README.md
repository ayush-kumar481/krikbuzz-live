# 🏏 Krikbuzz Live

**Krikbuzz Live** is a real-time cricket match centre featuring live scoreboards, ball-by-ball updates, AI-powered commentary, predictions, leaderboards, and fan chat.

## Features

- Live cricket scores and ball-by-ball updates.
- AI-powered commentary and Ask the Match.
- Match predictions and leaderboard.
- Real-time fan chat.
- Admin dashboard for match management and simulator controls.
- User authentication and role-based access control.

## Tech Stack

- **Frontend:** React, TypeScript, Tailwind CSS, Vite
- **Backend:** Node.js, Express, TypeScript
- **Database:** PostgreSQL (Neon)
- **Real-time:** WebSockets
- **AI:** Google Gemini
- **Deployment:** Vercel and Render

## Live Demo

[Visit Krikbuzz Live](https://krikbuzz-live-azure-ten.vercel.app)

## Admin Dashboard

The admin dashboard provides access to match management, simulator controls, and live match statistics.

To access it:
1. Create an account and log in.
2. Assign your account the `admin` role in the database.
3. Log in again to access the Admin section.

**Admin credentials:** 

email : admin@gmail.com

password : admin123

## Local Setup

```bash
# Clone the repository
git clone https://github.com/ayush-kumar481/krikbuzz-live.git

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

Configure the required environment variables using the provided `.env.example` files before running the application.
