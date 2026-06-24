const express = require("express");
const router = express.Router();
const pool = require("../db");
// Fetch GST from DB



/* ============================= */
/* 📦 GET ALL PRODUCTS */
/* ============================= */
router.get("/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY id"
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch products" });
  }
});

/* ============================= */
/* 💳 PAYMENT (Cart + Single) */
/* ============================= */
router.post("/pay", async (req, res) => {
  const { cartItems, productId, quantity, paymentMethod, userId } = req.body;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    let totalAmount = 0;
    let transactionId;

    /* ===================== */
    /* 🛒 CART PAYMENT */
    /* ===================== */
    if (cartItems && cartItems.length > 0) {

      for (let item of cartItems) {

        const productResult = await client.query(
          "SELECT * FROM products WHERE id = $1 FOR UPDATE",
          [item.id]
        );

        if (productResult.rows.length === 0) {
          throw new Error("Product not found");
        }

        const product = productResult.rows[0];

        if (product.stock < item.quantity) {
          throw new Error("Not enough stock");
        }

        totalAmount += product.price * item.quantity;
      }

      const transactionResult = await client.query(
        `INSERT INTO transactions (total_amount, payment_method, status)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [totalAmount, paymentMethod, "SUCCESS"]
      );

      transactionId = transactionResult.rows[0].id;

      for (let item of cartItems) {

        const productResult = await client.query(
          "SELECT * FROM products WHERE id = $1",
          [item.id]
        );

        const product = productResult.rows[0];

        await client.query(
          `INSERT INTO transaction_items
           (transaction_id, product_id, quantity, price)
           VALUES ($1, $2, $3, $4)`,
          [transactionId, item.id, item.quantity, product.price]
        );

        await client.query(
          "UPDATE products SET stock = stock - $1 WHERE id = $2",
          [item.quantity, item.id]
        );
      }
    }

    /* ===================== */
    /* 🛍 SINGLE PRODUCT */
    /* ===================== */
    else {

      const productResult = await client.query(
        "SELECT * FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );

      if (productResult.rows.length === 0) {
        throw new Error("Product not found");
      }

      const product = productResult.rows[0];

      if (product.stock < quantity) {
        throw new Error("Not enough stock");
      }

      totalAmount = product.price * quantity;

      const transactionResult = await client.query(
        `INSERT INTO transactions (total_amount, payment_method, status)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [totalAmount, paymentMethod, "SUCCESS"]
      );

      transactionId = transactionResult.rows[0].id;

      await client.query(
        `INSERT INTO transaction_items
         (transaction_id, product_id, quantity, price)
         VALUES ($1, $2, $3, $4)`,
        [transactionId, productId, quantity, product.price]
      );

      await client.query(
        "UPDATE products SET stock = stock - $1 WHERE id = $2",
        [quantity, productId]
      );
    }

    await client.query("COMMIT");
    // Update user's total spending
if (userId) {
  await client.query(
    `UPDATE users
     SET total_spent = total_spent + $1
     WHERE id = $2`,
    [totalAmount, userId]
  );
}

    res.json({
      status: "SUCCESS",
      message: "Payment successful"
    });

  } catch (error) {

    await client.query("ROLLBACK");

    res.json({
      status: "FAILED",
      message: error.message
    });

  } finally {
    client.release();
  }
});

/* ============================= */
/* 📄 GET TRANSACTIONS */
/* ============================= */
router.get("/transactions", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        t.id,
        t.total_amount,
        t.payment_method,
        t.status,
        t.created_at
      FROM transactions t
      ORDER BY t.created_at DESC
    `);

    res.json(result.rows);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch transactions" });
  }
});

/* ============================= */
/* 📊 ADMIN DASHBOARD */
/* ============================= */
router.get("/dashboard", async (req, res) => {
  try {
    const revenue = await pool.query(
      "SELECT COALESCE(SUM(total_amount),0) AS total FROM transactions WHERE status = 'SUCCESS'"
    );

    const transactionCount = await pool.query(
      "SELECT COUNT(*) FROM transactions"
    );

    const productCount = await pool.query(
      "SELECT COUNT(*) FROM products"
    );

    const lowStock = await pool.query(
      "SELECT * FROM products WHERE stock < 5"
    );

    res.json({
      totalRevenue: revenue.rows[0].total,
      totalTransactions: transactionCount.rows[0].count,
      totalProducts: productCount.rows[0].count,
      lowStockProducts: lowStock.rows
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Dashboard error" });
  }
});
/* ============================= */
/* 🎁 USER LOYALTY CHECK */
/* ============================= */
router.get("/user/:id/loyalty", async (req, res) => {
  const userId = req.params.id;

  try {
    const result = await pool.query(
      "SELECT total_spent FROM users WHERE id = $1",
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json({ message: "User not found" });
    }

    const totalSpent = result.rows[0].total_spent;
    const discount = totalSpent > 2000 ? 10 : 0;

    res.json({
      totalSpent,
      discount
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error checking loyalty" });
  }
});
/* ============================= */
/* ➕ ADD NEW PRODUCT (Admin)   */
/* ============================= */
router.post("/products", async (req, res) => {
  const { name, price, stock, imageUrl } = req.body;

  if (!name || !price || !stock) {
    return res.status(400).json({ error: "Name, price, and stock are required" });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (name, price, stock, image_url)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name, price, stock, imageUrl || null]
    );

    res.json({ message: "Product added successfully", product: result.rows[0] });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to add product" });
  }
});

/* ============================= */
/* 🗑 DELETE PRODUCT (Admin)    */
/* ============================= */
router.delete("/products/:id", async (req, res) => {
  const { id } = req.params;

  try {
    await pool.query("DELETE FROM products WHERE id = $1", [id]);
    res.json({ message: "Product deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete product" });
  }
});

module.exports = router;

/* ============================= */
/* 📦 GET SOLD PRODUCTS          */
/* ============================= */
/* ============================= */
/* 📦 GET SOLD PRODUCTS          */
/* ============================= */
router.get("/sold-products", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        p.id,
        p.name,
        p.price,
        p.image_url,
        COALESCE(SUM(ti.quantity), 0) AS total_sold,
        COALESCE(SUM(ti.quantity * ti.price), 0) AS total_revenue
      FROM products p
      LEFT JOIN transaction_items ti ON p.id = ti.product_id
      LEFT JOIN transactions t ON ti.transaction_id = t.id 
        AND t.status = 'SUCCESS'
      GROUP BY p.id, p.name, p.price, p.image_url
      ORDER BY total_sold DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch sold products" });
  }
});