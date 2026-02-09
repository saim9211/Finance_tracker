const express = require("express");
const cors = require("cors");
const fs = require("fs");
const fetch = require("node-fetch");
const multer = require('multer');
const upload = multer({ dest: 'uploads/' });
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

/* ===== Server-Sent Events (SSE) clients ===== */
let sseClients = [];

const sendEventToAll = (event, data) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    sseClients.forEach(c => {
        try { c.res.write(payload); } catch (e) { /* ignore broken connection */ }
    });
};

app.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const clientId = Date.now();
    const newClient = { id: clientId, res };
    sseClients.push(newClient);

    // send initial ping with current expenses
    try {
        const data = readDB();
        res.write(`event: update\ndata: ${JSON.stringify(data)}\n\n`);
    } catch (e) {}

    req.on('close', () => {
        sseClients = sseClients.filter(c => c.id !== clientId);
    });
});

const DB_FILE = "./expenses.json";

/* ---------- UTILS ---------- */
const readDB = () => {
    if (!fs.existsSync(DB_FILE)) return [];
    try {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (err) {
        console.error("Error reading database:", err);
        return [];
    }
};

const saveDB = (data) => {
    try {
        fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
        // broadcast updated data to SSE clients
        try { sendEventToAll('update', data); } catch (e) {}
    } catch (err) {
        console.error("Error saving database:", err);
    }
};

const callGemini = async (prompt) => {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY not found in environment variables");
    }

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }]
                })
            }
        );

        if (!response.ok) {
            const errorData = await response.json();
            console.error("Gemini API Error Response:", errorData);
            throw new Error(`Gemini API Error: ${JSON.stringify(errorData)}`);
        }

        const data = await response.json();
        
        if (!data.candidates || !data.candidates[0]?.content?.parts?.[0]?.text) {
            console.error("Invalid Gemini response structure:", data);
            throw new Error("Invalid response from Gemini API");
        }

        return data.candidates[0].content.parts[0].text;
    } catch (err) {
        console.error("Gemini API call failed:", err.message);
        throw err;
    }
};

/* ---------- FALLBACK EXPENSE EXTRACTION (No API) ---------- */
const extractExpenseWithFallback = (text) => {
    console.log("🔄 Using fallback extraction (no API)");
    
    const expenses = [];
    const lines = text.split('\n').filter(l => l.trim());
    
    lines.forEach(line => {
        const trimmed = line.trim();
        if (!trimmed) return;
        
        // Extract amount from text (rupees, rs, ₹)
        const amountMatch = trimmed.match(/(?:₹|rs|rupees?|for\s+)?(\d+(?:[.,]\d{2})?)/i);
        if (!amountMatch) return;
        
        const amount = parseFloat(amountMatch[1].replace(',', '.'));
        if (amount <= 0) return;
        
        // Determine category based on keywords
        let category = 'other';
        const lowerText = trimmed.toLowerCase();
        
        if (lowerText.match(/food|eat|lunch|breakfast|dinner|coffee|cafe|cafe|restaurant|pizza|burger|biryani|tea|snack|meal|dine/)) {
            category = 'food';
        } else if (lowerText.match(/travel|uber|taxi|auto|bus|train|ride|fuel|gas|car|bike|vehicle|cab|rickshaw|metro|railway/)) {
            category = 'travel';
        } else if (lowerText.match(/shop|buy|cloth|dress|shirt|pants|shoes|book|mall|bazaar|store|purchase|shopping|clothes/)) {
            category = 'shopping';
        } else if (lowerText.match(/repair|fix|maintenance|service|clean|wash|plumber|mechanic|maintenance/)) {
            category = 'maintenance';
        }
        
        // Extract description
        const descMatch = trimmed.match(/^(.+?)(?:₹|\d|rs)/i);
        let description = descMatch ? descMatch[1].trim() : trimmed.substring(0, 100);
        description = description.replace(/for\s+$/i, '').trim().substring(0, 100) || category;
        
        // Get today's date
        const today = new Date();
        const date = today.toISOString().split('T')[0];
        
        expenses.push({
            amount: parseFloat(amount.toFixed(2)),
            category: category,
            date: date,
            description: description
        });
    });
    
    return expenses;
};

