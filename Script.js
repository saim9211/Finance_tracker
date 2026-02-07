let expenses = [];
async function sendInputToBackend(endpoint, text) {
    console.log("📤 Sending to backend:", endpoint, text); 
    const response = await fetch(`http://localhost:3000/input/${endpoint}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ text })
    });

    return response.json();
}


document.addEventListener("DOMContentLoaded", () => {

document.getElementById("submitBtn").addEventListener("click", async () => {


        const text = document.getElementById("expenseText").value.trim();

        if (!text) {
            alert("Please enter an expense");
            return;
        }

        // mock backend now returns ARRAY
        const cleanInput = await sendInputToBackend("text", text);
const newExpenses = mockSendToBackend(cleanInput.cleanedText);


        // add each expense to global history
        newExpenses.forEach(exp => expenses.push(exp));

        // show output (array)
        document.getElementById("output").textContent =
            JSON.stringify(newExpenses, null, 2);

        // render full history
        renderHistory();
        renderCategorySummary();

    });

});


function renderHistory() {
    const historyDiv = document.getElementById("history");
    historyDiv.innerHTML = "";

    // 🔒 SAFETY CHECK
    if (!Array.isArray(expenses) || expenses.length === 0) {
        historyDiv.innerHTML = "<p>No expenses yet.</p>";
        updateSummary();   // ✅ HERE
        return;
    }

    expenses.forEach((exp, index) => {
        const item = document.createElement("div");
        item.className = `expense-item ${exp.category.toLowerCase()}`;

        item.innerHTML = `
            <strong>${index + 1}. ₹${exp.amount} - ${exp.category}</strong><br>
            <small>${exp.description}</small><br>
            <small>${exp.date}</small><br>
            <button onclick="deleteExpense(${index})">Delete</button>
            <hr>
        `;

        historyDiv.appendChild(item);
    });

    updateSummary();   // ✅ AND HERE
}


function updateSummary() {
    let totalAmount = 0;
    let todayAmount = 0;

    const today = new Date().toISOString().split("T")[0];

    expenses.forEach(exp => {
        const amount = Number(exp.amount) || 0;
        totalAmount += amount;

        if (exp.date === today) {
            todayAmount += amount;
        }
    });

    document.getElementById("totalSpent").textContent =
        "₹" + totalAmount.toFixed(2);

    document.getElementById("todaySpent").textContent =
        "₹" + todayAmount.toFixed(2);
}





// MOCK function (simulates backend + Gemini)
function mockSendToBackend(inputText) {
   const lowerFullText = inputText.toLowerCase();

const isReceipt =
    lowerFullText.includes("receipt") ||
    lowerFullText.includes("subtotal") ||
    lowerFullText.includes("sales tax") ||
    lowerFullText.includes("total");



    // 🔹 Split input into possible multiple expenses
    const parts = isReceipt ? [inputText] : inputText.split(/,|and/i);

    let extractedExpenses = [];


    parts.forEach(part => {
        const lowerText = part.toLowerCase();
        let amount = 0;

if (isReceipt) {
  // strongest priority: "receipt total"
  let totalMatch =
    lowerText.match(/receipt total[^0-9]*\$?\s?(\d+\.\d{2})/) ||
    lowerText.match(/total[^0-9]*\$?\s?(\d+\.\d{2})/);

  if (totalMatch) {
    amount = parseFloat(totalMatch[1]);
  }
} else {
  // normal sentence input (manual text)
  const numbers = lowerText.match(/\b\d+\b/g);
  if (numbers) {
    amount = Math.max(...numbers.map(Number));
  }
}

        // ❌ Skip if no amount found
        if (amount === 0) return;

        // 2️⃣ Category detection
        let category = "Other";

        if (
            lowerText.includes("food") ||
            lowerText.includes("lunch") ||
            lowerText.includes("dinner") ||
            lowerText.includes("snacks") ||
            lowerText.includes("hotel")
        ) {
            category = "Food";
        }
        else if (
            lowerText.includes("bus") ||
            lowerText.includes("uber") ||
            lowerText.includes("ola") ||
            lowerText.includes("train") ||
            lowerText.includes("travel") ||
            lowerText.includes("ride")
        ) {
            category = "Travel";
        }
        else if (
            lowerText.includes("repair") ||
            lowerText.includes("service") ||
            lowerText.includes("maintenance") ||
            lowerText.includes("labor")
        ) {
            category = "Maintenance";
        }
        else if (
            lowerText.includes("shopping") ||
            lowerText.includes("clothes") ||
            lowerText.includes("dress") ||
            lowerText.includes("amazon") ||
            lowerText.includes("flipkart")
        ) {
            category = "Shopping";
        }

        // 3️⃣ Push each expense
        extractedExpenses.push({
            amount: amount,
            category: category,
            date: new Date().toISOString().split("T")[0],
            description: isReceipt 
    ? "Expense from uploaded receipt"
    : part.trim(),

            source: "text"
        });
    });

    return extractedExpenses; // 👈 ARRAY now
}




const voiceBtn = document.getElementById("voiceBtn");

voiceBtn.addEventListener("click", () => {
    if (!("webkitSpeechRecognition" in window)) {
        alert("Speech Recognition not supported in this browser");
        return;
    }

    const recognition = new webkitSpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;

    recognition.onresult = (event) => {
        const spokenText = event.results[0][0].transcript;

        // Put spoken text into textarea
        document.getElementById("expenseText").value = spokenText;

        // Reuse same submit logic
        document.getElementById("submitBtn").click();
    };

    recognition.start();
});

document.getElementById("imageBtn").addEventListener("click", () => {
    const file = document.getElementById("imageInput").files[0];

    if (!file) {
        alert("Please select an image");
        return;
    }

    Tesseract.recognize(file, 'eng')
        .then(result => {
            const extractedText = result.data.text;

            // Put extracted text into textarea
            document.getElementById("expenseText").value = extractedText;

            // Reuse existing logic
            document.getElementById("submitBtn").click();
        })
        .catch(err => {
            console.error(err);
            alert("Failed to extract text");
        });
});


function deleteExpense(index) {
    expenses.splice(index, 1);
    localStorage.setItem("expenses", JSON.stringify(expenses));
    renderHistory();

}




function renderCategorySummary() {
    const summaryDiv = document.getElementById("categorySummary");
    summaryDiv.innerHTML = "";

    if (expenses.length === 0) {
        summaryDiv.innerHTML = "<p>No data yet.</p>";
        return;
    }

    const categoryTotals = {};

    expenses.forEach(exp => {
        if (!categoryTotals[exp.category]) {
            categoryTotals[exp.category] = 0;
        }
        categoryTotals[exp.category] += exp.amount;
    });

    for (let category in categoryTotals) {
        const p = document.createElement("p");
        p.innerHTML = `<strong>${category}</strong>: ₹${categoryTotals[category]}`;
        summaryDiv.appendChild(p);
    }
}




