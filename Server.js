const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

/* -------- INPUT ENDPOINTS -------- */

// Text input
app.post("/input/text", (req, res) => {
    console.log("Received text input:", req.body.text);
    const { text } = req.body;

    if (!text) {
        return res.status(400).json({ error: "Text input required" });
    }

    res.json({
        source: "text",
        cleanedText: text.toLowerCase().trim()
    });
});

// Voice input
app.post("/input/voice", (req, res) => {
    const { text } = req.body;

    if (!text) {
        return res.status(400).json({ error: "Voice text required" });
    }

    res.json({
        source: "voice",
        cleanedText: text.toLowerCase().trim()
    });
});

// Image / OCR input
app.post("/input/image", (req, res) => {
    const { text } = req.body;

    if (!text) {
        return res.status(400).json({ error: "OCR text required" });
    }

    res.json({
        source: "image",
        cleanedText: text.toLowerCase().trim()
    });
});

app.listen(3000, () => {
    console.log("Input server running on port 3000");
});
