const pool = require("../db");

exports.checkDiscount = async (req, res) => {
  try {
    const { cartTotal, cartItems = [] } = req.body;
    const total = parseFloat(cartTotal);

    if (!total || total <= 0) {
      return res.status(400).json({ message: "Invalid cart total" });
    }

    const THRESHOLD = 50;
    const DISCOUNT_PERCENT = 10;

    if (total <= THRESHOLD) {
      const remaining = (THRESHOLD - total).toFixed(2);
      return res.json({
        eligible: false,
        message: `Add ₹${remaining} more to unlock special offers!`,
        amountNeeded: remaining,
      });
    }

    const discountAmount = ((total * DISCOUNT_PERCENT) / 100).toFixed(2);
    const finalTotal = (total - discountAmount).toFixed(2);

    const cartProductIds = cartItems.map((item) => item.productId).filter(Boolean);

    let bonusResult;
    if (cartProductIds.length > 0) {
      bonusResult = await pool.query(
        `SELECT id, name, price, stock FROM products
         WHERE stock > 0 AND id != ALL($1::int[])
         ORDER BY stock DESC LIMIT 3`,
        [cartProductIds]
      );
    } else {
      bonusResult = await pool.query(
        `SELECT id, name, price, stock FROM products
         WHERE stock > 0
         ORDER BY stock DESC LIMIT 3`
      );
    }

    return res.json({
      eligible: true,
      cartTotal: total,
      offers: {
        discount: {
          type: "PERCENTAGE",
          percent: DISCOUNT_PERCENT,
          discountAmount: parseFloat(discountAmount),
          finalTotal: parseFloat(finalTotal),
          label: `Save ₹${discountAmount} (${DISCOUNT_PERCENT}% off)`,
        },
        freeProduct: {
          type: "FREE_PRODUCT",
          label: "Get a FREE bonus item with your order!",
          options: bonusResult.rows,
        },
      },
      message: "🎉 You qualify for a special offer!",
    });
  } catch (error) {
    console.error("Discount check error:", error);
    res.status(500).json({ message: "Error checking discount", error: error.message });
  }
};

exports.applyDiscount = async (req, res) => {
  try {
    const { cartTotal, offerType, selectedProductId } = req.body;
    const total = parseFloat(cartTotal);

    if (!total || total <= 50) {
      return res.status(400).json({ message: "Cart does not qualify for discount" });
    }

    if (offerType === "PERCENTAGE") {
      const discountAmount = ((total * 10) / 100).toFixed(2);
      const finalTotal = (total - discountAmount).toFixed(2);
      return res.json({
        success: true,
        offerApplied: "PERCENTAGE",
        originalTotal: total,
        discountAmount: parseFloat(discountAmount),
        finalTotal: parseFloat(finalTotal),
        message: `✅ 10% discount applied! You saved ₹${discountAmount}`,
      });
    }

    if (offerType === "FREE_PRODUCT") {
      if (!selectedProductId) {
        return res.status(400).json({ message: "No bonus product selected" });
      }
      const result = await pool.query(
        `SELECT id, name, price FROM products WHERE id = $1`,
        [selectedProductId]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ message: "Selected product not found" });
      }
      const freeProduct = result.rows[0];
      return res.json({
        success: true,
        offerApplied: "FREE_PRODUCT",
        originalTotal: total,
        finalTotal: total,
        freeProduct,
        message: `🎁 Free ${freeProduct.name} added to your order!`,
      });
    }

    return res.status(400).json({ message: "Invalid offer type" });
  } catch (error) {
    console.error("Apply discount error:", error);
    res.status(500).json({ message: "Error applying discount", error: error.message });
  }
};