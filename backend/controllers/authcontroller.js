const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const crypto = require("crypto");
const Sib = require("sib-api-v3-sdk");
require("dotenv").config();
const generateBillPDF = require("../utils/generateBillPdf");

// Google Client
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Brevo Client
const brevoClient = Sib.ApiClient.instance;
brevoClient.authentications["api-key"].apiKey = process.env.BREVO_API_KEY;

const emailApi = new Sib.TransactionalEmailsApi();

// Generate JWT
const generateToken = (user_id) => {
  return jwt.sign({ user_id }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

// ---------------- SIGNUP ----------------
exports.signup = (req, res) => {
  const {
    full_name,
    email,
    mobile,
    address,
    state,
    district,
    country,
    password,
  } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: "All fields are required",
    });
  }

  db.query(
    "SELECT user_id FROM users WHERE email = ?",
    [email],
    (err, result) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Server error. Please try again later.",
        });
      }

      if (result.length > 0) {
        return res.status(409).json({
          success: false,
          message: "Email already registered. Please login.",
        });
      }

      bcrypt.hash(password, 10, (err, hash) => {
        if (err) {
          return res.status(500).json({
            success: false,
            message: "Password encryption failed",
          });
        }

        const sql = `
                INSERT INTO users 
                (full_name, email, mobile, address, state, district, country, password)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `;

        db.query(
          sql,
          [full_name, email, mobile, address, state, district, country, hash],
          (err) => {
            if (err) {
              return res.status(500).json({
                success: false,
                message: "Signup failed. Try again.",
              });
            }

            res.status(201).json({
              success: true,
              message: "Signup successful! Please login.",
            });
          }
        );
      });
    }
  );
};

// ---------------- LOGIN ----------------
exports.login = (req, res) => {
  const { email, password } = req.body;

  db.query(
    "SELECT user_id, full_name, mobile, email, password FROM users WHERE email = ?",
    [email],
    (err, results) => {
      if (err) {
        return res.status(500).json({ error: "Database error" });
      }

      if (results.length === 0) {
        return res.status(404).json({ error: "User not found" });
      }

      const user = results[0];

      bcrypt.compare(password, user.password, (err, match) => {
        if (err) {
          return res.status(500).json({ error: "Password check failed" });
        }

        if (!match) {
          return res.status(401).json({ error: "Incorrect password" });
        }

        const token = generateToken(user.user_id);

        // ✅ SEND USER DETAILS FOR DROPDOWN
        res.status(200).json({
          message: "Login successful",
          token,
          user_id: user.user_id,
          user: {
            full_name: user.full_name,
            mobile: user.mobile,
            email: user.email,
          },
        });
      });
    }
  );
};

// ---------------- GOOGLE LOGIN ----------------
exports.googleAuth = async (req, res) => {
  try {
    const { credential } = req.body;

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { email, name, sub } = payload;

    db.query("SELECT * FROM users WHERE email = ?", [email], (err, result) => {
      if (err) return res.json({ error: err });

      if (result.length > 0) {
        const token = generateToken(result[0].user_id);
        return res.json({ message: "Login successful", token });
      }

      const sql = `INSERT INTO users (full_name, email, google_id, country)
                         VALUES (?, ?, ?, ?)`;

      db.query(sql, [name, email, sub, "India"], (err, insertResult) => {
        if (err) return res.json({ error: err });

        const token = generateToken(insertResult.insertId);
        res.json({ message: "Signup successful", token });
      });
    });
  } catch (err) {
    res.json({ error: "Invalid Google token" });
  }
};

// ---------------- FORGOT PASSWORD ------------------
exports.forgotPassword = async (req, res) => {
  const { email } = req.body;

  if (!email)
    return res.status(400).json({ success: false, message: "Email required" });

  const resetToken = crypto.randomBytes(32).toString("hex");
  const expiry = new Date(Date.now() + 60 * 60 * 1000);

  const sql =
    "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE email = ?";
  db.query(sql, [resetToken, expiry, email], async (err, result) => {
    if (err) return res.status(500).json({ success: false, message: err });

    try {
      await emailApi.sendTransacEmail({
        sender: {
          email: "ankitabombale3537@gmail.com",
          name: "Ground Booking",
        },
        to: [{ email }],
        subject: "Reset Your Password",
        htmlContent: `
                    <h3>Password Reset</h3>
                    <p>Click the link below to reset your password:</p>
                    <a href="http://localhost:5500/reset-password.html?token=${resetToken}" target="_blank">Reset Password</a>
                `,
      });

      res.json({ success: true, message: "Reset link sent" });
    } catch (error) {
      console.error("Brevo Error:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to send reset email" });
    }
  });
};

