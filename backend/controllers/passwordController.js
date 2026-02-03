const db = require("../config/db");
const crypto = require("crypto");
const SibApiV3Sdk = require("sib-api-v3-sdk");

exports.forgotPassword = (req, res) => {
    const { email } = req.body;

    if (!email) return res.json({ success: false, message: "Email is required" });

    const sql = "SELECT * FROM users WHERE email = ?";
    db.query(sql, [email], async (err, result) => {
        if (err) return res.json({ success: false, message: "Database error" });
        if (result.length === 0) return res.json({ success: false, message: "Email not found" });

        // Create reset token
        const token = crypto.randomBytes(32).toString("hex");
        const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

        const updateSql = "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE email = ?";
        db.query(updateSql, [token, expiry, email]);

        // Prepare Brevo
        let defaultClient = SibApiV3Sdk.ApiClient.instance;
        defaultClient.authentications["api-key"].apiKey = process.env.BREVO_API_KEY;

        const apiInstance = new SibApiV3Sdk.TransactionalEmailsApi();
        const sender = { email: "ankitabombale3537@gmail.com", name: "Ground Booking" };

        const link = `http://localhost:5500/reset-password.html?token=${token}`;

        const receivers = [{ email }];

        // Email Body
        const emailData = {
            sender,
            to: receivers,
            subject: "Reset Your Password",
            htmlContent: `
                <h3>Password Reset Request</h3>
                <p>Click the link below to reset your password:</p>
                <a href="${link}" target="_blank">Reset Password</a>
                <p>This link will expire in 15 minutes.</p>
            `
        };

        // Send email
        apiInstance.sendTransacEmail(emailData)
            .then(() => {
                return res.json({ success: true, message: "Reset email sent!" });
            })
            .catch((error) => {
                console.log(error);
                res.json({ success: false, message: "Email send failed" });
            });
    });
};
