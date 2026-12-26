const { connectDatabase } = require("../dist/config/database.js");
const app = require("../dist/server.js").default;

let initialized = false;

module.exports = async function handler(req, res) {
  try {
    if (!initialized) {
      await connectDatabase();
      initialized = true;
    }
    return app(req, res);
  } catch (err) {
    console.error("Vercel handler error:", err);
    res.status(500).json({
      success: false,
      error: {
        code: "SERVER_INIT_ERROR",
        message: err && err.message ? err.message : String(err),
      },
    });
  }
};
