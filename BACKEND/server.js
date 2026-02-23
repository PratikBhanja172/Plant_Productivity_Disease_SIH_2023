const express = require("express");
const cors = require("cors");
const multer = require("multer");
const mysql = require("mysql2");
const nodemailer = require("nodemailer");
const twilio = require("twilio");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());


const upload = multer({ dest: "uploads/" });


const db = mysql.createConnection({
  host: "localhost",
  user: "root",       // change if needed
  password: "98761234",       // put your MySQL password
  database: "crop_advisory",
});

db.connect((err) => {
  if (err) {
    console.error("❌ MySQL connection failed:", err);
    process.exit(1);
  }
  console.log("✅ Connected to MySQL");
});


let otpStore = {};

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});


const client = twilio(process.env.TWILIO_SID, process.env.TWILIO_AUTH);



app.post("/api/send-otp", (req, res) => {
  const { type, contact } = req.body;
  if (!type || !contact) return res.status(400).json({ message: "Type and contact required" });

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  otpStore[contact] = otp;

  if (type === "email") {
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: contact,
      subject: "Your OTP Code",
      text: `Your OTP is ${otp}`,
    };

    transporter.sendMail(mailOptions, (err, info) => {
      if (err) {
        console.error("❌ Email error:", err);
        return res.status(500).json({ message: "Failed to send OTP email" });
      }
      console.log("✅ Email OTP sent:", info.response);
      res.json({ message: "OTP sent to email" });
    });
  } else if (type === "mobile") {
    client.messages
      .create({
        body: `Your OTP is ${otp}`,
        from: process.env.TWILIO_PHONE,
        to: contact,
      })
      .then(() => {
        console.log("✅ SMS OTP sent to", contact);
        res.json({ message: "OTP sent to mobile" });
      })
      .catch((err) => {
        console.error("❌ SMS error:", err);
        res.status(500).json({ message: "Failed to send OTP SMS" });
      });
  } else {
    res.status(400).json({ message: "Invalid type" });
  }
});


app.post("/api/verify-otp", (req, res) => {
  const { contact, otp } = req.body;
  if (otpStore[contact] && otpStore[contact] === otp) {
    delete otpStore[contact];
    return res.json({ message: "OTP verified successfully" });
  }
  res.status(400).json({ message: "Invalid or expired OTP" });
});

// Register user
app.post("/api/register", upload.single("qualification_doc"), (req, res) => {
  const formData = req.body;
  const file = req.file;

  const sql = `
    INSERT INTO users 
    (full_name, email, mobile, specialization, residential_address, latitude, longitude, availability, qualification_doc) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const values = [
    formData.full_name,
    formData.email,
    formData.mobile,
    formData.specialization,
    formData.residential_address,
    formData.latitude,
    formData.longitude,
    formData.availability || "[]",
    file ? file.path : null,
  ];

  db.query(sql, values, (err, result) => {
    if (err) {
      console.error("❌ Error inserting user:", err);
      return res.status(500).json({ message: "Database error" });
    }
    res.json({ message: "Registration successful and saved to MySQL" });
  });
});

// Fetch users with pagination & search
app.get("/api/users", (req, res) => {
  let { page, limit, search } = req.query;

  page = parseInt(page) || 1;
  limit = parseInt(limit) || 10;
  const offset = (page - 1) * limit;

 
  let sql = "SELECT * FROM users";
  let params = [];

  if (search) {
    sql += " WHERE full_name LIKE ? OR email LIKE ? OR mobile LIKE ? OR specialization LIKE ?";
    const term = `%${search}%`;
    params.push(term, term, term, term);
  }


  const countSql = sql.replace("SELECT *", "SELECT COUNT(*) AS total");

  db.query(countSql, params, (err, countResult) => {
    if (err) {
      console.error("❌ Error counting users:", err);
      return res.status(500).json({ message: "Database error" });
    }

    const total = countResult[0].total;

  
    sql += " LIMIT ? OFFSET ?";
    params.push(limit, offset);

    db.query(sql, params, (err, results) => {
      if (err) {
        console.error("❌ Error fetching users:", err);
        return res.status(500).json({ message: "Database error" });
      }

      res.json({
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        users: results,
      });
    });
  });
});

// ---------------- START SERVER ---------------- //
app.listen(PORT, () => {
  console.log(`🚀 Backend running at http://localhost:${PORT}`);
});
