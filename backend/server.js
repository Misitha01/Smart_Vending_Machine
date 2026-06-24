const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();

app.use(cors());
app.use(express.json());

/* ========================= */
/* 🔌 CONNECT TO POSTGRES */
/* ========================= */

const pool = new Pool({
  user: "postgres",
  host: "localhost",
  database: "vending_machine",
  password: "your_password",
  port: 5432,
});

/* ========================= */
/* 📦 GET PRODUCTS */
/* ========================= */

app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM products");
    res.json(result.rows);
  } catch (err) {
    console.log(err);
    res.status(500).json({ message: "Error fetching products" });
  }
});

/* ========================= */
/* 💳 PAYMENT ROUTE */
/* ========================= */

app.post("/api/pay", async (req, res) => {
  console.log("Incoming body:", req.body);
  const client = await pool.connect();

  try {
    const { cartItems, productId, quantity, paymentMethod } = req.body;

    await client.query("BEGIN");

    let totalAmount = 0;
    let transactionId;

    /* ============================= */
    /* 🛒 CART PAYMENT */
    /* ============================= */

    if (cartItems && cartItems.length > 0) {

      // 1️⃣ Calculate total and check stock
      for (let item of cartItems) {
        const productRes = await client.query(
          "SELECT * FROM products WHERE id = $1 FOR UPDATE",
          [item.id]
        );

        if (productRes.rows.length === 0) {
          throw new Error("Product not found");
        }

        const product = productRes.rows[0];

        if (product.stock < item.quantity) {
          throw new Error("Not enough stock");
        }

        totalAmount += product.price * item.quantity;
      }

      // 2️⃣ Create transaction
      const transactionRes = await client.query(
        "INSERT INTO transactions (total_amount, payment_method, status) VALUES ($1, $2, $3) RETURNING id",
        [totalAmount, paymentMethod, "SUCCESS"]
      );

      transactionId = transactionRes.rows[0].id;

      // 3️⃣ Insert items + reduce stock
      for (let item of cartItems) {

        const productRes = await client.query(
          "SELECT * FROM products WHERE id = $1",
          [item.id]
        );

        const product = productRes.rows[0];

        await client.query(
          "INSERT INTO transaction_items (transaction_id, product_id, quantity, price) VALUES ($1, $2, $3, $4)",
          [transactionId, item.id, item.quantity, product.price]
        );

        await client.query(
          "UPDATE products SET stock = stock - $1 WHERE id = $2",
          [item.quantity, item.id]
        );
      }
    }

    /* ============================= */
    /* 🛍 SINGLE PRODUCT */
    /* ============================= */

    else {

      const productRes = await client.query(
        "SELECT * FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );

      if (productRes.rows.length === 0) {
        throw new Error("Product not found");
      }

      const product = productRes.rows[0];

      if (product.stock < quantity) {
        throw new Error("Not enough stock");
      }

      totalAmount = product.price * quantity;

      const transactionRes = await client.query(
        "INSERT INTO transactions (total_amount, payment_method, status) VALUES ($1, $2, $3) RETURNING id",
        [totalAmount, paymentMethod, "SUCCESS"]
      );

      transactionId = transactionRes.rows[0].id;

      await client.query(
        "INSERT INTO transaction_items (transaction_id, product_id, quantity, price) VALUES ($1, $2, $3, $4)",
        [transactionId, productId, quantity, product.price]
      );

      await client.query(
        "UPDATE products SET stock = stock - $1 WHERE id = $2",
        [quantity, productId]
      );
    }

    await client.query("COMMIT");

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

/* ========================= */
/* 📄 GET TRANSACTIONS */
/* ========================= */

app.get("/api/transactions", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM transactions ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: "Error fetching transactions" });
  }
});

/* ========================= */
/* 🚀 START SERVER */
/* ========================= */

app.listen(5000, () => {
  console.log("Server running on port 5000");
});