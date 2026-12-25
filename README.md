---
title: FruiQ AI
emoji: 🍎
colorFrom: green
colorTo: red
sdk: docker
app_port: 7860
pinned: false
---

# FruiQ AI - Smart Produce Quality Management Platform 🍎🥭🍊

[![React](https://img.shields.io/badge/Frontend-React-61DAFB?style=flat-square&logo=react)](https://reactjs.org/)
[![Flask](https://img.shields.io/badge/Backend-Flask-000000?style=flat-square&logo=flask)](https://flask.palletsprojects.com/)
[![TensorFlow](https://img.shields.io/badge/AI-TensorFlow-FF6F00?style=flat-square&logo=tensorflow)](https://www.tensorflow.org/)
[![SQLite](https://img.shields.io/badge/Database-SQLite-003B57?style=flat-square&logo=sqlite)](https://www.sqlite.org/)

**FruiQ AI** estimates visible produce quality, helps households track their groceries and provides batch inspection reports. A photograph cannot establish food safety or verify chemical treatment.

---

## 🚀 Key Modules & Features

### 1. 📊 Real-Time Analytics Dashboard
Experience a data-driven overview of your produce stream.
- **Scan Volume Trends**: 7-day interactive area charts (using Recharts).
- **Quality Distribution**: Real-time pie charts showing ratios of Fresh vs. Rotten vs. Formalin items.
- **Model Confidence Matrix**: Dynamic visualizations of the AI performance metrics.

### 2. 🔍 Smart Fruit Scan
Individual item analysis powered by **EfficientNetV2**.
- **Multi-Head Output**: Simultaneously classifies state (Fresh/Rotten/Formalin) and generates a 0-100 freshness score.
- **Shelf-Life Predictor**: Logic-based estimation for consumption windows.
- **Storage Recommendations**: Tailored advice (e.g., "Refrigerate at 4°C") based on detected quality.
- **Explainable AI (XAI)**: Integrated **Grad-CAM** activation maps to show exactly *where* the AI is looking.

### 3. 📦 Bulk AI Inspection (Batch Processing)
Industrial-scale verification for warehouses and distributors.
- **Multi-file Upload**: Process up to 50 images in a single payload.
- **Batch Report Matrix**: Aggregated statistics and itemized results for high-volume quality control.

### 4. My Fridge
Open **My Fridge** from the home page or menu. Enter a name, quantity and optional check date, or start from a scan with a usable shelf-life estimate. Review the prefilled details and choose **Save item**. The suggested check date is one day before the estimated window ends, or today for a one-day estimate.

The earliest checks appear first. Each purchase has its own entry. You can edit quantities, remove an entry and undo the last removal. The personal kitchen is saved in this browser's local storage. Clearing site data removes it. The fridge list never stores photos.

- **Daily reminders** can send one browser alert for due and overdue items while FruiQ is open. Choose a local time and allow notifications. Export a calendar file for future checks when the app is closed. Calendar exports are snapshots and do not sync later edits.
- **Shopping** accepts manual entries and missing ingredients from recipes. Adjust the quantities to match your needs. **Bought** moves the purchase into the fridge as a new batch without a check date.
- **Savings** shows this month or all time. Choose **Log** by a fridge item to record a quantity used, saved from waste or discarded. Only the value explicitly entered for produce saved from waste contributes to the rupee estimate. Removing a listing has no financial effect.

### Recipes

Open **Recipes** in the main menu to search all 15 dishes, filter by ingredients in your fridge, find quick meals and save favourites. Matching recipes are ranked locally using check dates, available ingredients and favourites. Check condition and quantities before cooking. Choose **Add missing to shopping** to send ingredients to **My Fridge → Shopping**.

### Home weather

The homepage uses the browser to request [GeoJS city lookup](https://www.geojs.io/docs/v1/endpoints/geo/). GeoJS sees the visitor’s IP. Only the approximate city and country code go to the FruiQ weather endpoint. Select the city to change it or retry automatic detection. The current report is cached in the browser tab for 15 minutes. No GPS permission or GeoJS key is required.

Flask uses [OpenWeather current conditions](https://openweathermap.org/api/current) and the coordinates it receives for the [three-hour forecast](https://openweathermap.org/api/forecast5). The outlook shows the next forecast window with possible rain in the city’s local time. A forecast outage leaves the current conditions visible. Weather does not change item check dates.

### 5. Interpreting scan results
Single and batch scans share the same visual grading rules. The API field `safety.safe_for_consumption` returns `false` for a warning or a non-produce image and `null` when safety is undetermined. Clients must handle `null` for both this field and unavailable shelf-life dates. A warning returns zero estimated days. An inconclusive scan without a warning returns grade `Review` and `null` estimated days. Neither result offers a consumption date.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Recharts, Framer Motion |
| **Backend** | Flask (Python), SQLAlchemy, RESTful API |
| **AI/ML** | TensorFlow/Keras, EfficientNetV2, OpenCV, Grad-CAM |
| **Database** | SQLite or PostgreSQL for accounts, shared kitchens, analytics and contact inquiries |

---

## 📂 Project Architecture

```text
├── backend/
│   ├── app/
│   │   ├── database/       # SQLAlchemy models & DB initialization
│   │   ├── routes/         # API controllers (Prediction, Auth, Contact)
│   │   ├── services/       # Core AI logic & Shelf-life algorithms
│   │   └── utils/          # Performance logging & validators
│   ├── models/             # Trained neural network weights (.h5)
│   └── scripts/            # Training and evaluation pipelines
├── frontend/
│   ├── src/
│   │   ├── components/     # Reusable UI widgets & Layouts
│   │   ├── pages/          # Dashboard, Scan, Batch, About, Contact
│   │   └── services/       # API integration (Axios)
└── datasets/               # Raw and processed training data
```

---

## ⚙️ Installation & Setup

### Local Development

#### 1. Backend Setup
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python wsgi.py
```
*API runs on: `http://localhost:5000`*

#### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev -- --port 5174
```
*Web App runs on: `http://localhost:5174`*

---

## Receipt scanning with PaddleOCR

Open **My Fridge → Scan receipt**. Upload a clear, upright photo of the item list in English (JPG, PNG or WebP up to 8 MB and 25 megapixels). FruiQ runs PaddleOCR on the Flask server. It passes image bytes to a local worker and discards the photo after processing. It does not send receipts to an external API.

Review the proposed rows, edit names and quantities, and deselect anything you do not want to keep. The parser expects an amount at the end of each line. A missing quantity or a purchase by weight defaults to one pack. Prices and weights are for review only. **Add to fridge** saves selected names and quantities as new entries without check dates.

The Docker builds include the OCR worker. For local development, install it once in its own virtual environment to isolate PaddlePaddle from TensorFlow. Run these commands inside `backend` after setting up the app. The setup command downloads the PP-OCRv5 mobile detector and English recognizer and checks their SHA-256 digests. No key is required for OCR.

**Windows PowerShell** (tested with 64-bit Python 3.12)

```powershell
python -m venv venv/receipt
.\venv\receipt\Scripts\python.exe -m pip install -r requirements-ocr.txt
.\venv\receipt\Scripts\python.exe scripts/receipt_worker.py --setup
```

**Linux**

```sh
python -m venv venv/receipt
venv/receipt/bin/python -m pip install -r requirements-ocr.txt
venv/receipt/bin/python scripts/receipt_worker.py --setup
```

The optional end-to-end test uses the installed models and an in-memory receipt. Set `FRUIQ_TEST_OCR=1` and run `python -m pytest -q tests/test_receipts.py` with the main backend interpreter. The fixture uses Consolas on Windows or DejaVu Sans Mono on Linux. Manual entry and produce scans work independently of this worker.

## Optional kitchen APIs

Copy `backend/.env.example` to `backend/.env` if you need a new file. Existing keys in the root `.env` also work. Restart Flask after editing. Process variables take precedence over `backend/.env`, then the root file. Both files are ignored by Git. Keep keys out of React and variables prefixed with `VITE_`. Docker Compose reads the root file by default. To use the backend file with Compose, run `docker compose --env-file backend/.env up --build`.

| Where to use it | Server variable | Also accepted | Data sent |
| --- | --- | --- | --- |
| My Fridge → Nutrition | `USDA_API_KEY` | `USDA_Nutrition`, `FDC_API_KEY` | Food search to USDA FoodData Central. Select the matching food for values per 100 g. |
| Home → Weather | `OPENWEATHER_API_KEY` | `weather_API`, `OPENWEATHERMAP_API_KEY` | City to OpenWeather. Outdoor readings do not change fridge check dates. |
| Recipes → Create a recipe | `GROQ_API_KEY` | `Groq` | Up to 12 selected names and a language to Groq. |
| Optional primary recipe provider | `GEMINI_API_KEY` | `GOOGLE_GEMINI_API_KEY` | Same inputs to Gemini. If generation fails and Groq is configured, Flask retries through Groq. |

With just Groq configured, generation goes directly to Groq. The optional overrides are `GROQ_MODEL` and `GEMINI_MODEL`. Generated titles and steps support English, Hindi, Kannada, Tamil, Telugu and Malayalam. The ingredient list stays in English for shopping. Check the generated steps before cooking. All 15 built-in recipes stay available without any provider.

The Flask routes under `/api/v1/kitchen/` accept POST requests. They rate-limit calls per process and caller. Food results are cached for 24 hours and weather for 15 minutes in each process. For public deployments, configure quotas for the provider accounts and enforce limits at the reverse proxy across workers.

## Existing household data

The app now opens the personal fridge on this device. The Family screen, account controls and automatic household sync have been removed. The backend retains existing household records and endpoints for compatibility. Existing household push subscriptions are unchanged. Personal alerts and calendar exports are available in My Fridge.

For existing authenticated API clients, keep the persistent `DATABASE_URL`, `SECRET_KEY` and `JWT_SECRET_KEY` configured on the server. Use different random signing keys per environment. Changing the JWT key invalidates existing login tokens.

## Running the tests

After installing dependencies, run these checks from the repository root. Use the backend virtual environment for Python.

```sh
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
cd backend
python -m pytest -q
```

Vitest and React Testing Library cover the interface and reports. The backend inspection tests use fixed prediction outputs so the results do not depend on a particular photo.

## 📬 Contact & Support
Located at: **#107, 1st Cross, Greenwoods Layout, TC Palaya, Bengaluru, KA 560049**  
Email: [balajidineshr@gmail.com](mailto:balajidineshr@gmail.com)  
Phone: **+91 7259634987**

---

Developed with ❤️ for a sustainable and safer food supply chain.
