const express = require("express");
const router = express.Router();
const pool = require("../db");

// ✅ GET all transactions (admin)
router.get("/admin/transactions", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM transactions ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ POST - Simple stock deduction only
router.post("/purchase", async (req, res) => {
  try {
    const { product_id } = req.body;

    const product = await pool.query(
      "SELECT stock FROM products WHERE id = $1",
      [product_id]
    );

    const currentStock = product.rows[0].stock;
    if (currentStock <= 0) {
      return res.status(400).json({ message: "Out of stock" });
    }

    const updatedStock = currentStock - 1;
    await pool.query(
      "UPDATE products SET stock = $1 WHERE id = $2",
      [updatedStock, product_id]
    );

    const io = req.app.get("io");
    io.emit("stockUpdated", { product_id, new_stock: updatedStock });

    res.json({ message: "Purchase successful" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ POST - Purchase with stock deduction + transaction log
router.post("/transactions", async (req, res) => {
  try {
    const { machine_id, product_id, quantity } = req.body;

    const productResult = await pool.query(
      "SELECT * FROM products WHERE id = $1",
      [product_id]
    );

    if (productResult.rows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    const product = productResult.rows[0];

    if (product.stock < quantity) {
      return res.status(400).json({ message: "Not enough stock" });
    }

    const updatedStock = product.stock - quantity;

    await pool.query(
      "UPDATE products SET stock = $1 WHERE id = $2",
      [updatedStock, product_id]
    );

    await pool.query(
      `INSERT INTO transactions 
       (machine_id, product_id, quantity, total_amount, status)
       VALUES ($1,$2,$3,$4,$5)`,
      [machine_id, product_id, quantity, product.price * quantity, "SUCCESS"]
    );

    const io = req.app.get("io");
    io.emit("stockUpdated", { machine_id, product_id, new_stock: updatedStock });

    res.json({ message: "Purchase successful" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ POST /api/pay  ← THIS IS THE KEY FIX
// Old code read amountPaid/gstApplied from req.body — frontend no longer sends those
// New code reads productId + quantity and calculates everything from DB
router.post("/pay", async (req, res) => {
  const {
    productId,
    quantity = 1,
    paymentMethod,
    userId,
    upiId = null,
  } = req.body;

  try {
    // 1️⃣ Fetch product price + GST info from DB
    const productResult = await pool.query(
      "SELECT * FROM products WHERE id = $1",
      [productId]
    );

    if (productResult.rows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    const product    = productResult.rows[0];
    const gstPercent = parseFloat(product.gst_percent) || 0;
    const hsnCode    = product.hsn_code || null;

    // 2️⃣ Calculate all amounts server-side
    const baseAmount  = parseFloat((product.price * quantity).toFixed(2));
    const gstAmount   = parseFloat((baseAmount * gstPercent / 100).toFixed(2));
    const cgstAmount  = parseFloat((gstAmount / 2).toFixed(2));
    const sgstAmount  = parseFloat((gstAmount / 2).toFixed(2));
    const totalAmount = parseFloat((baseAmount + gstAmount).toFixed(2));

    // 3️⃣ Save full breakdown to DB
    const result = await pool.query(
      `INSERT INTO transactions 
        (total_amount, payment_method, status, created_at,
         gst_amount, base_amount, user_id, cgst_amount, sgst_amount, ip_address)
       VALUES ($1, $2, $3, NOW(), $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        totalAmount,
        paymentMethod,
        "SUCCESS",
        gstAmount,
        baseAmount,
        userId || null,
        cgstAmount,
        sgstAmount,
        upiId || null
      ]
    );

    // 4️⃣ Update user total_spent
    if (userId) {
      await pool.query(
        `UPDATE users SET total_spent = total_spent + $1 WHERE id = $2`,
        [totalAmount, userId]
      );
      const io = req.app.get("io");
// Reduce stock
await pool.query(
  "UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1",
  [quantity, productId]
);
// 🔥 Get updated product
const updatedProduct = await pool.query(
  "SELECT * FROM products WHERE id = $1",
  [productId]
);

const product = updatedProduct.rows[0];

// ✅ Always emit stock update
io.emit("stockUpdated", {
  product_id: product.id,
  new_stock: product.stock
});

// 🔥 NEW: If stock becomes 0 → notify admin
if (product.stock === 0) {
  io.emit("productSoldOut", {
    product_id: product.id,
    name: product.name,
    message: `${product.name} is SOLD OUT! Refill required 🚨`
  });
}
    }

    res.json({
      success: true,
      transactionId: result.rows[0].id,
      breakdown: {
        hsnCode,
        gstPercent,
        baseAmount,
        cgstPercent: gstPercent / 2,
        cgstAmount,
        sgstPercent: gstPercent / 2,
        sgstAmount,
        gstAmount,
        totalAmount
      },
      data: result.rows[0]
    });

  } catch (err) {
    console.error(err.message);
    res.status(500).send("Server Error");
  }
});

module.exports = router;
