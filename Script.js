let expenses = [];
let filteredExpenses = [];
let userBudget = localStorage.getItem('userBudget') ? parseInt(localStorage.getItem('userBudget')) : 50000;
let inputSource = 'text'; // Track if input is from text or voice

// Client-side lightweight extraction (optimistic UI) for instant updates
function extractExpensesFromText(text, source='text') {
    const expenses = [];
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const today = new Date().toISOString().split('T')[0];

    lines.forEach(line => {
        const trimmed = line.trim();
        // Extract amount
        const amountMatch = trimmed.match(/(?:₹|rs|rupees?|for\s+)?(\d+(?:[.,]\d{2})?)/i);
        if (!amountMatch) return;
        const amount = parseFloat(amountMatch[1].replace(',', '.'));
        if (!amount || amount <= 0) return;

        // Category detection
        let category = 'other';
        const lower = trimmed.toLowerCase();
        if (lower.match(/food|eat|lunch|breakfast|dinner|coffee|cafe|restaurant|pizza|burger|biryani|tea|snack|meal|dine/)) category = 'food';
        else if (lower.match(/travel|uber|taxi|auto|bus|train|ride|fuel|gas|car|bike|vehicle|cab|rickshaw|metro|railway/)) category = 'travel';
        else if (lower.match(/shop|buy|cloth|dress|shirt|pants|shoes|book|mall|bazaar|store|purchase|shopping|clothes/)) category = 'shopping';
        else if (lower.match(/repair|fix|maintenance|service|clean|wash|plumber|mechanic/)) category = 'maintenance';

        const descMatch = trimmed.match(/^(.+?)(?:₹|\d|rs)/i);
        let description = descMatch ? descMatch[1].trim() : trimmed.substring(0, 100);
        description = description.replace(/for\s+$/i, '').trim().substring(0, 100) || category;

        expenses.push({
            amount: parseFloat(amount.toFixed(2)),
            category,
            date: today,
            description,
            source
        });
    });

    return expenses;
}

// Load expenses from backend on page load
async function loadExpenses() {
    try {
        const response = await fetch('http://localhost:3000/expenses');
        if (response.ok) {
            expenses = await response.json();
            filteredExpenses = [...expenses];
            renderHistory();
            renderSummary();
            renderCategorySummary();
            await analyzeExpenses();
            console.log("✅ Loaded", expenses.length, "expenses from backend");
        }
    } catch (err) {
        console.error("Failed to load expenses:", err);
        showToast('Failed to load expenses from server. Check backend.', 'error');
    }
}

// Analyze expenses using AI
async function analyzeExpenses() {
    try {
        const response = await fetch('http://localhost:3000/expense/analyze', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                budget: userBudget,
                timeRange: 'month'
            })
        });

        if (response.ok) {
            const analysis = await response.json();
            displayAnalysis(analysis);
        }
    } catch (err) {
        console.error("Analysis error:", err);
    }
}

function displayAnalysis(analysis) {
    const insightsCard = document.getElementById('insightsCard');
    const insightsContent = document.getElementById('insightsContent');
    
    if (!insightsCard || !insightsContent) return;

    if (analysis.insights && analysis.insights.length > 0) {
        insightsCard.style.display = 'block';
        
        let html = '';
        
        analysis.insights.forEach(insight => {
            const icon = insight.type === 'warning' ? '⚠️' : 
                         insight.type === 'celebration' ? '🎉' : '💡';

            // Use CSS classes for styling (dark accents, black text)
            html += `
                <div class="insight-card ${insight.type}">
                    <span class="insight-icon">${icon}</span>
                    <span class="insight-message">${insight.message}</span>
                </div>
            `;
        });

        // Add budget utilization
        const progressFill = document.getElementById('progressFill');
        const budgetPercent = document.getElementById('budgetPercent');
        
        if (progressFill && budgetPercent) {
            const percent = Math.min(100, analysis.budgetUtilization);
            progressFill.style.width = `${percent}%`;
            progressFill.style.backgroundColor = percent > 80 ? '#dc3545' : percent > 50 ? '#ffc107' : '#28a745';
            budgetPercent.textContent = `${percent}%`;
        }

        insightsContent.innerHTML = html;
    } else {
        insightsCard.style.display = 'none';
    }
}

