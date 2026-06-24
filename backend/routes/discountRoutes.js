const express = require("express");
const router = express.Router();
const pool = require("../db"); // Ensure this correctly points to your db.js

// POST /api/discount/check → Check if the cart qualifies for a gift
router.post("/check", async (req, res) => {
    const { cartTotal } = req.body;
    
    // Set your threshold (e.g., spend more than ₹100 to get a gift)
    const DISCOUNT_THRESHOLD = 100;

    try {
        if (cartTotal >= DISCOUNT_THRESHOLD) {
            /** * THE FIX: 
             * 1. We filter by price (e.g., items <= ₹30)
             * 2. We ensure they are in stock
             * 3. 'ORDER BY RANDOM()' ensures it's NOT the same item 3 times.
             */
            const gifts = await pool.query(
                "SELECT id, name, price FROM products WHERE price <= 30 AND stock > 0 ORDER BY RANDOM() LIMIT 3"
            );

            return res.json({
                eligible: true,
                offers: {
                    percentage: 10,
                    freeProduct: {
                        options: gifts.rows // This will now be 3 DIFFERENT items
                    }
                }
            });
        }

        // If total is too low, no discount
        res.json({ eligible: false });

    } catch (err) {
        console.error("Database Error:", err.message);
        res.status(500).json({ error: "Server error checking discounts" });
    }
});

// POST /api/discount/apply → Optional: Logic to finalize the choice
router.post("/apply", async (req, res) => {
    const { productId, cartTotal } = req.body;
    try {
        // Here you would logic to subtract stock or apply the 10% off
        res.json({ success: true, message: "Discount applied successfully!" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;