// ---------------- RESET PASSWORD ------------------
exports.resetPassword = async (req, res) => {
  const { token, password } = req.body;

  if (!token || !password) {
    return res
      .status(400)
      .json({ success: false, message: "Token and password required" });
  }

  const sql =
    "SELECT * FROM users WHERE reset_token = ? AND reset_token_expiry > NOW()";
  db.query(sql, [token], async (err, results) => {
    if (err) return res.status(500).json({ success: false, message: err });
    if (results.length === 0)
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired token" });

    const user = results[0];

    const hashedPassword = await bcrypt.hash(password, 10);

    const updateSql =
      "UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE user_id = ?";
    db.query(updateSql, [hashedPassword, user.user_id], (err, result) => {
      if (err) return res.status(500).json({ success: false, message: err });

      res.json({ success: true, message: "Password reset successful" });
    });
  });
};

function timeToMinutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// ---------------- GET MY BOOKINGS ----------------
exports.getMyBookings = (req, res) => {
  console.log("getMyBookings user_id:", req.params.user_id);

  const { user_id } = req.params;
  if (!user_id) {
    return res
      .status(400)
      .json({ success: false, message: "User ID required" });
  }

  const sql = `
        SELECT 
            gb.id,
            gb.pitch,
            gb.booking_date,
            gb.timeslot,
            gb.price,
            gb.payment_status,
            gb.booking_status,
            gb.created_at
        FROM ground_booking gb
        WHERE gb.user_id = ?
        ORDER BY gb.booking_date DESC
    `;

  db.query(sql, [user_id], (err, results) => {
    if (err) {
      return res.status(500).json({ success: false, message: err });
    }

    res.json({
      success: true,
      bookings: results,
    });
  });
};

// ---------------- CHECK SLOT AVAILABILITY ----------------
exports.checkSlotAvailability = (req, res) => {
  const { pitch, booking_date, start_time, end_time } = req.body;

  if (!pitch || !booking_date || !start_time || !end_time) {
    return res.status(400).json({
      success: false,
      message: "Missing required fields"
    });
  }

  const sql = `
    SELECT timeslot
    FROM ground_booking
    WHERE pitch = ?
    AND booking_date = ?
    AND (
      STR_TO_DATE(TRIM(SUBSTRING_INDEX(timeslot, '-', 1)), '%H:%i') < STR_TO_DATE(?, '%H:%i')
      AND
      STR_TO_DATE(TRIM(SUBSTRING_INDEX(timeslot, '-', -1)), '%H:%i') > STR_TO_DATE(?, '%H:%i')
    )
  `;

  db.query(
    sql,
    [pitch, booking_date, end_time, start_time],
    (err, results) => {
      if (err) {
        console.error("Slot Check Error:", err);
        return res.status(500).json({
          success: false,
          message: "Database error"
        });
      }

      if (results.length > 0) {
        return res.json({
          success: true,
          available: false,
          bookedSlots: results.map(r => r.timeslot)
        });
      }

      return res.json({
        success: true,
        available: true
      });
    }
  );
};


// ---------------- GROUND BOOKING ----------------
exports.groundBooking = (req, res) => {
  const {
    user_id,
    pitch,
    booking_date,
    start_time,
    end_time,
    price,
  } = req.body;

  if (
    !user_id ||
    !pitch ||
    !booking_date ||
    !start_time ||
    !end_time ||
    !price
  ) {
    return res.status(400).json({
      success: false,
      message: "All fields are required",
    });
  }

  // 🔒 Verify user exists (NO INSERT)
  db.query(
    "SELECT user_id FROM users WHERE user_id = ?",
    [user_id],
    (err, result) => {
      if (err)
        return res.status(500).json({ success: false, message: "DB error" });

      if (result.length === 0) {
        return res.status(401).json({
          success: false,
          message: "Invalid user. Please login again.",
        });
      }

      const timeslot = `${start_time} - ${end_time}`;

      const sql = `
        INSERT INTO ground_booking
        (user_id, pitch, booking_date, timeslot, price)
        VALUES (?, ?, ?, ?, ?)
      `;

      db.query(
        sql,
        [user_id, pitch, booking_date, timeslot, price],
        (err, result) => {
          if (err)
            return res.status(500).json({ success: false, message: "Booking failed" });

          res.json({
            success: true,
            booking_id: result.insertId,
          });
        }
      );
    }
  );
};


