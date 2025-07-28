const User = require('../Models/userModel.js');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const dns = require('dns');
const sendEmail = require('../utils/sendEmail');
const generateToken = require('../utils/createToken.js');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;

// 🔍 Validate email domain with MX record
async function isEmailDomainValid(email) {
  const domain = email.split('@')[1];
  return new Promise((resolve) => {
    dns.resolveMx(domain, (err, addresses) => {
      resolve(!err && addresses && addresses.length > 0);
    });
  });
}

// ✅ Send verification email
async function sendVerificationEmail(user) {
  const token = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '1h' });
  const verificationLink = `https://yourdomain.com/auth/verifyEmail?token=${token}`;

  const html = `
    <p>Hi ${user.username},</p>
    <p>Please verify your email by clicking below:</p>
    <a href="${verificationLink}">${verificationLink}</a>
  `;

  await sendEmail(user.email, 'Verify your email', html);
}

// ✅ Register new user (public)
async function registerUser(req, res) {
  const { username, email, password } = req.body;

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

  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = new User({
    username,
    email,
    password: hashedPassword,
    role: 'user',         // ✅ always 'user'
    isVerified: false,
  });

  await newUser.save();
  await sendVerificationEmail(newUser);

  res.status(201).json({
    _id: newUser._id,
    username: newUser.username,
    email: newUser.email,
    role: newUser.role,
    message: 'Registration successful. Verification email sent.',
  });
}

// ✅ Verify email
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
    res.status(400).send('Invalid or expired token');
  }
}

// ✅ Login
async function loginUser(req, res) {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) return res.status(401).json({ message: 'Invalid credentials.' });

  const passwordValid = await bcrypt.compare(password, user.password);
  if (!passwordValid) return res.status(401).json({ message: 'Invalid credentials.' });

  generateToken(res, user._id, user.role);

  // Optional: Send login notification email
  const html = `
    <p>Hello ${user.username},</p>
    <p>You have successfully logged in.</p>
  `;
  await sendEmail(user.email, 'Login Successful', html);

  res.status(200).json({
    _id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
  });
}

// ✅ Logout
async function logoutCurrentUser(req, res) {
  res.cookie('jwt', '', {
    httpOnly: true,
    expires: new Date(0),
  });
  res.status(200).json({ message: 'Logged out successfully' });
}

// ✅ Get all users (admin only)
async function getAllUsers(req, res) {
  const users = await User.find().select('-password');
  res.json(users);
}

// ✅ Get current profile
async function getCurrentUserProfile(req, res) {
  const user = await User.findById(req.user._id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  res.json({
    _id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
  });
}

// ✅ Update current profile
async function updateCurrentUserProfile(req, res) {
  const user = await User.findById(req.user._id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  user.username = req.body.username || user.username;
  user.email = req.body.email || user.email;

  if (req.body.password) {
    user.password = await bcrypt.hash(req.body.password, 10);
  }

  const updatedUser = await user.save();

  res.json({
    _id: updatedUser._id,
    username: updatedUser.username,
    email: updatedUser.email,
    role: updatedUser.role,
  });
}

// ✅ Admin: delete user
async function deleteUserById(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  if (user.role === 'admin') {
    return res.status(400).json({ message: 'Cannot delete admin user.' });
  }

  await User.deleteOne({ _id: user._id });
  res.json({ message: 'User removed' });
}

// ✅ Admin: get user by id
async function getUserById(req, res) {
  const user = await User.findById(req.params.id).select('-password');
  if (!user) return res.status(404).json({ message: 'User not found' });

  res.json(user);
}

// ✅ Admin: update user
async function updateUserById(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  user.username = req.body.username || user.username;
  user.email = req.body.email || user.email;
  user.role = req.body.role || user.role;

  const updatedUser = await user.save();

  res.json({
    _id: updatedUser._id,
    username: updatedUser.username,
    email: updatedUser.email,
    role: updatedUser.role,
  });
}

// ✅ Forgot password
async function forgotPassword(req, res) {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email required.' });

  const user = await User.findOne({ email });
  if (!user) return res.status(404).json({ message: 'No user found.' });

  const resetToken = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '15m' });
  const resetLink = `http://localhost:3000/resetpassword?token=${resetToken}`;

  const html = `
    <p>Hi ${user.username},</p>
    <p>Reset your password:</p>
    <a href="${resetLink}">${resetLink}</a>
    <p>Link expires in 15 minutes.</p>
  `;

  await sendEmail(user.email, 'Password Reset', html);
  res.status(200).json({ message: 'Reset link sent.' });
}

// ✅ Reset password
async function resetPassword(req, res) {
  const { token } = req.query;
  const { newPassword } = req.body;

  if (!token) return res.status(400).json({ message: 'Token required.' });
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: 'Password too short.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.status(200).json({ message: 'Password reset successful.' });
  } catch (err) {
    res.status(400).json({ message: 'Invalid or expired token.' });
  }
}

// ✅ Admin: register shopkeeper or delivery
async function registerRoleUser(req, res) {
  const { username, email, password, role } = req.body;

  if (!['shopkeeper', 'delivery'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role.' });
  }

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return res.status(400).json({ message: 'User already exists.' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = new User({
    username,
    email,
    password: hashedPassword,
    role,
    isVerified: true, // ✅ Auto-verified if admin created
  });

  await newUser.save();

  res.status(201).json({
    _id: newUser._id,
    username: newUser.username,
    email: newUser.email,
    role: newUser.role,
  });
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
  registerRoleUser,
};
