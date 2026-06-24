const express = require("express");
const router = express.Router();
const pool = require("../db");

// ✅ GET - Dashboard statistics
router.get("/admin/stats", async (req, res) => {
  try {
    const productCount = await pool.query(
      "SELECT COUNT(*) FROM products"
    );

    const totalSales = await pool.query(
      "SELECT COALESCE(SUM(total_amount),0) FROM transactions"
    );

    const transactionCount = await pool.query(
      "SELECT COUNT(*) FROM transactions"
    );

    res.json({
      totalProducts: productCount.rows[0].count,
      totalSales: totalSales.rows[0].coalesce,
      totalTransactions: transactionCount.rows[0].count
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ GET - All products (with GST info)
router.get("/admin/products", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM products ORDER BY id");
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ POST - Add product (with GST + HSN code)
router.post("/admin/products", async (req, res) => {
  try {
    const { name, price, image, stock, category, gst_percent, hsn_code, is_bonus_eligible } = req.body;

    const result = await pool.query(
      `INSERT INTO products 
        (name, price, image, stock, category, gst_percent, hsn_code, is_bonus_eligible)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        name,
        price,
        image || null,
        stock || 0,
        category || null,
        gst_percent || 0,       // Admin sets dynamically — default 0
        hsn_code || null,
        is_bonus_eligible || false
      ]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ PUT - Update product GST percent and HSN code dynamically
// This is the key endpoint from the meeting — admin sets GST % per product
router.put("/admin/products/:id/gst", async (req, res) => {
  try {
    const { gst_percent, hsn_code } = req.body;
    const { id } = req.params;

    const result = await pool.query(
      `UPDATE products
       SET gst_percent = $1, hsn_code = $2
       WHERE id = $3
       RETURNING *`,
      [gst_percent, hsn_code || null, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({
      message: "GST updated successfully",
      product: result.rows[0]
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ PUT - Update full product details
router.put("/admin/products/:id", async (req, res) => {
  try {
    const { name, price, stock, category, gst_percent, hsn_code, is_bonus_eligible } = req.body;
    const { id } = req.params;

    const result = await pool.query(
      `UPDATE products
       SET name = $1, price = $2, stock = $3, category = $4,
           gst_percent = $5, hsn_code = $6, is_bonus_eligible = $7
       WHERE id = $8
       RETURNING *`,
      [name, price, stock, category, gst_percent, hsn_code, is_bonus_eligible, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ DELETE - Remove product
router.delete("/admin/products/:id", async (req, res) => {
  try {
    await pool.query("DELETE FROM products WHERE id = $1", [req.params.id]);
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ GET - Low sales products (for dashboard analytics + offer suggestions)
router.get("/admin/low-sales", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        p.id,
        p.name,
        p.stock,
        p.gst_percent,
        p.hsn_code,
        COALESCE(SUM(t.quantity), 0) AS total_sales
      FROM products p
      LEFT JOIN transactions t ON t.product_id = p.id
      GROUP BY p.id, p.name, p.stock, p.gst_percent, p.hsn_code
      HAVING COALESCE(SUM(t.quantity), 0) < 5
      ORDER BY total_sales ASC
      LIMIT 10
    `);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ GET - GST summary report for admin
router.get("/admin/gst-report", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        DATE(created_at)        AS date,
        COUNT(*)                AS total_transactions,
        SUM(base_amount)        AS total_base,
        SUM(cgst_amount)        AS total_cgst,
        SUM(sgst_amount)        AS total_sgst,
        SUM(gst_amount)         AS total_gst,
        SUM(total_amount)       AS total_revenue
      FROM transactions
      WHERE status = 'SUCCESS'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