// ---------------- CONFIRM COD / PAY AT VENUE ----------------
exports.confirmCOD = (req, res) => {
  const { id, payment_method } = req.body;

  if (!id || !payment_method) {
    return res.status(400).json({
      success: false,
      message: "Booking ID and payment method are required",
    });
  }

  const checkSql = `
    SELECT id
    FROM ground_booking
    WHERE id = ?
  `;

  db.query(checkSql, [id], (err, result) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
      });
    }

    if (result.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found",
      });
    }

    const updateSql = `
      UPDATE ground_booking
      SET
        payment_status = 'PENDING',
        booking_status = 'CONFIRMED',
        payment_method = ?,       -- ✅ INSERT METHOD
        updated_on = NOW()
      WHERE id = ?
    `;

    db.query(updateSql, [payment_method, id], (err) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Failed to confirm booking",
        });
      }

      res.json({
        success: true,
        message: "Booking confirmed successfully",
      });
    });
  });
};


// ---------------- jayshri 26/12/2025: GET USER PROFILE ----------------
exports.getUserProfile = (req, res) => {
  const { user_id } = req.params;

  if (!user_id) {
    return res.status(400).json({
      success: false,
      message: "User ID required",
    });
  }

  const sql = `
    SELECT 
  full_name,
  email,
  mobile,
  address,
  state,
  country,
  gender,
  profile_pic
FROM users
WHERE user_id = ?
  `;

  db.query(sql, [user_id], (err, result) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
      });
    }

    if (result.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      user: result[0],
    });
  });
};

// ---------------- jayshri 26/12/2025: UPDATE USER PROFILE ----------------
exports.updateUserProfile = (req, res) => {
  const { user_id } = req.params;

  const { full_name, mobile, email, gender, address, state, country } =
    req.body;

  const profilePic = req.file ? `/uploads/profile/${req.file.filename}` : null;

  let sql = `
    UPDATE users SET
      full_name = ?,
      mobile = ?,
      email = ?,
      gender = ?,
      address = ?,
      state = ?,
      country = ?
  `;

  const values = [full_name, mobile, email, gender, address, state, country];

  if (profilePic) {
    sql += `, profile_pic = ?`;
    values.push(profilePic);
  }

  sql += ` WHERE user_id = ?`;
  values.push(user_id);

  db.query(sql, values, (err, result) => {
    if (err) {
      console.error("PROFILE UPDATE ERROR:", err);
      return res.status(500).json({
        success: false,
        message: "Failed to update profile",
      });
    }

    res.json({
      success: true,
      message: "Profile updated successfully",
      profile_pic: profilePic,
    });
  });
};

// 26/12/2025: jayshri: genrate booking pdf
exports.generateBillPDF = (req, res) => {
    const bookingId = req.params.id;

    console.log("Bill requested for booking ID:", bookingId);

    const sql = `
        SELECT 
            gb.id,
            gb.pitch,
            gb.booking_date,
            gb.timeslot,
            gb.price,
            gb.payment_status,
            gb.payment_method,
            gb.booking_status,
            u.full_name,
            u.email,
            u.mobile
        FROM ground_booking gb
        JOIN users u ON u.user_id = gb.user_id
        WHERE gb.id = ?
    `;

    db.query(sql, [bookingId], (err, results) => {
        if (err) {
            console.error("DB error:", err);
            return res.status(500).json({ success: false, message: "DB error" });
        }

        if (results.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Booking not found"
            });
        }

        const booking = results[0];

        // TEMP RESPONSE (to verify data)
        return res.json({
            success: true,
            booking
        });
    });
};

// 30/12/2025: jayshri:  cancel the booking
exports.cancelBooking = (req, res) => {
    const { id } = req.params;

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Booking ID required"
        });
    }

    const sql = `
        UPDATE ground_booking
        SET 
            booking_status = 'CANCELLED',
            payment_status = 
                CASE 
                    WHEN payment_status = 'PAID' THEN 'REFUND_PENDING'
                    ELSE payment_status
                END,
            updated_on = NOW()
        WHERE id = ? AND booking_status != 'CANCELLED'
    `;

    db.query(sql, [id], (err, result) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Database error"
            });
        }

        if (result.affectedRows === 0) {
            return res.json({
                success: false,
                message: "Booking already cancelled or not found"
            });
        }

        res.json({
            success: true,
            message: "Booking cancelled successfully"
        });
    });
};