document.addEventListener("DOMContentLoaded", () => {
    // Load existing expenses
    loadExpenses();

    // SSE - live updates from server
    if (window.EventSource) {
        try {
            const es = new EventSource('http://localhost:3000/events');
            es.addEventListener('update', (e) => {
                try {
                        const data = JSON.parse(e.data);
                    expenses = Array.isArray(data) ? data : expenses;
                    filteredExpenses = [...expenses];
                    renderHistory();
                    renderSummary();
                    renderCategorySummary();
                    analyzeExpenses();
                    console.log('SSE update received', expenses.length);
                    showToast('Updated from server', 'info');
                } catch (err) { console.error('SSE parse error', err); }
            });
            es.onerror = (err) => { console.warn('SSE error', err); };
        } catch (err) {
            console.warn('SSE not available', err);
        }
    }
    // Ensure a visible transcript area for voice input
    (function ensureTranscript() {
        let transcript = document.getElementById('transcript');
        if (!transcript) {
            const textArea = document.getElementById('expenseText');
            transcript = document.createElement('div');
            transcript.id = 'transcript';
            transcript.className = 'transcript-box';
            transcript.style.display = 'none';
            transcript.setAttribute('aria-live', 'polite');
            if (textArea && textArea.parentNode) {
                textArea.parentNode.insertBefore(transcript, textArea.nextSibling);
            } else {
                document.body.appendChild(transcript);
            }
        }
    })();

    // Helpers to show/hide and update the transcript box
    function showTranscriptBox(text = '') {
        const t = document.getElementById('transcript');
        if (!t) return;
        t.style.display = 'block';
        t.textContent = text;
    }

    function hideTranscriptBox() {
        const t = document.getElementById('transcript');
        if (!t) return;
        t.style.display = 'none';
        t.textContent = '';
    }

    // (Reset Categories UI removed)

    // Budget input handler
    const budgetInput = document.getElementById("budgetInput");
    if (budgetInput) {
        budgetInput.value = userBudget;
        budgetInput.addEventListener("change", (e) => {
            const newBudget = parseInt(e.target.value) || 50000;
            if (newBudget > 0) {
                userBudget = newBudget;
                localStorage.setItem('userBudget', newBudget);
                renderSummary();
                analyzeExpenses();
                showToast(`✅ Budget updated to ₹${newBudget.toLocaleString('en-IN')}`, 'success');
                console.log("Budget updated to:", newBudget);
            } else {
                alert("Budget must be greater than 0");
                budgetInput.value = userBudget;
            }
        });
    }

    // Text input submit
    document.getElementById("submitBtn")?.addEventListener("click", async () => {
        const text = document.getElementById("expenseText").value.trim();
        await submitExpense(text, inputSource);
    });

    // Submit on Ctrl/Cmd+Enter inside textarea for quicker entry
    const expenseTextEl = document.getElementById('expenseText');
    if (expenseTextEl) {
        expenseTextEl.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                const text = expenseTextEl.value.trim();
                submitExpense(text, inputSource);
            }
        });
    }

    // Voice input (browser STT)
    document.getElementById("voiceBtn")?.addEventListener("click", async () => {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            alert("Speech Recognition not supported in this browser. Use Chrome/Edge on https://localhost or enable microphone permissions.");
            return;
        }

        // existing SpeechRecognition code unchanged (keeps quick browser STT)
        // ... (kept for brevity)
    });

    // Record audio, upload to backend and let server handle transcription+extraction
    let mediaRecorder = null;
    let recordingChunks = [];
    // Local SpeechRecognition fallback (used if server-side STT is not configured)
    let recognition = null;
    let recognitionTranscript = '';
    const recordBtn = document.getElementById('recordBtn');

    async function checkMicrophonePermission() {
        // Secure context check
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
            return { allowed: false, state: 'unsupported', message: 'Microphone requires a secure context (https) or localhost.' };
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            return { allowed: false, state: 'unsupported', message: 'Microphone not available in this browser.' };
        }

        // Default state
        let state = 'prompt';

        // If Permissions API is supported, query microphone state
        try {
            if (navigator.permissions && navigator.permissions.query) {
                const status = await navigator.permissions.query({ name: 'microphone' });
                state = status.state; // 'granted' | 'denied' | 'prompt'
                if (state === 'denied') {
                    return { allowed: false, state: 'denied', message: 'Microphone permission denied. Enable it in site settings (click the lock icon near the address bar).' };
                } else if (state === 'granted') {
                    return { allowed: true, state: 'granted' };
                }
                // if prompt we will fall through to attempt getUserMedia which will show a prompt
            }
        } catch (e) {
            // ignore; fallback to trying getUserMedia
        }

        // Try to prompt the user (this will trigger browser permission prompt if needed)
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            // immediately stop tracks to free device
            stream.getTracks().forEach(t => t.stop());
            return { allowed: true, state: 'granted' };
        } catch (err) {
            // User denied or no device
            if (err && err.name === 'NotAllowedError') {
                return { allowed: false, state: 'denied', message: 'Microphone access blocked. Enable microphone permission for this site.' };
            } else if (err && err.name === 'NotFoundError') {
                return { allowed: false, state: 'notfound', message: 'No microphone found. Connect a microphone and try again.' };
            }
            return { allowed: false, state: 'error', message: 'Could not access microphone: ' + (err && err.message ? err.message : 'Unknown error') };
        }
    }

    if (recordBtn) {
        // Add a small debug button next to record button for diagnostics
        try {
            const micDebugBtn = document.createElement('button');
            micDebugBtn.id = 'micDebugBtn';
            micDebugBtn.className = 'btn small ghost';
            micDebugBtn.style.marginLeft = '8px';
            micDebugBtn.textContent = 'Mic Debug';
            recordBtn.parentNode && recordBtn.parentNode.insertBefore(micDebugBtn, recordBtn.nextSibling);
            micDebugBtn.addEventListener('click', async () => {
                showToast('Running mic diagnostics...', 'info');
                await runMicDiagnostics();
            });
        } catch (e) { console.warn('Could not add mic debug button', e); }

        recordBtn.addEventListener('click', async () => {
            // If starting fresh, check permission first
            if (!mediaRecorder || mediaRecorder.state === 'inactive') {
                const check = await checkMicrophonePermission();
                if (!check.allowed) {
                    showToast(check.message, 'error');

                    if (check.state === 'denied') {
                        // Show persistent banner with steps
                        showPermissionBanner(check.message);
                    } else if (check.state === 'unsupported') {
                        showPermissionBanner('Microphone requires HTTPS or localhost. Serve the app over https or use http://localhost.');
                    } else if (check.state === 'notfound') {
                        showPermissionBanner('No microphone detected. Connect a device and reload.');
                    } else {
                        const help = 'Allow microphone in browser settings and reload the page. Use https or localhost.';
                        console.warn(help);
                    }

                    return;
                }

                // start recording
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    mediaRecorder = new MediaRecorder(stream);
                    recordingChunks = [];

                    // start local SpeechRecognition in parallel as a fallback
                    try {
                        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
                        if (SpeechRec) {
                            recognitionTranscript = '';
                            recognition = new SpeechRec();
                            recognition.lang = 'en-IN';
                            recognition.interimResults = true;
                            recognition.continuous = true;

                            recognition.onresult = (ev) => {
                                let interim = '';
                                for (let i = ev.resultIndex; i < ev.results.length; ++i) {
                                    const r = ev.results[i];
                                    if (r.isFinal) {
                                        recognitionTranscript += (r[0].transcript || '') + ' ';
                                    } else {
                                        interim += (r[0].transcript || '') + ' ';
                                    }
                                }

                                // Update visible transcript box and the textarea immediately
                                const combined = (recognitionTranscript + interim).trim();
                                console.log('Recognition interim/final:', { interim, recognitionTranscript, combined });
                                showTranscriptBox(combined);
                                const textEl = document.getElementById('expenseText');
                                if (textEl) {
                                    textEl.value = combined;
                                }
                            };

                            recognition.onerror = (e) => {
                                console.warn('Recognition error', e);
                                showToast('Speech recognition error: ' + (e && e.message ? e.message : e), 'error');
                            };

                            recognition.onend = () => {
                                console.log('Recognition ended. Final transcript:', recognitionTranscript);
                                hideTranscriptBox();
                            };

                            try { recognition.start(); console.log('Recognition started'); showTranscriptBox('Listening...'); inputSource = 'voice'; } catch (e) { console.warn('Recognition start failed', e); }
                        }
                    } catch (e) {
                        console.warn('SpeechRecognition unavailable', e);
                        showToast('Browser speech recognition not available; server transcription will be used if configured.', 'info');
                    }

                    mediaRecorder.ondataavailable = (e) => recordingChunks.push(e.data);
                    mediaRecorder.onstop = async () => {
                        // stop recognition if running
                        try { if (recognition) { recognition.onresult = null; recognition.onend = null; recognition.onerror = null; recognition.stop(); } } catch (e) { /* ignore */ }

                        // If we have a local transcript, populate the textarea and offer auto-submit with a short countdown
                        if (recognitionTranscript && recognitionTranscript.trim().length > 0) {
                            const transcriptText = recognitionTranscript.trim();
                            const textEl = document.getElementById('expenseText');
                            if (textEl) {
                                textEl.value = transcriptText;
                                // highlight the Add button to indicate action
                                const submitBtn = document.getElementById('submitBtn');
                                submitBtn?.classList.add('highlight');
                            }

                            // Show confirm banner with auto-submit
                            showTranscriptBanner(transcriptText, {
                                delayMs: 3000, // 3 seconds before auto-submit
                                onConfirm: async () => {
                                    // Remove highlight
                                    const submitBtn = document.getElementById('submitBtn');
                                    submitBtn?.classList.remove('highlight');

                                    // Use current inputSource for submission (default remains 'text' unless switched)
                                    await submitExpense(transcriptText, inputSource);
                                },
                                onCancel: () => {
                                    const submitBtn = document.getElementById('submitBtn');
                                    submitBtn?.classList.remove('highlight');
                                    showToast('Transcript canceled. Edit manually or click Add when ready.', 'info');
                                }
                            });

                            showToast('Transcript captured — submitting in 3s unless canceled', 'info');
                        }

                        const blob = new Blob(recordingChunks, { type: 'audio/webm' });
                        // prepare upload
                        const fd = new FormData();
                        fd.append('file', blob, `recording_${Date.now()}.webm`);

                        recordBtn.disabled = true;
                        recordBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading...';

                        try {
                            const r = await fetch('http://localhost:3000/input/audio', { method: 'POST', body: fd });
                            const json = await r.json();

                            if (!r.ok) {
                                // If server returns 501 (no STT configured), fall back to locally-captured transcript if available
                                if (r.status === 501 && recognitionTranscript && recognitionTranscript.trim().length > 0) {
                                    const textEl = document.getElementById('expenseText');
                                    if (textEl) textEl.value = recognitionTranscript.trim();
                                    showToast('Local transcript available (server STT not configured). Click Add to extract.', 'info');
                                } else {
                                    showToast('Upload failed: ' + (json.error || r.status), 'error');
                                }

                            } else if (json.extraction && json.extraction.success) {
                                showToast(`✅ Transcribed & added ${json.extraction.count} expense(s)`, 'success');
                                await loadExpenses();
                            } else if (json.transcription) {
                                // server provided a transcription
                                const textEl = document.getElementById('expenseText');
                                if (textEl) textEl.value = json.transcription;
                                showToast('Transcription received. Click Add to extract expenses.', 'info');
                            } else {
                                // no server transcription; if we have a local transcript, use it
                                if (recognitionTranscript && recognitionTranscript.trim().length > 0) {
                                    const textEl = document.getElementById('expenseText');
                                    if (textEl) textEl.value = recognitionTranscript.trim();
                                    showToast('Local transcript available. Click Add to extract.', 'info');
                                } else {
                                    showToast('Uploaded, but transcription unavailable on server', 'info');
                                }
                            }
                        } catch (err) {
                            console.error('Upload error', err);
                            // if upload failed and we have local transcript, use it
                            if (recognitionTranscript && recognitionTranscript.trim().length > 0) {
                                const textEl = document.getElementById('expenseText');
                                if (textEl) textEl.value = recognitionTranscript.trim();
                                showToast('Upload failed — used local transcript instead.', 'info');
                            } else {
                                showToast('Upload/Transcription failed', 'error');
                            }
                        } finally {
                            recordBtn.disabled = false;
                            recordBtn.innerHTML = '<i class="fas fa-circle"></i> Record & Upload Audio';
                        }
                    };

                    mediaRecorder.start();
                    hidePermissionBanner();
                    recordBtn.innerHTML = '<i class="fas fa-stop"></i> Stop & Upload';
                    showToast('Recording... Click again to stop and upload.', 'info');
                } catch (err) {
                    console.error('Could not start recording', err);
                    // Provide clearer error messages based on the error name
                    if (err && err.name === 'NotAllowedError') {
                        showToast('Microphone access blocked. Enable microphone permission for this site.', 'error');
                    } else if (err && err.name === 'NotFoundError') {
                        showToast('No microphone found. Connect a microphone and try again.', 'error');
                    } else {
                        showToast('Could not start recording. Check microphone permissions.', 'error');
                    }
                }
            } else if (mediaRecorder && mediaRecorder.state === 'recording') {
                mediaRecorder.stop();
            }
        });
    }

    // Image upload with OCR
    const imageInput = document.getElementById("imageInput");
    if (imageInput) {
        imageInput.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (file) {
                document.getElementById("imageBtn").style.display = "block";
            }
        });

        document.getElementById("imageBtn")?.addEventListener("click", async () => {
            const file = imageInput.files[0];
            if (!file) {
                alert("Please select an image");
                return;
            }

            // Show loading
            const imageBtn = document.getElementById("imageBtn");
            imageBtn.disabled = true;
            imageBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

            try {
                const result = await Tesseract.recognize(file, 'eng');
                const extractedText = result.data.text;
                document.getElementById("expenseText").value = extractedText;
                switchMethod('text');
                document.getElementById("submitBtn").click();
            } catch (err) {
                console.error("OCR error:", err);
                showToast("Failed to extract text from image", 'error');
            } finally {
                imageBtn.disabled = false;
                imageBtn.innerHTML = '<i class="fas fa-upload"></i> Process Receipt';
                imageInput.value = "";
                imageBtn.style.display = "none";
            }
        });
    }
});

