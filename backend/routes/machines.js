const express = require("express");
const router = express.Router();
const pool = require("../db");

// GET all machines
router.get("/", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM machines");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single machine
router.get("/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM machines WHERE id = $1",
      [req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET products by machine
router.get("/:id/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products WHERE machine_id = $1",
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post("/:id/heartbeat", async (req, res) => {
  try {

    await pool.query(
      "UPDATE machines SET last_seen = NOW(), status = 'online' WHERE id = $1",
      [req.params.id]
    );

    res.json({ message: "Heartbeat received" });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;