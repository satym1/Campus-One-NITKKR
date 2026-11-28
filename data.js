const DEFAULT_DATA = {
  settings: {
    autoApproveMarketplace: false
  },
  notices: [
    {
      id: "n-101",
      title: "End-Semester Examination Schedule — Odd Semester 2026-27",
      category: "Exams",
      priority: "Urgent",
      pinned: true,
      issuer: "Controller of Examinations",
      refNo: "NITKKR/EXAM/2026/412",
      date: "28 Nov 2026",
      summary: "Final theory and practical examination datesheet for B.Tech, M.Tech, MCA, and MBA programmes has been released.",
      body: "All regular and reappear students are informed that the End-Semester Theory Examinations for Odd Semester 2026-27 will commence from 07 December 2026 in two shifts (09:30 AM – 12:30 PM and 02:00 PM – 05:00 PM) across LHC and Golden Jubilee Blocks.\n\nStudents must carry their valid Institute ID Card and Admit Card downloaded from the Samarth/ERP portal. Electronic gadgets and smartwatches are strictly prohibited inside examination halls."
    },
    {
      id: "n-102",
      title: "Campus Placement Drive: Google & Microsoft Summer Internships 2027",
      category: "Placements",
      priority: "Important",
      pinned: true,
      issuer: "Training & Placement Cell",
      refNo: "NITKKR/TNP/2026/189",
      date: "27 Nov 2026",
      summary: "Pre-placement talks and online coding assessments for pre-final year CSE, IT, and ECE students.",
      body: "The Training & Placement Cell is pleased to announce the upcoming internship hiring drive for B.Tech 3rd Year (2024 batch) and M.Tech 1st Year students.\n\n• Registration Deadline: 30 Nov 2026, 11:59 PM on T&P Portal\n• Eligibility: CGPA >= 7.5 with zero active backlogs\n• Venue for PPT: Senate Hall, Golden Jubilee Building\n\nEnsure your verified resume is uploaded before the deadline."
    },
    {
      id: "n-103",
      title: "Winter Vacation Hostel & Mess Rebate Guidelines",
      category: "Hostel",
      priority: "Important",
      pinned: false,
      issuer: "Chief Warden Office",
      refNo: "NITKKR/CW/2026/094",
      date: "25 Nov 2026",
      summary: "Procedure to apply for mess rebate and winter stay permission across Boys & Girls Bhawans.",
      body: "Students leaving campus for the winter break (20 Dec 2026 – 04 Jan 2027) must submit the Mess Rebate form to their respective Hostel Caretaker at least 48 hours prior to departure.\n\nStudents staying back for academic projects or GATE/placement preparation must obtain written endorsement from their faculty supervisor and submit it to the Hostel Office."
    },
    {
      id: "n-104",
      title: "Odd Semester Course Registration & Fee Payment Window",
      category: "Academic",
      priority: "Info",
      pinned: false,
      issuer: "Dean (Academic)",
      refNo: "NITKKR/ACAD/2026/305",
      date: "22 Nov 2026",
      summary: "Dates for Even Semester 2026-27 pre-registration and SBI Collect fee submission.",
      body: "Pre-registration for Even Semester 2026-27 electives will open on the ERP portal from 02 Dec 2026. Students are advised to clear any library or hostel dues before initiating semester fee payment via SBI Collect."
    },
    {
      id: "n-105",
      title: "Techspardha '26 Core Team & Society Coordinator Applications",
      category: "Clubs & Events",
      priority: "Info",
      pinned: false,
      issuer: "Dean (Student Welfare) & Tech Societies",
      refNo: "NITKKR/DSW/2026/058",
      date: "20 Nov 2026",
      summary: "Open call for Technobyte, Microbus, Electroreck, Mechsoc, and Infrastructure coordinators.",
      body: "Applications are invited from 2nd and 3rd-year students interested in leading technical workshops, hackathons, and event operations for the upcoming annual technical fest. Interviews will be held in CCN Seminar Room."
    }
  ],
  marketplace: [
    {
      id: "m-201",
      title: "Hero Sprint 26T Gear Cycle (21-Speed)",
      category: "Cycles",
      price: 4200,
      condition: "Like New",
      seller: "Rohan Verma",
      hostel: "H-10 (Vishwakarma)",
      contact: "98765-43210",
      emoji: "🚲",
      status: "Available",
      approved: true,
      postedAt: "2 hrs ago",
      description: "Purchased in 1st year, rarely used after moving to H-10. Front disc brake, mudguards, and heavy-duty lock included."
    },
    {
      id: "m-202",
      title: "Casio fx-991CW Scientific Calculator",
      category: "Electronics",
      price: 850,
      condition: "Like New",
      seller: "Ananya Sharma",
      hostel: "Kalpana Chawla Bhawan",
      contact: "98123-11223",
      emoji: "🧮",
      status: "Available",
      approved: true,
      postedAt: "5 hrs ago",
      description: "Exam-approved non-programmable scientific calculator with original slide cover. Used for 2 semesters."
    },
    {
      id: "m-203",
      title: "B.Tech CSE 3rd/4th Sem Textbooks Bundle",
      category: "Books & Notes",
      price: 650,
      condition: "Good",
      seller: "Kartikeya Singh",
      hostel: "H-7 (Girish)",
      contact: "99887-76655",
      emoji: "📚",
      status: "Available",
      approved: true,
      postedAt: "1 day ago",
      description: "Includes CLRS (Algorithms), Galvin (Operating Systems), and Tanenbaum (CN) + handwritten Mid-Sem/End-Sem notes."
    },
    {
      id: "m-204",
      title: "Bajaj Room Heater + Kettle Combo",
      category: "Hostel Essentials",
      price: 1100,
      condition: "Good",
      seller: "Priya Nair",
      hostel: "Bhagirathi Bhawan",
      contact: "97654-32109",
      emoji: "☕",
      status: "Available",
      approved: true,
      postedAt: "2 days ago",
      description: "Both working smoothly. Ideal for Kurukshetra winter nights. Selling because graduating this semester."
    },
    {
      id: "m-205",
      title: "Engineering Drawing Mini-Drafter & Sheet Holder",
      category: "Lab Gear",
      price: 350,
      condition: "Good",
      seller: "Devansh Patel",
      hostel: "H-3 (Chakradhar)",
      contact: "98222-33445",
      emoji: "📐",
      status: "Available",
      approved: false,
      postedAt: "Just now",
      description: "Omega mini-drafter with waterproof A2 sheet container. Great for 1st-year ED lab."
    }
  ],
  community: [
    {
      id: "c-301",
      type: "Discussion",
      author: "Aarav Mehta",
      authorMeta: "ECE '27 · H-8",
      time: "1 hr ago",
      title: "Central Library extended hours during End-Sem week?",
      body: "Does anyone know if the Central Library reading room is staying open till 2:00 AM starting Monday, or is it 24x7 like last May?",
      likes: 24,
      liked: false,
      comments: [
        { author: "Sneha R. (CSE '26)", text: "Usually it switches to 24x7 reading hall access 5 days before the first exam." },
        { author: "Raghav T. (IT '27)", text: "Confirmed at the circulation desk today — 24x7 starts from 02 Dec!" }
      ]
    },
    {
      id: "c-302",
      type: "Lost & Found",
      author: "Meera Joshi",
      authorMeta: "IT '28 · Alaknanda Bhawan",
      time: "3 hrs ago",
      title: "Found: Boat Airdopes case near Nescafe / OAT stairs",
      body: "Found a black Boat Airdopes charging case on the steps opposite Nescafe around 1:15 PM today. Left it with the security guard at LHC main gate.",
      likes: 19,
      liked: false,
      comments: [
        { author: "Kabir S.", text: "Upvoting for visibility!" }
      ]
    },
    {
      id: "c-303",
      type: "Ride Share",
      author: "Harshvardhan Rao",
      authorMeta: "ME '26 · H-10",
      time: "6 hrs ago",
      title: "Cab share: NIT KKR Gate -> New Delhi / IGI Airport (08 Dec, 6 AM)",
      body: "Booking a Dzire from Kurukshetra campus main gate to IGI T3 on 08 Dec morning at 6:00 AM. 2 seats available, splitting fare equally.",
      likes: 11,
      liked: false,
      comments: []
    },
    {
      id: "c-304",
      type: "Poll",
      author: "Campus One Student Pulse",
      authorMeta: "NIT KKR Poll",
      time: "1 day ago",
      title: "Best evening chai & snacks spot on campus?",
      body: "Settling the semester-long debate across all hostels.",
      likes: 42,
      liked: false,
      poll: {
        votedIndex: null,
        options: [
          { label: "Nescafe (near OAT)", votes: 54 },
          { label: "NIT Market / Juice Corner", votes: 38 },
          { label: "Mother Dairy Booth", votes: 21 },
          { label: "Hostel Night Canteen", votes: 46 }
        ]
      },
      comments: [
        { author: "Vikram K.", text: "H-10 night canteen Maggi after 1 AM is unbeatable." }
      ]
    }
  ],
  collegeInfo: {
    stats: [
      { label: "Established", value: "1963" },
      { label: "Campus Area", value: "300 Acres" },
      { label: "Academic Depts", value: "13" },
      { label: "Hostel Bhawans", value: "15" }
    ],
    departments: [
      { name: "Computer Engineering (COE)", block: "GJ Block / CSE Dept" },
      { name: "Information Technology (IT)", block: "GJ Block / IT Wing" },
      { name: "Electronics & Comm. (ECE)", block: "ECE Block" },
      { name: "Electrical Engineering (EE)", block: "EE Block" },
      { name: "Mechanical Engineering (ME)", block: "ME Block & Workshops" },
      { name: "Civil Engineering (CE)", block: "CE Block" },
      { name: "Production & Industrial (PIE)", block: "PIE Wing" },
      { name: "AI & Machine Learning / Robotics", block: "New Academic Block" }
    ],
    hostels: [
      { name: "Boys Hostels (H-1 to H-11)", detail: "Abhimanyu, Bhishma, Chakradhar, Dronacharya, Eklavya, Fanishwar, Girish, Harihar, Indraprastha, Vishwakarma" },
      { name: "Kalpana Chawla Bhawan", detail: "Girls Hostel · Near Sports Complex" },
      { name: "Bhagirathi & Alaknanda Bhawans", detail: "Girls Hostels · Senior & PG Wings" },
      { name: "Cauvery Bhawan", detail: "Girls Hostel · Freshers & UG Wing" }
    ],
    contacts: [
      { role: "Campus Security Control Room (24x7)", value: "01744-233200" },
      { role: "Institute Health Centre / Ambulance", value: "01744-233250" },
      { role: "Dean (Academic) Office", value: "deanacad@nitkkr.ac.in" },
      { role: "Training & Placement Cell", value: "tnp@nitkkr.ac.in" },
      { role: "Chief Warden Office", value: "chiefwarden@nitkkr.ac.in" },
      { role: "Anti-Ragging Helpline", value: "1800-180-5522" }
    ],
    facilities: [
      "Golden Jubilee Administrative Building",
      "Central Library (1.5L+ Books & IEEE/ACM Access)",
      "Centre of Computing & Networking (CCN)",
      "Open Air Theatre (OAT) & Senate Hall",
      "Sports Complex, Swimming Pool & Stadium",
      "SBI & PNB Campus Branches + ATMs"
    ]
  }
};