function switchMethod(method) {
    // Hide all methods
    document.querySelectorAll('.input-method').forEach(el => {
        el.classList.remove('active');
    });
    
    // Deactivate all buttons
    document.querySelectorAll('.method-btn').forEach(el => {
        el.classList.remove('active');
    });
    
    // Show selected method
    document.getElementById(`${method}Method`).classList.add('active');
    
    // Activate selected button - find the button that matches the method
    const methodMap = {
        'text': 0,
        'voice': 1,
        'image': 2
    };
    const buttons = document.querySelectorAll('.method-btn');
    if (buttons[methodMap[method]]) {
        buttons[methodMap[method]].classList.add('active');
    }
}

function renderHistory() {
    const historyDiv = document.getElementById("history");
    if (!historyDiv) return;

    if (!Array.isArray(filteredExpenses) || filteredExpenses.length === 0) {
        historyDiv.innerHTML = '<p class="empty-state">No expenses found for the selected filters.</p>';
        return;
    }

    // Sort by date (newest first)
    const sortedExpenses = [...filteredExpenses].sort((a, b) => 
        new Date(b.date) - new Date(a.date)
    );

    let html = '';

    sortedExpenses.forEach((exp) => {
        const categoryClass = exp.category?.toLowerCase().replace(/\s+/g, '') || 'other';
        const amount = Number(exp.amount).toFixed(2);
        const date = new Date(exp.date).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });
        
        // Determine source icon
        const sourceIcon = exp.source === 'voice' ? 
            '<i class="fas fa-microphone"></i>' : 
            '<i class="fas fa-keyboard"></i>';

        html += `
            <div class="expense-item ${categoryClass} ${exp.pending ? 'pending' : ''}">
                <div class="expense-header">
                    <div class="expense-info">
                        <div class="expense-amount">₹${amount} ${exp.pending ? '<span class="small-text">(Processing...)</span>' : ''}</div>
                        <div class="expense-category">
                            <span class="category-badge ${categoryClass}">
                                ${exp.category}
                            </span>
                        </div>
                    </div>
                    <button ${exp.pending ? 'disabled title="Processing"' : `onclick="deleteExpense('${exp.id}')"`} class="delete-btn" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
                <div class="expense-description">${exp.description || 'No description'}</div>
                <div class="expense-meta">
                    <span><i class="fas fa-calendar"></i> ${date}</span>
                    <span title="${exp.source === 'voice' ? 'Voice Input' : 'Text Input'}">${sourceIcon} ${exp.source || 'manual'}</span>
                </div>
            </div>
        `;
    });

    historyDiv.innerHTML = html;
}

