const express = require("express");
const cors = require("cors");
const pool = require("./db");
const http = require("http");
const { Server } = require("socket.io");
const discountRoutes = require("./routes/discountRoutes");

const app = express();

// 1. MIDDLEWARE
app.use(express.json());
app.use(cors({
  origin: "http://localhost:3000",
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));

// 2. LOGIN ROUTE
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
    if (user.rows.length === 0) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    if (password !== user.rows[0].password) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    res.json({
      id: user.rows[0].id,
      email: user.rows[0].email,
      role: user.rows[0].role
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send("Server error");
  }
});

// 3. REGISTER ROUTE
app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    // Check if email already exists
    const existing = await pool.query(
      "SELECT id FROM users WHERE email = $1", [email]
    );
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const newUser = await pool.query(
      "INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4) RETURNING *",
      [name, email, password, role || "user"]
    );

    res.json(newUser.rows[0]);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. OTHER ROUTES
app.use("/api", require("./routes/transactions")); // ← was completely missing
app.use("/api", require("./routes/auth"));
app.use("/api", require("./routes/admin"));
app.use("/api", require("./routes/products"));
app.use("/api/discount", discountRoutes);

// 5. SOCKET.IO — handle connection to stop reconnect spam
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "http://localhost:3000" },
  // Stop aggressive reconnections
  pingTimeout: 60000,
  pingInterval: 25000,
});

app.set("io", io);

io.on("connection", (socket) => {
  console.log("Socket connected:", socket.id);

  socket.on("disconnect", (reason) => {
    console.log("Socket disconnected:", socket.id, reason);
  });
});

server.listen(5000, () => {
  console.log("Backend running on port 5000");
});
