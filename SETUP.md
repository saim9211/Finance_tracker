# Smart Expense Tracker - Setup Guide

## Prerequisites
- Node.js (v14 or higher)
- npm or yarn

## Installation Steps

### 1. Install Dependencies
```bash
npm install
```

This will install:
- express (web server)
- cors (cross-origin requests)
- dotenv (environment variables)
- node-fetch (API calls)
- nodemon (development auto-reload)

### 2. Configure Gemini API Key
Edit the `.env` file and replace with your actual API key:
```
GEMINI_API_KEY=your_actual_gemini_api_key_here
PORT=3000
```

Get your API key from: https://ai.google.dev/

### 3. Run the Server

**Development mode (with auto-reload):**
```bash
npm run dev
```

**Production mode:**
```bash
npm start
```

The server will start at `http://localhost:3000`

### 4. Access the Frontend
Open `Index.html` in your browser or serve it with a local server:
```bash
# Using Python
python -m http.server 8000

# Using Node.js (npx)
npx http-server
```

Then visit: `http://localhost:8000`

## API Endpoints

### Extract Expense
- **POST** `/expense/extract`
- Body: `{ "text": "description of expense" }`
- Returns extracted expense data

### Analyze Expenses
- **POST** `/expense/analyze`
- Body: `{ "budget": 50000, "timeRange": "month" }`
- Returns analysis and AI insights

### Get All Expenses
- **GET** `/expenses`
- Returns all stored expenses

### Delete Expense
- **DELETE** `/expense/:id`
- Deletes specific expense

## Database
- Expenses are stored in `expenses.json` (auto-created)

## Troubleshooting

### "GEMINI_API_KEY not found"
- Make sure `.env` file exists in the root directory
- Verify you added your actual API key (not the placeholder)
- Restart the server after updating `.env`

### "Cannot find module"
- Run `npm install` again
- Clear node_modules and reinstall if needed

### Port already in use
- Change `PORT` in `.env` to a different port (e.g., 3001)

## Features
✅ AI-powered expense extraction using Gemini API
✅ Natural language processing for expense text
✅ Voice input support
✅ Receipt image processing with OCR
✅ Smart budget analysis and insights
✅ Category-based expense tracking
✅ Full CRUD operations

Happy tracking! 🎉
