exports.resetPassword = (req, res) => {
    const { token, password } = req.body;

    const sql = "SELECT * FROM users WHERE reset_token = ? AND reset_token_expiry > NOW()";

    db.query(sql, [token], (err, result) => {
        if (err) return res.json({ success: false, message: "Database error" });
        if (result.length === 0) return res.json({ success: false, message: "Invalid or expired token" });

        const user = result[0]; // user contains user_id

        const bcrypt = require("bcryptjs");
        const hashed = bcrypt.hashSync(password, 10);

        // UPDATE using user_id instead of token
        const updateSql = `
            UPDATE users 
            SET password = ?, reset_token = NULL, reset_token_expiry = NULL
            WHERE user_id = ?
        `;

        db.query(updateSql, [hashed, user.user_id], (err2) => {
            if (err2) return res.json({ success: false, message: "Update failed" });

            res.json({ success: true, message: "Password updated successfully" });
        });
    });
};
