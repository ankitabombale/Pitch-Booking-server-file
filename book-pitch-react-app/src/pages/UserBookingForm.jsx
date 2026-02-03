import React, { useEffect, useState } from "react";
import $ from "jquery";
import toastr from "toastr";
import "toastr/build/toastr.min.css";
const API = import.meta.env.VITE_API_URL;

const UserBookingForm = () => {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pitch, setPitch] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [date, setDate] = useState("");
  const [price, setPrice] = useState("");
  const [timeError, setTimeError] = useState(false);

  const pitchPrices = {
    "Pitch 1": 1000,
    "Pitch 2": 1000
  };

  /* 🔐 LOGIN CHECK */
  useEffect(() => {
    const isLoggedIn = localStorage.getItem("isLoggedIn");
    if (isLoggedIn !== "true") {
      alert("Please login to book a ground.");
      window.location.href = "/login";
    } else {
      setName(localStorage.getItem("userName") || "");
      setEmail(localStorage.getItem("userEmail") || "");
      setPhone(localStorage.getItem("userMobile") || "");
    }
  }, []);

  /* 💰 PRICE CALCULATION */
  useEffect(() => {
    if (!pitch || !startTime || !endTime) {
      setPrice("");
      return;
    }

    const [sh, sm] = startTime.split(":").map(Number);
    const [eh, em] = endTime.split(":").map(Number);

    const hours = (eh + em / 60) - (sh + sm / 60);

    if (hours <= 0) {
      setPrice("Invalid time");
      return;
    }

    setPrice(`₹${(hours * pitchPrices[pitch]).toFixed(2)}`);
  }, [pitch, startTime, endTime]);

  /* 📤 SUBMIT */
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (startTime >= endTime) {
      setTimeError(true);
      return;
    }
    setTimeError(false);

    const data = {
      user_id: localStorage.getItem("user_id"),
      pitch,
      booking_date: date,
      start_time: startTime,
      end_time: endTime,
      price: price.replace("₹", "")
    };

    try {
      const res = await fetch(`${API}/api/auth/groundbooking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });

      const response = await res.json();

      if (!response.success) {
        alert("Booking Failed");
        return;
      }

      window.location.href =
        `/payment?id=${response.booking_id}&pitch=${encodeURIComponent(pitch)}` +
        `&date=${date}&start=${startTime}&end=${endTime}&price=${data.price}`;

    } catch (err) {
      alert("Server Error");
    }
  };

  return (
    <div className="booking-card">
      <h3 className="text-center mb-4">Book Your Ground</h3>

      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label required">Full Name</label>
          <input
            type="text"
            className="form-control"
            value={name}
            disabled
          />
        </div>

        <div className="row">
          <div className="col-md-6 mb-3">
            <label className="form-label required">Phone Number</label>
            <input
              type="text"
              className="form-control"
              value={phone}
              disabled
            />
          </div>

          <div className="col-md-6 mb-3">
            <label className="form-label required">Email Address</label>
            <input
              type="email"
              className="form-control"
              value={email}
              disabled
            />
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label required">Select Pitch</label>
          <select
            className="form-select"
            value={pitch}
            onChange={(e) => setPitch(e.target.value)}
            required
          >
            <option value="">Choose Pitch</option>
            <option value="Pitch 1">Pitch 1</option>
            <option value="Pitch 2">Pitch 2</option>
          </select>
        </div>

        <div className="row">
          <div className="col-md-6 mb-3">
            <label className="form-label required">Start Time</label>
            <input
              type="time"
              className="form-control"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>

          <div className="col-md-6 mb-3">
            <label className="form-label required">End Time</label>
            <input
              type="time"
              className="form-control"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
            {timeError && (
              <small className="text-danger">
                End time must be later than start time.
              </small>
            )}
          </div>
        </div>

        <div className="row">
          <div className="col-md-6 mb-3">
            <label className="form-label required">Select Date</label>
            <input
              type="date"
              className="form-control"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="col-md-6 mb-3">
            <label className="form-label required">Price</label>
            <input
              type="text"
              className="form-control"
              value={price}
              disabled
            />
          </div>
        </div>

        <div className="d-flex justify-content-center">
          <button type="submit" className="btn theme_btn button_hover">
            Continue
          </button>
        </div>
      </form>
    </div>
  );
};

export default UserBookingForm;
