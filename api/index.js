const { connectDatabase } = require("../dist/config/database.js");
const app = require("../dist/server.js").default;

let initialized = false;

module.exports = async function handler(req, res) {
  if (!initialized) {
    await connectDatabase();
    initialized = true;
  }
  return app(req, res);
};
