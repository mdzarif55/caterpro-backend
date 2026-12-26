let app;
let connectDatabase;
let initialized = false;

module.exports = async function handler(req, res) {
  try {
    if (!app) {
      connectDatabase = require("../dist/config/database.js").connectDatabase;
      app = require("../dist/server.js").default;
    }
    if (!initialized) {
      await connectDatabase();
      initialized = true;
    }
    return app(req, res);
  } catch (err) {
    console.error("Vercel startup error:", err);
    res.status(500).json({
      success: false,
      error: {
        code: "SERVER_INIT_ERROR",
        name: err && err.name ? err.name : "Error",
        message: err && err.message ? err.message : String(err),
        stack: err && err.stack ? String(err.stack).split("\n").slice(0, 6) : [],
      },
    });
  }
};
