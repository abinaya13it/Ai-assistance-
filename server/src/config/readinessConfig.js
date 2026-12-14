const DEFAULT_SCORING_RULES = {
  weights: {
    resume: 0.25,
    interview: 0.5,
    skillAssessment: 0.25,
  },
  thresholds: {
    placementReadyMin: 75,
    highPotentialMin: 55,
    minInterviewsForReady: 1,
    highPotentialTrendBonus: 5,
  },
};

const CANDIDATE_TRACKS = ["fresher", "internship", "experienced"];

const TRACK_LABELS = {
  fresher: "Fresher",
  internship: "Internship Seeker",
  experienced: "Experienced Candidate",
};

const INDUSTRY_SKILLS_BY_DOMAIN = {
  "JavaScript/Node.js": [
    "JavaScript (ES6+)",
    "Node.js",
    "Express.js",
    "REST APIs",
    "Async/Await & Event Loop",
    "MongoDB / SQL",
    "Unit Testing (Jest)",
    "Git & CI/CD",
  ],
  React: [
    "React Hooks",
    "TypeScript",
    "State Management",
    "Next.js",
    "Performance Optimization",
    "Testing Library / Jest",
    "REST / GraphQL Integration",
    "Accessibility & Responsive UI",
  ],
  Python: [
    "Python OOP & Data Structures",
    "FastAPI / Django",
    "SQL & ORM",
    "Async Python",
    "Pytest",
    "Docker",
    "REST APIs",
    "Git",
  ],
  "Data Science": [
    "Python",
    "Pandas & NumPy",
    "Scikit-Learn",
    "SQL",
    "Statistics & Probability",
    "Data Visualization",
    "Model Evaluation",
    "Feature Engineering",
  ],
  DevOps: [
    "Docker",
    "Kubernetes",
    "CI/CD (GitHub Actions / Jenkins)",
    "Linux & Shell Scripting",
    "AWS / Cloud Fundamentals",
    "Terraform / IaC",
    "Monitoring & Logging",
    "Networking & Security",
  ],
  "System Design": [
    "Load Balancing",
    "Caching (Redis)",
    "Database Sharding & Replication",
    "Message Queues",
    "API Gateway & Rate Limiting",
    "Microservices",
    "Observability",
    "CAP Theorem & Consistency",
  ],
  "Database Design": [
    "SQL Query Optimization",
    "Indexing Strategies",
    "Normalization & Schema Design",
    "Transactions & ACID",
    "NoSQL Modeling (MongoDB)",
    "Replication & Partitioning",
    "Backup & Recovery",
  ],
  General: [
    "Data Structures & Algorithms",
    "Object-Oriented Design",
    "Git & Version Control",
    "SQL & Databases",
    "REST APIs",
    "System Fundamentals",
    "Structured Communication",
    "Testing & Debugging",
  ],
};

module.exports = {
  DEFAULT_SCORING_RULES,
  CANDIDATE_TRACKS,
  TRACK_LABELS,
  INDUSTRY_SKILLS_BY_DOMAIN,
};
