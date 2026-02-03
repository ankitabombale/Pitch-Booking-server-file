const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const crypto = require("crypto");
const Sib = require("sib-api-v3-sdk");
require("dotenv").config();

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
    const { full_name, email, mobile, address, state, district, country, password } = req.body;

    bcrypt.hash(password, 10, (err, hash) => {
        if (err) return res.json({ error: err });

        const sql = `
INSERT INTO users 
(full_name, email, mobile, address, state, district, country, password, created_on, updated_on)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
`;


        db.query(sql, [full_name, email, mobile, address, state, district, country, hash], (err, result) => {
            if (err) return res.json({ error: err });

            const token = generateToken(result.insertId);

            res.json({
                message: "Signup successful",
                token
            });
        });
    });
};

// ---------------- LOGIN ----------------
exports.login = (req, res) => {
    const { email, password } = req.body;

    db.query("SELECT * FROM users WHERE email = ?", [email], (err, results) => {
        if (err) return res.json({ error: err });
        if (results.length === 0) return res.json({ error: "User not found" });

        const user = results[0];

        bcrypt.compare(password, user.password, (err, match) => {
            if (!match) return res.json({ error: "Incorrect password" });

            const token = generateToken(user.user_id);
            res.json({ message: "Login successful", token });
        });
    });
};

// ---------------- GOOGLE LOGIN ----------------
exports.googleAuth = async (req, res) => {
    try {
        const { credential } = req.body;

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const payload = ticket.getPayload();
        const { email, name, sub } = payload;

        db.query("SELECT * FROM users WHERE email = ?", [email], (err, result) => {
            if (err) return res.json({ error: err });

            if (result.length > 0) {
                const token = generateToken(result[0].user_id);
                return res.json({ message: "Login successful", token });
            }

            const sql = `
INSERT INTO users 
(full_name, email, google_id, country, created_on, updated_on)
VALUES (?, ?, ?, ?, NOW(), NOW())
`;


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

    if (!email) return res.status(400).json({ success: false, message: "Email required" });

    const resetToken = crypto.randomBytes(32).toString("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000);

    const sql = "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE email = ?";
    db.query(sql, [resetToken, expiry, email], async (err, result) => {
        if (err) return res.status(500).json({ success: false, message: err });

        try {
            await emailApi.sendTransacEmail({
                sender: { email: "ankitabombale3537@gmail.com", name: "Ground Booking" },
                to: [{ email }],
                subject: "Reset Your Password",
                htmlContent: `
                    <h3>Password Reset</h3>
                    <p>Click the link below to reset your password:</p>
                    <a href="http://localhost:5500/reset-password.html?token=${resetToken}" target="_blank">Reset Password</a>
                `
            });

            res.json({ success: true, message: "Reset link sent" });

        } catch (error) {
            console.error("Brevo Error:", error);
            res.status(500).json({ success: false, message: "Failed to send reset email" });
        }
    });
};

// ---------------- RESET PASSWORD ------------------
exports.resetPassword = async (req, res) => {
    const { token, password } = req.body;

    if (!token || !password) {
        return res.status(400).json({ success: false, message: "Token and password required" });
    }

    const sql = "SELECT * FROM users WHERE reset_token = ? AND reset_token_expiry > NOW()";
    db.query(sql, [token], async (err, results) => {
        if (err) return res.status(500).json({ success: false, message: err });
        if (results.length === 0) return res.status(400).json({ success: false, message: "Invalid or expired token" });

        const user = results[0];

        const hashedPassword = await bcrypt.hash(password, 10);

const updateSql = `
UPDATE users 
SET password = ?, 
    reset_token = NULL, 
    reset_token_expiry = NULL,
    updated_on = NOW()
WHERE user_id = ?
`;
        db.query(updateSql, [hashedPassword, user.user_id], (err, result) => {
            if (err) return res.status(500).json({ success: false, message: err });

            res.json({ success: true, message: "Password reset successful" });
        });
    });
};
