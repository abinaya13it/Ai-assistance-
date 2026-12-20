require("dotenv").config();

const { assertSecurityEnv } = require("./utils/security.js");
assertSecurityEnv();

const connectDB = require("./config/db.js");
const app = require("./app.js");
const { startArenaCron } = require("./services/arenaService.js");
const { ensureSeededCompanyProfiles } = require("./controllers/interviewcontroller.js");

const PORT = process.env.PORT || 5000;

async function boot() {
  await connectDB();
  await ensureSeededCompanyProfiles().catch((err) =>
    console.error("CompanyProfile seed warning:", err.message),
  );
  if (process.env.NODE_ENV !== "test") {
    startArenaCron();
  }
  app.listen(PORT, "0.0.0.0", () =>
  console.log(`Server running on port ${PORT}`),
);
}

boot();
