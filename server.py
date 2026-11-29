import hashlib
import hmac
import http.cookies
import http.server
import json
import os
import queue
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("DB_PATH", str(BASE_DIR / "campus_one.db")))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8080"))
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days
DEFAULT_GOOGLE_CLIENT_ID = "508966260266-g9n5u8glhntnjmkcinnl6mk6htmbr06c.apps.googleusercontent.com"

SUBSCRIBERS: list[queue.Queue] = []
SUBSCRIBERS_LOCK = threading.Lock()


def broadcast_event(event_type: str, payload: dict):
    msg = json.dumps({"type": event_type, "time": time.strftime("%I:%M %p"), **payload})
    with SUBSCRIBERS_LOCK:
        dead = []
        for q in SUBSCRIBERS:
            try:
                q.put_nowait(msg)
            except Exception:
                dead.append(q)
        for q in dead:
            if q in SUBSCRIBERS:
                SUBSCRIBERS.remove(q)

COLLEGE_INFO = {
    "stats": [
        {"label": "Established", "value": "1963"},
        {"label": "Campus Area", "value": "300 Acres"},
        {"label": "Academic Depts", "value": "13"},
        {"label": "Hostel Bhawans", "value": "15"},
    ],
    "departments": [
        {"name": "Computer Engineering (COE)", "block": "GJ Block / CSE Dept", "url": "https://nitkkr.ac.in/computer-engineering/"},
        {"name": "Information Technology (IT)", "block": "GJ Block / IT Wing", "url": "https://nitkkr.ac.in/information-technology/"},
        {"name": "Electronics & Comm. (ECE)", "block": "ECE Block", "url": "https://nitkkr.ac.in/electronics-communication-engineering/"},
        {"name": "Electrical Engineering (EE)", "block": "EE Block", "url": "https://nitkkr.ac.in/electrical-engineering/"},
        {"name": "Mechanical Engineering (ME)", "block": "ME Block & Workshops", "url": "https://nitkkr.ac.in/mechanical-engineering/"},
        {"name": "Civil Engineering (CE)", "block": "CE Block", "url": "https://nitkkr.ac.in/civil-engineering/"},
        {"name": "Production & Industrial (PIE)", "block": "PIE Wing", "url": "https://nitkkr.ac.in/production-industrial-engineering/"},
        {"name": "AI & Machine Learning / Robotics", "block": "New Academic Block", "url": "https://nitkkr.ac.in/departments/"},
    ],
    "hostels": [
        {
            "name": "Boys Hostels (H-1 to H-11)",
            "detail": "Abhimanyu, Bhishma, Chakradhar, Dronacharya, Eklavya, Fanishwar, Girish, Harihar, Indraprastha, Vishwakarma",
            "url": "https://nitkkr.ac.in/hostels/",
        },
        {"name": "Kalpana Chawla Bhawan", "detail": "Girls Hostel · Near Sports Complex", "url": "https://nitkkr.ac.in/hostels/"},
        {"name": "Bhagirathi & Alaknanda Bhawans", "detail": "Girls Hostels · Senior & PG Wings", "url": "https://nitkkr.ac.in/hostels/"},
        {"name": "Cauvery Bhawan", "detail": "Girls Hostel · Freshers & UG Wing", "url": "https://nitkkr.ac.in/hostels/"},
    ],
    "contacts": [
        {"role": "Campus Security Control Room (24x7)", "value": "01744-233200", "url": "https://nitkkr.ac.in/contact-us/"},
        {"role": "Institute Health Centre / Ambulance", "value": "01744-233250", "url": "https://nitkkr.ac.in/health-centre/"},
        {"role": "Dean (Academic) Office", "value": "deanacad@nitkkr.ac.in", "url": "https://nitkkr.ac.in/academics/"},
        {"role": "Training & Placement Cell", "value": "tnp@nitkkr.ac.in", "url": "https://nitkkr.ac.in/training-and-placement-cell/"},
        {"role": "Chief Warden Office", "value": "chiefwarden@nitkkr.ac.in", "url": "https://nitkkr.ac.in/hostels/"},
        {"role": "Anti-Ragging Helpline", "value": "1800-180-5522", "url": "https://nitkkr.ac.in/anti-ragging/"},
    ],
    "facilities": [
        {"name": "Golden Jubilee Administrative Building", "url": "https://nitkkr.ac.in/administration/"},
        {"name": "Central Library (1.5L+ Books & IEEE/ACM Access)", "url": "https://nitkkr.ac.in/central-library/"},
        {"name": "Centre of Computing & Networking (CCN)", "url": "https://nitkkr.ac.in/centre-of-computing-and-networking/"},
        {"name": "Open Air Theatre (OAT) & Senate Hall", "url": "https://nitkkr.ac.in/campus-life/"},
        {"name": "Sports Complex, Swimming Pool & Stadium", "url": "https://nitkkr.ac.in/sports/"},
        {"name": "SBI & PNB Campus Branches + ATMs", "url": "https://nitkkr.ac.in/"},
    ],
}


class PgConnWrapper:
    def __init__(self, dsn: str):
        import psycopg
        from psycopg.rows import dict_row

        self._conn = psycopg.connect(dsn, row_factory=dict_row)

    def _q(self, sql: str) -> str:
        return sql.replace("?", "%s")

    def execute(self, sql: str, params=()):
        return self._conn.execute(self._q(sql), params)

    def executemany(self, sql: str, seq_of_params):
        with self._conn.cursor() as cur:
            cur.executemany(self._q(sql), seq_of_params)

    def executescript(self, script: str):
        for stmt in script.split(";"):
            stmt = stmt.strip()
            if stmt:
                self._conn.execute(stmt)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self._conn.commit()
        else:
            self._conn.rollback()
        self._conn.close()


def get_conn():
    if DATABASE_URL:
        return PgConnWrapper(DATABASE_URL)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt: str | None = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(candidate, digest)


def is_nitkkr_email(email: str) -> bool:
    email = email.strip().lower()
    if "@" not in email or email.startswith("@"):
        return False
    local, domain = email.rsplit("@", 1)
    return bool(local) and domain == "nitkkr.ac.in"


def validate_strong_password(password: str) -> str | None:
    if len(password) < 8:
        return "Password must be at least 8 characters long."
    if not re.search(r"[A-Z]", password):
        return "Password must contain at least 1 uppercase letter."
    if not re.search(r"[a-z]", password):
        return "Password must contain at least 1 lowercase letter."
    if not re.search(r"[0-9]", password):
        return "Password must contain at least 1 number."
    if not re.search(r"[^A-Za-z0-9]", password):
        return "Password must contain at least 1 special character."
    return None


