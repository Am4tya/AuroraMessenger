const nodemailer = require("nodemailer");
const dotenv = require("dotenv");
dotenv.config();

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

transporter.verify((error) => {
  if (error) {
    console.error("Gmail services connection failed");
  } else {
    console.log("Gmail configured properly and ready to send email");
  }
});

const sendOtpToEmail = async (email, otp) => {
  const html = `
    <div style="font-family: Arial, sans-serif; color: #1e293b; line-height: 1.6; max-width: 520px; margin: 0 auto;">
      <h2 style="color: #4f46e5;">Aurora Verification Code</h2>
      
      <p>Hi there,</p>
      
      <p>Your one-time password (OTP) to verify your Aurora account is:</p>
      
      <h1 style="background: #eef2ff; color: #312e81; padding: 12px 24px; display: inline-block; border-radius: 10px; letter-spacing: 4px; border: 1px solid #c7d2fe;">
        ${otp}
      </h1>

      <p><strong>This OTP is valid for the next 5 minutes.</strong> Please do not share this code with anyone.</p>

      <p>If you didn't request this OTP, please ignore this email.</p>

      <p style="margin-top: 20px;">Thanks &amp; Regards,<br/>Aurora Security Team</p>

      <hr style="margin: 24px 0; border: none; border-top: 1px solid #e2e8f0;" />

      <small style="color: #64748b;">This is an automated message. Please do not reply.</small>
    </div>
  `;

  await transporter.sendMail({
    from: `Aurora <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Your Aurora Verification Code",
    html,
  });
};

module.exports = sendOtpToEmail;
