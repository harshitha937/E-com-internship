const User = require('../Models/userModel.js');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const sendEmail = require('../utils/sendEmail');
const dns = require('dns');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;

// Helper: Validate email domain (MX record)
async function isEmailDomainValid(email) {
  const domain = email.split('@')[1];
  return new Promise((resolve) => {
    dns.resolveMx(domain, (err, addresses) => {
      resolve(!err && addresses && addresses.length > 0);
    });
  });
}

// Send email verification
async function sendVerificationEmail(user) {
  const token = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '1h' });
const verificationLink = `https://techkshatriyas.com/auth/verifyEmail?token=${token}`;

  const html = `
    <p>Hi ${user.username},</p>
    <p>Please verify your email by clicking the link below:</p>
    <a href="${verificationLink}">${verificationLink}</a>
  `;

  await sendEmail(user.email, 'Verify your email', html);
}

// Register user
async function registerUser(req, res) {
  const { username, email, password, isAdmin } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ message: 'Please fill all inputs.' });
  }

  const validEmailDomain = await isEmailDomainValid(email);
  if (!validEmailDomain) {
    return res.status(400).json({ message: 'Email domain does not exist.' });
  }

  const userExists = await User.findOne({ email });
  if (userExists) {
    return res.status(400).json({ message: 'User already exists.' });
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const newUser = new User({
    username,
    email,
    password: hashedPassword,
    isAdmin: Boolean(isAdmin),
    isVerified: false,
  });

  try {
    await newUser.save();
    await sendVerificationEmail(newUser);

    res.status(201).json({
      _id: newUser._id,
      username: newUser.username,
      email: newUser.email,
      isAdmin: newUser.isAdmin,
      message: 'Registration successful. Verification email sent.',
    });
  } catch (error) {
    console.error(error);
    res.status(500).send('Invalid user data.');
  }
}

// Email verification handler
// Email verification handler
async function verifyEmail(req, res) {
  const token = req.query.token;

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user) return res.status(404).send('User not found');
    if (user.isVerified) return res.redirect('http://localhost:3001/');

    user.isVerified = true;
    await user.save();

   
    res.redirect('http://localhost:3001/');
  } catch (err) {
    // You can redirect with error message if needed
    res.status(400).send('Invalid or expired token');
  }
}


// Login
async function loginUser(req, res) {
  const { email, password } = req.body;
  const existingUser = await User.findOne({ email });

  if (!existingUser) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  if (!existingUser.isVerified) {
    await sendVerificationEmail(existingUser);
    return res.status(401).json({
      message: 'Please verify your email. A new verification link has been sent to your email.',
    });
  }

  const passwordValid = await bcrypt.compare(password, existingUser.password);
  if (!passwordValid) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  createToken(res, existingUser._id);

  const html = `
    <p>Hello ${existingUser.username},</p>
    <p>You have <strong>successfully logged in</strong> to your account.</p>
    <p>If this wasn't you, please reset your password immediately.</p>
  `;
  await sendEmail(existingUser.email, 'Login Successful - MyApp', html);

  res.status(200).json({
    _id: existingUser._id,
    username: existingUser.username,
    email: existingUser.email,
    isAdmin: existingUser.isAdmin,
  });
}

// Logout
async function logoutCurrentUser(req, res) {
  res.cookie('jwt', '', {
    httpOnly: true,
    expires: new Date(0),
  });
  res.status(200).json({ message: 'Logged out successfully' });
}

// Get all users (admin only)
async function getAllUsers(req, res) {
  const users = await User.find({}).select('-password');
  res.json(users);
}

// Get current user profile
async function getCurrentUserProfile(req, res) {
  const user = await User.findById(req.user._id);

  if (user) {
    res.json({
      _id: user._id,
      username: user.username,
      email: user.email,
      isAdmin: user.isAdmin,
    });
  } else {
    res.status(404).json({ message: 'User not found.' });
  }
}

// Update current user profile
async function updateCurrentUserProfile(req, res) {
  const user = await User.findById(req.user._id);

  if (user) {
    user.username = req.body.username || user.username;
    user.email = req.body.email || user.email;

    if (req.body.password) {
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(req.body.password, salt);
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      isAdmin: updatedUser.isAdmin,
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
}

// Admin delete user
async function deleteUserById(req, res) {
  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  if (user.isAdmin) {
    return res.status(400).json({ message: 'Cannot delete admin user' });
  }

  await User.deleteOne({ _id: user._id });
  res.json({ message: 'User removed' });
}

// Admin get single user
async function getUserById(req, res) {
  const user = await User.findById(req.params.id).select('-password');

  if (user) {
    res.json(user);
  } else {
    res.status(404).json({ message: 'User not found' });
  }
}

// Admin update user
async function updateUserById(req, res) {
  const user = await User.findById(req.params.id);

  if (user) {
    user.username = req.body.username || user.username;
    user.email = req.body.email || user.email;
    user.isAdmin = Boolean(req.body.isAdmin);

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      isAdmin: updatedUser.isAdmin,
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
}

// Forgot Password - Send Reset Email
async function forgotPassword(req, res) {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Please provide an email address.' });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: 'User with this email does not exist.' });
  }

  const resetToken = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '15m' });
  const resetLink = `http://localhost:3000/resetpassword?token=${resetToken}`;

  const html = `
    <p>Hi ${user.username},</p>
    <p>You requested to reset your password. Click the link below to proceed:</p>
    <a href="${resetLink}">${resetLink}</a>
    <p>This link is valid for 15 minutes.</p>
  `;

  try {
    await sendEmail(user.email, 'Password Reset Request', html);
    res.status(200).json({ message: 'Reset link sent to your email.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to send reset email.' });
  }
}

// Reset Password - Update the password
async function resetPassword(req, res) {
  const { token } = req.query;
  const { newPassword } = req.body;

  if (!token) {
    return res.status(400).json({ message: 'Token is required.' });
  }

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();

    res.status(200).json({ message: 'Password reset successful. You can now log in.' });
  } catch (err) {
    res.status(400).json({ message: 'Invalid or expired token.' });
  }
}

module.exports = {
  registerUser,
  verifyEmail,
  loginUser,
  logoutCurrentUser,
  getAllUsers,
  getCurrentUserProfile,
  updateCurrentUserProfile,
  deleteUserById,
  getUserById,
  updateUserById,
  forgotPassword,
  resetPassword,
};