def init_db():
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                roll_no TEXT NOT NULL,
                branch TEXT NOT NULL,
                hostel TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'student',
                profile_json TEXT,
                academics_json TEXT,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notices (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                priority TEXT NOT NULL,
                pinned INTEGER NOT NULL DEFAULT 0,
                issuer TEXT NOT NULL,
                ref_no TEXT NOT NULL,
                date TEXT NOT NULL,
                summary TEXT NOT NULL,
                body TEXT NOT NULL,
                attachment_name TEXT,
                attachment_data TEXT,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS marketplace (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                price INTEGER NOT NULL,
                condition TEXT NOT NULL,
                seller TEXT NOT NULL,
                seller_id TEXT,
                hostel TEXT NOT NULL,
                contact TEXT NOT NULL,
                emoji TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Available',
                approved INTEGER NOT NULL DEFAULT 0,
                posted_at TEXT NOT NULL,
                description TEXT NOT NULL,
                image_data TEXT,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS community_posts (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                author TEXT NOT NULL,
                author_id TEXT,
                author_meta TEXT NOT NULL,
                time TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                likes INTEGER NOT NULL DEFAULT 0,
                poll_json TEXT,
                comments_json TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS post_likes (
                post_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                PRIMARY KEY (post_id, user_id)
            );

            CREATE TABLE IF NOT EXISTS poll_votes (
                post_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                option_idx INTEGER NOT NULL,
                PRIMARY KEY (post_id, user_id)
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )

        if not DATABASE_URL:
            for table, col_def in (
                ("marketplace", "image_data TEXT"),
                ("notices", "attachment_name TEXT"),
                ("notices", "attachment_data TEXT"),
                ("users", "profile_json TEXT"),
                ("users", "academics_json TEXT"),
            ):
                try:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_def}")
                except sqlite3.OperationalError:
                    pass

        # Ensure default admin exists
        admin = conn.execute("SELECT id FROM users WHERE email = ?", ("admin@nitkkr.ac.in",)).fetchone()
        if not admin:
            conn.execute(
                """
                INSERT INTO users (id, name, email, roll_no, branch, hostel, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'admin', ?)
                """,
                (
                    "u-admin",
                    "NIT KKR Admin",
                    "admin@nitkkr.ac.in",
                    "ADMIN-01",
                    "Administration",
                    "Golden Jubilee Block",
                    hash_password(os.environ.get("ADMIN_PASSWORD", "Nitkkr@2026")),
                    int(time.time()),
                ),
            )

        # Ensure default demo student exists
        student = conn.execute("SELECT id FROM users WHERE email = ?", ("12310204@nitkkr.ac.in",)).fetchone()
        if not student:
            conn.execute(
                """
                INSERT INTO users (id, name, email, roll_no, branch, hostel, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'student', ?)
                """,
                (
                    "u-student-1",
                    "Satyam Kumar",
                    "12310204@nitkkr.ac.in",
                    "12310204",
                    "CSE",
                    "H-10 (Vishwakarma)",
                    hash_password("Student@2026"),
                    int(time.time()),
                ),
            )

        # Seed demo content if notices table is empty
        count = conn.execute("SELECT COUNT(*) AS cnt FROM notices").fetchone()["cnt"]
        if count == 0:
            seed_demo_content(conn)


def seed_demo_content(conn: sqlite3.Connection):
    now = int(time.time())
    conn.execute("DELETE FROM notices")
    conn.execute("DELETE FROM marketplace")
    conn.execute("DELETE FROM community_posts")
    conn.execute("DELETE FROM post_likes")
    conn.execute("DELETE FROM poll_votes")
    conn.execute("INSERT INTO settings (key, value) VALUES ('autoApproveMarketplace', 'false') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value")

    notices = [
        (
            "n-101",
            "End-Semester Examination Schedule — Odd Semester 2026-27",
            "Exams",
            "Urgent",
            1,
            "Controller of Examinations",
            "NITKKR/EXAM/2026/412",
            "28 Nov 2026",
            "Final theory and practical examination datesheet for B.Tech, M.Tech, MCA, and MBA programmes has been released.",
            "All regular and reappear students are informed that the End-Semester Theory Examinations for Odd Semester 2026-27 will commence from 07 December 2026 in two shifts (09:30 AM – 12:30 PM and 02:00 PM – 05:00 PM) across LHC and Golden Jubilee Blocks.\n\nStudents must carry their valid Institute ID Card and Admit Card downloaded from the Samarth/ERP portal. Electronic gadgets and smartwatches are strictly prohibited inside examination halls.",
            now,
        ),
        (
            "n-102",
            "Campus Placement Drive: Google & Microsoft Summer Internships 2027",
            "Placements",
            "Important",
            1,
            "Training & Placement Cell",
            "NITKKR/TNP/2026/189",
            "27 Nov 2026",
            "Pre-placement talks and online coding assessments for pre-final year CSE, IT, and ECE students.",
            "The Training & Placement Cell is pleased to announce the upcoming internship hiring drive for B.Tech 3rd Year (2024 batch) and M.Tech 1st Year students.\n\n• Registration Deadline: 30 Nov 2026, 11:59 PM on T&P Portal\n• Eligibility: CGPA >= 7.5 with zero active backlogs\n• Venue for PPT: Senate Hall, Golden Jubilee Building\n\nEnsure your verified resume is uploaded before the deadline.",
            now - 10,
        ),
        (
            "n-103",
            "Winter Vacation Hostel & Mess Rebate Guidelines",
            "Hostel",
            "Important",
            0,
            "Chief Warden Office",
            "NITKKR/CW/2026/094",
            "25 Nov 2026",
            "Procedure to apply for mess rebate and winter stay permission across Boys & Girls Bhawans.",
            "Students leaving campus for the winter break (20 Dec 2026 – 04 Jan 2027) must submit the Mess Rebate form to their respective Hostel Caretaker at least 48 hours prior to departure.\n\nStudents staying back for academic projects or GATE/placement preparation must obtain written endorsement from their faculty supervisor and submit it to the Hostel Office.",
            now - 20,
        ),
        (
            "n-104",
            "Odd Semester Course Registration & Fee Payment Window",
            "Academic",
            "Info",
            0,
            "Dean (Academic)",
            "NITKKR/ACAD/2026/305",
            "22 Nov 2026",
            "Dates for Even Semester 2026-27 pre-registration and SBI Collect fee submission.",
            "Pre-registration for Even Semester 2026-27 electives will open on the ERP portal from 02 Dec 2026. Students are advised to clear any library or hostel dues before initiating semester fee payment via SBI Collect.",
            now - 30,
        ),
        (
            "n-105",
            "Techspardha '26 Core Team & Society Coordinator Applications",
            "Clubs & Events",
            "Info",
            0,
            "Dean (Student Welfare) & Tech Societies",
            "NITKKR/DSW/2026/058",
            "20 Nov 2026",
            "Open call for Technobyte, Microbus, Electroreck, Mechsoc, and Infrastructure coordinators.",
            "Applications are invited from 2nd and 3rd-year students interested in leading technical workshops, hackathons, and event operations for the upcoming annual technical fest. Interviews will be held in CCN Seminar Room.",
            now - 40,
        ),
    ]
    conn.executemany(
        "INSERT INTO notices (id, title, category, priority, pinned, issuer, ref_no, date, summary, body, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        notices,
    )

    items = [
        ("m-201", "Hero Sprint 26T Gear Cycle (21-Speed)", "Cycles", 4200, "Like New", "Rohan Verma", None, "H-10 (Vishwakarma)", "98765-43210", "🚲", "Available", 1, "2 hrs ago", "Purchased in 1st year, rarely used after moving to H-10. Front disc brake, mudguards, and heavy-duty lock included.", now),
        ("m-202", "Casio fx-991CW Scientific Calculator", "Electronics", 850, "Like New", "Ananya Sharma", None, "Kalpana Chawla Bhawan", "98123-11223", "🧮", "Available", 1, "5 hrs ago", "Exam-approved non-programmable scientific calculator with original slide cover. Used for 2 semesters.", now - 10),
        ("m-203", "B.Tech CSE 3rd/4th Sem Textbooks Bundle", "Books & Notes", 650, "Good", "Kartikeya Singh", None, "H-7 (Girish)", "99887-76655", "📚", "Available", 1, "1 day ago", "Includes CLRS (Algorithms), Galvin (Operating Systems), and Tanenbaum (CN) + handwritten Mid-Sem/End-Sem notes.", now - 20),
        ("m-204", "Bajaj Room Heater + Kettle Combo", "Hostel Essentials", 1100, "Good", "Priya Nair", None, "Bhagirathi Bhawan", "97654-32109", "☕", "Available", 1, "2 days ago", "Both working smoothly. Ideal for Kurukshetra winter nights. Selling because graduating this semester.", now - 30),
        ("m-205", "Engineering Drawing Mini-Drafter & Sheet Holder", "Lab Gear", 350, "Good", "Devansh Patel", None, "H-3 (Chakradhar)", "98222-33445", "📐", "Available", 0, "Just now", "Omega mini-drafter with waterproof A2 sheet container. Great for 1st-year ED lab.", now - 40),
    ]
    conn.executemany(
        "INSERT INTO marketplace (id, title, category, price, condition, seller, seller_id, hostel, contact, emoji, status, approved, posted_at, description, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        items,
    )

    posts = [
        (
            "c-301",
            "Discussion",
            "Aarav Mehta",
            None,
            "ECE '27 · H-8",
            "1 hr ago",
            "Central Library extended hours during End-Sem week?",
            "Does anyone know if the Central Library reading room is staying open till 2:00 AM starting Monday, or is it 24x7 like last May?",
            24,
            None,
            json.dumps([
                {"author": "Sneha R. (CSE '26)", "text": "Usually it switches to 24x7 reading hall access 5 days before the first exam."},
                {"author": "Raghav T. (IT '27)", "text": "Confirmed at the circulation desk today — 24x7 starts from 02 Dec!"},
            ]),
            now,
        ),
        (
            "c-302",
            "Lost & Found",
            "Meera Joshi",
            None,
            "IT '28 · Alaknanda Bhawan",
            "3 hrs ago",
            "Found: Boat Airdopes case near Nescafe / OAT stairs",
            "Found a black Boat Airdopes charging case on the steps opposite Nescafe around 1:15 PM today. Left it with the security guard at LHC main gate.",
            19,
            None,
            json.dumps([{"author": "Kabir S.", "text": "Upvoting for visibility!"}]),
            now - 10,
        ),
        (
            "c-303",
            "Ride Share",
            "Harshvardhan Rao",
            None,
            "ME '26 · H-10",
            "6 hrs ago",
            "Cab share: NIT KKR Gate -> New Delhi / IGI Airport (08 Dec, 6 AM)",
            "Booking a Dzire from Kurukshetra campus main gate to IGI T3 on 08 Dec morning at 6:00 AM. 2 seats available, splitting fare equally.",
            11,
            None,
            json.dumps([]),
            now - 20,
        ),
        (
            "c-304",
            "Poll",
            "Campus One Student Pulse",
            None,
            "NIT KKR Poll",
            "1 day ago",
            "Best evening chai & snacks spot on campus?",
            "Settling the semester-long debate across all hostels.",
            42,
            json.dumps({
                "options": [
                    {"label": "Nescafe (near OAT)", "votes": 54},
                    {"label": "NIT Market / Juice Corner", "votes": 38},
                    {"label": "Mother Dairy Booth", "votes": 21},
                    {"label": "Hostel Night Canteen", "votes": 46},
                ]
            }),
            json.dumps([{"author": "Vikram K.", "text": "H-10 night canteen Maggi after 1 AM is unbeatable."}]),
            now - 30,
        ),
    ]
    conn.executemany(
        "INSERT INTO community_posts (id, type, author, author_id, author_meta, time, title, body, likes, poll_json, comments_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        posts,
    )


import re


def default_user_records(row: dict) -> tuple[dict, dict]:
    profile = json.loads(row["profile_json"]) if row.get("profile_json") else {}
    academics = json.loads(row["academics_json"]) if row.get("academics_json") else {}

    merged_profile = {
        "phone": profile.get("phone", "Not updated"),
        "dob": profile.get("dob", "Not updated"),
        "roomNo": profile.get("roomNo", "Not assigned"),
        "guardianName": profile.get("guardianName", "Not updated"),
        "guardianPhone": profile.get("guardianPhone", "Not updated"),
        "address": profile.get("address", "Kurukshetra, Haryana"),
        "bloodGroup": profile.get("bloodGroup", "O+"),
    }

    default_sems = [
        {
            "semester": "Semester 1",
            "sgpa": 8.64,
            "credits": 22,
            "subjects": [
                {"code": "CSPC101", "name": "Programming for Problem Solving", "credits": 4, "grade": "A+", "points": 10},
                {"code": "MAPC101", "name": "Engineering Mathematics-I", "credits": 4, "grade": "A", "points": 9},
                {"code": "PHPC101", "name": "Engineering Physics", "credits": 4, "grade": "A", "points": 9},
                {"code": "EEPC101", "name": "Basic Electrical Engineering", "credits": 4, "grade": "B+", "points": 8},
                {"code": "HSIR101", "name": "English for Communication", "credits": 3, "grade": "A", "points": 9},
                {"code": "MEIR101", "name": "Engineering Graphics & CAD", "credits": 3, "grade": "B+", "points": 8},
            ],
        },
        {
            "semester": "Semester 2",
            "sgpa": 8.91,
            "credits": 22,
            "subjects": [
                {"code": "CSPC102", "name": "Data Structures & Algorithms", "credits": 4, "grade": "A+", "points": 10},
                {"code": "MAPC102", "name": "Engineering Mathematics-II", "credits": 4, "grade": "A", "points": 9},
                {"code": "ECPC102", "name": "Digital Electronics", "credits": 4, "grade": "A", "points": 9},
                {"code": "CHPC102", "name": "Engineering Chemistry", "credits": 4, "grade": "A", "points": 9},
                {"code": "CSLR102", "name": "DSA & C++ Lab", "credits": 3, "grade": "A+", "points": 10},
                {"code": "WSIR102", "name": "Workshop Practice", "credits": 3, "grade": "B+", "points": 8},
            ],
        },
    ]

    merged_academics = {
        "program": academics.get("program", "B.Tech"),
        "batch": academics.get("batch", "2024–2028"),
        "currentSemester": academics.get("currentSemester", "Semester 3"),
        "cgpa": academics.get("cgpa", 8.78),
        "totalCredits": academics.get("totalCredits", 44),
        "backlogs": academics.get("backlogs", 0),
        "standing": academics.get("standing", "Good Standing"),
        "semesters": academics.get("semesters", default_sems),
    }
    return merged_profile, merged_academics


def ai_extract_notice(raw_text: str, filename: str = "", attachment_data: str | None = None) -> dict:
    # Optional Gemini Vision upgrade if GEMINI_API_KEY is configured in environment
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if api_key and attachment_data and attachment_data.startswith("data:"):
        try:
            header, b64 = attachment_data.split(",", 1)
            mime = header.split(";")[0].replace("data:", "")
            prompt = (
                "Extract the key structured details from this NIT Kurukshetra notice/circular. "
                "Do NOT dump raw full text. Return ONLY valid JSON with keys: "
                "title, category (Exams | Placements | Hostel | Academic | Clubs & Events), "
                "priority (Urgent | Important | Info), issuer, refNo, "
                "summary (clear 2-sentence overview), "
                "body (clean bullet-point breakdown of Key Details: Target Audience, Important Dates/Deadlines, Venue/Portal, and Action Required)."
            )
            req_body = json.dumps({
                "contents": [{
                    "parts": [
                        {"text": prompt},
                        {"inline_data": {"mime_type": mime, "data": b64}},
                    ]
                }],
                "generationConfig": {"responseMimeType": "application/json"},
            }).encode("utf-8")
            req = urllib.request.Request(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}",
                data=req_body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                res_json = json.loads(resp.read().decode("utf-8"))
                txt = res_json["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(txt)
                if isinstance(parsed, dict) and parsed.get("title"):
                    return {
                        "title": str(parsed.get("title", "")).strip(),
                        "category": parsed.get("category", "Academic"),
                        "priority": parsed.get("priority", "Info"),
                        "issuer": str(parsed.get("issuer", "Dean (Academic)")).strip(),
                        "refNo": str(parsed.get("refNo", "")).strip(),
                        "summary": str(parsed.get("summary", "")).strip(),
                        "body": str(parsed.get("body", raw_text)).strip(),
                        "engine": "gemini-vision",
                    }
        except Exception:
            pass

    # Clean OCR noise & normalize lines
    raw_lines = [re.sub(r"\s+", " ", ln).strip(" |~_`") for ln in raw_text.splitlines()]
    lines = [ln for ln in raw_lines if len(ln) >= 3]
    cleaned_body = "\n".join(lines) if lines else "No readable text found in document."
    lower = cleaned_body.lower()

    # Boilerplate patterns common in NIT KKR letterheads
    boilerplate_re = re.compile(
        r"(national institute of technology|institute of national importance|kurukshetra\s*[-–]?\s*136119|"
        r"www\.nitkkr\.ac\.in|phone\s*:|fax\s*:|email\s*:|dated\s*:|date\s*:|ref\.?\s*no\.?\s*:)",
        re.IGNORECASE,
    )

    # Extract explicit Subject / Title first
    title = ""
    for ln in lines[:18]:
        m = re.match(r"^(?:sub(?:ject)?|regarding|re)\s*[:\-–]\s*(.+)$", ln, re.IGNORECASE)
        if m and len(m.group(1).strip()) >= 8:
            title = m.group(1).strip()
            break

    if not title:
        for ln in lines[:15]:
            if boilerplate_re.search(ln):
                continue
            if re.match(r"^(notice|circular|office order|notification|memorandum)$", ln, re.IGNORECASE):
                continue
            alpha_ratio = sum(c.isalpha() for c in ln) / max(len(ln), 1)
            if len(ln) >= 14 and alpha_ratio > 0.55:
                title = ln[:130]
                break

    if not title:
        title = Path(filename).stem.replace("_", " ").replace("-", " ").title() if filename else "Campus Notice Circular"

    title_low = title.lower()

    # Weighted Category classification (title matches count 3x)
    cat_keywords = {
        "Exams": ["exam", "datesheet", "date sheet", "mid-sem", "mid sem", "end-sem", "end sem", "reappear", "admit card", "seating", "examination", "practical", "viva"],
        "Placements": ["placement", "internship", "t&p", "tnp", "ctc", "stipend", "recruit", "hiring", "resume", "shortlist", "ppt"],
        "Hostel": ["hostel", "bhawan", "warden", "mess", "rebate", "allotment", "room", "accommodation", "caretaker"],
        "Clubs & Events": ["fest", "techspardha", "confluence", "club", "society", "hackathon", "workshop", "cultural", "seminar", "symposium", "audition"],
        "Academic": ["academic", "registration", "semester", "fee", "timetable", "time table", "scholarship", "syllabus", "dean", "course", "attendance", "convocation"],
    }
    best_cat = "Academic"
    best_score = 0
    for cat, kws in cat_keywords.items():
        score = sum(3 if kw in title_low else 0 for kw in kws) + sum(1 if kw in lower else 0 for kw in kws)
        if score > best_score:
            best_score = score
            best_cat = cat

    # Priority detection
    if any(w in lower for w in ["urgent", "immediate", "strictly", "last date", "deadline", "mandatory", "cancelled", "postponed", "rescheduled"]):
        priority = "Urgent"
    elif any(w in lower for w in ["important", "attention", "schedule", "datesheet", "date sheet", "hereby informed", "circular"]):
        priority = "Important"
    else:
        priority = "Info"

    # Reference number extraction
    ref_match = re.search(
        r"(?:Ref\.?\s*No\.?|No\.?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9/\-\.]{4,30})|(NITKKR/[A-Z0-9/\-\.]{4,30})",
        cleaned_body,
        re.IGNORECASE,
    )
    if ref_match:
        ref_no = (ref_match.group(1) or ref_match.group(2)).strip(" .,:;")
    else:
        ref_no = f"NITKKR/{time.strftime('%Y')}/{secrets.randbelow(900) + 100}"

    # Issuer extraction (check bottom signature lines first, then full text)
    issuer = "Dean (Academic)"
    issuer_patterns = [
        ("Controller of Examinations", ["controller of examination", "coe", "exam cell", "examination cell"]),
        ("Training & Placement Cell", ["training & placement", "training and placement", "t&p cell", "tpo"]),
        ("Chief Warden Office", ["chief warden", "warden", "hostel office"]),
        ("Dean (Student Welfare)", ["student welfare", "dsw", "techspardha", "confluence"]),
        ("Registrar, NIT Kurukshetra", ["registrar"]),
        ("Director, NIT Kurukshetra", ["director"]),
        ("Dean (Academic)", ["dean (academic)", "dean academic", "academic section"]),
    ]
    bottom_text = "\n".join(lines[-8:]).lower()
    matched_issuer = False
    for label, kws in issuer_patterns:
        if any(kw in bottom_text for kw in kws):
            issuer = label
            matched_issuer = True
            break
    if not matched_issuer:
        for label, kws in issuer_patterns:
            if any(kw in lower for kw in kws):
                issuer = label
                break

    # Extractive Summary & Key Details Builder (polished, no raw OCR dump)
    content_lines = [ln for ln in lines if not boilerplate_re.search(ln) and ln != title]
    joined_content = " ".join(content_lines)
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", joined_content) if len(s.strip()) >= 22]

    signal_words = [
        "hereby", "informed", "scheduled", "commence", "submit", "deadline",
        "last date", "students", "eligible", "venue", "date", "time", "mandatory",
        "apply", "register", "portal", "required", "carry", "issued",
    ]
    scored_sents = []
    for idx, s_clean in enumerate(sentences):
        # Skip noisy OCR fragments with too many symbols/digits
        alpha_ratio = sum(c.isalpha() or c.isspace() for c in s_clean) / max(len(s_clean), 1)
        if alpha_ratio < 0.65:
            continue
        s_low = s_clean.lower()
        sc = sum(2 for w in signal_words if w in s_low) + (2 if idx < 3 else 0)
        scored_sents.append((sc, idx, s_clean))

    scored_sents.sort(key=lambda x: (-x[0], x[1]))
    top_sents = [x[2] for x in sorted(scored_sents[:2], key=lambda x: x[1])]
    summary = " ".join(top_sents).strip() if top_sents else title
    if len(summary) > 240:
        summary = summary[:237].rstrip() + "..."

    # Extract Dates & Times
    date_matches = re.findall(
        r"\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{2,4})\b",
        joined_content,
        re.IGNORECASE,
    )
    time_matches = re.findall(r"\b\d{1,2}[:.]\d{2}\s*(?:AM|PM|hrs)\b", joined_content, re.IGNORECASE)
    unique_dates = list(dict.fromkeys(date_matches))[:4]
    unique_times = list(dict.fromkeys(time_matches))[:3]

    # Extract Target Audience
    audience_terms = [
        ("B.Tech", "B.Tech"), ("M.Tech", "M.Tech"), ("MCA", "MCA"), ("MBA", "MBA"), ("PhD", "PhD"),
        ("CSE", "CSE"), ("IT", "IT"), ("ECE", "ECE"), ("EE", "EE"), ("ME", "ME"), ("CE", "CE"),
        ("1st year", "1st Year"), ("2nd year", "2nd Year"), ("3rd year", "3rd Year"),
        ("final year", "Final Year"), ("hostel", "Hostel Residents"), ("all students", "All Students"),
    ]
    found_audience = [label for kw, label in audience_terms if kw.lower() in lower]
    audience_str = ", ".join(dict.fromkeys(found_audience)) if found_audience else "All Concerned Students"

    # Extract Venue / Portal
    venue_terms = [
        ("Senate Hall", "Senate Hall"), ("LHC", "LHC (Lecture Hall Complex)"),
        ("Golden Jubilee", "Golden Jubilee Block"), ("CCN", "CCN"),
        ("OAT", "Open Air Theatre (OAT)"), ("Samarth", "Samarth / ERP Portal"),
        ("ERP", "ERP Portal"), ("T&P Portal", "T&P Portal"), ("SBI Collect", "SBI Collect"),
        ("Hostel Office", "Hostel Office"), ("Central Library", "Central Library"),
    ]
    found_venues = [label for kw, label in venue_terms if kw.lower() in lower]
    venue_str = ", ".join(dict.fromkeys(found_venues)) if found_venues else "Refer to attached circular"

    # Build crisp Key Points (up to 4 clean sentences)
    key_points = [x[2] for x in sorted(scored_sents[:4], key=lambda x: x[1])]
    details_lines = [
        f"• Target Audience: {audience_str}",
        f"• Important Dates: {', '.join(unique_dates) if unique_dates else 'Refer to notice'}"
        + (f" ({', '.join(unique_times)})" if unique_times else ""),
        f"• Venue / Portal: {venue_str}",
    ]
    if key_points:
        details_lines.append("")
        details_lines.append("Key Highlights:")
        for pt in key_points:
            details_lines.append(f"• {pt}")

    formatted_details = "\n".join(details_lines)

    return {
        "title": title,
        "category": best_cat,
        "priority": priority,
        "issuer": issuer,
        "refNo": ref_no,
        "summary": summary,
        "body": formatted_details,
        "engine": "local-nlp",
    }


class CampusOneHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format, *args):
        pass

    def send_json(self, status: int, data: dict | list, cookies: list[str] | None = None):
        payload = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        if cookies:
            for c in cookies:
                self.send_header("Set-Cookie", c)
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def get_current_user(self, conn: sqlite3.Connection):
        token = None
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:].strip()
        if not token:
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            if "token" in qs and qs["token"]:
                token = qs["token"][0].strip()
        if not token:
            cookie_header = self.headers.get("Cookie", "")
            for part in cookie_header.split(";"):
                if "=" in part:
                    k, v = part.strip().split("=", 1)
                    if k == "campus_session":
                        token = v.strip()
                        break
        if not token:
            return None, None
        row = conn.execute(
            """
            SELECT u.id, u.name, u.email, u.roll_no, u.branch, u.hostel, u.role, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if not row or row["expires_at"] < int(time.time()):
            return None, None
        return dict(row), token

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if not path.startswith("/api/"):
            if path == "/" or path == "":
                self.path = "/index.html"
            return super().do_GET()

        with get_conn() as conn:
            user, _ = self.get_current_user(conn)

            if path == "/api/auth/me":
                return self.send_json(200, {"user": user})

            if path == "/api/events":
                if not user:
                    return self.send_json(401, {"error": "Sign in to subscribe to live notifications."})
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                q: queue.Queue = queue.Queue()
                with SUBSCRIBERS_LOCK:
                    SUBSCRIBERS.append(q)
                try:
                    self.wfile.write(b": connected\n\n")
                    self.wfile.flush()
                    while True:
                        try:
                            msg = q.get(timeout=20)
                            self.wfile.write(f"data: {msg}\n\n".encode("utf-8"))
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    with SUBSCRIBERS_LOCK:
                        if q in SUBSCRIBERS:
                            SUBSCRIBERS.remove(q)
                return

            if path == "/api/profile":
                if not user:
                    return self.send_json(401, {"error": "Sign in to view your profile."})
                if user["role"] == "admin":
                    return self.send_json(403, {"error": "Administrative accounts do not have student academic profiles."})
                row = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "User not found."})
                row_d = dict(row)
                prof, acad = default_user_records(row_d)
                return self.send_json(
                    200,
                    {
                        "user": {
                            "id": row_d["id"],
                            "name": row_d["name"],
                            "email": row_d["email"],
                            "roll_no": row_d["roll_no"],
                            "branch": row_d["branch"],
                            "hostel": row_d["hostel"],
                            "role": row_d["role"],
                        },
                        "profile": prof,
                        "academics": acad,
                    },
                )

            if path == "/api/auth/config":
                row = conn.execute("SELECT value FROM settings WHERE key = 'googleClientId'").fetchone()
                cid = os.environ.get("GOOGLE_CLIENT_ID", "").strip() or (row["value"] if row else "") or DEFAULT_GOOGLE_CLIENT_ID
                return self.send_json(200, {"googleClientId": cid})

            if path == "/api/notices":
                if not user:
                    return self.send_json(401, {"error": "Sign in with your @nitkkr.ac.in account to view notices."})
                rows = conn.execute(
                    'SELECT id, title, category, priority, pinned, issuer, ref_no AS "refNo", date, summary, body, attachment_name AS "attachmentName", attachment_data AS "attachmentData" FROM notices ORDER BY pinned DESC, created_at DESC'
                ).fetchall()
                items = [{**dict(r), "pinned": bool(r["pinned"])} for r in rows]
                return self.send_json(200, {"notices": items})

            if path == "/api/marketplace":
                if not user:
                    return self.send_json(401, {"error": "Sign in with your @nitkkr.ac.in account to view marketplace."})
                rows = conn.execute(
                    'SELECT id, title, category, price, condition, seller, hostel, contact, emoji, status, approved, posted_at AS "postedAt", description, image_data AS "imageData" FROM marketplace WHERE approved = 1 ORDER BY created_at DESC'
                ).fetchall()
                items = [{**dict(r), "approved": bool(r["approved"])} for r in rows]
                return self.send_json(200, {"items": items})

            if path == "/api/community":
                if not user:
                    return self.send_json(401, {"error": "Sign in with your @nitkkr.ac.in account to view community."})
                rows = conn.execute(
                    'SELECT id, type, author, author_meta AS "authorMeta", time, title, body, likes, poll_json, comments_json FROM community_posts ORDER BY created_at DESC'
                ).fetchall()
                liked_ids = set()
                voted_map = {}
                if user:
                    for r in conn.execute("SELECT post_id FROM post_likes WHERE user_id = ?", (user["id"],)):
                        liked_ids.add(r["post_id"])
                    for r in conn.execute("SELECT post_id, option_idx FROM poll_votes WHERE user_id = ?", (user["id"],)):
                        voted_map[r["post_id"]] = r["option_idx"]

                posts = []
                for r in rows:
                    poll = json.loads(r["poll_json"]) if r["poll_json"] else None
                    if poll is not None:
                        poll["votedIndex"] = voted_map.get(r["id"], None)
                    posts.append(
                        {
                            "id": r["id"],
                            "type": r["type"],
                            "author": r["author"],
                            "authorMeta": r["authorMeta"],
                            "time": r["time"],
                            "title": r["title"],
                            "body": r["body"],
                            "likes": r["likes"],
                            "liked": r["id"] in liked_ids,
                            "poll": poll,
                            "comments": json.loads(r["comments_json"]),
                        }
                    )
                return self.send_json(200, {"posts": posts})

            if path == "/api/college-info":
                return self.send_json(200, COLLEGE_INFO)

            if path == "/api/admin/overview":
                if not user or user["role"] != "admin":
                    return self.send_json(403, {"error": "Admin authentication required."})
                notices = [
                    {**dict(r), "pinned": bool(r["pinned"])}
                    for r in conn.execute(
                        'SELECT id, title, category, priority, pinned, issuer, ref_no AS "refNo", date, summary, body, attachment_name AS "attachmentName", attachment_data AS "attachmentData" FROM notices ORDER BY pinned DESC, created_at DESC'
                    ).fetchall()
                ]
                marketplace = [
                    {**dict(r), "approved": bool(r["approved"])}
                    for r in conn.execute(
                        'SELECT id, title, category, price, condition, seller, hostel, contact, emoji, status, approved, posted_at AS "postedAt", description, image_data AS "imageData" FROM marketplace ORDER BY created_at DESC'
                    ).fetchall()
                ]
                community = [
                    {
                        "id": r["id"],
                        "type": r["type"],
                        "author": r["author"],
                        "authorMeta": r["authorMeta"],
                        "title": r["title"],
                        "likes": r["likes"],
                        "commentsCount": len(json.loads(r["comments_json"])),
                    }
                    for r in conn.execute(
                        'SELECT id, type, author, author_meta AS "authorMeta", title, likes, comments_json FROM community_posts ORDER BY created_at DESC'
                    ).fetchall()
                ]
                setting_row = conn.execute("SELECT value FROM settings WHERE key = 'autoApproveMarketplace'").fetchone()
                auto_approve = (setting_row["value"] == "true") if setting_row else False
                gc_row = conn.execute("SELECT value FROM settings WHERE key = 'googleClientId'").fetchone()
                google_cid = os.environ.get("GOOGLE_CLIENT_ID", "").strip() or (gc_row["value"] if gc_row else "") or DEFAULT_GOOGLE_CLIENT_ID
                return self.send_json(
                    200,
                    {
                        "notices": notices,
                        "marketplace": marketplace,
                        "community": community,
                        "settings": {"autoApproveMarketplace": auto_approve, "googleClientId": google_cid},
                    },
                )

            if path == "/api/admin/users":
                if not user or user["role"] != "admin":
                    return self.send_json(403, {"error": "Admin authentication required."})
                rows = conn.execute("SELECT * FROM users WHERE role = 'student' ORDER BY created_at DESC").fetchall()
                users_list = []
                for r in rows:
                    rd = dict(r)
                    prof, acad = default_user_records(rd)
                    users_list.append(
                        {
                            "id": rd["id"],
                            "name": rd["name"],
                            "email": rd["email"],
                            "roll_no": rd["roll_no"],
                            "branch": rd["branch"],
                            "hostel": rd["hostel"],
                            "role": rd["role"],
                            "profile": prof,
                            "academics": acad,
                        }
                    )
                return self.send_json(200, {"users": users_list})

            return self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        try:
            body = self.read_json_body()
        except Exception:
            return self.send_json(400, {"error": "Invalid JSON payload."})

        with get_conn() as conn:
            user, token = self.get_current_user(conn)

            if path == "/api/auth/register":
                name = str(body.get("name", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                password = str(body.get("password", ""))
                roll_no = str(body.get("roll_no", "")).strip()
                branch = str(body.get("branch", "CSE")).strip()
                hostel = str(body.get("hostel", "")).strip()

                if not name or not email or not password or not roll_no or not hostel:
                    return self.send_json(400, {"error": "All fields are required."})
                if not is_nitkkr_email(email):
                    return self.send_json(400, {"error": "Only @nitkkr.ac.in email addresses are allowed."})
                pw_err = validate_strong_password(password)
                if pw_err:
                    return self.send_json(400, {"error": pw_err})

                existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
                if existing:
                    return self.send_json(409, {"error": "An account with this @nitkkr.ac.in email already exists. Please sign in."})

                uid = "u-" + secrets.token_hex(6)
                now = int(time.time())
                conn.execute(
                    """
                    INSERT INTO users (id, name, email, roll_no, branch, hostel, password_hash, role, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'student', ?)
                    """,
                    (uid, name, email, roll_no, branch, hostel, hash_password(password), now),
                )
                sess_token = secrets.token_urlsafe(32)
                conn.execute(
                    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                    (sess_token, uid, now + SESSION_TTL_SECONDS),
                )
                user_obj = {
                    "id": uid,
                    "name": name,
                    "email": email,
                    "roll_no": roll_no,
                    "branch": branch,
                    "hostel": hostel,
                    "role": "student",
                }
                cookie = f"campus_session={sess_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
                return self.send_json(201, {"user": user_obj, "token": sess_token}, cookies=[cookie])

            if path == "/api/auth/login":
                email = str(body.get("email", "")).strip().lower()
                password = str(body.get("password", ""))
                require_admin = bool(body.get("requireAdmin", False))

                if not is_nitkkr_email(email):
                    return self.send_json(400, {"error": "Only @nitkkr.ac.in email addresses are allowed."})

                row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
                if not row:
                    return self.send_json(401, {"error": "Account not found. Please create an account first."})
                if not verify_password(password, row["password_hash"]):
                    return self.send_json(401, {"error": "Incorrect password."})
                if require_admin and row["role"] != "admin":
                    return self.send_json(403, {"error": "This account does not have Admin privileges."})

                sess_token = secrets.token_urlsafe(32)
                conn.execute(
                    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                    (sess_token, row["id"], int(time.time()) + SESSION_TTL_SECONDS),
                )
                user_obj = {
                    "id": row["id"],
                    "name": row["name"],
                    "email": row["email"],
                    "roll_no": row["roll_no"],
                    "branch": row["branch"],
                    "hostel": row["hostel"],
                    "role": row["role"],
                }
                cookie = f"campus_session={sess_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
                return self.send_json(200, {"user": user_obj, "token": sess_token}, cookies=[cookie])

            if path == "/api/auth/google":
                id_token = str(body.get("credential", "")).strip()
                if not id_token:
                    return self.send_json(400, {"error": "Missing Google credential."})
                try:
                    verify_url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(id_token)}"
                    with urllib.request.urlopen(verify_url, timeout=10) as resp:
                        info = json.loads(resp.read().decode("utf-8"))
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode("utf-8", errors="ignore")
                    return self.send_json(401, {"error": f"Google token rejected ({e.code}): {err_body}"})
                except Exception as e:
                    return self.send_json(401, {"error": f"Could not verify Google token: {e}"})

                gc_row = conn.execute("SELECT value FROM settings WHERE key = 'googleClientId'").fetchone()
                expected_cid = os.environ.get("GOOGLE_CLIENT_ID", "").strip() or (gc_row["value"] if gc_row else "") or DEFAULT_GOOGLE_CLIENT_ID
                if expected_cid and info.get("aud") != expected_cid:
                    return self.send_json(401, {"error": "Google token audience mismatch."})

                email = str(info.get("email", "")).strip().lower()
                if info.get("email_verified") not in (True, "true"):
                    return self.send_json(401, {"error": "Google email is not verified."})
                if not is_nitkkr_email(email):
                    return self.send_json(403, {"error": "Access denied: only @nitkkr.ac.in Google accounts are permitted."})

                row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
                now = int(time.time())
                if not row:
                    uid = "u-" + secrets.token_hex(6)
                    name = str(info.get("name") or email.split("@")[0]).strip()
                    roll_no = email.split("@")[0].upper()
                    conn.execute(
                        """
                        INSERT INTO users (id, name, email, roll_no, branch, hostel, password_hash, role, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 'student', ?)
                        """,
                        (uid, name, email, roll_no, "NIT KKR", "Campus", hash_password(secrets.token_urlsafe(16)), now),
                    )
                    user_obj = {
                        "id": uid,
                        "name": name,
                        "email": email,
                        "roll_no": roll_no,
                        "branch": "NIT KKR",
                        "hostel": "Campus",
                        "role": "student",
                    }
                else:
                    user_obj = {
                        "id": row["id"],
                        "name": row["name"],
                        "email": row["email"],
                        "roll_no": row["roll_no"],
                        "branch": row["branch"],
                        "hostel": row["hostel"],
                        "role": row["role"],
                    }

                sess_token = secrets.token_urlsafe(32)
                conn.execute(
                    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                    (sess_token, user_obj["id"], now + SESSION_TTL_SECONDS),
                )
                cookie = f"campus_session={sess_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
                return self.send_json(200, {"user": user_obj, "token": sess_token}, cookies=[cookie])

            if path == "/api/auth/logout":
                if token:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                cookie = "campus_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
                return self.send_json(200, {"ok": True}, cookies=[cookie])

            # Authenticated student actions
            if path == "/api/marketplace":
                if not user:
                    return self.send_json(401, {"error": "Please sign in with your @nitkkr.ac.in account to list items."})
                title = str(body.get("title", "")).strip()
                category = str(body.get("category", "Cycles")).strip()
                price = int(body.get("price", 0))
                condition = str(body.get("condition", "Good")).strip()
                hostel = str(body.get("hostel", user["hostel"])).strip()
                contact = str(body.get("contact", "")).strip()
                description = str(body.get("description", "")).strip()
                image_data = body.get("imageData") or None
                if not image_data:
                    return self.send_json(400, {"error": "Item photo is required."})
                image_data = str(image_data).strip()
                if len(image_data) > 2_000_000:
                    return self.send_json(400, {"error": "Image is too large (max ~1.5 MB)."})
                if not title or not contact or not description:
                    return self.send_json(400, {"error": "Title, contact, and description are required."})
                emoji_map = {
                    "Cycles": "🚲",
                    "Books & Notes": "📚",
                    "Electronics": "💻",
                    "Hostel Essentials": "🛋️",
                    "Lab Gear": "📐",
                }
                setting_row = conn.execute("SELECT value FROM settings WHERE key = 'autoApproveMarketplace'").fetchone()
                auto_approve = 1 if (setting_row and setting_row["value"] == "true") or user["role"] == "admin" else 0
                item_id = "m-" + secrets.token_hex(4)
                conn.execute(
                    """
                    INSERT INTO marketplace (id, title, category, price, condition, seller, seller_id, hostel, contact, emoji, status, approved, posted_at, description, image_data, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?, 'Just now', ?, ?, ?)
                    """,
                    (
                        item_id,
                        title,
                        category,
                        price,
                        condition,
                        user["name"],
                        user["id"],
                        hostel,
                        contact,
                        emoji_map.get(category, "📦"),
                        auto_approve,
                        description,
                        image_data,
                        int(time.time()),
                    ),
                )
                return self.send_json(201, {"id": item_id, "approved": bool(auto_approve)})

            if path == "/api/community":
                if not user:
                    return self.send_json(401, {"error": "Please sign in with your @nitkkr.ac.in account to post."})
                ptype = str(body.get("type", "Discussion")).strip()
                title = str(body.get("title", "")).strip()
                text = str(body.get("body", "")).strip()
                if not title or not text:
                    return self.send_json(400, {"error": "Title and details are required."})
                post_id = "c-" + secrets.token_hex(4)
                author_meta = f"{user['branch']} · {user['hostel']}"
                conn.execute(
                    """
                    INSERT INTO community_posts (id, type, author, author_id, author_meta, time, title, body, likes, poll_json, comments_json, created_at)
                    VALUES (?, ?, ?, ?, ?, 'Just now', ?, ?, 1, NULL, '[]', ?)
                    """,
                    (post_id, ptype, user["name"], user["id"], author_meta, title, text, int(time.time())),
                )
                conn.execute("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?) ON CONFLICT (post_id, user_id) DO NOTHING", (post_id, user["id"]))
                broadcast_event("community", {"title": title, "author": user["name"], "tab": "community"})
                return self.send_json(201, {"id": post_id})

            if path.startswith("/api/community/") and path.endswith("/like"):
                if not user:
                    return self.send_json(401, {"error": "Please sign in with your @nitkkr.ac.in account."})
                post_id = path.split("/")[3]
                row = conn.execute("SELECT likes FROM community_posts WHERE id = ?", (post_id,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "Post not found"})
                liked = conn.execute("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?", (post_id, user["id"])).fetchone()
                if liked:
                    conn.execute("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", (post_id, user["id"]))
                    conn.execute("UPDATE community_posts SET likes = CASE WHEN likes > 0 THEN likes - 1 ELSE 0 END WHERE id = ?", (post_id,))
                else:
                    conn.execute("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)", (post_id, user["id"]))
                    conn.execute("UPDATE community_posts SET likes = likes + 1 WHERE id = ?", (post_id,))
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/community/") and path.endswith("/comment"):
                if not user:
                    return self.send_json(401, {"error": "Please sign in with your @nitkkr.ac.in account to comment."})
                post_id = path.split("/")[3]
                text = str(body.get("text", "")).strip()
                if not text:
                    return self.send_json(400, {"error": "Comment cannot be empty."})
                row = conn.execute("SELECT comments_json FROM community_posts WHERE id = ?", (post_id,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "Post not found"})
                comments = json.loads(row["comments_json"])
                comments.append({"author": f"{user['name']} ({user['branch']})", "text": text})
                conn.execute("UPDATE community_posts SET comments_json = ? WHERE id = ?", (json.dumps(comments), post_id))
                broadcast_event("comment", {"title": f"New comment by {user['name']}", "postId": post_id, "tab": "community"})
                return self.send_json(200, {"comments": comments})

            if path.startswith("/api/community/") and path.endswith("/vote"):
                if not user:
                    return self.send_json(401, {"error": "Please sign in with your @nitkkr.ac.in account to vote."})
                post_id = path.split("/")[3]
                idx = int(body.get("optionIdx", -1))
                row = conn.execute("SELECT poll_json FROM community_posts WHERE id = ?", (post_id,)).fetchone()
                if not row or not row["poll_json"]:
                    return self.send_json(404, {"error": "Poll not found"})
                poll = json.loads(row["poll_json"])
                if idx < 0 or idx >= len(poll["options"]):
                    return self.send_json(400, {"error": "Invalid option"})
                prev = conn.execute("SELECT option_idx FROM poll_votes WHERE post_id = ? AND user_id = ?", (post_id, user["id"])).fetchone()
                if prev:
                    poll["options"][prev["option_idx"]]["votes"] = max(0, poll["options"][prev["option_idx"]]["votes"] - 1)
                    conn.execute("UPDATE poll_votes SET option_idx = ? WHERE post_id = ? AND user_id = ?", (idx, post_id, user["id"]))
                else:
                    conn.execute("INSERT INTO poll_votes (post_id, user_id, option_idx) VALUES (?, ?, ?)", (post_id, user["id"], idx))
                poll["options"][idx]["votes"] += 1
                conn.execute("UPDATE community_posts SET poll_json = ? WHERE id = ?", (json.dumps(poll), post_id))
                return self.send_json(200, {"ok": True})

            # Admin-only endpoints
            if path == "/api/notices/ai-extract":
                if not user or user["role"] != "admin":
                    return self.send_json(403, {"error": "Admin authentication required."})
                raw_text = str(body.get("text", ""))
                filename = str(body.get("filename", ""))
                attachment_data = body.get("attachmentData") or None
                extracted = ai_extract_notice(raw_text, filename, attachment_data)
                return self.send_json(200, extracted)

            if path == "/api/notices":
                if not user or user["role"] != "admin":
                    return self.send_json(403, {"error": "Admin authentication required."})
                nid = "n-" + secrets.token_hex(4)
                attachment_name = body.get("attachmentName") or None
                attachment_data = body.get("attachmentData") or None
                if attachment_data and len(str(attachment_data)) > 4_000_000:
                    return self.send_json(400, {"error": "Attachment too large (max ~3 MB)."})
                conn.execute(
                    """
                    INSERT INTO notices (id, title, category, priority, pinned, issuer, ref_no, date, summary, body, attachment_name, attachment_data, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        nid,
                        str(body.get("title", "")).strip(),
                        str(body.get("category", "Academic")).strip(),
                        str(body.get("priority", "Info")).strip(),
                        1 if body.get("pinned") else 0,
                        str(body.get("issuer", "Dean (Academic)")).strip(),
                        str(body.get("refNo", "NITKKR/2026/NEW")).strip(),
                        time.strftime("%d %b %Y"),
                        str(body.get("summary", "")).strip(),
                        str(body.get("body", "")).strip(),
                        attachment_name,
                        attachment_data,
                        int(time.time()),
                    ),
                )
                broadcast_event(
                    "notice",
                    {
                        "title": str(body.get("title", "")).strip(),
                        "category": str(body.get("category", "Academic")).strip(),
                        "priority": str(body.get("priority", "Info")).strip(),
                        "tab": "notices",
                    },
                )
                return self.send_json(201, {"id": nid})

            if path == "/api/admin/reset":
                if not user or user["role"] != "admin":
                    return self.send_json(403, {"error": "Admin authentication required."})
                seed_demo_content(conn)
                return self.send_json(200, {"ok": True})

            return self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        path = urllib.parse.urlparse(self.path).path
        body = self.read_json_body()
        with get_conn() as conn:
            user, _ = self.get_current_user(conn)
            if not user or user["role"] != "admin":
                return self.send_json(403, {"error": "Admin authentication required."})

            if path.startswith("/api/admin/users/"):
                uid = path.split("/")[4]
                row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "User not found."})
                name = str(body.get("name", row["name"])).strip()
                roll_no = str(body.get("roll_no", row["roll_no"])).strip()
                branch = str(body.get("branch", row["branch"])).strip()
                hostel = str(body.get("hostel", row["hostel"])).strip()
                profile = body.get("profile")
                academics = body.get("academics")
                conn.execute(
                    """
                    UPDATE users
                    SET name = ?, roll_no = ?, branch = ?, hostel = ?,
                        profile_json = COALESCE(?, profile_json),
                        academics_json = COALESCE(?, academics_json)
                    WHERE id = ?
                    """,
                    (
                        name,
                        roll_no,
                        branch,
                        hostel,
                        json.dumps(profile) if profile is not None else None,
                        json.dumps(academics) if academics is not None else None,
                        uid,
                    ),
                )
                broadcast_event("profile", {"userId": uid, "title": "Academic profile & grades updated by Admin", "tab": "profile"})
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/notices/"):
                nid = path.split("/")[3]
                if "pinned" in body:
                    conn.execute("UPDATE notices SET pinned = ? WHERE id = ?", (1 if body["pinned"] else 0, nid))
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/marketplace/"):
                mid = path.split("/")[3]
                if "approved" in body:
                    conn.execute("UPDATE marketplace SET approved = ? WHERE id = ?", (1 if body["approved"] else 0, mid))
                    if body["approved"]:
                        broadcast_event("marketplace", {"title": "New item approved on Marketplace", "tab": "marketplace"})
                return self.send_json(200, {"ok": True})

            if path == "/api/settings":
                if "autoApproveMarketplace" in body:
                    val = "true" if body["autoApproveMarketplace"] else "false"
                    conn.execute("INSERT INTO settings (key, value) VALUES ('autoApproveMarketplace', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", (val,))
                if "googleClientId" in body:
                    conn.execute("INSERT INTO settings (key, value) VALUES ('googleClientId', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", (str(body["googleClientId"]).strip(),))
                return self.send_json(200, {"ok": True})

            return self.send_json(404, {"error": "Not found"})

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        with get_conn() as conn:
            user, _ = self.get_current_user(conn)
            if not user or user["role"] != "admin":
                return self.send_json(403, {"error": "Admin authentication required."})

            if path.startswith("/api/admin/users/"):
                uid = path.split("/")[4]
                row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                if not row:
                    return self.send_json(404, {"error": "User not found."})
                name = str(body.get("name", row["name"])).strip()
                roll_no = str(body.get("roll_no", row["roll_no"])).strip()
                branch = str(body.get("branch", row["branch"])).strip()
                hostel = str(body.get("hostel", row["hostel"])).strip()
                profile = body.get("profile")
                academics = body.get("academics")
                conn.execute(
                    """
                    UPDATE users
                    SET name = ?, roll_no = ?, branch = ?, hostel = ?,
                        profile_json = COALESCE(?, profile_json),
                        academics_json = COALESCE(?, academics_json)
                    WHERE id = ?
                    """,
                    (
                        name,
                        roll_no,
                        branch,
                        hostel,
                        json.dumps(profile) if profile is not None else None,
                        json.dumps(academics) if academics is not None else None,
                        uid,
                    ),
                )
                broadcast_event("profile", {"userId": uid, "title": "Academic profile & grades updated by Admin", "tab": "profile"})
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/notices/"):
                nid = path.split("/")[3]
                conn.execute("DELETE FROM notices WHERE id = ?", (nid,))
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/marketplace/"):
                mid = path.split("/")[3]
                conn.execute("DELETE FROM marketplace WHERE id = ?", (mid,))
                return self.send_json(200, {"ok": True})

            if path.startswith("/api/community/"):
                cid = path.split("/")[3]
                conn.execute("DELETE FROM community_posts WHERE id = ?", (cid,))
                return self.send_json(200, {"ok": True})

            return self.send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    init_db()
    server = http.server.ThreadingHTTPServer((HOST, PORT), CampusOneHandler)
    print(f"Campus One NIT KKR server running at http://{HOST}:{PORT}")
    server.serve_forever()
