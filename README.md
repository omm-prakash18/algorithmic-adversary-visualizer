# 🛡️ Algorithmic Adversary & Visualizer

A professional, high-fidelity platform for interactive algorithm learning and security red-teaming. This project combines a **secure C++ execution environment**, an **AI-driven RAG (Retrieval-Augmented Generation)** visualization engine, and an **Adversarial LLM Tutor**.

---

## 🚀 Key Features

### 1. Interactive 3D & 2D Visualizer
- **Dynamic Logic Tracing**: A React Flow-powered sandbox that animates DSA concepts (BST, Linked Lists, Stacks, Queues) in real-time.
- **Cinematic Experience**: High-fidelity 3D "Cyber-Artifact" built with Three.js and a professional "Brutalist-Industrial" UI with glassmorphism and animated blueprint grids.

### 2. Professional RAG Pipeline
- **Context-Aware Visualization**: Uses **LangChain** and **GPT-4o** to analyze raw C++ code logic. It retrieves expert visualization patterns from a **ChromaDB/In-Memory Vector Store** to ensure the animation perfectly mirrors your implementation.
- **Dynamic Data Extraction**: The AI automatically parses your `main()` function to extract test data, ensuring the visualization matches your specific inputs.

### 3. The "Adversary" AI (Red-Teaming)
- **Vulnerability Scanning**: An automated security agent that scans your code for memory leaks (missing `delete`), logic flaws, resource exhaustion, and duplicate handling issues.
- **Edge-Case Generator**: Provides the exact technical feedback and test inputs required to break your algorithm.

### 4. Power-User Dashboard
- **Resizable Workspace**: Fully customizable and persistent layout using `react-resizable-panels`. Your workspace configuration is saved to Local Storage.
- **Kernel Stream**: Real-time terminal output with professional typography (Fira Code) for a true developer-tool experience.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React (Vite), TypeScript, TailwindCSS, React Flow, Three.js, Framer Motion |
| **Backend** | Django REST Framework, LangChain, OpenAI GPT-4o |
| **Database** | ChromaDB (Vector Store), SQLite |
| **Security** | Isolated Subprocess Sandbox, Heuristic Heuristic Fallback |

---

## 📥 Installation & Setup

### 1. Prerequisites
- Python 3.10+
- Node.js 18+
- OpenAI API Key

### 2. Backend Setup
```bash
cd backend
python -m venv ../.venv && ../.venv/Scripts/activate   # macOS/Linux: source ../.venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```
Create a `.env` file in the `backend/` directory (all keys are optional — without an API key the
visualizer uses a local BST simulation and the adversary uses heuristic analysis):
```env
OPENAI_API_KEY=sk-your-key-here
SECRET_KEY=your-django-secret-key
DEBUG=True
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
# Only behind a TLS-terminating proxy: enables HTTPS redirect, HSTS and secure cookies
# SECURE_SSL=True
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

### 4. Tests
```bash
cd backend && python manage.py test      # Django API + regression tests
cd frontend && npm test                  # Vitest unit tests for the trace engine
```

---

## 🖥️ Usage
1.  **Run** (`Ctrl+Enter`): compiles and runs your C++ and builds a step-by-step visual trace.
2.  **Step through it**: play/pause, step back/forward, scrub the progress bar, jump from the timeline,
    and change speed (0.5×–4×). Hover any node for its value, role and state.
3.  **Edit inputs**: change the values in the **Inputs** bar (or pick an example from the file menu) and re-run.
4.  **Scan** (`Ctrl+Shift+Enter`): the adversary reports severity, categories, findings and a breaking input —
    press **Try it** to feed that input straight back into your program.
5.  **Customize**: drag panel borders; the layout and your code are remembered. Press `?` for all shortcuts.

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+Enter` / `Ctrl+Shift+Enter` | Run / Scan |
| `Space` | Play / pause |
| `←` `→` | Step back / forward |
| `Home` `End` | First / last step |
| `+` `-` | Faster / slower |
| `Tab` / `Shift+Tab` | Indent / outdent in the editor |

## 🛡️ Security
This project uses isolated subprocess execution with a 2-second timeout to prevent server hangs. For production environments, it is recommended to wrap the execution layer in a Docker container.

---
*Built for the next generation of competitive programmers and security engineers.*