/* ---------- EXPENSE EXTRACTION ---------- */
app.post("/expense/extract", async (req, res) => {
    // keep this for direct text extraction

    const { text, source = 'text' } = req.body;

    if (!text || typeof text !== 'string') {
        return res.status(400).json({ error: "Valid text input required" });
    }

    try {
        let validExpenses = [];
        
        // Try Gemini AI first
        try {
            console.log(`🔍 Attempting AI extraction via Gemini API (source: ${source})...`);
            
            const prompt = `
You are an expert expense tracking AI. Extract expense information from the given text and return ONLY valid JSON.

RULES:
1. Return ONLY JSON, no markdown, no explanations
2. Amount must be a NUMBER (not string)
3. Category must be ONE of: food, travel, shopping, maintenance, other
4. Date format: YYYY-MM-DD (use today's date if not specified)
5. Description should be concise (max 100 chars)
6. If multiple expenses, return an ARRAY of objects

OUTPUT FORMAT:
{
  "expenses": [
    {
      "amount": 150.50,
      "category": "food",
      "date": "2026-02-09",
      "description": "Lunch at restaurant"
    }
  ]
}

TEXT TO ANALYZE:
"${text}"

IMPORTANT: Return ONLY the JSON object, nothing else.
`;

            const aiResponse = await callGemini(prompt);
            
            // Clean the response (remove markdown if any)
            const cleanJson = aiResponse
                .replace(/```json/g, '')
                .replace(/```/g, '')
                .trim();
            
            const result = JSON.parse(cleanJson);
            const expensesArray = Array.isArray(result.expenses) ? result.expenses : [result];
            
            // Validate expenses
            validExpenses = expensesArray.filter(exp => 
                exp.amount && typeof exp.amount === 'number' && 
                exp.category && typeof exp.category === 'string'
            );
            
            if (validExpenses.length > 0) {
                console.log("✅ Gemini AI extracted", validExpenses.length, "expense(s)");
            } else {
                throw new Error("No valid expenses from AI");
            }
            
        } catch (geminiErr) {
            console.log(`⚠️ Gemini API unavailable, using fallback extraction:`, geminiErr.message);
            
            // Fallback: Use pattern-based extraction
            const fallbackExpenses = extractExpenseWithFallback(text);
            validExpenses = fallbackExpenses.filter(exp => 
                exp.amount && typeof exp.amount === 'number' && 
                exp.category && typeof exp.category === 'string'
            );
            
            if (validExpenses.length === 0) {
                return res.status(400).json({ 
                    error: "Could not extract expense from text",
                    hint: "Try format: 'Lunch at cafe for 250 rupees' or '₹150 for grocery shopping'"
                });
            }
            
            console.log("✅ Fallback extraction successful:", validExpenses.length, "expense(s)");
        }

        // Add metadata
        const expensesWithMeta = validExpenses.map(exp => ({
            ...exp,
            id: Date.now() + Math.random().toString(36).substr(2, 9),
            createdAt: new Date().toISOString(),
            source: source // Use the source from request (text or voice)
        }));

        // Save to database
        const currentExpenses = readDB();
        const updatedExpenses = [...currentExpenses, ...expensesWithMeta];
        saveDB(updatedExpenses);

        console.log(`✅ Successfully saved ${validExpenses.length} expense(s) from ${source}`);
        res.json({ 
            success: true,
            count: validExpenses.length,
            expenses: expensesWithMeta 
        });

    } catch (err) {
        console.error("❌ Extraction error:", err.message);
        res.status(500).json({ 
            error: "Failed to extract expense", 
            details: err.message 
        });
    }
});


/* ---------- AUDIO UPLOAD & TRANSCRIPTION ---------- */

async function uploadToAssembly(filePath) {
    // uploads a binary file to AssemblyAI's upload endpoint and returns an upload_url
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    if (!apiKey) throw new Error('ASSEMBLYAI_API_KEY not configured');

    const data = fs.readFileSync(filePath);
    const res = await fetch('https://api.assemblyai.com/v2/upload', {
        method: 'POST',
        headers: {
            'authorization': apiKey,
            'content-type': 'application/octet-stream'
        },
        body: data
    });

    if (!res.ok) {
        const err = await res.text();
        throw new Error(`Assembly upload failed: ${res.status} ${err}`);
    }

    const json = await res.json();
    return json.upload_url;
}

async function createAssemblyTranscription(uploadUrl) {
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    const res = await fetch('https://api.assemblyai.com/v2/transcript', {
        method: 'POST',
        headers: { 'authorization': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ audio_url: uploadUrl })
    });

    if (!res.ok) {
        const err = await res.text();
        throw new Error(`Assembly create transcription failed: ${res.status} ${err}`);
    }

    const json = await res.json();
    return json.id;
}