async function deleteExpense(id) {
    if (!confirm("Are you sure you want to delete this expense?")) return;

    try {
        const response = await fetch(`http://localhost:3000/expense/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            // Reload expenses from backend
            await loadExpenses();
            showToast("✅ Expense deleted successfully", 'success');
        } else {
            const error = await response.json();
            showToast("Failed to delete: " + error.error, 'error');
        }
    } catch (err) {
        console.error("Delete error:", err);
        showToast("Failed to delete expense", 'error');
    }
}

function filterExpenses() {
    const categoryFilter = document.getElementById('filterCategory').value;
    const dateFilter = document.getElementById('filterDate').value;
    
    filteredExpenses = [...expenses];
    
    // Filter by category
    if (categoryFilter) {
        filteredExpenses = filteredExpenses.filter(exp => 
            exp.category?.toLowerCase() === categoryFilter.toLowerCase()
        );
    }
    
    // Filter by date
    if (dateFilter) {
        const today = new Date();
        let startDate = new Date();
        
        if (dateFilter === 'today') {
            startDate.setHours(0, 0, 0, 0);
        } else if (dateFilter === 'week') {
            startDate.setDate(today.getDate() - 7);
        } else if (dateFilter === 'month') {
            startDate.setMonth(today.getMonth() - 1);
        }
        
        filteredExpenses = filteredExpenses.filter(exp => {
            const expDate = new Date(exp.date);
            return expDate >= startDate;
        });
    }
    
    renderHistory();
}

function renderSummary() {
    let totalAmount = 0;
    let todayAmount = 0;
    const today = new Date().toISOString().split("T")[0];
    const budget = userBudget;

    expenses.forEach(exp => {
        const amount = Number(exp.amount) || 0;
        totalAmount += amount;

        if (exp.date === today) {
            todayAmount += amount;
        }
    });

    const totalSpentEl = document.getElementById("totalSpent");
    const todaySpentEl = document.getElementById("todaySpent");
    const budgetPercent = document.getElementById("budgetPercent");
    const progressFill = document.getElementById("progressFill");
    const budgetEls = document.querySelectorAll('.stat-item .budget');
    
    if (totalSpentEl) {
        totalSpentEl.textContent = "₹" + totalAmount.toLocaleString('en-IN', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        });
    }
    
    if (todaySpentEl) {
        todaySpentEl.textContent = "₹" + todayAmount.toLocaleString('en-IN', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        });
    }

    // Update budget display
    budgetEls.forEach(el => {
        el.textContent = "₹" + budget.toLocaleString('en-IN', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        });
    });

    // Update budget utilization
    if (budgetPercent && progressFill) {
        const percent = Math.min(100, (totalAmount / budget) * 100).toFixed(1);
        budgetPercent.textContent = `${percent}%`;
        progressFill.style.width = `${percent}%`;
        
        // Color code based on budget utilization
        if (percent > 90) {
            progressFill.style.backgroundColor = '#dc3545'; // Red - Critical
        } else if (percent > 70) {
            progressFill.style.backgroundColor = '#ffc107'; // Yellow - Warning
        } else {
            progressFill.style.backgroundColor = '#28a745'; // Green - Safe
        }
        
        console.log(`Budget: ₹${budget} | Spent: ₹${totalAmount} | Today: ₹${todayAmount} | Utilization: ${percent}%`);
    }
}

function renderCategorySummary() {
    if (expenses.length === 0) return;

    const categoryTotals = {};
    let totalSpent = 0;

    expenses.forEach(exp => {
        const cat = exp.category || 'other';
        const amount = Number(exp.amount) || 0;
        categoryTotals[cat] = (categoryTotals[cat] || 0) + amount;
        totalSpent += amount;
    });

    // Update summary cards
    ['food', 'travel', 'shopping'].forEach(category => {
        const totalEl = document.getElementById(`${category}Total`);
        const percentEl = document.getElementById(`${category}Percent`);
        
        if (totalEl && percentEl) {
            const amount = categoryTotals[category] || 0;
            const percent = totalSpent > 0 ? ((amount / totalSpent) * 100).toFixed(1) : 0;
            
            totalEl.textContent = '₹' + amount.toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
            percentEl.textContent = `${percent}%`;
        }
    });
}

function showToast(message, type = 'info') {
    // Create toast element
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = message;
    
    // Add to body
    document.body.appendChild(toast);
    
    // Remove after 3 seconds
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

// Shows a persistent permission banner with a how-to guide
function showPermissionBanner(message) {
    if (document.getElementById('micPermissionBanner')) return; // already shown

    const banner = document.createElement('div');
    banner.id = 'micPermissionBanner';
    banner.className = 'mic-banner';
    banner.innerHTML = `
        <div class="mic-banner-inner">
            <div class="mic-banner-message">🔒 ${message}</div>
            <div class="mic-banner-actions">
                <button id="micHelpBtn" class="btn small">How to enable</button>
                <button id="micDismissBtn" class="btn small ghost">Dismiss</button>
            </div>
            <div id="micHelpDetails" class="mic-help-details" style="display:none;">
                <ol>
                    <li>Click the lock icon next to the address bar (site settings).</li>
                    <li>Find <strong>Microphone</strong> and set to <strong>Allow</strong>.</li>
                    <li>Reload the page and retry recording.</li>
                    <li>If using Windows, check <em>Settings → Privacy → Microphone</em> and allow the browser.</li>
                </ol>
            </div>
        </div>
    `;

    document.body.appendChild(banner);

    document.getElementById('micHelpBtn').addEventListener('click', () => {
        const d = document.getElementById('micHelpDetails');
        d.style.display = d.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('micDismissBtn').addEventListener('click', () => {
        hidePermissionBanner();
    });
}

function hidePermissionBanner() {
    const b = document.getElementById('micPermissionBanner');
    if (b) b.remove();
}

// Show a small banner that allows confirm/cancel for transcript & supports auto-submit
function showTranscriptBanner(transcriptText, opts = {}) {
    try {
        hideTranscriptBanner();
        const banner = document.createElement('div');
        banner.id = 'transcriptConfirmBanner';
        banner.className = 'transcript-banner';

        const msg = document.createElement('div');
        msg.className = 'transcript-msg';
        msg.textContent = 'Use this transcript?';

        const preview = document.createElement('div');
        preview.className = 'transcript-preview';
        preview.textContent = transcriptText.length > 160 ? transcriptText.slice(0,160) + '...' : transcriptText;

        const actions = document.createElement('div');
        actions.className = 'transcript-actions';

        const countdown = document.createElement('span');
        countdown.className = 'transcript-countdown';
        actions.appendChild(countdown);

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'btn small';
        confirmBtn.textContent = 'Confirm';
        confirmBtn.addEventListener('click', () => {
            clearInterval(banner._timer);
            hideTranscriptBanner();
            opts.onConfirm && opts.onConfirm();
        });

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn small ghost';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
            clearInterval(banner._timer);
            hideTranscriptBanner();
            opts.onCancel && opts.onCancel();
        });

        actions.appendChild(confirmBtn);
        actions.appendChild(cancelBtn);

        banner.appendChild(msg);
        banner.appendChild(preview);
        banner.appendChild(actions);
        document.body.appendChild(banner);

        // Start countdown
        const delay = opts.delayMs || 3000;
        let remaining = Math.ceil(delay / 1000);
        countdown.textContent = `Auto-submitting in ${remaining}s`;
        banner._timer = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
                clearInterval(banner._timer);
                hideTranscriptBanner();
                opts.onConfirm && opts.onConfirm();
            } else {
                countdown.textContent = `Auto-submitting in ${remaining}s`;
            }
        }, 1000);

    } catch (e) { console.warn('Could not show transcript banner', e); }
}

function hideTranscriptBanner() {
    const b = document.getElementById('transcriptConfirmBanner');
    if (b) {
        try { clearInterval(b._timer); } catch (e) {}
        b.remove();
    }
}

// Run quick diagnostics to help identify microphone problems
async function runMicDiagnostics() {
    const results = [];

    // Secure context
    results.push({ key: 'secureContext', ok: (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') });

    // Permissions API
    try {
        if (navigator.permissions && navigator.permissions.query) {
            const status = await navigator.permissions.query({ name: 'microphone' });
            results.push({ key: 'permissions_state', state: status.state });
        } else {
            results.push({ key: 'permissions', state: 'unsupported' });
        }
    } catch (e) {
        results.push({ key: 'permissions_error', error: e.message || String(e) });
    }

    // enumerate devices
    try {
        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const mics = devices.filter(d => d.kind === 'audioinput');
            results.push({ key: 'audio_inputs_count', count: mics.length, devices: mics.map(d => ({ label: d.label, deviceId: d.deviceId })) });
        } else {
            results.push({ key: 'enumerateDevices', error: 'not supported' });
        }
    } catch (e) {
        results.push({ key: 'enumerateDevices_error', error: e.message || String(e) });
    }

    // try getUserMedia
    try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(t => t.stop());
            results.push({ key: 'getUserMedia', ok: true });
        } else {
            results.push({ key: 'getUserMedia', ok: false, error: 'not supported' });
        }
    } catch (e) {
        results.push({ key: 'getUserMedia', ok: false, error: (e.name ? e.name + ': ' : '') + (e.message || String(e)) });
    }

    console.log('Mic diagnostics:', results);
    showDiagnosticsPanel(results);
}

function showDiagnosticsPanel(results) {
    // Remove previous if exists
    const existing = document.getElementById('micDebugPanel');
    if (existing) existing.remove();

    const panel = document.createElement('div');
    panel.id = 'micDebugPanel';
    panel.className = 'mic-debug-panel';

    const close = document.createElement('button');
    close.className = 'btn small ghost mic-debug-close';
    close.textContent = 'Close';
    close.addEventListener('click', () => panel.remove());

    const heading = document.createElement('div');
    heading.className = 'mic-debug-heading';
    heading.textContent = 'Microphone diagnostics';

    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify(results, null, 2);

    panel.appendChild(close);
    panel.appendChild(heading);
    panel.appendChild(pre);
    document.body.appendChild(panel);
}

// Centralized submit function used by text, voice, and image flows
async function submitExpense(text, source = 'text') {
    if (!text || !text.trim()) {
        alert('Please enter an expense');
        return;
    }

    const submitBtn = document.getElementById('submitBtn');
    const originalHtml = submitBtn ? submitBtn.innerHTML : null;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
    }

    // Optimistic UI: parse locally and add temporary entries so totals update instantly
    const localParsed = extractExpensesFromText(text, source);
    let tempIds = [];
    if (localParsed.length > 0) {
        const tempBase = 'temp_' + Date.now() + '_';
        const tempExpenses = localParsed.map((exp, idx) => ({
            ...exp,
            id: tempBase + idx,
            createdAt: new Date().toISOString(),
            pending: true
        }));

        expenses = [...expenses, ...tempExpenses];
        filteredExpenses = [...expenses];
        tempIds = tempExpenses.map(t => t.id);

        renderHistory();
        renderSummary();
        renderCategorySummary();
        analyzeExpenses();

        showToast(`Adding ${tempExpenses.length} expense(s)...`, 'info');
    } else {
        showToast('Adding expense...', 'info');
    }

    try {
        const response = await fetch('http://localhost:3000/expense/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text, source: source })
        });

        const result = await response.json();
        console.log('API Response:', result);

        if (!response.ok) {
            throw new Error(result.error || result.details || `API Error: ${response.status}`);
        }

        if (!result.expenses || result.expenses.length === 0) {
            throw new Error(result.hint || 'No expenses extracted from the text');
        }

        // Remove temporary pending entries we added
        if (tempIds.length > 0) {
            expenses = expenses.filter(e => !tempIds.includes(e.id));
        }

        // Append server-confirmed entries
        expenses = [...expenses, ...result.expenses];
        filteredExpenses = [...expenses];

        renderHistory();
        renderSummary();
        renderCategorySummary();
        await analyzeExpenses();

        const sourceLabel = source === 'voice' ? '🎤 Voice' : source === 'image' ? '🖼️ Image' : '✏️ Text';
        showToast(`✅ ${sourceLabel}: Added ${result.expenses.length} expense(s)!`, 'success');

        // Clear inputs and transcript
        const textEl = document.getElementById('expenseText');
        if (textEl) textEl.value = '';
        const transcriptEl = document.getElementById('transcript');
        if (transcriptEl) transcriptEl.style.display = 'none';

        // reset inputSource
        inputSource = 'text';
    } catch (err) {
        console.error('Extraction error:', err);
        // Remove any pending local entries
        expenses = expenses.filter(e => !e.pending);
        filteredExpenses = [...expenses];
        renderHistory();
        renderSummary();
        renderCategorySummary();
        showToast(`Failed: ${err.message}`, 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalHtml || '<i class="fas fa-paper-plane"></i> Add Expense';
        }
    }
}