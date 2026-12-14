const COMPANY_PROFILES = {
  Google: {
    id: "Google",
    name: "Google",
    type: "Product-Based",
    defaultDifficulty: "Hard",
    passingBar: 80,
    style:
      "Deep algorithmic thinking, edge-case rigor, scalability, and clean modular design.",
    questionPatterns: [
      "Algorithmic complexity trade-offs and optimal data structures",
      "Large-scale distributed systems and latency/throughput bottlenecks",
      "Deep-dive follow-ups probing edge cases and failure modes",
    ],
    evaluationCriteria: [
      "Correctness and optimal time/space complexity",
      "Clear articulation of trade-offs and edge cases",
      "Structured problem breakdown before jumping to implementation",
    ],
  },
  Amazon: {
    id: "Amazon",
    name: "Amazon",
    type: "Product-Based",
    defaultDifficulty: "Hard",
    passingBar: 78,
    style:
      "Customer-obsessed engineering, Leadership Principles behavioral probes, and scalable architecture.",
    questionPatterns: [
      "System design focusing on high availability and operational resilience",
      "Ownership, bias for action, and handling production trade-offs",
      "Scalable API and data-store design under heavy traffic",
    ],
    evaluationCriteria: [
      "Ownership mindset and measurable impact",
      "Fault tolerance, operational readiness, and scalability awareness",
      "Concrete STAR-format examples or well-justified technical decisions",
    ],
  },
  Microsoft: {
    id: "Microsoft",
    name: "Microsoft",
    type: "Product-Based",
    defaultDifficulty: "Medium",
    passingBar: 76,
    style:
      "Collaborative problem-solving, clean object-oriented design, and maintainable architecture.",
    questionPatterns: [
      "Clean API/class design and extensibility",
      "Practical debugging and concurrency/state handling",
      "Cross-team collaboration and incremental system evolution",
    ],
    evaluationCriteria: [
      "Code maintainability, clarity, and modularity",
      "Thoughtful handling of requirements and clarifying questions",
      "Balanced technical depth and collaborative communication",
    ],
  },
  TCS: {
    id: "TCS",
    name: "TCS",
    type: "Service-Based",
    defaultDifficulty: "Easy",
    passingBar: 65,
    style:
      "Core CS fundamentals, coding logic clarity, database basics, and client-ready communication.",
    questionPatterns: [
      "Core OOP, DBMS, OS, and networking fundamentals",
      "Straightforward coding logic and SQL queries",
      "Communication clarity, adaptability, and teamwork scenarios",
    ],
    evaluationCriteria: [
      "Solid grasp of core computer science fundamentals",
      "Clear, polite, and structured explanation",
      "Consistency and willingness to learn enterprise stacks",
    ],
  },
  Infosys: {
    id: "Infosys",
    name: "Infosys",
    type: "Service-Based",
    defaultDifficulty: "Easy",
    passingBar: 65,
    style:
      "Foundational programming concepts, database/web basics, analytical thinking, and HR fit.",
    questionPatterns: [
      "Programming basics, OOP principles, and debugging scenarios",
      "Relational database concepts and basic web architecture",
      "Project walkthrough and problem-solving approach",
    ],
    evaluationCriteria: [
      "Conceptual accuracy on foundational topics",
      "Logical step-by-step reasoning",
      "Clear communication about past projects and role expectations",
    ],
  },
  Startup: {
    id: "Startup",
    name: "Startup",
    type: "Startup",
    defaultDifficulty: "Medium",
    passingBar: 72,
    style:
      "Pragmatic full-stack problem-solving, shipping speed vs. quality trade-offs, and hands-on project ownership.",
    questionPatterns: [
      "End-to-end feature delivery and real-world project architecture",
      "Pragmatic debugging and rapid iteration under constraints",
      "Product-minded trade-offs across frontend, backend, and deployment",
    ],
    evaluationCriteria: [
      "Hands-on execution ability and ownership of past projects",
      "Pragmatic trade-offs between speed, reliability, and simplicity",
      "Adaptability across the stack",
    ],
  },
};

function getCompanyProfile(companyName) {
  if (!companyName) return null;
  const key = Object.keys(COMPANY_PROFILES).find(
    (k) => k.toLowerCase() === String(companyName).trim().toLowerCase(),
  );
  return key ? COMPANY_PROFILES[key] : null;
}

module.exports = {
  COMPANY_PROFILES,
  getCompanyProfile,
};