async function pollAssembly(id, timeout = 120000) {
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    const start = Date.now();

    while (true) {
        const res = await fetch(`https://api.assemblyai.com/v2/transcript/${id}`, {
            headers: { 'authorization': apiKey }
        });

        if (!res.ok) {
            const err = await res.text();
            throw new Error(`Assembly poll failed: ${res.status} ${err}`);
        }

        const json = await res.json();
        if (json.status === 'completed') return json.text || '';
        if (json.status === 'error') throw new Error(`Transcription error: ${json.error}`);

        if (Date.now() - start > timeout) throw new Error('Transcription timed out');

        await new Promise(r => setTimeout(r, 2500));
    }
}

// POST /input/audio - receives audio file, transcribes (AssemblyAI if configured), then calls expense extraction
app.post('/input/audio', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

        const filePath = req.file.path;

        // If AssemblyAI configured, run transcription, otherwise return file saved message
        if (!process.env.ASSEMBLYAI_API_KEY) {
            return res.status(501).json({ success: false, message: 'No speech-to-text provider configured on server', file: filePath });
        }

        // upload to assembly
        const uploadUrl = await uploadToAssembly(filePath);
        const transcriptId = await createAssemblyTranscription(uploadUrl);
        const text = await pollAssembly(transcriptId);

        // cleanup stored file
        try { fs.unlinkSync(filePath); } catch (e) {}

        // send the transcription to our extraction endpoint
        const extractRes = await fetch(`http://localhost:${process.env.PORT || 3000}/expense/extract`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, source: 'voice' })
        });

        const extractJson = await extractRes.json();

        res.json({ success: true, transcription: text, extraction: extractJson });
    } catch (err) {
        console.error('Audio handling error:', err);
        try { if (req.file && req.file.path) fs.unlinkSync(req.file.path); } catch (e) {}
        res.status(500).json({ error: err.message });
    }
});

/* ---------- EXPENSE ANALYSIS ---------- */
app.post("/expense/analyze", async (req, res) => {
    try {
        const expenses = readDB();
        const { budget = 50000, timeRange = "month" } = req.body;

        if (expenses.length === 0) {
            return res.json({
                totalSpent: 0,
                categoryBreakdown: {},
                overspend: false,
                budgetUtilization: 0,
                suggestions: ["No expenses recorded yet. Start tracking!"],
                insights: []
            });
        }

        // Filter by time range
        const now = new Date();
        let startDate = new Date();
        
        if (timeRange === "week") {
            startDate.setDate(now.getDate() - 7);
        } else if (timeRange === "month") {
            startDate.setMonth(now.getMonth() - 1);
        } else if (timeRange === "year") {
            startDate.setFullYear(now.getFullYear() - 1);
        }

        const filteredExpenses = expenses.filter(exp => {
            const expDate = new Date(exp.date);
            return expDate >= startDate;
        });

        // Calculate totals
        let total = 0;
        const categories = {};
        const dailyTotals = {};

        filteredExpenses.forEach(e => {
            const amount = Number(e.amount) || 0;
            total += amount;
            
            // Category breakdown
            categories[e.category] = (categories[e.category] || 0) + amount;
            
            // Daily tracking
            dailyTotals[e.date] = (dailyTotals[e.date] || 0) + amount;
        });

        // Budget analysis
        const budgetUtilization = ((total / budget) * 100).toFixed(1);
        const overspend = total > budget;
        const remainingBudget = Math.max(0, budget - total);

        // AI-powered insights using Gemini
        const insightsPrompt = `
Analyze this spending data and provide 3-5 actionable insights:

SPENDING DATA:
- Total spent: ₹${total.toFixed(2)}
- Budget: ₹${budget}
- Budget utilization: ${budgetUtilization}%
- Overspending: ${overspend ? "YES" : "NO"}
- Category breakdown: ${JSON.stringify(categories)}

CATEGORIES:
${Object.entries(categories).map(([cat, amt]) => `- ${cat}: ₹${amt.toFixed(2)} (${((amt/total)*100).toFixed(1)}%)`).join('\n')}

Provide insights in this format:
{
  "insights": [
    {
      "type": "warning|tip|celebration",
      "message": "Clear, actionable insight"
    }
  ],
  "topCategory": "category_name",
  "avgDailySpend": number
}

Keep messages concise and actionable.
`;

        let aiInsights = { insights: [], topCategory: "", avgDailySpend: 0 };
        
        try {
            const aiResponse = await callGemini(insightsPrompt);
            const cleanJson = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();
            aiInsights = JSON.parse(cleanJson);
        } catch (aiErr) {
            console.log("AI insights failed, using fallback logic");
            // Fallback logic
            const topCategory = Object.entries(categories).sort((a, b) => b[1] - a[1])[0];
            const avgDailySpend = total / Object.keys(dailyTotals).length;
            
            aiInsights = {
                insights: generateFallbackInsights(total, budget, categories, overspend),
                topCategory: topCategory ? topCategory[0] : "",
                avgDailySpend: avgDailySpend || 0
            };
        }

        res.json({
            totalSpent: total,
            categoryBreakdown: categories,
            budget: budget,
            budgetUtilization: parseFloat(budgetUtilization),
            overspend: overspend,
            remainingBudget: remainingBudget,
            expenseCount: filteredExpenses.length,
            timeRange: timeRange,
            ...aiInsights
        });

    } catch (err) {
        console.error("Analysis error:", err);
        res.status(500).json({ error: "Analysis failed" });
    }
});

