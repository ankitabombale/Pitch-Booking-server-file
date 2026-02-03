const express = require("express");
const router = express.Router();
const upload = require("../middlewares/upload");

const {
  signup,
  login,
  googleAuth,
  forgotPassword,
  resetPassword,
  checkSlotAvailability,
  groundBooking,
  confirmCOD,
  getMyBookings,
  getUserProfile,
  updateUserProfile,
  generateBillPDF,
  cancelBooking
} = require("../controllers/authcontroller");

router.post("/signup", signup);
router.post("/login", login);
router.post("/google-auth", googleAuth);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.post("/check-slot", checkSlotAvailability);
router.post("/groundbooking", groundBooking);
router.post("/confirm-cod", confirmCOD);
router.get("/getMyBookings/:user_id", getMyBookings);
router.get("/profile/:user_id", getUserProfile);
router.put("/profile/:user_id", upload.single("profile_pic"), updateUserProfile);
router.get("/booking/:id/bill", generateBillPDF);
router.put('/cancelBooking/:id', cancelBooking);

module.exports = router;