/* ---------- FALLBACK INSIGHTS (if AI fails) ---------- */
function generateFallbackInsights(total, budget, categories, overspend) {
    const insights = [];
    
    if (overspend) {
        insights.push({
            type: "warning",
            message: "⚠️ You're over budget! Consider cutting back on non-essential expenses."
        });
    } else if (total > budget * 0.8) {
        insights.push({
            type: "warning",
            message: "⚠️ You've used over 80% of your budget. Monitor spending closely."
        });
    } else if (total < budget * 0.5) {
        insights.push({
            type: "celebration",
            message: "🎉 Great job! You're well within budget."
        });
    }

    // Category-specific insights
    const topCategory = Object.entries(categories).sort((a, b) => b[1] - a[1])[0];
    if (topCategory) {
        const categoryPercent = ((topCategory[1] / total) * 100).toFixed(0);
        insights.push({
            type: "tip",
            message: `📊 ${topCategory[0]} is your top category at ${categoryPercent}% of spending.`
        });
    }

    if ((categories.food || 0) > budget * 0.4) {
        insights.push({
            type: "tip",
            message: "🍔 Food expenses are high. Consider cooking at home more often."
        });
    }

    if ((categories.shopping || 0) > budget * 0.3) {
        insights.push({
            type: "tip",
            message: "🛍️ Shopping expenses are significant. Try to limit impulse purchases."
        });
    }

    return insights;
}

/* ---------- GET ALL EXPENSES ---------- */
app.get("/expenses", (req, res) => {
    try {
        const expenses = readDB();
        res.json(expenses);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch expenses" });
    }
});

/* ---------- DELETE EXPENSE ---------- */
app.delete("/expense/:id", (req, res) => {
    try {
        const { id } = req.params;
        const expenses = readDB();
        const filteredExpenses = expenses.filter(exp => exp.id !== id);
        
        if (filteredExpenses.length === expenses.length) {
            return res.status(404).json({ error: "Expense not found" });
        }
        
        saveDB(filteredExpenses);
        res.json({ success: true, message: "Expense deleted" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete expense" });
    }
});

/* ---------- INPUT APIs (Legacy - for compatibility) ---------- */
app.post("/input/text", (req, res) => {
    res.json({
        source: "text",
        cleanedText: req.body.text?.toLowerCase().trim() || ""
    });
});

app.post("/input/voice", (req, res) => {
    res.json({
        source: "voice",
        cleanedText: req.body.text?.toLowerCase().trim() || ""
    });
});

app.post("/input/image", (req, res) => {
    res.json({
        source: "image",
        cleanedText: req.body.text?.toLowerCase().trim() || ""
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Smart Expense Tracker running on http://localhost:${PORT}`);
    console.log(`📁 Database: ${DB_FILE}`);
});

/* ---------- BULK RESET CATEGORIES ---------- */
app.post("/expenses/reset-categories", (req, res) => {
    try {
        const requested = req.body && Array.isArray(req.body.categories) ? req.body.categories : ['food','travel','shopping'];
        const categories = requested.map(c => (''+c).toLowerCase().trim());

        const expenses = readDB();
        const remaining = expenses.filter(exp => !categories.includes((exp.category||'').toLowerCase()));
        const removed = expenses.length - remaining.length;

        if (removed > 0) {
            saveDB(remaining);
            console.log(`🧹 Reset categories: ${categories.join(', ')} — removed ${removed} expense(s)`);
        } else {
            console.log(`🧹 Reset categories: ${categories.join(', ')} — nothing to remove`);
        }

        res.json({ success: true, removed, categories });
    } catch (err) {
        console.error("Reset categories error:", err);
        res.status(500).json({ error: "Failed to reset categories" });
    }
});